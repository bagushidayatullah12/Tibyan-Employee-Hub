import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { disciplinaryService } from '../services/disciplinaryService';
import { AdminDisciplinaryPage } from '../pages/admin/AdminDisciplinaryPage';
import { EmployeeMenuPage } from '../pages/employee/EmployeeMenuPage';
import { canAccessModule, getNavigationForRoles } from '../modules/auth/scopeResolver';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { RoleAssignment } from '../types/auth';

const adminHrRoles: RoleAssignment[] = [
  {
    id: 'role-hr-1',
    profile_id: 'prof-hr-1',
    role_id: 'r-admin-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    scope_type: 'institution',
    institution_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

const employeeRoles: RoleAssignment[] = [
  {
    id: 'role-emp-1',
    profile_id: 'prof-emp-1',
    role_id: 'r-pegawai',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    scope_type: 'unit',
    institution_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('Admin HR - Data Pelanggaran Pegawai Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    useAuthStore.setState({
      profile: {
        id: 'prof-hr-1',
        employee_id: 'emp-hr-01',
        full_name: 'Aminal Fahri Harahap, S.Pd.',
        email: 'aminal@tibyan.id',
        role: 'admin_hr',
        institution_id: '11111111-1111-1111-1111-111111111111',
      } as any,
      roles: adminHrRoles,
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
      } as any,
      shellKind: 'admin',
    });

    useUIStore.setState({ locale: 'id' });
  });

  describe('1. Scope Resolver & Role Access Control', () => {
    it('allows Admin HR and Super Admin to access disciplinary module', () => {
      expect(canAccessModule(adminHrRoles, 'disciplinary')).toBe(true);

      const superAdminRoles: RoleAssignment[] = [
        {
          id: 'role-sa-1',
          profile_id: 'prof-sa-1',
          role_id: 'r-super-admin',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          scope_type: 'global',
          created_at: '2026-01-01T00:00:00Z',
        },
      ];
      expect(canAccessModule(superAdminRoles, 'disciplinary')).toBe(true);
    });

    it('denies general employee from accessing disciplinary module', () => {
      expect(canAccessModule(employeeRoles, 'disciplinary')).toBe(false);
    });

    it('includes Data Pelanggaran in navigation sections for Admin HR', () => {
      const sections = getNavigationForRoles(adminHrRoles);
      const hrSection = sections.find((s) => s.titleId === 'HR & Kepegawaian');
      expect(hrSection).toBeDefined();

      const disciplinaryItem = hrSection?.items.find((item) => item.id === 'disciplinary');
      expect(disciplinaryItem).toBeDefined();
      expect(disciplinaryItem?.labelId).toBe('Data Pelanggaran');
      expect(disciplinaryItem?.path).toBe('/disciplinary');
    });

    it('renders Data Pelanggaran menu card in EmployeeMenuPage for Admin HR', async () => {
      render(
        <MemoryRouter>
          <EmployeeMenuPage />
        </MemoryRouter>
      );

      const menuTitle = await screen.findByText('Data Pelanggaran');
      expect(menuTitle).toBeInTheDocument();
      expect(screen.getByText(/Disiplin & SP/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Pencatatan pelanggaran disiplin pegawai, teguran lisan, dan SP/i)
      ).toBeInTheDocument();
    });
  });

  describe('2. Disciplinary Service CRUD Operations', () => {
    it('retrieves initial disciplinary records and computes stats correctly', async () => {
      const records = await disciplinaryService.getDisciplinaryRecords();
      expect(records.length).toBeGreaterThanOrEqual(4);

      const stats = disciplinaryService.getDisciplinaryStats(records);
      expect(stats.total).toBe(records.length);
      expect(stats.activeWarnings).toBeGreaterThan(0);
      expect(stats.verbalWarnings).toBeGreaterThan(0);
    });

    it('filters records by search query and severity', async () => {
      // Filter by search query
      const searchResult = await disciplinaryService.getDisciplinaryRecords({
        search: 'Zulkifli',
      });
      expect(searchResult.length).toBe(1);
      expect(searchResult[0].employee_name).toContain('Zulkifli');

      // Filter by severity: sp_1
      const sp1Result = await disciplinaryService.getDisciplinaryRecords({
        severity: 'sp_1',
      });
      expect(sp1Result.every((r) => r.severity === 'sp_1')).toBe(true);
    });

    it('creates a new disciplinary record and persists it to local storage', async () => {
      const created = await disciplinaryService.createDisciplinaryRecord({
        employee_id: 'emp-ikh-005',
        employee_name: 'Fikri Ramadhan',
        employee_code: 'TYB-IKH-240005',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        violation_date: '2026-10-28',
        category: 'sop_tugas',
        severity: 'teguran_lisan',
        title: 'Meninggalkan Kelas Sebelum Bel Selesai',
        description: 'Meninggalkan ruang belajar 15 menit lebih awal pada jam pelajaran ketiga.',
        valid_from: '2026-10-28',
        status: 'active',
      });

      expect(created.id).toBeDefined();
      expect(created.title).toBe('Meninggalkan Kelas Sebelum Bel Selesai');

      // Check retrieval
      const updatedList = await disciplinaryService.getDisciplinaryRecords();
      const found = updatedList.find((r) => r.id === created.id);
      expect(found).toBeDefined();
      expect(found?.employee_name).toBe('Fikri Ramadhan');
    });

    it('updates an existing record status to resolved with follow-up notes', async () => {
      const updated = await disciplinaryService.updateDisciplinaryRecord('disc-002', {
        status: 'resolved',
        follow_up: 'Pegawai telah menyelesaikan seluruh checklist sarpras selama 2 pekan berturut-turut.',
      });

      expect(updated.status).toBe('resolved');
      expect(updated.follow_up).toContain('seluruh checklist');

      const reloaded = await disciplinaryService.getDisciplinaryRecords();
      const check = reloaded.find((r) => r.id === 'disc-002');
      expect(check?.status).toBe('resolved');
    });

    it('deletes a disciplinary record', async () => {
      const before = await disciplinaryService.getDisciplinaryRecords();
      const targetId = before[0].id;

      const success = await disciplinaryService.deleteDisciplinaryRecord(targetId);
      expect(success).toBe(true);

      const after = await disciplinaryService.getDisciplinaryRecords();
      expect(after.find((r) => r.id === targetId)).toBeUndefined();
    });
  });

  describe('3. AdminDisciplinaryPage UI Component', () => {
    it('renders page header, KPI cards, and records table', async () => {
      render(
        <MemoryRouter>
          <AdminDisciplinaryPage />
        </MemoryRouter>
      );

      // Header
      expect(screen.getByRole('heading', { name: /Data Pelanggaran Pegawai/i })).toBeInTheDocument();
      expect(screen.getByText(/Pusat pencatatan pelanggaran disiplin/i)).toBeInTheDocument();

      // Button
      expect(screen.getByRole('button', { name: /\+ Catat Pelanggaran/i })).toBeInTheDocument();

      // Wait for table to load
      await waitFor(() => {
        expect(screen.getByText(/Keterlambatan Piket Kajian Shubuh/i)).toBeInTheDocument();
      });

      // Employee names in table
      expect(screen.getByText(/Ustadz Zulkifli Harahap/i)).toBeInTheDocument();
      expect(screen.getByText(/Ahmad Fauzan Syafiq/i)).toBeInTheDocument();
    });

    it('opens create modal when clicking "+ Catat Pelanggaran"', async () => {
      render(
        <MemoryRouter>
          <AdminDisciplinaryPage />
        </MemoryRouter>
      );

      const addBtn = screen.getByRole('button', { name: /\+ Catat Pelanggaran/i });
      fireEvent.click(addBtn);

      await waitFor(() => {
        expect(screen.getByText(/Catat Pelanggaran Pegawai Baru/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/Tanggal Pelanggaran \*/i)).toBeInTheDocument();
      expect(screen.getByText(/Kategori Pelanggaran \*/i)).toBeInTheDocument();
      expect(screen.getByText(/Tingkat Sanksi \/ Sanksi SP \*/i)).toBeInTheDocument();
    });

    it('opens detail modal when clicking Eye detail button', async () => {
      render(
        <MemoryRouter>
          <AdminDisciplinaryPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/Keterlambatan Piket Kajian Shubuh/i)).toBeInTheDocument();
      });

      const detailButtons = screen.getAllByRole('button', { name: /Lihat Detail/i });
      expect(detailButtons.length).toBeGreaterThan(0);
      fireEvent.click(detailButtons[0]);

      await waitFor(() => {
        expect(screen.getByText(/Detail Catatan Pelanggaran/i)).toBeInTheDocument();
      });

      expect(screen.getAllByText(/Perkara Pelanggaran/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Kronologi Kejadian/i)).toBeInTheDocument();
    });
  });
});
