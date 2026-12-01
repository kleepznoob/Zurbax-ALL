################################################################################
#
# firefox-bin
#
################################################################################

FIREFOX_BIN_VERSION = 161.0
FIREFOX_BIN_SOURCE = firefox-$(FIREFOX_BIN_VERSION).tar.xz
FIREFOX_BIN_SITE = https://ftp.mozilla.org/pub/firefox/releases/$(FIREFOX_BIN_VERSION)/linux-x86_64/en-US
FIREFOX_BIN_LICENSE = MPL-2.0
FIREFOX_BIN_DEPENDENCIES = libgtk3 dbus alsa-lib

define FIREFOX_BIN_INSTALL_TARGET_CMDS
	rm -rf $(TARGET_DIR)/usr/lib/firefox
	mkdir -p $(TARGET_DIR)/usr/lib/firefox
	cp -a $(@D)/. $(TARGET_DIR)/usr/lib/firefox/
	ln -sf ../lib/firefox/firefox $(TARGET_DIR)/usr/bin/firefox
	# Disable Mozilla's self-updater: Zurbax updates Firefox via zpkg.
	mkdir -p $(TARGET_DIR)/usr/lib/firefox/distribution
	$(INSTALL) -m 0644 $(FIREFOX_BIN_PKGDIR)/policies.json \
		$(TARGET_DIR)/usr/lib/firefox/distribution/policies.json
	$(INSTALL) -D -m 0644 $(FIREFOX_BIN_PKGDIR)/firefox.desktop \
		$(TARGET_DIR)/usr/share/applications/firefox.desktop
	$(INSTALL) -D -m 0644 $(@D)/browser/chrome/icons/default/default128.png \
		$(TARGET_DIR)/usr/share/icons/hicolor/128x128/apps/firefox.png
endef

$(eval $(generic-package))
