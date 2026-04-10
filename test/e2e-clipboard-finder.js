/**
 * Final test: use the updated copyGifToClipboard (Finder tell),
 * then compare pasteboard types with the user's manual Finder copy.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, clipboard } = require('electron');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
function log(msg) { console.log(msg); }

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
  try { return execSync(`osascript "${tmp}"`).toString().trim(); }
  finally { try { fs.unlinkSync(tmp); } catch {} }
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  // Find a gif on desktop
  const desktopFiles = fs.readdirSync(path.join(os.homedir(), 'Desktop'))
    .filter(f => f.endsWith('.gif'));
  if (!desktopFiles.length) { log('No GIF on Desktop'); app.quit(); return; }
  const testGif = path.join(os.homedir(), 'Desktop', desktopFiles[0]);
  log(`Using: ${testGif}\n`);

  const { copyGifToClipboard } = require(path.join(ROOT, 'dist/main/output/clipboard'));
  copyGifToClipboard(testGif);

  const types = readPasteboardTypes();
  log('Pasteboard types after copyGifToClipboard:');
  types.split('\n').filter(Boolean).forEach(t => log(`  ${t}`));

  const formats = clipboard.availableFormats();
  log(`\nElectron formats: ${formats.join(', ')}`);
  const img = clipboard.readImage();
  log(`Image: ${img.isEmpty() ? 'empty' : `${img.getSize().width}x${img.getSize().height}`}`);
  log(`Text: "${clipboard.readText()}"`);

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
