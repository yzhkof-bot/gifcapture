/**
 * Diagnose clipboard formats:
 * 1. Copy a gif file via Finder simulation
 * 2. Compare with our current copyGifToClipboard
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, clipboard } = require('electron');
const { execSync } = require('child_process');
const GifEncoder = require('gif-encoder-2');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(`[DIAG] ${msg}`); }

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
      const off = p * 4;
      frame[off] = (i * 80) % 256; frame[off+1] = 128; frame[off+2] = 255; frame[off+3] = 255;
    }
    encoder.addFrame(frame);
  }
  encoder.finish();
  await new Promise(r => ws.on('finish', r));
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  // Create a test gif on Desktop so Finder can access it
  const gifPath = path.join(os.homedir(), 'Desktop', 'gifcapture-clipboard-test.gif');
  await createTestGif(gifPath);
  log(`GIF: ${gifPath}`);

  // --- Method 1: Finder copy (what user does manually) ---
  log('\n=== Method 1: Finder copy ===');
  try {
    const script1 = `
tell application "Finder"
  set the clipboard to (POSIX file "${gifPath}" as alias)
end tell
`;
    const tmp1 = path.join(os.tmpdir(), 'gc-diag1.scpt');
    fs.writeFileSync(tmp1, script1);
    execSync(`osascript "${tmp1}"`);
    fs.unlinkSync(tmp1);

    const fmt1 = clipboard.availableFormats();
    log(`Formats: ${fmt1.join(', ')}`);
    log(`Has image: ${clipboard.readImage().isEmpty() ? 'no' : 'yes'}`);
    log(`Text: "${clipboard.readText()}"`);
  } catch(e) { log(`Error: ${e.message}`); }

  // --- Method 2: our current approach (NSPasteboard writeObjects NSURL) ---
  log('\n=== Method 2: NSPasteboard writeObjects NSURL ===');
  try {
    const script2 = [
      'use framework "AppKit"',
      "set pb to current application's NSPasteboard's generalPasteboard()",
      "pb's clearContents()",
      `set fileURL to current application's |NSURL|'s fileURLWithPath:"${gifPath}"`,
      "pb's writeObjects:{fileURL}",
    ].join('\n');
    const tmp2 = path.join(os.tmpdir(), 'gc-diag2.scpt');
    fs.writeFileSync(tmp2, script2);
    execSync(`osascript "${tmp2}"`);
    fs.unlinkSync(tmp2);

    const fmt2 = clipboard.availableFormats();
    log(`Formats: ${fmt2.join(', ')}`);
    log(`Has image: ${clipboard.readImage().isEmpty() ? 'no' : 'yes'}`);
    log(`Text: "${clipboard.readText()}"`);
  } catch(e) { log(`Error: ${e.message}`); }

  // --- Method 3: NSFilenamesPboardType ---
  log('\n=== Method 3: NSFilenamesPboardType ===');
  try {
    const script3 = [
      'use framework "AppKit"',
      "set pb to current application's NSPasteboard's generalPasteboard()",
      "pb's clearContents()",
      `set pathArray to current application's NSArray's arrayWithObject:"${gifPath}"`,
      'pb\'s declareTypes:(current application\'s NSArray\'s arrayWithObject:"NSFilenamesPboardType") owner:(missing value)',
      'pb\'s setPropertyList:pathArray forType:"NSFilenamesPboardType"',
    ].join('\n');
    const tmp3 = path.join(os.tmpdir(), 'gc-diag3.scpt');
    fs.writeFileSync(tmp3, script3);
    execSync(`osascript "${tmp3}"`);
    fs.unlinkSync(tmp3);

    const fmt3 = clipboard.availableFormats();
    log(`Formats: ${fmt3.join(', ')}`);
    log(`Has image: ${clipboard.readImage().isEmpty() ? 'no' : 'yes'}`);
    log(`Text: "${clipboard.readText()}"`);
  } catch(e) { log(`Error: ${e.message}`); }

  // --- Method 4: NSFilenamesPboardType + file-url combo ---
  log('\n=== Method 4: NSFilenamesPboardType + public.file-url ===');
  try {
    const script4 = [
      'use framework "AppKit"',
      "set pb to current application's NSPasteboard's generalPasteboard()",
      "pb's clearContents()",
      // declare both types
      'set typeArray to current application\'s NSArray\'s arrayWithObjects:("NSFilenamesPboardType", "public.file-url")',
      'pb\'s declareTypes:typeArray owner:(missing value)',
      // set file path array
      `set pathArray to current application's NSArray's arrayWithObject:"${gifPath}"`,
      'pb\'s setPropertyList:pathArray forType:"NSFilenamesPboardType"',
      // set file URL string
      `set fileURL to current application's |NSURL|'s fileURLWithPath:"${gifPath}"`,
      'pb\'s setString:(fileURL\'s absoluteString()) forType:"public.file-url"',
    ].join('\n');
    const tmp4 = path.join(os.tmpdir(), 'gc-diag4.scpt');
    fs.writeFileSync(tmp4, script4);
    execSync(`osascript "${tmp4}"`);
    fs.unlinkSync(tmp4);

    const fmt4 = clipboard.availableFormats();
    log(`Formats: ${fmt4.join(', ')}`);
    log(`Has image: ${clipboard.readImage().isEmpty() ? 'no' : 'yes'}`);
    log(`Text: "${clipboard.readText()}"`);
  } catch(e) { log(`Error: ${e.message}`); }

  try { fs.unlinkSync(gifPath); } catch {}
  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
