import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CANONICAL_SUPABASE_PROJECT_URL,
  isJwtLikeToken,
  isValidSupabasePublicKey,
  testSupabaseConnection,
} from '../lib/supabase';

const rootDir = path.resolve(__dirname, '../..');

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
}

function readAllMigrationSql(): string {
  const migDir = path.join(rootDir, 'supabase/migrations');
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  return files.map((f) => fs.readFileSync(path.join(migDir, f), 'utf-8')).join('\n');
}

function readWorkspaceEnv(): Record<string, string> {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return {};
  const raw = fs.readFileSync(envPath, 'utf-8');
  const vars: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) {
      vars[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return vars;
}

describe('End-to-End Supabase Connectivity, Schema Contracts & Shipping Readiness', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. testSupabaseConnection Resilience Against Hardened RLS', () => {
    it('reports connected: true when PostgreSQL responds with 42501 (permission denied for hardened anon)', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: '42501',
            details: null,
            hint: 'Grant the required privileges to the current role',
            message: 'permission denied for table institutions',
          }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      );

      const res = await testSupabaseConnection(
        { url: CANONICAL_SUPABASE_PROJECT_URL, anonKey: 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig' },
        2000
      );

      expect(res.connected).toBe(true);
      expect(res.url).toBe(CANONICAL_SUPABASE_PROJECT_URL);
      expect(typeof res.latencyMs).toBe('number');
    });

    it('reports connected: false when PostgREST rejects an invalid JWT or network fails', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'PGRST301',
            message: 'Invalid API key',
          }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      );

      const badJwtRes = await testSupabaseConnection(
        { url: CANONICAL_SUPABASE_PROJECT_URL, anonKey: 'invalid-key' },
        2000
      );
      expect(badJwtRes.connected).toBe(false);
      expect(badJwtRes.error).toBeDefined();

      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network offline'));
      const netErrRes = await testSupabaseConnection(
        { url: CANONICAL_SUPABASE_PROJECT_URL, anonKey: 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig' },
        500
      );
      expect(netErrRes.connected).toBe(false);
      expect(netErrRes.error).toBeDefined();
    });
  });

  describe('2. Complete Schema, RPC, Storage & Edge Function Contracts', () => {
    const allSql = readAllMigrationSql();
    const sql042 = readWorkspaceFile(
      'supabase/migrations/042_comprehensive_security_audit_remediation.sql'
    );

    const frontendTables = [
      'announcement_read_receipts',
      'announcements',
      'app_master_configs',
      'applications',
      'approval_instance_steps',
      'approval_instances',
      'approver_delegations',
      'audit_logs',
      'disciplinary_records',
      'divisions',
      'document_categories',
      'employee_assignments',
      'employee_documents',
      'employee_history',
      'employee_kpi_records',
      'employee_leave_quota_overrides',
      'employees',
      'employment_contracts',
      'fingerprint_devices',
      'institutions',
      'job_postings',
      'leave_balances',
      'leave_requests',
      'leave_types',
      'migration_sources',
      'notifications',
      'official_letters',
      'paycheck_items',
      'paychecks',
      'payroll_imports',
      'payroll_periods',
      'payroll_rows',
      'performance_cycles',
      'performance_reviews',
      'performance_rubrics',
      'permission_requests',
      'positions',
      'profiles',
      'push_subscriptions',
      'role_assignments',
      'roles',
      'schedule_assignments',
      'shift_types',
      'units',
      'work_sops',
    ];

    const frontendRpcs = [
      'assign_user_roles',
      'assign_user_roles_by_id',
      'delete_user_account_admin',
      'register_native_push_device',
      'revoke_native_push_device',
      'set_app_master_config',
      'set_profile_roles',
      'update_own_employee_profile',
      'update_user_account_admin',
      'upsert_my_push_subscription',
      'verify_document_authenticity',
    ];

    it('defines every table and RPC referenced by src/ across Supabase migrations', () => {
      for (const table of frontendTables) {
        expect(allSql).toMatch(
          new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`, 'i')
        );
      }

      for (const rpc of frontendRpcs) {
        expect(allSql).toMatch(
          new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\b`, 'i')
        );
      }
    });

    it('revokes anonymous access on the 7 legacy migration/UAT tables in Migration 042', () => {
      for (const tbl of [
        'employee_import_batches',
        'migration_sources',
        'migration_batches',
        'migration_staging_rows',
        'migration_discrepancies',
        'uat_checklists',
        'uat_signoffs',
      ]) {
        expect(sql042).toContain(`'${tbl}'`);
      }
      expect(sql042).toContain('REVOKE ALL ON TABLE public.%I FROM anon, PUBLIC;');
    });

    it('contains all 3 Edge Functions with CORS preflight handling', () => {
      for (const fn of ['push-poll', 'push-dispatch', 'push-test']) {
        const content = readWorkspaceFile(`supabase/functions/${fn}/index.ts`);
        expect(content).toContain("req.method === 'OPTIONS'");
        expect(content).toContain('corsHeaders');
      }
    });
  });

  describe('3. Live Supabase Production Endpoint Verification (.env)', () => {
    it(
      'verifies live Supabase Auth, REST RLS boundaries, public RPC, Edge Functions, Realtime, and Storage',
      async () => {
        const envVars = readWorkspaceEnv();
        const url = envVars.VITE_SUPABASE_URL;
        const publicKey = envVars.VITE_SUPABASE_PUBLISHABLE_KEY || envVars.VITE_SUPABASE_ANON_KEY || '';

        expect(url).toBe(CANONICAL_SUPABASE_PROJECT_URL);
        expect(isValidSupabasePublicKey(publicKey)).toBe(true);

        const headers: Record<string, string> = {
          apikey: publicKey,
          'Content-Type': 'application/json',
        };
        if (isJwtLikeToken(publicKey)) {
          headers.Authorization = `Bearer ${publicKey}`;
        }

        // 1. Auth health & settings + Realtime wakeup broadcast + Storage API
        const [healthRes, settingsRes, bucketRes, wakeupRes] = await Promise.all([
          fetch(`${url}/auth/v1/health`, { headers }),
          fetch(`${url}/auth/v1/settings`, { headers }),
          fetch(`${url}/storage/v1/bucket`, { headers }),
          fetch(`${url}/realtime/v1/api/broadcast`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              messages: [{ topic: 'tibyan-push-wake', event: 'wake', payload: { ts: Date.now() } }],
            }),
          }),
        ]);
        expect(healthRes.status).toBe(200);
        expect(settingsRes.status).toBe(200);
        expect(bucketRes.status).toBe(200);
        expect([200, 202]).toContain(wakeupRes.status);

        // Probe whether schema migrations have been applied to this target Supabase project yet.
        // A freshly provisioned Supabase project returns 404 (PGRST205) until scripts/run-supabase-migration.ps1 runs.
        const schemaProbeRes = await fetch(`${url}/rest/v1/institutions?select=id&limit=1`, {
          headers,
        });
        if (schemaProbeRes.status === 404) {
          const probeBody = (await schemaProbeRes.json().catch(() => ({}))) as { code?: string };
          expect(probeBody.code).toBe('PGRST205');
          return;
        }

        // 2. testSupabaseConnection using actual hardened client method
        const connRes = await testSupabaseConnection({ url, anonKey: publicKey }, 8000);
        expect(connRes.connected).toBe(true);
        expect(connRes.url).toBe(url);

        // 3. Public careers table readable by anon; sensitive tables locked behind 401/42501
        const publicJobsRes = await fetch(`${url}/rest/v1/job_postings?select=id&limit=1`, {
          headers,
        });
        expect(publicJobsRes.status).toBe(200);

        for (const protectedTable of [
          'employees',
          'profiles',
          'paychecks',
          'official_letters',
          'audit_logs',
          'institutions',
        ]) {
          const res = await fetch(`${url}/rest/v1/${protectedTable}?select=id&limit=1`, {
            headers,
          });
          expect(res.status).toBe(401);
        }

        // 4. Public QR RPC returns structured not_found; privileged RPCs reject anon with 401
        const verifyRpcRes = await fetch(`${url}/rest/v1/rpc/verify_document_authenticity`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            p_doc_type: 'letter',
            p_doc_no: 'SK-PROBE-000',
            p_hash: 'VER-LTR-000000',
          }),
        });
        expect(verifyRpcRes.status).toBe(200);
        const verifyJson = (await verifyRpcRes.json()) as { status?: string; found?: boolean };
        expect(verifyJson.found).toBe(false);
        expect(verifyJson.status).toBe('not_found');

        for (const protectedRpc of [
          { name: 'update_own_employee_profile', body: { p_payload: {}, p_reason: 'probe' } },
          { name: 'set_app_master_config', body: { p_key: 'probe', p_value: {}, p_description: '' } },
          {
            name: 'delete_user_account_admin',
            body: { p_profile_id: '00000000-0000-0000-0000-000000000000' },
          },
        ]) {
          const res = await fetch(`${url}/rest/v1/rpc/${protectedRpc.name}`, {
            method: 'POST',
            headers,
            body: JSON.stringify(protectedRpc.body),
          });
          expect(res.status).toBe(401);
        }

        // 5. Edge Functions CORS preflight & auth gate
        for (const fn of ['push-poll', 'push-dispatch', 'push-test']) {
          const optRes = await fetch(`${url}/functions/v1/${fn}`, {
            method: 'OPTIONS',
            headers,
          });
          expect(optRes.status).toBe(200);

          const postRes = await fetch(`${url}/functions/v1/${fn}`, {
            method: 'POST',
            headers,
            body: JSON.stringify({}),
          });
          expect(postRes.status).toBe(401);
        }

        // 6. Private Storage bucket check (anon sees empty public bucket list)
        const buckets = (await bucketRes.json()) as unknown[];
        expect(buckets).toEqual([]);
      },
      30000
    );
  });

  describe('4. Deployment & Shipping Artifact Readiness', () => {
    it('verifies Vercel config, PWA manifest, SW, sitemap, version manifest, Capacitor config, and APK', () => {
      const vercel = JSON.parse(readWorkspaceFile('vercel.json')) as {
        headers: unknown[];
        rewrites: unknown[];
      };
      expect(vercel.headers.length).toBeGreaterThan(0);
      expect(vercel.rewrites.length).toBeGreaterThan(0);

      const manifest = JSON.parse(readWorkspaceFile('public/manifest.webmanifest')) as {
        name: string;
        short_name: string;
      };
      expect(manifest.name).toBe('Tibyan Employee Hub');
      expect(manifest.short_name).toBe('Tibyan Employee Hub');

      const cap = JSON.parse(readWorkspaceFile('capacitor.config.json')) as {
        appId: string;
        appName: string;
        webDir: string;
      };
      expect(cap.appId).toBe('id.sch.attibyan.employeehub');
      expect(cap.appName).toBe('Tibyan Employee Hub');
      expect(cap.webDir).toBe('dist');

      expect(fs.existsSync(path.join(rootDir, 'public/sw.js'))).toBe(true);
      expect(fs.existsSync(path.join(rootDir, 'public/sitemap.xml'))).toBe(true);
      expect(fs.existsSync(path.join(rootDir, 'public/version.json'))).toBe(true);
      expect(fs.existsSync(path.join(rootDir, 'Tibyan-Employee-Hub.apk'))).toBe(true);
    });
  });
});
