#!/usr/bin/bash
# Runs inside the image build (zurbax/Containerfile), on top of Universal
# Blue's minimal Fedora base (base-main: Fedora's signed kernel, no desktop).
# Adds the NVIDIA driver (NVIDIA=1), the hardware and gaming basics, and
# Zurbax OS itself, which boots straight into its own desktop.
set -euo pipefail
Z=/tmp/zurbax
D=$Z/distro/package
AK=/tmp/akmods-rpms
say() { printf '\n== %s\n' "$*"; }

say "base"
grep -E '^(NAME|VERSION_ID)=' /usr/lib/os-release
rpm -q kernel-core

say "hardware, sound, network and gaming basics"
dnf5 -y install --setopt=install_weak_deps=False --skip-unavailable \
	sway foot firefox xdg-desktop-portal-wlr xdg-desktop-portal-gtk \
	wf-recorder grim brightnessctl python3 greetd \
	NetworkManager NetworkManager-wifi NetworkManager-bluetooth wpa_supplicant iwlwifi-mvm-firmware \
	bluez bluez-obexd linux-firmware alsa-ucm alsa-sof-firmware \
	pipewire wireplumber pipewire-pulseaudio pipewire-alsa pipewire-jack-audio-connection-kit \
	mesa-dri-drivers mesa-vulkan-drivers vulkan-loader mesa-va-drivers \
	flatpak xdg-user-dirs polkit udisks2 upower power-profiles-daemon dbus-tools \
	gamemode exfatprogs ntfs-3g unzip zip zstd mokutil \
	google-noto-sans-fonts google-noto-emoji-fonts jetbrains-mono-fonts-all adwaita-icon-theme
# the ones Zurbax can't run without (a package name that changed is skipped above)
rpm -q sway firefox greetd NetworkManager pipewire wireplumber flatpak python3 mesa-dri-drivers

say "desktop: Zurbax bar, launcher and setup need these"
dnf5 -y install --setopt=install_weak_deps=False --skip-unavailable \
	gtk4 gtk4-layer-shell json-glib mako swaylock swayidle swaybg slurp wl-clipboard libnotify rsms-inter-fonts brightnessctl \
	nautilus pavucontrol NetworkManager-tui wdisplays playerctl polkit-gnome xdg-utils util-linux
rpm -q gtk4 gtk4-layer-shell json-glib mako swaylock swayidle swaybg

say "developer tools"
dnf5 -y install --setopt=install_weak_deps=False --skip-unavailable \
	git git-lfs gh neovim tmux zsh ripgrep fd-find fzf bat eza zoxide btop htop jq direnv just \
	gcc gcc-c++ clang clang-tools-extra gdb make cmake meson ninja-build pkgconf-pkg-config autoconf automake libtool \
	python3-pip python3-devel pipx nodejs npm golang rust cargo rustfmt clippy \
	podman podman-compose podman-docker distrobox toolbox
rpm -q git gh neovim gcc clang nodejs golang cargo podman distrobox
# VS Code, from Microsoft's own repository (signed packages)
rpm --import https://packages.microsoft.com/keys/microsoft.asc
printf '%s\n' "[code]" "name=Visual Studio Code" "baseurl=https://packages.microsoft.com/yumrepos/vscode" \
	"enabled=1" "gpgcheck=1" "gpgkey=https://packages.microsoft.com/keys/microsoft.asc" >/etc/yum.repos.d/vscode.repo
dnf5 -y install code
rpm -q code
sed -i 's/^enabled=1/enabled=0/' /etc/yum.repos.d/vscode.repo   # new versions come with new Zurbax images
# the window system: Wayfire (floating windows with minimize, maximize and
# close, animations, blur); Fedora's sway stays as the fallback for machines
# without a working GPU driver
dnf5 -y install --setopt=install_weak_deps=False wayfire xorg-x11-server-Xwayland adwaita-cursor-theme
# for zurbax-doctor: graphics card names and the Secure Boot key
dnf5 -y install --setopt=install_weak_deps=False --skip-unavailable pciutils mokutil
wayfire --version
rpm -q sway wayfire   # (sway itself can't run here: it has file capabilities)

if [ "${NVIDIA:-0}" = 1 ]; then
	say "NVIDIA driver (Universal Blue's signed akmods, their install steps)"
	. $AK/kmods/nvidia-vars
	have=$(rpm -q --qf '%{VERSION}-%{RELEASE}.%{ARCH}\n' kernel-core | head -1)
	if [ "$have" != "$KERNEL_VERSION" ]; then
		echo "The base's kernel ($have) is not the one the NVIDIA driver was built for ($KERNEL_VERSION)."
		echo "Rebuild when Universal Blue's base-main and akmods-nvidia-open match again."
		exit 1
	fi
	AKMODNV_PATH=$AK IMAGE_NAME=base bash $AK/ublue-os/nvidia-install.sh
	# no early boot with nouveau, and modesetting for Wayland
	if ! grep -rqs nouveau /usr/lib/bootc/kargs.d; then
		mkdir -p /usr/lib/bootc/kargs.d
		printf 'kargs = ["rd.driver.blacklist=nouveau", "modprobe.blacklist=nouveau", "nvidia-drm.modeset=1", "nvidia-drm.fbdev=1"]\n' \
			>/usr/lib/bootc/kargs.d/00-zurbax-nvidia.toml
	fi
	cat /usr/lib/bootc/kargs.d/*.toml
	rpm -q kmod-nvidia nvidia-driver
fi

say "Secure Boot key for the driver (enrolled by the installer)"
key=$(ls /etc/pki/akmods/certs/*.der 2>/dev/null | head -1 || true)
echo "key: ${key:-none}"
if [ "${NVIDIA:-0}" = 1 ] && [ -z "$key" ]; then echo "no akmods signing key in the image"; exit 1; fi

say "boot: the Zurbax splash, a quiet start, and the boot menu's look"
# the splash (Plymouth): the Zurbax mark and pulsing dots, no text
dnf5 -y install --setopt=install_weak_deps=False plymouth plymouth-plugin-script
install -d /usr/share/plymouth/themes/zurbax
install -m 0644 $Z/edition/boot/plymouth/zurbax/* /usr/share/plymouth/themes/zurbax/
if [ -f /usr/share/plymouth/plymouthd.defaults ]; then
	sed -i 's/^Theme=.*/Theme=zurbax/' /usr/share/plymouth/plymouthd.defaults
fi
mkdir -p /etc/plymouth && printf '[Daemon]\nTheme=zurbax\n' > /etc/plymouth/plymouthd.conf
# a start with no text on the screen (also set by the installer for the first start)
install -D -m 0644 $Z/edition/boot/installed/20-zurbax-quiet.toml /usr/lib/bootc/kargs.d/20-zurbax-quiet.toml
# the boot menu: hidden; hold Z at power-on for it (Zurbax OS, other drives,
# UEFI Settings, Exit). Its look is copied onto /boot at each start.
install -d /usr/share/zurbax/boot
cp -r $Z/edition/boot/grub-theme /usr/share/zurbax/boot/grub-theme
install -D -m 0755 $Z/edition/boot/installed/zurbax-boot-theme /usr/libexec/zurbax/zurbax-boot-theme
install -m 0644 $Z/edition/boot/installed/zurbax-boot-theme.service /usr/lib/systemd/system/
systemctl enable zurbax-boot-theme.service
static=/usr/lib/bootupd/grub2-static/configs.d
if [ -d "$static" ]; then
	echo "boot menu parts before: $(ls $static | tr '\n' ' ')"
	install -m 0644 $Z/edition/boot/installed/99_zurbax.cfg $Z/edition/boot/installed/30_uefi-firmware.cfg "$static/"
	echo "boot menu parts now: $(ls $static | tr '\n' ' ')"
else
	echo "no $static here: the boot menu keeps Fedora's look"
fi

say "boot image (initramfs) with the drivers"
kver=$(ls /usr/lib/modules | head -1)
dracut --no-hostonly --kver "$kver" --reproducible --zstd -v --add "ostree plymouth" -f "/usr/lib/modules/$kver/initramfs.img" 2>&1 | tail -3

say "the look of every app: Inter, dark"
# Inter (an original, open typeface) for the interface, JetBrains Mono for code
cat >/usr/share/glib-2.0/schemas/zz-zurbax.gschema.override <<'EOC'
[org.gnome.desktop.interface]
font-name='Inter 11'
document-font-name='Inter 11'
monospace-font-name='JetBrains Mono 10'
color-scheme='prefer-dark'
gtk-theme='Adwaita-dark'
font-antialiasing='rgba'
font-hinting='slight'

[org.gnome.desktop.wm.preferences]
button-layout=':minimize,maximize,close'
EOC
glib-compile-schemas /usr/share/glib-2.0/schemas
for v in 3.0 4.0; do
	install -d /etc/gtk-$v
	printf '[Settings]\ngtk-font-name=Inter 11\ngtk-application-prefer-dark-theme=1\ngtk-decoration-layout=:minimize,maximize,close\n' >/etc/gtk-$v/settings.ini
done
fc-list | grep -qi "Inter" && echo "Inter installed"

say "Zurbax desktop (native: bar, launcher, setup; themes)"
install -m 0755 $Z/desktop-out/usr/bin/zurbax-bar $Z/desktop-out/usr/bin/zurbax-dock $Z/desktop-out/usr/bin/zurbax-launchpad \
	$Z/desktop-out/usr/bin/zurbax-desktop $Z/desktop-out/usr/bin/zurbax-launcher $Z/desktop-out/usr/bin/zurbax-setup /usr/bin/
# the installer is kept in the image only so the ISO build can copy it onto the
# install USB (it runs there, in Fedora's installer environment)
install -D -m 0755 $Z/desktop-out/usr/libexec/zurbax/zurbax-installer /usr/libexec/zurbax/zurbax-installer
for f in $Z/edition-desktop/scripts/zurbax-*; do install -m 0755 "$f" /usr/bin/; done
install -D -m 0644 $Z/edition-desktop/scripts/zurbax-dev.sh /etc/profile.d/zurbax-dev.sh
mkdir -p /usr/share/zurbax
rm -rf /usr/share/zurbax/themes /usr/share/zurbax/templates
cp -a $Z/edition-desktop/themes $Z/edition-desktop/templates /usr/share/zurbax/
zurbax-theme --system zurbax
ls /usr/share/zurbax/current
install -D -m 0644 $Z/edition-desktop/sway/config /etc/zurbax/sway.conf

mkdir -p /etc/zurbax/sway.d
install -D -m 0755 $D/zurbax-shell/files/zurbax-session /usr/bin/zurbax-session
for f in $Z/edition-desktop/data/*.desktop; do install -D -m 0644 "$f" /usr/share/applications/; done
zurbax-bar --help >/dev/null 2>&1 || true
ldd /usr/bin/zurbax-bar | grep -E 'layer-shell|not found'

say "Zurbax tools"
for f in zurbax zfetch zbridge zurbax-anticheat-check; do
	install -D -m 0755 $D/zurbax-tools/files/$f /usr/bin/$f
done
install -D -m 0644 $D/zurbax-tools/files/zfetch-logo.ans /usr/share/zurbax/zfetch-logo.ans
for f in zbridge-peinfo zurbax-perf zurbax-mount zurbax-timezone; do
	install -D -m 0755 $D/zurbax-tools/files/$f /usr/libexec/zurbax/$f
done
install -D -m 0755 $Z/edition/files/zurbax-checkpass /usr/libexec/zurbax/zurbax-checkpass
install -D -m 0644 $D/zurbax-tools/files/zbridge.svg /usr/share/icons/hicolor/scalable/apps/zbridge.svg
install -D -m 0644 $D/zurbax-tools/files/zbridge-open.desktop /usr/share/applications/zbridge-open.desktop
install -D -m 0440 $Z/edition/files/20-zurbax-sudoers /etc/sudoers.d/20-zurbax
visudo -cf /etc/sudoers.d/20-zurbax

say "fonts and app settings"
install -D -m 0644 $D/zurbax-fonts/files/GoogleSansFlex.ttf /usr/share/fonts/zurbax/GoogleSansFlex.ttf
install -D -m 0644 $D/zurbax-fonts/files/SpaceGrotesk.ttf /usr/share/fonts/zurbax/SpaceGrotesk.ttf
fc-cache -f /usr/share/fonts/zurbax
OV=$Z/distro/board/zurbax/rootfs-overlay
install -D -m 0644 $OV/etc/xdg/foot/foot.ini /etc/xdg/foot/foot.ini
install -D -m 0644 $OV/etc/fonts/conf.d/60-zurbax.conf /etc/fonts/conf.d/60-zurbax.conf

say "only the Zurbax session, logged in at boot (greetd)"
install -D -m 0644 $Z/edition/files/zurbax.desktop /usr/share/wayland-sessions/zurbax.desktop
for f in /usr/share/wayland-sessions/*.desktop /usr/share/xsessions/*.desktop; do
	[ -e "$f" ] || continue
	case "$(basename "$f")" in zurbax.desktop) ;; *) echo "removing session $f"; rm -f "$f" ;; esac
done
install -D -m 0755 $Z/edition/files/zurbax-autologin /usr/libexec/zurbax/zurbax-autologin
install -D -m 0644 $Z/edition/files/zurbax-autologin.service /usr/lib/systemd/system/zurbax-autologin.service
# the graphics card always gets a driver: nouveau when NVIDIA's can't take it
install -D -m 0755 $Z/edition/files/zurbax-gpu-check /usr/libexec/zurbax/zurbax-gpu-check
install -D -m 0644 $Z/edition/files/zurbax-gpu-check.service /usr/lib/systemd/system/zurbax-gpu-check.service
ln -sf ../zurbax-gpu-check.service /usr/lib/systemd/system/multi-user.target.wants/zurbax-gpu-check.service
systemctl enable zurbax-autologin.service greetd.service NetworkManager.service bluetooth.service
systemctl set-default graphical.target
# The installer can set the default boot target to text (multi-user) in /etc,
# e.g. for a text-mode install. Zurbax starts its login from /usr as well, so
# it comes up either way, and greetd takes screen 1 from the text console.
mkdir -p /usr/lib/systemd/system/multi-user.target.wants /usr/lib/systemd/system/greetd.service.d
ln -sf ../greetd.service /usr/lib/systemd/system/multi-user.target.wants/greetd.service
ln -sf ../zurbax-autologin.service /usr/lib/systemd/system/multi-user.target.wants/zurbax-autologin.service
cat >/usr/lib/systemd/system/greetd.service.d/10-zurbax.conf <<'EOC'
[Unit]
After=systemd-user-sessions.service zurbax-autologin.service
Conflicts=getty@tty1.service kmsconvt@tty1.service autovt@tty1.service
After=getty@tty1.service kmsconvt@tty1.service autovt@tty1.service
EOC
echo "display manager: $(readlink -f /etc/systemd/system/display-manager.service 2>/dev/null || echo none)"

say "tools that aren't part of Zurbax out of the app list"
for f in /usr/share/applications/*.desktop; do
	n=$(basename "$f" .desktop)
	case "$n" in
		*ublue*|*ujust*|htop|nvtop|btop|foot|footclient|foot-server|nvidia-settings)
			grep -q '^NoDisplay=true' "$f" || { echo "hiding $n"; sed -i '/^\[Desktop Entry\]/a NoDisplay=true' "$f"; } ;;
	esac
done

# Apps are not in the image or on the ISO: the first-boot setup (desktop/setup)
# offers a list to pick from and installs them from Flathub.

say "the base's own tools out of the way"
# base-main's command tool (ujust), its welcome banner and its own updater:
# Zurbax has its own; the kernel and driver updates come with new Zurbax images.
for f in /usr/bin/ujust /usr/bin/ujust-*; do
	if [ -e "$f" ]; then echo "removing $f"; rm -f "$f"; fi
done
rm -rf /usr/share/ublue-os/just /usr/share/bash-completion/completions/ujust \
	/usr/share/fish/vendor_completions.d/ujust.fish /usr/share/zsh/site-functions/_ujust
for u in ublue-flatpak-manager.service ublue-update.timer uupd.timer rpm-ostreed-automatic.timer; do
	if [ -e /usr/lib/systemd/system/$u ]; then echo "masking $u"; ln -sf /dev/null /etc/systemd/system/$u; fi
done
rm -fv /etc/xdg/autostart/*ublue*

say "Zurbax name and look at boot"
# ID=fedora: the installer builder only knows real distributions.
sed -i -e 's/^NAME=.*/NAME="Zurbax OS"/' -e 's/^PRETTY_NAME=.*/PRETTY_NAME="Zurbax OS"/' -e 's/^ID=.*/ID=fedora/' /usr/lib/os-release
sed -i -E '/[Bb]azzite|[Uu]blue|[Uu]niversal ?[Bb]lue/d' /usr/lib/os-release
echo zurbax > /etc/hostname
sed -i '/^DEFAULT_HOSTNAME=/d' /usr/lib/os-release
echo 'DEFAULT_HOSTNAME="zurbax"' >> /usr/lib/os-release
# the base's terminal welcome banner
for f in /etc/profile.d/*motd* /etc/profile.d/*ublue* /usr/etc/profile.d/*motd*; do
	if [ -e "$f" ]; then echo "removing banner $f"; rm -f "$f"; fi
done
grep -rls -i 'user-motd' /etc/profile.d /etc/bashrc /etc/bash.bashrc /etc/fish/conf.d 2>/dev/null | sed 's/^/banner hook still in /' || true
mkdir -p /etc/skel/.config && touch /etc/skel/.config/no-show-user-motd
grep -E '^(NAME|PRETTY_NAME|ID|ID_LIKE|VERSION_ID)=' /usr/lib/os-release

say "anything of the base still in sight"
grep -i -E 'ublue|universal blue' /usr/lib/os-release | sed 's,^,os-release: ,' || true
ls /usr/bin | grep -i -E 'ublue|ujust|bazzite' | sed 's,^,command: ,' || true
ls /usr/share/wayland-sessions /etc/xdg/autostart 2>/dev/null | sed 's,^,  ,' || true

say "done"
