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

function thumb(c: HTMLCanvasElement, i: number) {
  const g = c.getContext('2d')!;
  const W = (c.width = 280), H = (c.height = 200);
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#071a2e');
  grad.addColorStop(1, i % 3 === 1 ? '#1c1236' : '#04121f');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 26; k++) {
    g.strokeStyle = k % 4 === 0 ? 'rgba(185,140,255,.5)' : 'rgba(94,242,255,.35)';
    g.lineWidth = 1.2;
    g.beginPath();
    for (let x = 0; x <= W; x += 6) {
      const y = H / 2 + Math.sin(x * (0.02 + i * 0.003) + k * 0.4 + i) * (20 + k * 2.2) * Math.cos(k * 0.3 + i);
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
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
