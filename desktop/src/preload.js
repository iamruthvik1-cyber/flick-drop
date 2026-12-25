const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('flickAPI', {
  getInfo: () => ipcRenderer.invoke('get-info'),
  openFile: (filePath) => ipcRenderer.invoke('open-file', filePath),
  revealFile: (filePath) => ipcRenderer.invoke('reveal-file', filePath),
  openSaveDir: () => ipcRenderer.invoke('open-save-dir'),
  closeOverlay: () => ipcRenderer.invoke('close-overlay'),
  triggerTestFlick: () => ipcRenderer.invoke('test-flick'),
  onItemReceived: (cb) => ipcRenderer.on('item-received', (_, data) => cb(data)),
  onClientCount: (cb) => ipcRenderer.on('client-count', (_, count) => cb(count)),
  onOverlayShow: (cb) => ipcRenderer.on('overlay-show', (_, data) => cb(data))
});
