import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import {
  contractService,
  getStoredContracts,
  isDummyContract,
  LOCAL_CONTRACTS_STORAGE_KEY,
} from '../modules/contracts/contractService';
import {
  permissionService,
  isDummyPermissionRequest,
  PERMISSION_STORAGE_KEY,
} from '../services/permissionService';
import { AdminContractsPage } from '../pages/admin/AdminContractsPage';
import { AdminPermissionsPage } from '../pages/admin/AdminPermissionsPage';
import { useAuthStore } from '../stores/useAuthStore';
import * as supabaseModule from '../lib/supabase';
import type { EmploymentContract } from '../types/contract';
import type { PermissionRequest } from '../types/permission';
import type { Profile, RoleAssignment } from '../types/auth';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';

function createMockAdminProfile(): Profile {
  return {
    id: 'usr-admin-hr-ikhwan',
    auth_user_id: 'auth-admin-hr',
    institution_id: IKHWAN_ID,
    employee_id: 'emp-037',
    full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
    email: 'aminal.fahri@tibyan.sch.id',
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

const adminHrRoles: RoleAssignment[] = [
  {
    id: 'ra-01',
    profile_id: 'usr-admin-hr-ikhwan',
    role_id: 'r-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: IKHWAN_ID,
    scope_type: 'institution',
    created_at: '2026-01-01T00:00:00.000Z',
  },
];

describe('Contract & Permission Dummy Data Removal & Default Empty System Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem(LOCAL_CONTRACTS_STORAGE_KEY);
    localStorage.removeItem(PERMISSION_STORAGE_KEY);
    vi.restoreAllMocks();

    useAuthStore.setState({
      profile: createMockAdminProfile(),
      roles: adminHrRoles,
      shellKind: 'admin',
      isAuthenticated: true,
      isLoading: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('A. Kontrak Kerja (Employment Contracts)', () => {
    it('1. isDummyContract accurately identifies all sample dummy contracts', () => {
      // Dummy contracts from seed / screenshot
      expect(
        isDummyContract({
          id: 'dddddd01-0000-0000-0000-000000000001',
          contract_no: 'PKWT-IKH-2025-012',
          notes: 'Kontrak Guru Tahfizh Tahun ke-2',
        })
      ).toBe(true);

      expect(
        isDummyContract({
          id: 'dddddd02-0000-0000-0000-000000000002',
          contract_no: 'PKWT-IKH-2025-010',
          notes: 'Kontrak Kepala Unit',
        })
      ).toBe(true);

      expect(
        isDummyContract({
          id: 'dddddd03-0000-0000-0000-000000000003',
          contract_no: 'PKWTT-IKH-2015-001',
          notes: 'Karyawan Tetap Admin HR',
        })
      ).toBe(true);

      // Generated mock IDs
      expect(isDummyContract({ id: 'sk-emp-001' })).toBe(true);

      // Legitimate real contract must not be flagged
      expect(
        isDummyContract({
          id: 'cnt-real-2026-999',
          contract_no: 'SK/ATB/IKH/2026/001',
          notes: 'Kontrak nyata pegawai',
        })
      ).toBe(false);
    });

    it('2. getStoredContracts purges legacy dummy contracts from localStorage and returns empty array', () => {
      const legacyStaleContracts: EmploymentContract[] = [
        {
          id: 'dddddd01-0000-0000-0000-000000000001',
          employee_id: 'emp-012',
          institution_id: IKHWAN_ID,
          contract_no: 'PKWT-IKH-2025-012',
          contract_type: 'pkwt',
          start_date: '2025-06-01',
          end_date: '2026-11-17',
          effective_date: '2025-06-01',
          status: 'active',
          salary_rate: 4500000,
          notes: 'Kontrak Guru Tahfizh Tahun ke-2',
          reminder_sent_3mo: false,
          reminder_sent_2mo: false,
          reminder_sent_1mo: false,
          created_at: '2025-06-01T00:00:00Z',
          updated_at: '2025-06-01T00:00:00Z',
        },
        {
          id: 'dddddd02-0000-0000-0000-000000000002',
          employee_id: 'emp-010',
          institution_id: IKHWAN_ID,
          contract_no: 'PKWT-IKH-2025-010',
          contract_type: 'pkwt',
          start_date: '2025-01-01',
          end_date: '2026-12-17',
          effective_date: '2025-01-01',
          status: 'active',
          salary_rate: 5500000,
          notes: 'Kontrak Kepala Unit',
          reminder_sent_3mo: false,
          reminder_sent_2mo: false,
          reminder_sent_1mo: false,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      // Simulate browser localStorage seeded with stale legacy contracts
      localStorage.setItem(LOCAL_CONTRACTS_STORAGE_KEY, JSON.stringify(legacyStaleContracts));

      const retrieved = getStoredContracts();
      expect(retrieved).toEqual([]);

      // Verify localStorage was sanitized
      const cleanedStorage = JSON.parse(localStorage.getItem(LOCAL_CONTRACTS_STORAGE_KEY) || '[]');
      expect(cleanedStorage).toEqual([]);
    });

    it('3. contractService.getContracts filters out dummy contracts from remote Supabase query and returns empty', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        then: (resolve: (val: unknown) => void) =>
          resolve({
            data: [
              {
                id: 'dddddd01-0000-0000-0000-000000000001',
                employee_id: 'emp-012',
                institution_id: IKHWAN_ID,
                contract_no: 'PKWT-IKH-2025-012',
                contract_type: 'pkwt',
                start_date: '2025-06-01',
                end_date: '2026-11-17',
                effective_date: '2025-06-01',
                status: 'active',
                salary_rate: 4500000,
                notes: 'Kontrak Guru Tahfizh Tahun ke-2',
                reminder_sent_3mo: false,
                reminder_sent_2mo: false,
                reminder_sent_1mo: false,
                created_at: '2025-06-01T00:00:00Z',
                updated_at: '2025-06-01T00:00:00Z',
              },
            ],
            error: null,
          }),
      };

      vi.spyOn(supabaseModule.supabase, 'from').mockReturnValue(
        mockQueryBuilder as unknown as ReturnType<typeof supabaseModule.supabase.from>
      );

      const contracts = await contractService.getContracts();
      expect(contracts).toEqual([]);
    });

    it('4. AdminContractsPage renders clean empty state with 0 reminders when no contracts exist', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

      render(
        <BrowserRouter>
          <AdminContractsPage />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.queryByText(/Memuat data kontrak.../i)).toBeNull();
      });

      // Headers and counters
      expect(screen.getByText('Manajemen Kontrak Kerja')).toBeDefined();
      expect(screen.getByText('Tidak Ada Kontrak Kerja Ditemukan')).toBeDefined();
      expect(
        screen.getByText(/Belum ada data kontrak yang cocok dengan filter atau kata kunci pencarian/i)
      ).toBeDefined();

      // Terbitkan Kontrak Baru button must be present
      expect(screen.getByText('Terbitkan Kontrak Baru')).toBeDefined();

      // Dummy contract numbers must NOT be visible
      expect(screen.queryByText('PKWT-IKH-2025-012')).toBeNull();
      expect(screen.queryByText('PKWT-IKH-2025-010')).toBeNull();
    });

    it('5. Creating a real contract succeeds and appears properly', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

      const realContract = await contractService.createContract(
        {
          employee_id: 'emp-001',
          institution_id: IKHWAN_ID,
          contract_no: 'SK/RESMI/2026/001',
          contract_type: 'pkwt',
          start_date: '2026-01-01',
          end_date: '2027-01-01',
          effective_date: '2026-01-01',
          salary_rate: 5000000,
          notes: 'Kontrak nyata tahun pertama',
        },
        'usr-admin-hr-ikhwan'
      );

      expect(realContract).toBeDefined();
      expect(realContract.contract_no).toBe('SK/RESMI/2026/001');

      const all = await contractService.getContracts();
      expect(all.length).toBe(1);
      expect(all[0].contract_no).toBe('SK/RESMI/2026/001');
    });
  });

  describe('B. Persetujuan Izin (Permission Requests)', () => {
    it('6. isDummyPermissionRequest accurately identifies all sample dummy permissions', () => {
      expect(
        isDummyPermissionRequest({
          id: 'prm-001',
          reason: 'Menghadiri Rapat Koordinasi Kurikulum Kemenag dan Musyawarah Guru Mata Pelajaran (MGMP).',
        })
      ).toBe(true);

      expect(
        isDummyPermissionRequest({
          id: 'prm-002',
          reason: 'Kendala ban kendaraan bocor di jalan lintas saat menuju komplek pesantren, estimasi tiba pukul 08:15.',
        })
      ).toBe(true);

      expect(
        isDummyPermissionRequest({
          id: 'prm-003',
          reason: 'Tugas dinas luar mendampingi kontingen santri dalam ajang Musabaqah Tilawatil Quran (MTQ) tingkat provinsi.',
        })
      ).toBe(true);

      expect(
        isDummyPermissionRequest({
          id: 'prm-004',
          reason: 'Keperluan takziyah keluarga inti dan pengurusan dokumen kependudukan di luar komplek pesantren.',
        })
      ).toBe(true);

      // Legitimate permission request must not be flagged
      expect(
        isDummyPermissionRequest({
          id: 'prm-real-2026-001',
          reason: 'Izin kontrol kesehatan rutin dokter spesialis',
        })
      ).toBe(false);
    });

    it('7. permissionService.getPermissions purges legacy dummy requests from localStorage and returns empty array', () => {
      const legacyStaleRequests: PermissionRequest[] = [
        {
          id: 'prm-004',
          employee_id: 'emp-010',
          employee_code: 'TYB-IKH-200010',
          employee_name: 'MUHAMMAD RIZKI, S.Kom.',
          institution_id: IKHWAN_ID,
          institution_name: 'Ponpes At Tibyan Ikhwan',
          division_id: 'div-asrama',
          division_name: 'Kepengasuhan & Asrama',
          unit_id: 'u-asr-musyrif',
          unit_name: 'Musyrif Asrama Putra',
          position_name: 'Musyrif',
          permission_type: 'leave_campus',
          date: '2026-10-27',
          start_time: '14:00',
          end_time: '18:00',
          reason: 'Keperluan takziyah keluarga inti dan pengurusan dokumen kependudukan di luar komplek pesantren.',
          status: 'pending_hr',
          also_skip_fingerprint: true,
          approver_id: null,
          approver_name: null,
          approver_role: null,
          approver_division_id: null,
          approver_notes: null,
          action_at: null,
          kadiv_status: 'approved',
          kadiv_approver_id: 'usr-kadiv-asrama',
          kadiv_approver_name: 'UST. RIDWAN TAUFIQ',
          kadiv_action_at: '2026-10-27T07:45:00Z',
          kadiv_notes: 'Disetujui. Piket asrama sore didelegasikan kepada Musyrif cadangan.',
          hr_status: 'pending',
          created_at: '2026-10-27T07:30:00Z',
          updated_at: '2026-10-27T07:45:00Z',
        },
      ];

      localStorage.setItem(PERMISSION_STORAGE_KEY, JSON.stringify(legacyStaleRequests));

      const permissions = permissionService.getPermissions();
      expect(permissions).toEqual([]);

      // Verify localStorage was sanitized
      const cleanedStorage = JSON.parse(localStorage.getItem(PERMISSION_STORAGE_KEY) || '[]');
      expect(cleanedStorage).toEqual([]);
    });

    it('8. AdminPermissionsPage renders clean empty queue state when no permissions are submitted', async () => {
      render(
        <BrowserRouter>
          <AdminPermissionsPage />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.queryByText(/Memuat antrean izin divisi.../i)).toBeNull();
      });

      expect(screen.getByText('Persetujuan Izin Pegawai Divisi')).toBeDefined();
      expect(screen.getByText('Antrean Kosong')).toBeDefined();
      expect(
        screen.getByText(
          /Alhamdulillah, tidak ada permohonan izin bawahan divisi yang menunggu evaluasi saat ini/i
        )
      ).toBeDefined();

      // Dummy names from screenshot must NOT be in the document
      expect(screen.queryByText('MUHAMMAD RIZKI, S.Kom.')).toBeNull();
      expect(screen.queryByText('SUHENDRI, S.Pd.I, M.Sos.')).toBeNull();
    });

    it('9. Submitting a real permission request works cleanly and is displayed without conflict', async () => {
      const newPerm = await permissionService.createPermission({
        employee_id: 'emp-001',
        employee_code: 'TYB-IKH-200001',
        employee_name: 'SUHENDRI, S.Pd.I, M.Sos.',
        institution_id: IKHWAN_ID,
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'leave_office',
        date: '2026-11-03',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Pengurusan berkas akreditasi resmi ke kantor dinas',
      });

      expect(newPerm).toBeDefined();
      expect(newPerm.reason).toBe('Pengurusan berkas akreditasi resmi ke kantor dinas');

      const all = permissionService.getPermissions();
      expect(all.length).toBe(1);
      expect(all[0].reason).toBe('Pengurusan berkas akreditasi resmi ke kantor dinas');
    });
  });
});
