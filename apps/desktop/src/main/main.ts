import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, net, protocol, screen, session, shell, Tray, type Display } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBackend, InputRouter } from './input';
import { SettingsStore } from './settings';
import type { InputAction, Settings, Telemetry } from '../shared/types';

const DEV = process.argv.includes('--dev');
const TEST = !!process.env.HOLOHAND_INPUT_LOG;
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
  overlay.on('closed', () => (overlay = null));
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
  panel.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    panel?.hide();
  });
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
  broadcast('settings', s);
  refreshTray();
  return s;
}

function refreshTray() {
  if (!tray) return;
  const on = store.data.enabled;
  tray.setToolTip(`HoloHand: hand control ${on ? 'on' : 'off'}`);
  tray.setImage(icon(on ? 'tray.png' : 'tray-off.png'));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: on ? 'Pause hand control' : 'Resume hand control', accelerator: SHORTCUT, click: () => setEnabled(!on) },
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
  ipcMain.handle('settings:get', () => store.data);
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => apply(patch));
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(), delegate: process.env.HOLOHAND_DELEGATE || '', backend: router.backend.name, platform: process.platform, shortcut: 'Ctrl+Alt+H',
    displays: screen.getAllDisplays().map((d, i) => ({ id: d.id, label: `Display ${i + 1}${d.id === screen.getPrimaryDisplay().id ? ' (main)' : ''}`, size: `${d.size.width}×${d.size.height}` })),
  }));
  ipcMain.on('input', (_e, actions: InputAction[]) => {
    if (!store.data.enabled) return;
    for (const a of actions) router.apply(a);
  });
  ipcMain.on('input:release', () => router.releaseAll());
  ipcMain.on('telemetry', (_e, t: Telemetry) => {
    if (panel && panel.isVisible() && !panel.isMinimized()) panel.webContents.send('telemetry', t);
  });
  ipcMain.on('panel:open', () => createPanel(true));

  createOverlay();
  tray = new Tray(icon('tray.png'));
  tray.on('click', () => createPanel(true));
  refreshTray();
  globalShortcut.register(SHORTCUT, () => setEnabled(!store.data.enabled));
  screen.on('display-removed', placeOverlay);
  screen.on('display-added', placeOverlay);
  screen.on('display-metrics-changed', placeOverlay);

  const hidden = process.argv.includes('--hidden') && store.data.onboarded;
  createPanel(!hidden || DEV);
});

app.on('before-quit', () => {
  quitting = true;
  router?.releaseAll();
  store?.flush();
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { /* lives in the tray */ });
