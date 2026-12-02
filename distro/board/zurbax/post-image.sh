#!/bin/bash
# Builds the Zurbax OS live ISO (BIOS + UEFI, DVD + USB) from Buildroot's output.
set -euo pipefail
BIN="$1"
BOARD="$(dirname "$0")"
TARGET="${TARGET_DIR:?}"
HOSTBIN="${HOST_DIR:?}/bin"
WORK="$BIN/iso-work"
ISO="$BIN/zurbax-os-1.0-x86_64.iso"
ID="zurbax-$(date -u +%Y%m%d%H%M%S)"

rm -rf "$WORK"; mkdir -p "$WORK/iso/boot/grub" "$WORK/iso/zurbax" "$WORK/initramfs"

# ---------------------------------------------------------------- initramfs
IR="$WORK/initramfs"
mkdir -p "$IR"/{bin,dev,proc,sys,medium,sfs,apps,rw,new,ram,usr/lib}
ln -s usr/lib "$IR/lib"; ln -s usr/lib "$IR/lib64"
cp -a "$TARGET/bin/busybox" "$IR/bin/busybox" 2>/dev/null || cp -a "$TARGET/usr/bin/busybox" "$IR/bin/busybox"
# copy the shared libraries busybox needs
copy_libs() {
	for lib in $(readelf -d "$1" | sed -n 's/.*NEEDED.*\[\(.*\)\].*/\1/p'); do
		[ -e "$IR/usr/lib/$lib" ] && continue
		src=$(find "$TARGET/usr/lib" "$TARGET/lib" -maxdepth 1 -name "$lib" 2>/dev/null | head -n1)
		[ -n "$src" ] || { echo "missing $lib"; exit 1; }
		cp -L "$src" "$IR/usr/lib/$lib"
		copy_libs "$IR/usr/lib/$lib"
	done
}
copy_libs "$IR/bin/busybox"
interp=$(readelf -l "$IR/bin/busybox" | sed -n 's/.*interpreter: \(.*\)]/\1/p')
cp -L "$TARGET/usr/lib/$(basename "$interp")" "$IR/usr/lib/" 2>/dev/null || cp -L "$TARGET$interp" "$IR/usr/lib/"
for a in sh mount umount mkdir cat sleep switch_root grep seq cp echo ls mknod losetup dmesg; do ln -sf busybox "$IR/bin/$a"; done
install -m 0755 "$BOARD/initramfs-init" "$IR/init"
echo "$ID" > "$IR/zurbax.id"
(cd "$IR" && find . | cpio -o -H newc --quiet | gzip -9) > "$WORK/iso/boot/initramfs.img"

# ---------------------------------------------------------------- ISO tree
cp "$BIN/bzImage" "$WORK/iso/boot/bzImage"
# hardlink when possible: the image can be many GB (app packs)
ln -f "$BIN/rootfs.squashfs" "$WORK/iso/zurbax/root.sfs" 2>/dev/null || cp "$BIN/rootfs.squashfs" "$WORK/iso/zurbax/root.sfs"
# App packs: a separate image (built from $BASE_DIR/apps-root, see preinstall-apps.sh)
APPS_ROOT="$BASE_DIR/apps-root"
if [ "${ZURBAX_SKIP_APPS:-0}" != 1 ] && [ -d "$APPS_ROOT/var/lib/flatpak/app" ]; then
	if [ ! -f "$BIN/apps.sfs" ] || [ -n "$(find "$APPS_ROOT/var/lib/flatpak" -newer "$BIN/apps.sfs" -print -quit)" ]; then
		echo "post-image: compressing the app packs (this takes a while)"
		rm -f "$BIN/apps.sfs"
		"$HOSTBIN/mksquashfs" "$APPS_ROOT" "$BIN/apps.sfs" -comp zstd -Xcompression-level 15 -b 1M -noappend -no-progress >/dev/null
	fi
	ln -f "$BIN/apps.sfs" "$WORK/iso/zurbax/apps.sfs" 2>/dev/null || cp "$BIN/apps.sfs" "$WORK/iso/zurbax/apps.sfs"
fi
echo "$ID" > "$WORK/iso/zurbax/zurbax.id"
install -m 0644 "$BOARD/grub-live.cfg" "$WORK/iso/boot/grub/grub.cfg"
cp "$BIN/grub-eltorito.img" "$WORK/iso/boot/grub/eltorito.img"

# UEFI: a small FAT image holding the GRUB EFI binary
EFI="$WORK/iso/boot/efiboot.img"
dd if=/dev/zero of="$EFI" bs=1M count=8 status=none
"$HOST_DIR/sbin/mkfs.fat" -n ZURBAXEFI "$EFI" >/dev/null
"$HOSTBIN/mmd" -i "$EFI" ::/EFI ::/EFI/BOOT
"$HOSTBIN/mcopy" -i "$EFI" "$BIN/efi-part/EFI/BOOT/bootx64.efi" ::/EFI/BOOT/BOOTX64.EFI

HYBRID=$(ls "$BUILD_DIR"/grub2-*/build-i386-pc/grub-core/boot_hybrid.img | head -n1)
"$HOSTBIN/xorriso" -as mkisofs -iso-level 3 -full-iso9660-filenames -joliet -rational-rock \
	-volid ZURBAX_OS -appid "Zurbax OS 1.0" -publisher "Zurbax" \
	-b boot/grub/eltorito.img -no-emul-boot -boot-load-size 4 -boot-info-table --grub2-boot-info \
	--grub2-mbr "$HYBRID" \
	-eltorito-alt-boot -e boot/efiboot.img -no-emul-boot \
	-append_partition 2 0xef "$EFI" -appended_part_as_gpt \
	-o "$ISO" "$WORK/iso" 2>&1 | grep -vE '^xorriso : (UPDATE|NOTE)' || true
[ -s "$ISO" ] || { echo "ISO was not created"; exit 1; }
(cd "$BIN" && sha256sum "$(basename "$ISO")" > "$(basename "$ISO").sha256")
rm -rf "$WORK"
echo "Zurbax OS ISO: $ISO ($(du -h "$ISO" | cut -f1))"
