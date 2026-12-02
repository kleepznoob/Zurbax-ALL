################################################################################
#
# zurbax-flatpak
#
################################################################################

ZURBAX_FLATPAK_VERSION = 1.16.3
ZURBAX_FLATPAK_SOURCE = flatpak-$(ZURBAX_FLATPAK_VERSION).tar.xz
ZURBAX_FLATPAK_SITE = https://github.com/flatpak/flatpak/releases/download/$(ZURBAX_FLATPAK_VERSION)
ZURBAX_FLATPAK_LICENSE = LGPL-2.1+
ZURBAX_FLATPAK_LICENSE_FILES = COPYING
ZURBAX_FLATPAK_DEPENDENCIES = host-pkgconf host-libglib2 host-python3 host-python-pyparsing host-bison zurbax-ostree zurbax-appstream \
	bubblewrap xdg-dbus-proxy libarchive libcurl libxml2 json-glib gdk-pixbuf libgpgme libseccomp libfuse3 $(TARGET_NLS_DEPENDENCIES)
ZURBAX_FLATPAK_CONF_OPTS = \
	-Dsystem_fusermount=/usr/bin/fusermount3 \
	-Dhttp_backend=curl -Ddconf=disabled -Dmalcontent=disabled -Dsystem_helper=disabled \
	-Dsystemd=disabled -Dseccomp=enabled -Dselinux_module=disabled -Dgir=disabled \
	-Dgtkdoc=disabled -Ddocbook_docs=disabled -Dman=disabled -Dtests=false \
	-Dinstalled_tests=false -Dsystem_bubblewrap=/usr/bin/bwrap \
	-Dsystem_dbus_proxy=/usr/bin/xdg-dbus-proxy -Dxauth=disabled \
	-Dwayland_security_context=disabled -Dlibzstd=disabled -Dauto_sideloading=false \
	-Dgdm_env_file=false -Dsandboxed_triggers=false

# Flathub as the default remote for every user (user installs need no root).
define ZURBAX_FLATPAK_ADD_FLATHUB
	mkdir -p $(TARGET_DIR)/etc/flatpak/remotes.d
	$(INSTALL) -m 0644 $(BR2_EXTERNAL_ZURBAX_PATH)/package/zurbax-flatpak/flathub.flatpakrepo \
		$(TARGET_DIR)/etc/flatpak/remotes.d/flathub.flatpakrepo
endef
ZURBAX_FLATPAK_POST_INSTALL_TARGET_HOOKS += ZURBAX_FLATPAK_ADD_FLATHUB

$(eval $(meson-package))
