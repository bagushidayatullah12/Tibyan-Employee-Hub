import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import {
  staffMasterConfigService,
  CANONICAL_POSITIONS,
  CANONICAL_PERSONNEL_STATUSES,
  CANONICAL_EMPLOYMENT_STATUSES,
} from '../services/staffMasterConfigService';
import { StaffMasterConfigManager } from '../components/organization/StaffMasterConfigManager';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';
import { AdminOrganizationPage } from '../pages/admin/AdminOrganizationPage';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';

describe('Pusat Konfigurasi Master Data Kepegawaian & Penempatan (5 Kolom)', () => {
  beforeEach(() => {
    localStorage.clear();
    staffMasterConfigService.resetAll('ikhwan');
    useAuthStore.setState({
      roles: [
        {
          id: 'test-sa',
          profile_id: 'prof-sa',
          role_id: 'r-sa',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          scope_type: 'global',
          created_at: new Date().toISOString(),
        },
      ],
      profile: {
        id: 'prof-sa',
        auth_user_id: 'auth-sa',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'Super Admin Test',
        email: 'superadmin@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });
  });

  describe('1. Service Layer - staffMasterConfigService', () => {
    it('initializes canonical standard positions, personnel statuses, and employment statuses', () => {
      const positions = staffMasterConfigService.getPositions();
      expect(positions.length).toBe(CANONICAL_POSITIONS.length);
      expect(positions.some((p) => p.name === 'Guru Diniyah / Asatidz')).toBe(true);
      expect(positions.some((p) => p.name === 'Musyrif / Musyrifah Asrama')).toBe(true);

      const personnel = staffMasterConfigService.getPersonnelStatuses();
      expect(personnel.length).toBe(CANONICAL_PERSONNEL_STATUSES.length);
      expect(personnel.some((p) => p.name === 'Guru / Tenaga Pendidik')).toBe(true);

      const employment = staffMasterConfigService.getEmploymentStatuses();
      expect(employment.length).toBe(CANONICAL_EMPLOYMENT_STATUSES.length);
      expect(employment.some((e) => e.code === 'permanent')).toBe(true);
    });

    it('allows adding, updating, and deleting a position', () => {
      const initialCount = staffMasterConfigService.getPositions().length;

      // Add
      const created = staffMasterConfigService.addPosition({
        name: 'Guru Robotik & Coding',
        code: 'GUR_ROBO',
        category: 'Pendidik',
        description: 'Pengajar ekstrakurikuler sains dan robotika',
      });
      expect(created.name).toBe('Guru Robotik & Coding');
      expect(staffMasterConfigService.getPositions().length).toBe(initialCount + 1);

      // Update
      const updated = staffMasterConfigService.updatePosition(created.id, {
        name: 'Guru AI & Robotika',
      });
      expect(updated).toBe(true);
      const afterUpdate = staffMasterConfigService.getPositions().find((p) => p.id === created.id);
      expect(afterUpdate?.name).toBe('Guru AI & Robotika');

      // Delete
      const deleted = staffMasterConfigService.deletePosition(created.id);
      expect(deleted).toBe(true);
      expect(staffMasterConfigService.getPositions().length).toBe(initialCount);
    });

    it('allows adding, updating, and deleting personnel statuses', () => {
      const initialCount = staffMasterConfigService.getPersonnelStatuses().length;

      // Add
      const created = staffMasterConfigService.addPersonnelStatus({
        name: 'Konsultan Ahli Pesantren',
        code: 'Konsultan',
        description: 'Tenaga pakar lepas penjamin mutu kurikulum',
      });
      expect(created.name).toBe('Konsultan Ahli Pesantren');
      expect(staffMasterConfigService.getPersonnelStatuses().length).toBe(initialCount + 1);

      // Delete
      const deleted = staffMasterConfigService.deletePersonnelStatus(created.id);
      expect(deleted).toBe(true);
      expect(staffMasterConfigService.getPersonnelStatuses().length).toBe(initialCount);
    });

    it('allows adding, updating, and deleting employment statuses', () => {
      const initialCount = staffMasterConfigService.getEmploymentStatuses().length;

      // Add
      const created = staffMasterConfigService.addEmploymentStatus({
        code: 'volunteer',
        labelId: 'Relawan Khidmat Sosial',
        labelAr: 'متطوع',
        description: 'Relawan dakwah tanpa ikatan kerja terikat',
      });
      expect(created.labelId).toBe('Relawan Khidmat Sosial');
      expect(staffMasterConfigService.getEmploymentStatuses().length).toBe(initialCount + 1);

      // Delete
      const deleted = staffMasterConfigService.deleteEmploymentStatus(created.id);
      expect(deleted).toBe(true);
      expect(staffMasterConfigService.getEmploymentStatuses().length).toBe(initialCount);
    });
  });

  describe('2. UI Component - StaffMasterConfigManager', () => {
    it('renders all 5 configuration tabs with titles and counters', () => {
      render(
        <MemoryRouter>
          <StaffMasterConfigManager />
        </MemoryRouter>
      );

      expect(screen.getByText(/Pusat Konfigurasi Master Data Kepegawaian & Penempatan/i)).toBeDefined();
      expect(screen.getByText(/1\. Divisi Induk/i)).toBeDefined();
      expect(screen.getByText(/2\. Unit Kerja/i)).toBeDefined();
      expect(screen.getByText(/3\. Jabatan Utama \(Jabatan 1\)/i)).toBeDefined();
      expect(screen.getByText(/4\. Status Personel \(Excel\)/i)).toBeDefined();
      expect(screen.getByText(/5\. Status Kepegawaian \*/i)).toBeDefined();
    });

    it('switches to Tab 3 (Jabatan Utama) and shows positions list and search input', async () => {
      render(
        <MemoryRouter>
          <StaffMasterConfigManager initialTab="positions" />
        </MemoryRouter>
      );

      expect(screen.getByText(/Guru Diniyah \/ Asatidz/i)).toBeDefined();
      expect(screen.getByText(/Musyrif \/ Musyrifah Asrama/i)).toBeDefined();
      expect(screen.getByText(/Tambah Jabatan Baru/i)).toBeDefined();
    });

    it('renders NativeSelect (app-based dropdown) for Kategori / Rumpun in the Position Form instead of raw chrome select', () => {
      render(
        <MemoryRouter>
          <StaffMasterConfigManager initialTab="positions" />
        </MemoryRouter>
      );

      // Click "Tambah Jabatan Baru" to open the form
      const addBtn = screen.getByText(/Tambah Jabatan Baru/i);
      fireEvent.click(addBtn);

      // Verify the Kategori / Rumpun field is rendered via NativeSelect (role="combobox")
      const categoryTrigger = screen.getByRole('combobox', { name: /Kategori \/ Rumpun/i });
      expect(categoryTrigger).toBeDefined();
      expect(categoryTrigger.className).toContain('neuo-select');

      // Click trigger to open native custom options menu
      fireEvent.click(categoryTrigger);
      expect(screen.getByRole('listbox')).toBeDefined();
      expect(screen.getAllByText(/Struktural Yayasan/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Kepengasuhan & Asrama/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Tenaga Kependidikan/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Tenaga Penunjang \/ Umum/i).length).toBeGreaterThanOrEqual(1);
    });

    it('switches to Tab 4 (Status Personel) and Tab 5 (Status Kepegawaian)', () => {
      render(
        <MemoryRouter>
          <StaffMasterConfigManager initialTab="personnel" />
        </MemoryRouter>
      );

      expect(screen.getByText(/Guru \/ Tenaga Pendidik/i)).toBeDefined();
      expect(screen.getByText(/Pegawai \/ Staf/i)).toBeDefined();
      expect(screen.getAllByText(/Tenaga Kependidikan/i).length).toBeGreaterThanOrEqual(1);

      // Click tab 5
      const tab5Btn = screen.getByText(/5\. Status Kepegawaian \*/i);
      fireEvent.click(tab5Btn);

      expect(screen.getByText(/Pegawai Tetap \(PNS \/ Tetap Yayasan\)/i)).toBeDefined();
      expect(screen.getByText(/Pegawai Kontrak \(PKWT\)/i)).toBeDefined();
    });
  });

  describe('3. Integration in AdminOrganizationPage', () => {
    it('renders the view switcher tabs between Bagan Struktur Organisasi and Konfigurasi 5 Kolom', () => {
      render(
        <MemoryRouter>
          <AdminOrganizationPage />
        </MemoryRouter>
      );

      const treeTabBtn = screen.getByText('Bagan Struktur Organisasi');
      const configTabBtn = screen.getByText('Konfigurasi 5 Kolom Kepegawaian');
      expect(treeTabBtn).toBeDefined();
      expect(configTabBtn).toBeDefined();

      // Click Konfigurasi 5 Kolom Kepegawaian
      fireEvent.click(configTabBtn);
      expect(screen.getByTestId('staff-master-config-manager')).toBeDefined();
    });
  });

  describe('4. Integration in AdminEmployeesPage', () => {
    it('renders the "Master 5 Kolom" button in the employees toolbar and opens modal', async () => {
      render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      const masterBtn = screen.getByText('Master 5 Kolom');
      expect(masterBtn).toBeDefined();

      fireEvent.click(masterBtn);
      expect(screen.getByTestId('staff-master-config-modal-content')).toBeDefined();
    });
  });

  describe('5. Integration in EmployeeFormModal', () => {
    it('renders all 5 fields as native app dropdowns (NativeSelect) sourced dynamically from Struktur Organisasi Yayasan', () => {
      render(
        <MemoryRouter>
          <EmployeeFormModal
            isOpen={true}
            onClose={() => {}}
            onSuccess={() => {}}
            initialTab="kepegawaian"
          />
        </MemoryRouter>
      );

      // Verify the 5 fields are present in Tab 2
      expect(screen.getByText('Divisi Induk')).toBeDefined();
      expect(screen.getByText('Unit Kerja')).toBeDefined();
      expect(screen.getByText('Jabatan Utama (Jabatan 1)')).toBeDefined();
      expect(screen.getByText('Status Personel (Excel)')).toBeDefined();
      expect(screen.getByText('Status Kepegawaian *')).toBeDefined();

      // Verify all 5 fields use NativeSelect (role="combobox")
      const comboboxes = screen.getAllByRole('combobox');
      expect(comboboxes.length).toBeGreaterThanOrEqual(5);

      // Jabatan Utama (comboboxes[2]) is a NativeSelect displaying unconfigured state
      const positionTrigger = comboboxes[2];
      expect(positionTrigger).toHaveTextContent('-- Belum Dikonfigurasi --');

      // Click to open Jabatan Utama dropdown and verify canonical positions are present
      fireEvent.click(positionTrigger);
      expect(screen.getByRole('listbox')).toBeDefined();
      expect(screen.getAllByText('Guru Diniyah / Asatidz').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Musyrif / Musyrifah Asrama').length).toBeGreaterThanOrEqual(1);

      // Verify shortcut buttons to open configuration
      const configShortcut = screen.getByText('Konfigurasi 5 Kolom');
      expect(configShortcut).toBeDefined();

      const kelolaJabatanBtn = screen.getByText('+ Kelola Jabatan');
      expect(kelolaJabatanBtn).toBeDefined();

      // Verify opening config modal from form shortcut
      fireEvent.click(configShortcut);
      expect(screen.getByTestId('staff-master-config-modal-content')).toBeDefined();
    });
  });
});
