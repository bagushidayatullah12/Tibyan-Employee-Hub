import { describe, it, expect, beforeEach } from 'vitest';
import {
  userManagementService,
  isCanonicalMultiRoleSuperAdmin,
  isCanonicalMultiRoleAdminHR,
  getCanonicalMultiRoles,
  deduplicateAccounts,
} from '../services/userManagementService';
import { useAuthStore } from '../stores/useAuthStore';
import type { UserAccount } from '../types/userManagement';
import type { Profile } from '../types/auth';

describe('Account Role Synchronization Across Environments', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('Identity Detection & Canonical Multi-Roles', () => {
    it('accurately identifies Fattah Alisyahputra Harahap as canonical multi-role Admin HR', () => {
      expect(isCanonicalMultiRoleAdminHR({ employee_id: 'emp-098' })).toBe(true);
      expect(isCanonicalMultiRoleAdminHR({ employee_code: 'TYB-IKH-260043' })).toBe(true);
      expect(
        isCanonicalMultiRoleAdminHR({
          email: 'fattah.alisyahputra.harahap.043@attibyan.sch.id',
        })
      ).toBe(true);
      expect(
        isCanonicalMultiRoleAdminHR({
          full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        })
      ).toBe(true);

      // Random employee should not match
      expect(
        isCanonicalMultiRoleAdminHR({
          employee_id: 'emp-001',
          employee_code: 'TYB-IKH-260001',
          full_name: 'Ahmad Fulan',
        })
      ).toBe(false);
    });

    it('accurately identifies Bagus Hidayatullah as canonical multi-role Super Admin', () => {
      expect(isCanonicalMultiRoleSuperAdmin({ employee_id: 'emp-095' })).toBe(true);
      expect(isCanonicalMultiRoleSuperAdmin({ employee_code: 'TYB-IKH-260040' })).toBe(true);
      expect(
        isCanonicalMultiRoleSuperAdmin({
          email: 'bagus.hidayatullah.040@attibyan.sch.id',
        })
      ).toBe(true);
      expect(
        isCanonicalMultiRoleSuperAdmin({
          full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        })
      ).toBe(true);
    });

    it('resolves canonical multi-roles correctly for each role-holder', () => {
      const fattahRoles = getCanonicalMultiRoles({
        employee_id: 'emp-098',
        employee_code: 'TYB-IKH-260043',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
      });
      expect(fattahRoles).toEqual(['admin_hr', 'admin_payroll', 'recruiter', 'pegawai']);

      const bagusRoles = getCanonicalMultiRoles({
        employee_id: 'emp-095',
        employee_code: 'TYB-IKH-260040',
        full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
      });
      expect(bagusRoles).toEqual(['super_admin', 'pegawai']);

      const regularEmployeeRoles = getCanonicalMultiRoles(
        {
          employee_id: 'emp-010',
          full_name: 'Guru Standar',
        },
        'pegawai'
      );
      expect(regularEmployeeRoles).toEqual(['pegawai']);
    });
  });

  describe('Storage & Accounts Harmonization', () => {
    it('automatically restores multi-roles for Fattah even if localStorage had stale single role', () => {
      // Simulate stale localStorage where Fattah only had 'pegawai'
      const staleAccounts: UserAccount[] = [
        {
          id: 'usr-fattah',
          profile_id: 'prof-fattah',
          auth_user_id: 'auth-fattah',
          employee_id: 'emp-098',
          employee_code: 'TYB-IKH-260043',
          full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
          email: 'fattah.alisyahputra.harahap.043@attibyan.sch.id',
          phone: null,
          avatar_url: null,
          institution_id: '11111111-1111-1111-1111-111111111111',
          branch_name: 'Ponpes At Tibyan Ikhwan',
          role_code: 'pegawai',
          role_codes: ['pegawai'],
          role_name: 'Pegawai / Guru',
          status: 'active',
          is_placeholder_email: true,
          initial_password: 'Attibyan2026',
          synced_with_supabase: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          last_sign_in_at: null,
        },
      ];

      localStorage.setItem('tibyan_user_accounts_real_v3', JSON.stringify(staleAccounts));

      const harmonized = userManagementService.getUserAccounts();
      const fattahAcc = harmonized.find((a) => a.employee_id === 'emp-098');

      expect(fattahAcc).toBeDefined();
      expect(fattahAcc?.role_codes).toEqual(['admin_hr', 'admin_payroll', 'recruiter', 'pegawai']);
      expect(fattahAcc?.role_code).toBe('admin_hr');
      expect(fattahAcc?.role_name).toContain('Admin HR');
      expect(fattahAcc?.role_name).toContain('Admin Payroll');
      expect(fattahAcc?.role_name).toContain('Admin Rekrutmen');
      expect(fattahAcc?.role_name).toContain('Pegawai / Guru');
    });

    it('getAllCanonicalAccounts ensures Fattah and Bagus retain complete canonical roles', () => {
      const allAccounts = userManagementService.getAllCanonicalAccounts();

      const fattahAcc = allAccounts.find(
        (a) =>
          a.employee_id === 'emp-098' ||
          a.employee_code === 'TYB-IKH-260043' ||
          a.email.includes('fattah.alisyahputra')
      );
      expect(fattahAcc).toBeDefined();
      expect(fattahAcc?.role_codes).toEqual(['admin_hr', 'admin_payroll', 'recruiter', 'pegawai']);

      const bagusAcc = allAccounts.find(
        (a) =>
          a.employee_id === 'emp-095' ||
          a.employee_code === 'TYB-IKH-260040' ||
          a.email.includes('bagus.hidayatullah')
      );
      expect(bagusAcc).toBeDefined();
      expect(bagusAcc?.role_codes).toEqual(['super_admin', 'pegawai']);
    });

    it('deduplicateAccounts merges sibling profile accounts (@attibyan.sch.id and @tibyan.sch.id) for the same employee into exactly 1 account', () => {
      const duplicateList: UserAccount[] = [
        {
          id: 'usr-fattah-1',
          profile_id: '57627797-ae28-44ef-b9d0-9877c61d7a0b',
          employee_id: 'emp-098',
          employee_code: 'TYB-IKH-260043',
          full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
          email: 'fattah.alisyahputra.harahap.043@attibyan.sch.id',
          role_code: 'admin_hr',
          role_codes: ['admin_hr', 'admin_payroll', 'recruiter', 'pegawai'],
          role_name: 'Admin HR, Admin Payroll, Admin Rekrutmen, Pegawai / Guru',
          status: 'active',
          is_placeholder_email: false,
          synced_with_supabase: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'usr-fattah-2',
          profile_id: '2a465f63-3dc0-49d1-8e4d-24deab9655bd',
          employee_id: 'emp-098',
          employee_code: 'TYB-IKH-260043',
          full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
          email: 'fattah.alisyahputra.harahap.043@tibyan.sch.id',
          role_code: 'pegawai',
          role_codes: ['pegawai'],
          role_name: 'Pegawai / Guru',
          status: 'active',
          is_placeholder_email: true,
          synced_with_supabase: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      const deduped = deduplicateAccounts(duplicateList);

      expect(deduped).toHaveLength(1);
      const unified = deduped[0];
      expect(unified.email).toBe('fattah.alisyahputra.harahap.043@attibyan.sch.id');
      expect(unified.email_aliases).toContain('fattah.alisyahputra.harahap.043@tibyan.sch.id');
      expect(unified.role_codes).toEqual(['admin_hr', 'admin_payroll', 'recruiter', 'pegawai']);
      expect(unified.role_code).toBe('admin_hr');
      expect(unified.synced_with_supabase).toBe(true);
    });

    it('self-heals duplicate accounts in localStorage (e.g. 261 accounts) down to exactly 145 canonical accounts', () => {
      // Generate 145 canonical accounts
      const canonical145 = userManagementService.getAllCanonicalAccounts();
      expect(canonical145.length).toBe(145);

      // Simulate duplicate accounts existing in localStorage (e.g. adding 116 duplicate rows to reach 261)
      const inflatedAccounts: UserAccount[] = [...canonical145];
      for (let i = 0; i < 116; i++) {
        const acc = canonical145[i];
        inflatedAccounts.push({
          ...acc,
          id: `usr-dup-${acc.id}-${i}`,
          email: acc.email.replace('@attibyan.sch.id', '@tibyan.sch.id'),
          role_code: 'pegawai',
          role_codes: ['pegawai'],
          is_placeholder_email: true,
        });
      }

      expect(inflatedAccounts.length).toBe(261);
      localStorage.setItem('tibyan_user_accounts_real_v3', JSON.stringify(inflatedAccounts));

      // Calling getUserAccounts() must immediately self-heal and return exactly 145 accounts
      const cleaned = userManagementService.getUserAccounts();
      expect(cleaned.length).toBe(145);

      // Verify no employee has more than 1 account row
      const empIds = cleaned.map((a) => a.employee_id).filter(Boolean);
      const uniqueEmpIds = new Set(empIds);
      expect(empIds.length).toBe(uniqueEmpIds.size);
    });

    it('authenticates seamlessly using both canonical email and alias email in authenticateLocalUser', () => {
      const canonicalAccount: UserAccount = {
        id: 'usr-fattah-canon',
        profile_id: 'prof-fattah-canon',
        employee_id: 'emp-098',
        employee_code: 'TYB-IKH-260043',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        email: 'fattah.alisyahputra.harahap.043@attibyan.sch.id',
        email_aliases: ['fattah.alisyahputra.harahap.043@tibyan.sch.id'],
        role_code: 'admin_hr',
        role_codes: ['admin_hr', 'admin_payroll', 'recruiter', 'pegawai'],
        role_name: 'Admin HR, Admin Payroll, Admin Rekrutmen, Pegawai / Guru',
        status: 'active',
        is_placeholder_email: false,
        initial_password: 'Attibyan2026',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      userManagementService.saveUserAccounts([canonicalAccount]);

      // 1. Authenticate with canonical @attibyan.sch.id
      const auth1 = userManagementService.authenticateLocalUser(
        'fattah.alisyahputra.harahap.043@attibyan.sch.id',
        'Attibyan2026'
      );
      expect(auth1).not.toBeNull();
      expect(auth1?.account.id).toBe('usr-fattah-canon');

      // 2. Authenticate with alias @tibyan.sch.id
      const auth2 = userManagementService.authenticateLocalUser(
        'fattah.alisyahputra.harahap.043@tibyan.sch.id',
        'Attibyan2026'
      );
      expect(auth2).not.toBeNull();
      expect(auth2?.account.id).toBe('usr-fattah-canon');
      expect(auth2?.account.role_codes).toEqual(['admin_hr', 'admin_payroll', 'recruiter', 'pegawai']);
    });
  });

  describe('Auth Store Multi-Role Session Resolution', () => {
    it('resolves 4 concurrent assigned roles for Fattah during session initialization and allows role switching', async () => {
      const fattahProfile: Profile = {
        id: '68bfcb35-066a-45fb-ac8f-b2f5f2294957',
        auth_user_id: '68bfcb35-066a-45fb-ac8f-b2f5f2294957',
        employee_id: 'emp-098',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        email: 'fattah.alisyahputra.harahap.043@attibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // Set profile and default role assignment in auth store
      useAuthStore.setState({
        profile: fattahProfile,
        roles: [],
        assignedRoles: [],
        activeRoleCode: null,
      });

      // Canonical roles resolution for Fattah
      const fattahCanonicalRoles = getCanonicalMultiRoles(fattahProfile);
      expect(fattahCanonicalRoles).toHaveLength(4);
      expect(fattahCanonicalRoles).toEqual(['admin_hr', 'admin_payroll', 'recruiter', 'pegawai']);

      // Initialize session for Fattah with demo session store in sessionStorage
      const sessionPayload = JSON.stringify({
        profile: fattahProfile,
        roles: [],
        activeInstitution: {
          id: '11111111-1111-1111-1111-111111111111',
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      });

      sessionStorage.setItem('tibyan_demo_session', sessionPayload);
      localStorage.setItem('tibyan_demo_session', sessionPayload);

      useAuthStore.setState({
        isAuthenticated: true,
        profile: fattahProfile,
        roles: [],
        assignedRoles: [],
        activeRoleCode: null,
      });

      await useAuthStore.getState().initializeAuth();

      const state = useAuthStore.getState();
      const assignedCodes = state.assignedRoles.map((r) => r.role_code);
      expect(assignedCodes).toContain('admin_hr');
      expect(assignedCodes).toContain('admin_payroll');
      expect(assignedCodes).toContain('recruiter');
      expect(assignedCodes).toContain('pegawai');

      // Test switching role to Admin Payroll
      const switchedToPayroll = useAuthStore.getState().switchActiveRole('admin_payroll');
      expect(switchedToPayroll).toBe(true);
      expect(useAuthStore.getState().activeRoleCode).toBe('admin_payroll');
      expect(useAuthStore.getState().roles[0]?.role_code).toBe('admin_payroll');

      // Test switching role to Pegawai
      const switchedToPegawai = useAuthStore.getState().switchActiveRole('pegawai');
      expect(switchedToPegawai).toBe(true);
      expect(useAuthStore.getState().activeRoleCode).toBe('pegawai');
      expect(useAuthStore.getState().roles[0]?.role_code).toBe('pegawai');
    });
  });
});
