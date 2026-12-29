#!/usr/bin/env python3
"""
Painted art for every nail shape and length other than the original Almond / Medium.

The hand itself is never repainted. Each style goes through three steps:

  guides   Take the nails off the approved hand (closing the fingertips), then lay out the
           new nails on it at exact sizes. Writes tmp/nailart/guide-<style>.png and
           prompt-<style>.txt.
  (paint)  The image server repaints each guide's nails, with the guide as its reference:
             hi-gen gen --ref guide-<style>.png --size 1024x1024 \\
               --prompt-file prompt-<style>.txt --seed N --out raw --name <style>
  build    Trace the painted nail outlines, match the skin and nail colours to the
           original, lift the shine onto a layer of its own, and keep only the nails and
           fingertips. Writes client/public/plates/nails/ and shared/src/nailStyles.ts.
           Which seed is used for each style is PICKS below.

Requires numpy, scipy, contourpy and Pillow. Run from the game directory:
  python3 scripts/make-nail-styles.py guides|build
"""
import math
import os
import pickle
import re
import sys
from concurrent.futures import ProcessPoolExecutor

import contourpy
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import splev, splprep

PLATES = 'client/public/plates'
WORK = 'tmp/nailart'
# The square of the plate that holds all five nails at their longest, and its working size.
X0, Y0, SIDE = 192, 336, 480
N = 1024
S = N / SIDE
OUT = SIDE * 2                 # the paint canvas is twice the plate
Q = 3                          # supersampling of drawn shapes

SHAPES = ['almond', 'square', 'oval', 'stiletto']
LENGTHS = ['short', 'medium', 'long']
STYLES = [f'{s}-{l}' for l in LENGTHS for s in SHAPES if (s, l) != ('almond', 'medium')]
PICKS = {k: 42 if k.endswith('-short') else 41 for k in STYLES} | {'stiletto-medium': 43, 'almond-short': 44}
# The model will not leave a fingertip bare below some nails, whatever it is told. Those nails are
# taken from its painting, made smaller from the cuticle (across, along; 1 is as painted), and set
# on the fingertips of a style it did get right.
RESET_ON = 'oval-short'
RESET = {
    'almond-short': {'index': (.93, .84), 'middle': (.93, .84), 'ring': (.93, .84), 'pinky': (.93, .84)},
}

# The same numbers as surfaces.ts: cuticle, angle, width.
GEO = {
    'thumb': ((244.69, 521.04), -66.56, 21.44), 'index': ((374.41, 453.9), 99.22, 51.14),
    'middle': ((446.48, 570.9), 101.27, 49.22), 'ring': ((523.61, 643.67), 106.59, 46.57),
    'pinky': ((596.53, 684.6), 114.35, 35.51),
}
# Where each bare fingertip's outline runs once its nail is gone, joined to the drawn finger.
TIPS = {
    'thumb': [(300, 449), (295, 443), (289, 439.5), (283, 440.5), (278, 446), (274, 452)],
    'index': [(327, 487), (334, 508), (345, 525), (357, 534), (369, 536.5), (382, 534), (395, 525), (407, 510)],
    'middle': [(401.7, 613), (404, 630), (411, 646), (422, 658), (436, 663), (451, 659), (466, 649), (478, 632)],
    'ring': [(477, 683), (478.5, 700), (484, 715), (493, 725), (505, 729), (518, 728), (533, 722), (548, 710)],
    'pinky': [(556, 712), (554.5, 727), (557, 741), (564, 750), (574, 754), (586, 753.5), (600, 746.5), (613, 737)],
}


# ---- small helpers

def colour(*rgb):
    return np.array(rgb, float)


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blend(base, other, k):
    k = k[..., None]
    return base * (1 - k) + other * k


def load(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(float)


def save(path, a):
    Image.fromarray(a.clip(0, 255).round().astype('uint8')).save(path)


def grow(mask, r):
    return nd.distance_transform_edt(~mask) <= r


def smooth3(a, sigma):
    return np.stack([nd.gaussian_filter(a[..., c], sigma) for c in range(3)], -1)


def raster(pts, box=(0, 0, N, N), widths=None):
    """Coverage of a polygon in plate pixels, or of an ink line when each point has a width."""
    x0, y0, x1, y1 = box
    m = Image.new('L', ((x1 - x0) * Q, (y1 - y0) * Q), 0)
    d = ImageDraw.Draw(m)
    q = [(((x - X0) * S - x0) * Q, ((y - Y0) * S - y0) * Q) for x, y in pts]
    if widths is None:
        d.polygon(q, fill=255)
    else:
        for (x, y), w in zip(q, widths):
            r = w * S * Q / 2
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return np.asarray(m.resize((x1 - x0, y1 - y0), Image.BOX)) / 255


def along(p, closed=True, step=.12):
    """The same line with evenly spaced points."""
    p = np.vstack([p, p[:1]]) if closed else p
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.linspace(0, s[-1], max(4, int(s[-1] / step)) + 1)
    t = t[:-1] if closed else t
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]


# ---- the original nails

CONTOURS = open('shared/src/nailContours.ts').read().split('RIGHT_NAIL')[0]


def contour(name):
    d = re.search(name + r": '([^']+)'", CONTOURS).group(1)
    tok = re.findall(r'[MCLZ]|-?[\d.]+', d)
    i, pts = 0, []
    while tok[i] != 'Z':
        n = 1 if tok[i] in 'ML' else 3
        p = np.array(tok[i + 1:i + 1 + 2 * n], float).reshape(-1, 2)
        i += 1 + 2 * n
        if n == 1:
            pts.append(p[0])
            continue
        a, (b, c, e) = pts[-1], p
        for t in np.linspace(0, 1, 13)[1:]:
            pts.append((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * e)
    return np.array(pts)


class Nail:
    """One nail in its own frame: u across in plate pixels, v along, 0 at the cuticle, 1 at the original tip."""

    def __init__(self, name):
        self.name = name
        c, a, self.width = GEO[name]
        a = math.radians(a)
        self.c = np.array(c)
        self.al = np.array([math.cos(a), math.sin(a)])
        self.ac = np.array([math.sin(a), -math.cos(a)])
        self.contour = contour(name)
        p = along(self.contour) - self.c
        u, v = p @ self.ac, p @ self.al
        self.v0, self.L = v.min(), v.max() - v.min()
        v = (v - self.v0) / self.L
        self.vs = np.linspace(0, 1, 120)
        lo, hi = [], []
        for x in self.vs:
            near = np.abs(v - x) < .012
            lo.append(u[near].min())
            hi.append(u[near].max())
        self.mid = (np.array(lo) + hi) / 2
        self.half = (np.array(hi) - lo) / 2

    def at(self, u, v):
        return self.c + np.outer(u, self.ac) + np.outer(self.v0 + np.asarray(v, float) * self.L, self.al)

    def local(self, box=(0, 0, N, N)):
        x0, y0, x1, y1 = box
        yy, xx = np.mgrid[y0:y1, x0:x1]
        p = np.stack([(xx + .5) / S + X0 - self.c[0], (yy + .5) / S + Y0 - self.c[1]], -1)
        return p @ self.ac, (p @ self.al - self.v0) / self.L

    def style(self, shape, length):
        """Outline of a style. The cuticle end is always the original's; only the free end differs."""
        i = LENGTHS.index(length)
        end = {'almond': (.82, 1, 1.40), 'square': (.80, 1.0, 1.34),
               'oval': (.84, 1.05, 1.38), 'stiletto': (.98, 1.14, 1.62)}[shape][i]
        keep = {'almond': .42, 'square': .55, 'oval': .52, 'stiletto': .36}[shape]
        if (shape, length) == ('almond', 'short'):
            keep = .28                      # so short, it has to taper early to look like one
        if self.name == 'thumb':
            keep = min(keep, .5)
            end = (.86, 1.0, 1.32)[i] * (1.1 if shape == 'stiletto' else 1)
        v = np.r_[np.linspace(0, keep, 60), keep + (end - keep) * np.sin(np.linspace(0, np.pi / 2, 120)[1:])]
        H, C = np.interp(keep, self.vs, self.half), np.interp(keep, self.vs, self.mid)
        bed = (self.vs > .2) & (self.vs < .78)
        lean = np.polyfit(self.vs[bed], self.mid[bed], 1)[0] * .22
        mid, half = [], []
        for x in v:
            if x <= keep:
                mid.append(np.interp(x, self.vs, self.mid))
                half.append(np.interp(x, self.vs, self.half))
                continue
            t = (x - keep) / (end - keep)
            if shape == 'square':
                left, r = (end - x) * self.L, min(6, H * .45)
                h = H * (1 - .06 * t) * (1 - .07 * t * (length == 'short'))
                h -= r - math.sqrt(max(0, r * r - (r - left) ** 2)) if left < r else 0
            elif shape == 'oval':
                h = H * (1 - t ** 2.3) ** .52
            elif shape == 'almond':
                h = H * (1 - t ** 2) ** .62
            else:
                h = H * max(0, 1 - t ** 1.3) ** .86
            mid.append(C + lean * (1 - math.exp(-(x - keep) / .22)))
            half.append(h)
        mid, half = np.array(mid), np.array(half)
        self.end, self.v, self.m, self.h = end, v, mid, half
        return np.vstack([self.at(mid - half, v), self.at(mid + half, v)[::-1]])

    def across(self, U, V):
        """-1 at the left wall, 1 at the right, for the style last asked for."""
        return (U - np.interp(V, self.v, self.m)) / np.maximum(np.interp(V, self.v, self.h), .8)

    def smile(self, shape, length):
        """Where the pink bed ends on the centre line."""
        if length == 'short':
            return self.end - (.2 if shape == 'stiletto' else .11)
        return min(self.end - (.13 if self.name == 'thumb' else .10), .90)


# ---- guides

def fill(img, hole, known):
    """Fill a hole from the known pixels round it, nearest scale first."""
    if not hole.any():
        return img.copy()
    ys, xs = np.where(hole)                 # only the neighbourhood matters, and it is far quicker
    part = np.s_[max(0, ys.min() - 110):ys.max() + 110, max(0, xs.min() - 110):xs.max() + 110]
    whole = img.copy()
    img, hole, known = img[part], hole[part], known[part]
    out, todo = img.copy(), hole.copy()
    for sigma in (4, 9, 20, 45):
        w = nd.gaussian_filter(known.astype(float), sigma)
        est = np.stack([nd.gaussian_filter(img[..., c] * known, sigma) for c in range(3)], -1)
        est /= np.maximum(w, 1e-6)[..., None]
        k = todo & (w > .12)
        out[k] = est[k]
        todo &= ~k
    out[todo] = est[todo]
    use = (hole | known).astype(float)       # smooth it, but never with the ink beside it
    soft = smooth3(out * use[..., None], 5) / np.maximum(nd.gaussian_filter(use, 5), 1e-6)[..., None]
    out[hole] = soft[hole]
    whole[part] = out
    return whole


def bare_hand(hand):
    """The approved hand with no nails: skin where they were, and every fingertip closed."""
    img, touched, ink = hand.copy(), np.zeros((N, N), bool), np.zeros((N, N))
    lum = hand.mean(-1)
    lines = nd.binary_dilation(nd.black_tophat(lum, size=15) > 22, iterations=3)
    yy = np.mgrid[:N, :N][0]
    for name, tip in TIPS.items():
        nail = Nail(name)
        curve = np.array(splev(np.linspace(0, 1, 400), splprep(np.array(tip, float).T, s=0)[0])).T
        hole = grow(raster(nail.contour) > .5, 6.5 * S)
        if name == 'thumb':
            hole &= yy / S + Y0 < 516       # the cuticle end stays as drawn
            body = np.vstack([curve, [(262, 470), (240, 524), (262, 540), (300, 500)]])
        else:
            body = np.vstack([curve, [curve[-1] - nail.al * 110, curve[0] - nail.al * 110]])
        flesh = raster(body) > .5
        near = grow(hole, 34) & ~hole & ~lines
        skin = fill(img, hole & flesh, near & flesh & (hand[..., 0] > 205))
        behind = near & ~flesh & ((hand.min(-1) > 190) if name == 'thumb' else (hand[..., 0] < 235))
        back = fill(img, hole & ~flesh, behind)
        img = np.where((hole & flesh)[..., None], skin, np.where((hole & ~flesh)[..., None], back, img))
        ink = np.maximum(ink, raster(along(curve, False), widths=np.full(9999, 2.5)))
        touched |= hole
    ink *= nd.gaussian_filter(touched.astype(float), 6) ** .5
    return blend(img, colour(72, 40, 20), ink), touched


def draw_nail(img, nail, shape, length):
    o = nail.style(shape, length)
    q = (o - [X0, Y0]) * S
    x0, y0 = np.maximum(np.floor(q.min(0) - 40), 0).astype(int)
    x1, y1 = np.minimum(np.ceil(q.max(0) + 48), N).astype(int)
    box = (x0, y0, x1, y1)
    U, V = nail.local(box)
    X, XX = nail.across(U, V), (U - np.interp(V, nail.v, nail.m)) / nail.h.max()
    im, a = img[y0:y1, x0:x1], raster(o, box)
    if nail.name != 'thumb':                # a soft shadow on the palm, longer for a longer nail
        reach = {'short': 0, 'medium': .5, 'long': 1}[length] + (.3 if shape == 'stiletto' else 0)
        sh = nd.gaussian_filter(nd.shift(a, ((3 + 5 * reach) * 1.5, (2 + 4 * reach) * 1.5)), 2.6)
        im = blend(im, colour(120, 62, 24), sh * (.30 + .12 * reach) * ramp(.55, .95, V))
    bed = np.broadcast_to(colour(253, 208, 177), im.shape)
    bed = blend(bed, colour(243, 188, 155), ramp(-.62, -1.02, X) * .75)
    bed = blend(bed, colour(247, 195, 162), ramp(.32, .5, X) * (1 - ramp(.68, .8, X)) * .7)
    bed = blend(bed, colour(254, 221, 196), ramp(.78, .9, X) * .7)
    bed = blend(bed, colour(244, 190, 158), (1 - ramp(0, .10, V)) * .6)
    tip = np.broadcast_to(colour(254, 243, 220), im.shape)
    tip = blend(tip, colour(238, 214, 178), ramp(.45, 1.0, X) * .55)
    edge = nail.smile(shape, length) - .17 * np.clip(XX, -1.05, 1.05) ** 2 * (.5 if nail.name == 'thumb' else 1)
    bed = blend(bed, colour(228, 168, 134), np.exp(-((V - edge + .012) / .010) ** 2) * .35)
    art = blend(bed, tip, ramp(edge - .010, edge + .010, V))
    top, bottom = .09, min(.68, nail.end * .66)
    f = np.clip((V - top) / (bottom - top), 0, 1)
    wide = .19 * np.sin(np.pi * f ** .8) ** .5
    streak = (1 - ramp(wide - .05, wide + .03, np.abs(X + .40 - .04 * f))) * ((V > top) & (V < bottom))
    art = blend(art, colour(255, 254, 250), nd.gaussian_filter(streak, .8))
    im = blend(im, art, a)
    d = along(o)
    vv = ((d - nail.c) @ nail.al - nail.v0) / nail.L
    k = raster(d, box, 1.35 + 1.15 * ramp(.35, min(nail.end, 1), vv))
    dark = ramp(.3, .8, V)[..., None]
    img[y0:y1, x0:x1] = blend(im, colour(104, 60, 40) * (1 - dark) + colour(66, 35, 19) * dark, k)


WORDS = {
    'almond': 'softly tapered almond nails with slim rounded tips',
    'square': 'square nails with straight sides, a flat straight free edge and slightly softened corners',
    'oval': 'oval nails with smooth, full, evenly rounded tips',
    'stiletto': 'stiletto nails tapering to sharp points',
    'short': 'short', 'medium': 'medium length', 'long': 'long',
}


def prompt(shape, length):
    paint = ('Glossy pale peach pink nail beds with soft painterly streaks, creamy white tips with a curved smile '
             'line, one white highlight streak on each nail, and an even, crisp dark brown ink outline all the way '
             'around every nail.')
    if length == 'short':
        taper = (' Every nail is widest near the cuticle and narrows clearly along its length to a slim, pointed-oval '
                 'tip, like an almond.') if shape == 'almond' else ''
        # Left to itself the model lengthens a short nail until it hides the fingertip.
        return ('The same hand illustration with every shape exactly where it is. The nails are very short and '
                f'closely trimmed, {WORDS[shape]}.{taper} They do not reach the end of the fingers: below the white '
                'edge of every nail the bare, rounded, tan skin of the fingertip is plainly visible, closed by the '
                "finger's own dark outline. Keep that strip of skin on every finger and do not make any nail longer "
                f'or wider. Only polish the painting of the nails. {paint}')
    return ('The same hand illustration, unchanged pose, fingers, colours, lines and background. Repaint only the '
            f'fingernails beautifully, keeping exactly their outline, size and position: {WORDS[length]} '
            f'{WORDS[shape]}. {paint}')


def original():
    plate = Image.open(f'{PLATES}/left.png').convert('RGB')
    return np.asarray(plate.crop((X0, Y0, X0 + SIDE, Y0 + SIDE)).resize((N, N), Image.LANCZOS)).astype(float)


def guides():
    hand, touched = bare_hand(original())
    save(f'{WORK}/bare.png', hand)
    np.save(f'{WORK}/touched.npy', touched)
    for key in STYLES:
        shape, length = key.split('-')
        img = hand.copy()
        for name in ('index', 'middle', 'ring', 'pinky', 'thumb'):
            draw_nail(img, Nail(name), shape, length)
        save(f'{WORK}/guide-{key}.png', img)
        with open(f'{WORK}/prompt-{key}.txt', 'w') as f:
            f.write(prompt(shape, length))
    sheet(f'{WORK}/guides.png', lambda key: Image.open(f'{WORK}/guide-{key}.png'))


def sheet(path, picture, box=(0, 0, N, N), cell=480):
    """All twelve styles on one page, shapes across and lengths down, with the original among them."""
    page = Image.new('RGB', (len(SHAPES) * cell, len(LENGTHS) * cell), 'white')
    for j, length in enumerate(LENGTHS):
        for i, shape in enumerate(SHAPES):
            key = f'{shape}-{length}'
            im = picture(key) if key in STYLES else Image.fromarray(original().astype('uint8'))
            if im:
                page.paste(im.convert('RGB').crop(box).resize((cell, cell), Image.LANCZOS), (i * cell, j * cell))
    page.save(path)


# ---- build

def brightness(img):
    return img @ np.array([.35, .45, .2])


def edge_of(inside, out):
    """Outline of a mask at twice the working size, `out` plate pixels outside it. Plate pixels."""
    reach = nd.distance_transform_edt(inside) - nd.distance_transform_edt(~inside)
    found = contourpy.contour_generator(z=nd.gaussian_filter(reach, 1.6)).lines(-out * S * 2)
    p = max(found, key=len)[:-1]
    return p / (S * 2)


def trace(img, nail, guide):
    """
    The painted nail: everything inside its ink line, found by filling from the middle of the bed.
    Returns the middle of the ink line, the paint clip, and how far the painting is from the guide.
    The clip reaches a little into the ink, so that no pale fringe shows.
    """
    q = (guide - [X0, Y0]) * S
    x0, y0 = np.maximum(q.min(0) - 50, 0).astype(int)
    x1, y1 = np.minimum(q.max(0) + 50, N).astype(int)
    lum = nd.zoom(nd.gaussian_filter(brightness(img[y0:y1, x0:x1]), .5), 2, order=1, grid_mode=True, mode='nearest')
    parts, _ = nd.label(lum > 150)
    cx, cy = (nail.at([np.interp(.45, nail.vs, nail.mid)], [.45])[0] - [X0, Y0]) * S
    inside = nd.binary_fill_holes(parts == parts[int((cy - y0) * 2), int((cx - x0) * 2)])
    size, meant = inside.sum() / 4, (raster(guide) > .5).sum()
    if not .6 < size / meant < 1.8:
        raise ValueError(f'{nail.name}: filled {size / meant:.2f} of the guide; is there a gap in the ink?')
    corner = np.array([x0, y0]) / S + [X0, Y0] + .25 / S
    line, clip = (edge_of(inside, out) + corner for out in (1.4, .45))
    apart = np.hypot(*(line[:, None] - along(guide, step=1.0)[None]).transpose(2, 0, 1)).min(1)
    return line, clip, float(apart.max())


def simplify(p, eps=.06):
    """Douglas-Peucker: fewer points, never more than eps plate pixels off."""
    if len(p) < 3:
        return p
    a, b = p[0], p[-1]
    d = b - a
    size = np.hypot(*d)
    far = np.hypot(*(p - a).T) if size < 1e-9 else np.abs(d[0] * (p[:, 1] - a[1]) - d[1] * (p[:, 0] - a[0])) / size
    i = int(far.argmax())
    if far[i] <= eps:
        return np.array([a, b])
    return np.vstack([simplify(p[:i + 1], eps)[:-1], simplify(p[i:], eps)])


def retouch(img, key):
    """One slip of the brush: a stub of ink beside the short stiletto's thumb nail, and a gap in its line."""
    if (key, PICKS[key]) != ('stiletto-short', 42):
        return img
    layer = np.zeros((2, N, N))
    for i, (pts, width) in enumerate((
        ([(203, 202), (214, 202), (214, 223), (210, 220.5), (203, 217)], None),
        ([(200.7, 203), (201.7, 212), (202.3, 222), (200.8, 234)], 3.6))):
        p = np.array(pts, float) / S + [X0, Y0]
        layer[i] = raster(p) if width is None else raster(along(p, False), widths=np.full(999, width / S))
    return blend(blend(img, colour(250, 242, 214), nd.gaussian_filter(layer[0], .7)), colour(56, 37, 20), layer[1])


def reset(key):
    """The painting of a style with the nails in RESET shrunk and put on properly painted fingertips."""
    raw, under = retouch(load(f'{WORK}/raw/{key}_{PICKS[key]}.png'), key), load(f'{WORK}/raw/{RESET_ON}_{PICKS[RESET_ON]}.png')
    for name, (across, along_) in RESET.get(key, {}).items():
        n = Nail(name)
        old = grow(raster(trace(under, n, n.style(*RESET_ON.split('-')))[0]) > .5, 2.6 * S)
        mine = grow(raster(trace(raw, n, n.style(*key.split('-')))[0]) > .5, .8 * S)
        near = grow(old | mine, 16)
        flesh = (under[..., 0] > 205) & (under.min(-1) < 170) & (brightness(under) > 150)
        skin = fill(under, old, near & ~old & flesh)
        U, V = n.local()
        u, v = U / across, V / along_
        p = n.c + u[..., None] * n.ac + (n.v0 + v * n.L)[..., None] * n.al
        at = [(p[..., 1] - Y0) * S - .5, (p[..., 0] - X0) * S - .5]
        nail = np.stack([nd.map_coordinates(raw[..., c], at, order=3, mode='nearest') for c in range(3)], -1)
        a = nd.map_coordinates(nd.gaussian_filter(mine.astype(float), .7), at, order=1)
        ground = np.clip(nd.gaussian_filter(grow(near, 4).astype(float), 3), 0, 1)
        raw = blend(blend(raw, skin, ground), nail, a)
    return raw


BED, CREAM = colour(252, 206, 174), colour(254, 245, 229)


def build_style(key):
    path = f'{WORK}/raw/{key}_{PICKS[key]}.png'
    if not os.path.exists(path):
        return key, None
    # a style whose painting and script have not changed since is not worked out again
    kept = f'{WORK}/kept-{key}.pickle'
    newest = max(map(os.path.getmtime, (path, __file__, f'{WORK}/bare.png')))
    if os.path.exists(kept) and os.path.getmtime(kept) > newest:
        return key, pickle.load(open(kept, 'rb'))
    shape, length = key.split('-')
    raw, bare, touched = reset(key), load(f'{WORK}/bare.png'), np.load(f'{WORK}/touched.npy')
    nails, lines, clips, moved = {}, {}, {}, {}
    inside = np.zeros((N, N))
    for name in GEO:
        nails[name] = Nail(name)
        lines[name], clips[name], moved[name] = trace(raw, nails[name], nails[name].style(shape, length))
        inside = np.maximum(inside, raster(lines[name]))
    nail = np.clip((2.2 * S - nd.distance_transform_edt(inside < .5)) / 2 + .5, 0, 1)   # with its ink

    # skin: take out the slow colour drift between the painting and the approved hand
    same = (nail < .05) & (np.abs(raw - bare).max(-1) < 45)
    w = np.maximum(nd.gaussian_filter(same.astype(float), 12), .02)[..., None]
    skin = raw + np.stack([nd.gaussian_filter((bare - raw)[..., c] * same, 12) for c in range(3)], -1) / w

    # nails: the original's peach bed and cream tip, with ink and highlights left alone
    nail_art, shine = raw.copy(), np.zeros((N, N))
    data = {}
    for name, n in nails.items():
        U, V = n.local()
        X = n.across(U, V)
        core = nd.binary_erosion(raster(lines[name]) > .9, iterations=int(2 * S))
        lum, sat = raw.mean(-1), raw.max(-1) - raw.min(-1)
        guess = n.smile(shape, length)
        sat_of = lambda k: np.percentile(sat[k], 75)
        bed = core & (V < guess - .22)
        bed &= sat > sat_of(bed) * .7           # not the highlight
        bed_col = np.median(raw[bed], 0)
        bed_sat = bed_col.max() - bed_col.min()
        left = bed & (X < .1)                   # the bed is lighter on the side of the highlight
        lit = np.percentile(raw[left][:, 2], 80) + 6

        # the smile line: in each strip along the nail, the last of the pink before the cream
        # (looking from the tip, as the highlight is pale too)
        us, vs = [], []
        pink = core & (sat > bed_sat * .62) & (lum > 185)
        for u in np.linspace(-.62, .62, 26) * n.h.max() + np.interp(guess, n.v, n.m):
            strip = np.abs(U - u) < .8
            if (strip & pink).any() and (strip & core).any():
                last = np.percentile(V[strip & pink], 99)
                if V[strip & core].max() - last > .02 and last > guess - .35:
                    us.append(u)
                    vs.append(n.v0 + last * n.L)
        us, vs = np.array(us), np.array(vs)
        if len(us) >= (24 if name == 'thumb' else 21):
            fit = np.polyfit(us, vs, 2)
            good = np.abs(np.polyval(fit, us) - vs) < 3
            fit = np.polyfit(us[good], vs[good], 2) if good.sum() >= 8 else fit
        else:
            fit = np.array([-.17 * n.L / n.h.max() ** 2, 0, n.v0 + guess * n.L])    # as in the guide
        smile = (np.polyval(fit, U) - n.v0) / n.L
        o = clips[name] - n.c
        data[name] = dict(line=clips[name], tip=(o @ n.al).max(), smile=fit[::-1], n=len(us), moved=moved[name])

        # shine: whatever is brighter than the bed, in the streak's part of the nail only
        window = ramp(-.92, -.80, X) * (1 - ramp(.12, .25, X)) * ramp(.01, .04, V) * (1 - ramp(smile - .05, smile - .01, V))
        bright = np.clip((raw[..., 2] - lit) / (246 - lit), 0, 1) * window * core
        parts, _ = nd.label(nd.binary_opening(bright > .05, iterations=1))
        size = np.bincount(parts.ravel())
        size[0] = 0
        streaks = np.isin(parts, np.where(size > max(1, size.max() * .15))[0])     # not stray pale corners
        bright *= grow(streaks, 2)
        streak = nd.gaussian_filter(bright, .7)
        hole = grow(streaks, 3) & core & (V < smile - .01)
        filled = fill(raw, hole, core & ~hole & (V < smile - .02) & (sat > bed_sat * .6) & (lum > np.percentile(lum[bed], 30)))
        base = blend(raw, filled, np.clip(nd.gaussian_filter(grow(hole, 1).astype(float), 1.2), 0, 1) * core)
        # pale pixels are the tip's, or a glint on the bed, which must stay white
        pale = (1 - ramp(.40, .80, nd.gaussian_filter(base.max(-1) - base.min(-1), .8) / bed_sat))[..., None]
        tip_px = core & (V > smile + .03)
        tip_col = np.median(raw[tip_px], 0) if tip_px.sum() > 40 else CREAM
        shift = (BED - bed_col) * (1 - pale) + (CREAM - tip_col) * pale * ramp(smile - .06, smile - .02, V)[..., None]
        light = np.clip((base.mean(-1) - 110) / 70, 0, 1)[..., None]
        own = raster(lines[name]) > .02
        nail_art = np.where(own[..., None], base + shift * light, nail_art)
        shine = np.maximum(shine, streak)

    art = blend(skin, nail_art, nail)
    keep = grow(touched | (nail > .02), 6)
    alpha = np.maximum(nd.gaussian_filter(grow(keep, 3).astype(float), 3.0), nail)
    rgba = Image.fromarray(np.dstack([art.clip(0, 255), alpha * 255]).round().astype('uint8'), 'RGBA')
    os.makedirs(f'{PLATES}/nails', exist_ok=True)
    small = Image.merge('RGBA', [c.resize((OUT, OUT), Image.LANCZOS) for c in rgba.split()])
    small.save(f'{PLATES}/nails/{key}.webp', quality=92, method=4)
    white = np.dstack([np.full((N, N, 3), 255.), shine * 255]).round().astype('uint8')
    Image.fromarray(white, 'RGBA').resize((OUT, OUT), Image.LANCZOS).save(
        f'{PLATES}/nails/{key}-gloss.webp', quality=90, method=4)
    look = blend(blend(original(), art, alpha), colour(255, 255, 255), shine)
    save(f'{WORK}/look-{key}.png', look)
    pickle.dump(data, open(kept, 'wb'))
    return key, data


HEADER = '''/**
 * The painted nail styles: for each nail of the left hand, its exact outline as painted, how far
 * its tip is from the cuticle, and its smile line (y = a + b*x + c*x*x), the last two in the
 * nail's own frame, in plate pixels. Almond / Medium is the original plate and is not here.
 * Generated by scripts/make-nail-styles.py; do not edit by hand.
 */
export interface StyleNail {
  contour: string;
  tip: number;
  smile: [number, number, number];
}

export const NAIL_STYLES: Record<string, Record<string, StyleNail>> = {
'''


def build():
    with ProcessPoolExecutor(min(8, os.cpu_count() or 1)) as pool:
        done = {k: d for k, d in pool.map(build_style, STYLES) if d}
    text = HEADER
    for key, data in done.items():
        text += f"  '{key}': {{\n"
        for name, d in data.items():
            half = len(d['line']) // 2
            pts = np.vstack([simplify(d['line'][:half + 1])[:-1], simplify(np.vstack([d['line'][half:], d['line'][:1]]))[:-1]])
            path = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + ' Z'
            a, b, c = d['smile']
            text += f"    {name}: {{\n      contour: '{path}',\n      tip: {d['tip']:.2f}, smile: [{a:.3f}, {b:.4f}, {c:.5f}],\n    }},\n"
        text += '  },\n'
        print(f'{key:16}', '  '.join(f"{n} moved {d['moved']:.1f} smile {d['n']}/26" for n, d in data.items()))
    open('shared/src/nailStyles.ts', 'w').write(text + '};\n')
    missing = [k for k in STYLES if k not in done]
    if missing:
        print('NOT PAINTED YET:', ', '.join(missing))
    sheet(f'{WORK}/looks.png', lambda k: Image.open(f'{WORK}/look-{k}.png') if k in done else None)


if __name__ == '__main__':
    os.makedirs(f'{WORK}/raw', exist_ok=True)
    {'guides': guides, 'build': build}[sys.argv[1]]()
