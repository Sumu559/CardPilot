const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  listDrives: () => ipcRenderer.invoke('list-drives'),
  setKind: (key, name, kind) => ipcRenderer.invoke('set-kind', { key, name, kind }),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (settings) => ipcRenderer.invoke('set-settings', settings),
  resetSettings: () => ipcRenderer.invoke('reset-settings'),
  chooseFiles: () => ipcRenderer.invoke('choose-files'),
  importFiles: (args) => ipcRenderer.invoke('import-files', args),
  importUrl: (args) => ipcRenderer.invoke('import-url', args),
  onLog: (callback) => ipcRenderer.on('log', (_, entry) => callback(entry)),
  onDone: (callback) => ipcRenderer.on('done', () => callback()),
});
