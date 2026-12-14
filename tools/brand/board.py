"""Brand board: one page that shows the whole system at real sizes. Rendered to brand/media/brand-board.png."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import hero
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
B = os.path.join(ROOT, 'brand')
def svg(p): return open(os.path.join(B, p)).read()
def img(p, h=None, w=None, cls=''):
    st = (f'height:{h}px;' if h else '') + (f'width:{w}px;' if w else '')
    return f'<img class="{cls}" src="file://{os.path.join(B, p)}" style="{st}">'
SW = [('Ink', '#07060c', 'Background. Violet-black, never pure black.'), ('Night', '#12101c', 'Raised surfaces, panels.'),
      ('Pearl', '#f2eff8', 'Text and the wordmark on dark.'), ('Haze', '#9a94ae', 'Secondary text.'),
      ('Mint', '#8ff5e1', 'Foil, thumb end.'), ('Periwinkle', '#9db2ff', 'Foil.'), ('Orchid', '#e59cff', 'Foil.'), ('Peach', '#ffc9a3', 'Foil, index end.')]
def page():
    sw = ''.join(f'<div class="sw"><i style="background:{c}"></i><b>{n}</b><code>{c}</code><span>{d}</span></div>' for n, c, d in SW)
    icons = ''.join(f'<figure>{img(f"icons/png/app-icon-{s}.png", h=s)}<figcaption>{s}</figcaption></figure>' for s in (256, 128, 64, 48, 32, 24, 16))
    tray_d = ''.join(img(f'icons/png/{n}-{s}.png', h=s) for n in ('tray-white', 'tray-active') for s in (16, 24, 32))
    tray_l = ''.join(img(f'icons/png/{n}-{s}.png', h=s) for n in ('tray-black', 'tray-active-black') for s in (16, 24, 32))
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: U; src: url('file://{hero.UNBOUNDED}'); font-weight: 200 900; }}
@font-face {{ font-family: H; src: url('file://{hero.HANKEN}'); font-weight: 100 900; }}
* {{ box-sizing: border-box; margin: 0; }}
body {{ width: 2400px; background: #07060c; color: #f2eff8; font: 400 22px/1.5 H; -webkit-font-smoothing: antialiased; }}
section {{ padding: 90px 110px; border-top: 1px solid rgba(242,239,248,.08); }}
h2 {{ font: 400 44px/1.1 U; letter-spacing: -.02em; margin-bottom: 14px; }}
.lede {{ color: #bdb7cf; max-width: 62ch; margin-bottom: 50px; }}
.row {{ display: flex; gap: 40px; align-items: stretch; }}
.tile {{ flex: 1; border-radius: 28px; display: grid; place-items: center; padding: 80px 40px; position: relative; }}
.tile small {{ position: absolute; left: 28px; bottom: 22px; color: #8d87a2; font-size: 18px; }}
.dark {{ background: #12101c; }} .light {{ background: #f6f4fa; }} .light small {{ color: #6b6680; }}
.hero {{ padding: 0; border: 0; }} .hero img {{ display: block; width: 100%; }}
.sws {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 34px; }}
.sw i {{ display: block; height: 150px; border-radius: 20px; margin-bottom: 18px; border: 1px solid rgba(242,239,248,.1); }}
.sw b {{ font: 500 24px/1.2 U; display: block; margin-bottom: 4px; }} .sw code {{ font: 500 20px H; color: #bdb7cf; display: block; }} .sw span {{ color: #8d87a2; font-size: 19px; }}
.foil {{ height: 80px; border-radius: 20px; margin-top: 40px; background: linear-gradient(90deg, #8ff5e1, #9db2ff 36%, #e59cff 68%, #ffc9a3); }}
.type {{ display: grid; grid-template-columns: 1.3fr 1fr; gap: 80px; }}
.spec1 {{ font: 300 120px/1 U; letter-spacing: -.035em; }} .spec2 {{ font: 400 34px/1.45 H; color: #cfcadf; max-width: 36ch; }}
.meta {{ color: #8d87a2; margin-top: 18px; }}
.icons {{ display: flex; gap: 46px; align-items: flex-end; }} figure {{ text-align: center; }} figcaption {{ color: #8d87a2; font-size: 18px; margin-top: 12px; }}
.bar {{ display: flex; gap: 22px; align-items: center; padding: 20px 28px; border-radius: 14px; }}
.bar.d {{ background: #1c1c22; }} .bar.l {{ background: #ececf0; }}
.split {{ display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }}
.big {{ display: flex; gap: 60px; align-items: center; }}
.note {{ color: #bdb7cf; max-width: 44ch; }}
.note b {{ color: #f2eff8; font-weight: 600; }}
</style></head><body>
<section class="hero">{img('media/readme-hero.jpg')}</section>
<section><h2>The mark</h2><p class="lede">A pinch, seen from the side. The index finger arches over, the thumb curls up from below, and the tips never quite touch. The light sits just past the gap: that is the click. Foil runs along the loop from mint at the thumb to peach at the index tip.</p>
<div class="big">{img('logo/png/mark-1024.png', h=520)}<div class="note"><p><b>Clear space</b> is the size of the dot on every side. <b>Minimum size</b> is 16 px for the icon tile and 20 px for the bare mark.</p><br><p><b>On light backgrounds</b> use the deep foil version. <b>One colour</b> versions in white and black cover print, stamps and tray icons.</p><br><p>Never close the gap, recolour the dot, rotate the mark, or add an outline.</p></div></div></section>
<section><h2>Lockups</h2><p class="lede">The wordmark is set lowercase in Unbounded Medium with tracking at −2%, outlined so it renders the same everywhere.</p>
<div class="row"><div class="tile dark">{img('logo/png/lockup.png', h=150)}<small>lockup.svg</small></div><div class="tile light">{img('logo/png/lockup-on-light.png', h=150)}<small>lockup-on-light.svg</small></div></div><br><br>
<div class="row"><div class="tile dark">{img('logo/png/lockup-stacked.png', h=330)}<small>lockup-stacked.svg</small></div><div class="tile light">{img('logo/png/mark-on-light-512.png', h=280)}<small>mark-on-light.svg</small></div><div class="tile dark" style="background:#000">{img('logo/png/mark-white-512.png', h=240)}<small>mark-white.svg</small></div><div class="tile light" style="background:#fff">{img('logo/png/mark-black-512.png', h=240)}<small>mark-black.svg</small></div></div></section>
<section><h2>Colour</h2><p class="lede">Violet-black ink and pearl carry the interface. The four foil colours only ever appear together, as one gradient that travels.</p><div class="sws">{sw}</div><div class="foil"></div></section>
<section><h2>Type</h2><div class="type"><div><div class="spec1">Pinch the air.</div><p class="meta">Unbounded, Light 300 for display, Medium 500 for the wordmark. Tracking −3.5% at display sizes.</p></div><div><p class="spec2">Your webcam becomes a touchscreen in the air. Video never leaves your device.</p><p class="meta">Hanken Grotesk, Regular 400 for body and interface text.</p></div></div></section>
<section><h2>App and tray icons</h2><p class="lede">The tile glows at large sizes and drops the glow below 64 px so the loop stays crisp. Tray icons are one colour; the active version lights the dot while tracking.</p>
<div class="icons">{icons}</div><br><br><br>
<div class="split"><div class="bar d">{tray_d}<span style="color:#8d87a2;font-size:18px;margin-left:auto">dark taskbar: idle, then tracking</span></div><div class="bar l">{tray_l}<span style="color:#6b6680;font-size:18px;margin-left:auto">light taskbar</span></div></div></section>
</body></html>'''
if __name__ == '__main__':
    open(os.path.join(B, '.src', 'board.html'), 'w').write(page())
