/**
 * Synthetic input: turns hand gestures into the pointer / mouse / wheel / key events
 * existing sites already understand. Reaches into same-origin iframes.
 */
const CLICKABLE = 'a[href],button,input,select,textarea,label,summary,[role=button],[role=link],[role=tab],[role=menuitem],[onclick],[tabindex]:not([tabindex="-1"]),[data-holohand-clickable]';

interface Hit { el: Element; x: number; y: number; doc: Document }

export function hitTest(x: number, y: number, skip?: Element | null): Hit | null {
  let doc: Document = document;
  for (let depth = 0; depth < 5; depth++) {
    let el = doc.elementFromPoint(x, y);
    if (el && skip && el === skip) el = null;
    if (!el) return null;
    // Descend into open shadow roots (web components, and HoloHand's own UI).
    for (let i = 0; i < 5 && el.shadowRoot; i++) {
      const inner: Element | null = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    if (el.tagName === 'IFRAME') {
      let inner: Document | null = null;
      const f = el as HTMLIFrameElement;
      try { inner = f.contentDocument; } catch { /* cross-origin */ }
      if (inner) {
        const r = f.getBoundingClientRect();
        x -= r.left + f.clientLeft;
        y -= r.top + f.clientTop;
        doc = inner;
        continue;
      }
    }
    return { el, x, y, doc };
  }
  return null;
}

export const clickableOf = (el: Element | null) => (el && el.closest ? el.closest(CLICKABLE) : null);

const mouseInit = (h: Hit, buttons: number, extra?: object) => ({
  bubbles: true, cancelable: true, composed: true, view: h.doc.defaultView,
  clientX: h.x, clientY: h.y, screenX: h.x, screenY: h.y, button: 0, buttons,
  pointerId: 7, pointerType: 'mouse', isPrimary: true, width: 1, height: 1, pressure: buttons ? 0.5 : 0, ...extra,
});

function fire(h: Hit, el: Element, type: string, buttons: number, bubbles = true): boolean {
  const W = (h.doc.defaultView || window) as typeof window;
  const init = { ...mouseInit(h, buttons), bubbles };
  const isPointer = type.startsWith('pointer');
  const Ctor = isPointer && W.PointerEvent ? W.PointerEvent : W.MouseEvent;
  return el.dispatchEvent(new Ctor(type, init));
}

export class Synthesizer {
  hover: Element | null = null;
  private down: Hit | null = null;
  private buttons = 0;

  move(x: number, y: number): Hit | null {
    const h = hitTest(x, y);
    const el = h ? h.el : null;
    if (el !== this.hover) {
      if (this.hover && this.hover.isConnected && h) {
        fire(h, this.hover, 'pointerout', this.buttons);
        fire(h, this.hover, 'pointerleave', this.buttons, false);
        fire(h, this.hover, 'mouseout', this.buttons);
        fire(h, this.hover, 'mouseleave', this.buttons, false);
      }
      if (el && h) {
        fire(h, el, 'pointerover', this.buttons);
        fire(h, el, 'pointerenter', this.buttons, false);
        fire(h, el, 'mouseover', this.buttons);
        fire(h, el, 'mouseenter', this.buttons, false);
      }
      this.hover = el;
    }
    if (h) {
      // During a drag, keep sending moves to the original target, like pointer capture.
      const target = this.down && this.down.el.isConnected ? this.down.el : h.el;
      fire(h, target, 'pointermove', this.buttons);
      fire(h, target, 'mousemove', this.buttons);
    }
    return h;
  }

  press(x: number, y: number): void {
    const h = hitTest(x, y);
    if (!h) return;
    this.down = h;
    this.buttons = 1;
    const ok = fire(h, h.el, 'pointerdown', 1) && fire(h, h.el, 'mousedown', 1);
    const focusable = clickableOf(h.el) as HTMLElement | null;
    if (ok && focusable && typeof focusable.focus === 'function') focusable.focus({ preventScroll: true });
  }

  release(x: number, y: number, click: boolean): void {
    const h = hitTest(x, y) || this.down;
    const d = this.down;
    this.down = null;
    this.buttons = 0;
    if (!h) return;
    const target = d && d.el.isConnected ? d.el : h.el;
    fire(h, target, 'pointerup', 0);
    fire(h, target, 'mouseup', 0);
    if (click && d) {
      const el = d.el.isConnected ? d.el : h.el;
      fire(d, el, 'click', 0);
    }
  }

  /** Right click: pointer/mouse down and up with button 2, then contextmenu. */
  context(x: number, y: number): void {
    const h = hitTest(x, y);
    if (!h) return;
    const b = { button: 2 };
    for (const [type, buttons] of [['pointerdown', 2], ['mousedown', 2], ['pointerup', 0], ['mouseup', 0], ['contextmenu', 0]] as const) {
      const W = (h.doc.defaultView || window) as typeof window;
      const Ctor = type.startsWith('pointer') && W.PointerEvent ? W.PointerEvent : W.MouseEvent;
      h.el.dispatchEvent(new Ctor(type, { ...mouseInit(h, buttons), ...b }));
    }
  }

  cancel(): void {
    if (this.down) {
      fire(this.down, this.down.el, 'pointercancel', 0);
      this.down = null;
      this.buttons = 0;
    }
  }

  scroll(x: number, y: number, dx: number, dy: number, zoom = false): void {
    const h = hitTest(x, y);
    if (!h) return;
    const W = (h.doc.defaultView || window) as typeof window;
    const ev = new W.WheelEvent('wheel', { ...mouseInit(h, 0), deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: zoom });
    if (!h.el.dispatchEvent(ev) || zoom) return;
    scrollerFor(h.el, dx, dy, h.doc).scrollBy({ left: dx, top: dy, behavior: 'instant' as ScrollBehavior });
  }

  key(key: string): void {
    // Follow focus into same-origin iframes so carousels inside embedded pages react too.
    let doc: Document = document;
    let t: Element = doc.activeElement || doc.body;
    for (let i = 0; i < 5 && t.tagName === 'IFRAME'; i++) {
      try { doc = (t as HTMLIFrameElement).contentDocument || doc; } catch { break; }
      t = doc.activeElement || doc.body;
    }
    const init = { key, code: key, bubbles: true, cancelable: true, composed: true };
    const K = (doc.defaultView || window).KeyboardEvent;
    t.dispatchEvent(new K('keydown', init));
    t.dispatchEvent(new K('keyup', init));
  }
}

function scrollerFor(el: Element | null, dx: number, dy: number, doc: Document): Element {
  for (; el && el !== doc.documentElement; el = el.parentElement) {
    const cs = getComputedStyle(el);
    const canY = dy && /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
    const canX = dx && /(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
    if (canY || canX) return el;
  }
  return doc.scrollingElement || doc.documentElement;
}
