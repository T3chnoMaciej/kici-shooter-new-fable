'use strict';
/**
 * Kici-Shooter 67 - Electron desktop shell (macOS primary, Windows, Linux).
 *
 * Plain CommonJS, no build step. Loads the Vite client from dist/index.html and can host a LAN
 * server in-process by requiring the bundled dist-server/server.cjs (same code as the dedicated server).
 *
 *   electron .                     run the built game
 *   KICI_DEV_URL=http://localhost:5173 electron .     run against the Vite dev server (unpackaged only)
 *   electron . --test-exit         self-test: print the preload bridge as one "KICI_SELFTEST {json}" line, exit 0 / 1
 *   electron . --test-exit=lan     same, plus start the LAN server, probe HTTP + WebSocket, stop it
 */
const { app, BrowserWindow, Menu, dialog, ipcMain, screen, session, shell } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const APP_NAME = 'Kici-Shooter 67';
const APP_ID = 'pl.kici.shooter67';
const DEFAULT_PORT = 6767;
const PAPER = '#fffaf0';

const ROOT = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const INDEX_HTML = path.join(DIST_DIR, 'index.html');
const SERVER_BUNDLE = path.join(ROOT, 'dist-server', 'server.cjs');
const PRELOAD = path.join(__dirname, 'preload.cjs');
const WINDOW_ICON = path.join(__dirname, 'icon.png');

const isMac = process.platform === 'darwin';
const isDev = !app.isPackaged;
const testArg = process.argv.find((a) => a === '--test-exit' || a.startsWith('--test-exit='));
const TEST = testArg ? testArg.split('=')[1] || 'basic' : '';
const DEV_URL = isDev && process.env.KICI_DEV_URL ? process.env.KICI_DEV_URL : '';

app.setName(APP_NAME);
if (process.env.KICI_USER_DATA_DIR) app.setPath('userData', path.resolve(process.env.KICI_USER_DATA_DIR));
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

// Integrated GPUs (Iris Plus & friends): never fall back to software WebGL because of a blocklist entry,
// prefer the discrete GPU where a laptop has two, and let the storybook start reading itself aloud
// (WebAudio) without waiting for a click. Vsync and the frame limiter stay ON.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// enableSandbox() strips --no-sandbox from child processes, which makes Chromium refuse to start as root
// (containers, CI). Every window is sandboxed through webPreferences anyway.
if (!app.commandLine.hasSwitch('no-sandbox')) app.enableSandbox();

const polish = () => app.getLocale().toLowerCase().startsWith('pl');
const say = (pl, en) => (polish() ? pl : en);

/** @type {import('electron').BrowserWindow | null} */
let mainWindow = null;

// --- navigation guard ---------------------------------------------------------------------------

function samePath(a, b) {
  return process.platform === 'win32' || isMac ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** True for the game's own pages (the built client, or the dev server origin in development). */
function isAppUrl(url) {
  try {
    const u = new URL(url);
    if (DEV_URL) return u.origin === new URL(DEV_URL).origin;
    if (u.protocol !== 'file:') return false;
    const p = path.normalize(fileURLToPath(u));
    return samePath(p, INDEX_HTML) || samePath(p.slice(0, DIST_DIR.length + 1), DIST_DIR + path.sep);
  } catch {
    return false;
  }
}

/** External links leave the app: only https, only in the system browser. */
function openExternal(url) {
  try {
    if (new URL(url).protocol === 'https:') void shell.openExternal(url);
  } catch {
    /* not a url: ignore */
  }
}

app.on('web-contents-created', (_event, contents) => {
  const guard = (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  };
  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

// --- LAN hosting --------------------------------------------------------------------------------

/** @type {{ port: number, close(): Promise<void> } | null} */
let lan = null;
/** @type {Promise<{ url: string, addresses: string[], port: number }> | null} */
let lanStarting = null;
/** @type {Promise<void> | null} */
let lanStopping = null;

function lanAddresses() {
  const found = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      const v4 = ni.family === 'IPv4' || ni.family === 4;
      if (v4 && !ni.internal && !ni.address.startsWith('169.254.') && !found.includes(ni.address)) found.push(ni.address);
    }
  }
  return found;
}

function lanInfo() {
  return { url: `ws://127.0.0.1:${lan.port}/ws`, addresses: lanAddresses(), port: lan.port };
}

/** Resolves with the port that was bound (pass 0 for "any free port"), or 0 when `port` is taken. */
function probePort(port, host) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', () => resolve(0));
    probe.listen({ port, host, exclusive: true }, () => {
      const bound = probe.address().port;
      probe.close(() => resolve(bound));
    });
  });
}

/** 6767 when nobody listens on it (neither on all interfaces nor on loopback only), otherwise any free port. */
async function pickPort() {
  if ((await probePort(DEFAULT_PORT)) && (await probePort(DEFAULT_PORT, '127.0.0.1'))) return DEFAULT_PORT;
  return probePort(0);
}

function hostLan() {
  if (lanStopping) return lanStopping.catch(() => undefined).then(hostLan);
  if (lan) return Promise.resolve(lanInfo());
  if (lanStarting) return lanStarting;
  lanStarting = (async () => {
    if (!fs.existsSync(SERVER_BUNDLE)) {
      throw new Error(say('Brak serwera gry (dist-server/server.cjs). Kotek nie ma gdzie zaprosić gości.', 'Game server bundle is missing (dist-server/server.cjs).'));
    }
    const mod = require(SERVER_BUNDLE);
    const startServer = typeof mod.startServer === 'function' ? mod.startServer : mod.default && mod.default.startServer;
    if (typeof startServer !== 'function') throw new Error('dist-server/server.cjs does not export startServer()');
    const start = (port) => startServer({ port, staticDir: DIST_DIR, dataDir: app.getPath('userData'), quiet: !isDev });

    const preferred = await pickPort();
    if (!preferred) throw new Error(say('Nie ma wolnego portu dla serwera.', 'No free port for the server.'));
    try {
      lan = await start(preferred);
    } catch (err) {
      // Lost a race for the port (or 6767 is half-taken on another address family): any free port will do.
      const fallback = await probePort(0);
      if (!fallback) throw err;
      lan = await start(fallback);
    }
    return lanInfo();
  })().finally(() => {
    lanStarting = null;
  });
  return lanStarting;
}

function stopLan() {
  if (lanStopping) return lanStopping;
  lanStopping = (async () => {
    if (lanStarting) await lanStarting.catch(() => undefined);
    const running = lan;
    lan = null;
    if (running) await running.close();
  })().finally(() => {
    lanStopping = null;
  });
  return lanStopping;
}

/** IPC is accepted only from the game page in the main window. */
function trusted(event) {
  const frame = event.senderFrame;
  return !!mainWindow && event.sender === mainWindow.webContents && !!frame && isAppUrl(frame.url);
}

function toggleFullscreen() {
  if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
}

ipcMain.handle('kici:host-lan', (event) => {
  if (!trusted(event)) throw new Error('forbidden');
  return hostLan();
});
ipcMain.handle('kici:stop-lan', async (event) => {
  if (!trusted(event)) throw new Error('forbidden');
  await stopLan();
});
ipcMain.on('kici:quit', (event) => {
  if (trusted(event)) app.quit();
});
ipcMain.on('kici:toggle-fullscreen', (event) => {
  if (trusted(event)) toggleFullscreen();
});

// --- window -------------------------------------------------------------------------------------

function createWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1280, area.width),
    height: Math.min(800, area.height),
    minWidth: Math.min(1024, area.width),
    minHeight: Math.min(640, area.height),
    backgroundColor: PAPER,
    title: APP_NAME,
    show: false,
    autoHideMenuBar: true,
    icon: isMac ? undefined : WINDOW_ICON,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      // The match keeps simulating (and the socket keeps talking) while the player alt-tabs.
      backgroundThrottling: false,
      devTools: isDev,
    },
  });
  mainWindow = win;

  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (event) => event.preventDefault());
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
    // No window, no party: do not keep an invisible server running (macOS keeps the app alive).
    void stopLan().catch(() => undefined);
  });

  const wc = win.webContents;
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    const plain = !input.control && !input.meta && !input.alt && !input.shift;
    if ((input.key === 'F11' && plain) || (!isMac && input.key === 'Enter' && input.alt && !input.control && !input.meta)) {
      event.preventDefault();
      toggleFullscreen();
    } else if (isDev && !isMac && input.key === 'F5' && plain) {
      event.preventDefault();
      wc.reload();
    } else if (isDev && input.key === 'F12' && plain) {
      event.preventDefault();
      wc.toggleDevTools();
    }
  });

  wc.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit' || TEST || win.isDestroyed()) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'error',
      title: APP_NAME,
      message: say('Kotek się potknął. Gra przestała działać.', 'The kitty tripped. The game stopped working.'),
      detail: `${details.reason} (${details.exitCode})`,
      buttons: [say('Uruchom ponownie', 'Reload'), say('Zamknij', 'Quit')],
      defaultId: 0,
      cancelId: 1,
    });
    if (choice === 0) wc.reload();
    else app.quit();
  });

  wc.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = aborted (e.g. a reload during load)
    console.error(`[kici] failed to load ${url}: ${description} (${code})`);
    if (TEST) app.exit(1);
  });

  if (TEST) wc.once('did-finish-load', () => void runSelfTest(win));

  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(INDEX_HTML);
  return win;
}

function buildMenu() {
  if (!isMac) {
    // No menu bar on Windows / Linux: Alt must not pop a menu mid-fight and Ctrl+W (crouch + forward) must not close the game.
    Menu.setApplicationMenu(null);
    return;
  }
  /** @type {import('electron').MenuItemConstructorOptions[]} */
  const view = [{ role: 'togglefullscreen', accelerator: 'Ctrl+Cmd+F' }];
  if (isDev) view.push({ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: APP_NAME,
        submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }],
      },
      // Without an Edit menu Cmd+C / Cmd+V do not work in text fields on macOS (name, server address, chat).
      { role: 'editMenu' },
      { label: say('Widok', 'View'), submenu: view },
      { role: 'windowMenu' },
    ]),
  );
}

// --- self-test (used by packaging checks; see docs/BUILDING.md) -----------------------------------

function httpStatus(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      let bytes = 0;
      res.on('data', (chunk) => (bytes += chunk.length));
      res.on('end', () => resolve({ status: res.statusCode, bytes, type: String(res.headers['content-type'] || '') }));
    });
    req.on('error', (err) => resolve({ status: 0, error: err.message }));
    req.setTimeout(5000, () => req.destroy(new Error('timeout')));
  });
}

async function runSelfTest(win) {
  const kill = setTimeout(() => {
    console.log('KICI_SELFTEST ' + JSON.stringify({ ok: false, error: 'timeout' }));
    app.exit(2);
  }, 30000);
  const result = { ok: false, mode: TEST, packaged: app.isPackaged, electron: process.versions.electron, userData: app.getPath('userData') };
  try {
    const wc = win.webContents;
    Object.assign(
      result,
      await wc.executeJavaScript(`(() => {
        const d = window.kiciDesktop;
        return {
          url: location.protocol + '//...' + location.pathname.slice(-16),
          title: document.title,
          bridge: d ? Object.fromEntries(Object.keys(d).sort().map((k) => [k, typeof d[k] === 'function' ? 'function' : d[k]])) : null,
          nodeLeak: typeof require !== 'undefined' || typeof process !== 'undefined' || typeof module !== 'undefined',
          webgl2: !!document.createElement('canvas').getContext('webgl2'),
        };
      })()`),
    );
    result.windowTitle = win.getTitle();
    result.pointerLock = await wc.executeJavaScript(
      `(async () => { try { await document.body.requestPointerLock(); const ok = document.pointerLockElement === document.body; document.exitPointerLock(); return ok ? 'ok' : 'not locked'; } catch (e) { return String(e && e.message || e); } })()`,
      true,
    );
    const b = result.bridge;
    let ok = !!b && b.isDesktop === true && b.platform === process.platform && !result.nodeLeak;
    for (const fn of ['hostLan', 'stopLan', 'quit', 'toggleFullscreen']) ok = ok && b[fn] === 'function';
    if (ok && TEST === 'lan') {
      const lanResult = await wc.executeJavaScript(`(async () => {
        const d = window.kiciDesktop;
        const info = await d.hostLan();
        const again = await d.hostLan();
        const ws = await new Promise((resolve) => {
          const s = new WebSocket(info.url);
          const t = setTimeout(() => { resolve('timeout'); s.close(); }, 5000);
          s.onopen = () => { clearTimeout(t); resolve('open'); s.close(); };
          s.onerror = () => { clearTimeout(t); resolve('error'); };
        });
        return { info, idempotent: again.port === info.port && again.url === info.url, ws };
      })()`);
      result.lan = lanResult;
      result.lanHttp = await httpStatus(`http://127.0.0.1:${lanResult.info.port}/`);
      await wc.executeJavaScript('window.kiciDesktop.stopLan()');
      result.lanStopped = (await httpStatus(`http://127.0.0.1:${lanResult.info.port}/`)).status === 0;
      const { info } = lanResult;
      ok = info.url === `ws://127.0.0.1:${info.port}/ws` && Array.isArray(info.addresses) && lanResult.idempotent && lanResult.ws === 'open' && result.lanHttp.status === 200 && result.lanStopped;
    }
    result.ok = ok;
  } catch (err) {
    result.error = String((err && err.message) || err);
  }
  clearTimeout(kill);
  console.log('KICI_SELFTEST ' + JSON.stringify(result));
  app.exit(result.ok ? 0 : 1);
}

// --- app lifecycle ------------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    if (!DEV_URL && !fs.existsSync(INDEX_HTML)) {
      const message = say('Nie znaleziono zbudowanej gry (dist/index.html). Uruchom najpierw: npm run build', 'The built game was not found (dist/index.html). Run first: npm run build');
      if (TEST) console.log('KICI_SELFTEST ' + JSON.stringify({ ok: false, error: message }));
      else dialog.showErrorBox(APP_NAME, message);
      app.exit(1);
      return;
    }

    app.setAboutPanelOptions({
      applicationName: APP_NAME,
      applicationVersion: app.getVersion(),
      copyright: say('To jest gra. Gra ma kotki. Kotki mówią: SIX SEVEN!', 'This is a game. The game has kitties. The kitties say: SIX SEVEN!'),
    });

    // The page only ever needs these; everything else (camera, mic, notifications, ...) is refused.
    const allowed = new Set(['pointerLock', 'fullscreen', 'keyboardLock', 'clipboard-sanitized-write']);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)));

    buildMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });

  // Give the embedded server a moment to close its sockets and write the leaderboard before the process ends.
  let closingServer = false;
  app.on('will-quit', (event) => {
    if (closingServer || (!lan && !lanStarting && !lanStopping)) return;
    closingServer = true;
    event.preventDefault();
    const timeout = new Promise((resolve) => setTimeout(resolve, 2000));
    void Promise.race([stopLan().catch(() => undefined), timeout]).then(() => app.quit());
  });
}
