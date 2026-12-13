import { describe, it, expect, beforeEach } from 'vitest';
import {
  userManagementService,
  sanitizeNameToUsername,
  sanitizeCodeToUsername,
  detectRoleFromPosition,
  generateInitialPassword,
  generateUsername,
} from '../services/userManagementService';
import type { CreateUserPayload, EmailDomainConfig } from '../types/userManagement';
import type { Employee } from '../types/employee';

describe('User Management Service Suite', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('1. Hardcoded Template Email & Password Settings', () => {
    it('returns hardcoded email domain, username pattern, and bootstrap password template', () => {
      const config = userManagementService.getEmailDomainConfig();
      expect(config.domain).toBe('attibyan.sch.id');
      expect(config.usernamePattern).toBe('name_and_code_or_device');
      expect(config.defaultPasswordPattern).toBe('fixed');
      expect(config.fixedPassword).toBe('Attibyan2026');
      expect(config.bootstrapPassword).toBe('Attibyan2026');
      expect(config.autoDetectRoleFromPosition).toBe(true);
    });

    it('ignores stale localStorage or custom saves and keeps template permanently locked', () => {
      localStorage.setItem(
        'tibyan_email_config',
        JSON.stringify({
          domain: 'tibyan.sch.id',
          usernamePattern: 'employee_code',
          defaultPasswordPattern: 'code_year',
          fixedPassword: 'LegacyPassword',
          autoDetectRoleFromPosition: false,
        })
      );
      localStorage.setItem('tibyan_bootstrap_password', 'LegacyPassword');

      const customAttempt: EmailDomainConfig = {
        domain: 'pesantren-tibyan.id',
        usernamePattern: 'name_dots',
        defaultRole: 'pegawai',
        defaultPasswordPattern: 'fixed',
        fixedPassword: 'Barakah2026!',
        autoDetectRoleFromPosition: false,
      };
      userManagementService.saveEmailDomainConfig(customAttempt);

      const retrieved = userManagementService.getEmailDomainConfig();
      expect(retrieved.domain).toBe('attibyan.sch.id');
      expect(retrieved.usernamePattern).toBe('name_and_code_or_device');
      expect(retrieved.defaultPasswordPattern).toBe('fixed');
      expect(retrieved.fixedPassword).toBe('Attibyan2026');
      expect(retrieved.autoDetectRoleFromPosition).toBe(true);
    });

    it('locks bootstrap password to Attibyan2026 regardless of overrides', () => {
      expect(userManagementService.getBootstrapPassword()).toBe('Attibyan2026');

      userManagementService.saveBootstrapPassword('CustomPass2026');
      expect(userManagementService.getBootstrapPassword()).toBe('Attibyan2026');

      const reset = userManagementService.resetBootstrapPassword();
      expect(reset).toBe('Attibyan2026');
      expect(userManagementService.getBootstrapPassword()).toBe('Attibyan2026');
    });

    it('initializes demo accounts with bootstrap password Attibyan2026', () => {
      const initialAccounts = userManagementService.getInitialAccounts();
      expect(initialAccounts.length).toBeGreaterThan(0);
      initialAccounts.forEach((acc) => {
        expect(acc.initial_password).toBe('Attibyan2026');
      });
    });

    it('authenticates user using bootstrap password Attibyan2026', async () => {
      const account = await userManagementService.createUserAccount({
        full_name: 'Ustadz Testing Bootstrap',
        email: 'testing.bootstrap@tibyan.sch.id',
        role_code: 'pegawai',
        initial_password: 'Attibyan2026',
      });

      const auth = userManagementService.authenticateLocalUser(account.email, 'Attibyan2026');
      expect(auth).not.toBeNull();
      expect(auth?.account.email).toBe('testing.bootstrap@tibyan.sch.id');
    });

    it('authenticates synthetic multi-role employee emp-098 using generated email zainal.abidin.043@attibyan.sch.id', () => {
      const auth = userManagementService.authenticateLocalUser(
        'zainal.abidin.043@attibyan.sch.id',
        'Attibyan2026'
      );
      expect(auth).not.toBeNull();
      expect(auth?.employee?.full_name).toContain('ZAINAL ABIDIN');
      expect(auth?.account.email).toContain('zainal.abidin.043');
      expect(auth?.account.role_code).toBe('admin_hr');
      expect(auth?.account.role_codes).toContain('pegawai');
      expect(auth?.account.role_codes).toContain('admin_hr');
      expect(auth?.employee?.device_user_id).toBe('043');
    });

    it('authenticates cross-domain when email is registered with @tibyan.sch.id but login is queried with @attibyan.sch.id', async () => {
      await userManagementService.createUserAccount({
        full_name: 'Guru Penguji Domain',
        email: 'guru.penguji@tibyan.sch.id',
        role_code: 'pegawai',
        initial_password: 'Attibyan2026',
      });

      const auth = userManagementService.authenticateLocalUser(
        'guru.penguji@attibyan.sch.id',
        'Attibyan2026'
      );
      expect(auth).not.toBeNull();
      expect(auth?.account.full_name).toBe('Guru Penguji Domain');
    });
  });

  describe('2. Sanitization & Helper Utilities', () => {
    it('sanitizes titles and names into a clean dot username in full mode', () => {
      // 4-part full name without truncation
      expect(
        sanitizeNameToUsername('MUHAMMAD RIZKI DERMAWAN SARAGIH, S.Pd., M.Pd.', 'full')
      ).toBe('muhammad.rizki.dermawan.saragih');

      // Degrees after comma cleanly stripped (e.g. S.Sos.)
      expect(sanitizeNameToUsername('MUHAMMAD IKHSAN, S.Sos.', 'full')).toBe('muhammad.ikhsan');

      // Multi-degree stripping
      expect(sanitizeNameToUsername('SUHENDRI, S.Pd.I, M.Sos.', 'full')).toBe('suhendri');

      // Honorific prefixes & degrees
      expect(sanitizeNameToUsername('Dr. H. Muhammad Ilyas, M.A.', 'full')).toBe('muhammad.ilyas');
      expect(sanitizeNameToUsername('Ustadz Ahmad Fauzi, M.Pd.', 'full')).toBe('ahmad.fauzi');
      expect(sanitizeNameToUsername('Ustadzah Fatimah Az-Zahra', 'full')).toBe('fatimah.az.zahra');

      // Indonesian names starting with Gus, Ibu, etc. must NOT be truncated as titles
      expect(sanitizeNameToUsername('GUSTI PRABOWO, S.Sos.', 'full')).toBe('gusti.prabowo');
      expect(sanitizeNameToUsername('Ibunda Maryam', 'full')).toBe('ibunda.maryam');

      // Genuine title prefixes followed by whitespace or dot must still be stripped
      expect(sanitizeNameToUsername('K.H. Abdullah Syukri, Lc., M.A.', 'full')).toBe('abdullah.syukri');
      expect(sanitizeNameToUsername('KH. Zainal Muttaqin, Lc.', 'full')).toBe('zainal.muttaqin');
      expect(sanitizeNameToUsername('Gus Baha', 'full')).toBe('baha');
    });

    it('supports all username pattern modes when configured', () => {
      const name = 'MUHAMMAD RIZKI DERMAWAN SARAGIH, S.Pd., M.Pd.';

      // First & Last only
      expect(sanitizeNameToUsername(name, 'first_last')).toBe('muhammad.saragih');

      // Initial + Last
      expect(sanitizeNameToUsername(name, 'initial_last')).toBe('m.saragih');

      // First only
      expect(sanitizeNameToUsername(name, 'first_only')).toBe('muhammad');

      // Last only
      expect(sanitizeNameToUsername(name, 'last_only')).toBe('saragih');

      // Compact (without dots)
      expect(sanitizeNameToUsername(name, 'compact')).toBe('muhammadrizkidermawa');

      // Ustadzah with hyphen
      expect(sanitizeNameToUsername('Ustadzah Fatimah Az-Zahra', 'first_last')).toBe('fatimah.zahra');
      expect(sanitizeNameToUsername('Ustadzah Fatimah Az-Zahra', 'initial_last')).toBe('f.zahra');
    });

    it('sanitizes employee codes into valid username prefixes', () => {
      expect(sanitizeCodeToUsername('TYB-IKH-2022-0042')).toBe('tyb.ikh.2022.0042');
    });

    it('auto-detects appropriate role from job position titles', () => {
      expect(detectRoleFromPosition('Pimpinan Pesantren At-Tibyan')).toBe('pimpinan_pesantren');
      expect(detectRoleFromPosition('Kepala Bagian SDM & Kepegawaian')).toBe('admin_hr');
      expect(detectRoleFromPosition('Staff Bendahara & Payroll')).toBe('admin_payroll');
      expect(detectRoleFromPosition('Kepala Cabang Ponpes Akhwat')).toBe('pimpinan_pesantren');
      expect(detectRoleFromPosition('Guru Pengampu Tahfizh')).toBe('pegawai');
    });

    it('generates passwords based on pattern', () => {
      const fixed = generateInitialPassword('fixed', 'ATB-001', 'Test1234!');
      expect(fixed).toBe('Test1234!');

      const codeYear = generateInitialPassword('code_year', 'TYB-IKH-0042');
      expect(codeYear).toContain('#2026!');
    });

    it('generates username combining full name with code or device ID', () => {
      const testEmp: Employee = {
        id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        employee_code: 'TYB-IKH-200001',
        nik: '9901010101900001',
        full_name: 'AHMAD ZAKI, S.Pd.I, M.Sos.',
        gender: 'L',
        birth_place: 'Kota Simulasi',
        birth_date: '1990-01-01',
        marital_status: 'married',
        religion: 'Islam',
        phone: '081200000001',
        email: 'ahmad.zaki@example.com',
        address: 'Kota Simulasi',
        employment_status: 'permanent',
        joined_date: '2020-01-01',
        device_user_id: '001',
        active: true,
        created_at: '2026-01-01T08:00:00Z',
        updated_at: '2026-10-24T08:00:00Z',
      };

      // 1. name_and_code_or_device: uses device_user_id if present
      expect(generateUsername(testEmp, 'name_and_code_or_device')).toBe('ahmad.zaki.001');

      // Fallback when device_user_id is missing: uses code trailing number
      const empNoDevice = { ...testEmp, device_user_id: null };
      expect(generateUsername(empNoDevice, 'name_and_code_or_device')).toBe('ahmad.zaki.200001');

      // 2. name_and_device_id
      expect(generateUsername(testEmp, 'name_and_device_id')).toBe('ahmad.zaki.001');

      // 3. name_and_code
      expect(generateUsername(testEmp, 'name_and_code')).toBe('ahmad.zaki.200001');

      // 4. Verifies GUSTI PRABOWO preserves "gusti" completely in email generation
      const gustiEmp: Employee = {
        ...testEmp,
        id: 'emp-028',
        employee_code: 'TYB-IKH-230008',
        full_name: 'GUSTI PRABOWO, S.Sos.',
        device_user_id: '008',
      };
      expect(generateUsername(gustiEmp, 'name_and_code_or_device')).toBe('gusti.prabowo.008');
    });
  });

  describe('3. Single User Account Creation', () => {
    it('creates an individual user account with placeholder email', async () => {
      const payload: CreateUserPayload = {
        full_name: 'Ustadz Zaidul Akbar',
        email: 'zaidul.akbar@tibyan.sch.id',
        role_code: 'pegawai',
        institution_id: '11111111-1111-1111-1111-111111111111',
        status: 'active',
        initial_password: 'Tibyan2026!',
      };

      const account = await userManagementService.createUserAccount(payload);
      expect(account).toBeDefined();
      expect(account.full_name).toBe('Ustadz Zaidul Akbar');
      expect(account.email).toBe('zaidul.akbar@tibyan.sch.id');
      expect(account.role_code).toBe('pegawai');
      expect(account.branch_name).toBe('Ponpes At Tibyan Ikhwan');
      expect(account.is_placeholder_email).toBe(true);
    });

    it('throws error when creating account with duplicate email', async () => {
      const payload: CreateUserPayload = {
        full_name: 'Same Person',
        email: 'unique.person@tibyan.sch.id',
        role_code: 'pegawai',
      };

      await userManagementService.createUserAccount(payload);

      await expect(userManagementService.createUserAccount(payload)).rejects.toThrow(
        /sudah terdaftar/i
      );
    });
  });

  describe('4. Bulk User Account Creation from Existing Employees', () => {
    it('generates bulk user candidates from stored employees', () => {
      const candidates = userManagementService.getBulkUserCandidates();
      expect(Array.isArray(candidates)).toBe(true);
      expect(candidates.length).toBeGreaterThan(0);

      const first = candidates[0];
      expect(first.employee_id).toBeDefined();
      expect(first.full_name).toBeDefined();
      expect(first.suggested_email).toContain('@attibyan.sch.id');
      expect(first.suggested_password).toBe('Attibyan2026');
      expect(first.suggested_role).toBeDefined();
    });

    it('generates fully written email prefix in bulk candidates for employees starting with "Gusti" with name_and_code_or_device pattern', () => {
      const syntheticGusti: Employee = {
        id: 'emp-sim-gusti',
        institution_id: '11111111-1111-1111-1111-111111111111',
        employee_code: 'TYB-IKH-230008',
        full_name: 'GUSTI PRABOWO, S.Sos.',
        email: 'gusti.prabowo.008@example.test',
        gender: 'L',
        employment_status: 'permanent',
        joined_date: '2023-01-01',
        device_user_id: '008',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
      const employees = [...userManagementService.getEmployees(), syntheticGusti];
      const accounts = userManagementService.getUserAccounts();
      const config: EmailDomainConfig = {
        domain: 'attibyan.sch.id',
        usernamePattern: 'name_and_code_or_device',
        defaultRole: 'pegawai',
        defaultPasswordPattern: 'fixed',
        fixedPassword: 'Attibyan2026',
        bootstrapPassword: 'Attibyan2026',
        autoDetectRoleFromPosition: false,
      };

      const candidates = userManagementService.generateBulkCandidates(employees, accounts, config);
      const gustiCand = candidates.find((c) => c.employee_id === 'emp-sim-gusti');

      expect(gustiCand).toBeDefined();
      expect(gustiCand?.suggested_email).toBe('gusti.prabowo.008@attibyan.sch.id');
    });

    it('performs bulk creation for selected candidates', async () => {
      const candidates = userManagementService.getBulkUserCandidates();
      // Pick 2 candidates that do not already have accounts
      const unassigned = candidates.filter((c) => !c.has_existing_account).slice(0, 2);
      expect(unassigned.length).toBe(2);

      const result = await userManagementService.bulkCreateUserAccounts(unassigned);
      expect(result.createdCount).toBe(2);
      expect(result.newAccounts.length).toBe(2);

      // Verify they now appear in all accounts
      const all = userManagementService.getUserAccounts();
      const match = all.filter((a) =>
        unassigned.some((u) => u.employee_id === a.employee_id)
      );
      expect(match.length).toBe(2);
    });

    it('strictly enforces hardcoded @attibyan.sch.id, Full Name + Code/Device ID, and Attibyan2026 in bulk candidates even if custom config or stale cache is supplied', () => {
      localStorage.setItem(
        'tibyan_email_config',
        JSON.stringify({
          domain: 'tibyan.sch.id',
          usernamePattern: 'employee_code',
          defaultPasswordPattern: 'code_year',
          fixedPassword: 'OldPassword!',
          autoDetectRoleFromPosition: false,
        })
      );

      const candidates = userManagementService.generateBulkCandidates(
        userManagementService.getEmployees().slice(0, 1),
        [],
        {
          domain: 'pesantren-tibyan.org',
          usernamePattern: 'employee_code',
          defaultRole: 'pegawai',
          defaultPasswordPattern: 'code_year',
          fixedPassword: 'Tibyan2026!',
          autoDetectRoleFromPosition: false,
        }
      );
      const first = candidates[0];
      expect(first.suggested_email).toBe('ahmad.zaki.001@attibyan.sch.id');
      expect(first.suggested_password).toBe('Attibyan2026');
    });
  });

  describe('5. User Lifecycle, Status, and Password Reset', () => {
    it('toggles user status between active and suspended', async () => {
      const account = await userManagementService.createUserAccount({
        full_name: 'Status Test User',
        email: 'status.test@tibyan.sch.id',
        role_code: 'pegawai',
      });

      expect(account.status).toBe('active');

      const suspended = userManagementService.toggleUserStatus(account.id);
      expect(suspended.status).toBe('suspended');

      const reactivated = userManagementService.toggleUserStatus(account.id);
      expect(reactivated.status).toBe('active');
    });

    it('resets password and returns a new temporary password', async () => {
      const account = await userManagementService.createUserAccount({
        full_name: 'Reset Password User',
        email: 'reset.user@tibyan.sch.id',
        role_code: 'pegawai',
      });

      const reset = userManagementService.resetPassword(account.id);
      expect(reset.temporaryPassword).toBeDefined();
      expect(reset.temporaryPassword.length).toBeGreaterThanOrEqual(8);
      expect(reset.account.initial_password).toBe(reset.temporaryPassword);
    });

    it('updates user role assignment and branch', async () => {
      const account = await userManagementService.createUserAccount({
        full_name: 'Role Update User',
        email: 'role.user@tibyan.sch.id',
        role_code: 'pegawai',
      });

      const updated = userManagementService.updateUserAccount(account.id, {
        role_code: 'admin_hr',
        branch_name: 'Ponpes At Tibyan Akhwat',
      });

      expect(updated.role_code).toBe('admin_hr');
      expect(updated.branch_name).toBe('Ponpes At Tibyan Akhwat');
    });

    it('deletes user account and unlinks associated employee', async () => {
      const account = await userManagementService.createUserAccount({
        full_name: 'Delete Test User',
        email: 'delete.test@tibyan.sch.id',
        role_code: 'pegawai',
        employee_id: 'emp-001',
      });

      const beforeDelete = userManagementService.getUserAccounts();
      expect(beforeDelete.some((a) => a.id === account.id)).toBe(true);

      const deleted = await userManagementService.deleteUserAccount(account.id);
      expect(deleted.id).toBe(account.id);

      const afterDelete = userManagementService.getUserAccounts();
      expect(afterDelete.some((a) => a.id === account.id)).toBe(false);

      // Verify employee was unlinked
      const employees = userManagementService.getEmployees();
      const linkedEmployee = employees.find((e) => e.id === 'emp-001');
      expect(linkedEmployee?.user_id).toBeFalsy();
    });

    it('throws error when deleting non-existent account ID', async () => {
      await expect(
        userManagementService.deleteUserAccount('non-existent-account-id')
      ).rejects.toThrow('Pengguna tidak ditemukan');
    });
  });

  describe('6. Supabase Live Provisioning & Profiles Synchronization', () => {
    it('executes syncAccountToSupabase with valid structure and handles response gracefully', async () => {
      const account = await userManagementService.createUserAccount({
        full_name: 'Supabase Sync Test User',
        email: 'supabase.test@tibyan.sch.id',
        role_code: 'pegawai',
        initial_password: 'Attibyan2026',
      });

      const syncResult = await userManagementService.syncAccountToSupabase(account, 'Attibyan2026');
      expect(syncResult).toBeDefined();
      expect(typeof syncResult.success).toBe('boolean');
    });

    it('performs syncAllAccountsToSupabase across all registered local accounts', async () => {
      const result = await userManagementService.syncAllAccountsToSupabase();
      expect(result).toBeDefined();
      expect(result.total).toBeGreaterThan(0);
      expect(typeof result.synced).toBe('number');
      expect(typeof result.failed).toBe('number');
      expect(Array.isArray(result.errors)).toBe(true);
    }, 30000);

    it('falls back safely to cached accounts when remote Supabase profiles call is made', async () => {
      const profiles = await userManagementService.fetchRemoteSupabaseProfiles();
      expect(Array.isArray(profiles)).toBe(true);
      expect(profiles.length).toBeGreaterThan(0);
    });
  });
});
