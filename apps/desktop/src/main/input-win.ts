/**
 * Windows OS input via user32 SendInput (koffi FFI, prebuilt, no compiler needed).
 * Moves are absolute over the whole virtual desktop, so multi-monitor setups work.
 */
import type { InputBackend, Rect } from './input';
import type { MouseButton } from '../shared/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function createWindowsBackend(koffi: any): InputBackend {
  const user32 = koffi.load('user32.dll');
  const MOUSEINPUT = koffi.struct('HH_MOUSEINPUT', {
    dx: 'int32', dy: 'int32', mouseData: 'uint32', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t',
  });
  const KEYBDINPUT = koffi.struct('HH_KEYBDINPUT', {
    wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t',
  });
  const HARDWAREINPUT = koffi.struct('HH_HARDWAREINPUT', { uMsg: 'uint32', wParamL: 'uint16', wParamH: 'uint16' });
  const INPUT = koffi.struct('HH_INPUT', {
    type: 'uint32',
    u: koffi.union('HH_INPUT_U', { mi: MOUSEINPUT, ki: KEYBDINPUT, hi: HARDWAREINPUT }),
  });
  const SendInput = user32.func('__stdcall', 'SendInput', 'uint32', ['uint32', koffi.pointer(INPUT), 'int32']);
  const GetSystemMetrics = user32.func('__stdcall', 'GetSystemMetrics', 'int32', ['int32']);
  const SIZE = koffi.sizeof(INPUT);

  // --- Snap targets: caption buttons (minimize / maximize / close) of the window under the cursor.
  const POINT = koffi.struct('HH_POINT2', { x: 'int32', y: 'int32' });
  const RECT = koffi.struct('HH_RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
  const WindowFromPoint = user32.func('__stdcall', 'WindowFromPoint', 'intptr_t', [POINT]);
  const GetAncestor = user32.func('__stdcall', 'GetAncestor', 'intptr_t', ['intptr_t', 'uint32']);
  const GetWindowRect = user32.func('__stdcall', 'GetWindowRect', 'bool', ['intptr_t', koffi.out(koffi.pointer(RECT))]);
  const GetWindowLongPtrW = user32.func('__stdcall', 'GetWindowLongPtrW', 'intptr_t', ['intptr_t', 'int32']);
  const GetClassNameW = user32.func('__stdcall', 'GetClassNameW', 'int32', ['intptr_t', 'void *', 'int32']);
  const IsZoomed = user32.func('__stdcall', 'IsZoomed', 'bool', ['intptr_t']);
  let GetDpiForWindow: ((h: number) => number) | null = null;
  try { GetDpiForWindow = user32.func('__stdcall', 'GetDpiForWindow', 'uint32', ['intptr_t']); } catch { /* Windows < 10 */ }
  let DwmGetWindowAttribute: ((h: number, a: number, r: object, n: number) => number) | null = null;
  try {
    const dwm = koffi.load('dwmapi.dll');
    DwmGetWindowAttribute = dwm.func('__stdcall', 'DwmGetWindowAttribute', 'int32', ['intptr_t', 'uint32', koffi.out(koffi.pointer(RECT)), 'uint32']);
  } catch { /* no DWM */ }
  // --- Foreground app (for per-app setups): the .exe name of the window in front, lowercase, e.g. "powerpnt.exe".
  const GetForegroundWindow = user32.func('__stdcall', 'GetForegroundWindow', 'intptr_t', []);
  const GetWindowThreadProcessId = user32.func('__stdcall', 'GetWindowThreadProcessId', 'uint32', ['intptr_t', koffi.out(koffi.pointer('uint32'))]);
  const kernel32 = koffi.load('kernel32.dll');
  const OpenProcess = kernel32.func('__stdcall', 'OpenProcess', 'intptr_t', ['uint32', 'bool', 'uint32']);
  const CloseHandle = kernel32.func('__stdcall', 'CloseHandle', 'bool', ['intptr_t']);
  const QueryFullProcessImageNameW = kernel32.func('__stdcall', 'QueryFullProcessImageNameW', 'bool', ['intptr_t', 'uint32', 'void *', koffi.inout(koffi.pointer('uint32'))]);
  let fgCache = { hwnd: 0, name: '' };
  const foregroundApp = (): string => {
    const hwnd = Number(GetForegroundWindow());
    if (!hwnd) return '';
    if (hwnd === fgCache.hwnd) return fgCache.name;
    const pid = [0];
    GetWindowThreadProcessId(hwnd, pid);
    let name = '';
    const h = pid[0] ? Number(OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, false, pid[0])) : 0;
    if (h) {
      try {
        const buf = Buffer.alloc(2048), len = [1024];
        if (QueryFullProcessImageNameW(h, 0, buf, len)) name = buf.toString('utf16le', 0, len[0] * 2).split(/[\\/]/).pop()!.toLowerCase();
      } finally { CloseHandle(h); }
    }
    fgCache = { hwnd, name };
    return name;
  };
  const SKIP_CLASSES = new Set(['Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'Progman', 'WorkerW', 'Windows.UI.Core.CoreWindow']);
  const ignored = new Set<number>();
  let cache: { hwnd: number; t: number; rects: Rect[] } = { hwnd: 0, t: 0, rects: [] };

  const captionButtons = (px: number, py: number): Rect[] => {
    const child = Number(WindowFromPoint({ x: Math.round(px), y: Math.round(py) }));
    if (!child) return [];
    const hwnd = Number(GetAncestor(child, 2 /* GA_ROOT */));
    if (!hwnd || ignored.has(hwnd)) return [];
    const now = Date.now();
    if (cache.hwnd === hwnd && now - cache.t < 250) return cache.rects;
    let rects: Rect[] = [];
    const style = Number(GetWindowLongPtrW(hwnd, -16));
    const buf = Buffer.alloc(512);
    const n = GetClassNameW(hwnd, buf, 256);
    const cls = buf.toString('utf16le', 0, Math.max(0, n) * 2);
    if ((style & 0x00080000) /* WS_SYSMENU */ && !SKIP_CLASSES.has(cls)) {
      const scale = (GetDpiForWindow?.(hwnd) || 96) / 96;
      const wr: Record<string, number> = { left: 0, top: 0, right: 0, bottom: 0 };
      GetWindowRect(hwnd, wr);
      const fr: Record<string, number> = { left: wr.left, top: wr.top, right: wr.right, bottom: wr.bottom };
      DwmGetWindowAttribute?.(hwnd, 9 /* DWMWA_EXTENDED_FRAME_BOUNDS */, fr, 16);
      const cb: Record<string, number> = { left: 0, top: 0, right: 0, bottom: 0 };
      const ok = DwmGetWindowAttribute?.(hwnd, 5 /* DWMWA_CAPTION_BUTTON_BOUNDS */, cb, 16) === 0;
      let bx: number, by: number, bw: number, bh: number;
      const cw = cb.right - cb.left, ch = cb.bottom - cb.top;
      if (ok && cw > 90 * scale && cw < 240 * scale && ch > 14 * scale && ch < 64 * scale) {
        bx = wr.left + cb.left; by = Math.max(fr.top, wr.top + cb.top); bw = cw; bh = ch;
      } else {
        // Custom-drawn title bars (Chrome, Edge, VS Code…) put the same three buttons in the top-right corner.
        bw = 3 * 46 * scale; bh = (IsZoomed(hwnd) ? 30 : 32) * scale; bx = fr.right - bw; by = fr.top;
      }
      const w = bw / 3;
      rects = [0, 1, 2].map((i) => ({ x: bx + i * w, y: by, w, h: bh }));
    }
    cache = { hwnd, t: now, rects };
    return rects;
  };


  const MOVE = 0x0001, LDOWN = 0x0002, LUP = 0x0004, RDOWN = 0x0008, RUP = 0x0010, MDOWN = 0x0020, MUP = 0x0040;
  const WHEEL = 0x0800, HWHEEL = 0x1000, VIRTUALDESK = 0x4000, ABSOLUTE = 0x8000;
  const KEYUP = 0x0002, EXTENDED = 0x0001;
  const TAG = 0x48484e44; // 'HHND' in dwExtraInfo marks our own synthetic input

  const mouse = (flags: number, dx = 0, dy = 0, data = 0) =>
    ({ type: 0, u: { mi: { dx, dy, mouseData: data >>> 0, dwFlags: flags, time: 0, dwExtraInfo: TAG } } });
  const key = (vk: number, up: boolean) =>
    ({ type: 1, u: { ki: { wVk: vk, wScan: 0, dwFlags: (up ? KEYUP : 0) | (EXTENDED_KEYS.has(vk) ? EXTENDED : 0), time: 0, dwExtraInfo: TAG } } });
  const send = (inputs: unknown[]) => SendInput(inputs.length, inputs, SIZE);

  const BTN: Record<MouseButton, [number, number]> = { left: [LDOWN, LUP], right: [RDOWN, RUP], middle: [MDOWN, MUP] };

  return {
    name: 'windows-sendinput',
    targets: captionButtons,
    foregroundApp,
    ignoreWindow(h: number) { ignored.add(h); },
    moveTo(px, py) {
      // Physical pixels over the virtual desktop → 0..65535.
      const vx = GetSystemMetrics(76), vy = GetSystemMetrics(77), vw = GetSystemMetrics(78), vh = GetSystemMetrics(79);
      const nx = Math.round(((px - vx) * 65535) / Math.max(1, vw - 1));
      const ny = Math.round(((py - vy) * 65535) / Math.max(1, vh - 1));
      send([mouse(MOVE | ABSOLUTE | VIRTUALDESK, nx, ny)]);
    },
    button(b, down) { send([mouse(BTN[b][down ? 0 : 1])]); },
    click(b) { send([mouse(BTN[b][0]), mouse(BTN[b][1])]); },
    wheel(dx, dy) {
      const out = [];
      if (dy) out.push(mouse(WHEEL, 0, 0, Math.round(dy)));
      if (dx) out.push(mouse(HWHEEL, 0, 0, Math.round(dx)));
      if (out.length) send(out);
    },
    zoom(steps) {
      const n = Math.round(steps);
      if (!n) return;
      send([key(VK.ctrl, false), mouse(WHEEL, 0, 0, 120 * n), key(VK.ctrl, true)]);
    },
    keys(combo) {
      // All or nothing: a half-mapped combo (say Win without its D) would do something else entirely.
      const vks = comboToVk(combo);
      if (!vks) return;
      send([...vks.map((v) => key(v, false)), ...vks.slice().reverse().map((v) => key(v, true))]);
    },
  };
}

export const VK: Record<string, number> = {
  ctrl: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, tab: 0x09, esc: 0x1b, enter: 0x0d, space: 0x20,
  backspace: 0x08, delete: 0x2e, home: 0x24, end: 0x23, insert: 0x2d, printscreen: 0x2c,
  left: 0x25, up: 0x26, right: 0x27, down: 0x28, pageup: 0x21, pagedown: 0x22,
  browserback: 0xa6, browserforward: 0xa7, browserrefresh: 0xa8,
  medianext: 0xb0, mediaprev: 0xb1, mediaplay: 0xb3, volumeup: 0xaf, volumedown: 0xae, volumemute: 0xad,
};
// A–Z and 0–9 are their ASCII codes; F1–F12 start at 0x70.
for (let c = 0; c < 26; c++) VK[String.fromCharCode(97 + c)] = 0x41 + c;
for (let d = 0; d < 10; d++) VK[String(d)] = 0x30 + d;
for (let f = 1; f <= 12; f++) VK['f' + f] = 0x6f + f;

/** Virtual-key codes for a combo, or null if any key is unknown (nothing is sent then). */
export function comboToVk(combo: string[]): number[] | null {
  if (!combo.length) return null;
  const out: number[] = [];
  for (const k of combo) {
    const v = VK[k.toLowerCase()];
    if (!v) return null;
    out.push(v);
  }
  return out;
}
const EXTENDED_KEYS = new Set([0x25, 0x26, 0x27, 0x28, 0x21, 0x22, 0x5b, 0x2e, 0x24, 0x23, 0x2d, 0x2c]);
