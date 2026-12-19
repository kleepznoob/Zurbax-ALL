#!/usr/bin/env python3
"""Builds the Zurbax boot artwork (run after changing it; the output is kept
in the repository so the image and ISO builds don't need Python or fonts):

  grub-theme/   the boot menu (GRUB theme): background, logo, icons for each
                kind of entry, the red selection frame, fonts
  plymouth/     the boot splash (Plymouth): the logo and a pulsing dot row

    python3 zurbax/boot/make-boot-theme.py
Fonts need grub-mkfont (grub-common) and JetBrains Mono.
"""
import math
import os
import shutil
import subprocess

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
G = os.path.join(HERE, "grub-theme")
P = os.path.join(HERE, "plymouth", "zurbax")
SS = 4
WHITE = (236, 236, 236, 255)
RED = (229, 48, 42, 255)

# the Zurbax mark: ring + Z, in a 1640 box (same as site/logo.svg)
ZPTS = [(371, 309), (371, 591), (809, 591), (810, 596), (359, 1119), (359, 1332), (1261, 1332), (1261, 1050),
        (831, 1049), (831, 1044), (910, 949), (963, 787), (820, 683), (997, 682), (1052, 514), (1106, 680),
        (1131, 682), (1246, 543), (1246, 309)]


def logo(size, ring=WHITE, z=RED):
    s = size * SS
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    k = s / 1640
    d.ellipse((820 * k - 809 * k, 820 * k - 809 * k, 820 * k + 809 * k, 820 * k + 809 * k), fill=ring)
    d.ellipse((820 * k - 709 * k, 820 * k - 709 * k, 820 * k + 709 * k, 820 * k + 709 * k), fill=(0, 0, 0, 0))
    d.polygon([(x * k, y * k) for x, y in ZPTS], fill=z)
    return im.resize((size, size), Image.LANCZOS)


def tile(size, glyph):
    """An icon: a dark rounded tile with a white glyph drawn by glyph(d, s)."""
    s = size * SS
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((SS, SS, s - SS, s - SS), radius=s * 0.24, fill=(22, 22, 22, 255), outline=(52, 52, 52, 255), width=2 * SS)
    glyph(d, s)
    return im.resize((size, size), Image.LANCZOS)


def g_gear(d, s):
    c, r_out, r_in, teeth = s / 2, s * 0.27, s * 0.20, 8
    pts = []
    for i in range(teeth * 4):
        a = 2 * math.pi * i / (teeth * 4)
        r = r_out if (i % 4) in (1, 2) else r_in
        pts.append((c + r * math.cos(a), c + r * math.sin(a)))
    d.polygon(pts, fill=WHITE)
    hole = s * 0.085
    d.ellipse((c - hole, c - hole, c + hole, c + hole), fill=(22, 22, 22, 255))


def g_power(d, s):
    c, r, w = s / 2, s * 0.22, int(s * 0.055)
    d.arc((c - r, c - r + s * 0.03, c + r, c + r + s * 0.03), start=-55, end=235, fill=WHITE, width=w)
    d.rounded_rectangle((c - w / 2, c - r - s * 0.04, c + w / 2, c + s * 0.02), radius=w / 2, fill=WHITE)


def g_usb(d, s):
    c = s / 2
    d.rounded_rectangle((c - s * 0.13, s * 0.36, c + s * 0.13, s * 0.80), radius=s * 0.04, fill=WHITE)
    d.rectangle((c - s * 0.09, s * 0.20, c + s * 0.09, s * 0.36), outline=WHITE, width=int(s * 0.03))
    for dx in (-0.045, 0.025):
        d.rectangle((c + s * dx, s * 0.25, c + s * dx + s * 0.03, s * 0.29), fill=WHITE)
    d.ellipse((c - s * 0.025, s * 0.66, c + s * 0.025, s * 0.71), fill=RED)


def g_drive(d, s):
    d.rounded_rectangle((s * 0.22, s * 0.32, s * 0.78, s * 0.68), radius=s * 0.06, outline=WHITE, width=int(s * 0.04))
    d.line((s * 0.22, s * 0.56, s * 0.78, s * 0.56), fill=WHITE, width=int(s * 0.035))
    d.ellipse((s * 0.66, s * 0.595, s * 0.71, s * 0.645), fill=RED)


def logo_tile(size):
    s = size * SS
    im = tile(size, lambda d, s: None)
    lg = logo(int(size * 0.62))
    im.alpha_composite(lg, ((size - lg.width) // 2, (size - lg.height) // 2))
    return im


def dot_grid(w, h, pitch, r, alpha):
    im = Image.new("RGBA", (w * 2, h * 2), (0, 0, 0, 255))
    d = ImageDraw.Draw(im)
    for y in range(pitch // 2, h, pitch):
        for x in range(pitch // 2, w, pitch):
            d.ellipse(((x - r) * 2, (y - r) * 2, (x + r) * 2, (y + r) * 2), fill=(236, 236, 236, alpha))
    bg = Image.new("RGBA", im.size, (0, 0, 0, 255))
    return Image.alpha_composite(bg, im).resize((w, h), Image.LANCZOS).convert("RGB")


def selection_frame():
    """9-slice frame of the chosen entry: dark fill, red edge."""
    n, c = 32, 8   # GRUB draws the corners outside the row: keep them small
    im = Image.new("RGBA", (n * SS, n * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((SS, SS, n * SS - SS, n * SS - SS), radius=8 * SS, fill=(24, 24, 24, 255), outline=RED, width=2 * SS)
    im = im.resize((n, n), Image.LANCZOS)
    parts = {"nw": (0, 0, c, c), "n": (c, 0, n - c, c), "ne": (n - c, 0, n, c),
             "w": (0, c, c, n - c), "c": (c, c, n - c, n - c), "e": (n - c, c, n, n - c),
             "sw": (0, n - c, c, n), "s": (c, n - c, n - c, n), "se": (n - c, n - c, n, n)}
    for k, box in parts.items():
        im.crop(box).save(os.path.join(G, "select_%s.png" % k))


def fonts():
    out = os.path.join(G, "fonts")
    os.makedirs(out, exist_ok=True)
    src = "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-%s.ttf"
    if not shutil.which("grub-mkfont") or not os.path.exists(src % "Regular"):
        print("grub-mkfont or JetBrains Mono missing: fonts not rebuilt")
        return
    for weight, size in (("Regular", 14), ("Regular", 16), ("Regular", 20), ("Bold", 20)):
        name = "Zurbax Mono"
        f = os.path.join(out, "zurbax-mono-%s-%d.pf2" % (weight.lower(), size))
        subprocess.run(["grub-mkfont", "-n", name, "-s", str(size), "-r", "0x20-0x7E", "-r", "0xB7-0xB7",
                        "-r", "0x2190-0x2193", "-o", f, src % weight], check=True, stderr=subprocess.DEVNULL)
        print(f)


def main():
    os.makedirs(os.path.join(G, "icons"), exist_ok=True)
    os.makedirs(P, exist_ok=True)
    dot_grid(1920, 1080, 24, 1.3, 20).save(os.path.join(G, "background.png"), optimize=True)
    logo(64).save(os.path.join(G, "logo.png"))
    size = 72
    icons = {
        "zurbax": logo_tile(size), "uefi": tile(size, g_gear), "exit": tile(size, g_power),
        "usb": tile(size, g_usb), "drive": tile(size, g_drive),
    }
    # GRUB picks an entry's icon by its classes: the installed system's own
    # entries are "gnu-linux"/"os"/"kernel", other drives "windows"/"linux"
    aliases = {"gnu-linux": "zurbax", "gnu": "zurbax", "os": "zurbax", "kernel": "zurbax", "fedora": "zurbax",
               "windows": "drive", "linux": "drive", "efi": "uefi"}
    for name, im in icons.items():
        im.save(os.path.join(G, "icons", name + ".png"))
    for alias, name in aliases.items():
        icons[name].save(os.path.join(G, "icons", alias + ".png"))
    selection_frame()
    fonts()
    # boot splash
    logo(160).save(os.path.join(P, "logo.png"))
    d = Image.new("RGBA", (12 * SS, 12 * SS), (0, 0, 0, 0))
    ImageDraw.Draw(d).ellipse((0, 0, 12 * SS - 1, 12 * SS - 1), fill=WHITE)
    d.resize((12, 12), Image.LANCZOS).save(os.path.join(P, "dot.png"))
    print("done")


if __name__ == "__main__":
    main()
