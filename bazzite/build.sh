#!/usr/bin/bash
# Runs inside the image build (bazzite/Containerfile), on top of Bazzite.
# Puts Zurbax OS on it and hides Bazzite's own desktop, login screen and
# branding: the PC boots straight into Zurbax. Bazzite's kernel, drivers,
# Secure Boot keys and gaming setup stay as they are (that is what Easy
# Anti-Cheat for Linux checks), so nothing below touches the kernel, its
# modules or the boot chain.
set -euo pipefail
Z=/tmp/zurbax
D=$Z/distro/package
say() { printf '\n== %s\n' "$*"; }

say "packages"
dnf5 -y install --setopt=install_weak_deps=False \
	sway foot firefox xdg-desktop-portal-wlr xdg-desktop-portal-gtk \
	wf-recorder grim brightnessctl python3
# our sway: 1.12 with the Zurbax title bar buttons (built in the first stage)
install -m 0755 $Z/sway /usr/bin/sway
sway --version

say "Zurbax shell and services"
rm -rf /usr/share/zurbax/shell
mkdir -p /usr/share/zurbax/shell
cp -a $Z/os/. /usr/share/zurbax/shell/
install -D -m 0755 $D/zurbax-shell/hostd/zurbax-hostd /usr/bin/zurbax-hostd
for f in zurbax-session zurbax-shell-run zurbax-shellctl; do
	install -D -m 0755 $D/zurbax-shell/files/$f /usr/bin/$f
done
install -D -m 0644 $D/zurbax-shell/files/sway.conf /etc/zurbax/sway.conf
mkdir -p /etc/zurbax/sway.d
install -D -m 0644 $D/zurbax-shell/files/user.js /usr/share/zurbax/firefox-shell/user.js
install -D -m 0644 $D/zurbax-shell/files/userChrome.css /usr/share/zurbax/firefox-shell/userChrome.css
install -D -m 0644 $D/firefox-bin/policies.json /etc/firefox/policies/policies.json

say "Zurbax tools"
for f in zurbax zfetch zbridge zurbax-anticheat-check; do
	install -D -m 0755 $D/zurbax-tools/files/$f /usr/bin/$f
done
install -D -m 0644 $D/zurbax-tools/files/zfetch-logo.ans /usr/share/zurbax/zfetch-logo.ans
for f in zbridge-peinfo zurbax-perf zurbax-mount zurbax-timezone; do
	install -D -m 0755 $D/zurbax-tools/files/$f /usr/libexec/zurbax/$f
done
install -D -m 0755 $Z/bazzite/files/zurbax-checkpass /usr/libexec/zurbax/zurbax-checkpass
install -D -m 0644 $D/zurbax-tools/files/zbridge.svg /usr/share/icons/hicolor/scalable/apps/zbridge.svg
install -D -m 0644 $D/zurbax-tools/files/zbridge-open.desktop /usr/share/applications/zbridge-open.desktop
install -D -m 0440 $Z/bazzite/files/20-zurbax-sudoers /etc/sudoers.d/20-zurbax
visudo -cf /etc/sudoers.d/20-zurbax

say "fonts and app settings"
install -D -m 0644 $D/zurbax-fonts/files/GoogleSansFlex.ttf /usr/share/fonts/zurbax/GoogleSansFlex.ttf
install -D -m 0644 $D/zurbax-fonts/files/SpaceGrotesk.ttf /usr/share/fonts/zurbax/SpaceGrotesk.ttf
fc-cache -f /usr/share/fonts/zurbax
OV=$Z/distro/board/zurbax/rootfs-overlay
install -D -m 0644 $OV/etc/xdg/foot/foot.ini /etc/xdg/foot/foot.ini
install -D -m 0644 $OV/etc/fonts/conf.d/60-zurbax.conf /etc/fonts/conf.d/60-zurbax.conf

say "only the Zurbax session, logged in at boot"
install -D -m 0644 $Z/bazzite/files/zurbax.desktop /usr/share/wayland-sessions/zurbax.desktop
for f in /usr/share/wayland-sessions/*.desktop /usr/share/xsessions/*.desktop; do
	[ -e "$f" ] || continue
	case "$(basename "$f")" in zurbax.desktop) ;; *) echo "removing session $f"; rm -f "$f" ;; esac
done
install -D -m 0755 $Z/bazzite/files/zurbax-autologin /usr/libexec/zurbax/zurbax-autologin
install -D -m 0644 $Z/bazzite/files/zurbax-autologin.service /usr/lib/systemd/system/zurbax-autologin.service
systemctl enable zurbax-autologin.service
echo "display manager: $(readlink -f /etc/systemd/system/display-manager.service 2>/dev/null || echo none)"
ls -d /usr/lib/sddm/sddm.conf.d /etc/sddm.conf* /usr/lib/plasmalogin* /etc/plasmalogin* /usr/share/plasmalogin* 2>/dev/null || true
grep -rs -A3 '^\[Autologin\]' /etc/sddm.conf /etc/sddm.conf.d /usr/lib/sddm /etc/plasmalogin.conf /etc/plasmalogin.conf.d /usr/lib/plasmalogin* || true

say "Bazzite and KDE apps out of the app list"
# The apps stay installed (Bazzite's tools use some of them); they just don't
# show up in the Zurbax launcher. Steam, Lutris and the like stay visible.
for f in /usr/share/applications/*.desktop; do
	n=$(basename "$f" .desktop)
	case "$n" in
		org.kde.*|kde-*|kcm_*|*plasma*|bazzite*|*ujust*|steamos*|systemsettings|*sddm*|*yafti*|waydroid*|*IBus*|ibus*|htop|nvtop|btop|org.gnome.Ptyxis|foot|footclient|foot-server)
			grep -q '^NoDisplay=true' "$f" || { echo "hiding $n"; sed -i '/^\[Desktop Entry\]/a NoDisplay=true' "$f"; } ;;
	esac
done

# Apps (bazzite/apps.txt) are not in the image: the installer ISO carries a
# compressed copy and installs them at the end of the install (see
# installer/mirror-apps.sh and the kickstart in the workflow).

say "Zurbax name and look at boot"
# ID=fedora: Bazzite is Fedora underneath, and the installer builder only knows
# real distributions. The kernel, drivers and Secure Boot keys (what Easy
# Anti-Cheat checks) stay Bazzite's; ZURBAX_BASE records what's underneath.
sed -i -e 's/^NAME=.*/NAME="Zurbax OS"/' -e 's/^PRETTY_NAME=.*/PRETTY_NAME="Zurbax OS"/' -e 's/^ID=.*/ID=fedora/' /usr/lib/os-release
grep -q '^ZURBAX_BASE=' /usr/lib/os-release || echo 'ZURBAX_BASE=bazzite' >> /usr/lib/os-release
echo zurbax > /etc/hostname
sed -i '/^DEFAULT_HOSTNAME=/d' /usr/lib/os-release
echo 'DEFAULT_HOSTNAME="zurbax"' >> /usr/lib/os-release
# Bazzite's terminal welcome banner ("Welcome to Bazzite", ujust tips)
for f in /etc/profile.d/*motd* /etc/profile.d/*ublue* /usr/etc/profile.d/*motd*; do
	if [ -e "$f" ]; then echo "removing banner $f"; rm -f "$f"; fi
done
grep -rls -i 'user-motd' /etc/profile.d /etc/bashrc /etc/bash.bashrc /etc/fish/conf.d 2>/dev/null | sed 's/^/banner hook still in /' || true
mkdir -p /etc/skel/.config && touch /etc/skel/.config/no-show-user-motd
grep -E '^(NAME|PRETTY_NAME|ID|ID_LIKE|VERSION_ID)=' /usr/lib/os-release

say "done"
