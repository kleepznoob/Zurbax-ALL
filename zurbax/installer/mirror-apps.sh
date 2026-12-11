#!/usr/bin/bash
# mirror-apps.sh APPS.txt OUTDIR [EXTRA_REF...]
# A packed, offline copy of the apps in APPS.txt (and the runtimes they need)
# for the installer ISO.
#
# Flatpak's own "create-usb" (the supported way to carry Flathub apps on a
# disk) makes the copy, a few apps at a time so the runner's disk never holds
# them all unpacked. Its files are compressed one by one; for a smaller ISO
# they are unpacked into one uncompressed repository (same commits and
# Flathub signatures) and the whole of it is packed into a single squashfs
# file with xz, which compresses far better and stores identical files once.
#
# OUTDIR ends up with:
#   apps.sqfs   the packed copy (mount it: .ostree/repo inside is the copy)
#   apps.list   the apps to install, extra.list the extra refs
# The installer mounts apps.sqfs and installs with
# "flatpak install --sideload-repo", offline; updates come from Flathub later.
# All translations are carried: a translation pack copied only in part can't
# be packed (ostree copies whole commits). Apps that download their files from their maker at install time
# ("extra data") can't work offline and are skipped.
set -euo pipefail
LIST=$1; OUT=$2; shift 2
COLL=org.flathub.Stable
REPO=$OUT.repo        # the uncompressed copy, packed at the end
USB=$OUT.usb          # one batch's create-usb copy
mkdir -p "$OUT"
rm -rf "$REPO" "$USB" "$OUT/apps.sqfs" "$OUT/apps.got"
export HOME=${MIRROR_HOME:-$OUT.home}   # scratch Flatpak user installation
mkdir -p "$HOME"
flatpak --user remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
# collection ID: needed to carry apps offline (and to install from the copy)
flatpak --user remote-modify --collection-id=$COLL flathub
# every language: a translation pack is then copied whole (see above)
flatpak --user config --set languages "*"
mkdir -p "$REPO/.ostree"
# no collection ID of its own (like create-usb's copy): its apps are then
# listed in its summary under Flathub's collection, which is what flatpak reads
ostree --repo="$REPO/.ostree/repo" init --mode=bare-user-only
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
batch() {   # install, copy, add the copy to REPO uncompressed, remove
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
	local src=$USB/.ostree/repo r
	for r in $(cd "$src/refs/mirrors/$COLL" && find . -type f | sed 's,^\./,,'); do
		ostree --repo="$REPO/.ostree/repo" pull-local --untrusted "$src" "$(cat "$src/refs/mirrors/$COLL/$r")"
	done
	# the refs flatpak looks for in a copy (refs/mirrors/<collection>/...)
	mkdir -p "$REPO/.ostree/repo/refs/mirrors"
	cp -a "$src/refs/mirrors/." "$REPO/.ostree/repo/refs/mirrors/"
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
rm -rf "$HOME"
ostree --repo="$REPO/.ostree/repo" summary -u
# every copied app must be listed for flatpak to find it
sort -u "$OUT/apps.got" >"$OUT/apps.list"
listed=$(ostree --repo="$REPO/.ostree/repo" summary --view | grep -c "^\* ($COLL, app/" || true)
echo "apps copied: $(wc -l <"$OUT/apps.list"), listed in the copy: $listed"
[ "$listed" -ge "$(wc -l <"$OUT/apps.list")" ] || { echo "the copy is missing apps"; exit 1; }
echo "== uncompressed copy: $(du -sh "$REPO" | cut -f1)"
# xz with an x86 filter and 1 MiB blocks: the smallest squashfs packing
mksquashfs "$REPO" "$OUT/apps.sqfs" -comp xz -Xbcj x86 -Xdict-size 100% -b 1M -no-xattrs -quiet
rm -rf "$REPO"
rm -f "$OUT/apps.got"
printf '%s\n' "$@" >"$OUT/extra.list"
echo "${#apps[@]} apps, packed: $(du -sh "$OUT/apps.sqfs" | cut -f1)"
