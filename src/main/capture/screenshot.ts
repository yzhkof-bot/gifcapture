import { execFile } from 'child_process';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import type { MonitorInfo } from '../../shared/types';

export async function captureScreen(monitor: MonitorInfo): Promise<Buffer> {
  if (process.platform === 'darwin') {
    return captureMacOS(monitor);
  } else {
    return captureWindows(monitor);
  }
}

export async function captureAllScreens(
  monitors: MonitorInfo[]
): Promise<Map<number, Buffer>> {
  const results = new Map<number, Buffer>();
  const captures = monitors.map(async (monitor) => {
    const buffer = await captureScreen(monitor);
    results.set(monitor.id, buffer);
  });
  await Promise.all(captures);
  return results;
}

function captureMacOS(monitor: MonitorInfo): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const tmpFile = path.join(
      os.tmpdir(),
      `gifcapture-${monitor.id}-${Date.now()}.png`
    );
    const { bounds } = monitor;

    // screencapture -x: no sound, -R: region, -t png
    execFile(
      'screencapture',
      [
        '-x',
        '-R',
        `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`,
        '-t',
        'png',
        tmpFile,
      ],
      (error) => {
        if (error) {
          reject(new Error(`screencapture failed: ${error.message}`));
          return;
        }
        try {
          const buffer = fs.readFileSync(tmpFile);
          fs.unlinkSync(tmpFile);
          resolve(buffer);
        } catch (e) {
          reject(e);
        }
      }
    );
  });
}

async function captureWindows(monitor: MonitorInfo): Promise<Buffer> {
  // screenshot-desktop returns full screen buffers
  // We import dynamically to avoid issues on macOS
  const screenshotDesktop = require('screenshot-desktop') as typeof import('screenshot-desktop');
  const displays = await screenshotDesktop.listDisplays();

  // Find the matching display by index (screenshot-desktop uses indices)
  const displayIndex = displays.findIndex(
    (d: { id: number }) => d.id === monitor.id
  );
  const idx = displayIndex >= 0 ? displayIndex : 0;

  const buffer = await screenshotDesktop({ screen: displays[idx].id });
  return buffer;
}
