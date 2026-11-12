import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { permissionService } from '../services/permissionService';
import {
  type PermissionTypeCode,
  PERMISSION_TYPES_METADATA,
} from '../types/permission';
import {
  canAccessModule,
  getNavigationForRoles,
} from '../modules/auth/scopeResolver';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { EmployeePermissionPage } from '../pages/employee/EmployeePermissionPage';
import { AdminPermissionsPage } from '../pages/admin/AdminPermissionsPage';
import { useAuthStore } from '../stores/useAuthStore';
import type { RoleAssignment, Profile } from '../types/auth';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';

function createMockProfile(partial: Partial<Profile>): Profile {
  return {
    id: partial.id || 'usr-mock',
    auth_user_id: partial.auth_user_id || 'auth-mock',
    employee_id: partial.employee_id || 'emp-mock',
    institution_id: partial.institution_id || IKHWAN_ID,
    full_name: partial.full_name || 'Mock User',
    email: partial.email || 'mock@tibyan.sch.id',
    phone: '08123456789',
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

describe('Workflow & Otorisasi Modul Izin dan Menu Cuti', () => {
  const kadivPendidikanRoles: RoleAssignment[] = [
    {
      id: 'ra-kadiv-dik',
      profile_id: 'usr-kadiv-dik',
      role_id: 'role-kadiv',
      role_code: 'kepala_divisi',
      role_name: 'Kepala Divisi',
      institution_id: IKHWAN_ID,
      scope_type: 'division',
      scope_id: 'div-dik',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  const kadivAsramaRoles: RoleAssignment[] = [
    {
      id: 'ra-kadiv-asr',
      profile_id: 'usr-kadiv-asr',
      role_id: 'role-kadiv',
      role_code: 'kepala_divisi',
      role_name: 'Kepala Divisi',
      institution_id: IKHWAN_ID,
      scope_type: 'division',
      scope_id: 'div-asrama',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  const adminHrRoles: RoleAssignment[] = [
    {
      id: 'ra-hr-1',
      profile_id: 'usr-hr-1',
      role_id: 'role-hr',
      role_code: 'admin_hr',
      role_name: 'Admin HR',
      institution_id: IKHWAN_ID,
      scope_type: 'institution',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  const regularPegawaiRoles: RoleAssignment[] = [
    {
      id: 'ra-pegawai-1',
      profile_id: 'usr-pegawai-1',
      role_id: 'role-pegawai',
      role_code: 'pegawai',
      role_name: 'Pegawai',
      institution_id: IKHWAN_ID,
      scope_type: 'institution',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  const superAdminRoles: RoleAssignment[] = [
    {
      id: 'ra-super-1',
      profile_id: 'usr-super-1',
      role_id: 'role-super',
      role_code: 'super_admin',
      role_name: 'Super Admin',
      institution_id: null,
      scope_type: 'global',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    permissionService.resetToInitial();
  });

  describe('1. Verifikasi Pergantian Nama Menu "Cuti" & Penambahan Menu "Izin"', () => {
    it('memastikan navigasi EmployeeShell memuat menu Cuti dan Izin', () => {
      useAuthStore.setState({
        profile: createMockProfile({ id: 'usr-p1', full_name: 'Ustadz Guru', employee_id: 'emp-001' }),
        roles: regularPegawaiRoles,
        shellKind: 'employee',
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <EmployeeShell />
        </MemoryRouter>
      );

      // Menu 'Cuti' harus ada (sebelumnya 'Izin/Cuti')
      const cutiElements = screen.getAllByText('Cuti');
      expect(cutiElements.length).toBeGreaterThan(0);

      // Menu 'Izin' harus ada
      const izinElements = screen.getAllByText('Izin');
      expect(izinElements.length).toBeGreaterThan(0);

      // 'Izin/Cuti' sudah tidak ada
      expect(screen.queryByText('Izin/Cuti')).not.toBeInTheDocument();
    });

    it('memastikan navigasi AdminSidebar memuat Cuti dan Persetujuan Izin', () => {
      const navSections = getNavigationForRoles(kadivPendidikanRoles, { institutionId: IKHWAN_ID });
      const hrSection = navSections.find((s) => s.titleId === 'HR & Kepegawaian');
      expect(hrSection).toBeDefined();

      const itemCuti = hrSection?.items.find((item) => item.id === 'leave');
      expect(itemCuti).toBeDefined();
      expect(itemCuti?.labelId).toBe('Cuti');

      const itemIzin = hrSection?.items.find((item) => item.id === 'permissions');
      expect(itemIzin).toBeDefined();
      expect(itemIzin?.labelId).toBe('Persetujuan Izin');
      expect(itemIzin?.path).toBe('/permissions');
    });

    it('memastikan hak akses modul permission_request dan permission_approval terkonfigurasi dengan tepat', () => {
      // Semua pegawai boleh request izin
      expect(canAccessModule(regularPegawaiRoles, 'permission_request')).toBe(true);
      expect(canAccessModule(kadivPendidikanRoles, 'permission_request')).toBe(true);

      // Hanya Kepala Divisi, Admin HR, dan Super Admin yang boleh approval izin
      expect(canAccessModule(regularPegawaiRoles, 'permission_approval')).toBe(false);
      expect(canAccessModule(kadivPendidikanRoles, 'permission_approval')).toBe(true);
      expect(canAccessModule(superAdminRoles, 'permission_approval')).toBe(true);
    });
  });

  describe('2. Pengujian 4 Jenis Izin Resmi & Matriks Otorisasi', () => {
    it('memiliki metadata lengkap untuk 4 jenis izin wajib', () => {
      const expectedCodes: PermissionTypeCode[] = [
        'leave_office',
        'leave_campus',
        'skip_fingerprint',
        'late_fingerprint',
      ];

      for (const code of expectedCodes) {
        const meta = PERMISSION_TYPES_METADATA[code];
        expect(meta).toBeDefined();
        expect(meta.labelId).toBeTruthy();
        expect(meta.descriptionId).toBeTruthy();
        expect(meta.approverRequirement).toBeTruthy();
        expect(meta.approverLabel).toBeTruthy();
      }

      expect(PERMISSION_TYPES_METADATA.leave_office.approverRequirement).toBe('kadiv_only');
      expect(PERMISSION_TYPES_METADATA.leave_campus.approverRequirement).toBe('kadiv_and_hr');
      expect(PERMISSION_TYPES_METADATA.skip_fingerprint.approverRequirement).toBe('hr_only');
      expect(PERMISSION_TYPES_METADATA.late_fingerprint.approverRequirement).toBe('hr_only');
    });

    it('1. Izin Meninggalkan Kantor: disetujui Kepala Divisi saja, ditolak jika Admin HR mencoba approve', async () => {
      const req = await permissionService.createPermission({
        employee_id: 'emp-001',
        employee_code: 'TYB-IKH-200001',
        employee_name: 'SUHENDRI, S.Pd.I, M.Sos.',
        institution_id: IKHWAN_ID,
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'leave_office',
        date: '2026-10-28',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Rapat koordinasi pengawas sekolah.',
      });

      // Admin HR tidak berwenang approve izin meninggalkan kantor
      await expect(
        permissionService.approvePermission(
          {
            request_id: req.id,
            decision: 'approved',
            approver_id: 'usr-hr-1',
            approver_name: 'Admin HR',
            approver_role: 'Admin HR',
          },
          adminHrRoles
        )
      ).rejects.toThrow(/Kepala Divisi/i);

      // Kepala Divisi SUKSES approve
      const approved = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'usr-kadiv-dik',
          approver_name: 'HASBI ASHSIDIQQI, S.Pd.',
          approver_role: 'Kepala Divisi',
          approver_division_id: 'div-dik',
          notes: 'Disetujui. Tugas mengajar telah didelegasikan.',
        },
        kadivPendidikanRoles,
        'div-dik',
        'Pendidikan & Pengajaran'
      );

      expect(approved.status).toBe('approved');
      expect(approved.approver_name).toBe('HASBI ASHSIDIQQI, S.Pd.');
    });

    it('2. Izin Meninggalkan Komplek Pesantren: butuh approval Kepala Divisi DAN Admin HR (2-Tier)', async () => {
      // Buat pengajuan izin keluar komplek ponpes dengan opsi bebas presensi fingerprint
      const req = await permissionService.createPermission({
        employee_id: 'emp-010',
        employee_code: 'TYB-IKH-200010',
        employee_name: 'MUHAMMAD RIZKI, S.Kom.',
        institution_id: IKHWAN_ID,
        division_id: 'div-asrama',
        division_name: 'Kepengasuhan & Asrama',
        permission_type: 'leave_campus',
        date: '2026-10-28',
        start_time: '14:00',
        end_time: '18:00',
        reason: 'Keperluan takziyah keluarga dan administrasi kependudukan.',
        also_skip_fingerprint: true, // Opsi bebas fingerprint
      });

      expect(req.also_skip_fingerprint).toBe(true);
      expect(req.status).toBe('pending');

      // Tahap 1: Kepala Divisi Asrama menyetujui
      const step1 = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'usr-kadiv-asr',
          approver_name: 'Kepala Divisi Asrama',
          approver_role: 'Kepala Divisi',
          approver_division_id: 'div-asrama',
          notes: 'Disetujui oleh Kepala Divisi Asrama.',
        },
        kadivAsramaRoles,
        'div-asrama',
        'Kepengasuhan & Asrama'
      );

      // Status menjadi pending_hr karena masih butuh approval dari Admin HR!
      expect(step1.status).toBe('pending_hr');
      expect(step1.kadiv_status).toBe('approved');
      expect(step1.hr_status).toBe('pending');

      // Tahap 2: Admin HR menyetujui
      const step2 = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'usr-hr-1',
          approver_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
          approver_role: 'Admin HR',
          notes: 'Disetujui oleh Admin HR. Dispensasi presensi P208 berlaku.',
        },
        adminHrRoles
      );

      // Status sekarang tuntas 'approved' karena telah disetujui Kadiv dan Admin HR!
      expect(step2.status).toBe('approved');
      expect(step2.kadiv_status).toBe('approved');
      expect(step2.hr_status).toBe('approved');
      expect(step2.approver_role).toContain('Kepala Divisi & Admin HR');
    });

    it('3. Izin Tidak Presensi Fingerprint: disetujui Admin HR saja, ditolak jika Kadiv mencoba approve', async () => {
      const req = await permissionService.createPermission({
        employee_id: 'emp-002',
        employee_code: 'TYB-IKH-200002',
        employee_name: 'FAISAL, S.Pd., M.Pd.',
        institution_id: IKHWAN_ID,
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'skip_fingerprint',
        date: '2026-10-29',
        reason: 'Tugas dinas mendampingi santri lomba pidato.',
      });

      // Kadiv tidak berwenang menyetujui izin tidak presensi fingerprint
      await expect(
        permissionService.approvePermission(
          {
            request_id: req.id,
            decision: 'approved',
            approver_id: 'usr-kadiv-dik',
            approver_name: 'HASBI ASHSIDIQQI, S.Pd.',
            approver_role: 'Kepala Divisi',
            approver_division_id: 'div-dik',
          },
          kadivPendidikanRoles,
          'div-dik',
          'Pendidikan & Pengajaran'
        )
      ).rejects.toThrow(/Admin HR/i);

      // Admin HR SUKSES approve
      const approved = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'usr-hr-1',
          approver_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
          approver_role: 'Admin HR',
          notes: 'Disetujui oleh Admin HR. Presensi disesuaikan.',
        },
        adminHrRoles
      );

      expect(approved.status).toBe('approved');
      expect(approved.approver_role).toBe('Admin HR');
    });

    it('4. Izin Terlambat Presensi Fingerprint: disetujui Admin HR saja, ditolak jika Kadiv mencoba approve', async () => {
      const req = await permissionService.createPermission({
        employee_id: 'emp-003',
        employee_code: 'TYB-IKH-200003',
        employee_name: 'AHMAD FAUZI, S.Ag.',
        institution_id: IKHWAN_ID,
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'late_fingerprint',
        date: '2026-10-28',
        end_time: '08:20',
        reason: 'Terjebak perbaikan jalan lintas raya, perkiraan tiba pukul 08:20.',
      });

      // Kadiv tidak berwenang menyetujui izin terlambat presensi fingerprint
      await expect(
        permissionService.approvePermission(
          {
            request_id: req.id,
            decision: 'approved',
            approver_id: 'usr-kadiv-dik',
            approver_name: 'HASBI ASHSIDIQQI, S.Pd.',
            approver_role: 'Kepala Divisi',
            approver_division_id: 'div-dik',
          },
          kadivPendidikanRoles,
          'div-dik',
          'Pendidikan & Pengajaran'
        )
      ).rejects.toThrow(/Admin HR/i);

      // Admin HR SUKSES approve
      const approved = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'usr-hr-1',
          approver_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
          approver_role: 'Admin HR',
          notes: 'Disetujui dispensasi keterlambatan presensi pagi.',
        },
        adminHrRoles
      );

      expect(approved.status).toBe('approved');
      expect(approved.approver_role).toBe('Admin HR');
    });
  });

  describe('3. Verifikasi Visibilitas Modal & Opsi Bebas Fingerprint di Form Permohonan', () => {
    it('merender modal dengan background solid dan menampilkan opsi bebas fingerprint saat memilih Izin Meninggalkan Komplek Pesantren', async () => {
      useAuthStore.setState({
        profile: createMockProfile({ id: 'usr-p1', full_name: 'SUHENDRI, S.Pd.I, M.Sos.', employee_id: 'emp-001' }),
        roles: regularPegawaiRoles,
        shellKind: 'employee',
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <EmployeePermissionPage />
        </MemoryRouter>
      );

      // Buka modal pengajuan
      fireEvent.click(screen.getByText('+ Ajukan Izin Baru'));

      await waitFor(() => {
        expect(screen.getByText('Formulir Permohonan Izin Pegawai')).toBeInTheDocument();
      });

      // Klik 'Izin Meninggalkan Komplek Pesantren'
      const campusBtn = screen.getByText('Izin Meninggalkan Komplek Pesantren');
      fireEvent.click(campusBtn);

      // Pastikan checkbox opsi izin tidak fingerprint muncul
      await waitFor(() => {
        expect(
          screen.getByText(/Sertakan Pilihan Izin Tidak Fingerprint/i)
        ).toBeInTheDocument();
      });

      // Pastikan teks notifikasi otorisasi bertingkat (Kadiv & Admin HR) muncul
      expect(
        screen.getByText(/Otorisasi Approval: Bertingkat \(Kepala Divisi & Admin HR\)/i)
      ).toBeInTheDocument();
    });

    it('merender AdminPermissionsPage dengan antrean dan matriks otoritas izin', async () => {
      useAuthStore.setState({
        profile: createMockProfile({ id: 'usr-admin-1', full_name: 'AMINAL FAHRI HARAHAP, S.Pd.', employee_id: 'emp-037' }),
        roles: adminHrRoles,
        shellKind: 'admin',
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <AdminPermissionsPage />
        </MemoryRouter>
      );

      expect(screen.getByText('Persetujuan Izin Pegawai Divisi')).toBeInTheDocument();
      expect(screen.getByText(/Matriks Otoritas Persetujuan Izin/i)).toBeInTheDocument();
      expect(screen.getByText('Antrean Menunggu Persetujuan')).toBeInTheDocument();
    });

    it('memungkinkan pembatalan izin mandiri oleh pemohon', async () => {
      const req = await permissionService.createPermission({
        employee_id: 'emp-001',
        employee_code: 'TYB-IKH-200001',
        employee_name: 'SUHENDRI',
        institution_id: IKHWAN_ID,
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'leave_office',
        date: '2026-10-28',
        reason: 'Keperluan mendadak.',
      });

      const cancelled = await permissionService.cancelPermission(req.id, 'emp-001');
      expect(cancelled.status).toBe('cancelled');
    });
  });
});
