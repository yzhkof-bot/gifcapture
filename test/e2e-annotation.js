/**
 * E2E test - Screenshot with annotations (arrow + text) - with debug
 * Run via: npx electron test/e2e-annotation.js
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, BrowserWindow, screen: electronScreen, ipcMain } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(os.tmpdir(), 'gifcapture-e2e-annotation');

let exitCode = 0;

function log(msg) { console.log(`[E2E] ${msg}`); }
function logErr(msg) { console.error(`[E2E ERROR] ${msg}`); exitCode = 1; }

async function runE2E() {
  if (process.platform === 'darwin') app.dock.hide();
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });

  log('=== E2E: Screenshot + Annotation Flow ===\n');

  const { getAllMonitors } = require(path.join(ROOT, 'dist/main/display/monitor'));
  const { captureAllScreens } = require(path.join(ROOT, 'dist/main/capture/screenshot'));
  const monitors = getAllMonitors();
  const screenshots = await captureAllScreens(monitors);
  const primary = monitors[0];
  const screenshotBuffer = screenshots.get(primary.id);

  const win = new BrowserWindow({
    x: primary.bounds.x, y: primary.bounds.y,
    width: primary.bounds.width, height: primary.bounds.height,
    frame: false, transparent: true, alwaysOnTop: true,
    skipTaskbar: true, hasShadow: false, show: false,
    webPreferences: {
      preload: path.join(ROOT, 'dist/overlay/preload.js'),
      contextIsolation: true, nodeIntegration: false,
    },
  });

  // Capture console errors from the renderer
  win.webContents.on('console-message', (_event, level, message) => {
    if (level >= 2) log(`  [renderer error] ${message}`);
  });

  await win.loadFile(path.join(ROOT, 'dist/overlay/renderer/index.html'));
  const dataUrl = `data:image/png;base64,${screenshotBuffer.toString('base64')}`;
  win.webContents.send('screenshot:data', {
    screenshotDataUrl: dataUrl,
    monitorId: primary.id,
    scaleFactor: primary.scaleFactor,
    mode: 'screenshot',
  });

  await new Promise(r => setTimeout(r, 1000));

  // Step 1: Make a selection
  log('Step 1: Creating selection...');
  await win.webContents.executeJavaScript(`
    const canvas = document.getElementById('overlay-canvas');
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, clientY: 100, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 500, clientY: 400, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('mouseup', { clientX: 500, clientY: 400, bubbles: true }));
    'done'
  `);
  await new Promise(r => setTimeout(r, 500));
  log('  Selection created');

  // Step 2: Click arrow tool
  log('Step 2: Activating arrow tool...');
  await win.webContents.executeJavaScript(`
    document.getElementById('btn-arrow').click();
    'done'
  `);
  await new Promise(r => setTimeout(r, 200));
  log('  Arrow tool activated');

  // Step 3: Draw arrow with try-catch
  log('Step 3: Drawing arrow...');
  try {
    const arrowResult = await win.webContents.executeJavaScript(`
      try {
        const canvas = document.getElementById('overlay-canvas');
        canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 150, clientY: 150, bubbles: true }));
        canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 350, clientY: 300, bubbles: true }));
        canvas.dispatchEvent(new MouseEvent('mouseup', { clientX: 350, clientY: 300, bubbles: true }));
        'arrow drawn ok'
      } catch(e) {
        'arrow error: ' + e.message
      }
    `);
    log(`  ${arrowResult}`);
  } catch (e) {
    logErr(`  Arrow drawing failed: ${e.message}`);
  }
  await new Promise(r => setTimeout(r, 300));

  // Step 4: Add text annotation
  log('Step 4: Adding text annotation...');
  try {
    await win.webContents.executeJavaScript(`
      document.getElementById('btn-text').click();
      'done'
    `);
    await new Promise(r => setTimeout(r, 200));

    await win.webContents.executeJavaScript(`
      try {
        const canvas = document.getElementById('overlay-canvas');
        canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 200, clientY: 350, bubbles: true }));
        'text click ok'
      } catch(e) {
        'text click error: ' + e.message
      }
    `);
    await new Promise(r => setTimeout(r, 300));

    await win.webContents.executeJavaScript(`
      try {
        const ti = document.getElementById('text-input');
        ti.value = 'Test Label';
        ti.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        'text entered ok'
      } catch(e) {
        'text enter error: ' + e.message
      }
    `);
    await new Promise(r => setTimeout(r, 300));
    log('  Text annotation added');
  } catch (e) {
    logErr(`  Text annotation failed: ${e.message}`);
  }

  // Step 5: Confirm
  log('Step 5: Confirming...');
  const selectionPromise = new Promise((resolve) => {
    ipcMain.once('selection:done', (_event, result) => resolve(result));
    setTimeout(() => resolve(null), 5000);
  });

  try {
    await win.webContents.executeJavaScript(`
      document.getElementById('btn-confirm').click();
      'done'
    `);
  } catch (e) {
    logErr(`  Confirm click failed: ${e.message}`);
  }

  const result = await selectionPromise;
  if (result) {
    log(`  Region: ${JSON.stringify(result.region)}`);
    log(`  Annotations: ${result.annotations.length}`);
    for (const ann of result.annotations) {
      if (ann.type === 'arrow') {
        log(`    Arrow: (${ann.from.x},${ann.from.y}) -> (${ann.to.x},${ann.to.y}) color=${ann.color}`);
      } else if (ann.type === 'text') {
        log(`    Text: "${ann.content}" at (${ann.position.x},${ann.position.y}) color=${ann.color}`);
      }
    }

    const hasArrow = result.annotations.some(a => a.type === 'arrow');
    const hasText = result.annotations.some(a => a.type === 'text');

    if (hasArrow) log('  ✓ Arrow annotation present');
    else logErr('Arrow annotation missing');

    if (hasText) log('  ✓ Text annotation present');
    else logErr('Text annotation missing');

    // Save annotated image
    log('\nStep 6: Saving annotated screenshot...');
    const sharp = require('sharp');
    const { applyAnnotations } = require(path.join(ROOT, 'dist/main/annotation/renderer'));
    const { getOutputPath } = require(path.join(ROOT, 'dist/main/output/filesystem'));

    const metadata = await sharp(screenshotBuffer).metadata();
    const region = {
      left: Math.max(0, Math.min(result.region.x, metadata.width - 1)),
      top: Math.max(0, Math.min(result.region.y, metadata.height - 1)),
      width: Math.min(result.region.width, metadata.width - result.region.x),
      height: Math.min(result.region.height, metadata.height - result.region.y),
    };

    let cropped = await sharp(screenshotBuffer).extract(region).png().toBuffer();
    cropped = await applyAnnotations(cropped, region.width, region.height, result.annotations);

    const outPath = getOutputPath('screenshot', OUTPUT_DIR);
    fs.writeFileSync(outPath, cropped);
    const size = fs.statSync(outPath).size;
    log(`  Saved: ${outPath} (${(size / 1024).toFixed(0)}KB)`);
    if (size > 0) log('  ✓ Annotated screenshot saved successfully');
    else logErr('Saved file is empty');
  } else {
    logErr('No selection result received (timeout)');
  }

  win.close();
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });

  log(`\n=== E2E Complete (exit code: ${exitCode}) ===`);
  process.exitCode = exitCode;
  app.quit();
}

app.whenReady().then(() => {
  runE2E().catch((err) => {
    logErr(`Unhandled: ${err.message}\n${err.stack}`);
    process.exitCode = 1;
    app.quit();
  });
});

app.on('window-all-closed', () => {});
