/**
 * Verify GIF frame rate fix
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(os.tmpdir(), 'gifcapture-verify');

function log(msg) { console.log(`[VERIFY] ${msg}`); }

async function run() {
  if (process.platform === 'darwin') app.dock.hide();
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const { GifRecorder } = require(path.join(ROOT, 'dist/main/capture/gif-recorder'));
  const recorder = new GifRecorder();
  const gifPath = path.join(OUTPUT_DIR, 'verify.gif');

  log('Recording 3 seconds at 10fps (expect ~30 frames)...');
  await recorder.startRecording(
    { x: 0, y: 0, width: 200, height: 150 },
    { fps: 10, maxDuration: 30, quality: 20, outputPath: gifPath },
    0
  );

  await new Promise(r => setTimeout(r, 3000));

  log('Stopping...');
  await recorder.stopRecording();
  await new Promise(r => setTimeout(r, 500));

  if (fs.existsSync(gifPath)) {
    const size = fs.statSync(gifPath).size;
    const data = fs.readFileSync(gifPath);

    // Count GIF image descriptors (0x2C byte)
    let frames = 0;
    for (let i = 0; i < data.length - 1; i++) {
      if (data[i] === 0x2c) frames++;
    }

    log(`GIF size: ${(size / 1024).toFixed(1)}KB`);
    log(`Frame count: ${frames}`);
    log(`Expected: ~30 frames (10fps x 3s)`);

    if (frames >= 15 && frames <= 60) {
      log('✓ Frame count is reasonable - GIF should animate properly');
    } else if (frames > 60) {
      log('✗ Too many frames - fps filter not working');
    } else {
      log('✗ Too few frames');
    }

    // Keep the file for manual inspection
    const keepPath = path.join(os.homedir(), 'Desktop', 'gifcapture-verify.gif');
    fs.copyFileSync(gifPath, keepPath);
    log(`\nSaved to ${keepPath} for manual inspection`);
  } else {
    log('✗ GIF file not created');
  }

  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });
  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(`Error: ${e.message}`); app.quit(); }));
app.on('window-all-closed', () => {});
