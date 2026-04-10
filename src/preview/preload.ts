export {};
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gifpreview', {
  onPreviewData: (callback: (data: any) => void) => {
    ipcRenderer.on('gif-preview:data', (_event: any, data: any) => callback(data));
  },
  onQualityResult: (callback: (data: any) => void) => {
    ipcRenderer.on('gif-preview:quality-result', (_event: any, data: any) => callback(data));
  },
  save: () => {
    ipcRenderer.send('gif-preview:save');
  },
  saveVideo: () => {
    ipcRenderer.send('gif-preview:save-video');
  },
  cancel: () => {
    ipcRenderer.send('gif-preview:cancel');
  },
  changeQuality: (scale: number) => {
    ipcRenderer.send('gif-preview:quality', scale);
  },
});
