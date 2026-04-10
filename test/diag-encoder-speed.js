/**
 * Check: does crop=1000:800:0:0 on a 3456x2234 stream actually work?
 * And how fast is gif-encoder-2 with that resolution?
 */
const { spawn, execFile } = require('child_process');
const { app } = require('electron');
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

  const deviceIndex = await findMacScreenDevice();

  // Test: crop 1000x800 from 3456x2234
  const width = 1000, height = 800;
  const vf = `crop=${width}:${height}:0:0,fps=10`;
  const args = [
    '-f', 'avfoundation', '-capture_cursor', '1',
    '-i', `${deviceIndex}:none`,
    '-vf', vf,
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-an', 'pipe:1',
  ];

  log(`Testing crop=${width}x${height} with fps=10...`);
  const ffmpeg = spawn('ffmpeg', args);

  const bytesPerFrame = width * height * 4;
  log(`Bytes per frame: ${(bytesPerFrame/1024/1024).toFixed(1)}MB`);

  let accumulated = Buffer.alloc(0);
  let frameCount = 0;
  let stderrBuf = '';

  ffmpeg.stdout.on('data', (chunk) => {
    accumulated = Buffer.concat([accumulated, chunk]);
    while (accumulated.length >= bytesPerFrame) {
      accumulated = accumulated.subarray(bytesPerFrame);
      frameCount++;
      if (frameCount <= 3) {
        log(`  Frame ${frameCount} received at ${((Date.now()-startTime)/1000).toFixed(1)}s`);
      }
    }
  });

  ffmpeg.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  const startTime = Date.now();
  await new Promise(r => setTimeout(r, 3000));

  log(`\nAfter 3s: ${frameCount} frames from ffmpeg`);

  // Now test gif-encoder speed
  log(`\nBenchmarking gif-encoder-2 addFrame at ${width}x${height}...`);
  const encoder = new GifEncoder(width, height, 'neuquant');
  encoder.setDelay(100);
  encoder.setQuality(10);
  encoder.setRepeat(0);

  // Discard output
  encoder.createReadStream().on('data', () => {});
  encoder.start();

  const testFrame = Buffer.alloc(bytesPerFrame, 128);
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    encoder.addFrame(testFrame);
    log(`  addFrame[${i}]: ${Date.now() - t0}ms`);
  }
  encoder.finish();

  ffmpeg.stdin.write('q');
  await new Promise(r => { ffmpeg.on('close', r); setTimeout(() => { ffmpeg.kill('SIGKILL'); r(); }, 2000); });

  // Check errors
  const errLines = stderrBuf.split('\n').filter(l => l.includes('Error') || l.includes('error') || l.includes('Invalid'));
  if (errLines.length) {
    log('\nffmpeg errors:');
    errLines.forEach(l => log(`  ${l.trim()}`));
  }

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
