import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { permissionService } from '../services/permissionService';
import {
  type PermissionTypeCode,
  PERMISSION_TYPES_METADATA,
} from '../types/permission';
import {
  canAccessModule,
  getNavigationForRoles,
  getAdminMobileNavForRoles,
} from '../modules/auth/scopeResolver';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { AdminShell } from '../components/layout/AdminShell';
import { EmployeePermissionPage } from '../pages/employee/EmployeePermissionPage';
import { AdminPermissionsPage } from '../pages/admin/AdminPermissionsPage';
import { PermissionApprovalModal } from '../components/permission/PermissionApprovalModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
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

    it('memastikan navigasi AdminSidebar & BottomNav memuat Persetujuan Cuti untuk 4 role approver non-Admin HR, Accordion Cuti khusus Admin HR, serta tetap Cuti untuk Pembina & Pegawai', () => {
      const flatApproverRoles: Array<{ roleCode: RoleAssignment['role_code']; roles: RoleAssignment[] }> = [
        { roleCode: 'super_admin', roles: superAdminRoles },
        {
          roleCode: 'kepala_unit',
          roles: [
            {
              id: 'ra-kaunit-nav',
              profile_id: 'usr-kaunit-nav',
              role_id: 'role-kaunit',
              role_code: 'kepala_unit',
              role_name: 'Kepala Unit',
              institution_id: IKHWAN_ID,
              scope_type: 'unit',
              scope_id: 'u-dik-kur',
              created_at: '2026-01-01T00:00:00Z',
            },
          ],
        },
        { roleCode: 'kepala_divisi', roles: kadivPendidikanRoles },
        {
          roleCode: 'pimpinan_pesantren',
          roles: [
            {
              id: 'ra-pimpinan-nav',
              profile_id: 'usr-pimpinan-nav',
              role_id: 'role-pimpinan',
              role_code: 'pimpinan_pesantren',
              role_name: 'Pimpinan Pesantren',
              institution_id: IKHWAN_ID,
              scope_type: 'institution',
              created_at: '2026-01-01T00:00:00Z',
            },
          ],
        },
      ];

      useUIStore.setState({ locale: 'id', isSidebarOpen: true });

      for (const { roleCode, roles: roleList } of flatApproverRoles) {
        const navSections = getNavigationForRoles(roleList, { institutionId: IKHWAN_ID });
        const hrSection = navSections.find((s) => s.titleId === 'HR & Kepegawaian');
        expect(hrSection, `Role ${roleCode} harus memiliki section HR & Kepegawaian`).toBeDefined();

        const itemLeave = hrSection?.items.find((item) => item.id === 'leave');
        expect(itemLeave?.labelId, `Desktop nav role ${roleCode} harus Persetujuan Cuti`).toBe(
          'Persetujuan Cuti'
        );
        expect(itemLeave?.labelAr).toBe('اعتماد الإجازات');
        expect(itemLeave?.children).toBeUndefined();

        const mobileNav = getAdminMobileNavForRoles(roleList, { institutionId: IKHWAN_ID });
        const mobileLeave = mobileNav.find((item) => item.id === 'leave');
        expect(mobileLeave?.labelId, `Mobile bottom navbar role ${roleCode} ringkas menjadi Cuti`).toBe(
          'Cuti'
        );

        useAuthStore.setState({
          profile: createMockProfile({ id: `usr-nav-${roleCode}`, full_name: `User ${roleCode}` }),
          roles: roleList,
          assignedRoles: roleList,
          activeRoleCode: roleCode,
          shellKind: 'admin',
          isAuthenticated: true,
        });

        render(
          <MemoryRouter initialEntries={['/']}>
            <AdminShell />
          </MemoryRouter>
        );

        const sidebar = screen.getByTestId('admin-sidebar');
        expect(within(sidebar).getByText('Persetujuan Cuti')).toBeInTheDocument();
        expect(within(sidebar).queryByText('Cuti')).not.toBeInTheDocument();

        const bottomNav = screen.getByTestId('admin-bottom-nav');
        expect(within(bottomNav).getByText('Cuti')).toBeInTheDocument();
        expect(within(bottomNav).queryByText('Persetujuan Cuti')).not.toBeInTheDocument();
        expect(within(bottomNav).queryByText('Persetujuan Izin')).not.toBeInTheDocument();

        cleanup();
      }

      // Pembina Yayasan tetap melihat 'Cuti' datar pada nav admin tanpa accordion
      const pembinaNav = getNavigationForRoles([
        {
          id: 'ra-pembina-nav',
          profile_id: 'usr-pembina-nav',
          role_id: 'role-pembina',
          role_code: 'pembina_yayasan',
          role_name: 'Pembina Yayasan',
          institution_id: null,
          scope_type: 'global',
          created_at: '2026-01-01T00:00:00Z',
        },
      ]);
      const pembinaLeaveItem = pembinaNav
        .find((s) => s.titleId === 'HR & Kepegawaian')
        ?.items.find((i) => i.id === 'leave');
      expect(pembinaLeaveItem?.labelId).toBe('Cuti');
      expect(pembinaLeaveItem?.children).toBeUndefined();

      // Khusus Admin HR: Menu Cuti menjadi Accordion ("Cuti" -> "Persetujuan Cuti" & "Konfigurasi Cuti Pegawai")
      const hrNavSections = getNavigationForRoles(adminHrRoles, { institutionId: IKHWAN_ID });
      const hrLeaveItem = hrNavSections
        .find((s) => s.titleId === 'HR & Kepegawaian')
        ?.items.find((i) => i.id === 'leave');
      expect(hrLeaveItem?.labelId).toBe('Cuti');
      expect(hrLeaveItem?.children?.map((c) => c.labelId)).toEqual([
        'Persetujuan Cuti',
        'Konfigurasi Cuti Pegawai',
      ]);

      useAuthStore.setState({
        profile: createMockProfile({ id: 'usr-hr-sidebar', full_name: 'Admin HR Test' }),
        roles: adminHrRoles,
        assignedRoles: adminHrRoles,
        activeRoleCode: 'admin_hr',
        shellKind: 'admin',
        isAuthenticated: true,
      });
      render(
        <MemoryRouter initialEntries={['/leave']}>
          <AdminSidebar />
        </MemoryRouter>
      );
      expect(screen.getByTestId('nav-accordion-leave')).toHaveTextContent('Cuti');
      expect(screen.getByTestId('nav-subitem-leave-approvals')).toHaveTextContent('Persetujuan Cuti');
      expect(screen.getByTestId('nav-subitem-leave-config')).toHaveTextContent('Konfigurasi Cuti Pegawai');
      expect(screen.getByText('Persetujuan Izin')).toBeInTheDocument();
      cleanup();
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
      fireEvent.click(screen.getByText('Ajukan Izin Baru'));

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

  describe('4. Strict Sequential 2-Tier Enforcement untuk Izin Meninggalkan Komplek Pesantren (leave_campus)', () => {
    it('memblokir Admin HR untuk approve atau reject leave_campus sebelum Kepala Divisi menyetujui Tahap 1', async () => {
      const req = await permissionService.createPermission({
        employee_id: 'emp-synth-campus-1',
        employee_code: 'SYNTH-IKH-101',
        employee_name: 'PEGAWAI SINTETIS KOMPLEK',
        institution_id: IKHWAN_ID,
        division_id: 'div-asrama',
        division_name: 'Kepengasuhan & Asrama',
        unit_id: 'u-asr-musyrif',
        unit_name: 'Musyrif Asrama Putra',
        permission_type: 'leave_campus',
        date: '2026-11-20',
        start_time: '09:00',
        end_time: '11:30',
        reason: 'Urusan administratif keluarga di luar pesantren',
      });

      expect(req.status).toBe('pending');
      expect(req.kadiv_status).toBe('pending');
      expect(req.hr_status).toBe('pending');

      // Admin HR belum diizinkan menyetujui / menolak sebelum Kadiv menyetujui Tahap 1
      expect(permissionService.canActorApprove(req, adminHrRoles)).toBe(false);

      await expect(
        permissionService.approvePermission(
          {
            request_id: req.id,
            decision: 'approved',
            approver_id: 'usr-hr-1',
            approver_name: 'ADMIN HR SINTETIS',
            approver_role: 'Admin HR',
            notes: 'Coba bypass tahap 1',
          },
          adminHrRoles
        )
      ).rejects.toThrow(/Admin HR tidak dapat.*sebelum Kepala Divisi/i);

      await expect(
        permissionService.rejectPermission(
          {
            request_id: req.id,
            decision: 'rejected',
            approver_id: 'usr-hr-1',
            approver_name: 'ADMIN HR SINTETIS',
            approver_role: 'Admin HR',
            notes: 'Coba tolak sebelum tahap 1 selesai',
          },
          adminHrRoles
        )
      ).rejects.toThrow(/Admin HR tidak dapat.*sebelum Kepala Divisi/i);

      // Kadiv divisi Asrama BERWENANG menyetujui Tahap 1
      expect(
        permissionService.canActorApprove(
          req,
          kadivAsramaRoles,
          'div-asrama',
          'Kepengasuhan & Asrama'
        )
      ).toBe(true);
    });

    it('mengizinkan alur berjenjang Tahap 1 (Kadiv -> pending_hr) lalu Tahap 2 (Admin HR -> approved atau rejected)', async () => {
      // Skenario A: Kadiv Approve -> Admin HR Approve
      const reqApprove = await permissionService.createPermission({
        employee_id: 'emp-synth-campus-2',
        employee_code: 'SYNTH-IKH-102',
        employee_name: 'PEGAWAI SINTETIS TAHAP DUA',
        institution_id: IKHWAN_ID,
        division_id: 'div-asrama',
        division_name: 'Kepengasuhan & Asrama',
        permission_type: 'leave_campus',
        date: '2026-11-21',
        start_time: '08:00',
        end_time: '12:00',
        reason: 'Kontrol kesehatan di rumah sakit terdekat',
      });

      const afterKadiv = await permissionService.approvePermission(
        {
          request_id: reqApprove.id,
          decision: 'approved',
          approver_id: 'usr-kadiv-asr',
          approver_name: 'KADIV ASRAMA SINTETIS',
          approver_role: 'Kepala Divisi',
          approver_division_id: 'div-asrama',
          notes: 'Disetujui tahap 1',
        },
        kadivAsramaRoles,
        'div-asrama',
        'Kepengasuhan & Asrama'
      );

      expect(afterKadiv.status).toBe('pending_hr');
      expect(afterKadiv.kadiv_status).toBe('approved');
      expect(afterKadiv.hr_status).toBe('pending');
      expect(permissionService.canActorApprove(afterKadiv, adminHrRoles)).toBe(true);
      expect(
        permissionService.canActorApprove(
          afterKadiv,
          kadivAsramaRoles,
          'div-asrama',
          'Kepengasuhan & Asrama'
        )
      ).toBe(false);

      const finalApproved = await permissionService.approvePermission(
        {
          request_id: reqApprove.id,
          decision: 'approved',
          approver_id: 'usr-hr-1',
          approver_name: 'ADMIN HR SINTETIS',
          approver_role: 'Admin HR',
          notes: 'Disetujui tahap 2',
        },
        adminHrRoles
      );

      expect(finalApproved.status).toBe('approved');
      expect(finalApproved.kadiv_status).toBe('approved');
      expect(finalApproved.hr_status).toBe('approved');

      // Skenario B: Kadiv Approve -> Admin HR Reject (kadiv_status tetap 'approved')
      const reqRejectHr = await permissionService.createPermission({
        employee_id: 'emp-synth-campus-3',
        employee_code: 'SYNTH-IKH-103',
        employee_name: 'PEGAWAI SINTETIS TOLAK HR',
        institution_id: IKHWAN_ID,
        division_id: 'div-asrama',
        division_name: 'Kepengasuhan & Asrama',
        permission_type: 'leave_campus',
        date: '2026-11-22',
        start_time: '13:00',
        end_time: '16:00',
        reason: 'Keperluan luar komplek pada jam piket wajib',
      });

      const stage1Ok = await permissionService.approvePermission(
        {
          request_id: reqRejectHr.id,
          decision: 'approved',
          approver_id: 'usr-kadiv-asr',
          approver_name: 'KADIV ASRAMA SINTETIS',
          approver_role: 'Kepala Divisi',
          approver_division_id: 'div-asrama',
        },
        kadivAsramaRoles,
        'div-asrama',
        'Kepengasuhan & Asrama'
      );

      const stage2Rejected = await permissionService.rejectPermission(
        {
          request_id: stage1Ok.id,
          decision: 'rejected',
          approver_id: 'usr-hr-1',
          approver_name: 'ADMIN HR SINTETIS',
          approver_role: 'Admin HR',
          notes: 'Bentrok dengan jadwal audit presensi cabang.',
        },
        adminHrRoles
      );

      expect(stage2Rejected.status).toBe('rejected');
      expect(stage2Rejected.kadiv_status).toBe('approved');
      expect(stage2Rejected.hr_status).toBe('rejected');
    });

    it('mendukung aktor dual-role Admin HR + Kepala Divisi divisi lain untuk menuntaskan Tahap 2 menjadi approved', async () => {
      const dualRoleHrAndKadivDik: RoleAssignment[] = [
        ...adminHrRoles,
        {
          ...kadivPendidikanRoles[0],
          id: 'ra-dual-kadiv-dik',
          profile_id: 'usr-hr-dual',
        },
      ];

      const req = await permissionService.createPermission({
        employee_id: 'emp-synth-campus-4',
        employee_code: 'SYNTH-IKH-104',
        employee_name: 'PEGAWAI SINTETIS DUAL ROLE',
        institution_id: IKHWAN_ID,
        division_id: 'div-asrama',
        division_name: 'Kepengasuhan & Asrama',
        permission_type: 'leave_campus',
        date: '2026-11-23',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Tugas luar komplek divisi asrama',
      });

      // Sebelum Kadiv Asrama menyetujui, dual-role (HR + Kadiv Dik) tetap DIBLOKIR
      expect(
        permissionService.canActorApprove(
          req,
          dualRoleHrAndKadivDik,
          'div-dik',
          'Pendidikan & Pengajaran'
        )
      ).toBe(false);

      // Kadiv Asrama menyetujui Tahap 1
      const afterKadiv = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'usr-kadiv-asr',
          approver_name: 'KADIV ASRAMA SINTETIS',
          approver_role: 'Kepala Divisi',
          approver_division_id: 'div-asrama',
        },
        kadivAsramaRoles,
        'div-asrama',
        'Kepengasuhan & Asrama'
      );

      // Sekarang aktor dual-role Admin HR + Kadiv Dik berwenang menyelesaikan Tahap 2
      expect(
        permissionService.canActorApprove(
          afterKadiv,
          dualRoleHrAndKadivDik,
          'div-dik',
          'Pendidikan & Pengajaran'
        )
      ).toBe(true);

      const finalApproved = await permissionService.approvePermission(
        {
          request_id: afterKadiv.id,
          decision: 'approved',
          approver_id: 'usr-hr-dual',
          approver_name: 'ADMIN HR DUAL SINTETIS',
          approver_role: 'Admin HR',
          notes: 'Disetujui Admin HR pada Tahap 2.',
        },
        dualRoleHrAndKadivDik,
        'div-dik',
        'Pendidikan & Pengajaran'
      );

      expect(finalApproved.status).toBe('approved');
      expect(finalApproved.kadiv_status).toBe('approved');
      expect(finalApproved.hr_status).toBe('approved');
    });

    it('AdminPermissionsPage mengunci tombol approval Admin HR saat Tahap 1 Kadiv belum selesai lalu membukanya saat pending_hr', async () => {
      const reqStage1 = await permissionService.createPermission({
        employee_id: 'emp-synth-ui-1',
        employee_code: 'SYNTH-IKH-201',
        employee_name: 'PEGAWAI SINTETIS UI SATU',
        institution_id: IKHWAN_ID,
        division_id: 'div-asrama',
        division_name: 'Kepengasuhan & Asrama',
        permission_type: 'leave_campus',
        date: '2026-11-24',
        start_time: '09:00',
        end_time: '11:30',
        reason: 'Menunggu persetujuan kadiv sebelum HR di UI',
      });

      useAuthStore.setState({
        profile: createMockProfile({
          id: 'usr-hr-1',
          full_name: 'ADMIN HR SINTETIS',
          employee_id: 'emp-hr-synth',
        }),
        roles: adminHrRoles,
        assignedRoles: adminHrRoles,
        activeRoleCode: 'admin_hr',
        shellKind: 'admin',
        isAuthenticated: true,
      });

      const { unmount } = render(
        <MemoryRouter>
          <AdminPermissionsPage />
        </MemoryRouter>
      );

      const lockedBtn = await screen.findByRole('button', {
        name: /Menunggu Persetujuan Kepala Divisi \(Tahap 1\)/i,
      });
      expect(lockedBtn).toBeDisabled();
      expect(
        screen.queryByRole('button', { name: /Evaluasi & Berikan Approval/i })
      ).not.toBeInTheDocument();

      // Pastikan modal juga menonaktifkan tombol bila dipaksa terbuka pada tahap 1 untuk Admin HR
      const { unmount: unmountModal } = render(
        <PermissionApprovalModal
          isOpen
          request={reqStage1}
          onClose={() => {}}
          onSuccess={() => {}}
        />
      );
      expect(
        screen.getByText(/Admin HR belum dapat memberikan persetujuan/i)
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Tolak Izin/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Setujui Izin/i })).toBeDisabled();

      unmountModal();
      unmount();

      // Setelah Kepala Divisi menyetujui Tahap 1 -> Admin HR melihat tombol Evaluasi & Approval (Tahap 2 - HR)
      await permissionService.approvePermission(
        {
          request_id: reqStage1.id,
          decision: 'approved',
          approver_id: 'usr-kadiv-asr',
          approver_name: 'KADIV ASRAMA SINTETIS',
          approver_role: 'Kepala Divisi',
          approver_division_id: 'div-asrama',
        },
        kadivAsramaRoles,
        'div-asrama',
        'Kepengasuhan & Asrama'
      );

      render(
        <MemoryRouter>
          <AdminPermissionsPage />
        </MemoryRouter>
      );

      const hrStage2Btn = await screen.findByRole('button', {
        name: /Evaluasi & Approval \(Tahap 2 - HR\)/i,
      });
      expect(hrStage2Btn).toBeEnabled();
    });

    it('memastikan Migration 056 menegakkan sequential leave_campus di PostgreSQL dan membersihkan baris pending_kadiv', () => {
      const rootDir = path.resolve(__dirname, '../..');
      const sql056 = fs.readFileSync(
        path.join(
          rootDir,
          'supabase/migrations/056_enforce_sequential_leave_campus_permission_approval.sql'
        ),
        'utf8'
      );

      expect(sql056).toContain('public.trg_enforce_permission_sequential_approval');
      expect(sql056).toContain("NEW.permission_type = 'leave_campus'");
      expect(sql056).toContain("status = 'pending_kadiv'");
      expect(sql056).toContain('SEQUENTIAL_PERMISSION_APPROVAL_REQUIRED');
      expect(sql056).toContain('BEFORE INSERT OR UPDATE ON public.permission_requests');
    });

    it('memastikan Pimpinan Pesantren dapat membuka & memantau Persetujuan Izin sesuai cabang (tanpa wewenang approve ilegal) dan diselaraskan Migration 057', async () => {
      const pimpinanRoles: RoleAssignment[] = [
        {
          id: 'ra-pimpinan-perm',
          profile_id: 'usr-pimpinan-perm',
          role_id: 'role-pimpinan',
          role_code: 'pimpinan_pesantren',
          role_name: 'Pimpinan Pesantren',
          institution_id: IKHWAN_ID,
          scope_type: 'institution',
          created_at: '2026-01-01T00:00:00Z',
        },
      ];

      expect(canAccessModule(pimpinanRoles, 'permission_approval', IKHWAN_ID)).toBe(true);

      await permissionService.createPermission({
        employee_id: 'emp-synth-ikh-1',
        employee_code: 'SYN-IKH-001',
        employee_name: 'PEGAWAI UJI CABANG IKHWAN',
        institution_id: IKHWAN_ID,
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'leave_office',
        date: '2026-11-20',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Koordinasi kurikulum cabang.',
      });

      await permissionService.createPermission({
        employee_id: 'emp-synth-akh-1',
        employee_code: 'SYN-AKH-001',
        employee_name: 'PEGAWAI UJI CABANG AKHWAT',
        institution_id: '22222222-2222-2222-2222-222222222222',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'leave_office',
        date: '2026-11-20',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Koordinasi cabang akhwat.',
      });

      useAuthStore.setState({
        profile: createMockProfile({
          id: 'usr-pimpinan-perm',
          full_name: 'PIMPINAN SINTETIS',
          institution_id: IKHWAN_ID,
        }),
        roles: pimpinanRoles,
        assignedRoles: pimpinanRoles,
        activeRoleCode: 'pimpinan_pesantren',
        shellKind: 'admin',
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <AdminPermissionsPage />
        </MemoryRouter>
      );

      expect(await screen.findByText(/Pimpinan Pesantren \(Monitoring Cabang\)/i)).toBeInTheDocument();
      expect(await screen.findByText('PEGAWAI UJI CABANG IKHWAN')).toBeInTheDocument();
      expect(screen.queryByText('PEGAWAI UJI CABANG AKHWAT')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Evaluasi & Berikan Approval/i })).not.toBeInTheDocument();

      const rootDir = path.resolve(__dirname, '../..');
      const sql057 = fs.readFileSync(
        path.join(rootDir, 'supabase/migrations/057_pimpinan_pesantren_permission_visibility.sql'),
        'utf8'
      );
      expect(sql057).toContain("public.has_role('pimpinan_pesantren', p_inst_id)");
    });
  });
});
