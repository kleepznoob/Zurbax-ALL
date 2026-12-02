################################################################################
#
# zurbax-appstream
#
################################################################################

ZURBAX_APPSTREAM_VERSION = 1.0.6
ZURBAX_APPSTREAM_SOURCE = AppStream-$(ZURBAX_APPSTREAM_VERSION).tar.xz
ZURBAX_APPSTREAM_SITE = https://www.freedesktop.org/software/appstream/releases
# the release tarball starts with "./AppStream-x.y.z/"
ZURBAX_APPSTREAM_STRIP_COMPONENTS = 2
ZURBAX_APPSTREAM_LICENSE = LGPL-2.1+
ZURBAX_APPSTREAM_LICENSE_FILES = COPYING
ZURBAX_APPSTREAM_INSTALL_STAGING = YES
ZURBAX_APPSTREAM_DEPENDENCIES = host-gperf host-pkgconf libglib2 libcurl libxml2 libyaml libxmlb $(TARGET_NLS_DEPENDENCIES)
ZURBAX_APPSTREAM_CONF_OPTS = \
	-Dstemming=false -Dsystemd=false -Dvapi=false -Dqt=false -Dcompose=false \
	-Dbash-completion=false -Dapt-support=false -Dgir=false -Dsvg-support=false \
	-Dzstd-support=false -Ddocs=false -Dapidocs=false -Dinstall-docs=false -Dman=false

$(eval $(meson-package))
