################################################################################
#
# zurbax-ostree
#
################################################################################

ZURBAX_OSTREE_VERSION = 2026.1
ZURBAX_OSTREE_SOURCE = libostree-$(ZURBAX_OSTREE_VERSION).tar.xz
ZURBAX_OSTREE_SITE = https://github.com/ostreedev/ostree/releases/download/v$(ZURBAX_OSTREE_VERSION)
ZURBAX_OSTREE_LICENSE = LGPL-2.0+
ZURBAX_OSTREE_LICENSE_FILES = COPYING
ZURBAX_OSTREE_INSTALL_STAGING = YES
ZURBAX_OSTREE_DEPENDENCIES = host-bison host-pkgconf host-libglib2 libglib2 libcurl libarchive libgpgme xz zlib openssl util-linux e2fsprogs
ZURBAX_OSTREE_CONF_OPTS = \
	--with-curl --without-soup --without-soup3 --with-gpgme \
	--with-crypto=openssl --without-composefs --without-libsystemd \
	--without-selinux --without-smack --without-avahi --without-dracut \
	--without-mkinitcpio --disable-gtk-doc --disable-man --disable-introspection --disable-rofiles-fuse \
	--disable-rust --disable-glibtest

$(eval $(autotools-package))
