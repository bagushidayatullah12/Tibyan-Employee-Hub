import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { userManagementService } from '../services/userManagementService';
import { verificationService } from '../services/verificationService';

const rootDir = path.resolve(__dirname, '../..');

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
}

describe('Security Hardening Remediation Verification', () => {
  describe('1. Supabase Migration 039 Hardening Guarantees', () => {
    const sql039 = readWorkspaceFile('supabase/migrations/039_security_hardening_audit_fixes.sql');

    it('uses session_user and JWT claims (never current_user) in is_service_or_postgres_context', () => {
      const fnMatch = sql039.match(
        /CREATE OR REPLACE FUNCTION public\.is_service_or_postgres_context\(\)[\s\S]*?AS \$\$[\s\S]*?\$\$;/i
      );
      expect(fnMatch).not.toBeNull();
      const fnBody = fnMatch![0];
      expect(fnBody).toContain('session_user');
      expect(fnBody).toContain("v_jwt_role = 'service_role'");
      expect(fnBody).not.toMatch(/\bcurrent_user\b/);
    });

    it('removes raw_user_meta_data trust from is_super_admin and revokes anon across internal tables', () => {
      const isSuperAdminMatch = sql039.match(
        /CREATE OR REPLACE FUNCTION public\.is_super_admin\(\)[\s\S]*?AS \$\$[\s\S]*?\$\$;/i
      );
      expect(isSuperAdminMatch).not.toBeNull();
      expect(isSuperAdminMatch![0]).not.toContain('raw_user_meta_data');
      expect(isSuperAdminMatch![0]).toContain("r.code = 'super_admin'");

      expect(sql039).toContain('REVOKE ALL ON TABLE public.%I FROM anon, PUBLIC;');
      expect(sql039).toContain('REVOKE ALL ON FUNCTION public.provision_user_account');
      expect(sql039).toContain('REVOKE ALL ON FUNCTION public.sync_bulk_user_accounts');
      expect(sql039).toContain('REVOKE ALL ON FUNCTION public.update_user_account_admin');
      expect(sql039).toContain("proname IN ('seed_tibyan_auth_user', 'seed_tibyan_master_employee')");
    });

    it('contains no permissive USING (true) RLS policies', () => {
      const sqlStatements = sql039.replace(/--.*$/gm, '');
      expect(sqlStatements).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sqlStatements).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });

    it('hardens push registration, approval workflows, payroll lock immutability, and notifications', () => {
      expect(sql039).toContain('public.upsert_my_push_subscription');
      expect(sql039).toContain('public.register_native_push_device');
      expect(sql039).toContain('public.can_access_approval_instance');
      expect(sql039).toContain('public.can_update_approval_instance');
      expect(sql039).toContain('public.trg_prevent_self_approval_step');
      expect(sql039).toContain('public.trg_enforce_payroll_lock_immutability');
      expect(sql039).toContain('public.trg_protect_notification_payload');
      expect(sql039).toContain('audit_logs_insert_authenticated');
      expect(sql039).toContain('public.trg_enforce_application_submission_guard');
    });
  });

  describe('2. Supabase Auth Config & Edge Function Hardening', () => {
    it('disables self-signup and requires confirmations and >= 8 char passwords in config.toml', () => {
      const configToml = readWorkspaceFile('supabase/config.toml');
      const signupFalseMatches = configToml.match(/enable_signup\s*=\s*false/g) || [];
      expect(signupFalseMatches.length).toBeGreaterThanOrEqual(2);
      expect(configToml).toMatch(/minimum_password_length\s*=\s*8/);
      expect(configToml).toMatch(/enable_confirmations\s*=\s*true/);
    });

    it('removes diagnostic/profile_id bypasses and sanitizes action_url in push-poll Edge Function', () => {
      const pushPoll = readWorkspaceFile('supabase/functions/push-poll/index.ts');
      expect(pushPoll).not.toContain('tibyan_inspect');
      expect(pushPoll).not.toContain('fallbackProfileId');
      expect(pushPoll).not.toContain('subscribed_roles');
      expect(pushPoll).not.toContain('details: error.message');
      expect(pushPoll).toContain('sanitizeActionUrl');
    });

    it('uses constant-time byte XOR comparison for webhook secret in push-dispatch', () => {
      const pushDispatch = readWorkspaceFile('supabase/functions/push-dispatch/index.ts');
      expect(pushDispatch).toContain('expectedBytes[i] ?? 0) ^ (providedBytes[i] ?? 0)');
      expect(pushDispatch).toContain('secretsMatch = diff === 0');
    });
  });

  describe('3. Client & Service Worker Security Controls', () => {
    it('disables metadata-based client super admin self-elevation unconditionally', async () => {
      const restored = await userManagementService.ensureCurrentSuperAdminRoleAssigned();
      expect(restored).toBe(false);
    });

    it('narrows CSP connect-src in vercel.json and enforces same-origin SW redirects in public/sw.js', () => {
      const vercelJson = readWorkspaceFile('vercel.json');
      expect(vercelJson).toContain('https://gclbfgszstthdsbtwsjg.supabase.co');
      expect(vercelJson).toContain('wss://gclbfgszstthdsbtwsjg.supabase.co');
      expect(vercelJson).not.toContain('https://*.supabase.co');

      const swJs = readWorkspaceFile('public/sw.js');
      expect(swJs).toContain('sanitizeSwTargetUrl');
      expect(swJs).toContain('self.location.origin');

      const viteConfig = readWorkspaceFile('vite.config.ts');
      expect(viteConfig).toContain('injectProductionWebViewCsp');
      expect(viteConfig).toContain("http-equiv=\"Content-Security-Policy\"");

      const leaveService = readWorkspaceFile('src/modules/leave/leaveService.ts');
      expect(leaveService).toContain('createSignedUrl(storagePath, 3600)');
      expect(leaveService).toContain('if (isTestEnv())');
    });
  });

  describe('4. Android Native Security Hardening', () => {
    it('externalizes release keystore credentials from build.gradle and ignores keystore.properties in git', () => {
      const buildGradle = readWorkspaceFile('android/app/build.gradle');
      expect(buildGradle).toContain("rootProject.file('keystore.properties')");
      expect(buildGradle).toContain("System.getenv('TIBYAN_KEYSTORE_PASSWORD')");
      expect(buildGradle).not.toContain('tibyanhub_release_2026');

      const gitignore = readWorkspaceFile('.gitignore');
      expect(gitignore).toContain('keystore.properties');
      expect(gitignore).toContain('android/keystore.properties');
    });

    it('disables Android cloud backup and hardens deep-link & notification poller behavior', () => {
      const manifest = readWorkspaceFile('android/app/src/main/AndroidManifest.xml');
      expect(manifest).toContain('android:allowBackup="false"');
      expect(manifest).toContain('android:usesCleartextTraffic="false"');

      const mainActivity = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/MainActivity.java'
      );
      expect(mainActivity).toContain('SAFE_RELATIVE_ROUTE_PATTERN');
      expect(mainActivity).toContain('JSONObject.quote(safePath)');

      const poller = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      expect(poller).toContain('String supabaseUrl = DEFAULT_SUPABASE_URL;');
      expect(poller).not.toContain('app_master_configs?key=eq.shared_notifications_v1');
      expect(poller).not.toContain('coloros_v1.5_apk_fallback');
    });
  });

  describe('5. Comprehensive Security Audit Remediation (Migration 042, Official Letters, Edge Function & Android Bridge)', () => {
    it('enforces anti-self-approval, device_user_id protection, and branch-scoped RLS in Migration 042', () => {
      const sql042 = readWorkspaceFile(
        'supabase/migrations/042_comprehensive_security_audit_remediation.sql'
      );

      // Official letters anti-self-approval + column immutability
      expect(sql042).toContain('public.trg_enforce_official_letter_integrity');
      expect(sql042).toContain('FORBIDDEN_SELF_APPROVAL');
      expect(sql042).toContain('IMMUTABLE_LETTER_FIELD');
      expect(sql042).toContain('employee_id IS DISTINCT FROM public.current_employee_id()');

      // Self-service profile RPC: device_user_id protection & trigger depth + emp_id binding
      expect(sql042).toContain('pg_trigger_depth() >= 1');
      expect(sql042).toContain("app.self_profile_rpc_emp_id");
      expect(sql042).toContain('OLD.device_user_id IS NOT DISTINCT FROM NEW.device_user_id');
      expect(sql042).not.toContain("device_user_id = CASE WHEN p_payload ? 'device_user_id'");

      // Branch-scoped RLS on KPI, Work SOP, and Leave Quota Overrides
      expect(sql042).toContain('ON public.employee_kpi_records');
      expect(sql042).toContain('ON public.work_sops');
      expect(sql042).toContain('ON public.employee_leave_quota_overrides');
      expect(sql042).toContain('public.current_user_institution_ids()');
      expect(sql042).toContain("public.has_role('admin_hr', institution_id)");
      expect(sql042).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    });

    it('blocks non-super-admin self-issuance in verificationService and uses CSPRNG entropy in hashes', async () => {
      const verificationSrc = readWorkspaceFile('src/services/verificationService.ts');
      expect(verificationSrc).toContain('crypto.getRandomValues');

      await expect(
        verificationService.issueOfficialLetterDirect({
          employee_id: 'emp-self-1',
          institution_id: '11111111-1111-1111-1111-111111111111',
          letter_type: 'sk_aktif',
          purpose: 'Uji bypass anti-self-approval',
          signer_name: 'Self Signer',
          signer_title: 'Admin HR',
          actor_employee_id: 'emp-self-1',
          actor_role: 'admin_hr',
        })
      ).rejects.toThrow(/anti-self-approval/i);
    });

    it('enforces POST method and sanitized 500 errors in push-test Edge Function', () => {
      const pushTest = readWorkspaceFile('supabase/functions/push-test/index.ts');
      expect(pushTest).toContain("req.method !== 'POST'");
      expect(pushTest).toContain('method_not_allowed');
      expect(pushTest).not.toContain('message: msg');
    });

    it('hardens Android BootReceiver, JsBridge path/MIME/host checks, FileProvider, and config.xml', () => {
      const bootReceiver = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      expect(bootReceiver).toContain('isAllowedAction');
      expect(bootReceiver).toContain('Intent.ACTION_BOOT_COMPLETED');

      const jsBridge = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );
      expect(jsBridge).toContain('getCanonicalPath');
      expect(jsBridge).toContain('ALLOWED_DOCUMENT_MIME_TYPES');
      expect(jsBridge).toContain('isTrustedApkDownloadHost');

      const filePaths = readWorkspaceFile('android/app/src/main/res/xml/file_paths.xml');
      expect(filePaths).toContain('<cache-path');
      expect(filePaths).not.toContain('<external-path');

      const configXml = readWorkspaceFile('android/app/src/main/res/xml/config.xml');
      expect(configXml).not.toContain('<access origin="*" />');
      expect(configXml).toContain('https://localhost');
    });
  });
});
