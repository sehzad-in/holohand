// Glass panels you can grab (pinch or mouse) and throw. Plain pointer events: HoloHand drives them with zero glue code.
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initDeck(root: HTMLElement) {
  const panels = [...root.querySelectorAll<HTMLElement>('.panel')];
  let z = 1;
  for (const el of panels) {
    const st = { dx: 0, dy: 0, vx: 0, vy: 0, drag: null as null | { x: number; y: number; dx: number; dy: number; t: number } };
    const apply = () => { el.style.setProperty('--dx', st.dx + 'px'); el.style.setProperty('--dy', st.dy + 'px'); };
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button')) return;
      st.drag = { x: e.clientX, y: e.clientY, dx: st.dx, dy: st.dy, t: performance.now() };
      st.vx = st.vy = 0;
      el.classList.add('grabbed');
      el.style.zIndex = String(++z);
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointers have no capture */ }
    });
    addEventListener('pointermove', (e) => {
      const d = st.drag;
      if (!d || !e.buttons) return;
      const now = performance.now();
      const nx = d.dx + e.clientX - d.x, ny = d.dy + e.clientY - d.y;
      const dt = Math.max(8, now - d.t);
      st.vx = st.vx * 0.5 + ((nx - st.dx) / dt) * 0.5;
      st.vy = st.vy * 0.5 + ((ny - st.dy) / dt) * 0.5;
      d.t = now;
      st.dx = nx; st.dy = ny;
      apply();
    });
    const release = () => {
      if (!st.drag) return;
      st.drag = null;
      el.classList.remove('grabbed');
      if (reduced) return;
      // Momentum with soft walls.
      let last = performance.now();
      const glide = (now: number) => {
        const dt = Math.min(40, now - last); last = now;
        st.dx += st.vx * dt; st.dy += st.vy * dt;
        const r = el.getBoundingClientRect();
        if (r.left < 0 || r.right > innerWidth) st.vx *= -0.6;
        if (r.top < 60 || r.bottom > innerHeight) st.vy *= -0.6;
        const f = Math.pow(0.92, dt / 16); st.vx *= f; st.vy *= f;
        apply();
        if (!st.drag && Math.hypot(st.vx, st.vy) > 0.02) requestAnimationFrame(glide);
      };
      requestAnimationFrame(glide);
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
  }
}
