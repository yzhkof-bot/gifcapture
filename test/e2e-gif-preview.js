/**
 * E2E test: GIF preview window
 * Creates a small GIF, shows preview, verifies window appears and IPC works.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, BrowserWindow, ipcMain } = require('electron');
const GifEncoder = require('gif-encoder-2');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(`[TEST] ${msg}`); }

async function createTestGif(outputPath) {
  const width = 100, height = 80;
  const encoder = new GifEncoder(width, height, 'neuquant');
  encoder.setDelay(100);
  encoder.setQuality(20);
  encoder.setRepeat(0);

  const ws = fs.createWriteStream(outputPath);
  encoder.createReadStream().pipe(ws);
  encoder.start();

  for (let i = 0; i < 5; i++) {
    const frame = Buffer.alloc(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      const off = p * 4;
      frame[off] = (i * 50) % 256;
      frame[off + 1] = 100;
      frame[off + 2] = 200;
      frame[off + 3] = 255;
    }
    encoder.addFrame(frame);
  }
  encoder.finish();

  await new Promise(r => ws.on('finish', r));
  log(`Test GIF created: ${outputPath} (${fs.statSync(outputPath).size} bytes)`);
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  const gifPath = path.join(os.tmpdir(), 'gifcapture-preview-test.gif');
  await createTestGif(gifPath);

  const { showGifPreview } = require(path.join(ROOT, 'dist/preview/main'));

  log('Showing GIF preview window...');

  // We'll simulate a save action after a short delay
  setTimeout(() => {
    log('Simulating save via IPC...');
    ipcMain.emit('gif-preview:save');
  }, 2000);

  const result = await showGifPreview(gifPath);
  log(`Preview result: saved=${result.saved}`);

  if (result.saved) {
    log('PASS: Preview window returned saved=true');
  } else {
    log('FAIL: Expected saved=true');
  }

  // Clean up
  try { fs.unlinkSync(gifPath); } catch {}

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
