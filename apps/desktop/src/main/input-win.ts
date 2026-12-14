/**
 * Windows OS input via user32 SendInput (koffi FFI, prebuilt, no compiler needed).
 * Moves are absolute over the whole virtual desktop, so multi-monitor setups work.
 */
import type { InputBackend } from './input';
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
      const vks = combo.map((k) => VK[k.toLowerCase()] ?? 0).filter(Boolean);
      if (!vks.length) return;
      send([...vks.map((v) => key(v, false)), ...vks.slice().reverse().map((v) => key(v, true))]);
    },
  };
}

export const VK: Record<string, number> = {
  ctrl: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, tab: 0x09, esc: 0x1b, enter: 0x0d, space: 0x20,
  left: 0x25, up: 0x26, right: 0x27, down: 0x28, pageup: 0x21, pagedown: 0x22,
  browserback: 0xa6, browserforward: 0xa7, medianext: 0xb0, mediaprev: 0xb1, mediaplay: 0xb3,
  volumeup: 0xaf, volumedown: 0xae,
};
const EXTENDED_KEYS = new Set([0x25, 0x26, 0x27, 0x28, 0x21, 0x22, 0x5b]);
