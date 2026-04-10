import * as fs from 'fs';
import sharp from 'sharp';
import { Notification } from 'electron';
import { createTray, updateTrayMenu } from './tray';
import { registerHotkeys, unregisterAll } from './hotkeys';
import { loadConfig } from './util/config';
import { getAllMonitors } from './display/monitor';
import { captureAllScreens } from './capture/screenshot';
import { createOverlayWindows } from '../overlay/main';
import { GifRecorder } from './capture/gif-recorder';
import { applyAnnotations } from './annotation/renderer';
import { copyImageToClipboard, copyGifToClipboard } from './output/clipboard';
import { getOutputPath, getTempRecordingPath } from './output/filesystem';
import { showGifPreview } from '../preview/main';
import type { CaptureMode, CaptureResult, MonitorInfo } from '../shared/types';

export class GifCaptureApp {
  private gifRecorder: GifRecorder;
  private config = loadConfig();
  private capturing = false;

  constructor() {
    this.gifRecorder = new GifRecorder();
  }

  initialize(): void {
    createTray({
      onScreenshot: () => this.startCapture('screenshot'),
      onGifRecord: () => this.toggleGifRecording(),
      onStopRecording: () => this.stopGifRecording(),
    });

    registerHotkeys(this.config.hotkeys, {
      onScreenshot: () => this.startCapture('screenshot'),
      onGifRecord: () => this.toggleGifRecording(),
    });

    console.log('GifCapture initialized. Hotkeys:');
    console.log(`  Screenshot: ${this.config.hotkeys.screenshot}`);
    console.log(`  GIF Record: ${this.config.hotkeys.gifRecord}`);
  }

  async startCapture(mode: CaptureMode): Promise<void> {
    if (this.capturing) return;
    this.capturing = true;

    try {
      // 1. Get all monitors
      const monitors = getAllMonitors();

      // 2. Capture full screenshots of all monitors
      const screenshots = await captureAllScreens(monitors);

      // 3. Show overlay and wait for selection
      const result = await createOverlayWindows(monitors, screenshots, mode);

      if (!result) {
        // User cancelled
        this.capturing = false;
        return;
      }

      if (mode === 'screenshot') {
        await this.processScreenshot(result, screenshots);
      } else {
        await this.startGifRecording(result, monitors);
      }
    } catch (err) {
      console.error('Capture failed:', err);
      new Notification({
        title: 'GifCapture Error',
        body: `Capture failed: ${(err as Error).message}`,
      }).show();
    } finally {
      this.capturing = false;
    }
  }

  private async processScreenshot(
    result: CaptureResult,
    screenshots: Map<number, Buffer>
  ): Promise<void> {
    const screenshotBuffer = screenshots.get(result.monitorId);
    if (!screenshotBuffer) {
      throw new Error(`No screenshot for monitor ${result.monitorId}`);
    }

    // Crop to the selected region
    let cropped = await sharp(screenshotBuffer)
      .extract({
        left: result.region.x,
        top: result.region.y,
        width: result.region.width,
        height: result.region.height,
      })
      .png()
      .toBuffer();

    // Apply annotations if any
    if (result.annotations.length > 0) {
      cropped = await applyAnnotations(
        cropped,
        result.region.width,
        result.region.height,
        result.annotations
      );
    }

    // Save to file
    const outputPath = getOutputPath('screenshot', this.config.output.directory);
    fs.writeFileSync(outputPath, cropped);

    // Copy to clipboard
    if (this.config.output.copyToClipboard) {
      copyImageToClipboard(cropped);
    }

    new Notification({
      title: 'Screenshot Saved',
      body: outputPath,
    }).show();
  }

  private async startGifRecording(
    result: CaptureResult,
    monitors: MonitorInfo[]
  ): Promise<void> {
    const outputPath = getTempRecordingPath('mp4');

    // Find screen index (position in the monitors array)
    const screenIndex = monitors.findIndex((m) => m.id === result.monitorId);

    updateTrayMenu(true);

    await this.gifRecorder.startRecording(
      result.region,
      {
        fps: this.config.gif.fps,
        maxDuration: this.config.gif.maxDuration,
        quality: this.config.gif.quality,
        outputPath,
      },
      Math.max(0, screenIndex)
    );
  }

  private async toggleGifRecording(): Promise<void> {
    if (this.gifRecorder.isRecording) {
      await this.stopGifRecording();
    } else {
      await this.startCapture('gif');
    }
  }

  private async stopGifRecording(): Promise<void> {
    const tempVideoPath = await this.gifRecorder.stopRecording();
    updateTrayMenu(false);

    const gifOutputPath = getOutputPath('gif', this.config.output.directory);
    const result = await showGifPreview(tempVideoPath, {
      gifOutputPath,
      fps: this.config.gif.fps,
      quality: this.config.gif.quality,
    });

    if (result.action === 'save-gif') {
      if (this.config.output.copyToClipboard) {
        copyGifToClipboard(result.outputPath);
      }
      new Notification({
        title: 'GIF Saved',
        body: result.outputPath,
      }).show();
    } else if (result.action === 'save-video') {
      new Notification({
        title: 'Video Saved',
        body: result.outputPath,
      }).show();
    }
  }

  cleanup(): void {
    unregisterAll();
  }
}
