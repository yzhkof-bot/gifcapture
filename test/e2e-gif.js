/**
 * E2E test - GIF recording flow
 * Run via: npx electron test/e2e-gif.js
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(os.tmpdir(), 'gifcapture-e2e-gif');

let exitCode = 0;
function log(msg) { console.log(`[E2E] ${msg}`); }
function logErr(msg) { console.error(`[E2E ERROR] ${msg}`); exitCode = 1; }

async function runE2E() {
  if (process.platform === 'darwin') app.dock.hide();
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  log('=== E2E: GIF Recording Flow ===\n');

  // Step 1: Test avfoundation device detection
  log('Step 1: Testing screen device detection...');
  const { GifRecorder } = require(path.join(ROOT, 'dist/main/capture/gif-recorder'));
  const recorder = new GifRecorder();

  // Access private method via prototype
  const deviceIndex = await recorder['findMacScreenDevice'](0);
  log(`  Screen 0 -> avfoundation device index: ${deviceIndex}`);

  if (typeof deviceIndex !== 'number' || deviceIndex < 0) {
    logErr(`Invalid device index: ${deviceIndex}`);
  } else {
    log('  ✓ Device detection OK');
  }

  // Step 2: Record a short GIF (2 seconds of a small region)
  log('\nStep 2: Recording 2-second GIF...');
  const outputPath = path.join(OUTPUT_DIR, 'test-recording.gif');
  const region = { x: 0, y: 0, width: 200, height: 150 };

  try {
    await recorder.startRecording(region, {
      fps: 5,
      maxDuration: 10,
      quality: 20,
      outputPath: outputPath,
    }, 0);

    log('  Recording started...');
    log(`  isRecording: ${recorder.isRecording}`);

    if (!recorder.isRecording) {
      logErr('Recorder should be in recording state');
    }

    // Wait 2 seconds
    await new Promise(r => setTimeout(r, 2000));

    log('  Stopping recording...');
    const savedPath = await recorder.stopRecording();
    log(`  Recording stopped. Output: ${savedPath}`);

    // Verify GIF file
    await new Promise(r => setTimeout(r, 500)); // Wait for file flush

    if (fs.existsSync(savedPath)) {
      const size = fs.statSync(savedPath).size;
      log(`  GIF file size: ${(size / 1024).toFixed(1)}KB`);

      // Check GIF magic bytes
      const header = Buffer.alloc(6);
      const fd = fs.openSync(savedPath, 'r');
      fs.readSync(fd, header, 0, 6, 0);
      fs.closeSync(fd);

      const magic = header.toString('ascii', 0, 3);
      const version = header.toString('ascii', 3, 6);

      if (magic === 'GIF') {
        log(`  GIF format: ${magic}${version}`);
        log('  ✓ Valid GIF file');
      } else {
        logErr(`Not a valid GIF file. Magic: ${header.toString('hex')}`);
      }

      if (size < 100) {
        logErr(`GIF file too small (${size} bytes), likely empty or broken`);
      } else {
        log('  ✓ GIF has content');
      }
    } else {
      logErr(`GIF file not found at ${savedPath}`);
    }

  } catch (err) {
    logErr(`GIF recording failed: ${err.message}\n${err.stack}`);
  }

  // Step 3: Test recorder state after stop
  log('\nStep 3: Verifying recorder state after stop...');
  log(`  isRecording: ${recorder.isRecording}`);
  if (recorder.isRecording) {
    logErr('Recorder should not be recording after stop');
  } else {
    log('  ✓ Recorder correctly stopped');
  }

  // Cleanup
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
