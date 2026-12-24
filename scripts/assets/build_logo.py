#!/usr/bin/env python3
"""
Builds the NEARVOLT EV logo set from two sources:
  - src/brand/symbol-master.png, the transparent cut-out of the final symbol artwork supplied by the owner
  - Manrope Bold (SIL OFL 1.1), the typeface of the supplied wordmark, outlined to vector paths

Outputs
  src/brand/symbol.webp, src/brand/symbol-large.webp   used inside the React logo, the intro and the 3D charger
  src/assets/fonts/manrope-outline.woff2               merged-contour capitals for outlined display text
  src/brand/brandPaths.ts                              wordmark outlines and layout
  public/brand/logo-on-light.svg, logo-on-dark.svg, mark.svg, mark-on-dark.svg, app-icon.svg, app-icon-180.png,
  app-icon-512.png, og-image.png and public/favicon.svg

Usage: python3 scripts/assets/build_logo.py            (needs fonttools, brotli, skia-pathops, numpy and pillow)
"""
import base64
import io
import json
import os

import numpy as np
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.removeOverlaps import removeOverlaps
from fontTools.varLib import instancer
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FONT = os.path.join(ROOT, 'src/assets/fonts/manrope-var.woff2')
BRAND_SRC = os.path.join(ROOT, 'src/brand')
BRAND_PUB = os.path.join(ROOT, 'public/brand')
os.makedirs(BRAND_PUB, exist_ok=True)

# Colours measured from the supplied artwork; the "dark" pair is the same wordmark for dark backgrounds.
INK_LIGHT, EV_LIGHT = '#133e39', '#167cc6'
INK_DARK, EV_DARK = '#f2fbf7', '#58b0f5'

# ---------------------------------------------------------------- symbol
master = Image.open(os.path.join(BRAND_SRC, 'symbol-master.png')).convert('RGBA')
ASPECT = master.width / master.height


def symbol(height):
    """Resize with premultiplied alpha, so no light or dark fringe appears on any background."""
    size = (round(height * ASPECT), height)
    p = np.asarray(master).astype(np.float32)
    al = p[..., 3] / 255
    ch = [np.asarray(Image.fromarray(p[..., i] * al).resize(size, Image.LANCZOS)) for i in range(3)]
    a = np.asarray(Image.fromarray(al).resize(size, Image.LANCZOS)).clip(0, 1)
    out = np.dstack([c / np.maximum(a, 1e-4) for c in ch] + [a * 255])
    out[a < 0.004] = 0
    return Image.fromarray(out.clip(0, 255).round().astype(np.uint8))


def webp(im, q=90):
    b = io.BytesIO()
    im.save(b, 'WEBP', quality=q, alpha_quality=100, method=6)
    return b.getvalue()


def data_uri(height):
    return 'data:image/webp;base64,' + base64.b64encode(webp(symbol(height))).decode()


open(os.path.join(BRAND_SRC, 'symbol.webp'), 'wb').write(webp(symbol(240)))
open(os.path.join(BRAND_SRC, 'symbol-large.webp'), 'wb').write(webp(symbol(720)))

# ---------------------------------------------------------------- wordmark
font = instancer.instantiateVariableFont(TTFont(FONT), {'wght': 700})
removeOverlaps(font, [font.getBestCmap()[ord(c)] for c in set('NEARVOLT')])  # clean single outlines
gs, cmap = font.getGlyphSet(), font.getBestCmap()
CAP = 26.0  # cap height in logo units
# Left and right ink edges of each letter, measured on the supplied 3840 px artwork (cap height 226 px).
EDGES = [('N', 813, 993), ('E', 1057, 1202), ('A', 1244, 1441), ('R', 1489, 1660), ('V', 1695, 1891), ('O', 1923, 2138), ('L', 2193, 2330), ('T', 2357, 2540), ('E', 2668, 2813), ('V', 2850, 3046)]

b = BoundsPen(gs)
gs[cmap[ord('E')]].draw(b)
K = CAP / b.bounds[3]
UNIT = CAP / 226.0


def glyph(ch, left, right):
    g = cmap[ord(ch)]
    bp = BoundsPen(gs)
    gs[g].draw(bp)
    x0, _, x1, _ = bp.bounds
    centre = ((left + right) / 2 - EDGES[0][1]) * UNIT
    dx = centre - (x0 + x1) / 2 * K
    pen = SVGPathPen(gs, ntos=lambda v: f'{v:.3f}'.rstrip('0').rstrip('.'))
    gs[g].draw(TransformPen(pen, (K, 0, 0, -K, dx, 0)))
    return {'ch': ch, 'd': pen.getCommands(), 'x': round(x0 * K + dx, 3), 'w': round((x1 - x0) * K, 3), '_dx': dx, '_g': g}


glyphs = [glyph(*e) for e in EDGES]
word, ev = glyphs[:8], glyphs[8:]
word_w = word[-1]['x'] + word[-1]['w']
full_w = ev[-1]['x'] + ev[-1]['w']

MARK_H = 62.0
MARK_W = MARK_H * ASPECT
MARK_Y = 1.0
word_x = round(MARK_W + 13, 2)
baseline = 32 + CAP / 2
TOTAL = round(word_x + full_w + 1, 2)


def image_tag(href, x, y, h):
    return f'<image href="{href}" x="{x:.2f}" y="{y:.2f}" width="{h * ASPECT:.2f}" height="{h:.2f}"/>'


def logo_svg(ink, blue):
    paths = lambda gl: ''.join(f'<path d="{g["d"]}"/>' for g in gl)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {TOTAL} 64" role="img" aria-labelledby="t"><title id="t">NEARVOLT EV</title>'
            + image_tag(data_uri(480), 0, MARK_Y, MARK_H)
            + f'<g transform="translate({word_x} {baseline})"><g fill="{ink}">{paths(word)}</g><g fill="{blue}">{paths(ev)}</g></g></svg>')


def mark_svg(px):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{image_tag(data_uri(px), 32 - MARK_W / 2, MARK_Y, MARK_H)}</svg>'


def write(path, text):
    open(path, 'w').write(text)


write(os.path.join(BRAND_PUB, 'logo-on-light.svg'), logo_svg(INK_LIGHT, EV_LIGHT))
write(os.path.join(BRAND_PUB, 'logo-on-dark.svg'), logo_svg(INK_DARK, EV_DARK))
for n in ('mark.svg', 'mark-on-dark.svg'):
    write(os.path.join(BRAND_PUB, n), mark_svg(320))
write(os.path.join(ROOT, 'public/favicon.svg'), mark_svg(160))
ih = 50.0
write(os.path.join(BRAND_PUB, 'app-icon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9f8f3"/></linearGradient></defs>'
      f'<rect width="64" height="64" rx="15" fill="url(#g)"/>{image_tag(data_uri(512), 32 - ih * ASPECT / 2, 7, ih)}</svg>')


def centred(size, bg, h, y=None):
    im = Image.new('RGBA', size, bg)
    s = symbol(h)
    im.alpha_composite(s, ((size[0] - s.width) // 2, (size[1] - h) // 2 if y is None else y))
    return im


for px in (180, 512):  # square and opaque: phones round the corners themselves
    centred((px, px), '#ffffff', round(px * 0.78)).convert('RGB').save(os.path.join(BRAND_PUB, f'app-icon-{px}.png'), optimize=True)


# ---------------------------------------------------------------- 1200 x 630 link preview
font.flavor = None
ttf = io.BytesIO()
font.save(ttf)
SS = 4
og = centred((1200, 630), '#ffffff', 330, 82).convert('RGB')
scale = 700 / full_w
upm = font['head'].unitsPerEm
face = ImageFont.truetype(io.BytesIO(ttf.getvalue()), round(K * scale * upm * SS))
for gl, colour in ((word, INK_LIGHT), (ev, EV_LIGHT)):
    mask = Image.new('L', (1200 * SS, 630 * SS))
    for g in gl:
        ImageDraw.Draw(mask).text(((250 + g['_dx'] * scale) * SS, 520 * SS), g['ch'], font=face, fill=255, anchor='ls')
    og.paste(colour, (0, 0), mask.resize((1200, 630), Image.LANCZOS))
og.save(os.path.join(BRAND_PUB, 'og-image.png'), optimize=True)

# ---------------------------------------------------------------- outlined display text (large words and numbers)
from fontTools import subset  # noqa: E402

outline = instancer.instantiateVariableFont(TTFont(FONT), {'wght': 800})
sub = subset.Subsetter(subset.Options(layout_features=['kern', 'tnum', 'lnum']))
sub.populate(text='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
sub.subset(outline)
removeOverlaps(outline)
outline.flavor = 'woff2'
outline.save(os.path.join(ROOT, 'src/assets/fonts/manrope-outline.woff2'))

pub = lambda gl: json.dumps([{k: v for k, v in g.items() if not k.startswith('_')} for g in gl])
write(os.path.join(BRAND_SRC, 'brandPaths.ts'),
      '// Generated by scripts/assets/build_logo.py. Do not edit by hand.\n'
      '// Wordmark outlined from Manrope Bold (SIL OFL 1.1), spaced as in the supplied logo artwork.\n'
      f'export const WORD = {pub(word)};\n'
      f'export const EV = {pub(ev)};\n'
      f'export const LAYOUT = {json.dumps({"total": TOTAL, "wordX": word_x, "baseline": baseline, "wordW": round(word_w, 2), "fullW": round(full_w, 2), "mark": {"y": MARK_Y, "w": round(MARK_W, 2), "h": MARK_H}})};\n')
print('logo width', TOTAL)
