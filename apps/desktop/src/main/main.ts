import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, net, powerMonitor, protocol, screen, session, shell, Tray, type Display, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBackend, InputRouter } from './input';
import { SettingsStore } from './settings';
import type { InputAction, Settings, Telemetry } from '../shared/types';
import { validCombo } from '../shared/shortcuts';
import { CORE_EDITABLE, coreSettings } from '../shared/core';

const DEV = process.argv.includes('--dev');
const TEST = !!process.env.HOLOHAND_INPUT_LOG;
/** Dev/tests only: lift the v1 core lock (shared/core.ts) so hidden features can still be exercised. Never in a packaged build. */
const ALL_FEATURES = !!process.env.HOLOHAND_ALL_FEATURES && !app.isPackaged;
const view = (s: Settings) => coreSettings(s, ALL_FEATURES);
const SHORTCUT = 'CommandOrControl+Alt+H';
const RES = path.join(__dirname, '..');

// Hand tracking must keep full speed while the panel is hidden or covered.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
// Laptops with two GPUs: run hand tracking on the fast one.
app.commandLine.appendSwitch('force_high_performance_gpu');
if (process.env.HOLOHAND_SOFTWARE_GL) {
  // CI / VMs without a GPU: software WebGL so MediaPipe still runs.
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}
if (process.env.HOLOHAND_FAKE_VIDEO) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-video-capture', process.env.HOLOHAND_FAKE_VIDEO);
}
if (process.env.HOLOHAND_USER_DATA) app.setPath('userData', process.env.HOLOHAND_USER_DATA);
app.setAppUserModelId('dev.holohand.desktop');

// Pages are served from app://holohand/ (a secure origin with fetch support, which MediaPipe's WASM loader needs).
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

let store: SettingsStore;
let router: InputRouter;
let overlay: BrowserWindow | null = null;
let panel: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let shortcutOk = true;
/** Last sign of life from the overlay's tracking loop (see the watchdog below). */
let lastBeat = 0;
/** Calibration in the panel: tracking runs, but nothing reaches the OS until this time. */
let muteUntil = 0;
const overlayCrashes: number[] = [];

const icon = (name: string) => nativeImage.createFromPath(path.join(RES, 'assets', name));

function targetDisplay(): Display {
  const id = store.data.displayId;
  return screen.getAllDisplays().find((d) => d.id === id) || screen.getPrimaryDisplay();
}

function broadcast(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

const webPreferences = (extra: Electron.WebPreferences = {}): Electron.WebPreferences => ({
  preload: path.join(__dirname, '..', 'preload', 'preload.cjs'),
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  backgroundThrottling: false,
  ...extra,
});

function load(win: BrowserWindow, page: string) {
  win.loadURL(`app://holohand/${page}`);
}

/** Full-screen, transparent, click-through window: hosts the tracker + gesture engine and draws the cursor halo. */
function createOverlay() {
  const d = targetDisplay();
  overlay = new BrowserWindow({
    ...d.bounds,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    fullscreenable: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: webPreferences(),
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.once('ready-to-show', () => overlay?.showInactive());
  const h = overlay.getNativeWindowHandle();
  router?.backend.ignoreWindow?.(h.length >= 8 ? Number(h.readBigUInt64LE(0)) : h.readUInt32LE(0));
  load(overlay, 'overlay.html');
  const wc = overlay.webContents;
  overlay.on('closed', () => (overlay = null));
  // The glow must never vanish: Win+D, "Show desktop" or a shell tool can minimise or hide even a tool window.
  overlay.on('minimize', () => keepOverlayUp());
  overlay.on('hide', () => keepOverlayUp());
  // A crashed or hung tracker must never leave a mouse button held down. Bring it back, but give up on a crash loop.
  wc.on('render-process-gone', (_e, d) => {
    console.error('[holohand] overlay renderer gone:', d.reason);
    router?.releaseAll();
    if (quitting) return;
    const now = Date.now();
    overlayCrashes.push(now);
    while (overlayCrashes.length && now - overlayCrashes[0] > 60_000) overlayCrashes.shift();
    if (overlayCrashes.length > 4) { apply({ enabled: false }); tray?.setToolTip('HoloHand: hand tracking stopped after repeated crashes. Resume from this menu.'); return; }
    overlay?.destroy();
    overlay = null;
    setTimeout(() => { if (!overlay && !quitting) createOverlay(); }, 1000);
  });
  wc.on('unresponsive', () => router?.releaseAll());
}

/** Put the overlay back on top and on screen if anything hid it, minimised it or stacked a window above it. */
function keepOverlayUp() {
  if (!overlay || overlay.isDestroyed() || quitting) return;
  if (overlay.isMinimized()) overlay.restore();
  if (!overlay.isVisible()) overlay.showInactive();
  if (!overlay.isAlwaysOnTop()) overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.moveTop();
}

function placeOverlay() {
  if (!overlay) return;
  overlay.setBounds(targetDisplay().bounds);
}

function createPanel(show = true) {
  if (panel) { if (show) { panel.show(); panel.focus(); } return; }
  panel = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 860,
    minHeight: 600,
    show: false,
    title: 'HoloHand',
    backgroundColor: '#0b0612',
    icon: icon('icon.png'),
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    titleBarOverlay: process.platform === 'win32' ? { color: '#0b0612', symbolColor: '#e9defc', height: 40 } : undefined,
    webPreferences: webPreferences(),
  });
  load(panel, 'panel.html');
  if (show) panel.once('ready-to-show', () => panel?.show());
  // Closing the panel destroys it (frees its renderer, ~100 MB); hand control keeps running in the overlay + tray.
  panel.on('closed', () => (panel = null));
  panel.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function setEnabled(on: boolean) {
  apply({ enabled: on });
}

function apply(patch: Partial<Settings>) {
  const prev = store.data;
  const s = store.update(patch);
  if (!s.enabled) router.releaseAll();
  router.snapper.enabled = s.snap;
  if (patch.displayId !== undefined && patch.displayId !== prev.displayId) placeOverlay();
  if (patch.launchAtLogin !== undefined && !TEST) app.setLoginItemSettings({ openAtLogin: s.launchAtLogin, args: ['--hidden'] });
  broadcast('settings', view(s));
  refreshTray();
  return view(s);
}

function refreshTray() {
  if (!tray) return;
  const on = store.data.enabled;
  tray.setToolTip(`HoloHand: hand control ${on ? 'on' : 'off'}${shortcutOk ? ' (Ctrl+Alt+H)' : ''}`);
  tray.setImage(icon(on ? 'tray.png' : 'tray-off.png'));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: on ? 'Pause hand control' : 'Resume hand control', accelerator: shortcutOk ? SHORTCUT : undefined, click: () => setEnabled(!on) },
    { label: 'Open HoloHand', click: () => createPanel(true) },
    { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: store.data.launchAtLogin, visible: process.platform !== 'linux', click: (i) => apply({ launchAtLogin: i.checked }) },
    { type: 'separator' },
    { label: 'Quit HoloHand', click: () => { quitting = true; app.quit(); } },
  ]));
}

app.on('second-instance', () => createPanel(true));

app.whenReady().then(async () => {
  store = new SettingsStore(path.join(app.getPath('userData'), 'settings.json'));
  const backend = await createBackend();
  router = new InputRouter(backend, () => targetDisplay().bounds, (x, y) =>
    process.platform === 'win32' ? screen.dipToScreenPoint({ x, y }) : { x, y });

  const root = path.join(RES, 'renderer');
  protocol.handle('app', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(root, rel));
    if (!file.startsWith(root)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).href);
  });

  // Camera only for our own pages; everything else denied.
  const own = (url: string) => url.startsWith('app://holohand/');
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'media' && own(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => perm === 'media' && !!wc && own(wc.getURL()));

  router.snapper.enabled = store.data.snap;
  // Only our own pages may talk to the main process, and only the overlay may drive the mouse and keyboard.
  const ownFrame = (e: IpcMainEvent | IpcMainInvokeEvent) => own(e.senderFrame?.url || '');
  const fromOverlay = (e: IpcMainEvent) => !!overlay && !overlay.isDestroyed() && e.sender === overlay.webContents && ownFrame(e);
  const guard = <A extends unknown[], R>(fn: (...a: A) => R) => (e: IpcMainInvokeEvent, ...a: A): R | undefined => (ownFrame(e) ? fn(...a) : undefined);
  ipcMain.handle('settings:get', guard(() => view(store.data)));
  ipcMain.handle('settings:set', guard((patch: Partial<Settings>) => apply(sanitize(patch))));
  ipcMain.handle('app:info', guard(() => ({
    version: app.getVersion(), delegate: process.env.HOLOHAND_DELEGATE || '', backend: router.backend.name, platform: process.platform, shortcut: 'Ctrl+Alt+H',
    displays: screen.getAllDisplays().map((d, i) => ({ id: d.id, label: `Display ${i + 1}${d.id === screen.getPrimaryDisplay().id ? ' (main)' : ''}`, size: `${d.size.width}×${d.size.height}` })),
    shortcutOk,
  })));
  ipcMain.handle('cursor:get', guard(() => {
    const b = targetDisplay().bounds, p = screen.getCursorScreenPoint();
    if (p.x < b.x || p.y < b.y || p.x >= b.x + b.width || p.y >= b.y + b.height) return null;
    return { x: (p.x - b.x) / Math.max(1, b.width - 1), y: (p.y - b.y) / Math.max(1, b.height - 1) };
  }));
  ipcMain.on('input', (e, actions: InputAction[]) => {
    if (!fromOverlay(e) || !store.data.enabled || !Array.isArray(actions)) return;
    if (Date.now() < muteUntil) { lastBeat = Date.now(); return; }
    lastBeat = Date.now();
    for (const a of actions) if (validAction(a)) router.apply(a);
  });
  ipcMain.on('input:mute', (e, ms: number) => {
    if (!ownFrame(e) || typeof ms !== 'number' || !Number.isFinite(ms)) return;
    muteUntil = Date.now() + Math.max(0, Math.min(60_000, ms));
    if (ms > 0) router.releaseAll();
  });
  ipcMain.on('input:release', (e) => { if (fromOverlay(e)) router.releaseAll(); });
  ipcMain.on('alive', (e) => { if (fromOverlay(e)) lastBeat = Date.now(); });
  ipcMain.on('telemetry', (e, t: Telemetry) => {
    if (!fromOverlay(e)) return;
    if (panel && panel.isVisible() && !panel.isMinimized()) panel.webContents.send('telemetry', t);
  });
  ipcMain.on('panel:open', (e) => { if (ownFrame(e)) createPanel(true); });

  // Watchdog: a held button with no word from the tracker for 1.5 s (renderer hung, GPU reset) is let go.
  setInterval(() => { if (router.holding && Date.now() - lastBeat > 1500) router.releaseAll(); }, 500).unref();
  // Every 2 s: some apps (games, other always-on-top tools) can stack above the overlay and hide the glow.
  setInterval(keepOverlayUp, 2000).unref();

  createOverlay();
  tray = new Tray(icon('tray.png'));
  tray.on('click', () => createPanel(true));
  refreshTray();
  shortcutOk = globalShortcut.register(SHORTCUT, () => setEnabled(!store.data.enabled));
  if (!shortcutOk) console.warn(`[holohand] ${SHORTCUT} is taken by another app; use the tray menu to pause.`);
  refreshTray();
  screen.on('display-removed', placeOverlay);
  screen.on('display-added', placeOverlay);
  screen.on('display-metrics-changed', placeOverlay);
  // After sleep or a locked screen the camera stream is usually dead: ask the tracker to reopen it.
  const restartCamera = () => overlay?.webContents.send('camera:restart');
  powerMonitor.on('resume', restartCamera);
  powerMonitor.on('unlock-screen', restartCamera);
  powerMonitor.on('suspend', () => router.releaseAll());
  powerMonitor.on('lock-screen', () => router.releaseAll());
  // Windows shutdown / log off doesn't fire before-quit: save and let go of everything here too.
  powerMonitor.on('shutdown', () => { quitting = true; router.releaseAll(); store.flush(); });
  app.on('child-process-gone', (_e, d) => {
    if (d.type !== 'GPU') return;
    router.releaseAll();
    // The tracker's WebGL context dies with the GPU process: reload it so tracking comes back.
    setTimeout(() => { if (overlay && !overlay.isDestroyed()) overlay.webContents.reload(); }, 800);
  });

  const hidden = process.argv.includes('--hidden') && store.data.onboarded;
  if (!hidden || DEV) createPanel(true);
});

app.on('before-quit', () => {
  quitting = true;
  router?.releaseAll();
  store?.flush();
});

// No page of ours ever navigates away, opens windows or embeds webviews. A dropped file or a stray link can't turn
// a page that has the OS-input bridge into one that shows someone else's content.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (ev, url) => { if (!url.startsWith('app://holohand/')) ev.preventDefault(); });
  wc.on('will-redirect', (ev, url) => { if (!url.startsWith('app://holohand/')) ev.preventDefault(); });
  wc.on('will-attach-webview', (ev) => ev.preventDefault());
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
});

process.on('uncaughtException', (err) => {
  console.error('[holohand] uncaught:', err);
  router?.releaseAll();
});
process.on('unhandledRejection', (err) => console.error('[holohand] unhandled rejection:', err));

/** Shape check for input coming over IPC. Key combos must be fully mappable (see shared/shortcuts). */
function validAction(a: InputAction): boolean {
  if (!a || typeof a !== 'object') return false;
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const b = (v: unknown) => v === 'left' || v === 'right' || v === 'middle';
  switch (a.t) {
    case 'move': return n(a.x) && n(a.y);
    case 'down': case 'up': case 'click': return b(a.b);
    case 'scroll': return n(a.dx) && n(a.dy) && Math.abs(a.dx) < 1e5 && Math.abs(a.dy) < 1e5;
    case 'zoom': return n(a.steps) && Math.abs(a.steps) <= 20;
    case 'keys': return Array.isArray(a.combo) && a.combo.length <= 4 && a.combo.every((k) => typeof k === 'string') && validCombo(a.combo);
    default: return false;
  }
}

/** Settings patches from the panel: drop unknown keys. */
function sanitize(patch: Partial<Settings>): Partial<Settings> {
  if (!patch || typeof patch !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) if ((k in store.data || k === 'swipeAction') && (ALL_FEATURES || CORE_EDITABLE.has(k))) out[k] = v;
  return out as Partial<Settings>;
}
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { /* lives in the tray */ });
