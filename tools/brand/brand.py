"""HoloHand brand mark: the pinch.
A teardrop loop: index finger arches over the top, thumb curls up from below, and the tips never
quite touch. The light sits just past the gap. That's the click, and it's the only thing that's
ever 'touched'."""
import math
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union

# ---- geometry -------------------------------------------------------------------------------
M, GAP, SX, SY, UP, ROT = 1.3, 0.62, 40.0, 38.0, 1.18, -40.0
W_THUMB, W_INDEX, W_MID, POWER = 7.6, 6.0, 18.0, 1.3
DOT_OFF, DOT_R = 0.2, 4.9
N = 160

def _raw(t):
    x = math.cos(t); y = math.sin(t) * abs(math.sin(t / 2)) ** M
    if y < 0: y *= UP
    return x * SX, y * SY

def _rot(p, deg=ROT):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return p[0] * c - p[1] * s, p[0] * s + p[1] * c

def _width(s):
    base = W_THUMB + (W_INDEX - W_THUMB) * s
    return base + (W_MID - base) * math.sin(math.pi * s) ** POWER

def _samples():
    t0, t1 = GAP, 2 * math.pi - GAP
    out = []
    for i in range(N + 1):
        s = i / N; t = t0 + (t1 - t0) * s
        p = _rot(_raw(t)); q = _rot(_raw(t + 1e-4)); r = _rot(_raw(t - 1e-4))
        tx, ty = q[0] - r[0], q[1] - r[1]; l = math.hypot(tx, ty)
        out.append((s, p, (-ty / l, tx / l), _width(s) / 2))
    return out

_S = _samples()
_dot_raw = _rot((SX * (1 + DOT_OFF), 0))
# centre everything in a 0..100 box
_pts = [p for _, p, _, _ in _S]
_x0 = min(min(x for x, _ in _pts) - 10, _dot_raw[0] - DOT_R); _x1 = max(max(x for x, _ in _pts) + 10, _dot_raw[0] + DOT_R)
_y0 = min(min(y for _, y in _pts) - 10, _dot_raw[1] - DOT_R); _y1 = max(max(y for _, y in _pts) + 10, _dot_raw[1] + DOT_R)
OX, OY = 50 - (_x0 + _x1) / 2, 50 - (_y0 + _y1) / 2
SAMPLES = [(s, (p[0] + OX, p[1] + OY), n, w) for s, p, n, w in _S]
DOT = (_dot_raw[0] + OX, _dot_raw[1] + OY)

def _quad(i, j):
    _, p, n, w = SAMPLES[i]; _, q, m, v = SAMPLES[j]
    return [(p[0] + n[0] * w, p[1] + n[1] * w), (q[0] + m[0] * v, q[1] + m[1] * v),
            (q[0] - m[0] * v, q[1] - m[1] * v), (p[0] - n[0] * w, p[1] - n[1] * w)]

def _cap(k):
    _, p, _, w = SAMPLES[k]
    return Point(p).buffer(w, resolution=24)

SHAPE = unary_union([Polygon(_quad(i, i + 1)).buffer(0.02) for i in range(N)] + [_cap(0), _cap(N)]).simplify(0.03)

def _d(poly):
    polys = [poly] if poly.geom_type == 'Polygon' else list(poly.geoms)
    d = ''
    for p in polys:
        for ring in [p.exterior, *p.interiors]:
            d += 'M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in list(ring.coords)[:-1]) + 'Z'
    return d

OUTLINE = _d(SHAPE)

# ---- colour ---------------------------------------------------------------------------------
INK, NIGHT, PEARL, HAZE = '#07060c', '#12101c', '#f2eff8', '#9a94ae'
MINT, PERI, ORCHID, PEACH = '#8ff5e1', '#9db2ff', '#e59cff', '#ffc9a3'
FOIL = [(0.0, MINT), (0.36, PERI), (0.68, ORCHID), (1.0, PEACH)]                 # on dark
FOIL_DEEP = [(0.0, '#0a9a86'), (0.36, '#4a5fe2'), (0.68, '#9b3acd'), (1.0, '#d9672f')]  # on light

def _rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def lerp(stops, s):
    s = min(1, max(0, s))
    for (s0, c0), (s1, c1) in zip(stops, stops[1:]):
        if s <= s1:
            t = (s - s0) / (s1 - s0); a, b = _rgb(c0), _rgb(c1)
            return '#%02x%02x%02x' % tuple(round(a[k] + (b[k] - a[k]) * t) for k in range(3))
    return stops[-1][1]

def _slices(stops, step=2):
    """Colour travels along the finger loop, thumb (mint) -> index (peach). Drawn as thin
    overlapping slices clipped to the outline, so tips that sit close together keep their own colours."""
    out = []
    for i in range(0, N, step):
        j = min(N, i + step)
        q = _quad(max(0, i - 1), min(N, j + 1)) if True else _quad(i, j)
        pts = ' '.join(f'{x:.2f},{y:.2f}' for x, y in q)
        out.append(f'<polygon points="{pts}" fill="{lerp(stops, (i + j) / 2 / N)}"/>')
    # tip caps
    for k, s in ((0, 0.0), (N, 1.0)):
        _, p, _, w = SAMPLES[k]
        out.append(f'<circle cx="{p[0]:.2f}" cy="{p[1]:.2f}" r="{w + 0.6:.2f}" fill="{lerp(stops, s)}"/>')
    return ''.join(out)

def mark_group(variant='foil', uid='hh'):
    dx, dy = DOT
    if variant in ('foil', 'deep'):
        stops = FOIL if variant == 'foil' else FOIL_DEEP
        dotc = '#fdfbff' if variant == 'foil' else INK
        return (f'<defs><clipPath id="{uid}"><path d="{OUTLINE}"/></clipPath></defs>'
                f'<g clip-path="url(#{uid})">{_slices(stops)}</g>'
                f'<circle cx="{dx:.2f}" cy="{dy:.2f}" r="{DOT_R}" fill="{dotc}"/>')
    col = {'white': '#ffffff', 'black': '#000000', 'ink': INK, 'pearl': PEARL}[variant]
    return f'<path d="{OUTLINE}" fill="{col}"/><circle cx="{dx:.2f}" cy="{dy:.2f}" r="{DOT_R}" fill="{col}"/>'

def bbox():
    x0, y0, x1, y1 = SHAPE.bounds; dx, dy = DOT
    return min(x0, dx - DOT_R), min(y0, dy - DOT_R), max(x1, dx + DOT_R), max(y1, dy + DOT_R)

def mark_svg(variant='foil', pad=3, uid='hh', size=None):
    x0, y0, x1, y1 = bbox()
    s = max(x1 - x0, y1 - y0) + 2 * pad; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    wh = f' width="{size}" height="{size}"' if size else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{cx - s/2:.2f} {cy - s/2:.2f} {s:.2f} {s:.2f}"{wh}>'
            f'<title>HoloHand</title>{mark_group(variant, uid)}</svg>')
