#!/usr/bin/bash
# mirror-apps.sh APPS.txt OUTDIR [EXTRA_REF...]
# A packed, offline copy of the apps in APPS.txt (and the runtimes they need)
# for the installer ISO.
#
# Flatpak's own "create-usb" (the supported way to carry Flathub apps on a
# disk) makes the copy, a few apps at a time so the runner's disk never holds
# them all. Its files are compressed one by one; for a smaller ISO each
# batch is unpacked into an uncompressed repository (same commits and Flathub
# signatures, runtimes already packed are left out) and appended to one
# squashfs file with xz, which compresses far better and stores identical
# files once. Unpacked, all the apps would not fit on the runner's disk.
#
# OUTDIR ends up with:
#   apps.sqfs   the packed copy: batch1/.ostree/repo, batch2/... inside
#   apps.list   the apps to install, extra.list the extra refs
# The installer mounts apps.sqfs and installs with "flatpak install" and one
# --sideload-repo per batch, offline; updates come from Flathub later.
# All translations are carried: a translation pack copied only in part can't
# be packed (ostree copies whole commits). Apps that download their files
# from their maker at install time ("extra data") can't work offline and are
# skipped.
set -euo pipefail
LIST=$1; OUT=$2; shift 2
COLL=org.flathub.Stable
REPO=$OUT.repo        # one batch, uncompressed, before it is packed
USB=$OUT.usb          # one batch's create-usb copy
mkdir -p "$OUT"
rm -rf "$REPO" "$USB" "$OUT/apps.sqfs" "$OUT/apps.got" "$OUT.listed"
export HOME=${MIRROR_HOME:-$OUT.home}   # scratch Flatpak user installation
mkdir -p "$HOME"
flatpak --user remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
# collection ID: needed to carry apps offline (and to install from the copy)
flatpak --user remote-modify --collection-id=$COLL flathub
# every language: a translation pack is then copied whole (see above)
flatpak --user config --set languages "*"
PACK=$OUT/apps.sqfs
: >"$OUT.seen"        # commits already packed
: >"$OUT.listed"      # apps listed per packed batch
nb=0
apps=()
for id in $(grep -v '^\s*#' "$LIST" | grep -v '^\s*$'); do
	if ! m=$(flatpak --user remote-info -m flathub "app/$id/x86_64/stable" 2>/dev/null); then
		echo "skip $id: not on Flathub"; continue
	fi
	if grep -q '^\[Extra Data\]' <<<"$m"; then
		echo "skip $id: downloads its files from its maker"; continue
	fi
	apps+=("$id")
done
batch() {   # install, copy, pack the copy into PACK, remove
	flatpak --user install -y --noninteractive flathub "$@"
	# what actually got installed: Flathub can swap a retired app for its
	# successor (Thunderbird -> thunderbird_esr)
	local got
	mapfile -t got < <(flatpak --user list --app --columns=application)
	if [ ${#got[@]} -gt 0 ]; then
		printf '%s\n' "${got[@]}" >>"$OUT/apps.got"
	else
		got=("$@")   # runtimes only (the extra refs)
	fi
	mkdir -p "$USB"
	flatpak --user create-usb --allow-partial "$USB" "${got[@]}"
	# this batch as its own uncompressed repository, without what is packed
	# already; no collection ID of its own (like create-usb's copy), so its
	# apps are listed in its summary under Flathub's collection
	nb=$((nb + 1))
	local src=$USB/.ostree/repo dst=$REPO/batch$nb/.ostree/repo r c added=0
	mkdir -p "$REPO/batch$nb/.ostree"
	ostree --repo="$dst" init --mode=bare-user-only
	for r in $(cd "$src/refs/mirrors/$COLL" && find . -type f | sed 's,^\./,,'); do
		c=$(cat "$src/refs/mirrors/$COLL/$r")
		grep -qxF "$c" "$OUT.seen" && continue
		ostree --repo="$dst" pull-local --untrusted "$src" "$c"
		# the refs flatpak looks for in a copy (refs/mirrors/<collection>/...)
		mkdir -p "$(dirname "$dst/refs/mirrors/$COLL/$r")"
		cp "$src/refs/mirrors/$COLL/$r" "$dst/refs/mirrors/$COLL/$r"
		echo "$c" >>"$OUT.seen"; added=$((added + 1))
	done
	if [ $added -gt 0 ]; then
		ostree --repo="$dst" summary -u
		ostree --repo="$dst" summary --view | grep -c "^\* ($COLL, app/" >>"$OUT.listed" || true
		# xz with an x86 filter and 1 MiB blocks: the smallest squashfs packing
		mksquashfs "$REPO/batch$nb" "$PACK" -keep-as-directory -comp xz -Xbcj x86 -Xdict-size 100% -b 1M \
			-no-xattrs -no-recovery -quiet -no-progress
	fi
	rm -rf "$REPO"
	rm -rf "$USB"
	flatpak --user uninstall -y --noninteractive --all >/dev/null
	df -h "$OUT" | tail -1
}
n=${MIRROR_BATCH:-5}
for ((i = 0; i < ${#apps[@]}; i += n)); do
	echo "== apps $((i + 1))-$((i + n < ${#apps[@]} ? i + n : ${#apps[@]})) of ${#apps[@]}"
	batch "${apps[@]:i:n}"
done
[ $# -gt 0 ] && { echo "== extra: $*"; batch "$@" || echo "extra refs not added"; }
rm -rf "$HOME" "$OUT.seen"
# every copied app must be listed for flatpak to find it
sort -u "$OUT/apps.got" >"$OUT/apps.list"
listed=$(awk '{ n += $1 } END { print n + 0 }' "$OUT.listed"); rm -f "$OUT.listed"
echo "apps copied: $(wc -l <"$OUT/apps.list"), listed in the copy: $listed"
[ "$listed" -ge "$(wc -l <"$OUT/apps.list")" ] || { echo "the copy is missing apps"; exit 1; }
rm -f "$OUT/apps.got"
printf '%s\n' "$@" >"$OUT/extra.list"
echo "${#apps[@]} apps, packed: $(du -sh "$PACK" | cut -f1)"
