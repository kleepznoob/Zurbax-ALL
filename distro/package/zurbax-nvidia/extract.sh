#!/bin/sh
# extract.sh <NVIDIA-Linux-*.run> <dest> <zstd>
# Unpacks the zstd tarball inside NVIDIA's makeself .run without running it.
set -e
run="$1"; dest="$2"; zstd="$3"
skip=$(sed -n 's/^skip=//p' "$run" | head -n 1)
case "$skip" in ''|*[!0-9]*) echo "extract.sh: no skip= line in $run" >&2; exit 1 ;; esac
mkdir -p "$dest"
tail -n +"$skip" "$run" | "$zstd" -dc | tar -x -C "$dest"
