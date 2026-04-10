export {};
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gifpreview', {
  onPreviewData: (callback: (data: any) => void) => {
    ipcRenderer.on('gif-preview:data', (_event: any, data: any) => callback(data));
  },
  save: () => {
    ipcRenderer.send('gif-preview:save');
  },
  cancel: () => {
    ipcRenderer.send('gif-preview:cancel');
  },
});
