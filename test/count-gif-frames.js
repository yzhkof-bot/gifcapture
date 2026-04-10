/**
 * Properly count GIF frames by parsing the GIF89a format
 */
const fs = require('fs');
const path = require('path');

function countGifFrames(filePath) {
  const data = fs.readFileSync(filePath);

  // Verify GIF header
  const header = data.toString('ascii', 0, 6);
  if (header !== 'GIF87a' && header !== 'GIF89a') {
    return { error: 'Not a GIF file', header };
  }

  const width = data.readUInt16LE(6);
  const height = data.readUInt16LE(8);
  const packed = data[10];
  const hasGCT = (packed >> 7) & 1;
  const gctSize = hasGCT ? 3 * Math.pow(2, (packed & 7) + 1) : 0;

  let pos = 13 + gctSize; // Skip header + global color table
  let frames = 0;

  while (pos < data.length) {
    const blockType = data[pos];

    if (blockType === 0x3b) {
      // GIF Trailer
      break;
    } else if (blockType === 0x2c) {
      // Image Descriptor - this is a frame
      frames++;
      pos += 9; // Skip image descriptor header (9 bytes)

      const localPacked = data[pos];
      pos++;
      const hasLCT = (localPacked >> 7) & 1;
      if (hasLCT) {
        const lctSize = 3 * Math.pow(2, (localPacked & 7) + 1);
        pos += lctSize;
      }

      // Skip LZW minimum code size
      pos++;

      // Skip sub-blocks
      while (pos < data.length) {
        const subBlockSize = data[pos];
        pos++;
        if (subBlockSize === 0) break;
        pos += subBlockSize;
      }
    } else if (blockType === 0x21) {
      // Extension block
      pos++; // Skip extension introducer
      const extType = data[pos];
      pos++;

      // Skip sub-blocks
      while (pos < data.length) {
        const subBlockSize = data[pos];
        pos++;
        if (subBlockSize === 0) break;
        pos += subBlockSize;
      }
    } else {
      pos++;
    }
  }

  return { frames, width, height, format: header, fileSize: data.length };
}

// Check all GIF files on desktop
const desktopPath = path.join(require('os').homedir(), 'Desktop');
const gifFiles = fs.readdirSync(desktopPath).filter(f => f.endsWith('.gif') && f.startsWith('gifcapture'));

for (const f of gifFiles) {
  const fullPath = path.join(desktopPath, f);
  const result = countGifFrames(fullPath);
  console.log(`\n${f}:`);
  console.log(`  ${JSON.stringify(result)}`);
}

// Also check any test outputs
const testPaths = [
  path.join(desktopPath, 'gifcapture-debug.gif'),
  path.join(desktopPath, 'gifcapture-verify.gif'),
];

for (const p of testPaths) {
  if (fs.existsSync(p)) {
    const result = countGifFrames(p);
    console.log(`\n${path.basename(p)}:`);
    console.log(`  ${JSON.stringify(result)}`);
  }
}
