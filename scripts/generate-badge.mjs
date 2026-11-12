// scripts/generate-badge.mjs
// Generates a clean 96x96 PNG monochrome white badge on transparent background for Android Notification Bar
import fs from 'fs';
import zlib from 'zlib';

function createPng(width, height, pixelFn) {
  // PNG signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // 8-bit depth
  ihdrData[9] = 6; // RGBA color type
  ihdrData[10] = 0; // compression method
  ihdrData[11] = 0; // filter method
  ihdrData[12] = 0; // interlace method

  const ihdrChunk = createChunk('IHDR', ihdrData);

  // Raw image data with 1 filter byte (0 = None) per scanline
  const rowLength = width * 4;
  const rawData = Buffer.alloc((rowLength + 1) * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * (rowLength + 1);
    rawData[rowOffset] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const [r, g, b, a] = pixelFn(x, y);
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const deflated = zlib.deflateSync(rawData);
  const idatChunk = createChunk('IDAT', deflated);
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const length = data.length;
  const chunk = Buffer.alloc(length + 12);
  chunk.writeUInt32BE(length, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);

  const crc = calculateCrc(chunk.subarray(4, 8 + length));
  chunk.writeUInt32BE(crc >>> 0, 8 + length);
  return chunk;
}

function calculateCrc(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return crc ^ 0xffffffff;
}

// Draw stylized "T" monogram (pure white 255,255,255 on transparent 0)
const width = 96;
const height = 96;

const pngBuffer = createPng(width, height, (x, y) => {
  // Top bar: y from 22 to 34, x from 20 to 76
  const isTopBar = y >= 22 && y <= 34 && x >= 20 && x <= 76;
  // Vertical stem: y from 35 to 74, x from 42 to 54
  const isStem = y >= 35 && y <= 74 && x >= 42 && x <= 54;
  // Rounded corners on stem bottom
  const isStemBottom = y >= 70 && y <= 74 && (x < 44 || x > 52);

  if ((isTopBar || isStem) && !isStemBottom) {
    return [255, 255, 255, 255];
  }
  return [0, 0, 0, 0];
});

fs.writeFileSync('public/tibyan-badge-96.png', pngBuffer);
console.log('Successfully generated public/tibyan-badge-96.png (', pngBuffer.length, 'bytes )');
