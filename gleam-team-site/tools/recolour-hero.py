#!/usr/bin/env python3
"""
Repaint the homepage hero wall from deep green to Gleam Team purple.

Not a colour filter: each pixel is weighted by how "wall-like" it is
(teal hue, moderate saturation, not bright), and only that weight is
repainted. Lightness is kept per pixel, so sunlight, shadows, texture
and depth survive; hue and saturation move to the brand purples
(#361453 / #251039), drifting toward Royal Violet / Orchid where the
sun falls. The sage cushions and green throw are repainted separately
in lavender and deep purple inside the sofa area only. Plants, the
cream sofa, pendant, table, rug and floor fall outside the hue gates
and are left untouched.

Always run it on the ORIGINAL green photo, never on its own output.
The original is in git history (commit 29065f1); from the site root:

  git -C .. show "29065f1:Neaten HTML/images/neaten/hero-living-1600.webp" > /tmp/hero-orig.webp
  python3 tools/recolour-hero.py /tmp/hero-orig.webp [preview.png]

Writes images/neaten/hero-living-1600.webp and hero-living-900.webp.
"""
import colorsys
import sys
from PIL import Image

if len(sys.argv) < 2:
    sys.exit(__doc__)
SRC = sys.argv[1]

WALL_HUE = 274 / 360       # hue of #361453
LIT_HUE = 281 / 360        # Orchid #A064C1, for sunlit patches
TEXTILE_HUE = 276 / 360

# Sofa area: (box, tone). "lavender" for the light sage cushions,
# "deep" for the dark cushion and the throw. Plants inside are excluded by hue.
TEXTILE_BOXES = [
    ((960, 585, 1135, 715), "lavender"),   # left cushion
    ((1225, 575, 1392, 700), "mauve"),     # middle sage cushion (cream one in front is warm, so skipped)
    ((1390, 585, 1545, 690), "deep"),      # right dark cushion
    ((1320, 665, 1554, 905), "deep"),      # throw
]
# Foliage: wall behind the plants is still repainted, but shadowed
# blue-green leaves need a stricter hue gate to stay natural. The gate
# eases in over FEATHER px so there is no visible box edge.
PLANT_BOXES = [(1150, 210, 1554, 590)]
OLIVE_BOX = (1410, 190, 1554, 590)      # darkest, bluest leaves
SMALL_PLANT = (1110, 640, 1295, 775)    # plant in the vase on the table
FEATHER = 40
# Pendant cord and fitting: grey with a faint teal cast; only the wall
# (much more saturated) is repainted here.
PENDANT_BOX = (1230, 0, 1330, 175)


def smooth(e0, e1, x):
    if e0 == e1:
        return 1.0 if x >= e1 else 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def band(x, lo0, lo1, hi1, hi0):
    """1 inside [lo1, hi1], easing to 0 at lo0 / hi0."""
    return smooth(lo0, lo1, x) * (1 - smooth(hi1, hi0, x))


def inside(x, y, boxes):
    return any(x0 <= x < x1 and y0 <= y < y1 for x0, y0, x1, y1 in boxes)


def depth_in(x, y, box):
    """0 outside, easing to 1 at FEATHER px inside the box."""
    x0, y0, x1, y1 = box
    d = min(x - x0, x1 - 1 - x, y - y0, y1 - 1 - y)
    return smooth(0, FEATHER, d)


def textile_tone(x, y):
    for (x0, y0, x1, y1), tone in TEXTILE_BOXES:
        if x0 <= x < x1 and y0 <= y < y1:
            return tone
    return None


# tone -> (saturation, lightness scale)
# tone -> (saturation, lift, gain)
# New lightness = gain * (1 - (1 - l) ** lift): lift > 1 brightens the
# mid-tones toward lavender while deep folds and shadows stay dark, so the
# fabric keeps its modelling and blends into the sofa's own shadows.
TONES = {
    "lavender": (0.20, 1.55, 1.00),   # toward Soft Lavender #DCC3F0
    "mauve":    (0.15, 1.30, 1.00),   # dusty mauve
    "deep":     (0.22, 1.00, 0.85),   # plum, toward Deep Purple #361453
}


def main():
    im = Image.open(SRC).convert("RGB")
    w, h = im.size
    src = im.load()
    out = im.copy()
    dst = out.load()

    for y in range(h):
        for x in range(w):
            r, g, b = src[x, y]
            hh, ll, ss = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
            deg = hh * 360

            tone = textile_tone(x, y)
            in_small_plant = inside(x, y, [SMALL_PLANT])

            # ---- Textiles: cushions and throw -------------------
            # Dark teal pixels inside a sofa box are wall showing between
            # cushions: leave them to the wall pass below.
            wall_like = deg > 172 and ll < 0.25
            if tone and not wall_like:
                if in_small_plant and deg < 95:
                    continue                       # the plant in the vase
                # Sage fabric has green above red; the cream sofa and its
                # shadows are warm (red above green). Sunlit sage reads
                # yellow-green (h~70); cream is h~30.
                t = (band(deg, 50, 62, 190, 205) * smooth(0.01, 0.035, ss)
                     * smooth(-6, 3, g - r) * (1 - smooth(0.90, 0.96, ll)))
                if t > 0:
                    sat, lift, gain = TONES[tone]
                    nl = gain * (1 - (1 - ll) ** lift)
                    nr, ng, nb = colorsys.hls_to_rgb(TEXTILE_HUE, min(nl, 0.9), sat)
                    dst[x, y] = mix((r, g, b), (nr, ng, nb), t)
                continue
            if in_small_plant:
                continue

            # ---- Wall -----------------------------------------
            loose = band(deg, 135, 148, 198, 210)
            # Near foliage: clearly teal wall, or sunlit (lighter) wall.
            fern = max(band(deg, 154, 162, 198, 210),
                       band(deg, 142, 150, 198, 210) * smooth(0.22, 0.28, ll))
            olive = max(band(deg, 163, 170, 198, 210),
                        band(deg, 146, 152, 198, 210) * smooth(0.24, 0.30, ll))
            f_plant = max(depth_in(x, y, b) for b in PLANT_BOXES) if inside(x, y, PLANT_BOXES) else 0
            f_olive = depth_in(x, y, OLIVE_BOX) if inside(x, y, [OLIVE_BOX]) else 0
            hue_w = loose * (1 - f_plant) + fern * f_plant
            hue_w = hue_w * (1 - f_olive) + olive * f_olive
            sat_gate = (0.16, 0.24) if inside(x, y, [PENDANT_BOX]) else (0.03, 0.07)
            wgt = hue_w * smooth(*sat_gate, ss) * (1 - smooth(0.56, 0.64, ll))
            if wgt <= 0:
                continue

            # How sunlit this pixel is (base wall l~0.15, sun patches to ~0.5).
            lit = smooth(0.18, 0.45, ll)
            hue = WALL_HUE + (LIT_HUE - WALL_HUE) * lit
            # Rich, slightly muted in shadow; softer violet glow in the light.
            # Keep a little of the original saturation variation for texture.
            sat = (0.50 - 0.16 * lit) * (0.85 + 0.3 * min(ss / 0.45, 1))
            # Shadowed wall kept a touch deeper for the hero text.
            nl = ll * (0.93 + 0.09 * lit)
            nr, ng, nb = colorsys.hls_to_rgb(hue, min(nl, 0.62), min(sat, 0.6))
            dst[x, y] = mix((r, g, b), (nr, ng, nb), wgt)

    out.save("images/neaten/hero-living-1600.webp", "WEBP", quality=86, method=6)
    small = out.resize((900, 587), Image.LANCZOS)   # matches the original 900w file
    small.save("images/neaten/hero-living-900.webp", "WEBP", quality=84, method=6)
    if len(sys.argv) > 2:          # optional lossless preview
        out.save(sys.argv[2], "PNG")
    print("wrote", out.size, small.size)


def mix(a, b, t):
    return tuple(round(a[i] * (1 - t) + b[i] * 255 * t) for i in range(3))


if __name__ == "__main__":
    main()
