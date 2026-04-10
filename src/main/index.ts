import { app } from 'electron';
import { GifCaptureApp } from './app';

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  let gifCaptureApp: GifCaptureApp;

  app.whenReady().then(() => {
    // Hide from dock on macOS (menu bar app only)
    if (process.platform === 'darwin') {
      app.dock.hide();
    }

    gifCaptureApp = new GifCaptureApp();
    gifCaptureApp.initialize();
  });

  // Keep running when all windows are closed (tray app)
  app.on('window-all-closed', () => {
    // Do not quit - we are a tray app
  });

  app.on('will-quit', () => {
    gifCaptureApp?.cleanup();
  });
}
