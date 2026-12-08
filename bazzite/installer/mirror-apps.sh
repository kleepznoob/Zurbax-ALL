#!/usr/bin/bash
# mirror-apps.sh APPS.txt OUTDIR [EXTRA_REF...]
# An offline copy of the apps in APPS.txt (and the runtimes they need) for the
# installer ISO, made with Flatpak's own "create-usb" (the supported way to
# carry Flathub apps on a disk). Apps are installed a few at a time into a
# scratch Flatpak home, added to the copy, then removed, so the runner's disk
# never holds them all unpacked. The installer installs from the copy with
# "flatpak install --sideload-repo", offline; updates come from Flathub later.
# Apps that download their files from their maker at install time ("extra
# data") can't work offline and are skipped.
set -euo pipefail
LIST=$1; OUT=$2; shift 2
mkdir -p "$OUT"
export HOME=${MIRROR_HOME:-$OUT.home}   # scratch Flatpak user installation
mkdir -p "$HOME"
flatpak --user remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
# collection ID: needed to carry apps offline (and to install from the copy)
flatpak --user remote-modify --collection-id=org.flathub.Stable flathub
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
batch() {   # install, copy to OUT, remove
	flatpak --user install -y --noninteractive flathub "$@"
	flatpak --user create-usb --allow-partial "$OUT" "$@"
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
printf '%s\n' "${apps[@]}" >"$OUT/apps.list"
printf '%s\n' "$@" >"$OUT/extra.list"
echo "${#apps[@]} apps"
du -sh "$OUT"
