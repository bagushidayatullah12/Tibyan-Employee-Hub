import { describe, it, expect, beforeEach, vi } from 'vitest';
import { userManagementService, DEFAULT_EMAIL_CONFIG } from '../services/userManagementService';
import { getStoredEmployees, saveStoredEmployees, INITIAL_EMPLOYEES } from '../modules/employees/initialEmployees';
import { useAuthStore } from '../stores/useAuthStore';
import { employeeMetricService } from '../modules/dashboard/services/employeeMetricService';
import { payrollService } from '../modules/payroll/payrollService';

vi.mock('../lib/supabase', () => {
  const queryBuilder = {
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    then: vi.fn((resolve) => resolve({ data: null, error: null })),
  };

  return {
    supabase: {
      from: vi.fn(() => queryBuilder),
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({ data: { user: null }, error: new Error('Mock mode') }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
    },
    isSupabaseConfigured: vi.fn(() => true),
  };
});

describe('User Account & Master Employee Database Connection', () => {
  beforeEach(() => {
    // Reset localStorage and sessionStorage
    localStorage.clear();
    sessionStorage.clear();
    saveStoredEmployees(INITIAL_EMPLOYEES);
    useAuthStore.getState().logout();
  });

  it('1. should generate valid candidates for all 135 master employees', () => {
    const employees = getStoredEmployees();
    expect(employees.length).toBe(135);

    const accounts = userManagementService.getUserAccounts();
    const candidates = userManagementService.generateBulkCandidates(
      employees,
      accounts,
      DEFAULT_EMAIL_CONFIG
    );

    expect(candidates.length).toBe(135);
    // Every candidate must have employee_id matching employee id
    candidates.forEach((c) => {
      expect(c.employee_id).toBeDefined();
      expect(c.employee_id.startsWith('emp-')).toBe(true);
      expect(c.suggested_email).toContain('@tibyan.sch.id');
      expect(c.suggested_password).toBeDefined();
    });
  });

  it('2. should bulk create accounts and bidirectionally connect each account with the employee database', async () => {
    const employees = getStoredEmployees();
    const initialAccounts = userManagementService.getUserAccounts();
    const candidates = userManagementService.generateBulkCandidates(
      employees,
      initialAccounts,
      DEFAULT_EMAIL_CONFIG
    );

    const { createdCount, newAccounts } = await userManagementService.bulkCreateUserAccounts(candidates);
    expect(createdCount).toBe(135);
    expect(newAccounts.length).toBe(135);

    // Verify stored employees are now updated with user_id and active status
    const updatedEmployees = getStoredEmployees();
    expect(updatedEmployees.length).toBe(135);

    for (const acc of newAccounts) {
      expect(acc.employee_id).toBeDefined();
      const matchedEmp = updatedEmployees.find((e) => e.id === acc.employee_id);
      expect(matchedEmp).toBeDefined();
      expect(matchedEmp?.user_id).toBe(acc.id);
      expect(matchedEmp?.email).toBe(acc.email);
      expect(matchedEmp?.active).toBe(true);
    }
  });

  it('3. should allow any created employee to log in with their generated email and password', async () => {
    // Generate bulk accounts first
    const employees = getStoredEmployees();
    const candidates = userManagementService.generateBulkCandidates(
      employees,
      userManagementService.getUserAccounts(),
      DEFAULT_EMAIL_CONFIG
    );
    await userManagementService.bulkCreateUserAccounts(candidates);

    // Pick first employee: SUHENDRI (emp-001)
    const suhendriEmp = getStoredEmployees().find((e) => e.id === 'emp-001');
    expect(suhendriEmp).toBeDefined();
    expect(suhendriEmp?.user_id).toBeDefined();

    const suhendriAccount = userManagementService.getUserAccounts().find((a) => a.employee_id === 'emp-001');
    expect(suhendriAccount).toBeDefined();

    // Login using their generated email and initial_password
    await useAuthStore.getState().login(suhendriAccount!.email, suhendriAccount!.initial_password || 'Tibyan2026!');

    const authState = useAuthStore.getState();
    expect(authState.isAuthenticated).toBe(true);
    expect(authState.profile).toBeDefined();
    expect(authState.profile?.employee_id).toBe('emp-001');
    expect(authState.profile?.email).toBe(suhendriAccount!.email);
    expect(authState.profile?.full_name).toBe(suhendriEmp!.full_name);
    expect(authState.shellKind).toBe('employee');
  });

  it('3b. should allow Fattah Alisyahputra Harahap to log in directly via fattah.alisyahputra.harahap.043@attibyan.sch.id without prior manual account generation', async () => {
    // Attempt login directly with newly generated pattern & bootstrap password
    await useAuthStore.getState().login('fattah.alisyahputra.harahap.043@attibyan.sch.id', 'Attibyan2026');

    const authState = useAuthStore.getState();
    expect(authState.isAuthenticated).toBe(true);
    expect(authState.profile).toBeDefined();
    expect(authState.profile?.employee_id).toBe('emp-098');
    expect(authState.profile?.full_name).toContain('FATTAH ALISYAHPUTRA HARAHAP');
    // Holds 4 concurrent assigned roles including admin_hr and pegawai
    expect(authState.assignedRoles.some((r) => r.role_code === 'pegawai')).toBe(true);
    expect(authState.assignedRoles.some((r) => r.role_code === 'admin_hr')).toBe(true);
    expect(authState.shellKind).toBe('admin');

    // Switching to Pegawai role lens switches shellKind to employee
    useAuthStore.getState().switchActiveRole('pegawai');
    expect(useAuthStore.getState().shellKind).toBe('employee');
  });

  it('4. should reject login if account is suspended', async () => {
    const employees = getStoredEmployees();
    const candidates = userManagementService.generateBulkCandidates(
      employees,
      userManagementService.getUserAccounts(),
      DEFAULT_EMAIL_CONFIG
    );
    await userManagementService.bulkCreateUserAccounts(candidates);

    const suhendriAccount = userManagementService.getUserAccounts().find((a) => a.employee_id === 'emp-001')!;
    userManagementService.toggleUserStatus(suhendriAccount.id); // set to suspended

    await expect(
      useAuthStore.getState().login(suhendriAccount.email, suhendriAccount.initial_password || 'Tibyan2026!')
    ).rejects.toThrow(/dinonaktifkan/i);
  });

  it('5. should confirm no paychecks exist in the system for employee until officially published', async () => {
    const paychecks = await payrollService.getPaychecks({ employeeId: 'emp-001' });
    expect(paychecks.length).toBe(0);

    const nonExistent = await payrollService.getPaycheckById('pc-emp-001-144708');
    expect(nonExistent).toBeNull();
  });

  it('6. should connect logged in employee to their portal metrics & profile completeness with no paychecks', async () => {
    const envelope = await employeeMetricService.getMetrics('emp-001', true);
    expect(envelope.data).toBeDefined();
    // Completeness score is calculated from emp-001 master record using canonical 39-field engine (15/39 = 38% default before Admin HR configuration)
    expect(envelope.data.profileCompletenessScore).toBeGreaterThanOrEqual(35);
    expect(envelope.data.remainingLeaveBalance).toBeGreaterThan(0);
    expect(envelope.data.latestPaycheckPeriod).toBeNull();
    expect(envelope.data.latestPaycheckNet).toBeNull();
    expect(envelope.data.latestPaycheckNumber).toBeNull();
  });

  it('7. should connect employee to their Solution P208 fingerprint mapping', () => {
    const suhendriEmp = getStoredEmployees().find((e) => e.id === 'emp-001');
    expect(suhendriEmp?.device_user_id).toBe('001');

    const faisalEmp = getStoredEmployees().find((e) => e.id === 'emp-002');
    expect(faisalEmp?.device_user_id).toBe('002');
  });
});
