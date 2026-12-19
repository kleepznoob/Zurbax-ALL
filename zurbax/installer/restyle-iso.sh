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
	# a quiet start shows no text console (Fedora's installer's tmux)
	sudo mkdir -p "$T/usr/lib/systemd/system/anaconda-tmux@.service.d"
	printf '[Unit]\n# Zurbax: no text console on the screen when starting quietly\nConditionKernelCommandLine=!rhgb\n' |
		sudo tee "$T/usr/lib/systemd/system/anaconda-tmux@.service.d/10-zurbax-quiet.conf" >/dev/null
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

# The boot menu: ZurbaxOS Setup, other drives, UEFI Settings, Exit, in the
# Zurbax look (../boot), in place of the ISO's own text menu. The UEFI menu
# is in two places (the ISO and its EFI boot image, which a USB stick starts
# from); both get it.
BOOT="$HERE/../boot"
xorriso -osirrox on -indev "$IN" -extract /EFI/BOOT/grub.cfg "$W/grub-orig.cfg" >/dev/null 2>&1
[ -s "$W/grub-orig.cfg" ] || { echo "no /EFI/BOOT/grub.cfg in the ISO"; exit 1; }
echo "== the ISO's own boot menu"; grep -n -E 'menuentry|linux|search|timeout' "$W/grub-orig.cfg" | head -20
label=$(xorriso -indev "$IN" -pvd_info 2>/dev/null | sed -n 's/^Volume Id *: //p' | sed 's/ *$//')
args=$(grep -m1 -E '^[[:space:]]*linux(efi)?[[:space:]]' "$W/grub-orig.cfg" | sed -E 's/^[[:space:]]*linux(efi)?[[:space:]]+[^[:space:]]+[[:space:]]*//' |
	tr ' ' '\n' | grep -v -E '^(quiet|rhgb)?$' | tr '\n' ' ' | sed 's/ *$//')
case "$args" in *inst.stage2=*) ;; *) echo "couldn't read the installer's boot arguments: $args"; exit 1 ;; esac
echo "boot menu: label '$label', installer arguments: $args"
sed -e "s|@LABEL@|$label|g" -e "s|@ARGS@|$args|" "$BOOT/iso-grub.cfg" > "$W/grub.cfg"
menu=(-map "$BOOT/grub-theme" /boot/zurbax -update "$W/grub.cfg" /EFI/BOOT/grub.cfg)
if xorriso -indev "$IN" -find /boot/grub2/grub.cfg 2>/dev/null | grep -q grub.cfg; then
	menu+=(-update "$W/grub.cfg" /boot/grub2/grub.cfg)   # the BIOS menu
fi
echo "== how the ISO boots"; xorriso -indev "$IN" -report_el_torito as_mkisofs 2>/dev/null | tee "$W/boot.txt"
patch_efi() {   # put the new menu into an EFI boot image (a FAT file system)
	chmod u+w "$1"
	mdir -i "$1" ::/EFI/BOOT
	mcopy -o -i "$1" "$W/grub.cfg" ::/EFI/BOOT/grub.cfg
}
# the copy inside the ISO (a CD starts from it)
if xorriso -indev "$IN" -find /images/efiboot.img 2>/dev/null | grep -q efiboot; then
	xorriso -osirrox on -indev "$IN" -extract /images/efiboot.img "$W/efiboot.img" >/dev/null 2>&1
	patch_efi "$W/efiboot.img"
	menu+=(-update "$W/efiboot.img" /images/efiboot.img)
fi
# the EFI partition appended after the ISO (a USB stick starts from it)
app=$(grep -E -- '^-append_partition 2 ' "$W/boot.txt" | head -1 || true)
if [ -n "$app" ]; then
	mkdir -p "$W/bootimgs"
	xorriso -osirrox on -indev "$IN" -extract_boot_images "$W/bootimgs/" >/dev/null 2>&1
	ls -l "$W/bootimgs"
	part=$(ls "$W/bootimgs"/*part2* 2>/dev/null | head -1)
	[ -n "$part" ] || { echo "couldn't take out the appended EFI partition"; exit 1; }
	patch_efi "$part"
	type=$(echo "$app" | awk '{print $3}')
	menu+=(-append_partition 2 "$type" "$part")
fi
xorriso -indev "$IN" -outdev "$OUT" -boot_image any replay -update "$W/new.img" "$sq" "${menu[@]}" "${extra[@]}" -commit
sudo rm -rf "$W"
command -v implantisomd5 >/dev/null && implantisomd5 --force "$OUT" || true
ls -l "$OUT"
