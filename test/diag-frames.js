/**
 * Diagnose: why long recordings have few frames.
 * Record for 5 seconds and log frame capture progress.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');
const { spawn, execFile } = require('child_process');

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

  const region = { x: 0, y: 0, width: 400, height: 300 };
  const fps = 10;
  const deviceIndex = await findMacScreenDevice();

  const vf = `crop=${region.width}:${region.height}:${region.x}:${region.y},fps=${fps}`;
  const args = [
    '-f', 'avfoundation',
    '-capture_cursor', '1',
    '-i', `${deviceIndex}:none`,
    '-vf', vf,
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-an',
    'pipe:1',
  ];

  log(`ffmpeg args: ffmpeg ${args.join(' ')}`);
  log(`Region: ${region.width}x${region.height}`);

  const bytesPerFrame = region.width * region.height * 4;
  log(`Bytes per frame: ${bytesPerFrame}`);

  const ffmpeg = spawn('ffmpeg', args);

  let accumulated = Buffer.alloc(0);
  let frameCount = 0;
  let totalBytes = 0;
  let lastLogTime = Date.now();

  ffmpeg.stdout.on('data', (chunk) => {
    totalBytes += chunk.length;
    accumulated = Buffer.concat([accumulated, chunk]);

    while (accumulated.length >= bytesPerFrame) {
      accumulated = accumulated.subarray(bytesPerFrame);
      frameCount++;
    }

    const now = Date.now();
    if (now - lastLogTime > 1000) {
      log(`  t=${((now - startTime)/1000).toFixed(1)}s: frames=${frameCount}, bytes=${totalBytes}, buffer=${accumulated.length}`);
      lastLogTime = now;
    }
  });

  let stderrOutput = '';
  ffmpeg.stderr.on('data', (data) => {
    stderrOutput += data.toString();
  });

  const startTime = Date.now();
  log('Recording for 5 seconds...');

  await new Promise(r => setTimeout(r, 5000));

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  log(`\nAfter ${elapsed}s:`);
  log(`  Total bytes received: ${totalBytes}`);
  log(`  Total frames: ${frameCount}`);
  log(`  Expected frames: ~${fps * 5}`);
  log(`  Buffer remainder: ${accumulated.length}`);

  // Check stderr for any useful info
  const stderrLines = stderrOutput.split('\n').filter(l =>
    l.includes('frame=') || l.includes('fps=') || l.includes('Error') || l.includes('error')
  );
  if (stderrLines.length) {
    log('\nffmpeg stderr:');
    stderrLines.slice(-5).forEach(l => log(`  ${l.trim()}`));
  }

  ffmpeg.stdin.write('q');
  await new Promise((resolve) => {
    ffmpeg.on('close', resolve);
    setTimeout(() => { ffmpeg.kill('SIGKILL'); resolve(); }, 3000);
  });

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
