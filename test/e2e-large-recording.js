/**
 * Test: verify large-region recording stays complete when exporting GIF later.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, ipcMain } = require('electron');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(`[TEST] ${msg}`); }

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  const { GifRecorder } = require(path.join(ROOT, 'dist/main/capture/gif-recorder'));
  const { showGifPreview } = require(path.join(ROOT, 'dist/preview/main'));
  const recorder = new GifRecorder();

  const videoPath = path.join(os.tmpdir(), 'gifcapture-large-test.mp4');
  const gifPath = path.join(os.tmpdir(), 'gifcapture-large-test.gif');

  // Simulate a large Retina region (e.g., 1000x800 physical pixels)
  const region = { x: 0, y: 0, width: 1000, height: 800 };
  log(`Recording region: ${region.width}x${region.height}`);
  log(`Output should preserve original resolution`);

  await recorder.startRecording(
    region,
    { fps: 10, maxDuration: 30, quality: 10, outputPath: videoPath },
    0
  );

  log('Recording for 5 seconds...');
  await new Promise(r => setTimeout(r, 5000));

  log('Stopping...');
  await recorder.stopRecording();

  setTimeout(() => {
    ipcMain.emit('gif-preview:save');
  }, 1500);

  const previewResult = await showGifPreview(videoPath, {
    gifOutputPath: gifPath,
    fps: 10,
    quality: 10,
  });

  if (previewResult.action === 'save-gif' && fs.existsSync(previewResult.outputPath)) {
    const data = fs.readFileSync(previewResult.outputPath);
    const size = data.length;

    // Count frames
    const packed = data[10];
    const hasGCT = (packed >> 7) & 1;
    const gctSize = hasGCT ? 3 * Math.pow(2, (packed & 7) + 1) : 0;
    let pos = 13 + gctSize;
    let frames = 0;
    while (pos < data.length) {
      const b = data[pos];
      if (b === 0x3b) break;
      if (b === 0x2c) {
        frames++;
        pos += 9;
        const lp = data[pos]; pos++;
        if ((lp >> 7) & 1) pos += 3 * Math.pow(2, (lp & 7) + 1);
        pos++;
        while (pos < data.length) { const sz = data[pos]; pos++; if (sz === 0) break; pos += sz; }
      } else if (b === 0x21) {
        pos += 2;
        while (pos < data.length) { const sz = data[pos]; pos++; if (sz === 0) break; pos += sz; }
      } else { pos++; }
    }

    // Read GIF dimensions
    const gifW = data.readUInt16LE(6);
    const gifH = data.readUInt16LE(8);

    log(`\nResult:`);
    log(`  GIF dimensions: ${gifW}x${gifH}`);
    log(`  File size: ${(size/1024).toFixed(1)}KB`);
    log(`  Frames: ${frames}`);
    log(`  Expected: ~50 frames (10fps x 5s)`);

    if (gifW !== region.width || gifH !== region.height) {
      log(`  FAIL: Resolution changed unexpectedly`);
    } else if (frames >= 35) {
      log(`  PASS: Frame count OK`);
    } else {
      log(`  FAIL: Too few frames (${frames})`);
    }

    fs.unlinkSync(previewResult.outputPath);
  } else {
    log('FAIL: No output file');
  }

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
