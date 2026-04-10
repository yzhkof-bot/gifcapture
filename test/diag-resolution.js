/**
 * Check: what resolution does avfoundation actually capture?
 * And what crop parameters work?
 */
const { execFile, spawn } = require('child_process');
const { app } = require('electron');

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
  log(`Screen device: ${deviceIndex}`);

  // Get display info from Electron
  const { screen } = require('electron');
  const displays = screen.getAllDisplays();
  for (const d of displays) {
    log(`Display ${d.id}: bounds=${JSON.stringify(d.bounds)} scaleFactor=${d.scaleFactor} size=${JSON.stringify(d.size)} workArea=${JSON.stringify(d.workArea)}`);
  }

  // Capture 1 frame with no crop to see the native resolution
  log('\nCapturing 1 raw frame (no crop) to check resolution...');
  const ffmpeg = spawn('ffmpeg', [
    '-f', 'avfoundation',
    '-capture_cursor', '1',
    '-i', `${deviceIndex}:none`,
    '-frames:v', '1',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-an',
    'pipe:1',
  ]);

  let totalBytes = 0;
  let stderrBuf = '';

  ffmpeg.stdout.on('data', (chunk) => { totalBytes += chunk.length; });
  ffmpeg.stderr.on('data', (data) => { stderrBuf += data.toString(); });

  await new Promise(r => ffmpeg.on('close', r));

  log(`\nRaw frame bytes: ${totalBytes}`);

  // Parse stderr for resolution
  const resMatch = stderrBuf.match(/(\d+)x(\d+)/g);
  if (resMatch) {
    log(`Resolutions found in stderr: ${[...new Set(resMatch)].join(', ')}`);
  }

  // Try to figure out actual dimensions from frame size
  // totalBytes = width * height * 4
  const pixels = totalBytes / 4;
  log(`Total pixels: ${pixels}`);

  // Common aspect ratios
  const aspectRatios = [[16,10], [16,9], [3,2]];
  for (const [aw, ah] of aspectRatios) {
    const h = Math.sqrt(pixels * ah / aw);
    const w = pixels / h;
    if (Math.abs(Math.round(w) * Math.round(h) - pixels) < 10) {
      log(`Possible resolution: ${Math.round(w)}x${Math.round(h)} (${aw}:${ah})`);
    }
  }

  // Show key stderr lines
  const keyLines = stderrBuf.split('\n').filter(l =>
    l.includes('Stream') || l.includes('Input') || l.includes('Output') || l.includes('Error') || l.includes('crop')
  );
  log('\nKey ffmpeg output:');
  keyLines.forEach(l => log(`  ${l.trim()}`));

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
