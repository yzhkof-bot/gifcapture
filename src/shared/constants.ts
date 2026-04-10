export const IPC_CHANNELS = {
  CAPTURE_START: 'capture:start',
  CAPTURE_CANCEL: 'capture:cancel',
  SELECTION_DONE: 'selection:done',
  SELECTION_CANCEL: 'selection:cancel',
  SCREENSHOT_DATA: 'screenshot:data',
  OVERLAY_READY: 'overlay:ready',
  ANNOTATION_DATA: 'annotation:data',
  GIF_PREVIEW_DATA: 'gif-preview:data',
  GIF_PREVIEW_SAVE: 'gif-preview:save',
  GIF_PREVIEW_CANCEL: 'gif-preview:cancel',
} as const;

export const DEFAULT_CONFIG = {
  hotkeys: {
    screenshot: 'CommandOrControl+Shift+1',
    gifRecord: 'CommandOrControl+Shift+2',
  },
  output: {
    directory: '',
    copyToClipboard: true,
  },
  gif: {
    fps: 10,
    maxDuration: 30,
    quality: 10,
  },
  annotation: {
    defaultColor: '#ff0000',
    arrowStrokeWidth: 3,
    textFontSize: 16,
  },
} as const;
