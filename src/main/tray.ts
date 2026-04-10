import { Tray, Menu, nativeImage, app } from 'electron';
import * as path from 'path';

export interface TrayHandlers {
  onScreenshot: () => void;
  onGifRecord: () => void;
  onStopRecording: () => void;
}

let tray: Tray | null = null;
let handlers: TrayHandlers;

export function createTray(h: TrayHandlers): Tray {
  handlers = h;
  const iconPath =
    process.platform === 'darwin'
      ? path.join(__dirname, '../../assets/tray-iconTemplate.png')
      : path.join(__dirname, '../../assets/tray-icon.ico');

  // Use a simple 16x16 placeholder icon if assets don't exist
  tray = new Tray(createPlaceholderIcon());

  updateTrayMenu(false);
  tray.setToolTip('GifCapture');

  return tray;
}

export function updateTrayMenu(isRecording: boolean): void {
  if (!tray) return;

  const menuItems = isRecording
    ? [
        {
          label: '⏹ Stop Recording',
          click: handlers.onStopRecording,
        },
        { type: 'separator' as const },
        { label: 'Quit', click: () => app.quit() },
      ]
    : [
        {
          label: 'Screenshot Region',
          accelerator: 'CommandOrControl+Shift+1',
          click: handlers.onScreenshot,
        },
        {
          label: 'Record GIF',
          accelerator: 'CommandOrControl+Shift+2',
          click: handlers.onGifRecord,
        },
        { type: 'separator' as const },
        { label: 'Quit', click: () => app.quit() },
      ];

  const contextMenu = Menu.buildFromTemplate(menuItems);
  tray.setContextMenu(contextMenu);

  // Update icon to indicate recording state
  if (isRecording) {
    tray.setImage(createRecordingIcon());
  } else {
    tray.setImage(createPlaceholderIcon());
  }
}

function createPlaceholderIcon(): Electron.NativeImage {
  // Create a simple 16x16 tray icon programmatically
  const size = 16;
  const canvas = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = x - size / 2;
      const dy = y - size / 2;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < size / 2 - 1) {
        // White circle
        canvas[i] = 255;     // R
        canvas[i + 1] = 255; // G
        canvas[i + 2] = 255; // B
        canvas[i + 3] = 220; // A
      } else if (dist < size / 2) {
        // Border
        canvas[i] = 128;
        canvas[i + 1] = 128;
        canvas[i + 2] = 128;
        canvas[i + 3] = 255;
      }
    }
  }

  return nativeImage.createFromBuffer(canvas, {
    width: size,
    height: size,
  });
}

function createRecordingIcon(): Electron.NativeImage {
  const size = 16;
  const canvas = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = x - size / 2;
      const dy = y - size / 2;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < size / 2 - 1) {
        // Red circle for recording
        canvas[i] = 255;     // R
        canvas[i + 1] = 60;  // G
        canvas[i + 2] = 60;  // B
        canvas[i + 3] = 255; // A
      }
    }
  }

  return nativeImage.createFromBuffer(canvas, {
    width: size,
    height: size,
  });
}
