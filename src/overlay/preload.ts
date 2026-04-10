export {};
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gifcapture', {
  onScreenshotData: (callback: (data: any) => void) => {
    ipcRenderer.on('screenshot:data', (_event: any, data: any) => callback(data));
  },
  sendSelectionDone: (result: any) => {
    ipcRenderer.send('selection:done', result);
  },
  sendSelectionCancel: () => {
    ipcRenderer.send('selection:cancel');
  },
});
