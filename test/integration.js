/**
 * Integration test script - run via: npx electron test/integration.js
 *
 * Tests the core screenshot pipeline:
 * 1. Monitor detection
 * 2. Screen capture
 * 3. Overlay window creation
 * 4. Image crop + save
 */
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, screen: electronScreen } = require('electron');

const ROOT = path.resolve(__dirname, '..');

const TESTS = [];
let passed = 0;
let failed = 0;

function test(name, fn) {
  TESTS.push({ name, fn });
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg || 'Assertion failed');
}

async function runTests() {
  for (const t of TESTS) {
    try {
      await t.fn();
      passed++;
      console.log(`  ✓ ${t.name}`);
    } catch (err) {
      failed++;
      console.error(`  ✗ ${t.name}: ${err.message}`);
    }
  }
  console.log(`\nResults: ${passed} passed, ${failed} failed`);
  app.quit();
}

// ============ Tests ============

test('Monitor detection returns at least 1 display', () => {
  const { getAllMonitors } = require(path.join(ROOT, 'dist/main/display/monitor'));
  const monitors = getAllMonitors();
  assert(monitors.length >= 1, `Expected >=1 monitors, got ${monitors.length}`);
  const m = monitors[0];
  assert(typeof m.id === 'number', 'monitor.id should be number');
  assert(m.bounds.width > 0, 'monitor width should be > 0');
  assert(m.bounds.height > 0, 'monitor height should be > 0');
  assert(typeof m.scaleFactor === 'number', 'scaleFactor should be number');
  console.log(`    monitors: ${monitors.map(m => `${m.bounds.width}x${m.bounds.height}@${m.scaleFactor}x (id=${m.id})`).join(', ')}`);
});

test('Region normalization works correctly', () => {
  const { normalizeRegion, scaleRegion, isValidRegion } = require(path.join(ROOT, 'dist/main/capture/region'));
  // dragging from bottom-right to top-left
  const r = normalizeRegion(200, 300, 100, 150);
  assert(r.x === 100, `Expected x=100, got ${r.x}`);
  assert(r.y === 150, `Expected y=150, got ${r.y}`);
  assert(r.width === 100, `Expected w=100, got ${r.width}`);
  assert(r.height === 150, `Expected h=150, got ${r.height}`);

  const scaled = scaleRegion(r, 2);
  assert(scaled.x === 200, `Scaled x should be 200, got ${scaled.x}`);
  assert(scaled.width === 200, `Scaled w should be 200, got ${scaled.width}`);

  assert(isValidRegion(r) === true, 'region should be valid');
  assert(isValidRegion({ x: 0, y: 0, width: 0, height: 0 }) === false, 'zero region should be invalid');
});

test('Screenshot capture works on macOS', async () => {
  if (process.platform !== 'darwin') {
    console.log('    (skipped - not macOS)');
    return;
  }
  const { captureScreen } = require(path.join(ROOT, 'dist/main/capture/screenshot'));
  const { getAllMonitors } = require(path.join(ROOT, 'dist/main/display/monitor'));
  const monitors = getAllMonitors();
  const buffer = await captureScreen(monitors[0]);
  assert(Buffer.isBuffer(buffer), 'Should return a Buffer');
  assert(buffer.length > 1000, `Screenshot too small: ${buffer.length} bytes`);
  // Check PNG magic bytes
  assert(buffer[0] === 0x89 && buffer[1] === 0x50, 'Should be a PNG file');
  console.log(`    screenshot size: ${(buffer.length / 1024).toFixed(0)}KB`);
});

test('Sharp can crop a screenshot', async () => {
  if (process.platform !== 'darwin') {
    console.log('    (skipped - not macOS)');
    return;
  }
  const sharp = require('sharp');
  const { captureScreen } = require(path.join(ROOT, 'dist/main/capture/screenshot'));
  const { getAllMonitors } = require(path.join(ROOT, 'dist/main/display/monitor'));
  const monitors = getAllMonitors();
  const buffer = await captureScreen(monitors[0]);

  const metadata = await sharp(buffer).metadata();
  console.log(`    full image: ${metadata.width}x${metadata.height}`);

  const cropW = Math.min(200, metadata.width);
  const cropH = Math.min(200, metadata.height);
  const cropped = await sharp(buffer)
    .extract({ left: 10, top: 10, width: cropW, height: cropH })
    .png()
    .toBuffer();

  assert(cropped.length > 0, 'Cropped buffer should not be empty');
  const croppedMeta = await sharp(cropped).metadata();
  assert(croppedMeta.width === cropW, `Expected width ${cropW}, got ${croppedMeta.width}`);
  assert(croppedMeta.height === cropH, `Expected height ${cropH}, got ${croppedMeta.height}`);
  console.log(`    cropped: ${croppedMeta.width}x${croppedMeta.height}`);
});

test('Annotation SVG compositing works', async () => {
  const sharp = require('sharp');
  const { applyAnnotations } = require(path.join(ROOT, 'dist/main/annotation/renderer'));

  // Create a small test image
  const testImg = await sharp({
    create: { width: 200, height: 200, channels: 4, background: { r: 100, g: 150, b: 200, alpha: 1 } }
  }).png().toBuffer();

  const annotated = await applyAnnotations(testImg, 200, 200, [
    { type: 'arrow', from: { x: 10, y: 10 }, to: { x: 100, y: 100 }, color: '#ff0000', strokeWidth: 3 },
    { type: 'text', position: { x: 50, y: 150 }, content: 'Hello', color: '#ffffff', fontSize: 16 },
  ]);

  assert(Buffer.isBuffer(annotated), 'Should return a Buffer');
  assert(annotated.length > testImg.length, 'Annotated image should be larger than plain');
  console.log(`    plain: ${testImg.length}B, annotated: ${annotated.length}B`);
});

test('Filesystem output path generation', () => {
  const { getOutputPath } = require(path.join(ROOT, 'dist/main/output/filesystem'));
  const os = require('os');
  const tmpDir = path.join(os.tmpdir(), 'gifcapture-test');

  const pngPath = getOutputPath('screenshot', tmpDir);
  assert(pngPath.endsWith('.png'), `Expected .png, got ${pngPath}`);
  assert(pngPath.includes('gifcapture_'), 'Should contain gifcapture_ prefix');
  assert(fs.existsSync(tmpDir), 'Output dir should be created');
  console.log(`    path: ${pngPath}`);

  const gifPath = getOutputPath('gif', tmpDir);
  assert(gifPath.endsWith('.gif'), `Expected .gif, got ${gifPath}`);

  // Cleanup
  fs.rmSync(tmpDir, { recursive: true });
});

test('Overlay HTML file exists and is valid', () => {
  const htmlPath = path.join(ROOT, 'dist/overlay/renderer/index.html');
  assert(fs.existsSync(htmlPath), `HTML not found at ${htmlPath}`);
  const html = fs.readFileSync(htmlPath, 'utf-8');
  assert(html.includes('overlay-canvas'), 'HTML should contain overlay-canvas');
  assert(html.includes('annotation-toolbar'), 'HTML should contain annotation-toolbar');
  assert(html.includes('overlay.js'), 'HTML should reference overlay.js');
});

test('Overlay JS file exists', () => {
  const jsPath = path.join(ROOT, 'dist/overlay/renderer/overlay.js');
  assert(fs.existsSync(jsPath), `overlay.js not found at ${jsPath}`);
  const js = fs.readFileSync(jsPath, 'utf-8');
  assert(js.includes('gifcapture'), 'overlay.js should reference gifcapture bridge');
});

test('Overlay window can be created and loads HTML', async () => {
  const monitors = electronScreen.getAllDisplays();
  const primary = monitors[0];

  const win = new BrowserWindow({
    x: primary.bounds.x,
    y: primary.bounds.y,
    width: 400,
    height: 300,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: {
      preload: path.join(ROOT, 'dist/overlay/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const htmlPath = path.join(ROOT, 'dist/overlay/renderer/index.html');

  await win.loadFile(htmlPath);
  const title = win.webContents.getTitle();
  assert(title === 'GifCapture Overlay', `Expected title 'GifCapture Overlay', got '${title}'`);

  // Check if the canvas element exists
  const hasCanvas = await win.webContents.executeJavaScript(
    `!!document.getElementById('overlay-canvas')`
  );
  assert(hasCanvas, 'Overlay should have canvas element');

  // Check if the toolbar exists
  const hasToolbar = await win.webContents.executeJavaScript(
    `!!document.getElementById('annotation-toolbar')`
  );
  assert(hasToolbar, 'Overlay should have annotation toolbar');

  win.close();
});

test('Config load returns valid defaults', () => {
  // We can't directly test loadConfig since it uses app.getPath
  // But we can verify the default config shape
  const { DEFAULT_CONFIG } = require(path.join(ROOT, 'dist/shared/constants'));
  assert(DEFAULT_CONFIG.hotkeys.screenshot === 'CommandOrControl+Shift+1', 'Default screenshot hotkey');
  assert(DEFAULT_CONFIG.hotkeys.gifRecord === 'CommandOrControl+Shift+2', 'Default gif hotkey');
  assert(DEFAULT_CONFIG.gif.fps === 10, 'Default GIF fps should be 10');
  assert(DEFAULT_CONFIG.gif.maxDuration === 30, 'Default max duration should be 30');
});

test('End-to-end screenshot: capture → crop → annotate → save', async () => {
  if (process.platform !== 'darwin') {
    console.log('    (skipped - not macOS)');
    return;
  }
  const sharp = require('sharp');
  const os = require('os');
  const { captureScreen } = require(path.join(ROOT, 'dist/main/capture/screenshot'));
  const { getAllMonitors } = require(path.join(ROOT, 'dist/main/display/monitor'));
  const { applyAnnotations } = require(path.join(ROOT, 'dist/main/annotation/renderer'));
  const { getOutputPath } = require(path.join(ROOT, 'dist/main/output/filesystem'));

  const monitors = getAllMonitors();
  const buffer = await captureScreen(monitors[0]);
  const meta = await sharp(buffer).metadata();

  // Crop a 300x200 region
  const cropW = Math.min(300, meta.width);
  const cropH = Math.min(200, meta.height);
  let cropped = await sharp(buffer)
    .extract({ left: 50, top: 50, width: cropW, height: cropH })
    .png()
    .toBuffer();

  // Add annotations
  cropped = await applyAnnotations(cropped, cropW, cropH, [
    { type: 'arrow', from: { x: 10, y: 10 }, to: { x: 150, y: 100 }, color: '#ff0000', strokeWidth: 3 },
    { type: 'text', position: { x: 20, y: 160 }, content: 'Test annotation', color: '#00ff00', fontSize: 14 },
  ]);

  // Save
  const tmpDir = path.join(os.tmpdir(), 'gifcapture-e2e');
  const outPath = getOutputPath('screenshot', tmpDir);
  fs.writeFileSync(outPath, cropped);

  assert(fs.existsSync(outPath), 'Output file should exist');
  const fileSize = fs.statSync(outPath).size;
  assert(fileSize > 0, 'Output file should not be empty');
  console.log(`    saved: ${outPath} (${(fileSize / 1024).toFixed(0)}KB)`);

  // Cleanup
  fs.rmSync(tmpDir, { recursive: true });
});

// ============ Runner ============

app.whenReady().then(() => {
  if (process.platform === 'darwin') {
    app.dock.hide();
  }
  console.log('\nGifCapture Integration Tests\n');
  runTests();
});

app.on('window-all-closed', () => {});
