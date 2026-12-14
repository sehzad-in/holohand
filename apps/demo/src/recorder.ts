// "Record clip": captures this tab (or the 3D stage as a fallback), adds the "Made with HoloHand" badge
// and an end card, and downloads an MP4 where the browser supports it, otherwise WebM. All local.
export interface RecordOptions { badge: boolean; cam: boolean; maxSeconds?: number; source?: 'tab' | 'canvas'; /** Gesture sounds to mix into the clip. */ audio?: MediaStream | null }
export interface Recording { stop(): Promise<Blob>; mime: string; source: 'tab' | 'canvas' }

const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
export const pickMime = () => TYPES.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) || 'video/webm';

function holoVideo(): HTMLVideoElement | null {
  return document.querySelector('holohand-overlay')?.shadowRoot?.querySelector('video') || null;
}

const FONT_D = '"Unbounded Variable", sans-serif', FONT_B = '"Hanken Grotesk Variable", sans-serif';
function foilGrad(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  gr.addColorStop(0, '#8ff5e1'); gr.addColorStop(0.35, '#9db2ff'); gr.addColorStop(0.7, '#e59cff'); gr.addColorStop(1, '#ffc9a3');
  return gr;
}

function drawBadge(g: CanvasRenderingContext2D, W: number, H: number) {
  const s = H / 720;
  const text = 'Made with HoloHand';
  g.save();
  g.font = `400 ${19 * s}px ${FONT_D}`;
  const tw = g.measureText(text).width;
  const w = tw + 62 * s, h = 46 * s, x = W - w - 26 * s, y = H - h - 26 * s;
  g.fillStyle = 'rgba(7,6,12,.8)';
  g.strokeStyle = foilGrad(g, x, y, w, h);
  g.lineWidth = 1.5 * s;
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  g.fill();
  g.stroke();
  g.fillStyle = foilGrad(g, x + 16 * s, y + 14 * s, 16 * s, 16 * s);
  g.beginPath();
  g.arc(x + 24 * s, y + h / 2, 6.5 * s, 0, 7);
  g.fill();
  g.fillStyle = '#f2eff8';
  g.textBaseline = 'middle';
  g.fillText(text, x + 40 * s, y + h / 2 + 1 * s);
  g.restore();
}

function drawEndCard(g: CanvasRenderingContext2D, W: number, H: number, k: number) {
  const s = H / 720;
  g.save();
  g.fillStyle = `rgba(7,6,12,${0.9 * k})`;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = k;
  g.textAlign = 'center';
  g.font = `300 ${88 * s}px ${FONT_D}`;
  const tw = g.measureText('HoloHand').width;
  g.fillStyle = foilGrad(g, W / 2 - tw / 2, H / 2 - 90 * s, tw, 90 * s);
  g.fillText('HoloHand', W / 2, H / 2 - 10 * s);
  g.fillStyle = '#cfcadf';
  g.font = `400 ${28 * s}px ${FONT_B}`;
  g.fillText('Control any webpage with your hands', W / 2, H / 2 + 46 * s);
  g.fillStyle = '#9a94ae';
  g.font = `400 ${20 * s}px ${FONT_D}`;
  g.fillText('github.com/sehzad-in/holohand', W / 2, H / 2 + 100 * s);
  g.restore();
}

export async function startRecording(stage: HTMLCanvasElement, o: RecordOptions): Promise<Recording> {
  let tab: MediaStream | null = null;
  if (o.source !== 'canvas' && navigator.mediaDevices?.getDisplayMedia) {
    try {
      tab = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, displaySurface: 'browser' },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'exclude',
      } as DisplayMediaStreamOptions);
    } catch (e) {
      // The person cancelled the share picker: record nothing rather than a hollow clip.
      if ((e as Error).name === 'NotAllowedError') throw e;
      tab = null;
    }
  }
  const src = document.createElement('video');
  src.muted = true;
  src.playsInline = true;
  if (tab) {
    src.srcObject = tab;
    await src.play();
  }
  const W = 1280, H = Math.round(1280 * (tab ? (src.videoHeight || 720) / (src.videoWidth || 1280) : innerHeight / innerWidth) / 2) * 2;
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const g = out.getContext('2d')!;
  const mime = pickMime();
  const stream = out.captureStream(30);
  o.audio?.getAudioTracks().forEach((t) => stream.addTrack(t));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 160_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  let ending = 0, raf = 0;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    if (tab) g.drawImage(src, 0, 0, W, H);
    else {
      g.drawImage(stage, 0, 0, W, H);
      const cam = o.cam ? holoVideo() : null;
      if (cam && cam.readyState >= 2) {
        const cw = W * 0.2, ch = cw * 0.75, x = W - cw - 24, y = 24;
        g.save();
        g.beginPath();
        g.roundRect(x, y, cw, ch, 16);
        g.clip();
        g.translate(x + cw, y);
        g.scale(-1, 1);
        g.drawImage(cam, 0, 0, cw, ch);
        g.restore();
        g.strokeStyle = 'rgba(94,242,255,.5)';
        g.beginPath();
        g.roundRect(x, y, cw, ch, 16);
        g.stroke();
      }
    }
    if (o.badge) drawBadge(g, W, H);
    if (ending && o.badge) drawEndCard(g, W, H, Math.min(1, (now - ending) / 400));
  };
  raf = requestAnimationFrame(draw);
  rec.start(250);
  let stopped: Promise<Blob> | null = null;
  const stop = () => {
    if (stopped) return stopped;
    stopped = new Promise<Blob>((resolve) => {
      ending = performance.now();
      setTimeout(() => {
        rec.onstop = () => {
          cancelAnimationFrame(raf);
          tab?.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: mime.split(';')[0] }));
        };
        rec.stop();
      }, o.badge ? 1400 : 300);
    });
    return stopped;
  };
  if (o.maxSeconds) setTimeout(stop, o.maxSeconds * 1000);
  tab?.getVideoTracks()[0]?.addEventListener('ended', () => stop());
  return { stop, mime, source: tab ? 'tab' : 'canvas' };
}

export function download(blob: Blob) {
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `holohand-clip-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
