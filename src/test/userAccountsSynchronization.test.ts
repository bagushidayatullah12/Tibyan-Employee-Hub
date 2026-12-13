import { describe, it, expect, beforeEach, vi } from 'vitest';
import { userManagementService } from '../services/userManagementService';
import { supabase } from '../lib/supabase';

describe('User Accounts Synchronization Suite (Localhost vs Production)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('1. Auto-Provisioning & Canonical 145 Accounts', () => {
    it('ensures all 145 canonical accounts are populated when localStorage is empty', () => {
      expect(localStorage.getItem('tibyan_user_accounts_real_v3')).toBeNull();

      const accounts = userManagementService.ensureCompleteCanonicalAccounts();

      // Total must be 145 (10 structural demo + 135 master employees)
      expect(accounts.length).toBe(145);

      // Verify persisted in localStorage
      const stored = userManagementService.getUserAccounts();
      expect(stored.length).toBe(145);

      // Verify all accounts are active
      const activeCount = stored.filter((a) => a.status === 'active').length;
      expect(activeCount).toBe(145);
    });

    it('self-heals missing employee accounts when migrating from 10 legacy demo accounts', () => {
      // Simulate an environment with only 10 demo accounts (e.g., initial fresh legacy state)
      const demoAccounts = userManagementService.resetToCanonicalDemoAccounts();
      expect(demoAccounts.length).toBe(10);
      expect(userManagementService.getUserAccounts().length).toBe(10);

      // Run reconciliation
      const healed = userManagementService.ensureCompleteCanonicalAccounts();
      expect(healed.length).toBe(145);

      // Verify 135 employees were added
      const employeeLinked = healed.filter((a) => Boolean(a.employee_id));
      expect(employeeLinked.length).toBe(135);
    });

    it('preserves Super Admin multi-role assignment for canonical accounts (e.g. Bagus Hidayatullah)', () => {
      const accounts = userManagementService.ensureCompleteCanonicalAccounts();
      const bagus = accounts.find((a) => a.employee_id === 'emp-095' || a.full_name.includes('BAGUS HIDAYATULLAH'));

      expect(bagus).toBeDefined();
      expect(bagus?.role_code).toBe('super_admin');
      expect(bagus?.role_codes).toContain('super_admin');
      expect(bagus?.role_codes).toContain('pegawai');
    });

    it('resets cleanly to 145 accounts when resetToCanonicalAccounts is triggered', () => {
      // Seed a random non-canonical extra account
      userManagementService.saveUserAccounts([
        ...userManagementService.ensureCompleteCanonicalAccounts(),
        {
          id: 'usr-extra-test',
          profile_id: 'prof-extra-test',
          full_name: 'Extra Test User',
          email: 'extra.test@tibyan.sch.id',
          role_code: 'pegawai',
          role_codes: ['pegawai'],
          role_name: 'Pegawai / Guru',
          status: 'active',
          is_placeholder_email: true,
          initial_password: 'Attibyan2026',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ]);
      expect(userManagementService.getUserAccounts().length).toBe(146);

      // Trigger resetToCanonicalAccounts
      const reset = userManagementService.resetToCanonicalAccounts();
      expect(reset.length).toBe(145);
      expect(reset.some((a) => a.id === 'usr-extra-test')).toBe(false);
    });
  });

  describe('2. Supabase RLS Boundary & Fallback Handling', () => {
    it('fetchRemoteSupabaseProfiles preserves 145 accounts when remote query returns empty or blocked by RLS', async () => {
      userManagementService.ensureCompleteCanonicalAccounts();

      // Mock Supabase returning empty data (simulating unauthenticated RLS Content-Range: */0)
      vi.spyOn(supabase, 'from').mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as unknown as ReturnType<typeof supabase.from>);

      const profiles = await userManagementService.fetchRemoteSupabaseProfiles();

      // Must never downgrade below 145 canonical accounts
      expect(profiles.length).toBe(145);
      expect(userManagementService.getUserAccounts().length).toBe(145);
    });

    it('authoritatively reconciles remote Supabase profiles without resurrecting static un-pushed DEV seeds', async () => {
      userManagementService.ensureCompleteCanonicalAccounts();

      // Mock Supabase returning only 1 remote authoritative profile
      const mockRemoteProfile = {
        id: 'prof-remote-001',
        auth_user_id: 'auth-remote-001',
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'SUHENDRI, S.Pd.',
        email: 'suhendri.001@tibyan.sch.id',
        phone: '08123456789',
        avatar_url: null,
        status: 'active' as const,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        institutions: { name: 'Ponpes At Tibyan Ikhwan' },
        employees: { employee_code: 'TYB-IKH-260001' },
        role_assignments: [
          {
            role_id: 'role-pegawai',
            roles: { code: 'pegawai' as const, name: 'Pegawai / Guru' },
          },
        ],
      };

      vi.spyOn(supabase, 'from').mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [mockRemoteProfile], error: null }),
      } as unknown as ReturnType<typeof supabase.from>);

      const merged = await userManagementService.fetchRemoteSupabaseProfiles();

      // Supabase Cloud profiles are authoritative (non-pending static DEV accounts are pruned),
      // while remaining unprovisioned employees are still surfaced for bulk creation.
      expect(merged.length).toBe(1);
      const suhendri = merged.find((a) => a.employee_id === 'emp-001');
      expect(suhendri).toBeDefined();
      expect(suhendri?.synced_with_supabase).toBe(true);
      const unprovisioned = userManagementService.getUnprovisionedEmployees();
      expect(unprovisioned.length).toBe(134);
    });
  });
});
