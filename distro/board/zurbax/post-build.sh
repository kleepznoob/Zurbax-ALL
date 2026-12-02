#!/bin/bash
# Runs after all packages are installed into the target root filesystem.
set -euo pipefail
TARGET="$1"

# sudo: read the drop-in directory
grep -q '^@includedir /etc/sudoers.d' "$TARGET/etc/sudoers" || echo '@includedir /etc/sudoers.d' >> "$TARGET/etc/sudoers"

# hosts / shells
grep -q '127.0.1.1' "$TARGET/etc/hosts" || printf '127.0.1.1\tzurbax\n' >> "$TARGET/etc/hosts"
grep -qx /bin/bash "$TARGET/etc/shells" 2>/dev/null || echo /bin/bash >> "$TARGET/etc/shells"

# Buildroot's sysv leftovers are not used by zinit
rm -f "$TARGET/etc/inittab"
rm -rf "$TARGET/etc/init.d"

# zpkg: register everything in the image as base packages
python3 - "$TARGET" "${BUILD_DIR:?}" <<'PY'
import json, os, re, sys
target, build = sys.argv[1], sys.argv[2]
files = {}
with open(os.path.join(build, "packages-file-list.txt")) as f:
    for line in f:
        pkg, _, path = line.rstrip("\n").partition(",")
        if path.startswith("./"):
            files.setdefault(pkg, set()).add(path[1:])
dirs = os.listdir(build)
db = os.path.join(target, "var/lib/zpkg")
os.makedirs(db, exist_ok=True)
for pkg, fl in files.items():
    if pkg.startswith("host-") or pkg in ("skeleton", "skeleton-init-common", "skeleton-init-none"):
        continue
    ver = next((d[len(pkg) + 1:] for d in dirs if d.startswith(pkg + "-") and re.match(r"\d", d[len(pkg) + 1:] or "x")), "base")
    name = "firefox" if pkg == "firefox-bin" else pkg
    d = os.path.join(db, name)
    os.makedirs(d, exist_ok=True)
    json.dump({"name": name, "version": ver, "description": "Zurbax OS base system", "base": True}, open(os.path.join(d, "manifest.json"), "w"))
    open(os.path.join(d, "files"), "w").write("\n".join(sorted(fl)) + "\n")
print("zpkg: registered %d base packages" % len(files))
PY
rm -f "$TARGET/var/lib/zpkg/.keep" "$TARGET/live/medium/.keep" "$TARGET/live/sfs/.keep"

# fonts cache is built at first boot by fontconfig; make sure dirs exist
mkdir -p "$TARGET/var/cache/fontconfig" "$TARGET/var/cache/zpkg"

# NVIDIA GPU firmware (GSP/ACR/graphics) so the open-source nouveau driver can
# drive GTX 16xx / RTX cards properly. Buildroot's linux-firmware package has
# no option for it, so take it from the same linux-firmware release.
FWTAR=$(ls "$(dirname "$0")"/../../../.dl/linux-firmware/linux-firmware-*.tar.xz 2>/dev/null | head -1)
if [ -n "$FWTAR" ]; then
	mkdir -p "$TARGET/lib/firmware"
	tar -xJf "$FWTAR" -C "$TARGET/lib/firmware" --strip-components=1 --wildcards '*/nvidia/*' '*/ath*' '*/mediatek/*' '*/rtw88/*' '*/rtw89/*' '*/rtlwifi/*' '*/rtl_bt/*' '*/rtl_nic/*' '*/brcm/*' '*/cypress/*' '*/mrvl/pcie*' '*/mrvl/usb*' '*/mrvl/sd*' '*/libertas/*' '*/qca/*' '*/intel/ibt-*' '*/rt2*' '*/bnx2*' '*/tigon/*' '*/carl9170*' '*/htc_*' '*/ti-connectivity/*' '*/rsi/*' '*/mwl*'
	echo "post-build: added NVIDIA + network firmware from $(basename "$FWTAR")"
else
	echo "post-build: WARNING linux-firmware tarball not found, no NVIDIA firmware" >&2
fi


# App packs: Flathub apps pre-installed into the image (board/zurbax/app-packs.txt).
# Set ZURBAX_SKIP_APPS=1 for a small ISO without them.
"$(dirname "$0")/preinstall-apps.sh" "$TARGET" "$(dirname "$0")/app-packs.txt" "$BASE_DIR/apps-root"
