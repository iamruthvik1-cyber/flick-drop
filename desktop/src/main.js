const { app, BrowserWindow, ipcMain, shell, screen } = require('electron');
const path = require('path');
const QRCode = require('qrcode');
const { startServer } = require('./server');

let mainWindow = null;
let overlayWindow = null;
let serverHandle = null;
const recentItems = [];

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 460,
    height: 640,
    minWidth: 400,
    minHeight: 540,
    titleBarStyle: 'hiddenInset',
    vibrancy: 'under-window',
    visualEffectState: 'active',
    backgroundColor: '#0b0d14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

function createOverlayWindow() {
  const display = screen.getPrimaryDisplay();
  const { width, height, x, y } = display.workArea;
  const overlayW = 400;
  const overlayH = 340;

  overlayWindow = new BrowserWindow({
    width: overlayW,
    height: overlayH,
    x: x + width - overlayW - 18,
    y: y + Math.round((height - overlayH) / 2),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
}

function showOverlayWithItem(item) {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    createOverlayWindow();
  }
  const display = screen.getPrimaryDisplay();
  const { width, height, x, y } = display.workArea;
  const overlayW = 400;
  const overlayH = item.kind === 'video' || item.kind === 'handoff' ? 360 : 280;

  const posX = item.edge === 'left' ? x + 18 : x + width - overlayW - 18;
  const posY = item.edge === 'top' ? y + 18 : y + Math.round((height - overlayH) / 2);

  overlayWindow.setBounds({ x: posX, y: posY, width: overlayW, height: overlayH });
  overlayWindow.showInactive();
  overlayWindow.webContents.send('overlay-show', item);
}

app.whenReady().then(() => {
  createMainWindow();
  createOverlayWindow();

  serverHandle = startServer({
    onReceiveItem: (item) => {
      recentItems.unshift(item);
      if (recentItems.length > 30) recentItems.pop();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('item-received', item);
      }
      showOverlayWithItem(item);
    },
    onClientCount: (count) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('client-count', count);
      }
    }
  });

  ipcMain.handle('get-info', async () => {
    const ips = serverHandle.getLocalIPs();
    const primaryIp = ips[0] || '127.0.0.1';
    const pairUrl = `http://${primaryIp}:${serverHandle.port}`;
    const qrDataUrl = await QRCode.toDataURL(pairUrl, {
      margin: 1,
      width: 180,
      color: { dark: '#f8fafc', light: '#00000000' }
    });
    return {
      hostName: serverHandle.hostName,
      ips,
      port: serverHandle.port,
      pairUrl,
      qrDataUrl,
      saveDir: serverHandle.saveDir,
      recentItems
    };
  });

  ipcMain.handle('open-file', (_, filePath) => shell.openPath(filePath));
  ipcMain.handle('reveal-file', (_, filePath) => shell.showItemInFolder(filePath));
  ipcMain.handle('open-save-dir', () => shell.openPath(serverHandle.saveDir));
  ipcMain.handle('close-overlay', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.hide();
  });
  ipcMain.handle('test-flick', () => {
    showOverlayWithItem({
      id: `demo-${Date.now()}`,
      kind: 'handoff',
      title: 'Test Flick Animation',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      currentTime: 5,
      playing: true,
      edge: 'right',
      deviceName: 'Mac Preview',
      receivedAt: Date.now()
    });
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (serverHandle) serverHandle.close();
  if (process.platform !== 'darwin') app.quit();
});
