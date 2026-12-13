// [Prinsip: 30. Sitemap] - Generator sitemap dinamis pada build-time dari katalog rute resmi aplikasi.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const catalogPath = path.join(rootDir, 'src', 'data', 'uxTaxonomy.ts');
const outputPath = path.join(rootDir, 'public', 'sitemap.xml');

const catalogText = fs.readFileSync(catalogPath, 'utf-8');
const pathMatches = Array.from(catalogText.matchAll(/path:\s*'([^']+)'/g)).map((m) => m[1]);
const uniquePaths = Array.from(new Set(['/', '/login', '/careers', '/verify', ...pathMatches]));

const baseUrl = process.env.VITE_PUBLIC_SITE_URL || 'https://tibyan-employee-hub.vercel.app';
const lastmod = new Date().toISOString().split('T')[0];

const xmlEntries = uniquePaths
  .map((routePath) => {
    const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
    const priority = normalized === '/' || normalized === '/careers' ? '1.0' : '0.8';
    return `  <url>\n    <loc>${baseUrl}${normalized}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <priority>${priority}</priority>\n  </url>`;
  })
  .join('\n');

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlEntries}\n</urlset>\n`;

fs.writeFileSync(outputPath, sitemapXml, 'utf-8');
console.log(`[sitemap] Generated ${uniquePaths.length} routes -> public/sitemap.xml`);
