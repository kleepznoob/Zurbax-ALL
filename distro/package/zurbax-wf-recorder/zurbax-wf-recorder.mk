################################################################################
#
# zurbax-wf-recorder
#
################################################################################

ZURBAX_WF_RECORDER_VERSION = 0.5.0
ZURBAX_WF_RECORDER_SOURCE = wf-recorder-$(ZURBAX_WF_RECORDER_VERSION).tar.xz
ZURBAX_WF_RECORDER_SITE = https://github.com/ammen99/wf-recorder/releases/download/v$(ZURBAX_WF_RECORDER_VERSION)
ZURBAX_WF_RECORDER_LICENSE = MIT
ZURBAX_WF_RECORDER_LICENSE_FILES = LICENSE
ZURBAX_WF_RECORDER_DEPENDENCIES = host-pkgconf wayland wayland-protocols ffmpeg libdrm mesa3d
ZURBAX_WF_RECORDER_CONF_OPTS = -Ddefault_codec=libx264 -Dpulse=disabled

ifeq ($(BR2_PACKAGE_PIPEWIRE),y)
ZURBAX_WF_RECORDER_DEPENDENCIES += pipewire
ZURBAX_WF_RECORDER_CONF_OPTS += -Dpipewire=enabled -Ddefault_audio_backend=pipewire
else
ZURBAX_WF_RECORDER_CONF_OPTS += -Dpipewire=disabled
endif

$(eval $(meson-package))
