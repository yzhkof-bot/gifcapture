/**
 * E2E test: record-to-video preview with GIF export and MP4 save.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, ipcMain } = require('electron');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(`[TEST] ${msg}`); }

async function createTestVideo(outputPath, width, height, seconds) {
  await new Promise((resolve, reject) => {
    execFile('ffmpeg', [
      '-y',
      '-f', 'lavfi',
      '-i', `testsrc=size=${width}x${height}:rate=10`,
      '-t', String(seconds),
      '-an',
      '-pix_fmt', 'yuv420p',
      outputPath,
    ], (err) => {
      if (err) reject(err); else resolve();
    });
  });
}

function readGifInfo(filePath) {
  const data = fs.readFileSync(filePath);
  const width = data.readUInt16LE(6);
  const height = data.readUInt16LE(8);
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

  return { width, height, frames, size: data.length };
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  const videoPath = path.join(os.tmpdir(), 'gifcapture-preview-quality-test.mp4');
  const gifPath = path.join(os.tmpdir(), 'gifcapture-preview-quality-test.gif');
  const mp4Path = path.join(os.tmpdir(), 'gifcapture-preview-quality-test-saved.mp4');
  await createTestVideo(videoPath, 200, 150, 2);
  const videoSize = fs.statSync(videoPath).size;
  log(`Source video: ${(videoSize/1024).toFixed(1)}KB`);

  const { showGifPreview } = require(path.join(ROOT, 'dist/preview/main'));

  // Test 1: Quality change (simulate from main process side)
  log('\nTest 1: Quality adjustment via IPC...');

  // Simulate: after 1s change quality to 50%, after 3s click save
  setTimeout(() => {
    log('Sending quality change to 0.5...');
    ipcMain.emit('gif-preview:quality', {}, 0.5);
  }, 1500);

  setTimeout(() => {
    log('Sending save...');
    ipcMain.emit('gif-preview:save');
  }, 4000);

  const result1 = await showGifPreview(videoPath, {
    gifOutputPath: gifPath,
    fps: 10,
    quality: 20,
  });
  log(`Result: action=${result1.action}, path=${result1.outputPath}`);

  if (result1.action === 'save-gif') {
    const gifInfo = readGifInfo(result1.outputPath);
    log(`Exported GIF: ${gifInfo.width}x${gifInfo.height}, ${gifInfo.frames} frames, ${(gifInfo.size/1024).toFixed(1)}KB`);
    if (gifInfo.width === 100 && gifInfo.height === 75 && gifInfo.frames >= 15) {
      log('PASS: GIF export respects quality scale');
    } else {
      log('FAIL: GIF export dimensions/frame count unexpected');
    }
  }

  // Test 2: Save as MP4
  log('\nTest 2: Save as MP4...');
  await createTestVideo(videoPath, 200, 150, 2);

  setTimeout(() => {
    log('Sending save-video...');
    ipcMain.emit('gif-preview:save-video');
  }, 2000);

  const result2 = await showGifPreview(videoPath, {
    gifOutputPath: mp4Path.replace(/\.mp4$/i, '.gif'),
    fps: 10,
    quality: 20,
  });
  log(`Result: action=${result2.action}, path=${result2.outputPath}`);

  if (result2.action === 'save-video' && fs.existsSync(result2.outputPath)) {
    const mp4Size = fs.statSync(result2.outputPath).size;
    log(`MP4 saved: ${(mp4Size/1024).toFixed(1)}KB`);
    log('PASS: MP4 conversion works');
    fs.unlinkSync(result2.outputPath);
  } else {
    log('FAIL: MP4 not created');
  }

  // Cleanup
  try { fs.unlinkSync(videoPath); } catch {}
  try { fs.unlinkSync(gifPath); } catch {}
  try { fs.unlinkSync(mp4Path); } catch {}

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
