################################################################################
#
# zurbax-sway (sway without the systemd-only tray, derived from Buildroot sway.mk)
#
################################################################################

ZURBAX_SWAY_VERSION = 1.12
ZURBAX_SWAY_SOURCE = sway-$(ZURBAX_SWAY_VERSION).tar.gz
ZURBAX_SWAY_SITE = https://github.com/swaywm/sway/releases/download/$(ZURBAX_SWAY_VERSION)
ZURBAX_SWAY_LICENSE = MIT
ZURBAX_SWAY_LICENSE_FILES = LICENSE
ZURBAX_SWAY_DEPENDENCIES = host-pkgconf wlroots json-c pcre2 cairo pango
ZURBAX_SWAY_CONF_OPTS = \
	-Dwerror=false \
	-Dzsh-completions=false \
	-Dfish-completions=false \
	-Dman-pages=disabled

ifeq ($(BR2_PACKAGE_GDK_PIXBUF),y)
ZURBAX_SWAY_CONF_OPTS += -Dgdk-pixbuf=enabled
ZURBAX_SWAY_DEPENDENCIES += gdk-pixbuf
else
ZURBAX_SWAY_CONF_OPTS += -Dgdk-pixbuf=disabled
endif

ifeq ($(BR2_PACKAGE_BASH_COMPLETION),y)
ZURBAX_SWAY_CONF_OPTS += -Dbash-completions=true
else
ZURBAX_SWAY_CONF_OPTS += -Dbash-completions=false
endif

ifeq ($(BR2_PACKAGE_ZURBAX_SWAYBG_NEVER),y)
ZURBAX_SWAY_CONF_OPTS += -Ddefault-wallpaper=true
else
ZURBAX_SWAY_CONF_OPTS += -Ddefault-wallpaper=false
endif

ifeq ($(BR2_PACKAGE_ZURBAX_SWAY_SWAYBAR_NEVER),y)
ZURBAX_SWAY_CONF_OPTS += -Dswaybar=true
else
ZURBAX_SWAY_CONF_OPTS += -Dswaybar=false
endif

ifeq ($(BR2_PACKAGE_ZURBAX_SWAY),y)
ZURBAX_SWAY_CONF_OPTS += -Dswaynag=true
else
ZURBAX_SWAY_CONF_OPTS += -Dswaynag=false
endif

ifeq ($(BR2_PACKAGE_ZURBAX_SWAY_TRAY_NEVER),y)
ZURBAX_SWAY_CONF_OPTS += -Dtray=enabled
else
ZURBAX_SWAY_CONF_OPTS += -Dtray=disabled
endif

$(eval $(meson-package))
