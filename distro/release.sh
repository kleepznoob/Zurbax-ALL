#!/bin/bash
# Publish a built Zurbax OS ISO as a GitHub Release.
# Usage: distro/release.sh <path/to/zurbax-os-*.iso> [tag]
set -euo pipefail
ISO="$1"; TAG="${2:-v1.0}"
REPO="${ZURBAX_REPO:-kleepznoob/zurbax-all}"
[ -s "$ISO" ] || { echo "no ISO at $ISO"; exit 1; }
NAME=$(basename "$ISO")
SHA=$(sha256sum "$ISO" | cut -d' ' -f1)
SIZE=$(stat -c %s "$ISO")
LIMIT=$((2000 * 1024 * 1024))   # GitHub's per-file limit is 2 GiB; stay under it

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
files=()
if [ "$SIZE" -lt "$LIMIT" ]; then
	files=("$ISO")
	how="Download **$NAME** and write it to a USB stick."
else
	split -b 1900M -d -a 1 "$ISO" "$WORK/$NAME.part"
	files=("$WORK/$NAME".part*)
	how="The ISO is bigger than GitHub's 2 GB file limit, so it comes in parts. Download all parts, then join them:

- Windows (Command Prompt): \`copy /b $NAME.part0 + $NAME.part1 $NAME\`
- macOS / Linux: \`cat $NAME.part* > $NAME\`"
fi
echo "$SHA  $NAME" > "$WORK/$NAME.sha256"
files+=("$WORK/$NAME.sha256")

BODY="Zurbax OS 1.0 \"Chill\": an original operating system built from source on the Linux kernel.

$how

**SHA-256:** \`$SHA\`

### Put it on a USB stick
- Windows: [Rufus](https://rufus.ie/) → pick the ISO → *DD image mode* → Start
- macOS: [balenaEtcher](https://etcher.balena.io/) → Flash from file
- Linux: \`sudo dd if=$NAME of=/dev/sdX bs=4M status=progress oflag=sync\`

Boot from the stick (boot menu key is often F12, F11, Esc or F8). Secure Boot must be off.
In the live session, open **Install Zurbax** to install it to a disk.

Needs a 64-bit Intel/AMD PC, 4 GB RAM (2 GB for live), 16 GB disk to install."

ID=$(gh api "repos/$REPO/releases/tags/$TAG" --jq .id 2>/dev/null || true)
if [ -z "$ID" ]; then
	ID=$(gh api -X POST "repos/$REPO/releases" -f tag_name="$TAG" -f target_commitish="$(git -C "$(dirname "$0")" rev-parse HEAD)" \
		-f name="Zurbax OS 1.0 \"Chill\"" -f body="$BODY" -F draft=false -F prerelease=true --jq .id)
fi
echo "release id $ID"
for f in "${files[@]}"; do
	n=$(basename "$f")
	old=$(gh api "repos/$REPO/releases/$ID/assets" --jq ".[] | select(.name==\"$n\") | .id")
	[ -n "$old" ] && gh api -X DELETE "repos/$REPO/releases/assets/$old"
	echo "uploading $n ($(du -h "$f" | cut -f1))…"
	for try in 1 2 3 4; do
		if gh api -X POST "https://uploads.github.com/repos/$REPO/releases/$ID/assets?name=$n" \
			-H "Content-Type: application/octet-stream" --input "$f" --jq .browser_download_url; then break; fi
		[ $try = 4 ] && { echo "upload of $n failed"; exit 1; }
		sleep $((try * 10))
	done
done
gh api "repos/$REPO/releases/$ID" --jq .html_url
