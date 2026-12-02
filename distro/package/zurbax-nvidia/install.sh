#!/bin/sh
# install.sh <build dir> <target dir> <kernel version> <driver version> <readelf> <pkg dir>
# Installs NVIDIA's open kernel modules, graphics libraries, Vulkan driver
# and GPU firmware into the Zurbax OS image.
set -e
src="$1"; tgt="$2"; kver="$3"; ver="$4"; readelf="$5"; pkg="$6"

mkdir -p "$tgt/lib/modules/$kver/extra"
install -m 0644 "$src"/kernel-open/*.ko "$tgt/lib/modules/$kver/extra/"

for l in libEGL_nvidia libGLX_nvidia libGLESv2_nvidia libGLESv1_CM_nvidia \
	libnvidia-eglcore libnvidia-glcore libnvidia-glsi libnvidia-tls \
	libnvidia-gpucomp libnvidia-glvkspirv libnvidia-allocator libnvidia-ml \
	libnvidia-cfg libnvidia-rtcore; do
	install -D -m 0755 "$src/$l.so.$ver" "$tgt/usr/lib/$l.so.$ver"
done
install -m 0755 "$src"/libnvidia-egl-gbm.so.* "$src"/libnvidia-egl-wayland.so.* "$tgt/usr/lib/"

# soname links (the target image has no ldconfig run)
cd "$tgt/usr/lib"
for f in libEGL_nvidia.so.* libGLX_nvidia.so.* libGLESv2_nvidia.so.* libGLESv1_CM_nvidia.so.* libnvidia-*.so.*; do
	[ -f "$f" ] && [ ! -L "$f" ] || continue
	so=$("$readelf" -d "$f" 2>/dev/null | sed -n 's/.*SONAME.*\[\(.*\)\]/\1/p')
	if [ -n "$so" ] && [ "$so" != "$f" ]; then ln -sf "$f" "$so"; fi
done
ln -sf libnvidia-ml.so.1 libnvidia-ml.so
mkdir -p gbm
ln -sf ../libnvidia-allocator.so.1 gbm/nvidia-drm_gbm.so

install -D -m 0644 "$src/10_nvidia.json" "$tgt/usr/share/glvnd/egl_vendor.d/10_nvidia.json"
install -D -m 0644 "$src/15_nvidia_gbm.json" "$tgt/usr/share/egl/egl_external_platform.d/15_nvidia_gbm.json"
install -D -m 0644 "$src/10_nvidia_wayland.json" "$tgt/usr/share/egl/egl_external_platform.d/10_nvidia_wayland.json"
install -D -m 0644 "$src/nvidia_icd.json" "$tgt/usr/share/vulkan/icd.d/nvidia_icd.json"
install -D -m 0644 "$src/nvidia_layers.json" "$tgt/usr/share/vulkan/implicit_layer.d/nvidia_layers.json"
install -D -m 0755 "$src/nvidia-smi" "$tgt/usr/bin/nvidia-smi"

mkdir -p "$tgt/lib/firmware/nvidia/$ver"
install -m 0644 "$src"/firmware/*.bin "$tgt/lib/firmware/nvidia/$ver/"
install -D -m 0644 "$pkg/nvidia.conf" "$tgt/etc/modprobe.d/zurbax-nvidia.conf"
