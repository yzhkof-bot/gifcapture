/**
 * Diagnose GIF recording - check frame count and ffmpeg output
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');
const { spawn, execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(os.tmpdir(), 'gifcapture-diag');

function log(msg) { console.log(`[DIAG] ${msg}`); }

async function findScreenDevice() {
  return new Promise((resolve) => {
    execFile('ffmpeg', ['-f', 'avfoundation', '-list_devices', 'true', '-i', ''],
      (_err, _stdout, stderr) => {
        const lines = (stderr || '').split('\n');
        for (const line of lines) {
          const match = line.match(/\[(\d+)\]\s+Capture screen 0/);
          if (match) { resolve(parseInt(match[1], 10)); return; }
        }
        resolve(4);
      });
  });
}

async function runDiag() {
  if (process.platform === 'darwin') app.dock.hide();
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const deviceIndex = await findScreenDevice();
  log(`Screen device index: ${deviceIndex}`);

  // Test 1: Check raw ffmpeg output - how many bytes per second?
  log('\n=== Test 1: Raw ffmpeg frame output ===');
  const width = 200, height = 150, fps = 10;
  const bytesPerFrame = width * height * 4;
  log(`Expected bytes per frame (${width}x${height} RGBA): ${bytesPerFrame}`);

  const ffmpegArgs = [
    '-f', 'avfoundation',
    '-framerate', String(fps),
    '-capture_cursor', '1',
    '-i', `${deviceIndex}:none`,
    '-vf', `crop=${width}:${height}:0:0`,
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-an',
    '-t', '3',  // Record 3 seconds then stop
    'pipe:1',
  ];

  log(`ffmpeg args: ${ffmpegArgs.join(' ')}`);

  const result = await new Promise((resolve) => {
    const ffmpeg = spawn('ffmpeg', ffmpegArgs);
    let totalBytes = 0;
    let frameCount = 0;
    let accumulated = Buffer.alloc(0);
    let stderrOutput = '';

    ffmpeg.stdout.on('data', (chunk) => {
      totalBytes += chunk.length;
      accumulated = Buffer.concat([accumulated, chunk]);
      while (accumulated.length >= bytesPerFrame) {
        frameCount++;
        accumulated = accumulated.subarray(bytesPerFrame);
      }
    });

    ffmpeg.stderr.on('data', (data) => {
      stderrOutput += data.toString();
    });

    ffmpeg.on('close', (code) => {
      resolve({ totalBytes, frameCount, code, stderrOutput });
    });

    // Safety timeout
    setTimeout(() => {
      ffmpeg.kill('SIGKILL');
    }, 10000);
  });

  log(`  ffmpeg exit code: ${result.code}`);
  log(`  Total bytes received: ${result.totalBytes}`);
  log(`  Complete frames: ${result.frameCount}`);
  log(`  Expected ~${fps * 3} frames for 3s at ${fps}fps`);

  if (result.frameCount === 0) {
    log('\n  ffmpeg stderr (last 500 chars):');
    log('  ' + result.stderrOutput.slice(-500).replace(/\n/g, '\n  '));
  }

  // Test 2: Manually create a multi-frame GIF to verify encoder works
  log('\n=== Test 2: Manual multi-frame GIF encoding ===');
  const GifEncoder = require('gif-encoder-2');

  const encoder = new GifEncoder(100, 100, 'neuquant');
  encoder.setDelay(100); // 100ms per frame
  encoder.setQuality(10);
  encoder.setRepeat(0);

  const manualGifPath = path.join(OUTPUT_DIR, 'manual-test.gif');
  const writeStream = fs.createWriteStream(manualGifPath);
  encoder.createReadStream().pipe(writeStream);
  encoder.start();

  // Create 10 frames with different colors
  for (let i = 0; i < 10; i++) {
    const frame = Buffer.alloc(100 * 100 * 4);
    for (let p = 0; p < 100 * 100; p++) {
      const offset = p * 4;
      frame[offset] = (i * 25) % 256;       // R varies
      frame[offset + 1] = (100 + i * 15) % 256; // G varies
      frame[offset + 2] = 100;               // B constant
      frame[offset + 3] = 255;               // A
    }
    encoder.addFrame(frame);
  }
  encoder.finish();

  await new Promise(r => writeStream.on('finish', r));
  const manualSize = fs.statSync(manualGifPath).size;
  log(`  Manual GIF: ${manualSize} bytes`);

  // Count frames in the GIF
  const gifData = fs.readFileSync(manualGifPath);
  let gifFrames = 0;
  for (let i = 0; i < gifData.length - 1; i++) {
    // GIF frame separator: 0x00 0x2C (image descriptor) after graphics control
    if (gifData[i] === 0x2c) gifFrames++;
  }
  log(`  Frame markers (0x2C) found: ${gifFrames}`);
  if (gifFrames >= 10) {
    log('  ✓ Encoder produces multiple frames correctly');
  } else {
    log(`  ✗ Expected 10 frames, found ${gifFrames}`);
  }

  // Test 3: Use GifRecorder with debug logging
  log('\n=== Test 3: GifRecorder with frame counting ===');
  const recorderGifPath = path.join(OUTPUT_DIR, 'recorder-test.gif');

  // Patch GifRecorder to count frames
  const { GifRecorder } = require(path.join(ROOT, 'dist/main/capture/gif-recorder'));
  const recorder = new GifRecorder();

  // Monkey-patch to count frames
  let recorderFrameCount = 0;
  const origStart = recorder.startRecording.bind(recorder);

  await recorder.startRecording(
    { x: 0, y: 0, width: 200, height: 150 },
    { fps: 10, maxDuration: 30, quality: 20, outputPath: recorderGifPath },
    0
  );

  // Monitor frames by checking ffmpeg stdout
  log('  Recording for 3 seconds...');
  await new Promise(r => setTimeout(r, 3000));

  log('  Stopping...');
  await recorder.stopRecording();
  await new Promise(r => setTimeout(r, 500));

  if (fs.existsSync(recorderGifPath)) {
    const recSize = fs.statSync(recorderGifPath).size;
    log(`  Recorder GIF: ${(recSize / 1024).toFixed(1)}KB`);

    const recGifData = fs.readFileSync(recorderGifPath);
    let recFrames = 0;
    for (let i = 0; i < recGifData.length - 1; i++) {
      if (recGifData[i] === 0x2c) recFrames++;
    }
    log(`  Frame markers found: ${recFrames}`);

    if (recFrames > 1) {
      log('  ✓ GIF has multiple frames');
    } else {
      log('  ✗ GIF appears to have only 1 frame - THIS IS THE BUG');
    }
  } else {
    log('  ✗ GIF file not created');
  }

  // Cleanup
  if (fs.existsSync(OUTPUT_DIR)) fs.rmSync(OUTPUT_DIR, { recursive: true });

  log('\n=== Diagnosis Complete ===');
  app.quit();
}

app.whenReady().then(() => {
  runDiag().catch((err) => {
    log(`Error: ${err.message}\n${err.stack}`);
    app.quit();
  });
});
app.on('window-all-closed', () => {});
