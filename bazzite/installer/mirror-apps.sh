#!/usr/bin/bash
# mirror-apps.sh APPS.txt OUTDIR [EXTRA_REF...]
# A local, compressed copy of the apps in APPS.txt and the runtimes they need,
# taken from Flathub, to put on the installer ISO. The installer installs them
# from it (no internet needed). Apps that download their files from their
# maker at install time ("extra data") can't work offline and are skipped.
set -euo pipefail
LIST=$1; OUT=$2; shift 2
mkdir -p "$OUT"
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
curl -fsSL -o "$OUT/flathub.gpg" https://dl.flathub.org/repo/flathub.gpg
refs=(); apps=()
for id in $(grep -v '^\s*#' "$LIST" | grep -v '^\s*$'); do
	if ! m=$(flatpak remote-info --user -m flathub "app/$id/x86_64/stable" 2>/dev/null); then
		echo "skip $id: not on Flathub"; continue
	fi
	if grep -q '^\[Extra Data\]' <<<"$m"; then
		echo "skip $id: downloads its files from its maker"; continue
	fi
	rt=$(sed -n 's/^runtime=//p' <<<"$m" | head -1)
	refs+=("app/$id/x86_64/stable")
	[ -n "$rt" ] && refs+=("runtime/$rt")
	apps+=("$id")
done
# 3D drivers for the Freedesktop runtimes, plus anything passed in (NVIDIA add-on)
for r in $(flatpak remote-ls --user flathub --runtime --columns=ref | grep -E '^org\.freedesktop\.Platform\.GL\.default/x86_64/2[4-9]\.08$'); do
	refs+=("runtime/$r")
done
for r in "$@"; do refs+=("runtime/$r"); done
mapfile -t refs < <(printf '%s\n' "${refs[@]}" | sort -u)
printf '%s\n' "${refs[@]}"
ostree --repo="$OUT/repo" init --mode=archive
ostree --repo="$OUT/repo" remote add --no-gpg-verify flathub https://dl.flathub.org/repo/
ostree --repo="$OUT/repo" pull --mirror --depth=0 flathub "${refs[@]}"
ostree --repo="$OUT/repo" summary -u
printf '%s\n' "${apps[@]}" >"$OUT/apps.list"
printf '%s\n' "$@" >"$OUT/extra.list"
echo "${#apps[@]} apps"
du -sh "$OUT"
