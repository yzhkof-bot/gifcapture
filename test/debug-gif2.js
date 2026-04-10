const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');
const { spawn, execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(os.tmpdir(), 'gifcapture-debug2');

function log(msg) { console.log(`[DBG] ${msg}`); }

async function findScreenDevice() {
  return new Promise((resolve) => {
    execFile('ffmpeg', ['-f', 'avfoundation', '-list_devices', 'true', '-i', ''],
      (_err, _stdout, stderr) => {
        const lines = (stderr || '').split('\n');
        for (const line of lines) {
          const match = line.match(/\[(\d+)\]\s+Capture screen 0/);
          if (match) { resolve(parseInt(match[1], 10)); return; }
        }
        resolve(4);
      });
  });
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  // Replicate exactly what GifRecorder does, but with logging
  const deviceIndex = await findScreenDevice();
  const region = { x: 0, y: 0, width: 200, height: 150 };
  const fps = 10;

  const vf = `crop=${region.width}:${region.height}:${region.x}:${region.y},fps=${fps}`;
  const ffmpegArgs = [
    '-f', 'avfoundation',
    '-capture_cursor', '1',
    '-i', `${deviceIndex}:none`,
    '-vf', vf,
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-an',
    'pipe:1',
  ];

  log(`ffmpeg args: ffmpeg ${ffmpegArgs.join(' ')}`);

  const GifEncoder = require('gif-encoder-2');
  const gifPath = path.join(OUTPUT_DIR, 'debug.gif');

  const encoder = new GifEncoder(region.width, region.height, 'neuquant');
  encoder.setDelay(Math.round(1000 / fps));
  encoder.setQuality(20);
  encoder.setRepeat(0);

  const writeStream = fs.createWriteStream(gifPath);
  encoder.createReadStream().pipe(writeStream);
  encoder.start();

  const ffmpeg = spawn('ffmpeg', ffmpegArgs);

  const bytesPerFrame = region.width * region.height * 4;
  let accumulated = Buffer.alloc(0);
  let frameCount = 0;
  let totalBytes = 0;

  ffmpeg.stdout.on('data', (chunk) => {
    totalBytes += chunk.length;
    accumulated = Buffer.concat([accumulated, chunk]);
    while (accumulated.length >= bytesPerFrame) {
      const frame = accumulated.subarray(0, bytesPerFrame);
      accumulated = accumulated.subarray(bytesPerFrame);
      frameCount++;
      encoder.addFrame(frame);
    }
  });

  ffmpeg.stderr.on('data', () => {});

  log('Recording 3 seconds...');
  await new Promise(r => setTimeout(r, 3000));

  log(`Before stop: bytes=${totalBytes}, frames=${frameCount}`);

  // Stop ffmpeg
  ffmpeg.stdin.write('q');
  await new Promise((resolve) => {
    ffmpeg.on('close', () => resolve());
    setTimeout(() => { ffmpeg.kill('SIGKILL'); resolve(); }, 3000);
  });

  log(`After stop: bytes=${totalBytes}, frames=${frameCount}`);

  encoder.finish();
  await new Promise(r => setTimeout(r, 500));

  if (fs.existsSync(gifPath)) {
    const size = fs.statSync(gifPath).size;
    const data = fs.readFileSync(gifPath);
    let gifFrames = 0;
    for (let i = 0; i < data.length; i++) {
      if (data[i] === 0x2c) gifFrames++;
    }
    log(`GIF: ${(size/1024).toFixed(1)}KB, markers=${gifFrames}`);

    const keepPath = path.join(os.homedir(), 'Desktop', 'gifcapture-debug.gif');
    fs.copyFileSync(gifPath, keepPath);
    log(`Saved to ${keepPath}`);
  }

  fs.rmSync(OUTPUT_DIR, { recursive: true });
  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
