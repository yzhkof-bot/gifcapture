/**
 * Final verification: create a GIF with a known animated overlay
 * to prove the pipeline is working.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, BrowserWindow } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const GifEncoder = require('gif-encoder-2');

function log(msg) { console.log(`[FINAL] ${msg}`); }

async function run() {
  if (process.platform === 'darwin') app.dock.hide();

  // Step 1: Create a window with animation to record
  log('Creating animated test window...');
  const win = new BrowserWindow({
    x: 50, y: 50, width: 300, height: 200,
    show: true, frame: true,
    webPreferences: { contextIsolation: true },
  });

  await win.loadURL('data:text/html,' + encodeURIComponent(`
    <html><body style="margin:0;background:#222;display:flex;align-items:center;justify-content:center;height:100vh">
      <div id="box" style="width:80px;height:80px;background:#ff4444;border-radius:10px;transition:none"></div>
      <script>
        const box = document.getElementById('box');
        let x = 0;
        setInterval(() => {
          x = (x + 5) % 200;
          box.style.transform = 'translateX(' + (x - 100) + 'px)';
          box.style.background = 'hsl(' + (x * 2) + ',80%,50%)';
        }, 50);
      </script>
    </body></html>
  `));

  await new Promise(r => setTimeout(r, 1000));

  // Step 2: Record this window area using GifRecorder
  log('Recording animated window for 3 seconds...');
  const { GifRecorder } = require(path.join(ROOT, 'dist/main/capture/gif-recorder'));
  const recorder = new GifRecorder();

  const outputPath = path.join(os.homedir(), 'Desktop', 'gifcapture-final-test.gif');

  await recorder.startRecording(
    { x: 50, y: 50, width: 300, height: 200 },
    { fps: 10, maxDuration: 30, quality: 10, outputPath },
    0
  );

  await new Promise(r => setTimeout(r, 3000));

  log('Stopping recording...');
  await recorder.stopRecording();
  await new Promise(r => setTimeout(r, 500));

  win.close();

  // Step 3: Analyze the result
  if (fs.existsSync(outputPath)) {
    const data = fs.readFileSync(outputPath);
    const size = data.length;

    // Count frames properly
    const packed = data[10];
    const hasGCT = (packed >> 7) & 1;
    const gctSize = hasGCT ? 3 * Math.pow(2, (packed & 7) + 1) : 0;
    let pos = 13 + gctSize;
    let frames = 0;

    while (pos < data.length) {
      const b = data[pos];
      if (b === 0x3b) break;
      if (b === 0x2c) {
        frames++;
        pos += 10;
        const lp = data[pos - 1];
        if ((lp >> 7) & 1) pos += 3 * Math.pow(2, (lp & 7) + 1);
        pos++;
        while (pos < data.length) { const sz = data[pos]; pos++; if (sz === 0) break; pos += sz; }
      } else if (b === 0x21) {
        pos += 2;
        while (pos < data.length) { const sz = data[pos]; pos++; if (sz === 0) break; pos += sz; }
      } else { pos++; }
    }

    log(`\nResult:`);
    log(`  File: ${outputPath}`);
    log(`  Size: ${(size / 1024).toFixed(1)}KB`);
    log(`  Frames: ${frames}`);
    log(`  Expected: ~30 frames (10fps x 3s)`);

    if (frames >= 20 && frames <= 40) {
      log(`  ✓ Frame count is correct`);
      log(`\n  Please open ${outputPath} to verify it animates!`);
    } else {
      log(`  ✗ Frame count unexpected: ${frames}`);
    }
  } else {
    log('ERROR: GIF file not created');
  }

  app.quit();
}

app.whenReady().then(() => run().catch(e => { log(e.stack); app.quit(); }));
app.on('window-all-closed', () => {});
