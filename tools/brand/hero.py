"""Hero / social visuals for HoloHand: luminous pinch mark, ghost of the hand that makes it, aurora haze."""
import sys, json, os
sys.path.insert(0, os.path.dirname(__file__))
from brand import mark_group, bbox, DOT, SAMPLES, N, INK, PEARL, HAZE
from wordmark import outline

_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
_FS = os.path.join(_ROOT, 'apps', 'demo', 'node_modules', '@fontsource-variable')
UNBOUNDED = os.environ.get('HH_UNBOUNDED', os.path.join(_FS, 'unbounded', 'files', 'unbounded-latin-wght-normal.woff2'))
HANKEN = os.environ.get('HH_HANKEN', os.path.join(_FS, 'hanken-grotesk', 'files', 'hanken-grotesk-latin-wght-normal.woff2'))

# Stylised landmarks (MediaPipe topology, 21 points) posed so thumb + index ARE the mark's loop.
HAND = {0: (-30, 112), 1: (8, 98), 2: (44, 88), 3: (74, 54), 4: SAMPLES[0][1],
        5: (13, 47), 6: (25, 26), 7: (50, 19), 8: SAMPLES[-1][1],
        9: (-5, 40), 10: (-13, 10), 11: (-18, -10), 12: (-22, -28),
        13: (-19, 51), 14: (-31, 25), 15: (-38, 8), 16: (-43, -8),
        17: (-31, 65), 18: (-45, 47), 19: (-53, 35), 20: (-59, 23)}
BONES = [(0,1),(1,2),(2,3),(3,4),(0,5),(5,6),(6,7),(7,8),(5,9),(9,10),(10,11),(11,12),(9,13),(13,14),(14,15),(15,16),(13,17),(17,18),(18,19),(19,20),(0,17)]

def skeleton(alpha=0.16):
    lines = ''.join(f'<line x1="{HAND[a][0]:.1f}" y1="{HAND[a][1]:.1f}" x2="{HAND[b][0]:.1f}" y2="{HAND[b][1]:.1f}"/>' for a, b in BONES)
    dots = ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{1.5 if k not in (4, 8) else 0}"/>' for k, (x, y) in HAND.items())
    return (f'<g class="bones" stroke="rgba(242,239,248,{alpha})" stroke-width="0.55" stroke-linecap="round">{lines}</g>'
            f'<g fill="rgba(242,239,248,{alpha * 1.9})">{dots}</g>')

def wordmark_svg(fill=PEARL, height=None):
    d, w, upem, cap, xh, _b = outline('holohand', UNBOUNDED, -0.02, 500)
    # glyph box: y from -ascender(~ 760) to descender 0 for lowercase without descenders
    top = 780
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 {-top} {w + 20:.0f} {top + 20}"'
            + (f' height="{height}"' if height else '') + f'><path d="{d}" fill="{fill}"/></svg>')

def art(uid, skel=True, scale_view=(-75, -45, 215, 170)):
    """The luminous mark. Layers: aurora wash, hand ghost, bloom, crisp foil, spark."""
    dx, dy = DOT
    vx, vy, vw, vh = scale_view
    g = mark_group('foil', uid)
    gb = mark_group('foil', uid + 'b')
    gc = mark_group('foil', uid + 'c')
    return f'''<svg class="art" xmlns="http://www.w3.org/2000/svg" viewBox="{vx} {vy} {vw} {vh}" preserveAspectRatio="xMidYMid meet">
<defs>
 <filter id="{uid}-bloom" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
 <filter id="{uid}-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>
 <radialGradient id="{uid}-spark"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".18" stop-color="#fff6ee" stop-opacity=".9"/><stop offset=".45" stop-color="#ffc9a3" stop-opacity=".25"/><stop offset="1" stop-color="#e59cff" stop-opacity="0"/></radialGradient>
 <linearGradient id="{uid}-flare" x1="0" x2="1"><stop offset="0" stop-color="#9db2ff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#8ff5e1" stop-opacity="0"/></linearGradient>
</defs>
{skeleton() if skel else ''}
<g filter="url(#{uid}-bloom)" opacity=".75">{gb}</g>
<g filter="url(#{uid}-glow)" opacity=".7">{gc}</g>
<g>{g}</g>
<circle cx="{dx:.2f}" cy="{dy:.2f}" r="11" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width=".45"/>
<circle cx="{dx:.2f}" cy="{dy:.2f}" r="17.5" fill="none" stroke="#fff" stroke-opacity=".09" stroke-width=".4"/>
<circle cx="{dx:.2f}" cy="{dy:.2f}" r="22" fill="url(#{uid}-spark)"/>
<rect x="{dx - 40:.2f}" y="{dy - 0.35:.2f}" width="80" height="0.7" fill="url(#{uid}-flare)"/>
<circle cx="{dx:.2f}" cy="{dy:.2f}" r="4.9" fill="#fff"/>
</svg>'''

CSS = f'''
@font-face {{ font-family: 'Unbounded'; src: url('file://{UNBOUNDED}') format('woff2'); font-weight: 200 900; }}
@font-face {{ font-family: 'Hanken'; src: url('file://{HANKEN}') format('woff2'); font-weight: 100 900; }}
* {{ box-sizing: border-box; margin: 0; }}
html, body {{ width: 100%; height: 100%; overflow: hidden; background: {INK}; color: {PEARL}; -webkit-font-smoothing: antialiased; }}
.frame {{ position: relative; width: 100vw; height: 100vh; overflow: hidden; background: {INK}; }}
.aurora {{ position: absolute; inset: 0; pointer-events: none; }}
.aurora i {{ position: absolute; border-radius: 50%; background: radial-gradient(closest-side, var(--c), transparent) !important; }}
.grain {{ position: absolute; inset: 0; opacity: .085; mix-blend-mode: screen; pointer-events: none; }}
.art {{ position: absolute; }}
.copy {{ position: absolute; }}
.wm {{ display: block; }}
h1 {{ font: 300 calc(var(--u) * var(--h1, 7)) / 1.02 'Unbounded'; letter-spacing: -0.035em; color: {PEARL}; }}
p.sub {{ font: 400 calc(var(--u) * var(--p, 1.9)) / 1.45 'Hanken'; color: #c9c3da; max-width: 34ch; }}
'''

GRAIN_JS = '''
for (const c of document.querySelectorAll('canvas.grain')) {
  const w = c.width = innerWidth, h = c.height = innerHeight, x = c.getContext('2d');
  const im = x.createImageData(w, h); let s = 1337;
  for (let i = 0; i < im.data.length; i += 4) { s = (s * 16807) % 2147483647; const v = s % 255; im.data[i] = im.data[i+1] = im.data[i+2] = v; im.data[i+3] = 255; }
  x.putImageData(im, 0, 0);
}
'''

def page(layout, w, h, headline=None, sub=None, show_wm=True, skel=True):
    """layout: wide | banner | tall | center. Units: --u = 1% of the short side."""
    u = min(w, h) / 100
    hl = headline or 'Your hands<br>are the mouse.'
    sb = sub or 'Open-source hand tracking for the web and Windows. It runs on your webcam, and nothing leaves your device.'
    blobs = []
    if layout == 'wide':
        artpos = f'right:{-0.07*w:.0f}px; top:{-0.01*h:.0f}px; width:{0.64*w:.0f}px; height:{1.02*h:.0f}px;'
        copy = f'left:{0.065*w:.0f}px; top:0; bottom:0; display:flex; flex-direction:column; justify-content:center; width:{0.5*w:.0f}px;'
        h1 = 8.6; ps = 2.75; wmh = 4.6 * u
        blobs = [(0.72, 0.38, 0.55, '#6d5dfc', .34), (0.86, 0.72, 0.42, '#e59cff', .16), (0.58, 0.18, 0.36, '#8ff5e1', .10), (0.1, 1.0, 0.5, '#3b2a7a', .25)]
    elif layout == 'banner':
        artpos = f'right:{-0.04*w:.0f}px; top:{-0.14*h:.0f}px; width:{0.42*w:.0f}px; height:{1.28*h:.0f}px;'
        copy = f'left:{0.24*w:.0f}px; top:0; bottom:0; display:flex; flex-direction:column; justify-content:center; width:{0.4*w:.0f}px;'
        h1 = 13.5; ps = 4.4; wmh = 7.5 * u; sb = None
        blobs = [(0.78, 0.5, 0.35, '#6d5dfc', .34), (0.9, 0.8, 0.25, '#e59cff', .14), (0.6, 0.2, 0.22, '#8ff5e1', .10)]
    elif layout == 'center':  # YouTube: everything inside the middle safe area
        artpos = f'left:{0.5*w - 0.2*w:.0f}px; top:{0.5*h - 0.36*h:.0f}px; width:{0.27*w:.0f}px; height:{0.72*h:.0f}px; transform: translateX(-56%);'
        copy = f'left:{0.5*w - 0.06*w:.0f}px; top:0; bottom:0; display:flex; flex-direction:column; justify-content:center; width:{0.3*w:.0f}px;'
        h1 = 6.2; ps = 2.1; wmh = 3.2 * u; sb = None
        blobs = [(0.45, 0.5, 0.3, '#6d5dfc', .32), (0.55, 0.62, 0.2, '#e59cff', .14), (0.4, 0.35, 0.18, '#8ff5e1', .10)]
    else:  # tall: story / portrait / square
        artpos = f'left:{0.02*w:.0f}px; top:{0.02*h if h > w*1.5 else -0.05*h:.0f}px; width:{1.04*w:.0f}px; height:{0.52*h if h > w * 1.5 else 0.53*h:.0f}px;'
        copy = f'left:{0.09*w:.0f}px; right:{0.09*w:.0f}px; bottom:{0.08*h if h > w*1.5 else 0.07*h:.0f}px;'
        h1 = 9.4 if h > w * 1.5 else 9.2; ps = 3.6 if h > w*1.5 else 3.2; wmh = 6 * u
        blobs = [(0.55, 0.3, 0.9, '#6d5dfc', .32), (0.8, 0.45, 0.6, '#e59cff', .14), (0.3, 0.12, 0.5, '#8ff5e1', .09), (0.2, 0.9, 0.8, '#3b2a7a', .22)]
    bl = ''.join(f'<i style="left:{x*w - r*w/2:.0f}px; top:{y*h - r*w/2:.0f}px; width:{r*w:.0f}px; height:{r*w:.0f}px; --c:{c}; background:{c}; opacity:{o*1.7:.2f}"></i>' for x, y, r, c, o in blobs)
    wm = f'<div style="margin-bottom:{4.2*u:.0f}px">{wordmark_svg(height=f"{wmh:.0f}")}</div>' if show_wm else ''
    subh = f'<p class="sub" style="margin-top:{2.6*u:.0f}px">{sb}</p>' if sb else ''
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head>
<body><div class="frame" style="--u:{u}px; --h1:{h1}; --p:{ps}">
<div class="aurora">{bl}</div>
<div style="position:absolute;{artpos}">{art('a', skel).replace('class="art"', 'class="art" style="position:absolute;inset:0;width:100%;height:100%"')}</div>
<div class="copy" style="{copy}">{wm}<h1>{hl}</h1>{subh}</div>
<canvas class="grain"></canvas>
</div><script>{GRAIN_JS}</script></body></html>'''

