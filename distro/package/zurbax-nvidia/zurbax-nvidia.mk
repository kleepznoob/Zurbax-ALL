################################################################################
#
# zurbax-nvidia
#
################################################################################

ZURBAX_NVIDIA_VERSION = 620.73.04
ZURBAX_NVIDIA_SOURCE = NVIDIA-Linux-x86_64-$(ZURBAX_NVIDIA_VERSION).run
ZURBAX_NVIDIA_SITE = https://download.nvidia.com/XFree86/Linux-x86_64/$(ZURBAX_NVIDIA_VERSION)
ZURBAX_NVIDIA_LICENSE = NVIDIA Software License (userspace), MIT/GPL-2.0 (open kernel modules)
ZURBAX_NVIDIA_LICENSE_FILES = LICENSE kernel-open/COPYING
ZURBAX_NVIDIA_REDISTRIBUTE = NO
ZURBAX_NVIDIA_DEPENDENCIES = linux host-zstd libglvnd

# The .run file is a makeself archive: a shell header, then a zstd tarball
# starting at line "skip=". Unpack the tarball directly: none of NVIDIA's
# scripts or tools are run.
define ZURBAX_NVIDIA_EXTRACT_CMDS
	$(ZURBAX_NVIDIA_PKGDIR)/extract.sh $(ZURBAX_NVIDIA_DL_DIR)/$(ZURBAX_NVIDIA_SOURCE) \
		$(@D) $(HOST_DIR)/bin/zstd
endef

define ZURBAX_NVIDIA_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(MAKE) -C $(@D)/kernel-open $(LINUX_MAKE_FLAGS) \
		SYSSRC=$(LINUX_DIR) SYSOUT=$(LINUX_DIR) modules
endef

define ZURBAX_NVIDIA_INSTALL_TARGET_CMDS
	$(ZURBAX_NVIDIA_PKGDIR)/install.sh $(@D) $(TARGET_DIR) $(LINUX_VERSION_PROBED) \
		$(ZURBAX_NVIDIA_VERSION) $(TARGET_CROSS)readelf $(ZURBAX_NVIDIA_PKGDIR)
	# The kernel only loads signed modules: sign NVIDIA's with this build's kernel key
	for m in $(TARGET_DIR)/lib/modules/$(LINUX_VERSION_PROBED)/extra/nvidia*.ko; do \
		$(TARGET_CROSS)strip --strip-debug $$m && \
		$(LINUX_DIR)/scripts/sign-file sha512 $(LINUX_DIR)/certs/signing_key.pem \
			$(LINUX_DIR)/certs/signing_key.x509 $$m || exit 1; \
	done
endef

$(eval $(generic-package))
