#!/usr/bin/bash
# restyle-iso.sh IN.iso OUT.iso: give the Anaconda installer inside a
# bootc-image-builder ISO the Zurbax macOS-like look (CSS and artwork).
# Only the installer's own image changes; the Zurbax payload is untouched.
set -euo pipefail
IN=$1; OUT=$2; HERE=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d "${RESTYLE_TMP:-/tmp}/restyle.XXXX")
sq=$(xorriso -indev "$IN" -find / -type f -name '*.img' 2>/dev/null | tr -d "'" | grep -E '/(images/install|LiveOS/squashfs)\.img$' | head -1)
[ -n "$sq" ] || { echo "no installer image in the ISO"; xorriso -indev "$IN" -find / -maxdepth 2 2>/dev/null | head -50; exit 1; }
echo "installer image: $sq"
xorriso -osirrox on -indev "$IN" -extract "$sq" "$W/orig.img"
sudo unsquashfs -no-progress -d "$W/root" "$W/orig.img"
R="$W/root"
if [ -f "$R/LiveOS/rootfs.img" ]; then   # older layout: an ext4 image inside
	sudo mkdir -p "$W/mnt"; sudo mount -o loop "$R/LiveOS/rootfs.img" "$W/mnt"; T="$W/mnt"
else
	T="$R"
fi
css="$T/usr/share/anaconda/anaconda-gtk.css"
[ -f "$css" ] || { echo "no anaconda-gtk.css"; sudo find "$T/usr/share/anaconda" -maxdepth 2 | head -40; exit 1; }
sudo sh -c "cat '$HERE/zurbax-installer.css' >> '$css'"
for f in sidebar-logo.png sidebar-bg.png topbar-bg.png; do
	sudo install -m 0644 "$HERE/$f" "$T/usr/share/anaconda/pixmaps/$f"
done
[ "$T" = "$R" ] || sudo umount "$W/mnt"
sudo mksquashfs "$R" "$W/new.img" -comp xz -Xbcj x86 -Xdict-size 100% -b 1M -noappend -no-progress >/dev/null
sudo rm -rf "$R" "$W/orig.img"
extra=()
[ -n "${APPS_DIR:-}" ] && extra=(-map "$APPS_DIR" /zurbax-apps)   # optional: a folder to add to the ISO
xorriso -indev "$IN" -outdev "$OUT" -boot_image any replay -update "$W/new.img" "$sq" "${extra[@]}" -commit
sudo rm -rf "$W"
command -v implantisomd5 >/dev/null && implantisomd5 --force "$OUT" || true
ls -l "$OUT"
