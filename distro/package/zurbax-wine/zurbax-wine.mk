################################################################################
#
# zurbax-wine (Wine with WoW64 for Zurbax OS, derived from Buildroot wine.mk)
#
################################################################################

# In Buildroot, Wine should be updated only on "stable" versions. This
# usually corresponds to version "X.0" (for initial stable releases)
# or "X.0.y" (for maintenance releases). Please avoid updating to a
# development version, unless it is absolutely needed (for example:
# incompatibility with another library and no maintenance stable
# version is available).
ZURBAX_WINE_VERSION = 11.0
ZURBAX_WINE_SOURCE = wine-$(ZURBAX_WINE_VERSION).tar.xz
ZURBAX_WINE_SITE = https://dl.winehq.org/wine/source/11.0
ZURBAX_WINE_LICENSE = LGPL-2.1+
ZURBAX_WINE_LICENSE_FILES = COPYING.LIB LICENSE
ZURBAX_WINE_CPE_ID_VENDOR = winehq
ZURBAX_WINE_SELINUX_MODULES = wine
ZURBAX_WINE_DEPENDENCIES = host-bison host-flex host-zurbax-wine
HOST_ZURBAX_WINE_DEPENDENCIES = host-bison host-flex

# Wine needs its own directory structure and tools for cross compiling
ZURBAX_WINE_CONF_OPTS = \
	--with-wine-tools=../host-zurbax-wine-$(ZURBAX_WINE_VERSION) \
	--disable-tests \
	--enable-archs=i386,x86_64 \
	--enable-tools \
	--without-capi \
	--without-coreaudio \
	--without-gettext \
	--without-gettextpo \
	--without-gphoto \
	--with-mingw \
	--without-opencl \
	--without-oss \
	--without-vulkan

# Wine uses a wrapper around gcc, and uses the value of --host to
# construct the filename of the gcc to call.  But for external
# toolchains, the GNU_TARGET_NAME tuple that we construct from our
# internal variables may differ from the actual gcc prefix for the
# external toolchains. So, we have to override whatever the gcc
# wrapper believes what the real gcc is named, and force the tuple of
# the external toolchain, not the one we compute in GNU_TARGET_NAME.
ifeq ($(BR2_TOOLCHAIN_EXTERNAL),y)
ZURBAX_WINE_CONF_OPTS += TARGETFLAGS="-b $(TOOLCHAIN_EXTERNAL_PREFIX)"
endif

ifeq ($(BR2_PACKAGE_ALSA_LIB),y)
ZURBAX_WINE_CONF_OPTS += --with-alsa
ZURBAX_WINE_DEPENDENCIES += alsa-lib
else
ZURBAX_WINE_CONF_OPTS += --without-alsa
endif

ifeq ($(BR2_PACKAGE_CUPS),y)
ZURBAX_WINE_CONF_OPTS += --with-cups
ZURBAX_WINE_DEPENDENCIES += cups
ZURBAX_WINE_CONF_ENV += CUPS_CONFIG=$(STAGING_DIR)/usr/bin/cups-config
else
ZURBAX_WINE_CONF_OPTS += --without-cups
endif

ifeq ($(BR2_PACKAGE_DBUS),y)
ZURBAX_WINE_CONF_OPTS += --with-dbus
ZURBAX_WINE_DEPENDENCIES += dbus
else
ZURBAX_WINE_CONF_OPTS += --without-dbus
endif

ifeq ($(BR2_PACKAGE_FFMPEG),y)
ZURBAX_WINE_CONF_OPTS += --with-ffmpeg
ZURBAX_WINE_DEPENDENCIES += ffmpeg
else
ZURBAX_WINE_CONF_OPTS += --without-ffmpeg
endif

ifeq ($(BR2_PACKAGE_FONTCONFIG),y)
ZURBAX_WINE_CONF_OPTS += --with-fontconfig
ZURBAX_WINE_DEPENDENCIES += fontconfig
else
ZURBAX_WINE_CONF_OPTS += --without-fontconfig
endif

# To support freetype in wine we also need freetype in host-zurbax-wine for the cross compiling tools
ifeq ($(BR2_PACKAGE_FREETYPE),y)
ZURBAX_WINE_CONF_OPTS += --with-freetype
HOST_ZURBAX_WINE_CONF_OPTS += --with-freetype
ZURBAX_WINE_DEPENDENCIES += freetype
HOST_ZURBAX_WINE_DEPENDENCIES += host-freetype
ZURBAX_WINE_CONF_ENV += FREETYPE_CONFIG=$(STAGING_DIR)/usr/bin/freetype-config
else
ZURBAX_WINE_CONF_OPTS += --without-freetype
HOST_ZURBAX_WINE_CONF_OPTS += --without-freetype
endif

ifeq ($(BR2_PACKAGE_GNUTLS),y)
ZURBAX_WINE_CONF_OPTS += --with-gnutls
ZURBAX_WINE_DEPENDENCIES += gnutls
else
ZURBAX_WINE_CONF_OPTS += --without-gnutls
endif

ifeq ($(BR2_PACKAGE_GST1_PLUGINS_BASE),y)
ZURBAX_WINE_CONF_OPTS += --with-gstreamer
ZURBAX_WINE_DEPENDENCIES += gst1-plugins-base
else
ZURBAX_WINE_CONF_OPTS += --without-gstreamer
endif

ifeq ($(BR2_PACKAGE_HAS_LIBGL),y)
ZURBAX_WINE_CONF_OPTS += --with-opengl
ZURBAX_WINE_DEPENDENCIES += libgl
else
ZURBAX_WINE_CONF_OPTS += --without-opengl
endif

ifeq ($(BR2_PACKAGE_LIBKRB5),y)
ZURBAX_WINE_CONF_OPTS += --with-krb5
ZURBAX_WINE_DEPENDENCIES += libkrb5
else
ZURBAX_WINE_CONF_OPTS += --without-krb5
endif

ifeq ($(BR2_PACKAGE_LIBPCAP),y)
ZURBAX_WINE_CONF_OPTS += --with-pcap
ZURBAX_WINE_DEPENDENCIES += libpcap
else
ZURBAX_WINE_CONF_OPTS += --without-pcap
endif

ifeq ($(BR2_PACKAGE_LIBUSB),y)
ZURBAX_WINE_CONF_OPTS += --with-usb
ZURBAX_WINE_DEPENDENCIES += libusb
else
ZURBAX_WINE_CONF_OPTS += --without-usb
endif

ifeq ($(BR2_PACKAGE_LIBV4L),y)
ZURBAX_WINE_CONF_OPTS += --with-v4l2
ZURBAX_WINE_DEPENDENCIES += libv4l
else
ZURBAX_WINE_CONF_OPTS += --without-v4l2
endif

ifeq ($(BR2_PACKAGE_PCSC_LITE),y)
ZURBAX_WINE_CONF_OPTS += --with-pcsclite
ZURBAX_WINE_DEPENDENCIES += pcsc-lite
else
ZURBAX_WINE_CONF_OPTS += --without-pcsclite
endif

ifeq ($(BR2_PACKAGE_PULSEAUDIO),y)
ZURBAX_WINE_CONF_OPTS += --with-pulse
ZURBAX_WINE_DEPENDENCIES += pulseaudio
else
ZURBAX_WINE_CONF_OPTS += --without-pulse
endif

ifeq ($(BR2_PACKAGE_SAMBA4),y)
ZURBAX_WINE_CONF_OPTS += --with-netapi
ZURBAX_WINE_DEPENDENCIES += samba4
else
ZURBAX_WINE_CONF_OPTS += --without-netapi
endif

ifeq ($(BR2_PACKAGE_SANE_BACKENDS),y)
ZURBAX_WINE_CONF_OPTS += --with-sane
ZURBAX_WINE_DEPENDENCIES += sane-backends
ZURBAX_WINE_CONF_ENV += SANE_CONFIG=$(STAGING_DIR)/usr/bin/sane-config
else
ZURBAX_WINE_CONF_OPTS += --without-sane
endif

ifeq ($(BR2_PACKAGE_SDL2),y)
ZURBAX_WINE_CONF_OPTS += --with-sdl
ZURBAX_WINE_DEPENDENCIES += sdl2
else
ZURBAX_WINE_CONF_OPTS += --without-sdl
endif

ifeq ($(BR2_PACKAGE_HAS_UDEV),y)
ZURBAX_WINE_CONF_OPTS += --with-udev
ZURBAX_WINE_DEPENDENCIES += udev
else
ZURBAX_WINE_CONF_OPTS += --without-udev
endif

ifeq ($(BR2_PACKAGE_WAYLAND),y)
ZURBAX_WINE_CONF_OPTS += --with-wayland
ZURBAX_WINE_DEPENDENCIES += wayland libxkbcommon
else
ZURBAX_WINE_CONF_OPTS += --without-wayland
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBX11),y)
ZURBAX_WINE_CONF_OPTS += --with-x
ZURBAX_WINE_DEPENDENCIES += xlib_libX11
else
ZURBAX_WINE_CONF_OPTS += --without-x
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXCOMPOSITE),y)
ZURBAX_WINE_CONF_OPTS += --with-xcomposite
ZURBAX_WINE_DEPENDENCIES += xlib_libXcomposite
else
ZURBAX_WINE_CONF_OPTS += --without-xcomposite
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXCURSOR),y)
ZURBAX_WINE_CONF_OPTS += --with-xcursor
ZURBAX_WINE_DEPENDENCIES += xlib_libXcursor
else
ZURBAX_WINE_CONF_OPTS += --without-xcursor
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXEXT),y)
ZURBAX_WINE_CONF_OPTS += --with-xshape --with-xshm
ZURBAX_WINE_DEPENDENCIES += xlib_libXext
else
ZURBAX_WINE_CONF_OPTS += --without-xshape --without-xshm
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXFIXES),y)
ZURBAX_WINE_CONF_OPTS += --with-xfixes
ZURBAX_WINE_DEPENDENCIES += xlib_libXfixes
else
ZURBAX_WINE_CONF_OPTS += --without-xfixes
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXI),y)
ZURBAX_WINE_CONF_OPTS += --with-xinput --with-xinput2
ZURBAX_WINE_DEPENDENCIES += xlib_libXi
else
ZURBAX_WINE_CONF_OPTS += --without-xinput --without-xinput2
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXINERAMA),y)
ZURBAX_WINE_CONF_OPTS += --with-xinerama
ZURBAX_WINE_DEPENDENCIES += xlib_libXinerama
else
ZURBAX_WINE_CONF_OPTS += --without-xinerama
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXRANDR),y)
ZURBAX_WINE_CONF_OPTS += --with-xrandr
ZURBAX_WINE_DEPENDENCIES += xlib_libXrandr
else
ZURBAX_WINE_CONF_OPTS += --without-xrandr
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXRENDER),y)
ZURBAX_WINE_CONF_OPTS += --with-xrender
ZURBAX_WINE_DEPENDENCIES += xlib_libXrender
else
ZURBAX_WINE_CONF_OPTS += --without-xrender
endif

ifeq ($(BR2_PACKAGE_XLIB_LIBXXF86VM),y)
ZURBAX_WINE_CONF_OPTS += --with-xxf86vm
ZURBAX_WINE_DEPENDENCIES += xlib_libXxf86vm
else
ZURBAX_WINE_CONF_OPTS += --without-xxf86vm
endif

# host-gettext is essential for .po file support in host-zurbax-wine wrc
ifeq ($(BR2_SYSTEM_ENABLE_NLS),y)
HOST_ZURBAX_WINE_DEPENDENCIES += host-gettext
HOST_ZURBAX_WINE_CONF_OPTS += --with-gettext --with-gettextpo
else
HOST_ZURBAX_WINE_CONF_OPTS += --without-gettext --without-gettextpo
endif

# Wine needs to enable 64-bit build tools on 64-bit host
ifeq ($(HOSTARCH),x86_64)
HOST_ZURBAX_WINE_CONF_OPTS += --enable-win64
endif

# Wine only needs the host tools to be built, so cut-down the
# build time by building just what we need.
define HOST_ZURBAX_WINE_BUILD_CMDS
	$(HOST_MAKE_ENV) $(MAKE) -C $(@D) __tooldeps__
endef

# Wine only needs its host variant to be built, not that it is
# installed, as it uses the tools from the build directory. But
# we have no way in Buildroot to state that a host package should
# not be installed. So, just provide an noop install command.
define HOST_ZURBAX_WINE_INSTALL_CMDS
	:
endef

# We are focused on the cross compiling tools, disable everything else
HOST_ZURBAX_WINE_CONF_OPTS += \
	--disable-tests \
	--disable-win16 \
	--without-alsa \
	--without-capi \
	--without-coreaudio \
	--without-cups \
	--without-dbus \
	--without-ffmpeg \
	--without-fontconfig \
	--without-gphoto \
	--without-gnutls \
	--without-gssapi \
	--without-gstreamer \
	--without-krb5 \
	--without-mingw \
	--without-netapi \
	--without-opencl \
	--without-opengl \
	--without-osmesa \
	--without-oss \
	--without-pcap \
	--without-pcsclite \
	--without-pulse \
	--without-sane \
	--without-sdl \
	--without-udev \
	--without-usb \
	--without-v4l2 \
	--without-vulkan \
	--without-wayland \
	--without-x \
	--without-xcomposite \
	--without-xcursor \
	--without-xfixes \
	--without-xinerama \
	--without-xinput \
	--without-xinput2 \
	--without-xrandr \
	--without-xrender \
	--without-xshape \
	--without-xshm \
	--without-xxf86vm

$(eval $(autotools-package))
$(eval $(host-autotools-package))
