// Vỏ Electron: nạp bản web tĩnh qua giao thức app:// (nguồn gốc cố định nên dữ liệu IndexedDB được giữ),
// kèm bộ quản lý kết nối tài khoản AI mà bản web thuần không tự làm được.
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Connector } from './connector';
import { ProxyManager } from './proxy';

const ORIGIN = 'app://studio';
let mainWindow: BrowserWindow | null = null;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, codeCache: true } }]);

const webDir = path.join(__dirname, 'web');
const proxy = new ProxyManager({
  dataDir: path.join(app.getPath('userData'), 'ai-proxy'),
  openExternal: (url) => shell.openExternal(url),
});
const connector = new Connector({
  version: app.getVersion(),
  tokensFile: path.join(app.getPath('userData'), 'connector-tokens.json'),
  target: () => proxy.target(),
  accountCount: async () => (await proxy.status()).accounts.length,
  confirm: async (origin) => {
    const win = mainWindow;
    if (!win) return false;
    if (win.isMinimized()) win.restore();
    win.focus();
    const r = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['Cho phép', 'Từ chối'],
      defaultId: 1,
      cancelId: 1,
      title: 'Truyện Studio',
      message: `Cho trang web này dùng tài khoản AI bạn đã đăng nhập?`,
      detail: `${origin}\n\nTrang này sẽ gửi được yêu cầu tra từ / phân tích tới các tài khoản trong app. Chỉ cho phép nếu đây là trang Truyện Studio của bạn.`,
    });
    return r.response === 0;
  },
});

function registerIpc() {
  const on = (name: string, fn: (...args: any[]) => unknown) => ipcMain.handle('ts:' + name, (_e, ...args) => fn(...args));
  on('ai.status', () => proxy.status());
  on('ai.install', () => proxy.install());
  on('ai.start', () => proxy.start());
  on('ai.stop', () => proxy.stop());
  on('ai.login', (provider: string) => proxy.login(String(provider)));
  on('ai.cancelLogin', () => proxy.cancelLogin());
  on('ai.removeAccount', (name: string) => proxy.removeAccount(String(name)));
  on('ai.endpoint', () => ({ baseUrl: connector.baseUrl, apiKey: connector.ownToken }));
  on('ai.choose', async () => {
    const r = await dialog.showOpenDialog(mainWindow!, {
      title: 'Chọn file chương trình CLIProxyAPI',
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'Chương trình', extensions: ['exe'] }] : [],
    });
    return r.canceled || !r.filePaths[0] ? proxy.status() : proxy.setBinary(r.filePaths[0]);
  });
}

async function start() {
  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(webDir, rel));
    if (!file.startsWith(webDir + path.sep)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  registerIpc();
  await connector.start();
  // Chạy sẵn bộ kết nối nếu đã cài, để AI dùng được ngay khi mở app.
  void proxy.status().then((s) => {
    if (s.installed) void proxy.start();
  });

  mainWindow = new BrowserWindow({
    width: 1680,
    height: 980,
    minWidth: 900,
    minHeight: 600,
    title: 'Truyện Studio',
    autoHideMenuBar: true,
    backgroundColor: '#17181a',
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, 'electron-preload.cjs') },
  });
  Menu.setApplicationMenu(null);
  const guard = (contents: Electron.WebContents) => {
    // Cửa sổ tách rời của dockview mở cùng nguồn gốc; link ngoài mở bằng trình duyệt hệ thống.
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith(ORIGIN + '/')) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, title: 'Truyện Studio', backgroundColor: '#17181a' } };
      if (/^https?:/i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (e, url) => {
      if (!url.startsWith(ORIGIN + '/')) e.preventDefault();
    });
    contents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') contents.toggleDevTools();
      if (input.type === 'keyDown' && input.key === 'F5') contents.reload();
    });
  };
  guard(mainWindow.webContents);
  app.on('web-contents-created', (_e, contents) => guard(contents));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  await mainWindow.loadURL(ORIGIN + '/index.html');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() =>
    start().catch((e) => {
      dialog.showErrorBox('Truyện Studio', String(e?.message ?? e));
      app.quit();
    }),
  );
  app.on('window-all-closed', () => app.quit());
  app.on('quit', () => {
    connector.stop();
    void proxy.stop();
  });
}
