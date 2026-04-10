import { globalShortcut } from 'electron';

export interface HotkeyHandlers {
  onScreenshot: () => void;
  onGifRecord: () => void;
}

export function registerHotkeys(
  config: { screenshot: string; gifRecord: string },
  handlers: HotkeyHandlers
): void {
  const registered1 = globalShortcut.register(config.screenshot, handlers.onScreenshot);
  if (!registered1) {
    console.warn(`Failed to register screenshot hotkey: ${config.screenshot}`);
  }

  const registered2 = globalShortcut.register(config.gifRecord, handlers.onGifRecord);
  if (!registered2) {
    console.warn(`Failed to register GIF record hotkey: ${config.gifRecord}`);
  }
}

export function unregisterAll(): void {
  globalShortcut.unregisterAll();
}
