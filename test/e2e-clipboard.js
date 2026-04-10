/**
 * E2E test - Clipboard functionality
 * Run via: npx electron test/e2e-clipboard.js
 */
const path = require('path');
const { app, clipboard, nativeImage } = require('electron');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');

let exitCode = 0;
function log(msg) { console.log(`[E2E] ${msg}`); }
function logErr(msg) { console.error(`[E2E ERROR] ${msg}`); exitCode = 1; }

async function runE2E() {
  if (process.platform === 'darwin') app.dock.hide();

  log('=== E2E: Clipboard Tests ===\n');

  // Step 1: Create a test PNG image
  log('Step 1: Creating test image...');
  const testImg = await sharp({
    create: {
      width: 100, height: 100, channels: 4,
      background: { r: 255, g: 0, b: 0, alpha: 1 }
    }
  }).png().toBuffer();
  log(`  Test image: ${testImg.length} bytes`);

  // Step 2: Copy to clipboard using our module
  log('Step 2: Copying image to clipboard...');
  const { copyImageToClipboard } = require(path.join(ROOT, 'dist/main/output/clipboard'));
  copyImageToClipboard(testImg);
  log('  Image copied');

  // Step 3: Read back from clipboard and verify
  log('Step 3: Verifying clipboard content...');
  const clipImage = clipboard.readImage();

  if (clipImage.isEmpty()) {
    logErr('Clipboard image is empty');
  } else {
    const size = clipImage.getSize();
    log(`  Clipboard image size: ${size.width}x${size.height}`);

    if (size.width === 100 && size.height === 100) {
      log('  ✓ Clipboard image dimensions correct');
    } else {
      logErr(`Expected 100x100, got ${size.width}x${size.height}`);
    }

    // Check the image has actual pixel data
    const pngData = clipImage.toPNG();
    if (pngData.length > 0) {
      log(`  ✓ Clipboard PNG data: ${pngData.length} bytes`);
    } else {
      logErr('Clipboard PNG data is empty');
    }
  }

  // Step 4: Test text clipboard (for GIF file path)
  log('\nStep 4: Testing text clipboard (file path)...');
  const { copyFilePathToClipboard } = require(path.join(ROOT, 'dist/main/output/clipboard'));
  const testPath = '/tmp/test-gifcapture.gif';
  copyFilePathToClipboard(testPath);

  const clipText = clipboard.readText();
  if (clipText === testPath) {
    log(`  ✓ Clipboard text: "${clipText}"`);
  } else {
    logErr(`Expected "${testPath}", got "${clipText}"`);
  }

  // Step 5: Full pipeline - capture, crop, copy to clipboard
  log('\nStep 5: Full pipeline - capture → crop → clipboard...');
  const { captureScreen } = require(path.join(ROOT, 'dist/main/capture/screenshot'));
  const { getAllMonitors } = require(path.join(ROOT, 'dist/main/display/monitor'));
  const monitors = getAllMonitors();
  const screenshot = await captureScreen(monitors[0]);
  const metadata = await sharp(screenshot).metadata();

  const cropped = await sharp(screenshot)
    .extract({ left: 0, top: 0, width: Math.min(300, metadata.width), height: Math.min(200, metadata.height) })
    .png()
    .toBuffer();

  copyImageToClipboard(cropped);
  const pipelineImage = clipboard.readImage();

  if (!pipelineImage.isEmpty()) {
    const pSize = pipelineImage.getSize();
    log(`  ✓ Pipeline clipboard image: ${pSize.width}x${pSize.height}`);
  } else {
    logErr('Pipeline clipboard image is empty');
  }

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
