/**
 * Verify the record-video-then-export-GIF flow.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, ipcMain } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(os.tmpdir(), 'gifcapture-verify');

function log(msg) { console.log(`[VERIFY] ${msg}`); }

async function run() {
  if (process.platform === 'darwin') app.dock.hide();
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const { GifRecorder } = require(path.join(ROOT, 'dist/main/capture/gif-recorder'));
  const { showGifPreview } = require(path.join(ROOT, 'dist/preview/main'));
  const recorder = new GifRecorder();
  const videoPath = path.join(OUTPUT_DIR, 'verify.mp4');
  const gifPath = path.join(OUTPUT_DIR, 'verify.gif');

  log('Recording 3 seconds to MP4, then exporting GIF (expect ~30 frames)...');
  await recorder.startRecording(
    { x: 0, y: 0, width: 200, height: 150 },
    { fps: 10, maxDuration: 30, quality: 20, outputPath: videoPath },
    0
  );

  await new Promise(r => setTimeout(r, 3000));

  log('Stopping...');
  await recorder.stopRecording();

  setTimeout(() => {
    ipcMain.emit('gif-preview:save');
  }, 1500);

  const previewResult = await showGifPreview(videoPath, {
    gifOutputPath: gifPath,
    fps: 10,
    quality: 20,
  });

  if (previewResult.action === 'save-gif' && fs.existsSync(previewResult.outputPath)) {
    const size = fs.statSync(previewResult.outputPath).size;
    const data = fs.readFileSync(previewResult.outputPath);

    // Count GIF image descriptors by walking the GIF blocks instead of
    // counting raw 0x2C bytes, which also appear inside compressed payloads.
    let frames = 0;
    const packed = data[10];
    const hasGCT = (packed >> 7) & 1;
    const gctSize = hasGCT ? 3 * Math.pow(2, (packed & 7) + 1) : 0;
    let pos = 13 + gctSize;

    while (pos < data.length) {
      const b = data[pos];
      if (b === 0x3b) break;
      if (b === 0x2c) {
        frames++;
        pos += 9;
        const localPacked = data[pos]; pos++;
        if ((localPacked >> 7) & 1) pos += 3 * Math.pow(2, (localPacked & 7) + 1);
        pos++;
        while (pos < data.length) {
          const sz = data[pos];
          pos++;
          if (sz === 0) break;
          pos += sz;
        }
      } else if (b === 0x21) {
        pos += 2;
        while (pos < data.length) {
          const sz = data[pos];
          pos++;
          if (sz === 0) break;
          pos += sz;
        }
      } else {
        pos++;
      }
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
    fs.copyFileSync(previewResult.outputPath, keepPath);
    log(`\nSaved to ${keepPath} for manual inspection`);
  } else {
    log('✗ GIF file not created');
  }

  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });
  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(`Error: ${e.message}`); app.quit(); }));
app.on('window-all-closed', () => {});
