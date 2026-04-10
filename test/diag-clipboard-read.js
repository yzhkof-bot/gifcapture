/**
 * Read current clipboard formats after user manually copies a file in Finder.
 * Run this, then quickly Cmd+C a gif file in Finder, then wait.
 */
const { app, clipboard } = require('electron');

function log(msg) { console.log(`[CLIP] ${msg}`); }

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  log('Reading clipboard in 5 seconds... Copy a GIF file in Finder now!');
  await new Promise(r => setTimeout(r, 5000));

  const formats = clipboard.availableFormats();
  log(`\nClipboard formats (${formats.length}):`);
  formats.forEach(f => log(`  - ${f}`));

  const text = clipboard.readText();
  if (text) log(`\nText: "${text.substring(0, 200)}"`);

  const img = clipboard.readImage();
  log(`\nHas image: ${img.isEmpty() ? 'no' : `yes (${img.getSize().width}x${img.getSize().height})`}`);

  // Try reading HTML
  const html = clipboard.readHTML();
  if (html) log(`\nHTML: "${html.substring(0, 200)}"`);

  // Try reading buffer for known types
  for (const type of ['public.file-url', 'NSFilenamesPboardType', 'com.apple.NSFilePromiseItemMetaData']) {
    try {
      const buf = clipboard.readBuffer(type);
      if (buf && buf.length > 0) {
        log(`\nBuffer[${type}]: ${buf.length} bytes -> ${buf.toString('utf8').substring(0, 200)}`);
      }
    } catch(e) {}
  }

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
