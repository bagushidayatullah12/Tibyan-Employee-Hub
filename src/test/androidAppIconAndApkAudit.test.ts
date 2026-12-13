import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const rootDir = path.resolve(__dirname, '../../');

function readText(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function inspectPngColors(filePath: string): {
  width: number;
  height: number;
  emeraldPixels: number;
  capacitorBluePixels: number;
} {
  const buf = fs.readFileSync(filePath);
  expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);

  let off = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idatChunks: Buffer[] = [];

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

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 4;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const decoded = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const outStart = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const x = raw[rowStart + 1 + i];
      const a = i >= bpp ? decoded[outStart + i - bpp] : 0;
      const b = y > 0 ? decoded[outStart - stride + i] : 0;
      const c = y > 0 && i >= bpp ? decoded[outStart - stride + i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      decoded[outStart + i] = val;
    }
  }

  let emeraldPixels = 0;
  let capacitorBluePixels = 0;
  for (let i = 0; i < decoded.length; i += bpp) {
    const r = decoded[i];
    const g = decoded[i + 1];
    const b = decoded[i + 2];
    const a = bpp === 4 ? decoded[i + 3] : 255;
    if (a < 128) continue;
    if (g > r + 25 && g >= b) emeraldPixels += 1;
    if (b > r + 40 && b > g + 10) capacitorBluePixels += 1;
  }

  return { width, height, emeraldPixels, capacitorBluePixels };
}

describe('Android App Icon, Adaptive Icon Resources & Version Cache-Bust Audit', () => {
  it('increments Android versionCode >= 10 and synchronizes public/version.json to invalidate stale installer icon caches', () => {
    const gradle = readText('android/app/build.gradle');
    const codeMatch = gradle.match(/\bversionCode\s+(\d+)/);
    const nameMatch = gradle.match(/\bversionName\s+"([^"]+)"/);
    expect(codeMatch).not.toBeNull();
    expect(nameMatch).not.toBeNull();

    const versionCode = Number(codeMatch![1]);
    const versionName = nameMatch![1];
    expect(versionCode).toBeGreaterThanOrEqual(10);

    const manifest = JSON.parse(readText('public/version.json')) as {
      versionCode: number;
      versionName: string;
    };
    expect(manifest.versionCode).toBe(versionCode);
    expect(manifest.versionName).toBe(versionName);
  });

  it('uses canonical @drawable references in mipmap-anydpi-v26 and API 33 monochrome adaptive icons', () => {
    const v26Launcher = readText('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml');
    const v26Round = readText('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml');
    const v33Launcher = readText('android/app/src/main/res/mipmap-anydpi-v33/ic_launcher.xml');
    const v33Round = readText('android/app/src/main/res/mipmap-anydpi-v33/ic_launcher_round.xml');

    [v26Launcher, v26Round].forEach((xml) => {
      expect(xml).toContain('android:drawable="@drawable/ic_launcher_background"');
      expect(xml).toContain('android:drawable="@drawable/ic_launcher_foreground"');
      expect(xml).not.toContain('@color/ic_launcher_background');
      expect(xml).not.toContain('@mipmap/ic_launcher_foreground');
    });

    [v33Launcher, v33Round].forEach((xml) => {
      expect(xml).toContain('android:drawable="@drawable/ic_launcher_background"');
      expect(xml).toContain('android:drawable="@drawable/ic_launcher_foreground"');
      expect(xml).toContain('android:drawable="@drawable/ic_launcher_monochrome"');
    });
  });

  it('provides emerald Unity Emblem vector drawables in res/drawable without legacy blue colors', () => {
    const fgXml = readText('android/app/src/main/res/drawable/ic_launcher_foreground.xml');
    const bgXml = readText('android/app/src/main/res/drawable/ic_launcher_background.xml');
    const monoXml = readText('android/app/src/main/res/drawable/ic_launcher_monochrome.xml');
    const statXml = readText('android/app/src/main/res/drawable/ic_stat_tibyan.xml');

    expect(fgXml).toContain('#048E68');
    expect(fgXml).toContain('#015741');
    expect(bgXml).toContain('#FFFFFF');
    expect(monoXml).toContain('#FF000000');
    expect(statXml).toContain('#FFFFFFFF');

    const cap = JSON.parse(readText('capacitor.config.json')) as {
      plugins?: { LocalNotifications?: { smallIcon?: string } };
    };
    expect(cap.plugins?.LocalNotifications?.smallIcon).toBe('ic_stat_tibyan');
  });

  it('verifies every Android mipmap launcher PNG density contains emerald Unity Emblem and zero Capacitor blue pixels', () => {
    const densities = [
      { dir: 'mipmap-mdpi', size: 48, fg: 108 },
      { dir: 'mipmap-hdpi', size: 72, fg: 162 },
      { dir: 'mipmap-xhdpi', size: 96, fg: 216 },
      { dir: 'mipmap-xxhdpi', size: 144, fg: 324 },
      { dir: 'mipmap-xxxhdpi', size: 192, fg: 432 },
    ];

    for (const d of densities) {
      for (const file of ['ic_launcher.png', 'ic_launcher_round.png']) {
        const res = inspectPngColors(path.join(rootDir, 'android/app/src/main/res', d.dir, file));
        expect(res.width).toBe(d.size);
        expect(res.height).toBe(d.size);
        expect(res.emeraldPixels).toBeGreaterThan(20);
        expect(res.capacitorBluePixels).toBe(0);
      }

      const fgRes = inspectPngColors(
        path.join(rootDir, 'android/app/src/main/res', d.dir, 'ic_launcher_foreground.png')
      );
      expect(fgRes.width).toBe(d.fg);
      expect(fgRes.height).toBe(d.fg);
      expect(fgRes.emeraldPixels).toBeGreaterThan(50);
      expect(fgRes.capacitorBluePixels).toBe(0);
    }
  });
});
