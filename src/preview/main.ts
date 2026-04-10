import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { BrowserWindow, ipcMain } from 'electron';
import { execFile } from 'child_process';
import { pathToFileURL } from 'url';
import { IPC_CHANNELS } from '../shared/constants';
import { replaceExtension } from '../main/output/filesystem';

export interface GifPreviewResult {
  action: 'save-gif' | 'save-video' | 'cancel';
  outputPath: string;
}

interface GifPreviewOptions {
  gifOutputPath: string;
  fps: number;
  quality: number;
}

interface GifEstimate {
  path: string;
  fileSize: number;
  frames: number;
  width: number;
  height: number;
}

function makePreviewData(
  videoPath: string,
  exportScale: number,
  estimate: GifEstimate | null,
  estimatingGif: boolean
) {
  const videoStat = fs.statSync(videoPath);
  return {
    mediaUrl: pathToFileURL(videoPath).toString(),
    videoSize: videoStat.size,
    exportScale,
    estimatingGif,
    estimatedGifSize: estimate?.fileSize ?? null,
    estimatedGifFrames: estimate?.frames ?? null,
    estimatedGifWidth: estimate?.width ?? null,
    estimatedGifHeight: estimate?.height ?? null,
  };
}

function ffmpegToGif(
  inputPath: string,
  outputPath: string,
  fps: number,
  scale: number,
  quality: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const filters = [`fps=${fps}`];
    if (scale < 1) {
      filters.push(`scale=iw*${scale}:ih*${scale}:flags=lanczos`);
    }

    const filterComplex =
      `[0:v]${filters.join(',')},split[s0][s1];` +
      `[s0]palettegen=max_colors=${getMaxColors(quality)}:stats_mode=diff[p];` +
      `[s1][p]paletteuse=dither=bayer`;

    execFile('ffmpeg', [
      '-y',
      '-i', inputPath,
      '-filter_complex', filterComplex,
      '-an',
      '-loop', '0',
      outputPath,
    ], (err) => {
      if (err) reject(err); else resolve();
    });
  });
}

function getMaxColors(quality: number): number {
  if (quality <= 5) return 256;
  if (quality <= 10) return 192;
  if (quality <= 20) return 128;
  return 96;
}

function readGifEstimate(gifPath: string): GifEstimate {
  const data = fs.readFileSync(gifPath);
  const width = data.readUInt16LE(6);
  const height = data.readUInt16LE(8);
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
      const lp = data[pos]; pos++;
      if ((lp >> 7) & 1) pos += 3 * Math.pow(2, (lp & 7) + 1);
      pos++;
      while (pos < data.length) {
        const sz = data[pos];
        pos++;
        if (sz === 0) break;
        pos += sz;
      }
    } else if (b === 0x21) {
      pos += 2;
      while (pos < data.length) {
        const sz = data[pos];
        pos++;
        if (sz === 0) break;
        pos += sz;
      }
    } else {
      pos++;
    }
  }

  return {
    path: gifPath,
    fileSize: data.length,
    frames,
    width,
    height,
  };
}

export function showGifPreview(
  videoPath: string,
  options: GifPreviewOptions
): Promise<GifPreviewResult> {
  return new Promise((resolve) => {
    let resolved = false;
    let exportScale = 1;
    let estimateRequestId = 0;
    const finalGifPath = options.gifOutputPath;
    const finalMp4Path = replaceExtension(finalGifPath, 'mp4');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gifcapture-preview-'));
    const estimateCache = new Map<string, GifEstimate>();
    const estimateJobs = new Map<string, Promise<GifEstimate>>();

    const win = new BrowserWindow({
      width: 700,
      height: 520,
      minWidth: 400,
      minHeight: 300,
      title: 'Recording Preview',
      backgroundColor: '#1a1a1a',
      webPreferences: {
        preload: path.join(__dirname, '../preview/preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const cleanupListeners = () => {
      ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_SAVE);
      ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_SAVE_VIDEO);
      ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_CANCEL);
      ipcMain.removeAllListeners(IPC_CHANNELS.GIF_PREVIEW_QUALITY);
    };

    const cleanupTmp = () => {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    };

    const cleanupSourceVideo = () => {
      try { fs.unlinkSync(videoPath); } catch {}
    };

    const cleanup = () => {
      cleanupListeners();
      if (!win.isDestroyed()) win.close();
    };

    const getScaleKey = (scale: number) => String(scale);

    const sendPreviewUpdate = (
      channel: typeof IPC_CHANNELS.GIF_PREVIEW_DATA | typeof IPC_CHANNELS.GIF_PREVIEW_QUALITY_RESULT,
      scale: number,
      estimatingGif: boolean,
      extra: Record<string, unknown> = {}
    ) => {
      if (win.isDestroyed()) return;
      const payload = {
        ...makePreviewData(
          videoPath,
          scale,
          estimateCache.get(getScaleKey(scale)) || null,
          estimatingGif
        ),
        ...extra,
      };
      win.webContents.send(channel, payload);
    };

    const getOrCreateEstimate = async (scale: number): Promise<GifEstimate> => {
      const key = getScaleKey(scale);
      const cached = estimateCache.get(key);
      if (cached && fs.existsSync(cached.path)) {
        return cached;
      }

      const running = estimateJobs.get(key);
      if (running) {
        return running;
      }

      const estimatePath = path.join(tmpDir, `estimate_${key.replace('.', '_')}.gif`);
      const job = (async () => {
        await ffmpegToGif(videoPath, estimatePath, options.fps, scale, options.quality);
        const estimate = readGifEstimate(estimatePath);
        estimateCache.set(key, estimate);
        return estimate;
      })();

      estimateJobs.set(key, job);
      try {
        return await job;
      } finally {
        estimateJobs.delete(key);
      }
    };

    const refreshEstimate = async (scale: number) => {
      const requestId = ++estimateRequestId;
      sendPreviewUpdate(IPC_CHANNELS.GIF_PREVIEW_QUALITY_RESULT, scale, true);

      try {
        await getOrCreateEstimate(scale);
        if (resolved || win.isDestroyed() || requestId !== estimateRequestId || scale !== exportScale) {
          return;
        }
        sendPreviewUpdate(IPC_CHANNELS.GIF_PREVIEW_QUALITY_RESULT, scale, false);
      } catch (err) {
        if (resolved || win.isDestroyed() || requestId !== estimateRequestId || scale !== exportScale) {
          return;
        }
        sendPreviewUpdate(IPC_CHANNELS.GIF_PREVIEW_QUALITY_RESULT, scale, false, {
          error: `GIF estimate failed: ${(err as Error).message}`,
          errorTarget: 'gif',
        });
      }
    };

    // Save GIF
    ipcMain.on(IPC_CHANNELS.GIF_PREVIEW_SAVE, async () => {
      if (resolved) return;

      try {
        const estimate = await getOrCreateEstimate(exportScale);
        fs.copyFileSync(estimate.path, finalGifPath);
        resolved = true;
        cleanup();
        cleanupTmp();
        cleanupSourceVideo();
        resolve({ action: 'save-gif', outputPath: finalGifPath });
      } catch (err) {
        try { fs.unlinkSync(finalGifPath); } catch {}
        sendPreviewUpdate(IPC_CHANNELS.GIF_PREVIEW_QUALITY_RESULT, exportScale, false, {
          error: `GIF export failed: ${(err as Error).message}`,
          errorTarget: 'gif',
        });
      }
    });

    // Save as MP4
    ipcMain.on(IPC_CHANNELS.GIF_PREVIEW_SAVE_VIDEO, () => {
      if (resolved) return;

      try {
        fs.copyFileSync(videoPath, finalMp4Path);
        resolved = true;
        cleanup();
        cleanupTmp();
        cleanupSourceVideo();
        resolve({ action: 'save-video', outputPath: finalMp4Path });
      } catch (err) {
        sendPreviewUpdate(IPC_CHANNELS.GIF_PREVIEW_QUALITY_RESULT, exportScale, false, {
          error: `MP4 save failed: ${(err as Error).message}`,
          errorTarget: 'video',
        });
      }
    });

    // Cancel
    ipcMain.on(IPC_CHANNELS.GIF_PREVIEW_CANCEL, () => {
      if (resolved) return;
      resolved = true;
      cleanup();
      cleanupTmp();
      cleanupSourceVideo();
      resolve({ action: 'cancel', outputPath: finalGifPath });
    });

    // Quality change
    ipcMain.on(IPC_CHANNELS.GIF_PREVIEW_QUALITY, (_event, scale: number) => {
      if (resolved || win.isDestroyed()) return;
      exportScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
      void refreshEstimate(exportScale);
    });

    // Window closed
    win.on('closed', () => {
      if (!resolved) {
        resolved = true;
        cleanupListeners();
        cleanupTmp();
        cleanupSourceVideo();
        resolve({ action: 'cancel', outputPath: finalGifPath });
      }
    });

    win.loadFile(path.join(__dirname, '../preview/renderer/index.html'));

    win.webContents.on('did-finish-load', () => {
      sendPreviewUpdate(IPC_CHANNELS.GIF_PREVIEW_DATA, exportScale, true);
      void refreshEstimate(exportScale);
    });
  });
}
