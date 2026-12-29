const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bridge', Object.freeze({
  request: (route, method, body) => ipcRenderer.invoke('hub:request', route, method, body),
}));