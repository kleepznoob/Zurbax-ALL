#!/usr/bin/env python3
"""Draws each theme's wallpaper.png: a retro handheld game console in dots.

The whole picture sits on one dot grid: faint dots everywhere, and the
handheld in bright white dots (body, screen, D-pad, Start/Select, speaker)
and red dots (power light, A and B buttons, the Zurbax Z on its screen).
Colours come from each theme's colors file (fg and accent on bg).

    python3 desktop/themes/make-wallpapers.py            # every theme
    python3 desktop/themes/make-wallpapers.py zurbax     # one theme
"""
import math
import os
import sys

from PIL import Image, ImageDraw

W, H = 2560, 1440
SS = 2                 # drawn at 2x, then scaled down: smooth dots
PITCH = 17             # px between dots (at 1x)
HERE = os.path.dirname(os.path.abspath(__file__))

# the handheld, in dot units (34 wide, 56 tall)
BW, BH = 34, 56


def rrect_sdf(x, y, x0, y0, x1, y1, r_tl, r_tr, r_br, r_bl):
    """Signed distance to a rounded rectangle with a radius per corner."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    hx, hy = (x1 - x0) / 2, (y1 - y0) / 2
    px, py = x - cx, y - cy
    r = (r_br if py > 0 else r_tr) if px > 0 else (r_bl if py > 0 else r_tl)
    qx, qy = abs(px) - hx + r, abs(py) - hy + r
    return min(max(qx, qy), 0) + math.hypot(max(qx, 0), max(qy, 0)) - r


def body(x, y):
    return rrect_sdf(x, y, 0, 0, BW, BH, 2, 2, 9, 2)


def bezel(x, y):
    return rrect_sdf(x, y, 3, 3.5, BW - 3, 26, 1.2, 1.2, 4.5, 1.2)


def screen(x, y):
    return rrect_sdf(x, y, 8, 6.5, BW - 8, 23, 0.4, 0.4, 0.4, 0.4)


# the Zurbax Z, 9×9, drawn on the handheld's screen
Z = [
    "#########",
    "#########",
    "      ##.",
    "     ##  ",
    "    ##   ",
    "   ##    ",
    "  ##     ",
    "#########",
    "#########",
]


def classify(x, y):
    """None (no dot), 'body' (faint), 'white' or 'red' for the dot centre x, y."""
    b = body(x, y)
    if b > 0.01:
        return None
    if b > -1.0:
        return "white"                                   # body outline
    s = screen(x, y)
    if s <= 0.01:
        if s > -1.0:
            return "white"                               # screen edge
        zx, zy = int(round(x - 12.5)), int(round(y - 10.5))
        if 0 <= zy < 9 and 0 <= zx < 9 and Z[zy][zx] == "#":
            return "red"                                  # Z on the screen
        return None
    bz = bezel(x, y)
    if bz <= 0.01:
        if bz > -1.0:
            return "white"                               # bezel edge
        if abs(x - 5.5) < 0.6 and abs(y - 12.5) < 0.6:
            return "red"                                  # power light
        return None
    # D-pad
    dx, dy = x - 8.5, y - 38.5
    if (abs(dx) <= 1 and abs(dy) <= 4) or (abs(dy) <= 1 and abs(dx) <= 4):
        return "white"
    # B and A, slanted up to the right
    for cx, cy in ((22.5, 39.5), (28.5, 36.0)):
        if math.hypot(x - cx, y - cy) <= 2.3:
            return "red"
    # Select and Start
    for cx in (13.5, 19.5):
        if abs(y - 47.5) < 0.6 and abs(x - cx) <= 1.6:
            return "white"
    # speaker: five slanted slots, bottom right
    for k in range(5):
        for t in range(5):
            sx, sy = 20.5 + 2 * k + t, 52.5 - t
            if abs(x - sx) < 0.3 and abs(y - sy) < 0.3 and body(x, y) < -1.6:
                return "white"
    return "body"


def colors(theme):
    c = {}
    for line in open(os.path.join(HERE, theme, "colors")):
        line = line.strip()
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            c[k.strip()] = v.strip()
    return c


def rgb(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def draw(theme):
    c = colors(theme)
    img = Image.new("RGBA", (W * SS, H * SS), rgb(c["bg"]))
    dots = Image.new("RGBA", img.size, (0, 0, 0, 0))   # composited, so faint dots stay faint
    d = ImageDraw.Draw(dots)
    p = PITCH * SS
    cols, rows = W // PITCH + 2, H // PITCH + 2
    # the handheld's top-left grid cell: centred on the screen
    ox = (cols - BW) // 2
    oy = (rows - BH) // 2
    styles = {
        None: (rgb(c["fg"], 16), 1.5),
        "body": (rgb(c["fg"], 46), 2.6),
        "white": (rgb(c["fg"]), 5.6),
        "red": (rgb(c["accent"]), 5.6),
    }
    x_off = (W - (cols - 1) * PITCH) / 2
    y_off = (H - (rows - 1) * PITCH) / 2
    for j in range(rows):
        for i in range(cols):
            u, v = i - ox + 0.5, j - oy + 0.5
            kind = classify(u, v) if -1 <= u <= BW + 1 and -1 <= v <= BH + 1 else None
            fill, r = styles[kind]
            cx, cy = (x_off + i * PITCH) * SS, (y_off + j * PITCH) * SS
            rr = r * SS
            d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=fill)
    img = Image.alpha_composite(img, dots)
    out = img.resize((W, H), Image.LANCZOS).convert("RGB")
    path = os.path.join(HERE, theme, "wallpaper.png")
    out.save(path, optimize=True)
    print(path)


def main():
    themes = sys.argv[1:] or sorted(t for t in os.listdir(HERE) if os.path.isfile(os.path.join(HERE, t, "colors")))
    for t in themes:
        draw(t)


if __name__ == "__main__":
    main()
