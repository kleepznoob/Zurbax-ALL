################################################################################
#
# zurbax-fonts
#
################################################################################

ZURBAX_FONTS_VERSION = 1.0
ZURBAX_FONTS_SITE = $(BR2_EXTERNAL_ZURBAX_PATH)/package/zurbax-fonts/files
ZURBAX_FONTS_SITE_METHOD = local
ZURBAX_FONTS_LICENSE = OFL-1.1
ZURBAX_FONTS_LICENSE_FILES = OFL.txt

define ZURBAX_FONTS_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0644 $(@D)/GoogleSansFlex.ttf $(TARGET_DIR)/usr/share/fonts/zurbax/GoogleSansFlex.ttf
	$(INSTALL) -D -m 0644 $(@D)/OFL.txt $(TARGET_DIR)/usr/share/licenses/google-sans-flex/OFL.txt
	$(INSTALL) -D -m 0644 $(@D)/SpaceGrotesk.ttf $(TARGET_DIR)/usr/share/fonts/zurbax/SpaceGrotesk.ttf
	$(INSTALL) -D -m 0644 $(@D)/OFL-SpaceGrotesk.txt $(TARGET_DIR)/usr/share/licenses/space-grotesk/OFL.txt
endef

$(eval $(generic-package))
