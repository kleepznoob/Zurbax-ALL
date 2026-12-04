################################################################################
#
# zurbax-alsa-ucm-conf
#
################################################################################

ZURBAX_ALSA_UCM_CONF_VERSION = 1.2.16
ZURBAX_ALSA_UCM_CONF_SOURCE = alsa-ucm-conf-$(ZURBAX_ALSA_UCM_CONF_VERSION).tar.bz2
ZURBAX_ALSA_UCM_CONF_SITE = https://www.alsa-project.org/files/pub/lib
ZURBAX_ALSA_UCM_CONF_LICENSE = BSD-3-Clause
ZURBAX_ALSA_UCM_CONF_LICENSE_FILES = LICENSE

define ZURBAX_ALSA_UCM_CONF_INSTALL_TARGET_CMDS
	mkdir -p $(TARGET_DIR)/usr/share/alsa
	rm -rf $(TARGET_DIR)/usr/share/alsa/ucm2
	cp -a $(@D)/ucm2 $(TARGET_DIR)/usr/share/alsa/ucm2
endef

$(eval $(generic-package))
