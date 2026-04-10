/**
 * E2E test - Simulates the full screenshot flow programmatically.
 * Run via: npx electron test/e2e-screenshot.js
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, BrowserWindow, screen: electronScreen, ipcMain } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(os.tmpdir(), 'gifcapture-e2e-test');

let exitCode = 0;

function log(msg) {
  console.log(`[E2E] ${msg}`);
}

function logErr(msg) {
  console.error(`[E2E ERROR] ${msg}`);
  exitCode = 1;
}

async function runE2E() {
  if (process.platform === 'darwin') {
    app.dock.hide();
  }

  // Clean output dir
  if (fs.existsSync(OUTPUT_DIR)) {
    fs.rmSync(OUTPUT_DIR, { recursive: true });
  }

  log('=== E2E: Full Screenshot Flow ===\n');

  // Step 1: Capture screens
  log('Step 1: Capturing screens...');
  const { getAllMonitors } = require(path.join(ROOT, 'dist/main/display/monitor'));
  const { captureAllScreens } = require(path.join(ROOT, 'dist/main/capture/screenshot'));
  const monitors = getAllMonitors();
  log(`  Found ${monitors.length} monitor(s)`);

  const screenshots = await captureAllScreens(monitors);
  for (const [id, buf] of screenshots) {
    log(`  Monitor ${id}: captured ${(buf.length / 1024).toFixed(0)}KB`);
  }

  // Step 2: Create overlay window and simulate selection
  log('\nStep 2: Creating overlay window...');
  const primary = monitors[0];
  const screenshotBuffer = screenshots.get(primary.id);

  const win = new BrowserWindow({
    x: primary.bounds.x,
    y: primary.bounds.y,
    width: primary.bounds.width,
    height: primary.bounds.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false, // Don't show - we'll simulate
    webPreferences: {
      preload: path.join(ROOT, 'dist/overlay/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const htmlPath = path.join(ROOT, 'dist/overlay/renderer/index.html');
  await win.loadFile(htmlPath);
  log('  Overlay HTML loaded');

  // Send screenshot data
  const dataUrl = `data:image/png;base64,${screenshotBuffer.toString('base64')}`;
  win.webContents.send('screenshot:data', {
    screenshotDataUrl: dataUrl,
    monitorId: primary.id,
    scaleFactor: primary.scaleFactor,
    mode: 'screenshot',
  });
  log('  Screenshot data sent to overlay');

  // Wait for image to load in the renderer
  await new Promise(r => setTimeout(r, 1000));

  // Simulate selection via executeJavaScript
  log('\nStep 3: Simulating region selection...');
  const selectionResult = await win.webContents.executeJavaScript(`
    new Promise((resolve) => {
      // Check if gifcapture bridge is available
      if (!window.gifcapture) {
        resolve({ error: 'gifcapture bridge not available' });
        return;
      }

      // Check if screenshot was received
      const canvas = document.getElementById('overlay-canvas');
      if (!canvas) {
        resolve({ error: 'canvas not found' });
        return;
      }

      resolve({
        hasBridge: true,
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
        hasToolbar: !!document.getElementById('annotation-toolbar'),
      });
    });
  `);

  log(`  Bridge: ${selectionResult.hasBridge ? 'OK' : 'MISSING - ' + selectionResult.error}`);
  log(`  Canvas: ${selectionResult.canvasWidth}x${selectionResult.canvasHeight}`);
  log(`  Toolbar: ${selectionResult.hasToolbar ? 'OK' : 'MISSING'}`);

  if (selectionResult.error) {
    logErr(`Overlay bridge error: ${selectionResult.error}`);
  }

  // Listen for IPC selection result
  const selectionPromise = new Promise((resolve) => {
    ipcMain.once('selection:done', (_event, result) => {
      resolve(result);
    });
    // timeout
    setTimeout(() => resolve(null), 5000);
  });

  // Simulate mouse events to create a selection
  log('  Simulating mouse drag (100,100) -> (500,400)...');
  await win.webContents.executeJavaScript(`
    const canvas = document.getElementById('overlay-canvas');

    // Simulate mousedown
    canvas.dispatchEvent(new MouseEvent('mousedown', {
      clientX: 100, clientY: 100, bubbles: true
    }));

    // Simulate mousemove
    canvas.dispatchEvent(new MouseEvent('mousemove', {
      clientX: 300, clientY: 250, bubbles: true
    }));
    canvas.dispatchEvent(new MouseEvent('mousemove', {
      clientX: 500, clientY: 400, bubbles: true
    }));

    // Simulate mouseup
    canvas.dispatchEvent(new MouseEvent('mouseup', {
      clientX: 500, clientY: 400, bubbles: true
    }));
  `);

  log('  Mouse events dispatched');

  // After mouseup in screenshot mode, toolbar should appear
  // Simulate clicking confirm button
  await new Promise(r => setTimeout(r, 500));

  log('  Checking toolbar visibility...');
  const toolbarVisible = await win.webContents.executeJavaScript(`
    const toolbar = document.getElementById('annotation-toolbar');
    const style = window.getComputedStyle(toolbar);
    style.display !== 'none';
  `);
  log(`  Toolbar visible: ${toolbarVisible}`);

  if (!toolbarVisible) {
    logErr('Toolbar should be visible after selection');
  }

  // Click confirm
  log('  Clicking confirm button...');
  await win.webContents.executeJavaScript(`
    document.getElementById('btn-confirm').click();
  `);

  const result = await selectionPromise;
  if (result) {
    log(`\n  Selection result received:`);
    log(`    Region: ${JSON.stringify(result.region)}`);
    log(`    Monitor: ${result.monitorId}`);
    log(`    Annotations: ${result.annotations.length}`);
    log(`    Mode: ${result.mode}`);

    // Step 4: Crop and save
    log('\nStep 4: Cropping and saving...');
    const sharp = require('sharp');
    const { applyAnnotations } = require(path.join(ROOT, 'dist/main/annotation/renderer'));
    const { getOutputPath } = require(path.join(ROOT, 'dist/main/output/filesystem'));

    const metadata = await sharp(screenshotBuffer).metadata();
    log(`  Full screenshot: ${metadata.width}x${metadata.height}`);

    // Clamp region to image bounds
    const region = {
      left: Math.max(0, Math.min(result.region.x, metadata.width - 1)),
      top: Math.max(0, Math.min(result.region.y, metadata.height - 1)),
      width: Math.min(result.region.width, metadata.width - result.region.x),
      height: Math.min(result.region.height, metadata.height - result.region.y),
    };

    if (region.width <= 0 || region.height <= 0) {
      logErr(`Invalid crop region: ${JSON.stringify(region)}`);
    } else {
      let cropped = await sharp(screenshotBuffer)
        .extract(region)
        .png()
        .toBuffer();

      log(`  Cropped: ${region.width}x${region.height} (${(cropped.length / 1024).toFixed(0)}KB)`);

      const outPath = getOutputPath('screenshot', OUTPUT_DIR);
      fs.writeFileSync(outPath, cropped);
      log(`  Saved: ${outPath}`);

      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
        log('  ✓ File saved successfully');
      } else {
        logErr('File save failed');
      }
    }
  } else {
    logErr('No selection result received (timeout)');
  }

  win.close();

  // Cleanup
  if (fs.existsSync(OUTPUT_DIR)) {
    fs.rmSync(OUTPUT_DIR, { recursive: true });
  }

  log(`\n=== E2E Complete (exit code: ${exitCode}) ===`);
  process.exitCode = exitCode;
  app.quit();
}

app.whenReady().then(() => {
  runE2E().catch((err) => {
    logErr(`Unhandled error: ${err.message}\n${err.stack}`);
    process.exitCode = 1;
    app.quit();
  });
});

app.on('window-all-closed', () => {});
