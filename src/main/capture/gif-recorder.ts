import { spawn, execFile, ChildProcess } from 'child_process';
import * as fs from 'fs';
import type { Region, GifOptions } from '../../shared/types';
import GifEncoder from 'gif-encoder-2';

export class GifRecorder {
  private ffmpegProcess: ChildProcess | null = null;
  private encoder: InstanceType<typeof GifEncoder> | null = null;
  private recording = false;
  private outputPath = '';
  private frameWidth = 0;
  private frameHeight = 0;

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
    this.frameWidth = region.width;
    this.frameHeight = region.height;

    const fps = options.fps || 10;

    // Setup GIF encoder
    this.encoder = new GifEncoder(region.width, region.height, 'neuquant');
    this.encoder.setDelay(Math.round(1000 / fps));
    this.encoder.setQuality(options.quality || 10);
    this.encoder.setRepeat(0);

    const writeStream = fs.createWriteStream(options.outputPath);
    this.encoder.createReadStream().pipe(writeStream);
    this.encoder.start();

    // Start ffmpeg capture
    const ffmpegArgs = await this.buildFfmpegArgs(region, fps, screenIndex);
    this.ffmpegProcess = spawn('ffmpeg', ffmpegArgs);

    const bytesPerFrame = region.width * region.height * 4; // RGBA
    let accumulated = Buffer.alloc(0);

    this.ffmpegProcess.stdout!.on('data', (chunk: Buffer) => {
      if (!this.recording || !this.encoder) return;

      accumulated = Buffer.concat([accumulated, chunk]);

      while (accumulated.length >= bytesPerFrame) {
        const frame = accumulated.subarray(0, bytesPerFrame);
        accumulated = accumulated.subarray(bytesPerFrame);
        this.encoder.addFrame(frame);
      }
    });

    this.ffmpegProcess.stderr!.on('data', (_data: Buffer) => {
      // ffmpeg outputs progress info to stderr, ignore unless debugging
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

      // Gracefully stop ffmpeg
      if (this.ffmpegProcess) {
        this.ffmpegProcess.stdin!.write('q');
        this.ffmpegProcess.on('close', () => {
          if (this.encoder) {
            this.encoder.finish();
          }
          // Give a small delay for the write stream to flush
          setTimeout(() => resolve(this.outputPath), 200);
        });

        // Force kill if ffmpeg doesn't exit in 3s
        setTimeout(() => {
          if (this.ffmpegProcess) {
            this.ffmpegProcess.kill('SIGKILL');
          }
        }, 3000);
      } else {
        if (this.encoder) {
          this.encoder.finish();
        }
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
      // Find the correct avfoundation device index for this screen
      const deviceIndex = await this.findMacScreenDevice(screenIndex);
      // avfoundation ignores -framerate for screen capture on modern macOS,
      // so we MUST use the fps filter to control output frame rate.
      const vf = `crop=${region.width}:${region.height}:${region.x}:${region.y},fps=${fps}`;
      return [
        '-f', 'avfoundation',
        '-capture_cursor', '1',
        '-i', `${deviceIndex}:none`,
        '-vf', vf,
        '-f', 'rawvideo',
        '-pix_fmt', 'rgba',
        '-an',
        'pipe:1',
      ];
    } else {
      return [
        '-f', 'gdigrab',
        '-framerate', String(fps),
        '-offset_x', String(region.x),
        '-offset_y', String(region.y),
        '-video_size', `${region.width}x${region.height}`,
        '-i', 'desktop',
        '-vf', `fps=${fps}`,
        '-f', 'rawvideo',
        '-pix_fmt', 'rgba',
        '-an',
        'pipe:1',
      ];
    }
  }

  /**
   * Parse ffmpeg -list_devices output to find "Capture screen N" device indices.
   * Returns the avfoundation device index for the given screen number.
   */
  private findMacScreenDevice(screenIndex: number): Promise<number> {
    return new Promise((resolve) => {
      execFile(
        'ffmpeg',
        ['-f', 'avfoundation', '-list_devices', 'true', '-i', ''],
        (error, _stdout, stderr) => {
          // ffmpeg outputs device list to stderr
          const output = stderr || '';
          const lines = output.split('\n');
          const screenDevices: number[] = [];

          for (const line of lines) {
            // Match lines like: [AVFoundation indev @ 0x...] [4] Capture screen 0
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
            // Fallback: assume screen devices start at index 2
            // (common: 0=camera, 1=desk view, 2+=screens)
            resolve(screenIndex + 2);
          }
        }
      );
    });
  }
}
