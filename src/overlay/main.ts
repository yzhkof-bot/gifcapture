import * as path from 'path';
import { BrowserWindow, ipcMain } from 'electron';
import type { MonitorInfo, CaptureMode, CaptureResult } from '../shared/types';
import { IPC_CHANNELS } from '../shared/constants';

export function createOverlayWindows(
  monitors: MonitorInfo[],
  screenshots: Map<number, Buffer>,
  mode: CaptureMode
): Promise<CaptureResult | null> {
  return new Promise((resolve) => {
    const windows: BrowserWindow[] = [];
    let resolved = false;

    const cleanup = () => {
      ipcMain.removeAllListeners(IPC_CHANNELS.SELECTION_DONE);
      ipcMain.removeAllListeners(IPC_CHANNELS.SELECTION_CANCEL);
      windows.forEach((w) => {
        if (!w.isDestroyed()) w.close();
      });
    };

    // Listen for selection result
    ipcMain.once(IPC_CHANNELS.SELECTION_DONE, (_event, result: CaptureResult) => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve(result);
    });

    ipcMain.once(IPC_CHANNELS.SELECTION_CANCEL, () => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve(null);
    });

    for (const monitor of monitors) {
      const { bounds } = monitor;
      const screenshotBuffer = screenshots.get(monitor.id);
      if (!screenshotBuffer) continue;

      const win = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        enableLargerThanScreen: true,
        webPreferences: {
          preload: path.join(__dirname, '../overlay/preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
        },
      });

      // Set above everything on macOS
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setVisibleOnAllWorkspaces(true);

      // Convert screenshot to data URL for the renderer
      const dataUrl = `data:image/png;base64,${screenshotBuffer.toString('base64')}`;

      win.loadFile(
        path.join(__dirname, '../overlay/renderer/index.html')
      );

      win.webContents.on('did-finish-load', () => {
        win.webContents.send(IPC_CHANNELS.SCREENSHOT_DATA, {
          screenshotDataUrl: dataUrl,
          monitorId: monitor.id,
          scaleFactor: monitor.scaleFactor,
          mode,
        });
      });

      // Close on Escape
      win.webContents.on('before-input-event', (_event, input) => {
        if (input.key === 'Escape') {
          if (!resolved) {
            resolved = true;
            cleanup();
            resolve(null);
          }
        }
      });

      windows.push(win);
    }
  });
}
