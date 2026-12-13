import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCorsHeaders,
  isAllowedWebPushEndpoint,
  isValidWebPushSubscriptionKey,
} from '../../supabase/functions/_shared/pushRecipients';
import { sanitizeCsvFormula } from '../utils/security';
import { exportToCsv, exportToExcel } from '../modules/reports/reportExporter';
import { validateDocumentMagicBytes } from '../utils/documentValidation';

const rootDir = path.resolve(__dirname, '../..');

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
}

describe('Comprehensive 2026 Security Audit Remediation Verification (Zero Egress Bloat + Push Parity)', () => {
  describe('1. Migration 059 Database & RLS Security Guarantees', () => {
    const sql059 = readWorkspaceFile('supabase/migrations/059_comprehensive_security_audit_hardening.sql');

    it('contains zero permissive USING (true) / WITH CHECK (true) policies and zero anon grants on internal guards', () => {
      const stripped = sql059.replace(/--.*$/gm, '');
      expect(stripped).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(stripped).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
      expect(sql059).toContain('REVOKE ALL ON TABLE public._internal_trusted_tx_guards FROM PUBLIC, anon, authenticated;');
    });

    it('freezes identity columns on public.profiles self-updates (CRIT-01)', () => {
      expect(sql059).toContain('CREATE OR REPLACE FUNCTION public.trg_protect_profile_identity_fields()');
      expect(sql059).toContain('NEW.employee_id IS DISTINCT FROM OLD.employee_id');
      expect(sql059).toContain('FORBIDDEN_PROFILE_MUTATION');
    });

    it('locks direct push_subscriptions DML, enforces Web Push SSRF allowlist, and preserves global Super Admin push (CRIT-02 & LOW-04)', () => {
      expect(sql059).toContain('CREATE OR REPLACE FUNCTION public.is_valid_web_push_endpoint');
      expect(sql059).toContain('DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public.push_subscriptions;');
      expect(sql059).toContain('trg_protect_push_subscription_integrity');
      expect(sql059).toContain('CREATE OR REPLACE FUNCTION public.deactivate_my_push_subscription');
      expect(sql059).toContain("v_host = 'fcm.googleapis.com'");
      // Preserves exact RETURNS public.push_subscriptions signature (prevents PostgreSQL 42P13 error)
      expect(sql059).toContain('RETURNS public.push_subscriptions');
      expect(sql059).toContain("p_platform TEXT DEFAULT 'unknown'");
      expect(sql059).toContain("v_clean_platform NOT IN ('android', 'ios', 'desktop', 'unknown')");
      // Global Super Admin (institution_id IS NULL) support via IF NOT FOUND
      expect(sql059).toContain('IF NOT FOUND THEN');
    });

    it('locks app_master_configs against cross-tenant PII reads & writes and removes shared_notifications_v1 scan from poll_native_push_notifications (CRIT-03)', () => {
      expect(sql059).toContain('app_master_configs_select_scoped');
      expect(sql059).toContain("'shared_notifications_v1'");
      expect(sql059).toContain("'employee_kpi_records'");
      expect(sql059).toContain('FORBIDDEN_KEY: Data transaksional/PII wajib disimpan pada tabel relasional ber-RLS');

      const pollFnStart = sql059.indexOf('CREATE OR REPLACE FUNCTION public.poll_native_push_notifications');
      const pollFnEnd = sql059.indexOf('REVOKE ALL ON FUNCTION public.poll_native_push_notifications', pollFnStart);
      const pollFnBody = sql059.slice(pollFnStart, pollFnEnd);
      expect(pollFnBody).not.toContain('shared_notifications_v1');
      expect(pollFnBody).not.toContain('ea.division_id');
      expect(pollFnBody).toContain('LEFT JOIN public.units u ON u.id = ea.unit_id');
      expect(pollFnBody).toContain('u.division_id::TEXT');
      expect(pollFnBody).toContain('public.notifications n');
      expect(pollFnBody).toContain('public.employee_assignments ea');
    });

    it('hardens update_own_employee_profile, reconcile_self_held_leave_steps, permission_requests INSERT, notifications INSERT, and paycheck_items lock immutability', () => {
      const selfProfileStart = sql059.indexOf('CREATE OR REPLACE FUNCTION public.update_own_employee_profile');
      const selfProfileEnd = sql059.indexOf('REVOKE ALL ON FUNCTION public.update_own_employee_profile', selfProfileStart);
      const selfProfileBody = sql059.slice(selfProfileStart, selfProfileEnd);
      expect(selfProfileBody).toContain("'- '__primary_assignment'".replace("'- ", "- "));
      expect(selfProfileBody).toContain('octet_length(p_payload::TEXT) > 32768');
      expect(selfProfileBody).not.toContain("employment_status = CASE");
      expect(selfProfileBody).not.toContain("personnel_status = CASE");

      // Unforgeable tx guard instead of user-settable GUC in Migration 050 triggers
      expect(sql059).not.toContain("current_setting('tibyan.reconciling_self_steps'");
      expect(sql059).toContain('_internal_trusted_tx_guards');

      // Permission self-approval on INSERT blocked
      expect(sql059).toContain("NEW.status := 'pending';");
      expect(sql059).toContain("AND COALESCE(status, 'pending') = 'pending'");

      // Paycheck items lock immutability trigger
      expect(sql059).toContain('trg_enforce_paycheck_items_lock_immutability');
      expect(sql059).toContain('PAYROLL_LOCKED_IMMUTABLE');

      // Account suspension / reset revokes sessions & push devices
      expect(sql059).toContain('DELETE FROM auth.sessions WHERE user_id = v_profile.auth_user_id');
      expect(sql059).toContain('UPDATE public.native_push_devices');

      // Anti-enumeration on verify_document_authenticity
      expect(sql059).toContain('length(v_hash) < 8');

      // Storage bucket server-side MIME & size caps + safe UUID cast + managed privilege guard
      expect(sql059).toContain('file_size_limit = 5242880');
      expect(sql059).toContain('public.try_parse_uuid');
      expect(sql059).toContain('EXCEPTION WHEN insufficient_privilege THEN');
      expect(sql059).not.toContain('\\x00');

      // Edge functions join units for division_id rather than non-existent employee_assignments.division_id
      const pushDispatch = readWorkspaceFile('supabase/functions/push-dispatch/index.ts');
      const pushPoll = readWorkspaceFile('supabase/functions/push-poll/index.ts');
      expect(pushDispatch).toContain(".from('units')");
      expect(pushPoll).toContain("select('unit_id, position_id, units(division_id)')");
      expect(pushPoll).not.toContain("select('division_id, unit_id, position_id')");

      // Deadlock-free micro-transaction & leaf-before-root lock ordering (prevents 40P01 under live traffic)
      const pollDefIdx = sql059.indexOf('CREATE OR REPLACE FUNCTION public.poll_native_push_notifications');
      const appMasterPolicyIdx = sql059.indexOf('CREATE POLICY "app_master_configs_select_scoped"');
      const profilesTriggerIdx = sql059.indexOf('CREATE TRIGGER trg_protect_profile_identity_fields');
      expect(pollDefIdx).toBeGreaterThan(0);
      expect(pollDefIdx).toBeLessThan(appMasterPolicyIdx);
      expect(appMasterPolicyIdx).toBeLessThan(profilesTriggerIdx);
      expect((sql059.match(/^COMMIT;$/gm) || []).length).toBeGreaterThanOrEqual(14);
      expect(sql059).toContain("WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'education'");
    });
  });

  describe('2. Supabase Edge Functions Anti-SSRF, CORS, and Egress-Safe Wake Ordering', () => {
    it('strictly validates Web Push vendor endpoints against SSRF and rejects internal/arbitrary URLs', () => {
      expect(
        isAllowedWebPushEndpoint('https://fcm.googleapis.com/fcm/send/c1234567890abcdef')
      ).toBe(true);
      expect(
        isAllowedWebPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc123')
      ).toBe(true);
      expect(
        isAllowedWebPushEndpoint('https://web.push.apple.com/QABCD1234')
      ).toBe(true);
      expect(
        isAllowedWebPushEndpoint('https://wns2-sg2p.notify.windows.com/w/?token=abc')
      ).toBe(true);

      // SSRF & malformed endpoints MUST be rejected
      expect(isAllowedWebPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
      expect(isAllowedWebPushEndpoint('https://169.254.169.254/latest/meta-data/')).toBe(false);
      expect(isAllowedWebPushEndpoint('https://127.0.0.1:8080/internal')).toBe(false);
      expect(isAllowedWebPushEndpoint('https://localhost/admin')).toBe(false);
      expect(isAllowedWebPushEndpoint('https://evil.example.com/steal-vapid')).toBe(false);
      expect(isAllowedWebPushEndpoint('https://user:pass@fcm.googleapis.com/fcm/send/x')).toBe(false);
      expect(isAllowedWebPushEndpoint('https://fcm.googleapis.com:8443/fcm/send/x')).toBe(false);
      expect(isValidWebPushSubscriptionKey('https://evil.example.com/x', 'B'.repeat(87), 'A'.repeat(22))).toBe(false);
    });

    it('restricts Edge Function CORS origins and never falls back to wildcard *', () => {
      const trustedReq = new Request('https://example.test', {
        headers: { origin: 'https://tibyan-employee-hub.vercel.app' },
      });
      expect(buildCorsHeaders(trustedReq)['Access-Control-Allow-Origin']).toBe(
        'https://tibyan-employee-hub.vercel.app'
      );

      const capacitorReq = new Request('https://example.test', {
        headers: { origin: 'https://localhost' },
      });
      expect(buildCorsHeaders(capacitorReq)['Access-Control-Allow-Origin']).toBe('https://localhost');

      const untrustedReq = new Request('https://example.test', {
        headers: { origin: 'https://attacker.example.org' },
      });
      expect(buildCorsHeaders(untrustedReq)['Access-Control-Allow-Origin']).not.toBe('*');
      expect(buildCorsHeaders(untrustedReq)['Access-Control-Allow-Origin']).not.toBe(
        'https://attacker.example.org'
      );
    });

    it('verifies push-dispatch checks staleness/auth/dedup before wake broadcast, push-test validates SSRF, and push-poll drops shared_notifications_v1', () => {
      const dispatchSrc = readWorkspaceFile('supabase/functions/push-dispatch/index.ts');
      const stalenessIdx = dispatchSrc.indexOf('notification_too_old');
      const authzIdx = dispatchSrc.indexOf('forbidden_broadcast_dispatch');
      const wakeIdx = dispatchSrc.indexOf('/realtime/v1/api/broadcast');
      expect(stalenessIdx).toBeGreaterThan(-1);
      expect(authzIdx).toBeGreaterThan(-1);
      expect(wakeIdx).toBeGreaterThan(stalenessIdx);
      expect(wakeIdx).toBeGreaterThan(authzIdx);
      expect(dispatchSrc).not.toContain('message: msg');
      expect(dispatchSrc).not.toContain("'Access-Control-Allow-Origin': '*'");

      const pollSrc = readWorkspaceFile('supabase/functions/push-poll/index.ts');
      expect(pollSrc).not.toContain("eq('key', 'shared_notifications_v1')");
      expect(pollSrc).not.toContain("'Access-Control-Allow-Origin': '*'");

      const testSrc = readWorkspaceFile('supabase/functions/push-test/index.ts');
      expect(testSrc).toContain('isValidWebPushSubscriptionKey');
      expect(testSrc).not.toContain("'Access-Control-Allow-Origin': '*'");
    });
  });

  describe('3. Android Native APK Hardening While Preserving Android 14-16 Push Reliability', () => {
    it('removes showWhenLocked/turnScreenOn from exported MainActivity while preserving TibyanWakeScreenActivity', () => {
      const manifest = readWorkspaceFile('android/app/src/main/AndroidManifest.xml');
      const mainStart = manifest.indexOf('android:name=".MainActivity"');
      const mainEnd = manifest.indexOf('</activity>', mainStart);
      const mainBlock = manifest.slice(mainStart, mainEnd);
      expect(mainBlock).not.toContain('android:showWhenLocked');
      expect(mainBlock).not.toContain('android:turnScreenOn');

      const wakeStart = manifest.indexOf('android:name=".TibyanWakeScreenActivity"');
      const wakeEnd = manifest.indexOf('/>', wakeStart);
      const wakeBlock = manifest.slice(wakeStart, wakeEnd);
      expect(wakeBlock).toContain('android:showWhenLocked="true"');
      expect(wakeBlock).toContain('android:turnScreenOn="true"');
      expect(wakeBlock).toContain('android:exported="false"');
    });

    it('encrypts native push context via AndroidKeyStore AES-GCM, redacts lockscreen HR alerts, coalesces wake floods, and pins hosts', () => {
      const helper = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      expect(helper).toContain('AndroidKeyStore');
      expect(helper).toContain('AES/GCM/NoPadding');
      expect(helper).toContain('ENC_V1:');
      expect(helper).toContain('Notification.VISIBILITY_PRIVATE');
      expect(helper).toContain('setPublicVersion(');
      expect(helper).toContain('Notification.VISIBILITY_SECRET');

      const wakeClient = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanRealtimeWakeClient.java'
      );
      expect(wakeClient).toContain('WAKE_POLL_COOLDOWN_MS');
      expect(wakeClient).toContain('TRAILING_WAKE_PENDING');

      const bootReceiver = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      expect(bootReceiver).toContain('isValidRestartToken');

      const jsBridge = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );
      expect(jsBridge).not.toContain('host.endsWith(".vercel.app")');
      expect(jsBridge).not.toContain('"github.com".equals(host)');
      expect(jsBridge).toContain('MAX_DOCUMENT_BASE64_LENGTH');
      expect(jsBridge).toContain('purgeExportedDocumentCache');

      const buildGradle = readWorkspaceFile('android/app/build.gradle');
      expect(buildGradle).toContain('v1SigningEnabled false');

      const configXml = readWorkspaceFile('android/app/src/main/res/xml/config.xml');
      expect(configXml).not.toContain('https://*.supabase.co');
      expect(configXml).not.toContain('https://*.vercel.app');
      expect(configXml).toContain('https://gclbfgszstthdsbtwsjg.supabase.co');
    });
  });

  describe('4. Web CSP, CSV Exports, Magic-Byte Uploads, Logout PII Cleanup & Production Password Hygiene', () => {
    it('eliminates unsafe-inline from script-src in vercel.json and vite.config.ts and externalizes boot scripts', () => {
      const vercel = readWorkspaceFile('vercel.json');
      expect(vercel).toContain("script-src 'self';");
      expect(vercel).not.toContain("script-src 'self' 'unsafe-inline'");
      expect(vercel).toContain("object-src 'none'");
      expect(vercel).toContain("base-uri 'self'");
      expect(vercel).toContain("form-action 'self'");
      expect(vercel).toContain('upgrade-insecure-requests');

      const viteConfig = readWorkspaceFile('vite.config.ts');
      expect(viteConfig).not.toContain("script-src 'self' 'unsafe-inline'");
      expect(viteConfig).toContain("object-src 'none'");

      const indexHtml = readWorkspaceFile('index.html');
      expect(indexHtml).toContain('<script src="/boot-theme.js"></script>');
      expect(indexHtml).toContain('<script src="/boot-recovery.js" defer></script>');
      expect(indexHtml).not.toContain("localStorage.getItem('tibyan_theme')");
    });

    it('sanitizes whitespace-prefixed CSV formulas and routes all 4 admin exports through reportExporter without password leaks', () => {
      expect(sanitizeCsvFormula(' =SUM(A1:A2)')).toBe("' =SUM(A1:A2)");
      expect(sanitizeCsvFormula('\n+cmd|calc')).toBe("'\n+cmd|calc");
      const csv = exportToCsv(['Nama', 'Catatan'], [['=1+1', ' +2+2']]);
      expect(csv).toContain("'=1+1");
      expect(csv).toContain("' +2+2");
      expect(exportToExcel('Uji', ['=Header'], [['=Cell']]).byteLength).toBeGreaterThan(0);

      for (const relPath of [
        'src/pages/admin/AdminDisciplinaryPage.tsx',
        'src/pages/admin/AdminKpiPage.tsx',
        'src/pages/admin/AdminUsersPage.tsx',
        'src/pages/admin/AttendancePage.tsx',
      ]) {
        const pageSrc = readWorkspaceFile(relPath);
        expect(pageSrc).toContain('exportToCsv');
        expect(pageSrc).not.toContain('data:text/csv;charset=utf-8');
      }

      const usersPage = readWorkspaceFile('src/pages/admin/AdminUsersPage.tsx');
      expect(usersPage).not.toContain("a.initial_password || '••••••••'");
    });

    it('validates binary file magic bytes for PDF/PNG/JPEG/WEBP and rejects spoofed HTML payloads', async () => {
      const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])], 'valid.pdf', {
        type: 'application/pdf',
      });
      expect((await validateDocumentMagicBytes(pdfFile)).valid).toBe(true);

      const spoofedHtmlAsPdf = new File([new TextEncoder().encode('<html><script>alert(1)</script></html>')], 'fake.pdf', {
        type: 'application/pdf',
      });
      expect((await validateDocumentMagicBytes(spoofedHtmlAsPdf)).valid).toBe(false);
    });

    it('gates static bootstrap password out of production bundles and purges domain PII on logout', () => {
      const userMgmt = readWorkspaceFile('src/services/userManagementService.ts');
      expect(userMgmt).toContain("import.meta.env.DEV || import.meta.env.MODE === 'test' ? 'Attibyan2026' : ''");
      expect(userMgmt).toContain('crypto.getRandomValues');

      const authStore = readWorkspaceFile('src/stores/useAuthStore.ts');
      expect(authStore).toContain('piiCachePrefixes');
      expect(authStore).toContain("'tibyan_employees'");
      expect(authStore).toContain("'tibyan_paychecks'");
      expect(authStore).toContain("'tibyan_cloud_config_'");
    });

    it('purges legacy bulk real-PII SQL seed files, ignores them in .gitignore, and keeps INITIAL_EMPLOYEES synthetic', () => {
      const removedSeedFiles = [
        'supabase/migrations/018_seed_all_145_user_accounts.sql',
        'supabase/migrations/020_seed_all_135_master_employees.sql',
        'supabase/seed_auth_users.sql',
      ];
      for (const rel of removedSeedFiles) {
        expect(fs.existsSync(path.join(rootDir, rel))).toBe(false);
      }

      const gitignore = readWorkspaceFile('.gitignore');
      expect(gitignore).toContain('supabase/seed_auth_users.sql');
      expect(gitignore).toContain('supabase/migrations/018_seed_all_145_user_accounts.sql');
      expect(gitignore).toContain('supabase/migrations/020_seed_all_135_master_employees.sql');

      const initialEmpSrc = readWorkspaceFile('src/modules/employees/initialEmployees.ts');
      // Synthetic test NIKs use non-existent province prefix 99
      expect(initialEmpSrc).toContain('"nik": "9901010101900001"');
      expect(initialEmpSrc).toContain('"phone": "081200000001"');

      const genSeed = readWorkspaceFile('scripts/generate-seed-auth-users.mjs');
      expect(genSeed).toContain('process.env.SEED_BOOTSTRAP_PASSWORD');
      expect(genSeed).not.toContain("extensions.crypt('Attibyan2026'");
    });
  });
});
