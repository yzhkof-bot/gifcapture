/**
 * Worker Thread for GIF encoding.
 * Runs gif-encoder-2 off the main thread so ffmpeg pipe I/O is never blocked.
 */
import { parentPort } from 'worker_threads';
import * as fs from 'fs';
import GifEncoder from 'gif-encoder-2';

let encoder: InstanceType<typeof GifEncoder> | null = null;
let writeStream: fs.WriteStream | null = null;
let framesEncoded = 0;

parentPort!.on('message', (msg: { type: string; [key: string]: any }) => {
  switch (msg.type) {
    case 'init': {
      framesEncoded = 0;
      encoder = new GifEncoder(msg.width, msg.height, 'neuquant');
      encoder.setDelay(Math.round(1000 / msg.fps));
      encoder.setQuality(msg.quality);
      encoder.setRepeat(0);

      writeStream = fs.createWriteStream(msg.outputPath);
      encoder.createReadStream().pipe(writeStream);
      encoder.start();
      break;
    }

    case 'frame': {
      if (encoder) {
        const frame = Buffer.isBuffer(msg.data)
          ? msg.data
          : Buffer.from(msg.data.buffer, msg.data.byteOffset, msg.data.byteLength);
        encoder.addFrame(frame);
        framesEncoded += 1;
        parentPort!.postMessage({ type: 'progress', framesEncoded });
      }
      break;
    }

    case 'finish': {
      // Set up listener before finishing to avoid missing the event
      if (writeStream) {
        writeStream.once('finish', () => {
          parentPort!.postMessage({ type: 'finished' });
        });
      }

      if (encoder) {
        encoder.finish();
        encoder = null;
      }

      if (!writeStream) {
        parentPort!.postMessage({ type: 'finished' });
      }
      break;
    }
  }
});
