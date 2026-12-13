import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const gradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
const pkgPath = path.join(rootDir, 'package.json');
const outputPath = path.join(rootDir, 'public', 'version.json');

let versionCode = 1;
let versionName = '1.0';
let webVersion = '0.0.0';

try {
  const gradleText = fs.readFileSync(gradlePath, 'utf-8');
  const codeMatch = gradleText.match(/\bversionCode\s+(\d+)/);
  const nameMatch = gradleText.match(/\bversionName\s+"([^"]+)"/);
  if (codeMatch) versionCode = Number(codeMatch[1]);
  if (nameMatch) versionName = nameMatch[1];
} catch {
  // fallback defaults
}

try {
  const pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  if (pkgJson?.version) webVersion = String(pkgJson.version);
} catch {
  // ignore
}

const manifest = {
  versionCode,
  versionName,
  webVersion,
  apkDownloadUrl: '/tibyan-employee-hub.apk',
  releaseNotes:
    'Pembaruan pemulihan otomatis push notification real-time pasca-restart / HP baru menyala (Direct Boot & BOOT_COMPLETED tanpa membuka aplikasi), bangun layar tidur, serta ringtone notifikasi khusus.',
  builtAt: new Date().toISOString(),
};

fs.writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');
console.log(
  `[version-manifest] Generated v${versionName} (versionCode=${versionCode}) -> public/version.json`
);
