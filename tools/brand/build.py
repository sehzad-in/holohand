"""Build every HoloHand brand asset as SVG/HTML into brand/ (render.mjs turns them into PNG/ICO).
python3 tools/brand/build.py [--social DIR]"""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from brand import mark_group, mark_svg, bbox, DOT, DOT_R, OUTLINE, INK, PEARL, FOIL, FOIL_DEEP
from wordmark import outline
import hero

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'brand')
SRC = os.path.join(OUT, '.src')   # HTML sources for raster renders (gitignored)

def w(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'w').write(text)

# ---- wordmark ------------------------------------------------------------------------------
WD, WW, UPEM, CAP, XH, (BX0, BY0, BX1, BY1) = outline('holohand', hero.UNBOUNDED, -0.02, 500)
# BY0/BY1 are in flipped space: glyphs span y = BY0 (top, negative) .. BY1 (baseline ~0)

def wordmark(fill):
    pad = 0
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{BX0 - pad:.0f} {BY0 - pad:.0f} {BX1 - BX0 + 2*pad:.0f} {BY1 - BY0 + 2*pad:.0f}">'
            f'<title>HoloHand</title><path d="{WD}" fill="{fill}"/></svg>')

def lockup(mark_variant, text_fill, stacked=False, uid='hl'):
    """Mark's loop (not the dot) is optically centred on the x-height; loop height = 2x the ascender."""
    from brand import SHAPE
    asc = BY1 - BY0
    mx0, my0, mx1, my1 = bbox()                    # with dot
    lx0, ly0, lx1, ly1 = SHAPE.bounds              # loop only
    ms = (asc * (2.0 if not stacked else 3.4)) / (ly1 - ly0)
    mw, mh = (mx1 - mx0) * ms, (my1 - my0) * ms
    g = mark_group(mark_variant, uid)
    tw = BX1 - BX0
    if not stacked:
        gap = asc * 0.46
        loop_cy = ((ly0 + ly1) / 2 - my0) * ms       # loop centre, measured from the mark's top
        xh_cy = -XH / 2                               # x-height centre (baseline at y=0, y down)
        # place text so its x-height centre sits on the loop centre
        ty = loop_cy - xh_cy
        top = min(0, ty + BY0); bot = max(mh, ty + BY1)
        W, H = mw + gap + tw, bot - top
        mark = f'<g transform="translate(0 {-top:.1f}) scale({ms:.4f}) translate({-mx0:.3f} {-my0:.3f})">{g}</g>'
        text = f'<g transform="translate({mw + gap - BX0:.1f} {ty - top:.1f})"><path d="{WD}" fill="{text_fill}"/></g>'
    else:
        gap = asc * 0.75
        W, H = max(mw, tw), mh + gap + asc
        mark = f'<g transform="translate({(W - mw) / 2:.1f} 0) scale({ms:.4f}) translate({-mx0:.3f} {-my0:.3f})">{g}</g>'
        text = f'<g transform="translate({(W - tw) / 2 - BX0:.1f} {mh + gap - BY0:.1f})"><path d="{WD}" fill="{text_fill}"/></g>'
    p = asc * 0.3
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-p:.0f} {-p:.0f} {W + 2*p:.0f} {H + 2*p:.0f}">'
            f'<title>HoloHand</title>{mark}{text}</svg>')

# ---- icons ---------------------------------------------------------------------------------
def app_icon(small=False, uid='ai'):
    """Ink tile with a violet glow and the foil mark. Small sizes drop the glow and enlarge the mark."""
    x0, y0, x1, y1 = bbox()
    cx, cy, s = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0)
    frac = 0.82 if small else 0.64
    k = 100 * frac / s
    tr = f'translate(50 50) scale({k:.4f}) translate({-cx:.3f} {-cy:.3f})'
    g = mark_group('foil', uid)
    glow = '' if small else (
        f'<g filter="url(#{uid}-b)" opacity=".55" transform="{tr}">{mark_group("foil", uid + "x")}</g>')
    rx = 18 if small else 22.5
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>HoloHand</title>
<defs><radialGradient id="{uid}-g" cx=".42" cy=".38" r=".75"><stop offset="0" stop-color="#2b2163"/><stop offset=".55" stop-color="#140f2b"/><stop offset="1" stop-color="{INK}"/></radialGradient>
<linearGradient id="{uid}-e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="{uid}-b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>
<rect width="100" height="100" rx="{rx}" fill="url(#{uid}-g)"/>
{'' if small else f'<rect x=".5" y=".5" width="99" height="99" rx="{rx - .5}" fill="none" stroke="url(#{uid}-e)"/>'}
{glow}<g transform="{tr}">{g}</g></svg>'''

def tray(color, dot=None):
    x0, y0, x1, y1 = bbox()
    cx, cy, s = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0)
    k = 96 / s
    dx, dy = DOT
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>HoloHand</title>'
            f'<g transform="translate(50 50) scale({k:.4f}) translate({-cx:.3f} {-cy:.3f})">'
            f'<path d="{OUTLINE}" fill="{color}"/><circle cx="{dx:.2f}" cy="{dy:.2f}" r="{DOT_R + 0.6}" fill="{dot or color}"/></g></svg>')

def favicon():
    return app_icon(small=True, uid='fv')

def build(social_dir=None):
    L = os.path.join(OUT, 'logo'); I = os.path.join(OUT, 'icons')
    w(f'{L}/mark.svg', mark_svg('foil'))
    w(f'{L}/mark-on-light.svg', mark_svg('deep'))
    w(f'{L}/mark-white.svg', mark_svg('white'))
    w(f'{L}/mark-black.svg', mark_svg('black'))
    w(f'{L}/wordmark-pearl.svg', wordmark(PEARL))
    w(f'{L}/wordmark-ink.svg', wordmark(INK))
    w(f'{L}/lockup.svg', lockup('foil', PEARL))
    w(f'{L}/lockup-on-light.svg', lockup('deep', INK))
    w(f'{L}/lockup-white.svg', lockup('white', '#ffffff'))
    w(f'{L}/lockup-black.svg', lockup('black', '#000000'))
    w(f'{L}/lockup-stacked.svg', lockup('foil', PEARL, stacked=True))
    w(f'{L}/lockup-stacked-on-light.svg', lockup('deep', INK, stacked=True))
    w(f'{I}/app-icon.svg', app_icon())
    w(f'{I}/app-icon-small.svg', app_icon(small=True))
    w(f'{I}/favicon.svg', favicon())
    w(f'{I}/tray-white.svg', tray('#ffffff'))
    w(f'{I}/tray-black.svg', tray('#000000'))
    w(f'{I}/tray-active.svg', tray('#ffffff', '#8ff5e1'))
    w(f'{I}/tray-active-black.svg', tray('#000000', '#0a9a86'))
    # rasters: hero pages
    pages = {
        'readme-hero': dict(layout='wide', w=1280, h=560, sub="Open-source hand tracking for the web and Windows. Pinch the air to click. It runs on your webcam, and nothing leaves your device."),
        'og': dict(layout='wide', w=1200, h=630),
        'github-social': dict(layout='wide', w=1280, h=640),
    }
    social = {
        'x-header': dict(layout='banner', w=1500, h=500),
        'linkedin-banner': dict(layout='banner', w=1584, h=396),
        'youtube-banner': dict(layout='center', w=2560, h=1440),
        'instagram-post': dict(layout='tall', w=1080, h=1350),
        'story': dict(layout='tall', w=1080, h=1920),
    }
    for n, s in pages.items(): w(f'{SRC}/{n}.html', hero.page(**s))
    for n, s in social.items(): w(f'{SRC}/social/{n}.html', hero.page(**s))
    json.dump({'pages': {n: [s['w'], s['h']] for n, s in pages.items()},
               'social': {n: [s['w'], s['h']] for n, s in social.items()}}, open(f'{SRC}/manifest.json', 'w'))

if __name__ == '__main__':
    build()
