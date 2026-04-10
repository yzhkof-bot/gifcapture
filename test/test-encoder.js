const fs = require('fs');
const path = require('path');
const os = require('os');
const GifEncoder = require('gif-encoder-2');

const width = 200, height = 150;
const outputPath = path.join(os.tmpdir(), 'encoder-test.gif');

const encoder = new GifEncoder(width, height, 'neuquant');
encoder.setDelay(100);
encoder.setQuality(10);
encoder.setRepeat(0);

const ws = fs.createWriteStream(outputPath);
encoder.createReadStream().pipe(ws);
encoder.start();

// Add exactly 10 frames
for (let i = 0; i < 10; i++) {
  const frame = Buffer.alloc(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const off = p * 4;
    frame[off] = (i * 25) % 256;
    frame[off+1] = 100;
    frame[off+2] = (255 - i * 25) % 256;
    frame[off+3] = 255;
  }
  encoder.addFrame(frame);
  console.log(`Added frame ${i+1}`);
}

encoder.finish();

ws.on('finish', () => {
  const data = fs.readFileSync(outputPath);
  const size = data.length;
  let markers = 0;
  for (let i = 0; i < data.length; i++) {
    if (data[i] === 0x2c) markers++;
  }
  console.log(`File: ${size} bytes, 0x2C markers: ${markers}`);
  console.log(`Expected: 10 frames`);
  fs.unlinkSync(outputPath);
});
