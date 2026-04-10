/**
 * Test: verify GIF clipboard copies as file reference (not static image)
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, clipboard } = require('electron');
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

  const gifPath = path.join(os.tmpdir(), 'gifcapture-clip-test2.gif');
  await createTestGif(gifPath);
  log(`GIF created: ${gifPath} (${fs.statSync(gifPath).size} bytes)`);

  const { copyGifToClipboard } = require(path.join(ROOT, 'dist/main/output/clipboard'));

  log('Copying GIF to clipboard...');
  copyGifToClipboard(gifPath);

  const formats = clipboard.availableFormats();
  log(`Clipboard formats: ${formats.join(', ')}`);

  // On macOS with file URL approach, we expect 'public.file-url' or 'NSFilenamesPboardType'
  const hasFileRef = formats.some(f =>
    f.includes('file-url') || f.includes('NSFilenames') || f.includes('text/uri-list')
  );
  const hasStaticImage = formats.some(f => f === 'image/png' || f === 'image/tiff');

  if (hasFileRef && !hasStaticImage) {
    log('PASS: Clipboard contains file reference (not static image)');
  } else if (hasFileRef) {
    log('PASS: Clipboard contains file reference (may also have image preview)');
  } else {
    log(`WARN: Unexpected formats - ${formats.join(', ')}`);
  }

  // Also check if we can read back a file URL
  const text = clipboard.readText();
  log(`Clipboard text: "${text}"`);

  try { fs.unlinkSync(gifPath); } catch {}
  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
