import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import {
  staffMasterConfigService,
} from '../services/staffMasterConfigService';
import { useStaffMasterConfig } from '../hooks/useStaffMasterConfig';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import { ReportsPage } from '../pages/reports/ReportsPage';
import { CandidateConversionModal } from '../components/recruitment/CandidateConversionModal';
import { EmployeeProfilePage } from '../pages/employee/EmployeeProfilePage';
import { recruitmentService } from '../services/recruitmentService';
import type { JobApplication } from '../types/recruitment';

describe('Integrasi 5 Kolom Pusat Konfigurasi Master Data Kepegawaian across PWA Menus', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();

    staffMasterConfigService.resetAll('ikhwan');

    useAuthStore.setState({
      profile: {
        id: 'user-admin',
        employee_id: 'emp-1',
        full_name: 'Super Admin Yayasan',
        email: 'admin@tibyan.sch.id',
      } as any,
      roles: [
        {
          id: 'r1',
          profile_id: 'user-admin',
          role_id: 'role-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ] as any,
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ikhwan',
        address: 'Deli Serdang',
        phone: '081234567890',
        email: 'info@tibyan.sch.id',
        active: true,
        branch_type: 'ikhwan',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any,
      institutions: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ikhwan',
          address: 'Deli Serdang',
          phone: '081234567890',
          email: 'info@tibyan.sch.id',
          active: true,
          branch_type: 'ikhwan',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ] as any,
      isLoading: false,
    });
  });

  describe('1. Hook useStaffMasterConfig Reactivity & Lookups', () => {
    it('returns master positions, personnel statuses, and employment statuses with lookup helpers', () => {
      const { result } = renderHook(() => useStaffMasterConfig('ikhwan'));

      expect(result.current.positions.length).toBeGreaterThan(0);
      expect(result.current.personnelStatuses.length).toBeGreaterThan(0);
      expect(result.current.employmentStatuses.length).toBeGreaterThan(0);

      // Lookup helpers
      expect(result.current.getEmploymentStatusLabel('permanent')).toBe(
        'Pegawai Tetap (PNS / Tetap Yayasan)'
      );
      expect(result.current.getEmploymentStatusLabel('contract')).toBe(
        'Pegawai Kontrak (PKWT)'
      );
      expect(result.current.getPersonnelStatusLabel('Guru')).toBe('Guru / Tenaga Pendidik');
    });

    it('reacts dynamically when a new master position is added via service', () => {
      const { result } = renderHook(() => useStaffMasterConfig('ikhwan'));
      const initialCount = result.current.positions.length;

      act(() => {
        staffMasterConfigService.addPosition({
          name: 'Peneliti & Pengembang Kurikulum',
          category: 'Pendidik',
          code: 'LITBANG_KUR',
        });
      });

      expect(result.current.positions.length).toBe(initialCount + 1);
      expect(
        result.current.positions.some((p) => p.name === 'Peneliti & Pengembang Kurikulum')
      ).toBe(true);
      expect(
        result.current.positionOptions.some(
          (opt) => opt.label === 'Peneliti & Pengembang Kurikulum'
        )
      ).toBe(true);
    });

    it('reacts dynamically when a new employment status is added via service', () => {
      const { result } = renderHook(() => useStaffMasterConfig('ikhwan'));
      const initialCount = result.current.employmentStatuses.length;

      act(() => {
        staffMasterConfigService.addEmploymentStatus({
          code: 'khusus_tahfidz',
          labelId: 'Pengajar Khusus Tahfidz Bersanad',
          labelAr: 'معلم تحفيظ بالسند',
        });
      });

      expect(result.current.employmentStatuses.length).toBe(initialCount + 1);
      expect(
        result.current.getEmploymentStatusLabel('khusus_tahfidz', 'id')
      ).toBe('Pengajar Khusus Tahfidz Bersanad');
      expect(
        result.current.getEmploymentStatusLabel('khusus_tahfidz', 'ar')
      ).toBe('معلم تحفيظ بالسند');
    });

    it('reacts dynamically when a division and unit are added via service', () => {
      const { result } = renderHook(() => useStaffMasterConfig('ikhwan'));

      act(() => {
        const div = staffMasterConfigService.addDivision(
          { name: 'Divisi Penjamin Mutu', description: 'Quality assurance pesantren' },
          'ikhwan'
        );
        staffMasterConfigService.addUnit(
          {
            divisionId: div.id,
            name: 'Unit Akreditasi & Standarisasi',
            code: 'U_AKRED',
          },
          'ikhwan'
        );
      });

      expect(result.current.divisions.some((d) => d.name === 'Divisi Penjamin Mutu')).toBe(true);
      expect(result.current.units.some((u) => u.name === 'Unit Akreditasi & Standarisasi')).toBe(true);
    });
  });

  describe('2. AdminEmployeesPage Dynamic Filters from Master Config', () => {
    it('renders master Unit Kerja, Jabatan, and Status Kepegawaian filter dropdowns', () => {
      render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      // Check for the dynamic filter dropdowns
      expect(screen.getAllByText('Semua Unit Kerja').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Semua Jabatan').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Semua Status Kerja').length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3. ReportsPage Dynamic Integration with Master Config', () => {
    it('renders master Unit Kerja filter in ReportsPage', () => {
      render(
        <MemoryRouter>
          <ReportsPage />
        </MemoryRouter>
      );

      expect(screen.getByText('Unit Kerja')).toBeInTheDocument();
      expect(screen.getAllByText('Semua Unit Kerja').length).toBeGreaterThanOrEqual(1);
    });

    it('populates employee report status options from master employment statuses', () => {
      render(
        <MemoryRouter>
          <ReportsPage />
        </MemoryRouter>
      );

      // Master status labels should appear in the status select options
      expect(screen.getAllByText(/Pegawai Tetap/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Pegawai Kontrak/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('4. CandidateConversionModal Dynamic Integration with Master Config', () => {
    const dummyApp: JobApplication = {
      id: 'app-test-1',
      application_no: 'APP-2026-0099',
      job_id: 'job-1',
      applicant_name: 'Ahmad Muzakki',
      email: 'muzakki@example.com',
      phone: '081299998888',
      gender: 'male',
      status: 'hired',
      job_title: 'Guru Diniyah',
      department: 'Kurikulum Diniyah',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as any;

    it('populates Unit Penempatan and Status Kepegawaian from master configuration', async () => {
      vi.spyOn(recruitmentService, 'previewCandidateConversion').mockResolvedValue({
        applicant: dummyApp as any,
        suggestedProfile: {
          employee_code: 'TY-IKH-099',
          full_name: 'Ahmad Muzakki',
          email: 'muzakki@example.com',
          phone: '081299998888',
          gender: 'L',
          institution_id: '11111111-1111-1111-1111-111111111111',
          unit_id: 'unit-1',
          unit_name: 'Unit Kurikulum',
          position_id: 'pos-1',
          position_name: 'Guru Diniyah / Asatidz',
          employment_status: 'contract',
          joined_date: '2026-03-01',
        },
        missingFields: [],
        autoMappingNotes: [],
      } as any);

      render(
        <CandidateConversionModal
          application={dummyApp}
          isOpen={true}
          onClose={() => {}}
          onSuccess={() => {}}
        />
      );

      // Modal header appears
      expect(await screen.findByText('Konversi Kandidat Diterima ke Pegawai')).toBeInTheDocument();

      // Check that Status Kepegawaian dropdown contains master items
      expect(screen.getByText('Status Kepegawaian')).toBeInTheDocument();
      expect(screen.getByText('Unit Penempatan')).toBeInTheDocument();
      expect(screen.getByText('Jabatan Awal')).toBeInTheDocument();
      expect(screen.getAllByText(/Pegawai Tetap/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('5. EmployeeProfilePage Master Status Labels Integration', () => {
    it('renders master employment and personnel status formatted labels', () => {
      render(
        <MemoryRouter>
          <EmployeeProfilePage />
        </MemoryRouter>
      );

      // Tab 2 or Profile details should format through staffConfig
      expect(screen.getByText(/STATUS PEGAWAI/i)).toBeInTheDocument();
    });
  });
});
