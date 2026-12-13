import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as supabaseModule from '../lib/supabase';
import { supabase } from '../lib/supabase';
import { permissionService } from '../services/permissionService';
import { cloudSyncService } from '../services/cloudSyncService';
import { AdminPermissionsPage } from '../pages/admin/AdminPermissionsPage';
import { EmployeePermissionPage } from '../pages/employee/EmployeePermissionPage';
import { organizationService } from '../modules/organization/organizationService';
import { useAuthStore } from '../stores/useAuthStore';
import { saveStoredEmployees } from '../modules/employees/initialEmployees';
import { offlineMutationQueue } from '../utils/offlineMutationQueue';
import {
  areDivisionsEquivalent,
  reconcileRemoteCloudPermissions,
  resolveActorEmployeeAndDivision,
} from '../utils/permissionSyncUtils';
import type { PermissionRequest } from '../types/permission';
import type { Employee } from '../types/employee';
import type { OrgDivisionNode } from '../types/organization';
import type { Profile, RoleAssignment } from '../types/auth';

const rootDir = path.resolve(__dirname, '../..');
const IKHWAN_INST_ID = '11111111-1111-1111-1111-111111111111';

function createQueryChain(resolvedValue: { data: unknown; error: unknown }) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(resolvedValue),
    single: vi.fn().mockResolvedValue(resolvedValue),
    then: vi.fn((fn: (val: unknown) => unknown) => Promise.resolve(resolvedValue).then(fn)),
  };
  return chain;
}

function makeSyntheticEmployee(overrides: Partial<Employee> & { id: string }): Employee {
  return {
    id: overrides.id,
    institution_id: overrides.institution_id || IKHWAN_INST_ID,
    employee_code: overrides.employee_code || 'SYNTH-EMP-001',
    nik: overrides.nik || '1234567890123456',
    full_name: overrides.full_name || 'PEGAWAI SINTETIS',
    gender: overrides.gender || 'L',
    birth_place: 'Medan',
    birth_date: '1992-01-01',
    marital_status: 'married',
    religion: 'Islam',
    phone: '081200000001',
    email: overrides.email || 'synth@tibyan.test',
    address: 'Jl. Pendidikan No. 1',
    employment_status: 'permanent',
    joined_date: '2024-01-01',
    active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    primary_assignment: overrides.primary_assignment,
  } as Employee;
}

function makeSyntheticPermission(overrides: Partial<PermissionRequest>): PermissionRequest {
  return {
    id: overrides.id || '88888888-0001-4000-8000-000000000001',
    employee_id: overrides.employee_id || 'emp-095',
    employee_code: overrides.employee_code || 'SYNTH-IKH-9001',
    employee_name: overrides.employee_name || 'STAF PENGAJAR SINTETIS',
    institution_id: overrides.institution_id || IKHWAN_INST_ID,
    division_id: overrides.division_id || 'div-dik',
    division_name: overrides.division_name || 'Pendidikan & Pengajaran',
    unit_id: overrides.unit_id || 'u-dik-kur',
    unit_name: overrides.unit_name || 'Kurikulum & Guru MTs/MA',
    position_name: overrides.position_name || 'Guru',
    permission_type: overrides.permission_type || 'late_fingerprint',
    date: overrides.date || '2026-11-16',
    start_time: overrides.start_time ?? null,
    end_time: overrides.end_time ?? '11:30',
    reason: overrides.reason || 'Kendala perjalanan dinas sintesis',
    status: overrides.status || 'pending_hr',
    created_at: overrides.created_at || '2026-11-16T03:00:00.000Z',
    updated_at: overrides.updated_at || '2026-11-16T03:00:00.000Z',
    ...overrides,
  };
}

describe('Kadiv Permission Stuttering, Flashing, RLS & Sync Regression Suite', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    cloudSyncService.resetWriteGuards();
    permissionService._clearAll();
    const pending = await offlineMutationQueue.list();
    for (const item of pending) {
      await offlineMutationQueue.discard(item.id);
    }
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
    });
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
      writable: true,
    });
  });

  afterEach(() => {
    cloudSyncService.resetWriteGuards();
    vi.restoreAllMocks();
  });

  it('1. prevents RLS [] response from wiping shared_permission_requests_v1 and stops ping-pong events', async () => {
    const reqKadiv = makeSyntheticPermission({
      id: '88888888-0002-4000-8000-000000000002',
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      employee_name: 'USTADZ SINTETIS SATU',
      division_id: 'div-dik',
      division_name: 'Pendidikan & Pengajaran',
      permission_type: 'leave_office',
      status: 'pending_kadiv',
    });
    const staleLocalOrphan = makeSyntheticPermission({
      id: '99999999-0003-4000-8000-000000000003',
      employee_name: 'ORPHAN LOKAL DIHAPUS',
    });

    // Local initially holds a deleted orphan
    localStorage.setItem('tibyan_permission_requests_v1', JSON.stringify([staleLocalOrphan]));

    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(cloudSyncService, 'getCloudConfig').mockResolvedValue([reqKadiv]);
    // Postgres permission_requests returns [] due to strict pre-048 RLS
    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'permission_requests') {
        return createQueryChain({ data: [], error: null }) as never;
      }
      return createQueryChain({ data: [], error: null }) as never;
    });

    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener('tibyan:permissions-updated', listener);

    try {
      // Cycle 1: reconciles reqKadiv from shared_permission_requests_v1 & drops orphan
      const first = await permissionService.syncFromRemote();
      expect(first.map((r) => r.id)).toEqual([reqKadiv.id]);
      expect(events).toHaveLength(1);

      // Cycle 2 & 3: repeated sync must be strictly idempotent (zero wipe, zero redundant events)
      const second = await permissionService.syncFromRemote();
      const third = await permissionService.syncFromRemote();
      expect(second.map((r) => r.id)).toEqual([reqKadiv.id]);
      expect(third.map((r) => r.id)).toEqual([reqKadiv.id]);
      expect(events).toHaveLength(1);
    } finally {
      window.removeEventListener('tibyan:permissions-updated', listener);
    }
  });

  it('2. reconciles remote/cloud conflicts by freshness & status rank and collapses local prm- aliases', () => {
    const base = makeSyntheticPermission({
      id: 'aaaaaaaa-1111-4000-8000-000000000001',
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      employee_code: 'SYNTH-9001',
      permission_type: 'leave_campus',
      date: '2026-11-18',
      start_time: '09:00',
      status: 'pending_kadiv',
      updated_at: '2026-11-18T02:00:00.000Z',
    });

    const fresherCloudApproved: PermissionRequest = {
      ...base,
      status: 'approved',
      kadiv_status: 'approved',
      hr_status: 'approved',
      updated_at: '2026-11-18T04:00:00.000Z',
    };

    const localAliasDraft: PermissionRequest = {
      ...base,
      id: 'prm-local-999999',
      employee_id: 'emp-095',
      status: 'pending_kadiv',
      updated_at: '2026-11-18T01:59:00.000Z',
    };

    const reconciled = reconcileRemoteCloudPermissions({
      remote: [base],
      cloud: [fresherCloudApproved, localAliasDraft],
      activeOutbox: [],
      isDummy: () => false,
    });

    expect(reconciled).toHaveLength(1);
    expect(reconciled[0].id).toBe(base.id);
    expect(reconciled[0].status).toBe('approved');
  });

  it('3. matches division IDs, Divisi prefixes, and canonical employee IDs without false positives', () => {
    expect(
      areDivisionsEquivalent(
        'uuid-div-from-db',
        '2. Divisi Pendidikan & Pengajaran',
        'div-dik',
        'Pendidikan & Pengajaran'
      )
    ).toBe(true);

    expect(
      areDivisionsEquivalent('div-dik', '', 'uuid-db-2', 'Divisi Pendidikan & Pengajaran')
    ).toBe(true);

    // Must never match empty division strings or different divisions
    expect(areDivisionsEquivalent('', '', 'div-dik', 'Pendidikan & Pengajaran')).toBe(false);
    expect(
      areDivisionsEquivalent('div-4', 'Humas & Dakwah', 'div-dik', 'Pendidikan & Pengajaran')
    ).toBe(false);

    const kadivEmployee = makeSyntheticEmployee({
      id: 'emp-004',
      employee_code: 'SYNTH-KADIV-04',
      full_name: 'KADIV SINTETIS HUMAS',
      email: 'kadiv.humas@tibyan.test',
      primary_assignment: {
        division: { id: 'div-4', name: 'Humas & Dakwah' },
        unit: { id: 'u-humas', name: 'Unit Media & IT' },
        position: { id: 'pos-kadiv', name: 'Kepala Divisi' },
      } as Employee['primary_assignment'],
    });

    const profile: Profile = {
      id: 'prof-kadiv-4',
      auth_user_id: 'auth-kadiv-4',
      employee_id: 'bbbbbbbb-0004-0000-0000-000000000004',
      institution_id: IKHWAN_INST_ID,
      full_name: 'KADIV SINTETIS HUMAS',
      email: 'kadiv.humas@tibyan.test',
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'light',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const resolved = resolveActorEmployeeAndDivision({
      profile,
      roles: [],
      employees: [kadivEmployee],
      masterDivisions: [],
    });

    expect(resolved.employee?.id).toBe('emp-004');
    expect(resolved.divisionId).toBe('div-4');
    expect(resolved.divisionName).toBe('Humas & Dakwah');
  });

  it('4. AdminPermissionsPage keeps Kadiv leave_office requests stably visible despite RLS [] and excludes hr_only fingerprint items', async () => {
    const kadivEmp = makeSyntheticEmployee({
      id: 'emp-004',
      employee_code: 'SYNTH-004',
      full_name: 'KADIV PENDIDIKAN SINTETIS',
      email: 'kadiv.pendidikan@tibyan.test',
      primary_assignment: {
        division: { id: 'div-dik', name: 'Pendidikan & Pengajaran' },
        unit: { id: 'u-dik-kur', name: 'Kurikulum & Guru MTs/MA' },
        position: { id: 'pos-kadiv', name: 'Kepala Divisi' },
      } as Employee['primary_assignment'],
    });

    saveStoredEmployees([kadivEmp]);

    const leaveOfficeReq = makeSyntheticPermission({
      id: '77777777-0004-4000-8000-000000000004',
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      employee_code: 'SYNTH-IKH-9001',
      employee_name: 'GURU PENGAJAR SINTETIS',
      division_id: 'div-dik',
      division_name: 'Pendidikan & Pengajaran',
      permission_type: 'leave_office',
      start_time: '09:00',
      end_time: '11:30',
      status: 'pending',
      reason: 'Laporan izin keluar kantor harus tampil stabil untuk Kadiv',
    });

    const hrOnlyFingerprintPending = makeSyntheticPermission({
      id: '77777777-0004-4000-8000-000000000099',
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      employee_code: 'SYNTH-IKH-9002',
      employee_name: 'STAF FINGERPRINT PENDING',
      division_id: 'div-dik',
      division_name: 'Pendidikan & Pengajaran',
      permission_type: 'late_fingerprint',
      status: 'pending_hr',
      reason: 'Izin terlambat fingerprint pending khusus HR',
    });

    const hrOnlySkipHistory = makeSyntheticPermission({
      id: '77777777-0004-4000-8000-000000000098',
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      employee_code: 'SYNTH-IKH-9003',
      employee_name: 'STAF SKIP FINGERPRINT RIWAYAT',
      division_id: 'div-dik',
      division_name: 'Pendidikan & Pengajaran',
      permission_type: 'skip_fingerprint',
      status: 'approved',
      reason: 'Riwayat tidak fingerprint khusus HR',
    });

    const initialList = [leaveOfficeReq, hrOnlyFingerprintPending, hrOnlySkipHistory];
    localStorage.setItem('tibyan_permission_requests_v1', JSON.stringify(initialList));

    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(cloudSyncService, 'getCloudConfig').mockResolvedValue(initialList);
    vi.spyOn(supabase, 'from').mockImplementation(() => {
      return createQueryChain({ data: [], error: null }) as never;
    });

    const roles: RoleAssignment[] = [
      {
        id: 'ra-kadiv-1',
        profile_id: 'prof-kadiv-1',
        role_id: 'role-kadiv',
        role_code: 'kepala_divisi',
        role_name: 'Kepala Divisi',
        institution_id: IKHWAN_INST_ID,
        scope_type: 'institution',
        scope_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    useAuthStore.setState({
      profile: {
        id: 'prof-kadiv-1',
        auth_user_id: 'auth-kadiv-1',
        employee_id: 'bbbbbbbb-0004-0000-0000-000000000004',
        institution_id: IKHWAN_INST_ID,
        full_name: 'KADIV PENDIDIKAN SINTETIS',
        email: 'kadiv.pendidikan@tibyan.test',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles,
      assignedRoles: roles,
      activeRoleCode: 'kepala_divisi',
    });

    render(
      <MemoryRouter>
        <AdminPermissionsPage />
      </MemoryRouter>
    );

    // Must remain rendered cleanly even after remote RLS [] returns and events fire
    await waitFor(() => {
      expect(screen.getByText('GURU PENGAJAR SINTETIS')).toBeInTheDocument();
    });

    // HR-only fingerprint requests must NOT appear in Kadiv approval queue or dropdown
    expect(screen.queryByText('STAF FINGERPRINT PENDING')).not.toBeInTheDocument();
    expect(screen.queryByText(/Izin Terlambat Presensi Fingerprint \(HR\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Izin Tidak Presensi Fingerprint \(HR\)/i)).not.toBeInTheDocument();

    // Simulate incoming event burst as occurs on real Desktop/APK realtime ticks
    await act(async () => {
      window.dispatchEvent(new CustomEvent('tibyan:permissions-updated', { detail: { source: 'cloudConfigSync' } }));
      window.dispatchEvent(new CustomEvent('tibyan:employees-updated'));
      await new Promise((r) => setTimeout(r, 320));
    });

    expect(screen.getByText('GURU PENGAJAR SINTETIS')).toBeInTheDocument();
    expect(screen.queryByText('Antrean Kosong')).not.toBeInTheDocument();

    // Check History tab: HR-only skip_fingerprint must ALSO be excluded from Kadiv history
    fireEvent.click(screen.getByText('Riwayat Keputusan Izin'));
    await waitFor(() => {
      expect(screen.queryByText('STAF SKIP FINGERPRINT RIWAYAT')).not.toBeInTheDocument();
    });
  });

  it('5. approvePermission by Kadiv preserves other divisions inside shared_permission_requests_v1', async () => {
    const reqPendidikan = makeSyntheticPermission({
      id: '77777777-0005-4000-8000-000000000005',
      employee_id: 'emp-095',
      employee_code: 'SYNTH-095',
      employee_name: 'STAF PENDIDIKAN SINTETIS',
      division_id: 'div-dik',
      division_name: 'Pendidikan & Pengajaran',
      permission_type: 'leave_office',
      start_time: '10:00',
      end_time: '11:30',
      status: 'pending_kadiv',
    });
    const reqHumasOtherDivision = makeSyntheticPermission({
      id: '77777777-0006-4000-8000-000000000006',
      employee_id: 'emp-096',
      employee_code: 'SYNTH-096',
      employee_name: 'STAF HUMAS SINTETIS',
      division_id: 'div-4',
      division_name: 'Humas & Dakwah',
      permission_type: 'leave_office',
      start_time: '13:00',
      end_time: '14:00',
      status: 'pending_kadiv',
    });

    // Local store only holds Pendidikan request (e.g., partial RLS subset),
    // while shared_permission_requests_v1 cloud holds both divisions.
    localStorage.setItem('tibyan_permission_requests_v1', JSON.stringify([reqPendidikan]));
    localStorage.setItem(
      'tibyan_cloud_config_shared_permission_requests_v1',
      JSON.stringify([reqPendidikan, reqHumasOtherDivision])
    );

    const kadivRoles: RoleAssignment[] = [
      {
        id: 'ra-kadiv-approval',
        profile_id: 'prof-kadiv-approval',
        role_id: 'role-kadiv',
        role_code: 'kepala_divisi',
        role_name: 'Kepala Divisi',
        institution_id: IKHWAN_INST_ID,
        scope_type: 'institution',
        scope_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const updated = await permissionService.approvePermission(
      {
        request_id: reqPendidikan.id,
        decision: 'approved',
        approver_id: 'emp-004',
        approver_name: 'KADIV PENDIDIKAN SINTETIS',
        approver_role: 'kepala_divisi',
        approver_division_id: 'div-dik',
        notes: 'Disetujui sesuai jadwal unit',
      },
      kadivRoles,
      'div-dik',
      'Divisi Pendidikan & Pengajaran'
    );

    expect(updated.status).toBe('approved');
    const sharedCloud = JSON.parse(
      localStorage.getItem('tibyan_cloud_config_shared_permission_requests_v1') || '[]'
    ) as PermissionRequest[];
    expect(sharedCloud.some((r) => r.id === reqPendidikan.id && r.status === 'approved')).toBe(true);
    expect(sharedCloud.some((r) => r.id === reqHumasOtherDivision.id)).toBe(true);
  });

  it('6. scopes Kadiv history & approval strictly to staff under Kadiv division in Admin HR Menu Struktur Organisasi', async () => {
    const kadivEmp = makeSyntheticEmployee({
      id: 'emp-synth-kadiv',
      employee_code: 'SYNTH-KADIV-01',
      full_name: 'KADIV AKADEMIK SINTETIS',
      email: 'kadiv.akademik@tibyan.test',
    });
    const staffSameDiv = makeSyntheticEmployee({
      id: 'emp-synth-10',
      employee_code: 'SYNTH-010',
      full_name: 'STAF AKADEMIK SINTETIS',
      email: 'staf.akademik@tibyan.test',
    });
    const staffOtherDiv = makeSyntheticEmployee({
      id: 'emp-synth-20',
      employee_code: 'SYNTH-020',
      full_name: 'STAF HUMAS SINTETIS',
      email: 'staf.humas@tibyan.test',
    });
    const staffUnassigned = makeSyntheticEmployee({
      id: 'emp-synth-30',
      employee_code: 'SYNTH-030',
      full_name: 'STAF NON-UNIT SINTETIS',
      email: 'staf.nonunit@tibyan.test',
    });

    saveStoredEmployees([kadivEmp, staffSameDiv, staffOtherDiv, staffUnassigned]);

    const initialOrg: OrgDivisionNode[] = [
      {
        id: 'div-org-acad',
        name: 'Divisi Akademik Sintetis',
        description: 'Divisi akademik uji',
        headName: 'KADIV AKADEMIK SINTETIS',
        units: [
          {
            id: 'unit-acad-1',
            name: 'Unit Kurikulum Sintetis',
            code: 'UNIT_ACAD',
            headName: 'Belum Ditunjuk',
            employeeCount: 1,
            memberIds: ['emp-synth-10'],
            excludedMemberIds: [],
          },
        ],
      },
      {
        id: 'div-org-humas',
        name: 'Divisi Humas Sintetis',
        description: 'Divisi humas uji',
        headName: 'KADIV HUMAS SINTETIS',
        units: [
          {
            id: 'unit-humas-1',
            name: 'Unit Media Sintetis',
            code: 'UNIT_HUMAS',
            headName: 'Belum Ditunjuk',
            employeeCount: 1,
            memberIds: ['emp-synth-20'],
            excludedMemberIds: [],
          },
        ],
      },
    ];
    organizationService.saveDivisions(initialOrg, 'ikhwan');

    const reqSameDivOffice = makeSyntheticPermission({
      id: '77777777-0010-4000-8000-000000000010',
      employee_id: 'emp-synth-10',
      employee_code: 'SYNTH-010',
      employee_name: 'STAF AKADEMIK SINTETIS',
      division_id: 'div-dik', // bahkan bila ID lama masih tertulis div-dik
      division_name: 'Pendidikan & Pengajaran',
      permission_type: 'leave_office',
      status: 'pending',
      reason: 'Izin keluar kantor staf akademik di struktur organisasi',
    });
    const reqOtherDivStaleTag = makeSyntheticPermission({
      id: '77777777-0020-4000-8000-000000000020',
      employee_id: 'emp-synth-20',
      employee_code: 'SYNTH-020',
      employee_name: 'STAF HUMAS SINTETIS',
      division_id: 'div-org-acad', // meski req lama bertag div-org-acad, HR sudah memindahkannya ke Divisi Humas!
      division_name: 'Divisi Akademik Sintetis',
      permission_type: 'leave_office',
      status: 'pending',
      reason: 'Tidak boleh tampil di Kadiv Akademik setelah pindah divisi',
    });
    const reqUnassignedHistory = makeSyntheticPermission({
      id: '77777777-0030-4000-8000-000000000030',
      employee_id: 'emp-synth-30',
      employee_code: 'SYNTH-030',
      employee_name: 'STAF NON-UNIT SINTETIS',
      division_id: 'div-org-acad',
      division_name: 'Divisi Akademik Sintetis',
      permission_type: 'leave_campus',
      status: 'approved',
      reason: 'Staf tanpa unit pada struktur organisasi',
    });

    localStorage.setItem(
      'tibyan_permission_requests_v1',
      JSON.stringify([reqSameDivOffice, reqOtherDivStaleTag, reqUnassignedHistory])
    );

    const kadivRoles: RoleAssignment[] = [
      {
        id: 'ra-kadiv-org',
        profile_id: 'prof-kadiv-org',
        role_id: 'role-kadiv',
        role_code: 'kepala_divisi',
        role_name: 'Kepala Divisi',
        institution_id: IKHWAN_INST_ID,
        scope_type: 'institution',
        scope_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    useAuthStore.setState({
      profile: {
        id: 'prof-kadiv-org',
        auth_user_id: 'auth-kadiv-org',
        employee_id: 'emp-synth-kadiv',
        institution_id: IKHWAN_INST_ID,
        full_name: 'KADIV AKADEMIK SINTETIS',
        email: 'kadiv.akademik@tibyan.test',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: kadivRoles,
      assignedRoles: kadivRoles,
      activeRoleCode: 'kepala_divisi',
      activeInstitution: {
        id: IKHWAN_INST_ID,
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'tibyan-ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    });

    render(
      <MemoryRouter>
        <AdminPermissionsPage />
      </MemoryRouter>
    );

    // Header menampilkan divisi sesuai headName Struktur Organisasi
    expect(await screen.findByText(/Kepala Divisi: Divisi Akademik Sintetis/i)).toBeInTheDocument();
    // Staf di divisi Kadiv pada Struktur Organisasi tampil
    expect(screen.getByText('STAF AKADEMIK SINTETIS')).toBeInTheDocument();
    // Staf divisi lain & staf non-unit tidak tampil
    expect(screen.queryByText('STAF HUMAS SINTETIS')).not.toBeInTheDocument();
    expect(screen.queryByText('STAF NON-UNIT SINTETIS')).not.toBeInTheDocument();

    // Riwayat Keputusan Izin juga terisolasi ketat pada staf di Struktur Organisasi Kadiv
    fireEvent.click(screen.getByText('Riwayat Keputusan Izin'));
    await waitFor(() => {
      expect(screen.queryByText('STAF NON-UNIT SINTETIS')).not.toBeInTheDocument();
    });

    // Kembali ke Antrean lalu simulasi Admin HR memindahkan STAF HUMAS masuk ke Divisi Akademik
    fireEvent.click(screen.getByText('Antrean Menunggu Persetujuan'));
    await act(async () => {
      const updatedOrg: OrgDivisionNode[] = [
        {
          ...initialOrg[0],
          units: [
            {
              ...initialOrg[0].units[0],
              memberIds: ['emp-synth-10', 'emp-synth-20'],
              employeeCount: 2,
            },
          ],
        },
        {
          ...initialOrg[1],
          units: [
            {
              ...initialOrg[1].units[0],
              memberIds: [],
              employeeCount: 0,
            },
          ],
        },
      ];
      organizationService.saveDivisions(updatedOrg, 'ikhwan');
    });

    await waitFor(() => {
      expect(screen.getByText('STAF HUMAS SINTETIS')).toBeInTheDocument();
    });
  });

  it('7. EmployeePermissionPage hides hr_only from Persetujuan Tim Divisi tab while keeping Kadiv personal fingerprint under Izin Saya', async () => {
    const kadivEmp = makeSyntheticEmployee({
      id: 'emp-synth-kadiv-2',
      employee_code: 'SYNTH-KADIV-02',
      full_name: 'KADIV KEPENGASUHAN SINTETIS',
      email: 'kadiv.asuh@tibyan.test',
    });
    const subordinateEmp = makeSyntheticEmployee({
      id: 'emp-synth-sub-2',
      employee_code: 'SYNTH-SUB-02',
      full_name: 'STAF MUSYRIF SINTETIS',
      email: 'staf.asuh@tibyan.test',
    });
    saveStoredEmployees([kadivEmp, subordinateEmp]);

    organizationService.saveDivisions(
      [
        {
          id: 'div-org-asuh',
          name: 'Divisi Kepengasuhan Sintetis',
          description: 'Pengasuhan santri',
          headName: 'KADIV KEPENGASUHAN SINTETIS',
          units: [
            {
              id: 'unit-asrama-synth',
              name: 'Unit Asrama Sintetis',
              code: 'ASR_SYN',
              headName: 'STAF MUSYRIF SINTETIS',
              employeeCount: 1,
              memberIds: ['emp-synth-sub-2'],
              excludedMemberIds: [],
            },
          ],
        },
      ],
      'ikhwan'
    );

    const kadivOwnFingerprint = makeSyntheticPermission({
      id: '77777777-0041-4000-8000-000000000041',
      employee_id: 'emp-synth-kadiv-2',
      employee_code: 'SYNTH-KADIV-02',
      employee_name: 'KADIV KEPENGASUHAN SINTETIS',
      division_id: 'div-org-asuh',
      division_name: 'Divisi Kepengasuhan Sintetis',
      permission_type: 'late_fingerprint',
      status: 'pending_hr',
      reason: 'Izin terlambat pribadi milik kepala divisi sendiri',
    });
    const subOfficeReq = makeSyntheticPermission({
      id: '77777777-0042-4000-8000-000000000042',
      employee_id: 'emp-synth-sub-2',
      employee_code: 'SYNTH-SUB-02',
      employee_name: 'STAF MUSYRIF SINTETIS',
      division_id: 'div-org-asuh',
      division_name: 'Divisi Kepengasuhan Sintetis',
      permission_type: 'leave_office',
      status: 'pending',
      reason: 'Izin keluar kantor bawahan unit asrama',
    });
    const subFingerprintReq = makeSyntheticPermission({
      id: '77777777-0043-4000-8000-000000000043',
      employee_id: 'emp-synth-sub-2',
      employee_code: 'SYNTH-SUB-02',
      employee_name: 'STAF MUSYRIF SINTETIS',
      division_id: 'div-org-asuh',
      division_name: 'Divisi Kepengasuhan Sintetis',
      permission_type: 'late_fingerprint',
      status: 'pending_hr',
      reason: 'Izin fingerprint bawahan khusus HR saja',
    });

    localStorage.setItem(
      'tibyan_permission_requests_v1',
      JSON.stringify([kadivOwnFingerprint, subOfficeReq, subFingerprintReq])
    );

    const kadivRoles: RoleAssignment[] = [
      {
        id: 'ra-kadiv-emp',
        profile_id: 'prof-kadiv-emp',
        role_id: 'role-kadiv',
        role_code: 'kepala_divisi',
        role_name: 'Kepala Divisi',
        institution_id: IKHWAN_INST_ID,
        scope_type: 'institution',
        scope_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    useAuthStore.setState({
      profile: {
        id: 'prof-kadiv-emp',
        auth_user_id: 'auth-kadiv-emp',
        employee_id: 'emp-synth-kadiv-2',
        institution_id: IKHWAN_INST_ID,
        full_name: 'KADIV KEPENGASUHAN SINTETIS',
        email: 'kadiv.asuh@tibyan.test',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: kadivRoles,
      assignedRoles: kadivRoles,
      activeRoleCode: 'kepala_divisi',
    });

    render(
      <MemoryRouter>
        <EmployeePermissionPage />
      </MemoryRouter>
    );

    // Tab Izin Saya tetap menampilkan izin fingerprint pribadi Kadiv sendiri
    expect(
      await screen.findByText(/Izin terlambat pribadi milik kepala divisi sendiri/i)
    ).toBeInTheDocument();

    // Pindah ke tab Persetujuan Tim Divisi
    fireEvent.click(screen.getByText(/Persetujuan Tim Divisi/i));

    await waitFor(() => {
      expect(screen.getByText(/Izin keluar kantor bawahan unit asrama/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Izin fingerprint bawahan khusus HR saja/i)).not.toBeInTheDocument();
  });

  it('8. awaits shared_permission_requests_v1 cloud upload inside createPermission and protects pending items if RLS returns []', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const newDbId = '66666666-0001-4000-8000-000000000001';
    const setConfigSpy = vi.spyOn(cloudSyncService, 'setCloudConfig').mockResolvedValue(false);
    vi.spyOn(cloudSyncService, 'getCloudConfig').mockResolvedValue([]);

    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'permission_requests') {
        const chain = createQueryChain({ data: { id: newDbId }, error: null });
        chain.select = vi.fn().mockImplementation(() => {
          return createQueryChain({ data: [], error: null });
        });
        chain.insert = vi.fn().mockImplementation(() => {
          return {
            select: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { id: newDbId }, error: null }),
            }),
          };
        });
        return chain as never;
      }
      return createQueryChain({ data: [], error: null }) as never;
    });

    const created = await permissionService.createPermission({
      employee_id: 'emp-095',
      employee_code: 'SYNTH-095',
      employee_name: 'PEGAWAI UJI SUBMIT SINTETIS',
      institution_id: IKHWAN_INST_ID,
      division_id: 'div-dik',
      division_name: 'Pendidikan & Pengajaran',
      permission_type: 'leave_office',
      date: '2026-11-17',
      start_time: '09:00',
      end_time: '11:30',
      reason: 'Pengajuan izin keluar kantor harus tersimpan tahan banting',
    });

    // setCloudConfig sudah dipanggil dan ditunggu selesai sebelum createPermission resolve
    expect(setConfigSpy).toHaveBeenCalled();

    // Walau setCloudConfig gagal (false) dan SELECT permission_requests terkena RLS [],
    // syncFromRemote() tidak boleh menghapus item yang belum terkonfirmasi masuk cloud!
    const synced = await permissionService.syncFromRemote({ force: true });
    expect(synced.some((r) => r.id === created.id && r.permission_type === 'leave_office')).toBe(true);
  });

  it('9. ensures Migration 048 fixes Kadiv RLS visibility securely, reads Struktur Organisasi, and excludes hr_only for pure Kadiv', () => {
    const sql048 = fs.readFileSync(
      path.join(rootDir, 'supabase/migrations/048_kadiv_permission_visibility_and_rls_fix.sql'),
      'utf8'
    );

    expect(sql048).toContain('public.normalize_division_label');
    expect(sql048).toContain('public.current_user_division_refs');
    expect(sql048).toContain('public.current_user_division_ids');
    expect(sql048).toContain('public.can_access_employee');
    expect(sql048).toContain('public.can_access_permission_request');
    expect(sql048).toContain('__primary_assignment');
    expect(sql048).toContain('org_divisions_ikhwan');
    expect(sql048).toContain('org_divisions_akhwat');
    expect(sql048).toContain("'skip_fingerprint', 'late_fingerprint'");
    expect(sql048).toContain('CREATE POLICY "permission_requests_select"');
    expect(sql048).toContain('CREATE POLICY "permission_requests_update"');
    expect(sql048).toContain('REPLICA IDENTITY FULL');
    expect(sql048).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(sql048).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
  });
});
