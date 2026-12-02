#!/bin/sh
# preinstall-apps.sh <target dir> <app list> <apps root>
# Installs the Flathub apps listed in app-packs.txt into <apps root>/var/lib/flatpak
# (bind-mounted at the image's /var/lib/flatpak while it runs), using the image's
# own flatpak in a chroot. post-image.sh packs <apps root> as a separate
# apps.sfs layered under the system at boot. Needs root and network.
# Skipped when ZURBAX_SKIP_APPS=1.
#
# If the build machine reaches the internet through a TLS-intercepting proxy,
# its CA is added to the image's trust store only for the duration of this
# script and removed again afterwards (see restore()).
set -e
T="$1"; LIST="$2"; APPS="${3:-}"
[ "${ZURBAX_SKIP_APPS:-0}" = 1 ] && { echo "preinstall-apps: skipped (ZURBAX_SKIP_APPS=1)"; exit 0; }
[ -x "$T/usr/bin/flatpak" ] || { echo "preinstall-apps: no flatpak in the image, skipped"; exit 0; }
[ -r "$LIST" ] || { echo "preinstall-apps: no app list"; exit 0; }

CA="$T/etc/ssl/certs/ca-certificates.crt"
BUILD_CA="${ZURBAX_BUILD_CA:-/root/.ccr/ca-bundle.crt}"
restore() {
	[ -f "$CA.zurbax-orig" ] && mv -f "$CA.zurbax-orig" "$CA"
	rm -f "$T/etc/resolv.conf.zurbax"
	for m in proc sys dev var/lib/flatpak; do umount "$T/$m" 2>/dev/null || true; done
}
trap restore EXIT INT TERM

mkdir -p "$T/proc" "$T/sys" "$T/dev" "$T/var/tmp" "$T/tmp"
if [ -n "$APPS" ]; then
	mkdir -p "$APPS/var/lib/flatpak" "$T/var/lib/flatpak"
	mount --bind "$APPS/var/lib/flatpak" "$T/var/lib/flatpak"
fi
mount --bind /dev "$T/dev"
mount -t proc proc "$T/proc"
mount -t sysfs sys "$T/sys" 2>/dev/null || true
if [ -n "${HTTPS_PROXY:-${https_proxy:-}}" ] && [ -r "$BUILD_CA" ]; then
	cp -p "$CA" "$CA.zurbax-orig"
	cat "$BUILD_CA" >>"$CA"
fi

apps=$(grep -v '^[[:space:]]*#' "$LIST" | tr -s ' \t\r' '\n' | grep -E '^[A-Za-z0-9_.-]+$' || true)
run() {
	chroot "$T" /usr/bin/env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin HOME=/root \
		https_proxy="${HTTPS_PROXY:-${https_proxy:-}}" HTTPS_PROXY="${HTTPS_PROXY:-${https_proxy:-}}" \
		http_proxy="${HTTP_PROXY:-${http_proxy:-}}" no_proxy="${NO_PROXY:-${no_proxy:-}}" \
		/usr/bin/flatpak "$@"
}
run remote-add --system --if-not-exists flathub /etc/flatpak/remotes.d/flathub.flatpakrepo
for a in $apps; do
	if run info --system "$a" >/dev/null 2>&1; then
		echo "preinstall-apps: $a already installed"
		continue
	fi
	echo "preinstall-apps: installing $a"
	run install --system -y --noninteractive flathub "$a" || echo "preinstall-apps: WARNING could not install $a" >&2
done
du -sh "${APPS:-$T}/var/lib/flatpak" 2>/dev/null || true
