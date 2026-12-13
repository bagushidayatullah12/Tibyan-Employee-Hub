import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { SuperAdminDashboardView } from '@/components/dashboard/SuperAdminDashboardView';
import { HRDashboardView } from '@/components/dashboard/HRDashboardView';
import { EmployeeHomePage } from '@/pages/employee/EmployeeHomePage';
import { EmployeeProfilePage } from '@/pages/employee/EmployeeProfilePage';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { DEMO_INSTITUTIONS } from '@/modules/auth/demoUsers';
import { saveStoredEmployees, getStoredEmployees } from '@/modules/employees/initialEmployees';
import { calculateCompleteness } from '@/modules/employees/employeeCompleteness';
import { employeeService } from '@/modules/employees/employeeService';
import { superAdminMetricService } from '@/modules/dashboard/services/superAdminMetricService';
import { hrMetricService } from '@/modules/dashboard/services/hrMetricService';
import { employeeMetricService } from '@/modules/dashboard/services/employeeMetricService';
import { createSuccessEnvelope } from '@/modules/dashboard/dashboardResult';
import { resetEmployeeCompletenessSyncCache } from '@/hooks/useCurrentEmployeeCompleteness';
import type { Profile } from '@/types/auth';
import type { Employee } from '@/types/employee';

function createSyntheticPartialEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-synth-001',
    institution_id: DEMO_INSTITUTIONS[0].id,
    employee_code: 'TYB-TEST-001',
    nik: '3201000000000001',
    nip: '99.01.01',
    full_name: 'Synth Pengguna Uji',
    gender: 'L',
    birth_place: 'Medan Uji',
    birth_date: '1995-05-05',
    marital_status: 'married',
    religion: 'Islam',
    phone: '081200000001',
    email: 'synth.user@example.test',
    address: 'Jl. Pengujian No. 1',
    device_user_id: '901',
    employment_status: 'permanent',
    joined_date: '2024-01-01',
    active: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    ...overrides,
  };
}

function createSyntheticProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'usr-synth-001',
    auth_user_id: 'auth-synth-001',
    institution_id: DEMO_INSTITUTIONS[0].id,
    employee_id: 'emp-synth-001',
    full_name: 'Synth Pengguna Uji',
    email: 'synth.user@example.test',
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'light',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('Hero Banner & Employee Profile Completeness Synchronization', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    resetEmployeeCompletenessSyncCache();

    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      activeViewMode: 'admin',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('displays logged-in user real profile completeness on HeroHeader instead of admin operational ratio', () => {
    const partialEmp = createSyntheticPartialEmployee();
    const expectedPct = calculateCompleteness(partialEmp).percentage;
    expect(expectedPct).toBeLessThan(100);

    saveStoredEmployees([partialEmp]);

    useAuthStore.setState({
      profile: createSyntheticProfile({
        employee_id: partialEmp.id,
        full_name: partialEmp.full_name,
        email: partialEmp.email,
      }),
      roles: [
        {
          id: 'ur-synth-1',
          profile_id: 'usr-synth-001',
          role_id: 'role-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: DEMO_INSTITUTIONS[0].id,
          scope_type: 'global',
          created_at: '2024-01-01T00:00:00Z',
        },
      ],
      assignedRoles: [],
      activeRoleCode: 'super_admin',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'admin',
      primaryDashboard: 'super_admin',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
    });

    render(
      <MemoryRouter>
        <HeroHeader
          variant="desktop"
          portalKind="super_admin"
          roleTitleId="Super Admin Hub"
          arcValue={100}
          arcLabelId="Kesiapan Sistem"
        />
      </MemoryRouter>
    );

    expect(screen.getByText(`${expectedPct}% Profil`)).toBeInTheDocument();
    expect(screen.queryByText('100% Profil')).not.toBeInTheDocument();
  });

  it('keeps operational arcValue inside mobile expanded Admin Hero ProgressArc without corrupting personal profile pill', () => {
    const partialEmp = createSyntheticPartialEmployee();
    saveStoredEmployees([partialEmp]);

    useAuthStore.setState({
      profile: createSyntheticProfile({
        employee_id: partialEmp.id,
        full_name: partialEmp.full_name,
        email: partialEmp.email,
      }),
      roles: [],
      assignedRoles: [],
      activeRoleCode: 'super_admin',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'admin',
      primaryDashboard: 'super_admin',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
    });

    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          initialState="expanded"
          portalKind="super_admin"
          roleTitleId="Super Admin Hub"
          arcValue={83}
          arcLabelId="Kesiapan Sistem"
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('img', { name: /Kesiapan Sistem: 83%/i })).toBeInTheDocument();
  });

  it('reactively updates HeroHeader percentage when employee record changes via saveStoredEmployees', () => {
    const partialEmp = createSyntheticPartialEmployee();
    const initialPct = calculateCompleteness(partialEmp).percentage;
    saveStoredEmployees([partialEmp]);

    useAuthStore.setState({
      profile: createSyntheticProfile({
        employee_id: partialEmp.id,
        full_name: partialEmp.full_name,
        email: partialEmp.email,
      }),
      roles: [],
      assignedRoles: [],
      activeRoleCode: 'admin_hr',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'admin',
      primaryDashboard: 'hr',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
    });

    render(
      <MemoryRouter>
        <HeroHeader variant="desktop" portalKind="hr" roleTitleId="Admin HR Hub" />
      </MemoryRouter>
    );

    expect(screen.getByText(`${initialPct}% Profil`)).toBeInTheDocument();

    const updatedEmp: Employee = {
      ...partialEmp,
      emergency_contact: {
        name: 'Kontak Darurat Uji',
        relationship: 'Saudara',
        phone: '081200000099',
      },
      bank_account: {
        bank_name: 'Bank Syariah Uji',
        account_number: '7000000001',
        account_holder: 'Synth Pengguna Uji',
      },
    };
    const updatedPct = calculateCompleteness(updatedEmp).percentage;
    expect(updatedPct).toBeGreaterThan(initialPct);

    act(() => {
      saveStoredEmployees([updatedEmp]);
    });

    expect(screen.getByText(`${updatedPct}% Profil`)).toBeInTheDocument();
  });

  it('SuperAdminDashboardView & HRDashboardView never overwrite personal % Profil with 100% health ratio', async () => {
    const partialEmp = createSyntheticPartialEmployee();
    const expectedPct = calculateCompleteness(partialEmp).percentage;
    saveStoredEmployees([partialEmp]);

    useAuthStore.setState({
      profile: createSyntheticProfile({
        employee_id: partialEmp.id,
        full_name: partialEmp.full_name,
        email: partialEmp.email,
      }),
      roles: [],
      assignedRoles: [],
      activeRoleCode: 'super_admin',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'admin',
      primaryDashboard: 'super_admin',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
    });

    vi.spyOn(superAdminMetricService, 'getMetrics').mockResolvedValue(
      createSuccessEnvelope(
        {
          totalInstitutions: 2,
          totalActiveUsers: 50,
          totalEmployees: 140,
          deviceGatewayStatus: 'online',
          onlineDevicesCount: 2,
          totalDevicesCount: 2, // 100% operational readiness — must NOT show 100% Profil!
          recentAuditCount: 5,
          databaseHealth: 'healthy',
        },
        false
      )
    );

    render(
      <MemoryRouter>
        <SuperAdminDashboardView />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(`${expectedPct}% Profil`)).toBeInTheDocument();
    });
    expect(screen.queryByText('100% Profil')).not.toBeInTheDocument();

    cleanup();

    vi.spyOn(hrMetricService, 'getMetrics').mockResolvedValue(
      createSuccessEnvelope(
        {
          totalEmployees: 0, // 0 employees edge case — must NOT fall back to 100% Profil!
          incompleteDataCount: 0,
          pendingDocumentVerifications: 0,
          expiredDocumentsCount: 0,
          expiringContracts1Month: 0,
          expiringContracts2Months: 0,
          expiringContracts3Months: 0,
          pendingLeaveApprovals: 0,
          resignedThisYear: 0,
        },
        false
      )
    );

    render(
      <MemoryRouter>
        <HRDashboardView />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(`${expectedPct}% Profil`)).toBeInTheDocument();
    });
    expect(screen.queryByText('100% Profil')).not.toBeInTheDocument();
  });

  it('reconcileRemoteEmployees preserves joined employee_assignments and avoids fake defaults on new remote rows', () => {
    saveStoredEmployees([]);

    const result = employeeService.reconcileRemoteEmployees([
      {
        id: 'bbbbbbbb-0901-0000-0000-000000000901',
        institution_id: DEMO_INSTITUTIONS[0].id,
        employee_code: 'TYB-TEST-901',
        full_name: 'Synth Pegawai Cloud',
        email: 'synth.cloud@example.test',
        gender: 'L',
        birth_date: null,
        marital_status: null,
        religion: null,
        joined_date: '2025-01-10',
        active: true,
        employee_assignments: [
          {
            id: 'asg-synth-901',
            unit_id: 'u-synth',
            position_id: 'p-synth',
            is_primary: true,
            effective_from: '2025-01-10',
            created_at: '2025-01-10T00:00:00Z',
            units: {
              id: 'u-synth',
              name: 'Unit Uji Cloud',
              divisions: { id: 'd-synth', name: 'Divisi Uji Cloud' },
            },
            positions: { id: 'p-synth', name: 'Kepala Uji Cloud', code: 'KUC' },
          },
        ],
      },
    ]);

    expect(result.success).toBe(true);
    expect(result.updatedCount).toBe(1);

    const saved = getStoredEmployees().find((e) => e.employee_code === 'TYB-TEST-901');
    expect(saved).toBeDefined();
    expect(saved?.birth_date).toBeUndefined();
    expect(saved?.marital_status).toBeUndefined();
    expect(saved?.religion).toBeUndefined();
    expect(saved?.primary_assignment?.position?.name).toBe('Kepala Uji Cloud');
    expect(saved?.primary_assignment?.unit?.name).toBe('Unit Uji Cloud');
    expect(saved?.primary_assignment?.division?.name).toBe('Divisi Uji Cloud');
  });

  it('EmployeeProfilePage does not copy fields from unrelated stored employees when unresolved', () => {
    const unrelatedEmp = createSyntheticPartialEmployee({
      id: 'emp-synth-other',
      employee_code: 'TYB-OTHER-999',
      full_name: 'Synth Pegawai Lain',
      email: 'other.user@example.test',
      birth_place: 'Kota Rahasia Lain',
    });
    saveStoredEmployees([unrelatedEmp]);

    useAuthStore.setState({
      profile: createSyntheticProfile({
        id: 'usr-synth-missing',
        employee_id: null,
        full_name: 'Synth Pengguna Baru',
        email: 'new.user@example.test',
      }),
      roles: [],
      assignedRoles: [],
      activeRoleCode: 'pegawai',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'employee',
      primaryDashboard: 'employee',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
    });

    vi.spyOn(employeeService, 'syncEmployeesFromRemote').mockResolvedValue({
      success: true,
      remoteCount: 0,
      updatedCount: 0,
    });

    render(
      <MemoryRouter>
        <EmployeeProfilePage />
      </MemoryRouter>
    );

    expect(screen.queryByText('TYB-OTHER-999')).not.toBeInTheDocument();
    expect(screen.queryByText('Kota Rahasia Lain')).not.toBeInTheDocument();
  });

  it('EmployeeHomePage uses metrics.profileCompletenessScore cleanly when local employee cache is absent instead of hardcoded 40%', async () => {
    saveStoredEmployees([]);

    useAuthStore.setState({
      profile: createSyntheticProfile({
        id: 'usr-synth-remote',
        employee_id: 'emp-remote-only',
        full_name: 'Synth Pegawai Remote',
        email: 'remote.user@example.test',
      }),
      roles: [],
      assignedRoles: [],
      activeRoleCode: 'pegawai',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'employee',
      primaryDashboard: 'employee',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
    });

    vi.spyOn(employeeService, 'syncEmployeesFromRemote').mockResolvedValue({
      success: true,
      remoteCount: 0,
      updatedCount: 0,
    });

    vi.spyOn(employeeMetricService, 'getMetrics').mockResolvedValue(
      createSuccessEnvelope(
        {
          profileCompletenessScore: 67,
          pendingLeavesCount: 1,
          remainingLeaveBalance: 10,
          verifiedDocumentsCount: 2,
          latestPaycheckNumber: null,
          latestPaycheckNet: null,
          latestPaycheckPeriod: null,
        },
        false
      )
    );

    render(
      <MemoryRouter>
        <EmployeeHomePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/67%/).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/40%/)).not.toBeInTheDocument();
  });
});
