#!/usr/bin/bash
# restyle-iso.sh IN.iso OUT.iso: put the Zurbax installer into a
# bootc-image-builder ISO (INSTALLER_BIN=path of the zurbax-installer program)
# and give Fedora's installer, kept as the fallback, the Zurbax look.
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
# The Zurbax installer (language, time, Wi-Fi, disk, account, then the logo
# filling up) in place of Fedora's installer screens; Fedora's installer stays
# as its install engine and as the fallback (see anaconda-wrapper).
if [ -n "${INSTALLER_BIN:-}" ]; then
	sudo install -D -m 0755 "$INSTALLER_BIN" "$T/usr/libexec/zurbax/zurbax-installer"
	sudo install -m 0755 "$HERE/zurbax-installer-session" "$T/usr/libexec/zurbax/zurbax-installer-session"
	[ -f "$T/usr/bin/anaconda" ] || { echo "no /usr/bin/anaconda in the installer image"; exit 1; }
	if [ ! -e "$T/usr/bin/anaconda.real" ]; then
		sudo mv "$T/usr/bin/anaconda" "$T/usr/bin/anaconda.real"
		sudo install -m 0755 "$HERE/anaconda-wrapper" "$T/usr/bin/anaconda"
	fi
	echo "== what the Zurbax installer needs in the installer image"
	for f in /usr/libexec/anaconda/run-in-new-session /usr/bin/gnome-kiosk /usr/bin/nmcli /usr/bin/lsblk \
		/usr/bin/findmnt /usr/bin/systemd-cat /usr/bin/tee /usr/bin/systemctl; do
		if [ -e "$T$f" ]; then echo "ok      $f"; else echo "MISSING $f"; fi
	done
	if [ -x "$T/usr/bin/ldd" ]; then
		missing=$(sudo chroot "$T" /usr/bin/ldd /usr/libexec/zurbax/zurbax-installer 2>&1 | grep 'not found' || true)
		[ -z "$missing" ] || { echo "$missing"; echo "the Zurbax installer is missing libraries in the installer image"; exit 1; }
		echo "libraries ok"
	fi
fi
[ "$T" = "$R" ] || sudo umount "$W/mnt"
sudo mksquashfs "$R" "$W/new.img" -comp xz -Xbcj x86 -Xdict-size 100% -b 1M -noappend -no-progress >/dev/null
sudo rm -rf "$R" "$W/orig.img"
extra=()
[ -n "${APPS_DIR:-}" ] && extra=(-map "$APPS_DIR" /zurbax-apps)   # optional: a folder to add to the ISO
xorriso -indev "$IN" -outdev "$OUT" -boot_image any replay -update "$W/new.img" "$sq" "${extra[@]}" -commit
sudo rm -rf "$W"
command -v implantisomd5 >/dev/null && implantisomd5 --force "$OUT" || true
ls -l "$OUT"
