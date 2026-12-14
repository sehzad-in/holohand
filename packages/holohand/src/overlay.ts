import type { HandInput, Pose } from './types';

// Hand skeleton edges, encoded as pairs of base-36 digits (0..k = landmarks 0..20).
const EDGES = '0112233405566778599aabbc9ddeeffgdhhiijjk0h';
const PAIRS: number[][] = [];
for (let i = 0; i < EDGES.length; i += 2) PAIRS.push([parseInt(EDGES[i], 36), parseInt(EDGES[i + 1], 36)]);

const CSS = `
:host{all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;--hh:#8ff5e1;--hh2:#e59cff;font:13px/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#f2eff8}
*{box-sizing:border-box}
.c{position:fixed;left:0;top:0;width:56px;height:56px;margin:-28px 0 0 -28px;opacity:0;transition:opacity .25s;will-change:transform;filter:drop-shadow(0 0 5px var(--hh)) drop-shadow(0 0 14px var(--hh))}
.c.on{opacity:1}
.c svg{width:100%;height:100%;overflow:visible}
.c circle{fill:none;stroke:var(--hh);transform-origin:32px 32px;transition:transform .18s cubic-bezier(.3,1.6,.5,1),stroke .2s,fill .2s,opacity .2s}
.o{stroke-width:1.6;stroke-dasharray:5 7;animation:sp 6s linear infinite;opacity:.85}
.p{stroke-width:3;stroke-dasharray:100;stroke-linecap:round;transform:rotate(-90deg)}
.d{fill:var(--hh)!important;stroke:none!important}
.hv .o{transform:scale(1.28);opacity:1}
.pi .o{transform:scale(.74);stroke-dasharray:none}
.pi .d{transform:scale(2.2)}
.dr .o{transform:scale(.9);stroke-dasharray:none;stroke-width:2.4}
.fi circle{stroke:var(--hh2)}.fi .d{fill:var(--hh2)!important}.fi .o{transform:scale(.55)}
.sc .o{transform:scale(1.1) rotate(0);stroke-dasharray:2 4}
.c b{position:absolute;left:50%;width:0;height:0;border:7px solid transparent;margin-left:-7px;opacity:0;transition:opacity .2s}
.c b:first-of-type{top:-14px;border-bottom-color:var(--hh)}
.c b:last-of-type{bottom:-14px;border-top-color:var(--hh)}
.sc b{opacity:1}
.r{position:fixed;width:80px;height:80px;margin:-40px 0 0 -40px;border-radius:50%;border:2px solid var(--hh);box-shadow:0 0 18px var(--hh),inset 0 0 18px var(--hh);animation:rp .55s ease-out forwards}
canvas.t{position:fixed;inset:0;width:100%;height:100%}
.pv{position:fixed;width:184px;height:138px;border-radius:16px;overflow:hidden;background:#0a0812;border:1px solid rgba(143,245,225,.35);box-shadow:0 8px 40px rgba(0,0,0,.45),0 0 24px rgba(143,245,225,.18);transition:transform .3s,opacity .3s;pointer-events:auto}
.pv.br{right:16px;bottom:16px}.pv.bl{left:16px;bottom:16px}.pv.tr{right:16px;top:16px}.pv.tl{left:16px;top:16px}
.pv video,.pv canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.pv video{transform:scaleX(-1);opacity:.55;filter:saturate(.6) contrast(1.1)}
.pv.min{transform:scale(.3);transform-origin:bottom right;opacity:.6}
.pv.hide{display:none}
.st i{font-style:normal}.st{position:absolute;left:8px;bottom:7px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;padding:2px 7px;border-radius:99px;background:rgba(10,8,18,.7);color:var(--hh)}
.tg{position:absolute;right:6px;top:6px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(10,8,18,.7);color:#fff;cursor:pointer;font:inherit;line-height:1}
.ts,.co{position:fixed;left:50%;transform:translate(-50%,0);padding:10px 16px;border-radius:99px;background:rgba(12,10,20,.82);border:1px solid rgba(143,245,225,.3);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 0 30px rgba(143,245,225,.15);white-space:nowrap;transition:opacity .35s,transform .35s;opacity:0}
.ts{top:var(--hh-toast-top,18px)}.co{bottom:var(--hh-coach-bottom,24px);font-size:15px}
.ts.on,.co.on{opacity:1}
.ex{position:fixed;inset:0;display:grid;place-items:center;background:rgba(2,6,12,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);pointer-events:auto;animation:fd .3s}
.cd{width:min(420px,92vw);padding:28px;border-radius:22px;background:linear-gradient(160deg,rgba(24,21,36,.95),rgba(10,8,16,.95));border:1px solid rgba(143,245,225,.35);box-shadow:0 0 60px rgba(143,245,225,.2)}
.cd h2{margin:8px 0 6px;font-size:21px;color:#fff}.cd p{margin:0 0 12px;color:#bdb7cf}
.cd ul{margin:0 0 20px;padding:0;list-style:none;display:grid;gap:8px}.cd li{color:#d8eef6}
.cd button{font:600 14px/1 inherit;padding:12px 16px;border-radius:12px;cursor:pointer;border:1px solid rgba(143,245,225,.45)}
.ok{background:var(--hh);color:#07060c;border-color:var(--hh)!important;margin-right:8px;box-shadow:0 0 20px rgba(143,245,225,.45)}
.no{background:transparent;color:#cfefff}
.cd button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ic{font-size:34px}
.bd{position:fixed;left:16px;bottom:16px;padding:7px 12px;border-radius:99px;background:rgba(12,10,20,.78);border:1px solid rgba(143,245,225,.35);color:#f2eff8;text-decoration:none;font-size:12px;letter-spacing:.03em;pointer-events:auto}
.bd i{color:var(--hh);font-style:normal}
@keyframes sp{to{transform:rotate(360deg)}}
@keyframes rp{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
@keyframes fd{from{opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

export interface OverlayOptions {
  color: string;
  preview: boolean | 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  cursor: boolean;
  badge: boolean;
  trail: boolean;
  reducedMotion: boolean;
}

export interface CursorState { x: number; y: number; visible: boolean; pose: Pose; pinch: number; pinching: boolean; dragging: boolean; scrolling: boolean; hover: boolean }

const h = (tag: string, cls: string, parent: Node, html = '') => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html) el.innerHTML = html;
  parent.appendChild(el);
  return el;
};

export class Overlay {
  host: HTMLElement;
  root: ShadowRoot;
  video: HTMLVideoElement;
  private c: HTMLElement;
  private prog: SVGCircleElement;
  private pv: HTMLElement;
  private sk: HTMLCanvasElement;
  private st: HTMLElement;
  private fp: HTMLElement;
  private ts: HTMLElement;
  private co: HTMLElement;
  private tr: HTMLCanvasElement | null = null;
  private pts: { x: number; y: number; t: number }[] = [];
  private toastTimer = 0;
  private bd: HTMLElement | null = null;

  constructor(private o: OverlayOptions) {
    this.host = document.createElement('holohand-overlay');
    this.host.setAttribute('aria-hidden', 'false');
    this.root = this.host.attachShadow({ mode: 'open' });
    h('style', '', this.root).textContent = CSS;
    this.host.style.setProperty('--hh', o.color);
    if (o.trail && !o.reducedMotion) this.tr = h('canvas', 't', this.root) as HTMLCanvasElement;
    this.pv = h('div', 'pv ' + (({ 'bottom-left': 'bl', 'top-right': 'tr', 'top-left': 'tl' } as Record<string, string>)[String(o.preview)] || 'br'), this.root);
    if (!o.preview) this.pv.classList.add('hide');
    this.pv.setAttribute('role', 'img');
    this.pv.setAttribute('aria-label', 'Camera preview with hand skeleton. Processed on this device only.');
    this.video = h('video', '', this.pv) as HTMLVideoElement;
    this.video.setAttribute('playsinline', '');
    this.video.muted = true;
    this.sk = h('canvas', '', this.pv) as HTMLCanvasElement;
    this.sk.width = 368;
    this.sk.height = 276;
    const sb = h('b', 'st', this.pv);
    this.st = h('span', '', sb, '● on-device');
    this.fp = h('i', 'fps', sb);
    const tg = h('button', 'tg', this.pv, '–') as HTMLButtonElement;
    tg.setAttribute('aria-label', 'Minimise camera preview');
    tg.onclick = () => this.pv.classList.toggle('min');
    this.c = h('div', 'c', this.root, '<svg viewBox="0 0 64 64"><circle class="o" cx="32" cy="32" r="26"/><circle class="p" cx="32" cy="32" r="17" pathLength="100" stroke-dashoffset="100"/><circle class="d" cx="32" cy="32" r="3.2"/></svg><b></b><b></b>');
    if (!o.cursor) this.c.style.display = 'none';
    this.prog = this.c.querySelector('.p') as SVGCircleElement;
    this.ts = h('div', 'ts', this.root);
    this.ts.setAttribute('role', 'status');
    this.co = h('div', 'co', this.root);
    this.co.setAttribute('aria-live', 'polite');
    this.setBadge(o.badge);
    (document.body || document.documentElement).appendChild(this.host);
  }

  setBadge(on: boolean) {
    if (on && !this.bd) {
      this.bd = h('a', 'bd', this.root, '<i>✦</i> Made with HoloHand');
      (this.bd as HTMLAnchorElement).href = 'https://github.com/sehzad-in/holohand';
      (this.bd as HTMLAnchorElement).target = '_blank';
      (this.bd as HTMLAnchorElement).rel = 'noopener';
    } else if (!on && this.bd) {
      this.bd.remove();
      this.bd = null;
    }
  }

  setCursor(s: CursorState, px: number, py: number) {
    const c = this.c;
    c.style.transform = `translate3d(${px}px,${py}px,0)`;
    const cls = 'c' + (s.visible ? ' on' : '') + (s.hover ? ' hv' : '') + (s.pinching ? ' pi' : '') + (s.dragging ? ' dr' : '') + (s.scrolling ? ' sc' : '') + (s.pose === 'fist' ? ' fi' : '');
    if (c.className !== cls) c.className = cls;
    this.prog.style.strokeDashoffset = String(100 - (s.pinching ? 100 : s.pinch * 85));
    if (this.tr) this.trail(s.visible ? px : NaN, py);
  }

  private trail(x: number, y: number) {
    const cv = this.tr!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = innerWidth, H = innerHeight;
    if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    const g = cv.getContext('2d')!;
    const now = performance.now();
    if (!isNaN(x)) this.pts.push({ x, y, t: now });
    this.pts = this.pts.filter((p) => now - p.t < 260);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.lineCap = 'round';
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      const k = 1 - (now - b.t) / 260;
      g.strokeStyle = this.o.color;
      g.globalAlpha = k * 0.55;
      g.lineWidth = 1 + k * 5;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }

  ripple(x: number, y: number) {
    if (this.o.reducedMotion) return;
    const r = h('div', 'r', this.root);
    r.style.left = x + 'px';
    r.style.top = y + 'px';
    setTimeout(() => r.remove(), 600);
  }

  drawSkeleton(hands: HandInput[], mirror: boolean, fps: number, label: string) {
    const g = this.sk.getContext('2d')!;
    const W = this.sk.width, H = this.sk.height;
    g.clearRect(0, 0, W, H);
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.shadowColor = this.o.color;
    g.shadowBlur = 10;
    for (const hand of hands) {
      const P = hand.landmarks.map((l) => [(mirror ? 1 - l.x : l.x) * W, l.y * H]);
      g.strokeStyle = this.o.color;
      g.beginPath();
      for (const [a, b] of PAIRS) { g.moveTo(P[a][0], P[a][1]); g.lineTo(P[b][0], P[b][1]); }
      g.stroke();
      g.fillStyle = '#fff';
      for (const p of P) { g.beginPath(); g.arc(p[0], p[1], 3.2, 0, 7); g.fill(); }
    }
    this.st.textContent = `● on-device · ${label}`;
    this.fp.textContent = fps ? ` · ${Math.round(fps)} fps` : '';
  }

  toast(msg: string, ms = 3200) {
    this.ts.textContent = msg;
    this.ts.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.ts.classList.remove('on'), ms);
  }

  coach(msg: string | null) {
    if (msg) this.co.textContent = msg;
    this.co.classList.toggle('on', !!msg);
  }

  /** Camera permission explainer. Resolves true when the user opts in. */
  explain(): Promise<boolean> {
    return new Promise((resolve) => {
      const ex = h('div', 'ex', this.root, `<div class="cd" role="dialog" aria-modal="true" aria-labelledby="hht" aria-describedby="hhd"><div class="ic" aria-hidden="true">✋</div><h2 id="hht">Control this page with your hands</h2><p id="hhd">HoloHand uses your camera to follow your hand, like a touchscreen in the air.</p><ul><li>🔒 100% on-device: video never leaves this browser.</li><li>🖱️ Mouse and keyboard keep working as usual.</li><li>⌨️ Press <b>Alt + H</b> any time to turn it on or off.</li></ul><button class="ok">Enable hand control</button><button class="no">Not now</button></div>`);
      const done = (v: boolean) => { ex.remove(); document.removeEventListener('keydown', esc, true); resolve(v); };
      const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') done(false); };
      document.addEventListener('keydown', esc, true);
      (ex.querySelector('.ok') as HTMLElement).onclick = () => done(true);
      (ex.querySelector('.no') as HTMLElement).onclick = () => done(false);
      setTimeout(() => (ex.querySelector('.ok') as HTMLElement).focus(), 30);
    });
  }

  showPreview(on: boolean) { this.pv.classList.toggle('hide', !on); }

  destroy() { this.host.remove(); }
}
