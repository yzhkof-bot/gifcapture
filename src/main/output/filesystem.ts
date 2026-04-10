import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import type { CaptureMode } from '../../shared/types';

export function getOutputPath(mode: CaptureMode, outputDir: string): string {
  const ext = mode === 'screenshot' ? 'png' : 'gif';
  const filename = `gifcapture_${getTimestamp()}.${ext}`;

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  return path.join(outputDir, filename);
}

export function getTempRecordingPath(ext: string): string {
  const tempDir = path.join(os.tmpdir(), 'gifcapture-recordings');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const normalizedExt = ext.startsWith('.') ? ext.slice(1) : ext;
  return path.join(tempDir, `gifcapture_${getTimestamp()}.${normalizedExt}`);
}

export function replaceExtension(filePath: string, ext: string): string {
  const normalizedExt = ext.startsWith('.') ? ext : `.${ext}`;
  return filePath.replace(/\.[^.]+$/, normalizedExt);
}

function getTimestamp(): string {
  return new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
}
