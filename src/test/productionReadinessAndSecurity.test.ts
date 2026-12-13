import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Production Readiness & Security Hardening Tests', () => {
  const rootDir = path.resolve(__dirname, '../../');

  describe('1. Security Headers & Vercel Configuration', () => {
    it('should have a valid vercel.json with mandatory security headers', () => {
      const vercelPath = path.join(rootDir, 'vercel.json');
      expect(fs.existsSync(vercelPath)).toBe(true);

      const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, 'utf-8'));
      expect(vercelConfig.headers).toBeDefined();

      const globalHeadersEntry = vercelConfig.headers.find(
        (h: { source: string }) => h.source === '/(.*)'
      );
      expect(globalHeadersEntry).toBeDefined();

      const headersMap: Record<string, string> = {};
      globalHeadersEntry.headers.forEach((item: { key: string; value: string }) => {
        headersMap[item.key.toLowerCase()] = item.value;
      });

      // CSP verification
      expect(headersMap['content-security-policy']).toBeDefined();
      expect(headersMap['content-security-policy']).toContain("default-src 'self'");
      expect(headersMap['content-security-policy']).toContain('https://fonts.googleapis.com');
      expect(headersMap['content-security-policy']).toContain('https://fonts.gstatic.com');

      // Clickjacking and MIME protection
      expect(headersMap['x-frame-options']).toBe('DENY');
      expect(headersMap['x-content-type-options']).toBe('nosniff');
      expect(headersMap['referrer-policy']).toBe('strict-origin-when-cross-origin');

      // Strict Transport Security (HSTS)
      expect(headersMap['strict-transport-security']).toContain('max-age=63072000');
      expect(headersMap['strict-transport-security']).toContain('includeSubDomains');

      // Permissions-Policy
      expect(headersMap['permissions-policy']).toContain('camera=()');
      expect(headersMap['permissions-policy']).toContain('microphone=()');
    });

    it('should configure SPA rewrites to index.html', () => {
      const vercelPath = path.join(rootDir, 'vercel.json');
      const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, 'utf-8'));
      expect(vercelConfig.rewrites).toBeDefined();
      const spaRewrite = vercelConfig.rewrites.find(
        (r: { source: string; destination: string }) => r.destination === '/index.html'
      );
      expect(spaRewrite).toBeDefined();
    });

    it('should have caching headers configured for static assets and sw.js', () => {
      const vercelPath = path.join(rootDir, 'vercel.json');
      const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, 'utf-8'));
      const swHeader = vercelConfig.headers.find(
        (h: { source: string }) => h.source.includes('sw.js')
      );
      expect(swHeader).toBeDefined();
      const cacheControl = swHeader.headers.find(
        (h: { key: string }) => h.key.toLowerCase() === 'cache-control'
      );
      expect(cacheControl?.value).toContain('no-cache');
    });
  });

  describe('2. Client Secret Isolation & Environment Safety', () => {
    it('should ensure no service-role key or gateway secret is exposed in client environment', () => {
      // Check environment variables accessible in client
      const envKeys = Object.keys(process.env);
      const exposedServiceRole = envKeys.filter(
        (k) =>
          (k.includes('SUPABASE_SERVICE_ROLE') || k.includes('GATEWAY_SECRET')) &&
          k.startsWith('VITE_')
      );
      expect(exposedServiceRole).toEqual([]);
    });

    it('should verify supabase client uses only public anon keys', () => {
      const supabaseClientPath = path.join(rootDir, 'src/lib/supabase.ts');
      const content = fs.readFileSync(supabaseClientPath, 'utf-8');
      expect(content).toContain('VITE_SUPABASE_ANON_KEY');
      expect(content).not.toContain('SERVICE_ROLE');
    });
  });

  describe('3. PWA Manifest & Service Worker Integrity', () => {
    it('should have a valid web app manifest for standalone mobile experience', () => {
      const manifestPath = path.join(rootDir, 'public/manifest.webmanifest');
      expect(fs.existsSync(manifestPath)).toBe(true);

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      expect(manifest.name).toBe('Tibyan Employee Hub');
      expect(manifest.short_name).toBe('Tibyan Employee Hub');
      expect(manifest.display).toBe('standalone');
      expect(manifest.start_url).toBe('/');
      expect(['#1E40AF', '#253745']).toContain(manifest.theme_color);
      expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    });

    it('should have a production service worker with offline fallback & push handler', () => {
      const swPath = path.join(rootDir, 'public/sw.js');
      expect(fs.existsSync(swPath)).toBe(true);

      const swContent = fs.readFileSync(swPath, 'utf-8');
      expect(swContent).toContain("addEventListener('install'");
      expect(swContent).toContain("addEventListener('activate'");
      expect(swContent).toContain("addEventListener('fetch'");
      expect(swContent).toContain("addEventListener('push'");
      expect(swContent).toContain("addEventListener('notificationclick'");
      expect(swContent).toContain('SKIP_WAITING');
    });

    it('should link manifest and sw registrar in index.html and main.tsx', () => {
      const indexPath = path.join(rootDir, 'index.html');
      const indexContent = fs.readFileSync(indexPath, 'utf-8');
      expect(indexContent).toContain('rel="manifest"');
      expect(indexContent).toContain('href="/manifest.webmanifest"');

      const mainPath = path.join(rootDir, 'src/main.tsx');
      const mainContent = fs.readFileSync(mainPath, 'utf-8');
      expect(mainContent).toContain('registerPwaServiceWorker');
    });
  });

  describe('4. Audit Immutability & Migration Integrity', () => {
    it('should verify migrations enforce append-only audit log rules', () => {
      const migrationsDir = path.join(rootDir, 'supabase/migrations');
      expect(fs.existsSync(migrationsDir)).toBe(true);

      const migrationFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'));
      expect(migrationFiles.length).toBeGreaterThan(0);

      // Verify that audit_logs table exists and RLS allows only INSERT / SELECT
      let auditLogsMigrationFound = false;
      for (const file of migrationFiles) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
        if (/create\s+table\s+(if\s+not\s+exists\s+)?(public\.)?audit_logs/i.test(sql)) {
          auditLogsMigrationFound = true;
          expect(sql.toLowerCase()).toContain('enable row level security');
          // Immutability: check no UPDATE / DELETE policy granted to public/authenticated
          expect(sql).not.toContain('create policy "Allow delete on audit_logs"');
          expect(sql).not.toContain('create policy "Allow update on audit_logs"');
        }
      }
      expect(auditLogsMigrationFound).toBe(true);
    });
  });

  describe('5. Accessibility, RTL Arabic & A4 Print Layout', () => {
    it('should self-host Cairo font for Arabic, Plus Jakarta Sans for Heading, and General Sans for Body offline', () => {
      const indexPath = path.join(rootDir, 'index.html');
      const indexContent = fs.readFileSync(indexPath, 'utf-8');
      const fontsCss = fs.readFileSync(path.join(rootDir, 'src/styles/fonts.css'), 'utf-8');
      const swContent = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf-8');

      expect(indexContent).not.toContain('fonts.googleapis.com');
      expect(fontsCss).toContain("font-family: 'Cairo'");
      expect(fontsCss).toContain("font-family: 'Plus Jakarta Sans'");
      expect(fontsCss).toContain("font-family: 'General Sans'");
      expect(fontsCss).toContain('font-weight: 300 800');
      expect(swContent).toContain('/fonts/cairo-arabic-var.woff2');
      expect(swContent).toContain('/fonts/plus-jakarta-sans-latin-var.woff2');
      expect(swContent).toContain('/fonts/general-sans-latin-var.woff2');
    });

    it('should define print media rules for A4 output', () => {
      const cssPath = path.join(rootDir, 'src/index.css');
      const cssContent = fs.readFileSync(cssPath, 'utf-8');
      expect(cssContent).toContain('@media print');
      expect(cssContent).toContain('size: A4 portrait');
    });

    it('should support dir="rtl" styling and Arabic typography tokens', () => {
      const cssPath = path.join(rootDir, 'src/index.css');
      const cssContent = fs.readFileSync(cssPath, 'utf-8');
      expect(cssContent).toContain('[dir="rtl"]');
      expect(cssContent).toContain('font-family: \'Cairo\'');
    });
  });

  describe('6. Production Release Documentation Completeness', () => {
    it('should have all 4 mandatory release and runbook documentation files in docs/', () => {
      const docs = [
        'Release Notes — v1.0.0.md',
        'Rollback dan Forward-Fix Plan.md',
        'Known Limitations dan Catatan Rilis.md',
        'Go-Live Checklist.md',
      ];

      for (const doc of docs) {
        const filePath = path.join(rootDir, 'docs', doc);
        expect(fs.existsSync(filePath), `Document ${doc} must exist`).toBe(true);
        const content = fs.readFileSync(filePath, 'utf-8');
        expect(content.length).toBeGreaterThan(500);
      }
    });
  });
});
