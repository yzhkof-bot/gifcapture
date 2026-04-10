/**
 * Diagnose: test with Retina-scale region (like real usage).
 * Simulate what happens with a large region on a Retina display.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');
const { spawn, execFile } = require('child_process');
const GifEncoder = require('gif-encoder-2');

function log(msg) { console.log(`[DIAG] ${msg}`); }

function findMacScreenDevice() {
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

  // Simulate a typical Retina recording region (user selects 500x400 logical,
  // which becomes 1000x800 physical with scaleFactor=2)
  const region = { x: 0, y: 0, width: 1000, height: 800 };
  const fps = 10;
  const deviceIndex = await findMacScreenDevice();

  const vf = `crop=${region.width}:${region.height}:${region.x}:${region.y},fps=${fps}`;
  const args = [
    '-f', 'avfoundation', '-capture_cursor', '1',
    '-i', `${deviceIndex}:none`,
    '-vf', vf,
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-an', 'pipe:1',
  ];

  const bytesPerFrame = region.width * region.height * 4;
  log(`Region: ${region.width}x${region.height} (${(bytesPerFrame/1024/1024).toFixed(1)}MB per frame)`);

  // Setup encoder like real code
  const gifPath = path.join(os.tmpdir(), 'diag-large.gif');
  const encoder = new GifEncoder(region.width, region.height, 'neuquant');
  encoder.setDelay(Math.round(1000 / fps));
  encoder.setQuality(10);
  encoder.setRepeat(0);
  const ws = fs.createWriteStream(gifPath);
  encoder.createReadStream().pipe(ws);
  encoder.start();

  const ffmpeg = spawn('ffmpeg', args);

  let accumulated = Buffer.alloc(0);
  let framesReceived = 0;
  let framesEncoded = 0;
  let encoding = false;
  const startTime = Date.now();

  ffmpeg.stdout.on('data', (chunk) => {
    accumulated = Buffer.concat([accumulated, chunk]);

    while (accumulated.length >= bytesPerFrame) {
      const frame = accumulated.subarray(0, bytesPerFrame);
      accumulated = accumulated.subarray(bytesPerFrame);
      framesReceived++;

      // Time how long addFrame takes
      const t0 = Date.now();
      encoder.addFrame(frame);
      const dt = Date.now() - t0;
      framesEncoded++;

      if (framesEncoded <= 5 || framesEncoded % 10 === 0) {
        log(`  Frame ${framesEncoded}: addFrame took ${dt}ms`);
      }
    }
  });

  ffmpeg.stderr.on('data', () => {});

  log('Recording for 5 seconds...');
  await new Promise(r => setTimeout(r, 5000));

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  log(`\nAfter ${elapsed}s:`);
  log(`  Frames received: ${framesReceived}`);
  log(`  Frames encoded: ${framesEncoded}`);
  log(`  Expected: ~50 frames`);

  ffmpeg.stdin.write('q');
  await new Promise((resolve) => {
    ffmpeg.on('close', resolve);
    setTimeout(() => { ffmpeg.kill('SIGKILL'); resolve(); }, 3000);
  });

  encoder.finish();
  await new Promise(r => setTimeout(r, 500));

  if (fs.existsSync(gifPath)) {
    const size = fs.statSync(gifPath).size;
    log(`GIF size: ${(size/1024/1024).toFixed(1)}MB`);
  }
  try { fs.unlinkSync(gifPath); } catch {}

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
