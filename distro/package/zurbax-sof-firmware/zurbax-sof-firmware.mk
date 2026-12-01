################################################################################
#
# zurbax-sof-firmware
#
################################################################################

ZURBAX_SOF_FIRMWARE_VERSION = 2025.12
ZURBAX_SOF_FIRMWARE_SOURCE = sof-bin-$(ZURBAX_SOF_FIRMWARE_VERSION).tar.gz
ZURBAX_SOF_FIRMWARE_SITE = https://github.com/thesofproject/sof-bin/releases/download/v$(ZURBAX_SOF_FIRMWARE_VERSION)
ZURBAX_SOF_FIRMWARE_LICENSE = BSD-3-Clause (firmware), Intel firmware licence
ZURBAX_SOF_FIRMWARE_LICENSE_FILES = LICENCE.Intel LICENCE.NXP

define ZURBAX_SOF_FIRMWARE_INSTALL_TARGET_CMDS
	mkdir -p $(TARGET_DIR)/usr/lib/firmware/intel $(@D)/.tools
	cd $(@D) && FW_DEST=$(TARGET_DIR)/usr/lib/firmware/intel TOOLS_DEST=$(@D)/.tools ./install.sh
endef

$(eval $(generic-package))
