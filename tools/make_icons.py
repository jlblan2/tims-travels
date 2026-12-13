"""Draw the app icons:  python tools/make_icons.py   (needs Pillow)

A winding road leading to an orange map pin, on a dark blue square. Everything important sits
inside the middle 80 % so phones can crop it to a circle or rounded square ("maskable")."""
import math
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "icons"))


def icon(size):
    s = size * 4                                  # draw big, shrink for smooth edges
    im = Image.new("RGB", (s, s), (20, 32, 46))
    d = ImageDraw.Draw(im)
    # green hills
    d.ellipse([-s * 0.3, s * 0.62, s * 0.75, s * 1.3], fill=(46, 110, 70))
    d.ellipse([s * 0.35, s * 0.68, s * 1.35, s * 1.3], fill=(58, 128, 80))
    # winding road from the bottom left up to the pin
    pts = []
    for i in range(61):
        t = i / 60
        y = s * (0.98 - 0.37 * t)
        x = s * (0.30 + 0.25 * t + 0.09 * math.sin(t * math.pi * 2))
        pts.append((x, y, t))
    for (x0, y0, t0), (x1, y1, _) in zip(pts, pts[1:]):
        w = s * (0.13 - 0.09 * t0)
        d.line([(x0, y0), (x1, y1)], fill=(70, 74, 82), width=int(w))
        d.ellipse([x0 - w / 2, y0 - w / 2, x0 + w / 2, y0 + w / 2], fill=(70, 74, 82))
    for i, ((x0, y0, t0), (x1, y1, _)) in enumerate(zip(pts, pts[1:])):
        if i % 6 < 3:
            d.line([(x0, y0), (x1, y1)], fill=(240, 214, 90), width=max(2, int(s * (0.012 - 0.007 * t0))))
    # the pin
    cx, cy, r = s * 0.55, s * 0.30, s * 0.17
    tip = s * 0.60
    d.polygon([(cx - r * 0.86, cy + r * 0.5), (cx + r * 0.86, cy + r * 0.5), (cx, tip)], fill=(240, 166, 58))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(240, 166, 58))
    d.ellipse([cx - r * 0.42, cy - r * 0.42, cx + r * 0.42, cy + r * 0.42], fill=(20, 32, 46))
    return im.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
for n in (192, 512):
    icon(n).save(os.path.join(OUT, f"icon-{n}.png"), optimize=True)
    print("wrote", os.path.join(OUT, f"icon-{n}.png"))
