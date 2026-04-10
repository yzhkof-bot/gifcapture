const fs = require('fs');
const path = require('path');

function analyzeGif(filePath) {
  const data = fs.readFileSync(filePath);
  const header = data.toString('ascii', 0, 6);
  const width = data.readUInt16LE(6);
  const height = data.readUInt16LE(8);
  const packed = data[10];
  const hasGCT = (packed >> 7) & 1;
  const gctSize = hasGCT ? 3 * Math.pow(2, (packed & 7) + 1) : 0;

  let pos = 13 + gctSize;
  let frames = 0;
  const delays = [];

  while (pos < data.length) {
    const blockType = data[pos];

    if (blockType === 0x3b) break;
    else if (blockType === 0x21) {
      pos++;
      const extType = data[pos];
      pos++;

      if (extType === 0xf9) {
        // Graphics Control Extension - contains delay
        const blockSize = data[pos];
        pos++;
        if (blockSize >= 4) {
          const delay = data.readUInt16LE(pos + 1); // delay in centiseconds
          delays.push(delay);
          pos += blockSize;
        }
        const term = data[pos]; pos++;
      } else {
        while (pos < data.length) {
          const sz = data[pos]; pos++;
          if (sz === 0) break;
          pos += sz;
        }
      }
    } else if (blockType === 0x2c) {
      frames++;
      pos += 9;
      const localPacked = data[pos]; pos++;
      const hasLCT = (localPacked >> 7) & 1;
      if (hasLCT) pos += 3 * Math.pow(2, (localPacked & 7) + 1);
      pos++;
      while (pos < data.length) {
        const sz = data[pos]; pos++;
        if (sz === 0) break;
        pos += sz;
      }
    } else {
      pos++;
    }
  }

  console.log(`File: ${path.basename(filePath)}`);
  console.log(`  Size: ${(data.length / 1024).toFixed(1)}KB`);
  console.log(`  Dimensions: ${width}x${height}`);
  console.log(`  Frames: ${frames}`);
  console.log(`  Delay values (centiseconds): ${delays.slice(0, 10).join(', ')}${delays.length > 10 ? '...' : ''}`);
  console.log(`  Unique delays: ${[...new Set(delays)]}`);
  console.log(`  Total duration: ${delays.reduce((a,b) => a+b, 0) / 100}s`);
  console.log(`  Expected delay for 10fps: 10 centiseconds`);
  console.log('');
}

const desktopPath = path.join(require('os').homedir(), 'Desktop');
['gifcapture-debug.gif', 'gifcapture-verify.gif'].forEach(f => {
  const p = path.join(desktopPath, f);
  if (fs.existsSync(p)) analyzeGif(p);
});

// Also check user's actual recordings
fs.readdirSync(desktopPath)
  .filter(f => f.startsWith('gifcapture_') && f.endsWith('.gif'))
  .forEach(f => analyzeGif(path.join(desktopPath, f)));
