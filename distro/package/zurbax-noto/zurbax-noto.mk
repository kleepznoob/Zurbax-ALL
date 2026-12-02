################################################################################
#
# zurbax-noto: Noto Sans CJK + Noto Sans Devanagari (Regular and Bold)
#
################################################################################

ZURBAX_NOTO_VERSION = 2.004
ZURBAX_NOTO_SITE = https://github.com/notofonts/noto-cjk/releases/download/Sans$(ZURBAX_NOTO_VERSION)
ZURBAX_NOTO_SOURCE = 03_NotoSansCJK-OTC.zip
ZURBAX_NOTO_DEVA = NotoSansDevanagari-v2.006.zip
ZURBAX_NOTO_EXTRA_DOWNLOADS = \
	https://github.com/notofonts/devanagari/releases/download/NotoSansDevanagari-v2.006/$(ZURBAX_NOTO_DEVA)
ZURBAX_NOTO_LICENSE = OFL-1.1
ZURBAX_NOTO_LICENSE_FILES = LICENSE

define ZURBAX_NOTO_EXTRACT_CMDS
	$(UNZIP) -o -d $(@D) $(ZURBAX_NOTO_DL_DIR)/$(ZURBAX_NOTO_SOURCE) \
		NotoSansCJK-Regular.ttc NotoSansCJK-Bold.ttc LICENSE
	$(UNZIP) -o -j -d $(@D)/deva $(ZURBAX_NOTO_DL_DIR)/$(ZURBAX_NOTO_DEVA) \
		NotoSansDevanagari/hinted/ttf/NotoSansDevanagari-Regular.ttf \
		NotoSansDevanagari/hinted/ttf/NotoSansDevanagari-Bold.ttf OFL.txt
endef

define ZURBAX_NOTO_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0644 $(@D)/NotoSansCJK-Regular.ttc $(TARGET_DIR)/usr/share/fonts/noto/NotoSansCJK-Regular.ttc
	$(INSTALL) -D -m 0644 $(@D)/NotoSansCJK-Bold.ttc $(TARGET_DIR)/usr/share/fonts/noto/NotoSansCJK-Bold.ttc
	$(INSTALL) -D -m 0644 $(@D)/deva/NotoSansDevanagari-Regular.ttf $(TARGET_DIR)/usr/share/fonts/noto/NotoSansDevanagari-Regular.ttf
	$(INSTALL) -D -m 0644 $(@D)/deva/NotoSansDevanagari-Bold.ttf $(TARGET_DIR)/usr/share/fonts/noto/NotoSansDevanagari-Bold.ttf
	$(INSTALL) -D -m 0644 $(@D)/LICENSE $(TARGET_DIR)/usr/share/licenses/noto/LICENSE
	$(INSTALL) -D -m 0644 $(@D)/deva/OFL.txt $(TARGET_DIR)/usr/share/licenses/noto/OFL-devanagari.txt
endef

$(eval $(generic-package))
