################################################################################
#
# zurbax-shell
#
################################################################################

ZURBAX_SHELL_VERSION = 1.0
ZURBAX_SHELL_SITE = $(BR2_EXTERNAL_ZURBAX_PATH)/package/zurbax-shell
ZURBAX_SHELL_SITE_METHOD = local
ZURBAX_SHELL_LICENSE = MIT
ZURBAX_SHELL_DEPENDENCIES = python3
ZURBAX_SHELL_WEB = $(BR2_EXTERNAL_ZURBAX_PATH)/../os

define ZURBAX_SHELL_INSTALL_TARGET_CMDS
	rm -rf $(TARGET_DIR)/usr/share/zurbax/shell
	mkdir -p $(TARGET_DIR)/usr/share/zurbax/shell
	cp -a $(ZURBAX_SHELL_WEB)/. $(TARGET_DIR)/usr/share/zurbax/shell/
	$(INSTALL) -D -m 0755 $(@D)/hostd/zurbax-hostd $(TARGET_DIR)/usr/bin/zurbax-hostd
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-session $(TARGET_DIR)/usr/bin/zurbax-session
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-shell-run $(TARGET_DIR)/usr/bin/zurbax-shell-run
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-shellctl $(TARGET_DIR)/usr/bin/zurbax-shellctl
	$(INSTALL) -D -m 0644 $(@D)/files/sway.conf $(TARGET_DIR)/etc/zurbax/sway.conf
	mkdir -p $(TARGET_DIR)/etc/zurbax/sway.d
	$(INSTALL) -D -m 0644 $(@D)/files/user.js $(TARGET_DIR)/usr/share/zurbax/firefox-shell/user.js
	$(INSTALL) -D -m 0644 $(@D)/files/userChrome.css $(TARGET_DIR)/usr/share/zurbax/firefox-shell/userChrome.css
endef

$(eval $(generic-package))
