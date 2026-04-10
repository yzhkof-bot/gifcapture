/**
 * Step 1: Read user's CURRENT clipboard (Finder-copied GIF)
 * Step 2: Run our copyGifToClipboard
 * Step 3: Compare both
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
  try {
    return execSync(`osascript "${tmp}"`).toString().trim();
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function readPasteboardFiles() {
  const script = `
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
try
  set fileNames to pb's propertyListForType:"NSFilenamesPboardType"
  if fileNames is missing value then return "none"
  return (fileNames as list) as text
on error
  return "error reading"
end try
`;
  const tmp = path.join(os.tmpdir(), `gc-rf-${Date.now()}.scpt`);
  fs.writeFileSync(tmp, script);
  try {
    return execSync(`osascript "${tmp}"`).toString().trim();
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  // === Read current clipboard (user's Finder copy) ===
  log('========================================');
  log('  CURRENT CLIPBOARD (Finder copy)');
  log('========================================');

  const types1 = readPasteboardTypes();
  log('\nNative pasteboard types:');
  types1.split('\n').filter(Boolean).forEach(t => log(`  ${t}`));

  const formats1 = clipboard.availableFormats();
  log(`\nElectron formats: ${formats1.join(', ')}`);

  const img1 = clipboard.readImage();
  log(`Image: ${img1.isEmpty() ? 'empty' : `${img1.getSize().width}x${img1.getSize().height}`}`);
  log(`Text: "${clipboard.readText()}"`);

  const files1 = readPasteboardFiles();
  log(`Files: ${files1}`);

  // === Now run our method on a known GIF ===
  // First find a gif on desktop to use
  const desktopFiles = fs.readdirSync(path.join(os.homedir(), 'Desktop'))
    .filter(f => f.endsWith('.gif'));

  if (desktopFiles.length === 0) {
    log('\nNo GIF files on Desktop to test with');
    app.quit();
    return;
  }

  const testGif = path.join(os.homedir(), 'Desktop', desktopFiles[0]);
  log(`\nUsing test GIF: ${testGif}`);

  log('\n========================================');
  log('  AFTER copyGifToClipboard()');
  log('========================================');

  const { copyGifToClipboard } = require(path.join(ROOT, 'dist/main/output/clipboard'));
  copyGifToClipboard(testGif);

  const types2 = readPasteboardTypes();
  log('\nNative pasteboard types:');
  types2.split('\n').filter(Boolean).forEach(t => log(`  ${t}`));

  const formats2 = clipboard.availableFormats();
  log(`\nElectron formats: ${formats2.join(', ')}`);

  const img2 = clipboard.readImage();
  log(`Image: ${img2.isEmpty() ? 'empty' : `${img2.getSize().width}x${img2.getSize().height}`}`);
  log(`Text: "${clipboard.readText()}"`);

  const files2 = readPasteboardFiles();
  log(`Files: ${files2}`);

  // === Diff ===
  const set1 = new Set(types1.split('\n').filter(Boolean));
  const set2 = new Set(types2.split('\n').filter(Boolean));

  const onlyInFinder = [...set1].filter(t => !set2.has(t));
  const onlyInOurs = [...set2].filter(t => !set1.has(t));

  log('\n========================================');
  log('  DIFF');
  log('========================================');
  if (onlyInFinder.length) {
    log('\nOnly in Finder copy:');
    onlyInFinder.forEach(t => log(`  - ${t}`));
  }
  if (onlyInOurs.length) {
    log('\nOnly in our copy:');
    onlyInOurs.forEach(t => log(`  + ${t}`));
  }
  if (!onlyInFinder.length && !onlyInOurs.length) {
    log('\nTypes are identical!');
  }

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
