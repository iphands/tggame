#!/usr/bin/env python3
"""
Derive exact nail contours and the specular reflection from the approved hand plate.

The old paint masks were low-resolution, colour-segmented PNGs: they missed parts of
each nail and left a jagged pale fringe. Here we trace the closed dark outline around
each nail (flood fill from the old rough mask, stopped by the outline's dark pixels),
smooth the result with potrace, and write SVG paths into shared/src/nailContours.ts.
Canvas clips those paths at the paint canvas's full 2x backing resolution.

We also split the white specular streak out of left.png into plates/gloss-left.png
(white with alpha) and plates/clean-left.png (the plate with the streak filled in),
so the exact same reflection can be drawn ABOVE the paint.
The right plate is an exact horizontal mirror of the left, so both hands share
one contour set and one pair of gloss/clean images (mirrored at draw time).

Requires: Python 3, Pillow, potrace. Run from the game directory.
"""
from collections import deque
from PIL import Image, ImageFilter
import math
import re
import subprocess

ROOT = '.'
PLATES = f'{ROOT}/client/public/plates'
W, H = 864, 1536
DARK = (215, 158, 112)         # the hand's dark brown outline and creases
ALLOW_PAD = 8                  # how far from the rough mask the fill may travel
OUTLINE_DILATE = 1             # dilate the fill to the centre of the outline stroke
TURDSIZE = 30                  # ignore speckles smaller than this many pixels

NAILS = [
    ('thumb', [239, 429, 287, 519], (244.69, 521.04), -66.56, 21.44, 100.87),
    ('index', [341, 454, 394, 537], (374.41, 453.90), 99.22, 51.14, 83.85),
    ('middle', [410, 571, 464, 664], (446.48, 570.90), 101.27, 49.22, 94.33),
    ('ring', [484, 642, 538, 729], (523.61, 643.67), 106.59, 46.57, 88.80),
    ('pinky', [557, 683, 605, 755], (596.53, 684.60), 114.35, 35.51, 75.73),
]


def box_dilate(grid, w, h, radius):
    """Separable square dilation: O(w*h*radius) instead of O(w*h*radius*radius)."""
    horiz = bytearray(w * h)
    for y in range(h):
        row = y * w
        for x in range(w):
            if not grid[row + x]:
                continue
            for nx in range(max(0, x - radius), min(w, x + radius + 1)):
                horiz[row + nx] = 1
    out = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            if not horiz[y * w + x]:
                continue
            for ny in range(max(0, y - radius), min(h, y + radius + 1)):
                out[ny * w + x] = 1
    return out


def dilate(grid, w, h, radius):
    return box_dilate(grid, w, h, radius)


def erode(grid, w, h, radius):
    """Separable square erosion."""
    horiz = bytearray(w * h)
    for y in range(h):
        row = y * w
        for x in range(w):
            ok = True
            for nx in range(max(0, x - radius), min(w, x + radius + 1)):
                if not grid[row + nx]:
                    ok = False
                    break
            horiz[row + x] = 1 if ok else 0
    out = bytearray(w * h)
    for y in range(h):
        row = y * w
        for x in range(w):
            if not horiz[row + x]:
                continue
            ok = True
            for ny in range(max(0, y - radius), min(h, y + radius + 1)):
                if not horiz[ny * w + x]:
                    ok = False
                    break
            out[row + x] = 1 if ok else 0
    return out


def potrace_absolute(pbm, svg, ox, oy, h, mirror=False):
    """Convert potrace's SVG (bottom-left origin, y up) into plate-pixel paths (y down)."""
    subprocess.run([
        'potrace', '-s', '-u', '2', '-a', '1.0', '-O', '0.2',
        '-t', str(TURDSIZE), '-o', svg, pbm,
    ], check=True)
    d = re.search(r'd="([^"]+)"', open(svg).read()).group(1)
    tokens = re.findall(r'[MmLlCcZz]|-?\d+(?:\.\d+)?', d)
    i, cmd = 0, None
    cur = (0.0, 0.0)
    subpaths = []
    points = []
    parts = []

    def absolute(x, y):
        px, py = ox + x / 2, oy + h - y / 2
        return (W - px if mirror else px, py)

    def delta(dx, dy):
        return ((-dx if mirror else dx) / 2, -dy / 2)

    def add(a, b):
        return (a[0] + b[0], a[1] + b[1])

    def finish():
        if parts:
            subpaths.append((points, ' '.join(parts + ['Z'])))

    while i < len(tokens):
        t = tokens[i]
        if t in ('M', 'm', 'C', 'c', 'L', 'l', 'Z', 'z'):
            cmd = t
            i += 1
            if cmd in ('Z', 'z'):
                finish()
                parts, points, cmd = [], [], None
                continue
        if cmd in ('M', 'm'):
            if parts:
                finish()
                parts, points = [], []
            p = (float(tokens[i]), float(tokens[i + 1]))
            i += 2
            cur = absolute(*p) if cmd == 'M' else add(cur, delta(*p))
            x, y = cur
            parts.append(f'M{x:.1f} {y:.1f}')
            points.append(cur)
        elif cmd in ('C', 'c'):
            p1 = (float(tokens[i]), float(tokens[i + 1]))
            p2 = (float(tokens[i + 2]), float(tokens[i + 3]))
            p3 = (float(tokens[i + 4]), float(tokens[i + 5]))
            i += 6
            if cmd == 'c':
                c1, c2, end = add(cur, delta(*p1)), add(cur, delta(*p2)), add(cur, delta(*p3))
            else:
                c1, c2, end = absolute(*p1), absolute(*p2), absolute(*p3)
            parts.append(f'C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {end[0]:.1f} {end[1]:.1f}')
            points.extend((c1, c2, end))
            cur = end
        elif cmd in ('L', 'l'):
            p = (float(tokens[i]), float(tokens[i + 1]))
            i += 2
            end = absolute(*p) if cmd == 'L' else add(cur, delta(*p))
            parts.append(f'L{end[0]:.1f} {end[1]:.1f}')
            points.append(end)
            cur = end
        else:
            raise ValueError(f'Unexpected SVG token {t!r} at {i} in {d[:80]!r}')
    if parts:
        finish()
    # Keep only the main nail outline; potrace may also emit tiny holes or speckles.
    def box_area(item):
        pts = item[0]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        return (max(xs) - min(xs)) * (max(ys) - min(ys))
    return max(subpaths, key=box_area)[1]


def trace_nail(plate_img, rough_img, bbox):
    pad = ALLOW_PAD + 8
    x0, y0 = max(0, bbox[0] - pad), max(0, bbox[1] - pad)
    x1, y1 = min(W, bbox[2] + pad), min(H, bbox[3] + pad)
    w, h = x1 - x0, y1 - y0
    pp, rp = plate_img.load(), rough_img.load()

    barrier = bytearray(w * h)
    rough = bytearray(w * h)
    sx = sy = n = 0
    for y in range(h):
        for x in range(w):
            r, g, b = pp[x0 + x, y0 + y]
            barrier[y * w + x] = 1 if (r < DARK[0] and g < DARK[1] and b < DARK[2]) else 0
            if rp[x0 + x, y0 + y][3] > 128:
                rough[y * w + x] = 1
                sx += x
                sy += y
                n += 1
    barrier = dilate(barrier, w, h, 1)
    allow = dilate(rough, w, h, ALLOW_PAD)
    sx, sy = sx // n, sy // n

    inside = bytearray(w * h)
    q = deque([(sx, sy)])
    inside[sy * w + sx] = 1
    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            j = ny * w + nx
            if 0 <= nx < w and 0 <= ny < h and allow[j] and not barrier[j] and not inside[j]:
                inside[j] = 1
                q.append((nx, ny))
    filled = dilate(inside, w, h, OUTLINE_DILATE)
    pbm = f'P1\n{w} {h}\n' + '\n'.join('1' if v else '0' for v in filled) + '\n'
    return (x0, y0, w, h, filled, pbm)


def local_matrix(cuticle, angle):
    a = math.radians(angle)
    return (math.sin(a), -math.cos(a), math.cos(a), math.sin(a), cuticle[0], cuticle[1])


def build_gloss(plate_img, traces):
    """
    Split the specular streak out of left.png into two pictures:
      gloss-left.png: white with the streak's alpha (drawn ABOVE the paint)
      clean-left.png: the plate with the streak filled from surrounding nail colour
    Overlaid, they reconstruct the original nail; with paint between them, the
    same reflection sits on top of the colour.
    """
    alpha = Image.new('L', (W, H), 0)
    ap = alpha.load()
    pp = plate_img.load()
    regions = []
    for (nid, _, cuticle, angle, width, length), trace in zip(NAILS, traces):
        x0, y0, w, h, filled, _ = trace
        interior = erode(filled, w, h, 2)
        a, b, c, d, e, f = local_matrix(cuticle, angle)
        det = a * d - b * c
        for y in range(h):
            for x in range(w):
                if not interior[y * w + x]:
                    continue
                px, py = x0 + x, y0 + y
                dx, dy = px - e, py - f
                lx = (d * dx - c * dy) / det
                ly = (-b * dx + a * dy) / det
                if ly < length * 0.08 or ly > length * 0.70:
                    continue
                if lx < -width * 0.45 or lx > width * 0.28:
                    continue
                r, g, blue = pp[px, py]
                # The bed sits around blue 175; the bright streak reaches 245.
                strength = (blue - 184) / (246 - 184)
                if strength <= 0:
                    continue
                ap[px, py] = max(ap[px, py], min(255, round(strength * 255)))
        regions.append((x0, y0, w, h))
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.8))
    ap = alpha.load()

    clean = plate_img.copy()
    cp = clean.load()
    # Jacobi diffusion inside the streak only, so the surrounding nail colour
    # flows across the highlight and the rest of the plate stays untouched.
    for x0, y0, w, h in regions:
        hole = bytearray(w * h)
        for y in range(h):
            for x in range(w):
                hole[y * w + x] = 1 if ap[x0 + x, y0 + y] > 2 else 0
        if not any(hole):
            continue
        cur = [[list(cp[x0 + x, y0 + y]) for x in range(w)] for y in range(h)]
        # Start from the average of the nail pixels touching the streak.
        totals = [0.0, 0.0, 0.0]
        count = 0
        for y in range(h):
            for x in range(w):
                if not hole[y * w + x]:
                    continue
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and not hole[ny * w + nx]:
                        for k in range(3):
                            totals[k] += cur[ny][nx][k]
                        count += 1
        seed = [t / count for t in totals] if count else [253, 208, 175]
        for y in range(h):
            for x in range(w):
                if hole[y * w + x]:
                    cur[y][x] = list(seed)
        for _ in range(48):
            nxt = [[cur[y][x][:] for x in range(w)] for y in range(h)]
            for y in range(h):
                for x in range(w):
                    if not hole[y * w + x]:
                        continue
                    for k in range(3):
                        total, n = 0.0, 0
                        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                            nx, ny = x + dx, y + dy
                            if 0 <= nx < w and 0 <= ny < h:
                                total += cur[ny][nx][k]
                                n += 1
                        nxt[y][x][k] = total / n
            cur = nxt
        for y in range(h):
            for x in range(w):
                if hole[y * w + x]:
                    cp[x0 + x, y0 + y] = tuple(round(v) for v in cur[y][x])

    gloss = Image.new('RGBA', (W, H), (255, 255, 255, 0))
    gloss.putalpha(alpha)
    gloss.save(f'{PLATES}/gloss-left.png', optimize=True)
    clean.save(f'{PLATES}/clean-left.png', optimize=True)


def measure_tip_profile(plate_img, traces):
    """
    Fit the smile line of the lighter tip in the original artwork.
    In local nail coordinates (u = across / width, y / length), the boundary
    between the pink bed and the pale tip is y = a + b*u + c*u^2.
    """
    pp = plate_img.load()
    points = []
    for (nid, _, cuticle, angle, width, length), trace in zip(NAILS, traces):
        x0, y0, w, h, filled, _ = trace
        interior = erode(filled, w, h, 2)
        a, b, c, d, e, f = local_matrix(cuticle, angle)
        det = a * d - b * c
        for lx in range(-int(width / 2) + 4, int(width / 2) - 3, 2):
            samples = []
            for ly in range(int(length * 0.35), int(length * 0.65)):
                px, py = round(e + a * lx + c * ly), round(f + b * lx + d * ly)
                gx, gy = px - x0, py - y0
                if 0 <= gx < w and 0 <= gy < h and interior[gy * w + gx]:
                    samples.append(pp[px, py][2])
            bed = sorted(samples)[len(samples) // 2] if samples else 175
            found = None
            for ly in range(int(length * 0.65), int(length * 1.02)):
                px, py = round(e + a * lx + c * ly), round(f + b * lx + d * ly)
                gx, gy = px - x0, py - y0
                if not (0 <= gx < w and 0 <= gy < h and interior[gy * w + gx]):
                    continue
                r, g, blue = pp[px, py]
                if blue > bed + 18 and blue > 195 and r > 180 and g > 180:
                    found = ly / length
                    break
            if found is not None and 0.75 < found < 0.99:
                points.append((lx / width, found))
    # Least-squares fit of a + b*u + c*u^2.
    m = [[sum(u ** (row + col) for u, _ in points) for col in range(3)] for row in range(3)]
    v = [sum(u ** row * y for u, y in points) for row in range(3)]
    for i in range(3):
        p = max(range(i, 3), key=lambda r: abs(m[r][i]))
        m[i], m[p] = m[p], m[i]
        v[i], v[p] = v[p], v[i]
        for r in range(3):
            if r == i:
                continue
            factor = m[r][i] / m[i][i]
            for k in range(i, 3):
                m[r][k] -= factor * m[i][k]
            v[r] -= factor * v[i]
    a0, b0, c0 = (v[i] / m[i][i] for i in range(3))
    open(f'{ROOT}/shared/src/tipProfile.ts', 'w').write(
        '/**\n'
        ' * Smile line of the lighter tip in the approved hand picture, in local\n'
        ' * nail coordinates: u = across / width, y = (a + b*u + c*u*u) * length.\n'
        ' * Generated by scripts/make-nail-assets.py; do not edit by hand.\n'
        ' */\n'
        'export const TIP_PROFILE = {\n'
        f'  a: {a0:.4f},\n'
        f'  b: {b0:.4f},\n'
        f'  c: {c0:.4f},\n'
        "  colour: '#fff2dc',\n"
        '} as const;\n'
    )
    print(f'tip profile: a={a0:.4f} b={b0:.4f} c={c0:.4f} from {len(points)} samples')


def main():
    plate_img = Image.open(f'{PLATES}/left.png').convert('RGB')
    traces = []
    left_paths, right_paths = {}, {}
    for nid, bbox, cuticle, angle, width, length in NAILS:
        rough = Image.open(f'{PLATES}/mask-left-{nid}.png').convert('RGBA')
        trace = trace_nail(plate_img, rough, bbox)
        x0, y0, w, h, filled, pbm = trace
        traces.append(trace)
        pbm_file = f'/tmp/{nid}-contour.pbm'
        svg_file = f'/tmp/{nid}-contour.svg'
        open(pbm_file, 'w').write(pbm)
        left_paths[nid] = potrace_absolute(pbm_file, svg_file, x0, y0, h)
        right_paths[nid] = potrace_absolute(pbm_file, svg_file, x0, y0, h, mirror=True)
        open(svg_file).close()
        print(f'{nid}: {len(left_paths[nid])} chars of contour')

    lines = [
        '/**',
        ' * Exact nail outlines traced from the dark lines in the approved hand plate.',
        ' * Coordinates are plate pixels; both hands are traced separately (the right',
        ' * plate mirrors the left). Used for pixel-accurate paint clips on every',
        ' * backing resolution, so paint reaches the nail edge with no pale fringe.',
        ' * Generated by scripts/make-nail-assets.py; do not edit by hand.',
        ' */',
        '',
        'export const LEFT_NAIL_CONTOURS: Record<string, string> = {',
    ]
    for nid, path in left_paths.items():
        lines.append(f"  {nid}: '{path}',")
    lines += ['};', '', 'export const RIGHT_NAIL_CONTOURS: Record<string, string> = {']
    for nid, path in right_paths.items():
        lines.append(f"  {nid}: '{path}',")
    lines += ['};', '']
    open(f'{ROOT}/shared/src/nailContours.ts', 'w').write('\n'.join(lines))
    build_gloss(plate_img, traces)
    measure_tip_profile(plate_img, traces)
    print('Wrote shared/src/nailContours.ts, shared/src/tipProfile.ts and plates/gloss-left.png')


if __name__ == '__main__':
    main()
