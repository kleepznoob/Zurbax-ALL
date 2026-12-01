################################################################################
#
# zinit
#
################################################################################

ZINIT_VERSION = 1.0
ZINIT_SITE = $(BR2_EXTERNAL_ZURBAX_PATH)/package/zinit/src
ZINIT_SITE_METHOD = local
ZINIT_LICENSE = MIT

define ZINIT_BUILD_CMDS
	$(TARGET_CC) $(TARGET_CFLAGS) $(TARGET_LDFLAGS) -Wall -o $(@D)/zinit $(@D)/zinit.c
endef

define ZINIT_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/zinit $(TARGET_DIR)/usr/sbin/zinit
	ln -sf zinit $(TARGET_DIR)/usr/sbin/init
	ln -sf ../sbin/zinit $(TARGET_DIR)/usr/bin/zctl
endef

$(eval $(generic-package))
