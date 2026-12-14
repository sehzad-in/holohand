// Content for the Feed scene: real use cases, with procedurally drawn hologram thumbnails.
const ITEMS: [string, string][] = [
  ['Flour on your hands', 'Scroll a recipe while you knead without smearing the screen.'],
  ['Present from across the room', 'Flick to the next slide. No clicker, no reaching for the laptop.'],
  ['Touchless kiosks', 'Museum and lobby screens that nobody has to touch.'],
  ['A second way in', 'For people who find a mouse tiring, painful or impossible to use.'],
  ['Sterile environments', 'Browse scans and checklists while wearing gloves.'],
  ['Couch mode', 'Pause, skip and scroll a video from wherever you are sitting.'],
  ['Teaching on camera', 'Point at code and diagrams while you stay in frame.'],
  ['Prototype spatial UI', 'Try hand-driven interactions on the web before building for a headset.'],
  ['Gaming experiments', 'Map gestures to your canvas game with plain DOM events.'],
  ['Live performance', 'Drive visuals with your hands, straight from a browser tab.'],
  ['Data walls', 'Pan and zoom a dashboard on a big screen with two hands.'],
  ['Just for fun', 'Because waving at your laptop should do something.'],
];

const FOIL = ['143,245,225', '157,178,255', '229,156,255', '255,201,163'];
function thumb(c: HTMLCanvasElement, i: number) {
  const g = c.getContext('2d')!;
  const W = (c.width = 336), H = (c.height = 224);
  g.fillStyle = '#0d0b16';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  // Interference ribbons: each card gets its own phase and two foil colours.
  const a = FOIL[i % 4], b = FOIL[(i + 1) % 4];
  for (let k = 0; k < 34; k++) {
    g.strokeStyle = `rgba(${k % 2 ? a : b},${0.08 + (k / 34) * 0.22})`;
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const y = H * 0.55 + Math.sin(x * (0.012 + (i % 5) * 0.002) + k * 0.18 + i * 1.7) * (14 + k * 1.6) + Math.cos(x * 0.03 + i) * 6;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  const glow = g.createRadialGradient(W * 0.7, H * 0.4, 0, W * 0.7, H * 0.4, W * 0.6);
  glow.addColorStop(0, `rgba(${a},0.18)`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
}

export function initFeed(root: HTMLElement) {
  ITEMS.forEach(([title, body], i) => {
    const card = document.createElement('article');
    card.className = 'card';
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    thumb(c, i);
    const text = document.createElement('div');
    text.innerHTML = `<h3></h3><p></p>`;
    text.querySelector('h3')!.textContent = title;
    text.querySelector('p')!.textContent = body;
    card.append(c, text);
    root.appendChild(card);
  });
}
