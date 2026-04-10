/**
 * Test: GIF clipboard copy on macOS
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, clipboard } = require('electron');
const { execSync } = require('child_process');
const GifEncoder = require('gif-encoder-2');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(`[TEST] ${msg}`); }

async function createTestGif(outputPath) {
  const width = 50, height = 50;
  const encoder = new GifEncoder(width, height, 'neuquant');
  encoder.setDelay(100);
  encoder.setQuality(20);
  encoder.setRepeat(0);

  const ws = fs.createWriteStream(outputPath);
  encoder.createReadStream().pipe(ws);
  encoder.start();

  for (let i = 0; i < 3; i++) {
    const frame = Buffer.alloc(width * height * 4, 0);
    for (let p = 0; p < width * height; p++) {
      const off = p * 4;
      frame[off] = (i * 80) % 256;
      frame[off + 1] = 128;
      frame[off + 2] = 255;
      frame[off + 3] = 255;
    }
    encoder.addFrame(frame);
  }
  encoder.finish();
  await new Promise(r => ws.on('finish', r));
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  const gifPath = path.join(os.tmpdir(), 'gifcapture-clip-test.gif');
  await createTestGif(gifPath);
  log(`GIF created: ${gifPath}`);

  const { copyGifToClipboard } = require(path.join(ROOT, 'dist/main/output/clipboard'));

  log('Copying GIF to clipboard...');
  copyGifToClipboard(gifPath);

  // Verify: check clipboard formats
  const formats = clipboard.availableFormats();
  log(`Clipboard formats: ${formats.join(', ')}`);

  if (formats.length > 0) {
    log('PASS: Clipboard has content after GIF copy');
  } else {
    log('FAIL: Clipboard is empty');
  }

  try { fs.unlinkSync(gifPath); } catch {}
  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
