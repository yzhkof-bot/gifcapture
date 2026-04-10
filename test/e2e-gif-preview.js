/**
 * E2E test: recording preview window
 * Creates a small MP4, shows preview, verifies GIF export IPC works.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, ipcMain } = require('electron');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(`[TEST] ${msg}`); }

async function createTestVideo(outputPath) {
  await new Promise((resolve, reject) => {
    execFile('ffmpeg', [
      '-y',
      '-f', 'lavfi',
      '-i', 'testsrc=size=100x80:rate=10',
      '-t', '1',
      '-an',
      '-pix_fmt', 'yuv420p',
      outputPath,
    ], (err) => {
      if (err) reject(err); else resolve();
    });
  });
  log(`Test video created: ${outputPath} (${fs.statSync(outputPath).size} bytes)`);
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  const videoPath = path.join(os.tmpdir(), 'gifcapture-preview-test.mp4');
  const gifPath = path.join(os.tmpdir(), 'gifcapture-preview-test.gif');
  await createTestVideo(videoPath);

  const { showGifPreview } = require(path.join(ROOT, 'dist/preview/main'));

  log('Showing recording preview window...');

  // We'll simulate a save action after a short delay
  setTimeout(() => {
    log('Simulating GIF export via IPC...');
    ipcMain.emit('gif-preview:save');
  }, 2000);

  const result = await showGifPreview(videoPath, {
    gifOutputPath: gifPath,
    fps: 10,
    quality: 20,
  });
  log(`Preview result: action=${result.action}`);

  if (result.action === 'save-gif' && fs.existsSync(result.outputPath)) {
    log('PASS: Preview window exported GIF');
  } else {
    log('FAIL: Expected GIF export');
  }

  // Clean up
  try { fs.unlinkSync(videoPath); } catch {}
  try { fs.unlinkSync(gifPath); } catch {}

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
