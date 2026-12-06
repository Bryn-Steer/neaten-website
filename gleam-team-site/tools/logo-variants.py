#!/usr/bin/env python3
"""
GLEAM TEAM — web logo variants from the approved master artwork.

    python3 tools/logo-variants.py

Source: images/logo/Glossy GLEAM TEAM Logo.png (opaque, near-white background).
The artwork itself is not redrawn or recoloured, except for the clearly marked
PROVISIONAL reversed logo, which should be replaced by a designer-supplied file.

Writes to images/brand/:
  gleam-team-logo.png / .webp            horizontal logo, transparent, for light backgrounds
  gleam-team-logo-reversed.png / .webp   PROVISIONAL reversed logo for dark backgrounds
  gleam-team-mark.png                    standalone emblem, transparent
  favicon-32.png, favicon.png (512), apple-touch-icon.png (180, on white), ../../favicon.ico
  ../gleam-team-social.png               1200x630 social sharing card
"""
from PIL import Image, ImageDraw, ImageFilter
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
SRC = os.path.join(SITE, "images/logo/Glossy GLEAM TEAM Logo.png")
OUT = os.path.join(SITE, "images/brand")
BG = (254, 251, 254)          # sampled background of the master file
EMBLEM_RIGHT = 660            # x where the emblem ends and the wordmark begins
NEAR, SOFT = 10, 150          # background distance thresholds

im = Image.open(SRC).convert("RGB")
W, H = im.size
px = im.load()
dist = Image.new("L", (W, H))
dp = dist.load()
for y in range(H):
    for x in range(W):
        r, g, b = px[x, y]
        dp[x, y] = min(255, max(abs(r - BG[0]), abs(g - BG[1]), abs(b - BG[2])))

# Background = near-background pixels connected to the border (keeps emblem highlights),
# plus every near-background pixel in the wordmark (letter counters such as A).
near = dist.point(lambda d: 255 if d <= NEAR else 0)
for seed in [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1)]:
    ImageDraw.floodfill(near, seed, 128, thresh=0)
bgmask = Image.new("L", (W, H))
np_, bp = near.load(), bgmask.load()
for y in range(H):
    for x in range(W):
        v = np_[x, y]
        if v == 128 or (x > EMBLEM_RIGHT and v == 255):
            bp[x, y] = 255
band = bgmask.filter(ImageFilter.MaxFilter(7))
bandp = band.load()

rgba = Image.new("RGBA", (W, H))
op = rgba.load()
for y in range(H):
    for x in range(W):
        if bp[x, y]:
            op[x, y] = (0, 0, 0, 0)
            continue
        r, g, b = px[x, y]
        if bandp[x, y]:
            a = min(1.0, dp[x, y] / SOFT)
            if a <= 0:
                op[x, y] = (0, 0, 0, 0)
                continue
            un = lambda c, k: max(0, min(255, round(BG[k] + (c - BG[k]) / a)))
            op[x, y] = (un(r, 0), un(g, 1), un(b, 2), round(a * 255))
        else:
            op[x, y] = (r, g, b, 255)

logo = rgba.crop(rgba.getbbox())
pad = 8
canvas = Image.new("RGBA", (logo.width + pad * 2, logo.height + pad * 2))
canvas.paste(logo, (pad, pad))
logo = canvas
emblem_w = EMBLEM_RIGHT - rgba.getbbox()[0] + pad

def save(img, name, width=None, webp=True):
    if width:
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    img.save(os.path.join(OUT, name + ".png"), optimize=True)
    if webp:
        img.save(os.path.join(OUT, name + ".webp"), quality=92, method=6)
    return img

save(logo, "gleam-team-logo", 1200)

# PROVISIONAL reversed logo: wordmark only recoloured for dark backgrounds
# ("GLEAM" -> white, "TEAM" -> soft lavender); emblem untouched.
rev = logo.copy()
rp = rev.load()
for y in range(rev.height):
    for x in range(emblem_w, rev.width):
        r, g, b, a = rp[x, y]
        if a == 0:
            continue
        lum = (r + g + b) / 3
        rp[x, y] = (255, 255, 255, a) if lum < 110 else (220, 195, 240, a)
save(rev, "gleam-team-logo-reversed", 1200)

mark = logo.crop((0, 0, emblem_w, logo.height))
mark = mark.crop(mark.getbbox())
side = max(mark.size) + 16
sq = Image.new("RGBA", (side, side))
sq.paste(mark, ((side - mark.width) // 2, (side - mark.height) // 2), mark)
save(sq, "gleam-team-mark", 512, webp=False)
sq.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, "favicon.png"), optimize=True)
sq.resize((32, 32), Image.LANCZOS).save(os.path.join(OUT, "favicon-32.png"), optimize=True)
touch = Image.new("RGBA", (180, 180), (255, 255, 255, 255))
inner = sq.resize((148, 148), Image.LANCZOS)
touch.alpha_composite(inner, (16, 16))
touch.convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"), optimize=True)
sq.save(os.path.join(SITE, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])

# Social card: light brand gradient, logo centred, no recolouring.
S = Image.new("RGB", (1200, 630))
sp = S.load()
stops = [(0.0, (255, 255, 255)), (0.65, (245, 239, 250)), (1.0, (237, 224, 247))]
for y in range(630):
    for x in range(1200):
        t = min(1, max(0, (x * 0.82 + y * 0.57) / (1200 * 0.82 + 630 * 0.57)))
        for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
            if t <= t1:
                f = (t - t0) / (t1 - t0)
                sp[x, y] = tuple(round(c0[i] + (c1[i] - c0[i]) * f) for i in range(3))
                break
lw = 900
L = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
S = S.convert("RGBA")
S.alpha_composite(L, ((1200 - lw) // 2, (630 - L.height) // 2))
S.convert("RGB").save(os.path.join(SITE, "images/gleam-team-social.png"), optimize=True)
print("logo", logo.size, "emblem width", emblem_w)
