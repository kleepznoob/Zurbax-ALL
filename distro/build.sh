#!/bin/bash
# Build the Zurbax OS ISO.  Usage: distro/build.sh [buildroot-make-target]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
BR_COMMIT=c3c7eb8018facfcade345aea71c6ad7ebb85745e   # tested Buildroot revision
BR="${BUILDROOT_DIR:-$ROOT/.buildroot}"
OUT="${ZURBAX_OUT:-$ROOT/out}"

for t in x86_64-w64-mingw32-gcc i686-w64-mingw32-gcc make gcc g++ rsync bc cpio unzip file wget python3; do
	command -v "$t" >/dev/null || { echo "missing build tool: $t"; exit 1; }
done
if [ ! -d "$BR/.git" ]; then
	git clone https://gitlab.com/buildroot.org/buildroot.git "$BR"
fi
git -C "$BR" fetch -q origin "$BR_COMMIT" 2>/dev/null || true
git -C "$BR" checkout -q "$BR_COMMIT"
make -C "$BR" BR2_EXTERNAL="$HERE" O="$OUT" zurbax_x86_64_defconfig
make -C "$BR" O="$OUT" "${@:-all}"
ls -lh "$OUT"/images/*.iso
