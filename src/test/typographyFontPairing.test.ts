import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Typography Font Pairing — Plus Jakarta Sans 700 (Heading) & General Sans 400 (Body)', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf-8');
  const tailwindConfig = fs.readFileSync(path.join(rootDir, 'tailwind.config.js'), 'utf-8');
  const fontsCss = fs.readFileSync(path.join(rootDir, 'src/styles/fonts.css'), 'utf-8');
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
  const swJs = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf-8');

  it('declares Plus Jakarta Sans, General Sans, and Cairo @font-face blocks with self-hosted woff2', () => {
    expect(fontsCss).toContain("font-family: 'Plus Jakarta Sans'");
    expect(fontsCss).toContain("font-family: 'General Sans'");
    expect(fontsCss).toContain("font-family: 'Cairo'");
    expect(fontsCss).toContain('font-weight: 300 800');
    expect(fontsCss).toContain('font-display: swap');

    // Inter, Comfortaa and Geist Mono must be completely removed
    expect(fontsCss).not.toContain("font-family: 'Inter'");
    expect(fontsCss).not.toContain('inter-latin');
    expect(fontsCss).not.toContain('Comfortaa');
    expect(fontsCss).not.toContain('comfortaa');
    expect(fontsCss).not.toContain('Geist Mono');
    expect(fontsCss).not.toContain('geist-mono');
  });

  it('guarantees all font files exist on disk with valid wOF2 magic bytes and are precached in sw.js', () => {
    const urls = [...fontsCss.matchAll(/url\(['"]?(\/fonts\/[^'")]+)['"]?\)/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThanOrEqual(7);

    for (const fontUrl of urls) {
      const diskPath = path.join(rootDir, 'public', fontUrl.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Font file missing on disk: ${diskPath}`).toBe(true);
      const magic = fs.readFileSync(diskPath).subarray(0, 4).toString('ascii');
      expect(magic, `Invalid WOFF2 signature in ${fontUrl}`).toBe('wOF2');
      expect(swJs, `Font asset ${fontUrl} must be precached in STATIC_ASSETS of sw.js`).toContain(fontUrl);
    }

    // Legacy font woff2 files must not exist on disk
    expect(fs.existsSync(path.join(rootDir, 'public/fonts/inter-latin-var.woff2'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'public/fonts/inter-latin-ext-var.woff2'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'public/fonts/comfortaa-latin-var.woff2'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'public/fonts/comfortaa-latin-ext-var.woff2'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'public/fonts/comfortaa-vietnamese-var.woff2'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'public/fonts/geist-mono-latin-var.woff2'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'public/fonts/geist-mono-latin-ext-var.woff2'))).toBe(false);
  });

  it('uses service worker shell cache v10+ for clean cache invalidation', () => {
    expect(swJs).toMatch(/const CACHE_NAME = 'tibyan-hub-shell-v(1[0-9]|[2-9]\d)'/);
    expect(swJs).not.toContain('tibyan-hub-shell-v8');
    expect(swJs).not.toContain('inter-latin');
    expect(swJs).not.toContain('comfortaa');
    expect(swJs).not.toContain('geist-mono');
  });

  it('preloads critical heading and body variable fonts in index.html', () => {
    expect(indexHtml).toContain('<link rel="preload" href="/fonts/plus-jakarta-sans-latin-var.woff2" as="font" type="font/woff2" crossorigin />');
    expect(indexHtml).toContain('<link rel="preload" href="/fonts/general-sans-latin-var.woff2" as="font" type="font/woff2" crossorigin />');
    expect(indexHtml).not.toContain('inter-latin-var.woff2');
    expect(indexHtml).not.toContain('comfortaa');
  });

  it('does not reference Google Fonts, Comfortaa, or Geist Mono in runtime application code', () => {
    expect(indexHtml).not.toContain('fonts.googleapis.com');
    expect(indexHtml).not.toContain("'Inter'");
    expect(fontsCss).not.toContain('fonts.googleapis.com');
    expect(indexCss).not.toContain('fonts.googleapis.com');
    expect(indexCss).not.toContain("'Inter'");
    expect(indexCss).not.toContain('Comfortaa');
    expect(indexCss).not.toContain('Geist');
    expect(indexCss).not.toContain('geist');
    expect(tailwindConfig).not.toContain('"Inter"');
    expect(tailwindConfig).not.toContain('Comfortaa');
    expect(tailwindConfig).not.toContain('Geist');
    expect(tailwindConfig).not.toContain('geist');
  });

  it('configures CSS custom property tokens correctly in src/index.css', () => {
    expect(indexCss).toContain("--nx-font-heading:    'Plus Jakarta Sans'");
    expect(indexCss).toContain("--nx-font-display:    'Plus Jakarta Sans'");
    expect(indexCss).toContain("--nx-font-body:       'General Sans'");
    expect(indexCss).toContain("--nx-font-arabic:     'Cairo'");
    expect(indexCss).toContain("--nx-font-numeric:    'General Sans', sans-serif;");
    expect(indexCss).toContain('--nx-display-weight:  700;');

    // Heading tags (Plus Jakarta Sans 700)
    expect(indexCss).toContain('font-family: var(--nx-font-heading, var(--nx-font-display));');
    expect(indexCss).toContain('font-weight: var(--nx-display-weight, 700);');

    // Body and text tags (General Sans 400)
    expect(indexCss).toContain('font-family: var(--nx-font-body);');
    expect(indexCss).toContain('font-weight: 400;');

    // Tabular numbers and font-mono mapped to numeric font
    expect(indexCss).toContain('.nx-tabular,\n  .font-mono');
  });

  it('configures tailwind.config.js fontFamily with sans-serif fallbacks and no serif', () => {
    expect(tailwindConfig).toContain("heading: ['\"Plus Jakarta Sans\"', '\"Cairo\"', 'sans-serif']");
    expect(tailwindConfig).toContain("body: ['\"General Sans\"', '\"Cairo\"', 'sans-serif']");
    expect(tailwindConfig).toContain("sans: ['\"General Sans\"', '\"Cairo\"', 'sans-serif']");
    expect(tailwindConfig).toContain("latin: ['\"General Sans\"', '\"Cairo\"', 'sans-serif']");
    expect(tailwindConfig).toContain("arabic: ['\"Cairo\"', '\"General Sans\"', 'sans-serif']");
    expect(tailwindConfig).toContain("mono: ['\"General Sans\"', '\"Cairo\"', 'sans-serif']");
    expect(tailwindConfig).not.toContain("'serif'");
  });
});
