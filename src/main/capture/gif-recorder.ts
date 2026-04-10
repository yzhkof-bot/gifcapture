import { spawn, execFile, ChildProcess } from 'child_process';
import type { Region, GifOptions } from '../../shared/types';

const FORCE_STOP_TIMEOUT_MS = 5 * 60 * 1000;

export class GifRecorder {
  private ffmpegProcess: ChildProcess | null = null;
  private recording = false;
  private outputPath = '';

  get isRecording(): boolean {
    return this.recording;
  }

  async startRecording(
    region: Region,
    options: GifOptions,
    screenIndex: number = 0
  ): Promise<void> {
    this.recording = true;
    this.outputPath = options.outputPath;

    const fps = options.fps || 10;
    // Record to H.264 MP4 first. Exporting GIF later is much more reliable
    // than trying to encode a long full-resolution GIF while capturing.
    const ffmpegArgs = await this.buildFfmpegArgs(region, fps, screenIndex);
    this.ffmpegProcess = spawn('ffmpeg', ffmpegArgs);

    this.ffmpegProcess.stderr!.on('data', (_data: Buffer) => {
      // ffmpeg outputs progress info to stderr
    });

    // Auto-stop after maxDuration
    if (options.maxDuration > 0) {
      setTimeout(() => {
        if (this.recording) {
          this.stopRecording();
        }
      }, options.maxDuration * 1000);
    }
  }

  stopRecording(): Promise<string> {
    return new Promise((resolve) => {
      if (!this.recording) {
        resolve(this.outputPath);
        return;
      }

      this.recording = false;

      if (this.ffmpegProcess) {
        const forceKillTimer = setTimeout(() => {
          if (this.ffmpegProcess) {
            this.ffmpegProcess.kill('SIGKILL');
          }
        }, FORCE_STOP_TIMEOUT_MS);

        this.ffmpegProcess.stdin?.write('q');
        this.ffmpegProcess.once('close', () => {
          clearTimeout(forceKillTimer);
          this.ffmpegProcess = null;
          resolve(this.outputPath);
        });
      } else {
        resolve(this.outputPath);
      }
    });
  }

  private async buildFfmpegArgs(
    region: Region,
    fps: number,
    screenIndex: number
  ): Promise<string[]> {
    if (process.platform === 'darwin') {
      const deviceIndex = await this.findMacScreenDevice(screenIndex);
      return [
        '-y',
        '-f', 'avfoundation',
        '-capture_cursor', '1',
        '-i', `${deviceIndex}:none`,
        '-vf', `crop=${region.width}:${region.height}:${region.x}:${region.y},fps=${fps}`,
        '-an',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        this.outputPath,
      ];
    } else {
      return [
        '-y',
        '-f', 'gdigrab',
        '-framerate', String(fps),
        '-offset_x', String(region.x),
        '-offset_y', String(region.y),
        '-video_size', `${region.width}x${region.height}`,
        '-i', 'desktop',
        '-vf', `fps=${fps}`,
        '-an',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        this.outputPath,
      ];
    }
  }

  private findMacScreenDevice(screenIndex: number): Promise<number> {
    return new Promise((resolve) => {
      execFile(
        'ffmpeg',
        ['-f', 'avfoundation', '-list_devices', 'true', '-i', ''],
        (error, _stdout, stderr) => {
          const output = stderr || '';
          const lines = output.split('\n');
          const screenDevices: number[] = [];

          for (const line of lines) {
            const match = line.match(/\[(\d+)\]\s+Capture screen \d+/);
            if (match) {
              screenDevices.push(parseInt(match[1], 10));
            }
          }

          if (screenDevices.length > screenIndex) {
            resolve(screenDevices[screenIndex]);
          } else if (screenDevices.length > 0) {
            resolve(screenDevices[0]);
          } else {
            resolve(screenIndex + 2);
          }
        }
      );
    });
  }
}
