/**
 * Test: verify updated copyGifToClipboard matches Finder behavior
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, clipboard } = require('electron');
const { execSync } = require('child_process');
const GifEncoder = require('gif-encoder-2');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(`[TEST] ${msg}`); }

function readPasteboardTypes() {
  const script = `
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
set theTypes to pb's types()
set output to ""
repeat with t in theTypes
  set output to output & (t as text) & linefeed
end repeat
return output
`;
  const tmp = path.join(os.tmpdir(), `gc-rt-${Date.now()}.scpt`);
  fs.writeFileSync(tmp, script);
  try {
    return execSync(`osascript "${tmp}"`).toString().trim();
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

async function createTestGif(outputPath) {
  const width = 50, height = 50;
  const encoder = new GifEncoder(width, height, 'neuquant');
  encoder.setDelay(100); encoder.setQuality(20); encoder.setRepeat(0);
  const ws = fs.createWriteStream(outputPath);
  encoder.createReadStream().pipe(ws);
  encoder.start();
  for (let i = 0; i < 3; i++) {
    const frame = Buffer.alloc(width * height * 4, 0);
    for (let p = 0; p < width * height; p++) {
      frame[p*4] = (i*80)%256; frame[p*4+1] = 128; frame[p*4+2] = 255; frame[p*4+3] = 255;
    }
    encoder.addFrame(frame);
  }
  encoder.finish();
  await new Promise(r => ws.on('finish', r));
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  const gifPath = path.join(os.homedir(), 'Desktop', 'gifcapture-clipboard-final.gif');
  await createTestGif(gifPath);
  log(`GIF: ${gifPath}`);

  const { copyGifToClipboard } = require(path.join(ROOT, 'dist/main/output/clipboard'));

  log('\nCopying GIF to clipboard...');
  copyGifToClipboard(gifPath);

  // Read pasteboard types via native API
  const types = readPasteboardTypes();
  log('\nPasteboard types:');
  types.split('\n').filter(Boolean).forEach(t => log(`  ${t}`));

  // Check via Electron API
  const formats = clipboard.availableFormats();
  log(`\nElectron formats: ${formats.join(', ')}`);

  const img = clipboard.readImage();
  log(`Has image preview: ${img.isEmpty() ? 'no' : `yes (${img.getSize().width}x${img.getSize().height})`}`);

  // Verify key types
  const hasFileUrl = types.includes('public.file-url');
  const hasTiff = types.includes('public.tiff');
  const hasFilenames = types.includes('NSFilenamesPboardType');
  const hasText = types.includes('public.utf8-plain-text');

  log(`\nChecks:`);
  log(`  public.file-url: ${hasFileUrl ? 'YES' : 'NO'}`);
  log(`  NSFilenamesPboardType: ${hasFilenames ? 'YES' : 'NO'}`);
  log(`  public.tiff (preview): ${hasTiff ? 'YES' : 'NO'}`);
  log(`  public.utf8-plain-text: ${hasText ? 'YES' : 'NO'}`);

  if (hasFileUrl && hasTiff && hasFilenames) {
    log(`\nPASS: Clipboard matches Finder-style copy`);
  } else {
    log(`\nWARN: Some types missing`);
  }

  try { fs.unlinkSync(gifPath); } catch {}
  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
