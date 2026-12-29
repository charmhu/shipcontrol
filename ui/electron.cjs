const { app, BrowserWindow, ipcMain, dialog, session } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

let window;
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  try {
    const directory = path.resolve(process.env.HUB_DATA_DIR ?? path.join(__dirname, '../runtime'));
    const connection = JSON.parse(await readFile(path.join(directory, 'connection.json'), 'utf8'));
    const base = new URL(connection.url);
    if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || base.username || base.password ||
        base.pathname !== '/' || base.search || base.hash || connection.environment !== 'demo') throw new Error('Invalid local demo endpoint');
    const token = (process.env.HUB_API_TOKEN ?? await readFile(path.join(directory, 'api-token'), 'utf8')).trim();
    const routes = new Set(['GET /api/v1/state', 'GET /api/v1/config', 'GET /api/v1/devices',
      'PUT /api/v1/config', 'POST /api/v1/commands']);
    ipcMain.handle('hub:request', async (event, route, method = 'GET', body) => {
      const frameUrl = new URL(event.senderFrame.url);
      if (!window || event.sender.id !== window.webContents.id ||
          frameUrl.origin !== base.origin || !routes.has(`${method} ${route}`)) throw new Error('UNAUTHORIZED');
      const encoded = body === undefined ? undefined : JSON.stringify(body);
      if (encoded && Buffer.byteLength(encoded) > 16384) throw new Error('FRAME_TOO_LARGE');
      const response = await fetch(new URL(route, base), { method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: encoded, signal: AbortSignal.timeout(1500), redirect: 'error' });
      const value = await response.json();
      if (!response.ok) throw new Error(value.reason ?? value.error ?? `HTTP_${response.status}`);
      return value;
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    window = new BrowserWindow({ width: 1280, height: 800, minWidth: 360, minHeight: 560,
      backgroundColor: '#0B0E14', title: 'Bridge Control', autoHideMenuBar: false,
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true,
        nodeIntegration: false, sandbox: true, webSecurity: true } });
    window.setMenuBarVisibility(true);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.on('will-attach-webview', event => event.preventDefault());
    window.webContents.openDevTools({ mode: 'detach' });
    await window.loadURL(base.href);
  } catch (error) {
    dialog.showErrorBox('Bridge Control', `Start the demo backend first (npm run demo).\n${error.message}`);
    app.quit();
  }
});
app.on('second-instance', () => { if (window) { window.restore(); window.focus(); } });
app.on('window-all-closed', () => app.quit());