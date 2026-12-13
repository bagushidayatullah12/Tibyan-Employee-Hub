// scripts/generate-badge.mjs
// Master Brand Asset Generator for Tibyan Employee Hub.
// Reads the source emblem (`public/Emerald Three-Person Unity Emblem.png`) and
// deterministically generates all vector (.svg, Android .xml) and raster (.png, .ico)
// brand assets across Web, PWA, Push Notification Badges, and Android APK resources.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE_PNG_PATH = path.join(ROOT_DIR, 'public', 'Emerald Three-Person Unity Emblem.png');

// Official brand palette derived from Emerald Three-Person Unity Emblem
const PALETTE = {
  darkEmerald: [1, 87, 65],       // #015741
  brightEmerald: [4, 142, 104],   // #048E68
  darkEmeraldHex: '#015741',
  brightEmeraldHex: '#048E68',
  darkBgHex: '#0C1914',
  darkBg: [12, 25, 20],
  luminousDarkHex: '#10B981',
  luminousDark: [16, 185, 129],
  luminousBrightHex: '#34D399',
  luminousBright: [52, 211, 153],
  white: [255, 255, 255],
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function fmt(n) {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

// ============================================================================
// PNG Codec (Pure Node.js with zlib)
// ============================================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createChunk(type, data) {
  const len = data.length;
  const chunk = Buffer.alloc(len + 12);
  chunk.writeUInt32BE(len, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + len)), 8 + len);
  return chunk;
}

function encodePng(width, height, buffer, channels = 4) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = channels === 4 ? 6 : 2; // 6 = RGBA, 2 = RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const outRow = y * (stride + 1);
    raw[outRow] = 0; // filter None
    buffer.copy(raw, outRow + 1, y * stride, (y + 1) * stride);
  }

  const deflated = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    createChunk('IHDR', ihdr),
    createChunk('IDAT', deflated),
    createChunk('IEND', Buffer.alloc(0)),
  ]);
}

function decodePng(filePath) {
  const buf = fs.readFileSync(filePath);
  let off = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idatChunks = [];

  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }

  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const out = Buffer.alloc(width * height * bpp);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[rowIn + x];
      const a = x >= bpp ? out[rowOut + x - bpp] : 0;
      const b = y > 0 ? out[rowOut - stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[rowOut - stride + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 0xff;
      out[rowOut + x] = recon;
    }
  }

  return { width, height, bpp, data: out };
}

function createIcoFromPngBuffers(entries) {
  // ICO header (6 bytes) + directory entries (16 bytes each) + PNG payloads
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  const parts = [header];
  for (let i = 0; i < count; i += 1) {
    const { size, png } = entries[i];
    const dirOff = 6 + i * 16;
    header[dirOff] = size >= 256 ? 0 : size;
    header[dirOff + 1] = size >= 256 ? 0 : size;
    header[dirOff + 2] = 0; // palette
    header[dirOff + 3] = 0; // reserved
    header.writeUInt16LE(1, dirOff + 4); // planes
    header.writeUInt16LE(32, dirOff + 6); // bpp
    header.writeUInt32LE(png.length, dirOff + 8);
    header.writeUInt32LE(offset, dirOff + 12);
    parts.push(png);
    offset += png.length;
  }
  return Buffer.concat(parts);
}

// ============================================================================
// Source Analysis & Foreground Extraction
// ============================================================================

function extractForeground(src) {
  const { width, height, bpp, data } = src;
  const rgba = Buffer.alloc(width * height * 4);
  const alphaField = new Float32Array(width * height);
  const darkField = new Float32Array(width * height);

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  const bgVal = 254;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sIdx = (y * width + x) * bpp;
      const r = data[sIdx];
      const g = data[sIdx + 1];
      const b = data[sIdx + 2];

      let alpha = clamp((bgVal - r) / (bgVal - 2.5), 0, 1);
      if (alpha <= 0.025) alpha = 0;
      else if (alpha >= 0.96) alpha = 1;

      const pIdx = y * width + x;
      alphaField[pIdx] = alpha;

      let fgR = r;
      let fgG = g;
      let fgB = b;
      if (alpha > 0 && alpha < 1) {
        fgR = clamp((r - (1 - alpha) * bgVal) / alpha, 0, 255);
        fgG = clamp((g - (1 - alpha) * bgVal) / alpha, 0, 255);
        fgB = clamp((b - (1 - alpha) * bgVal) / alpha, 0, 255);
      } else if (alpha === 0) {
        fgR = 0;
        fgG = 0;
        fgB = 0;
      }

      const dIdx = pIdx * 4;
      rgba[dIdx] = Math.round(fgR);
      rgba[dIdx + 1] = Math.round(fgG);
      rgba[dIdx + 2] = Math.round(fgB);
      rgba[dIdx + 3] = Math.round(alpha * 255);

      const fold = clamp((114.5 - fgG) / 40 + 0.5, 0, 1);
      darkField[pIdx] = Math.min(alpha, fold);

      if (alpha > 0.08) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  return {
    width,
    height,
    rgba,
    alphaField,
    darkField,
    bbox: {
      minX,
      maxX,
      minY,
      maxY,
      w: maxX - minX + 1,
      h: maxY - minY + 1,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    },
  };
}

// ============================================================================
// Vector Contour Extraction (Marching Squares -> Cyclic RDP -> Smooth Cubic Bezier)
// ============================================================================

function marchingSquares(field, w, h, iso = 0.5) {
  const segments = [];
  const interp = (v1, v2) => {
    const d = v2 - v1;
    if (Math.abs(d) < 1e-6) return 0.5;
    return clamp((iso - v1) / d, 0, 1);
  };

  for (let y = 0; y < h - 1; y += 1) {
    const row0 = y * w;
    const row1 = (y + 1) * w;
    for (let x = 0; x < w - 1; x += 1) {
      const tl = field[row0 + x];
      const tr = field[row0 + x + 1];
      const br = field[row1 + x + 1];
      const bl = field[row1 + x];
      const code =
        (tl >= iso ? 8 : 0) |
        (tr >= iso ? 4 : 0) |
        (br >= iso ? 2 : 0) |
        (bl >= iso ? 1 : 0);
      if (code === 0 || code === 15) continue;

      const top = () => [x + interp(tl, tr), y];
      const right = () => [x + 1, y + interp(tr, br)];
      const bottom = () => [x + interp(bl, br), y + 1];
      const left = () => [x, y + interp(tl, bl)];

      switch (code) {
        case 1: segments.push([left(), bottom()]); break;
        case 2: segments.push([bottom(), right()]); break;
        case 3: segments.push([left(), right()]); break;
        case 4: segments.push([right(), top()]); break;
        case 5: {
          const center = (tl + tr + br + bl) * 0.25;
          if (center >= iso) {
            segments.push([left(), top()]);
            segments.push([right(), bottom()]);
          } else {
            segments.push([left(), bottom()]);
            segments.push([right(), top()]);
          }
          break;
        }
        case 6: segments.push([bottom(), top()]); break;
        case 7: segments.push([left(), top()]); break;
        case 8: segments.push([top(), left()]); break;
        case 9: segments.push([top(), bottom()]); break;
        case 10: {
          const center = (tl + tr + br + bl) * 0.25;
          if (center >= iso) {
            segments.push([top(), right()]);
            segments.push([bottom(), left()]);
          } else {
            segments.push([top(), left()]);
            segments.push([bottom(), right()]);
          }
          break;
        }
        case 11: segments.push([top(), right()]); break;
        case 12: segments.push([right(), left()]); break;
        case 13: segments.push([right(), bottom()]); break;
        case 14: segments.push([bottom(), left()]); break;
        default: break;
      }
    }
  }

  const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  const adj = new Map();
  for (let i = 0; i < segments.length; i += 1) {
    const k = key(segments[i][0]);
    if (!adj.has(k)) adj.set(k, []);
    adj.get(k).push(i);
  }

  const used = new Uint8Array(segments.length);
  const loops = [];
  for (let i = 0; i < segments.length; i += 1) {
    if (used[i]) continue;
    const loop = [];
    let cur = i;
    while (cur !== -1 && !used[cur]) {
      used[cur] = 1;
      loop.push(segments[cur][0]);
      const endK = key(segments[cur][1]);
      const cands = adj.get(endK) || [];
      let next = -1;
      for (const c of cands) {
        if (!used[c]) {
          next = c;
          break;
        }
      }
      cur = next;
    }
    if (loop.length >= 12) loops.push(loop);
  }

  return loops;
}

function rdpOpen(pts, eps) {
  if (pts.length <= 2) return pts;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  let maxDist = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i];
    let dist;
    if (lenSq < 1e-9) {
      dist = Math.hypot(p[0] - a[0], p[1] - a[1]);
    } else {
      const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq, 0, 1);
      dist = Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
    }
    if (dist > maxDist) {
      maxDist = dist;
      idx = i;
    }
  }
  if (maxDist > eps) {
    const left = rdpOpen(pts.slice(0, idx + 1), eps);
    const right = rdpOpen(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

function rdpClosed(pts, eps) {
  let idx0 = 0;
  let idx1 = 0;
  let maxD = -1;
  const step = Math.max(1, Math.floor(pts.length / 80));
  for (let i = 0; i < pts.length; i += step) {
    for (let j = i + 1; j < pts.length; j += step) {
      const d = (pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2;
      if (d > maxD) {
        maxD = d;
        idx0 = i;
        idx1 = j;
      }
    }
  }
  const ordered = pts.slice(idx0).concat(pts.slice(0, idx0));
  const split = (idx1 - idx0 + pts.length) % pts.length;
  const h1 = rdpOpen(ordered.slice(0, split + 1), eps);
  const h2 = rdpOpen(ordered.slice(split).concat([ordered[0]]), eps);
  return h1.slice(0, -1).concat(h2.slice(0, -1));
}

function analyzeLoop(pts) {
  let signedArea2 = 0;
  let perim = 0;
  let cxAcc = 0;
  let cyAcc = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const cross = p[0] * q[1] - q[0] * p[1];
    signedArea2 += cross;
    cxAcc += (p[0] + q[0]) * cross;
    cyAcc += (p[1] + q[1]) * cross;
    perim += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  const area = Math.abs(signedArea2) * 0.5;
  const cx = cxAcc / (3 * signedArea2);
  const cy = cyAcc / (3 * signedArea2);
  const circ = (4 * Math.PI * area) / (perim * perim);
  const r = Math.sqrt(area / Math.PI);
  return { area, perim, circ, cx, cy, r };
}

function normVec(dx, dy) {
  const len = Math.hypot(dx, dy);
  return len < 1e-9 ? [0, 0] : [dx / len, dy / len];
}

function circleToPathD(cx, cy, r) {
  const k = r * 0.55228475;
  return (
    `M ${fmt(cx)} ${fmt(cy - r)} ` +
    `C ${fmt(cx + k)} ${fmt(cy - r)} ${fmt(cx + r)} ${fmt(cy - k)} ${fmt(cx + r)} ${fmt(cy)} ` +
    `C ${fmt(cx + r)} ${fmt(cy + k)} ${fmt(cx + k)} ${fmt(cy + r)} ${fmt(cx)} ${fmt(cy + r)} ` +
    `C ${fmt(cx - k)} ${fmt(cy + r)} ${fmt(cx - r)} ${fmt(cy + k)} ${fmt(cx - r)} ${fmt(cy)} ` +
    `C ${fmt(cx - r)} ${fmt(cy - k)} ${fmt(cx - k)} ${fmt(cy - r)} ${fmt(cx)} ${fmt(cy - r)} Z`
  );
}

function loopToCubicPathD(pts) {
  const n = pts.length;
  const isCorner = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const uIn = normVec(curr[0] - prev[0], curr[1] - prev[1]);
    const uOut = normVec(next[0] - curr[0], next[1] - curr[1]);
    const dot = uIn[0] * uOut[0] + uIn[1] * uOut[1];
    if (dot < 0.65) isCorner[i] = 1;
  }

  let d = `M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const pPrev = pts[(i - 1 + n) % n];
    const pNext = pts[(i + 2) % n];
    const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);

    let outDir;
    let h1;
    if (isCorner[i]) {
      outDir = normVec(p1[0] - p0[0], p1[1] - p0[1]);
      h1 = segLen * 0.16;
    } else {
      outDir = normVec(p1[0] - pPrev[0], p1[1] - pPrev[1]);
      h1 = segLen * 0.3;
    }

    let inDir;
    let h2;
    if (isCorner[(i + 1) % n]) {
      inDir = normVec(p1[0] - p0[0], p1[1] - p0[1]);
      h2 = segLen * 0.16;
    } else {
      inDir = normVec(pNext[0] - p0[0], pNext[1] - p0[1]);
      h2 = segLen * 0.3;
    }

    const cp1x = p0[0] + outDir[0] * h1;
    const cp1y = p0[1] + outDir[1] * h1;
    const cp2x = p1[0] - inDir[0] * h2;
    const cp2y = p1[1] - inDir[1] * h2;
    d += ` C ${fmt(cp1x)} ${fmt(cp1y)} ${fmt(cp2x)} ${fmt(cp2y)} ${fmt(p1[0])} ${fmt(p1[1])}`;
  }
  return `${d} Z`;
}

function buildVectorLayers(extracted) {
  const outerRaw = marchingSquares(extracted.alphaField, extracted.width, extracted.height, 0.5);
  const darkRaw = marchingSquares(extracted.darkField, extracted.width, extracted.height, 0.5);

  const heads = [];
  const brightRibbons = [];
  const darkFolds = [];

  for (const loop of outerRaw) {
    const st = analyzeLoop(loop);
    if (st.circ >= 0.9) {
      heads.push({ cx: st.cx, cy: st.cy, r: st.r });
    } else {
      brightRibbons.push(rdpClosed(loop, 1.35));
    }
  }

  for (const loop of darkRaw) {
    const st = analyzeLoop(loop);
    if (st.circ < 0.9) {
      darkFolds.push(rdpClosed(loop, 1.35));
    }
  }

  return { heads, brightRibbons, darkFolds };
}

function transformLayers(layers, bbox, viewSize, targetSpan) {
  const scale = targetSpan / Math.max(bbox.w, bbox.h);
  const half = viewSize / 2;
  const mapPt = ([x, y]) => [half + (x - bbox.cx) * scale, half + (y - bbox.cy) * scale];

  const heads = layers.heads.map((h) => {
    const [cx, cy] = mapPt([h.cx, h.cy]);
    return { cx, cy, r: h.r * scale };
  });
  const brightPaths = layers.brightRibbons.map((pts) => loopToCubicPathD(pts.map(mapPt)));
  const darkPaths = layers.darkFolds.map((pts) => loopToCubicPathD(pts.map(mapPt)));
  const headPaths = heads.map((h) => circleToPathD(h.cx, h.cy, h.r));

  return { heads, headPaths, brightPaths, darkPaths };
}

// ============================================================================
// Vector Writers (SVG & Android XML)
// ============================================================================

function writeSvgFiles(layers, bbox) {
  // 1. public/tibyan-icon.svg (512x512 white rounded card)
  {
    const t = transformLayers(layers, bbox, 512, 380);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="112" fill="#FFFFFF" />
  <rect x="4" y="4" width="504" height="504" rx="108" fill="none" stroke="${PALETTE.brightEmeraldHex}" stroke-width="4" stroke-opacity="0.14" />
  <g fill="${PALETTE.brightEmeraldHex}">
${t.brightPaths.map((d) => `    <path d="${d}" />`).join('\n')}
  </g>
  <g fill="${PALETTE.darkEmeraldHex}">
${t.darkPaths.map((d) => `    <path d="${d}" />`).join('\n')}
${t.heads.map((h) => `    <circle cx="${fmt(h.cx)}" cy="${fmt(h.cy)}" r="${fmt(h.r)}" />`).join('\n')}
  </g>
</svg>
`;
    fs.writeFileSync(path.join(ROOT_DIR, 'public', 'tibyan-icon.svg'), svg, 'utf-8');
  }

  // 2. public/tibyan-logo-transparent.svg (512x512 transparent background)
  {
    const t = transformLayers(layers, bbox, 512, 420);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <g fill="${PALETTE.brightEmeraldHex}">
${t.brightPaths.map((d) => `    <path d="${d}" />`).join('\n')}
  </g>
  <g fill="${PALETTE.darkEmeraldHex}">
${t.darkPaths.map((d) => `    <path d="${d}" />`).join('\n')}
${t.heads.map((h) => `    <circle cx="${fmt(h.cx)}" cy="${fmt(h.cy)}" r="${fmt(h.r)}" />`).join('\n')}
  </g>
</svg>
`;
    fs.writeFileSync(path.join(ROOT_DIR, 'public', 'tibyan-logo-transparent.svg'), svg, 'utf-8');
  }

  // 3. public/tibyan-logo-dark.svg (512x512 dark emerald-ink card)
  {
    const t = transformLayers(layers, bbox, 512, 380);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="112" fill="${PALETTE.darkBgHex}" />
  <rect x="4" y="4" width="504" height="504" rx="108" fill="none" stroke="${PALETTE.luminousDarkHex}" stroke-width="4" stroke-opacity="0.22" />
  <g fill="${PALETTE.luminousBrightHex}">
${t.brightPaths.map((d) => `    <path d="${d}" />`).join('\n')}
  </g>
  <g fill="${PALETTE.luminousDarkHex}">
${t.darkPaths.map((d) => `    <path d="${d}" />`).join('\n')}
${t.heads.map((h) => `    <circle cx="${fmt(h.cx)}" cy="${fmt(h.cy)}" r="${fmt(h.r)}" />`).join('\n')}
  </g>
</svg>
`;
    fs.writeFileSync(path.join(ROOT_DIR, 'public', 'tibyan-logo-dark.svg'), svg, 'utf-8');
  }

  // 4. public/tibyan-badge.svg (96x96 monochrome white silhouette)
  {
    const t = transformLayers(layers, bbox, 96, 76);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
  <g fill="#FFFFFF">
${t.brightPaths.map((d) => `    <path d="${d}" />`).join('\n')}
${t.heads.map((h) => `    <circle cx="${fmt(h.cx)}" cy="${fmt(h.cy)}" r="${fmt(h.r)}" />`).join('\n')}
  </g>
</svg>
`;
    fs.writeFileSync(path.join(ROOT_DIR, 'public', 'tibyan-badge.svg'), svg, 'utf-8');
  }
}

function writeAndroidVectorXmls(layers, bbox) {
  // 5. android/app/src/main/res/drawable/ic_stat_tibyan.xml (24dp monochrome white)
  {
    const t = transformLayers(layers, bbox, 24, 20);
    const allPaths = [...t.brightPaths, ...t.headPaths];
    const xml = `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <!-- Monochrome status bar icon: Tibyan Emerald Three-Person Unity Emblem -->
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="${allPaths.join(' ')}" />
</vector>
`;
    fs.writeFileSync(
      path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_stat_tibyan.xml'),
      xml,
      'utf-8'
    );
  }

  // 6. Adaptive Icon Foreground Vector (108dp, qualified + unqualified drawable/)
  {
    const t = transformLayers(layers, bbox, 108, 56);
    const darkCompound = [...t.darkPaths, ...t.headPaths].join(' ');
    const brightCompound = t.brightPaths.join(' ');
    const xml = `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="${PALETTE.brightEmeraldHex}"
        android:pathData="${brightCompound}" />
    <path
        android:fillColor="${PALETTE.darkEmeraldHex}"
        android:pathData="${darkCompound}" />
</vector>
`;
    fs.writeFileSync(
      path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_launcher_foreground.xml'),
      xml,
      'utf-8'
    );
    fs.writeFileSync(
      path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'drawable-v24', 'ic_launcher_foreground.xml'),
      xml,
      'utf-8'
    );

    // Monochrome adaptive icon mask for Android 13+ (API 33+) within 56/108 safe zone
    const monoPaths = [...t.brightPaths, ...t.headPaths];
    const monoXml = `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FF000000"
        android:pathData="${monoPaths.join(' ')}" />
</vector>
`;
    fs.writeFileSync(
      path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_launcher_monochrome.xml'),
      monoXml,
      'utf-8'
    );
  }

  // 7. android/app/src/main/res/drawable/ic_launcher_background.xml (clean solid #FFFFFF)
  {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M0,0h108v108h-108z" />
</vector>
`;
    fs.writeFileSync(
      path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_launcher_background.xml'),
      xml,
      'utf-8'
    );
  }

  // 8. Canonical Adaptive Icon XMLs (mipmap-anydpi-v26 & mipmap-anydpi-v33)
  {
    const v26Xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;
    const v33Xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;
    const v26Dir = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26');
    const v33Dir = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v33');
    fs.mkdirSync(v26Dir, { recursive: true });
    fs.mkdirSync(v33Dir, { recursive: true });
    fs.writeFileSync(path.join(v26Dir, 'ic_launcher.xml'), v26Xml, 'utf-8');
    fs.writeFileSync(path.join(v26Dir, 'ic_launcher_round.xml'), v26Xml, 'utf-8');
    fs.writeFileSync(path.join(v33Dir, 'ic_launcher.xml'), v33Xml, 'utf-8');
    fs.writeFileSync(path.join(v33Dir, 'ic_launcher_round.xml'), v33Xml, 'utf-8');
  }
}

// ============================================================================
// Supersampled Raster Renderer (Area-Averaging from Decontaminated RGBA Source)
// ============================================================================

function sampleSourceBox(extracted, sx0, sy0, sx1, sy1) {
  const { width, height, rgba } = extracted;
  const xStart = clamp(Math.floor(sx0), 0, width - 1);
  const xEnd = clamp(Math.floor(sx1), 0, width - 1);
  const yStart = clamp(Math.floor(sy0), 0, height - 1);
  const yEnd = clamp(Math.floor(sy1), 0, height - 1);

  if (sx1 <= 0 || sy1 <= 0 || sx0 >= width || sy0 >= height) {
    return [0, 0, 0, 0];
  }

  let accR = 0;
  let accG = 0;
  let accB = 0;
  let accA = 0;
  let totalArea = 0;

  for (let sy = yStart; sy <= yEnd; sy += 1) {
    const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
    if (wy <= 0) continue;
    for (let sx = xStart; sx <= xEnd; sx += 1) {
      const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
      if (wx <= 0) continue;
      const area = wx * wy;
      const idx = (sy * width + sx) * 4;
      const a = rgba[idx + 3] / 255;
      accR += rgba[idx] * a * area;
      accG += rgba[idx + 1] * a * area;
      accB += rgba[idx + 2] * a * area;
      accA += a * area;
      totalArea += area;
    }
  }

  if (totalArea <= 0 || accA <= 1e-6) return [0, 0, 0, 0];
  const outA = accA / totalArea;
  return [
    clamp(accR / accA, 0, 255),
    clamp(accG / accA, 0, 255),
    clamp(accB / accA, 0, 255),
    clamp(outA, 0, 1),
  ];
}

function roundedRectSdf(x, y, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(x - cx) - (halfW - radius);
  const qy = Math.abs(y - cy) - (halfH - radius);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - radius;
}

function blendOver(dstR, dstG, dstB, dstA, srcR, srcG, srcB, srcA) {
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 1e-6) return [0, 0, 0, 0];
  const r = (srcR * srcA + dstR * dstA * (1 - srcA)) / outA;
  const g = (srcG * srcA + dstG * dstA * (1 - srcA)) / outA;
  const b = (srcB * srcA + dstB * dstA * (1 - srcA)) / outA;
  return [r, g, b, outA];
}

function renderRaster(extracted, opts) {
  const {
    width,
    height,
    emblemRatio,
    shape = 'transparent', // 'transparent' | 'square' | 'rounded' | 'circle'
    cardInsetRatio = 0,
    cornerRatio = 0.21875,
    bgColor = [255, 255, 255],
    borderColor = null,
    borderAlpha = 0.14,
    borderWidthRatio = 4 / 512,
    mode = 'original', // 'original' | 'dark' | 'white'
    channels = 4,
  } = opts;

  const { bbox } = extracted;
  const minDim = Math.min(width, height);
  const targetSpan = minDim * emblemRatio;
  const srcMax = Math.max(bbox.w, bbox.h);
  const srcPerDest = srcMax / targetSpan;
  const destCx = width / 2;
  const destCy = height / 2;

  const halfCard = (minDim * (1 - cardInsetRatio * 2)) / 2;
  const radius = halfCard * 2 * cornerRatio;
  const borderWidth = Math.max(1, minDim * borderWidthRatio);

  const buf = Buffer.alloc(width * height * channels);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;

      let outR = 0;
      let outG = 0;
      let outB = 0;
      let outA = 0;

      // 1. Background / Card shape
      if (shape === 'square') {
        outR = bgColor[0];
        outG = bgColor[1];
        outB = bgColor[2];
        outA = 1;
      } else if (shape === 'rounded') {
        const d = roundedRectSdf(px, py, destCx, destCy, halfCard, halfCard, radius);
        const cardCov = clamp(0.5 - d, 0, 1);
        if (cardCov > 0) {
          outR = bgColor[0];
          outG = bgColor[1];
          outB = bgColor[2];
          outA = cardCov;
          if (borderColor) {
            const innerD = d + borderWidth;
            const borderCov = clamp(0.5 - d, 0, 1) - clamp(0.5 - innerD, 0, 1);
            if (borderCov > 0) {
              const blended = blendOver(
                outR,
                outG,
                outB,
                outA,
                borderColor[0],
                borderColor[1],
                borderColor[2],
                borderCov * borderAlpha
              );
              [outR, outG, outB, outA] = blended;
            }
          }
        }
      } else if (shape === 'circle') {
        const dist = Math.hypot(px - destCx, py - destCy);
        const d = dist - halfCard;
        const cardCov = clamp(0.5 - d, 0, 1);
        if (cardCov > 0) {
          outR = bgColor[0];
          outG = bgColor[1];
          outB = bgColor[2];
          outA = cardCov;
          if (borderColor) {
            const innerD = d + borderWidth;
            const borderCov = clamp(0.5 - d, 0, 1) - clamp(0.5 - innerD, 0, 1);
            if (borderCov > 0) {
              const blended = blendOver(
                outR,
                outG,
                outB,
                outA,
                borderColor[0],
                borderColor[1],
                borderColor[2],
                borderCov * borderAlpha
              );
              [outR, outG, outB, outA] = blended;
            }
          }
        }
      }

      // 2. Sample emblem box
      const sx0 = bbox.cx + (x - destCx) * srcPerDest;
      const sx1 = bbox.cx + (x + 1 - destCx) * srcPerDest;
      const sy0 = bbox.cy + (y - destCy) * srcPerDest;
      const sy1 = bbox.cy + (y + 1 - destCy) * srcPerDest;

      let [fgR, fgG, fgB, fgA] = sampleSourceBox(extracted, sx0, sy0, sx1, sy1);

      if (fgA > 0) {
        if (mode === 'white') {
          fgR = 255;
          fgG = 255;
          fgB = 255;
        } else if (mode === 'dark') {
          // Map dark emerald (#015741, G=87) -> #10B981 and bright emerald (#048E68, G=142) -> #34D399
          const t = clamp((fgG - 87) / (142 - 87), 0, 1);
          fgR = PALETTE.luminousDark[0] + (PALETTE.luminousBright[0] - PALETTE.luminousDark[0]) * t;
          fgG = PALETTE.luminousDark[1] + (PALETTE.luminousBright[1] - PALETTE.luminousDark[1]) * t;
          fgB = PALETTE.luminousDark[2] + (PALETTE.luminousBright[2] - PALETTE.luminousDark[2]) * t;
        }

        // Clip emblem inside card bounds if rounded/circle
        if (shape === 'rounded' || shape === 'circle') {
          fgA *= outA;
        }

        [outR, outG, outB, outA] = blendOver(outR, outG, outB, outA, fgR, fgG, fgB, fgA);
      }

      const idx = (y * width + x) * channels;
      if (channels === 3) {
        buf[idx] = Math.round(clamp(outR, 0, 255));
        buf[idx + 1] = Math.round(clamp(outG, 0, 255));
        buf[idx + 2] = Math.round(clamp(outB, 0, 255));
      } else {
        buf[idx] = Math.round(clamp(outR, 0, 255));
        buf[idx + 1] = Math.round(clamp(outG, 0, 255));
        buf[idx + 2] = Math.round(clamp(outB, 0, 255));
        buf[idx + 3] = Math.round(clamp(outA * 255, 0, 255));
      }
    }
  }

  return encodePng(width, height, buf, channels);
}

// ============================================================================
// Main Build Pipeline
// ============================================================================

function main() {
  if (!fs.existsSync(SOURCE_PNG_PATH)) {
    throw new Error(`Source emblem PNG not found: ${SOURCE_PNG_PATH}`);
  }

  console.log('[brand-assets] Decoding source emblem:', path.relative(ROOT_DIR, SOURCE_PNG_PATH));
  const rawSrc = decodePng(SOURCE_PNG_PATH);
  const extracted = extractForeground(rawSrc);
  console.log(
    `[brand-assets] Source ${extracted.width}x${extracted.height}, emblem bbox ${extracted.bbox.w}x${extracted.bbox.h} centered at (${extracted.bbox.cx}, ${extracted.bbox.cy})`
  );

  // 1. Vector SVGs & Android Vector XMLs
  const layers = buildVectorLayers(extracted);
  writeSvgFiles(layers, extracted.bbox);
  writeAndroidVectorXmls(layers, extracted.bbox);
  console.log('[brand-assets] Generated SVG and Android Vector XML assets.');

  const publicDir = path.join(ROOT_DIR, 'public');

  // 2. Standard Rounded Card PNGs (matching public/tibyan-icon.svg)
  const roundedCardSizes = [16, 32, 48, 72, 96, 128, 144, 192, 256, 384, 512, 1024];
  const icoBuffers = [];
  for (const size of roundedCardSizes) {
    const png = renderRaster(extracted, {
      width: size,
      height: size,
      emblemRatio: size <= 48 ? 0.78 : 380 / 512,
      shape: 'rounded',
      bgColor: PALETTE.white,
      borderColor: PALETTE.brightEmerald,
      borderAlpha: 0.14,
    });
    fs.writeFileSync(path.join(publicDir, `tibyan-icon-${size}.png`), png);
    if (size === 16 || size === 32 || size === 48) {
      icoBuffers.push({ size, png });
    }
  }

  // 3. Full-bleed Opaque Apple Touch Icons (152x152, 180x180)
  for (const size of [152, 180]) {
    const png = renderRaster(extracted, {
      width: size,
      height: size,
      emblemRatio: 0.76,
      shape: 'square',
      bgColor: PALETTE.white,
    });
    fs.writeFileSync(path.join(publicDir, `tibyan-icon-${size}.png`), png);
  }

  // 4. Maskable PWA Icons (opaque square, emblem safely within inner 80% circle)
  for (const size of [192, 512]) {
    const png = renderRaster(extracted, {
      width: size,
      height: size,
      emblemRatio: 0.62,
      shape: 'square',
      bgColor: PALETTE.white,
    });
    fs.writeFileSync(path.join(publicDir, `tibyan-icon-maskable-${size}.png`), png);
  }

  // 5. Transparent & Dark PNG Variants
  for (const size of [192, 512]) {
    const png = renderRaster(extracted, {
      width: size,
      height: size,
      emblemRatio: 420 / 512,
      shape: 'transparent',
    });
    fs.writeFileSync(path.join(publicDir, `tibyan-logo-transparent-${size}.png`), png);
  }

  const dark512 = renderRaster(extracted, {
    width: 512,
    height: 512,
    emblemRatio: 380 / 512,
    shape: 'rounded',
    bgColor: PALETTE.darkBg,
    borderColor: PALETTE.luminousDark,
    borderAlpha: 0.22,
    mode: 'dark',
  });
  fs.writeFileSync(path.join(publicDir, 'tibyan-logo-dark-512.png'), dark512);

  // 6. Notification Status Bar Badges (Monochrome pure #FFFFFF on transparent)
  for (const size of [72, 96]) {
    const png = renderRaster(extracted, {
      width: size,
      height: size,
      emblemRatio: 76 / 96,
      shape: 'transparent',
      mode: 'white',
    });
    fs.writeFileSync(path.join(publicDir, `tibyan-badge-${size}.png`), png);
  }

  // 7. Multi-Resolution favicon.ico (16x16, 32x32, 48x48)
  fs.writeFileSync(path.join(publicDir, 'favicon.ico'), createIcoFromPngBuffers(icoBuffers));

  // 8. Android Mipmap Launcher Icons
  const resDir = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res');
  const densities = [
    { dir: 'mipmap-mdpi', launcher: 48, fg: 108 },
    { dir: 'mipmap-hdpi', launcher: 72, fg: 162 },
    { dir: 'mipmap-xhdpi', launcher: 96, fg: 216 },
    { dir: 'mipmap-xxhdpi', launcher: 144, fg: 324 },
    { dir: 'mipmap-xxxhdpi', launcher: 192, fg: 432 },
  ];

  for (const d of densities) {
    const outDir = path.join(resDir, d.dir);
    fs.writeFileSync(
      path.join(outDir, 'ic_launcher.png'),
      renderRaster(extracted, {
        width: d.launcher,
        height: d.launcher,
        emblemRatio: 0.68,
        shape: 'rounded',
        cardInsetRatio: 0.04,
        bgColor: PALETTE.white,
        borderColor: PALETTE.brightEmerald,
        borderAlpha: 0.14,
      })
    );
    fs.writeFileSync(
      path.join(outDir, 'ic_launcher_round.png'),
      renderRaster(extracted, {
        width: d.launcher,
        height: d.launcher,
        emblemRatio: 0.64,
        shape: 'circle',
        cardInsetRatio: 0.04,
        bgColor: PALETTE.white,
        borderColor: PALETTE.brightEmerald,
        borderAlpha: 0.14,
      })
    );
    fs.writeFileSync(
      path.join(outDir, 'ic_launcher_foreground.png'),
      renderRaster(extracted, {
        width: d.fg,
        height: d.fg,
        emblemRatio: 56 / 108,
        shape: 'transparent',
      })
    );
  }

  // 9. Android Native Splash Screens (11 density/orientation buckets)
  const splashTargets = [
    { dir: 'drawable', w: 480, h: 320 },
    { dir: 'drawable-land-mdpi', w: 480, h: 320 },
    { dir: 'drawable-land-hdpi', w: 800, h: 480 },
    { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
    { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
    { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
    { dir: 'drawable-port-mdpi', w: 320, h: 480 },
    { dir: 'drawable-port-hdpi', w: 480, h: 800 },
    { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
    { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
    { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  ];

  for (const sp of splashTargets) {
    const outPath = path.join(resDir, sp.dir, 'splash.png');
    const png = renderRaster(extracted, {
      width: sp.w,
      height: sp.h,
      emblemRatio: 0.24,
      shape: 'square',
      bgColor: PALETTE.white,
      channels: 3,
    });
    fs.writeFileSync(outPath, png);
  }

  console.log('[brand-assets] Successfully generated all Web, PWA, Badge, and Android Native logo assets.');
}

main();
