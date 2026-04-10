import * as path from 'path';
import * as fs from 'fs';
import type { CaptureMode } from '../../shared/types';

export function getOutputPath(mode: CaptureMode, outputDir: string): string {
  const ext = mode === 'screenshot' ? 'png' : 'gif';
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
  const filename = `gifcapture_${timestamp}.${ext}`;

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  return path.join(outputDir, filename);
}
