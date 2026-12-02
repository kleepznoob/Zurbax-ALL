################################################################################
#
# zurbax-tools
#
################################################################################

ZURBAX_TOOLS_VERSION = 1.0
ZURBAX_TOOLS_SITE = $(BR2_EXTERNAL_ZURBAX_PATH)/package/zurbax-tools
ZURBAX_TOOLS_SITE_METHOD = local
ZURBAX_TOOLS_LICENSE = MIT
ZURBAX_TOOLS_DEPENDENCIES = libxcrypt

define ZURBAX_TOOLS_BUILD_CMDS
	$(TARGET_CC) $(TARGET_CFLAGS) $(TARGET_LDFLAGS) -Wall -o $(@D)/zurbax-checkpass \
		$(@D)/src/zurbax-checkpass.c -lcrypt
endef

define ZURBAX_TOOLS_INSTALL_TARGET_CMDS
	for f in zurbax zfetch zpkg zbridge zurbax-anticheat-check; do \
		$(INSTALL) -D -m 0755 $(@D)/files/$$f $(TARGET_DIR)/usr/bin/$$f || exit 1; \
	done
	$(INSTALL) -D -m 0644 $(@D)/files/zfetch-logo.ans $(TARGET_DIR)/usr/share/zurbax/zfetch-logo.ans
	ln -sf zfetch $(TARGET_DIR)/usr/bin/fastfetch
	ln -sf zfetch $(TARGET_DIR)/usr/bin/neofetch
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-install $(TARGET_DIR)/usr/sbin/zurbax-install
	$(INSTALL) -D -m 0755 $(@D)/files/zbridge-peinfo $(TARGET_DIR)/usr/libexec/zurbax/zbridge-peinfo
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-suspend $(TARGET_DIR)/usr/libexec/zurbax/zurbax-suspend
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-perf $(TARGET_DIR)/usr/libexec/zurbax/zurbax-perf
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-security $(TARGET_DIR)/usr/libexec/zurbax/zurbax-security
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-flatpak-gpu $(TARGET_DIR)/usr/libexec/zurbax/zurbax-flatpak-gpu
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-mount $(TARGET_DIR)/usr/libexec/zurbax/zurbax-mount
	$(INSTALL) -D -m 0755 $(@D)/files/zurbax-timezone $(TARGET_DIR)/usr/libexec/zurbax/zurbax-timezone
	$(INSTALL) -D -m 0755 $(@D)/zurbax-checkpass $(TARGET_DIR)/usr/libexec/zurbax/zurbax-checkpass
	$(INSTALL) -D -m 0644 $(@D)/files/zbridge.svg $(TARGET_DIR)/usr/share/icons/hicolor/scalable/apps/zbridge.svg
	$(INSTALL) -D -m 0644 $(@D)/files/zbridge-open.desktop $(TARGET_DIR)/usr/share/applications/zbridge-open.desktop
endef

# setuid root: only reads /etc/shadow for the calling user, then drops root
define ZURBAX_TOOLS_PERMISSIONS
	/usr/libexec/zurbax/zurbax-checkpass f 4755 0 0 - - - - -
endef

$(eval $(generic-package))
