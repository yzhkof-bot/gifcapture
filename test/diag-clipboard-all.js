/**
 * Compare clipboard approaches:
 * 1. Use "tell Finder" to select and copy file (simulates real Finder copy)
 * 2. Our current writeObjects:NSURL approach
 * 3. NSFilenamesPboardType approach
 * Then read pasteboard types for each.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const GifEncoder = require('gif-encoder-2');

function log(msg) { console.log(`[CLIP] ${msg}`); }

function runScript(script) {
  const tmp = path.join(os.tmpdir(), `gc-clip-${Date.now()}.scpt`);
  fs.writeFileSync(tmp, script);
  try {
    const out = execSync(`osascript "${tmp}"`, { timeout: 10000 }).toString().trim();
    return out;
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function readPasteboardTypes() {
  return runScript(`
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
set theTypes to pb's types()
set output to ""
repeat with t in theTypes
  set output to output & (t as text) & linefeed
end repeat
return output
`);
}

// Create test gif
const gifPath = path.join(os.homedir(), 'Desktop', 'gifcapture-clipboard-diag.gif');
const width = 50, height = 50;
const encoder = new GifEncoder(width, height, 'neuquant');
encoder.setDelay(100); encoder.setQuality(20); encoder.setRepeat(0);
const ws = fs.createWriteStream(gifPath);
encoder.createReadStream().pipe(ws);
encoder.start();
for (let i = 0; i < 3; i++) {
  const frame = Buffer.alloc(width * height * 4, 0);
  for (let p = 0; p < width * height; p++) {
    frame[p * 4] = (i * 80) % 256; frame[p * 4 + 1] = 128; frame[p * 4 + 2] = 255; frame[p * 4 + 3] = 255;
  }
  encoder.addFrame(frame);
}
encoder.finish();

ws.on('finish', () => {
  log(`GIF created: ${gifPath}\n`);

  // Method A: Tell Finder to select file, then use System Events to Cmd+C
  log('=== Method A: Finder select + Cmd+C ===');
  try {
    runScript(`
tell application "Finder"
  activate
  select (POSIX file "${gifPath}" as alias)
  delay 0.5
end tell
tell application "System Events"
  keystroke "c" using command down
end tell
delay 0.5
`);
    const types = readPasteboardTypes();
    log('Types:');
    types.split('\n').filter(Boolean).forEach(t => log(`  ${t}`));
  } catch(e) { log(`Error: ${e.message}`); }

  // Method B: writeObjects NSURL
  log('\n=== Method B: writeObjects NSURL ===');
  try {
    runScript(`
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
pb's clearContents()
set fileURL to current application's |NSURL|'s fileURLWithPath:"${gifPath}"
pb's writeObjects:{fileURL}
`);
    const types = readPasteboardTypes();
    log('Types:');
    types.split('\n').filter(Boolean).forEach(t => log(`  ${t}`));
  } catch(e) { log(`Error: ${e.message}`); }

  // Method C: NSFilenamesPboardType
  log('\n=== Method C: NSFilenamesPboardType ===');
  try {
    runScript(`
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
pb's clearContents()
set pathArray to current application's NSArray's arrayWithObject:"${gifPath}"
pb's declareTypes:(current application's NSArray's arrayWithObject:"NSFilenamesPboardType") owner:(missing value)
pb's setPropertyList:pathArray forType:"NSFilenamesPboardType"
`);
    const types = readPasteboardTypes();
    log('Types:');
    types.split('\n').filter(Boolean).forEach(t => log(`  ${t}`));
  } catch(e) { log(`Error: ${e.message}`); }

  // Clean up
  try { fs.unlinkSync(gifPath); } catch {}
});
