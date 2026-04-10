import * as path from 'path';
import * as fs from 'fs';
import { BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS } from '../shared/constants';

export interface GifPreviewResult {
  saved: boolean;
}

function countGifFrames(data: Buffer): number {
  const packed = data[10];
  const hasGCT = (packed >> 7) & 1;
  const gctSize = hasGCT ? 3 * Math.pow(2, (packed & 7) + 1) : 0;
  let pos = 13 + gctSize;
  let frames = 0;

  while (pos < data.length) {
    const b = data[pos];
    if (b === 0x3b) break;
    if (b === 0x2c) {
      frames++;
      pos += 9;
      const lp = data[pos];
      pos++;
      if ((lp >> 7) & 1) pos += 3 * Math.pow(2, (lp & 7) + 1);
      pos++;
      while (pos < data.length) {
        const sz = data[pos]; pos++;
        if (sz === 0) break;
        pos += sz;
      }
    } else if (b === 0x21) {
      pos += 2;
      while (pos < data.length) {
        const sz = data[pos]; pos++;
        if (sz === 0) break;
        pos += sz;
      }
    } else {
      pos++;
    }
  }
  return frames;
}

export function showGifPreview(gifPath: string): Promise<GifPreviewResult> {
  return new Promise((resolve) => {
    let resolved = false;

    const data = fs.readFileSync(gifPath);
    const dataUrl = `data:image/gif;base64,${data.toString('base64')}`;
    const frames = countGifFrames(data);

    const win = new BrowserWindow({
      width: 640,
      height: 480,
      minWidth: 320,
      minHeight: 240,
      title: 'GIF Preview',
      backgroundColor: '#1a1a1a',
      webPreferences: {
        preload: path.join(__dirname, '../preview/preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const cleanup = () => {
      ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_SAVE);
      ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_CANCEL);
      if (!win.isDestroyed()) win.close();
    };

    ipcMain.once(IPC_CHANNELS.GIF_PREVIEW_SAVE, () => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve({ saved: true });
    });

    ipcMain.once(IPC_CHANNELS.GIF_PREVIEW_CANCEL, () => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve({ saved: false });
    });

    win.on('closed', () => {
      if (!resolved) {
        resolved = true;
        ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_SAVE);
        ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_CANCEL);
        resolve({ saved: false });
      }
    });

    win.loadFile(path.join(__dirname, '../preview/renderer/index.html'));

    win.webContents.on('did-finish-load', () => {
      win.webContents.send(IPC_CHANNELS.GIF_PREVIEW_DATA, {
        dataUrl,
        fileSize: data.length,
        frames,
      });
    });
  });
}
