import { describe, it, expect, beforeEach } from 'vitest';
import {
  CANONICAL_SUPABASE_PROJECT_REF,
  CANONICAL_SUPABASE_PROJECT_URL,
  SUPABASE_AUTH_STORAGE_KEY,
  getActiveSupabaseConfig,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
  extractProjectRef,
  isJwtLikeToken,
  isValidSupabasePublicKey,
  isSupabaseConfigured,
} from '../lib/supabase';
import { userManagementService } from '../services/userManagementService';

describe('Supabase Cloud Integration & Auth Seed Generator', () => {
  beforeEach(() => {
    clearActiveSupabaseConfig();
  });

  it('canonical Supabase project URL should be gclbfgszstthdsbtwsjg.supabase.co', () => {
    expect(CANONICAL_SUPABASE_PROJECT_REF).toBe('gclbfgszstthdsbtwsjg');
    expect(CANONICAL_SUPABASE_PROJECT_URL).toBe('https://gclbfgszstthdsbtwsjg.supabase.co');
    expect(SUPABASE_AUTH_STORAGE_KEY).toBe('sb-gclbfgszstthdsbtwsjg-auth-token');
  });

  it('extractProjectRef should correctly extract the project reference from URL', () => {
    const ref = extractProjectRef('https://gclbfgszstthdsbtwsjg.supabase.co');
    expect(ref).toBe('gclbfgszstthdsbtwsjg');
  });

  it('accepts Supabase Publishable Keys (sb_publishable_...) and legacy 3-part JWTs while distinguishing non-JWT publishable tokens', () => {
    const samplePublishable = 'sb_publishable_YGvZptMDFbk1tcnIuSLmiA_ZhQah2s0';
    const sampleJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig123';

    expect(isValidSupabasePublicKey(samplePublishable)).toBe(true);
    expect(isValidSupabasePublicKey(sampleJwt)).toBe(true);
    expect(isValidSupabasePublicKey('mock-anon-key')).toBe(false);
    expect(isValidSupabasePublicKey('sb_publishable_short')).toBe(false);
    expect(isValidSupabasePublicKey('placeholder-key')).toBe(false);

    expect(isJwtLikeToken(samplePublishable)).toBe(false);
    expect(isJwtLikeToken('sb_secret_12345678901234567890')).toBe(false);
    expect(isJwtLikeToken(sampleJwt)).toBe(true);

    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, samplePublishable);
    expect(isSupabaseConfigured()).toBe(true);
  });

  it('supports custom supabase configuration via localStorage override', () => {
    saveActiveSupabaseConfig('https://custom-project.supabase.co', 'custom-real-anon-key');
    const cfg = getActiveSupabaseConfig();
    expect(cfg.url).toBe('https://custom-project.supabase.co');
    expect(cfg.anonKey).toBe('custom-real-anon-key');
    expect(cfg.isCustom).toBe(true);

    clearActiveSupabaseConfig();
    const restored = getActiveSupabaseConfig();
    expect(restored.url).toContain('gclbfgszstthdsbtwsjg.supabase.co');
    expect(restored.isCustom).toBe(false);
  });

  it('generates executable SQL containing pgcrypto and auth.users / auth.identities inserts without constraint errors', () => {
    const sql = userManagementService.generateSupabaseAuthSql();
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
    expect(sql).toContain('extensions.hash_password');
    expect(sql).toContain('seed_tibyan_auth_user');
    expect(sql).not.toContain('ON CONFLICT (email)');
    expect(sql).toContain('INSERT INTO auth.users');
    expect(sql).toContain('INSERT INTO auth.identities');
    expect(sql).toContain('INSERT INTO public.profiles');
    expect(sql).toContain('INSERT INTO public.role_assignments');
    expect(sql).toContain('UPDATE public.employees');
    expect(sql).toContain('employee_id = e.id');
    expect(sql).not.toContain('user_id = p.id');
    expect(sql).not.toContain('employees e\n    SET user_id');
    expect(sql).toContain('gclbfgszstthdsbtwsjg');
    expect(sql).toContain('superadmin@tibyan.sch.id');
    expect(sql).toContain('Attibyan2026');
  });

  it('handles syncAllAccountsToSupabase with onProgress callback', async () => {
    const progressUpdates: number[] = [];
    const result = await userManagementService.syncAllAccountsToSupabase((cur, tot) => {
      progressUpdates.push(cur);
      expect(tot).toBeGreaterThan(0);
    });

    expect(result.total).toBeGreaterThan(0);
    expect(progressUpdates.length).toBe(result.total);
    expect(progressUpdates[0]).toBe(1);
  });
});
