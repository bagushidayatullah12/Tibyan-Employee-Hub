import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';
import { EmployeeProfilePage } from '../pages/employee/EmployeeProfilePage';
import { organizationService } from '../modules/organization/organizationService';
import {
  staffMasterConfigService,
  STAFF_CONFIG_UPDATED_EVENT,
} from '../services/staffMasterConfigService';
import { employeeService } from '../modules/employees/employeeService';
import { saveStoredEmployees, getStoredEmployees } from '../modules/employees/initialEmployees';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { Employee } from '../types/employee';
import type { OrgDivisionNode } from '../types/organization';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-self-040',
    institution_id: IKHWAN_ID,
    employee_code: 'TYB-IKH-2026-0040',
    nik: '3201010101010040',
    nip: '24.07.040',
    full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
    gender: 'L',
    birth_place: 'Deli Serdang',
    birth_date: '1994-05-12',
    marital_status: 'married',
    religion: 'Islam',
    phone: '081234567890',
    email: 'bagus@tibyan.sch.id',
    address: 'Jl. Pesantren At Tibyan No. 1',
    device_user_id: '040',
    employment_status: 'contract',
    personnel_status: undefined,
    joined_date: '2026-08-07',
    tenure_text: '0 Tahun 3 Bulan',
    active: true,
    primary_assignment: undefined,
    created_at: '2026-08-07T00:00:00.000Z',
    updated_at: '2026-08-07T00:00:00.000Z',
    ...overrides,
  };
}

function getComboboxForLabel(labelText: string): HTMLButtonElement {
  const labelEls = screen.getAllByText(labelText);
  for (const labelEl of labelEls) {
    const fieldContainer = labelEl.closest('div')?.parentElement;
    const combobox = fieldContainer?.querySelector('button[role="combobox"]');
    if (combobox) {
      return combobox as HTMLButtonElement;
    }
  }
  throw new Error(`Combobox button not found for label: ${labelText}`);
}

function selectOptionFromCombobox(labelText: string, optionTextMatcher: string | RegExp) {
  const trigger = getComboboxForLabel(labelText);
  fireEvent.click(trigger);
  const listboxes = screen.getAllByRole('listbox');
  const activeListbox = listboxes[listboxes.length - 1];
  const options = within(activeListbox).getAllByRole('option');
  const target = options.find((opt) => {
    const text = opt.textContent || '';
    return typeof optionTextMatcher === 'string'
      ? text.includes(optionTextMatcher)
      : optionTextMatcher.test(text);
  });
  if (!target) {
    throw new Error(
      `Option matching "${String(optionTextMatcher)}" not found under "${labelText}". Available: ${options
        .map((o) => o.textContent)
        .join(' | ')}`
    );
  }
  fireEvent.click(target);
}

describe('Employee Self-Service 5 Columns & Admin HR Config Synchronization', () => {
  const customDivisionsIkhwan: OrgDivisionNode[] = [
    {
      id: 'div-kesekretariatan',
      name: 'Divisi Kesekretariatan & Operasional',
      description: 'Tata usaha, surat menyurat, dan IT pesantren',
      headName: 'BAGUS HIDAYATULLAH, S.Pd.',
      units: [
        {
          id: 'unit-operator-it',
          name: 'Unit Operator Pesantren & IT',
          code: 'ADM IT',
          employeeCount: 1,
          headName: 'BAGUS HIDAYATULLAH, S.Pd.',
        },
        {
          id: 'unit-surat-menyurat',
          name: 'Unit Surat Menyurat',
          code: 'ADM SM',
          employeeCount: 1,
          headName: 'ALISON SINAGA, S.Pd.',
        },
      ],
    },
  ];

  const customDivisionsAkhwat: OrgDivisionNode[] = [
    {
      id: 'div-kesantrian-akhwat',
      name: 'Divisi Kesantrian Akhwat',
      description: 'Pengasuhan santri putri',
      headName: 'UMMI ALIYAH, S.Pd.',
      units: [
        {
          id: 'unit-tahfidz-akhwat',
          name: 'Unit Tahfidz & Diniyah Akhwat',
          code: 'THD AKH',
          employeeCount: 3,
          headName: 'UMMI ALIYAH, S.Pd.',
        },
      ],
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ locale: 'id' });
    useAuthStore.setState({
      activeInstitution: {
        id: IKHWAN_ID,
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ponpes-at-tibyan-ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      institutions: [
        {
          id: IKHWAN_ID,
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ponpes-at-tibyan-ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        {
          id: AKHWAT_ID,
          name: 'Ponpes At Tibyan Akhwat',
          slug: 'ponpes-at-tibyan-akhwat',
          branch_type: 'akhwat',
          active: true,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      profile: {
        id: 'prof-040',
        auth_user_id: 'user-040',
        employee_id: 'emp-self-040',
        full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        email: 'bagus@tibyan.sch.id',
        phone: '081234567890',
        institution_id: IKHWAN_ID,
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      roles: [
        {
          id: 'ra-040',
          profile_id: 'prof-040',
          role_id: 'role-pegawai',
          institution_id: IKHWAN_ID,
          role_code: 'pegawai',
          role_name: 'Pegawai / Guru',
          scope_type: 'institution',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('unlocks all 5 kepegawaian dropdowns for employee self-service while hiding admin-only master buttons and locking SK fields', () => {
    organizationService.saveDivisions(customDivisionsIkhwan, IKHWAN_ID);
    const emp = makeEmployee();

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        initialEmployee={emp}
        mode="self"
        initialTab="kepegawaian"
      />
    );

    const comboboxLabels = [
      'Divisi Induk',
      'Unit Kerja',
      'Jabatan Utama (Jabatan 1)',
      'Status Personel (Excel)',
      'Status Kepegawaian *',
    ];

    for (const label of comboboxLabels) {
      const btn = getComboboxForLabel(label);
      expect(btn).not.toBeDisabled();
      expect(btn.getAttribute('aria-disabled')).not.toBe('true');
    }

    // Master config buttons must remain hidden in employee self-edit mode
    expect(screen.queryByRole('button', { name: /Konfigurasi 5 Kolom/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /\+ Kelola/i })).toBeNull();

    // Legal SK and joined_date fields remain read-only for employees
    const skInput = screen.getByPlaceholderText(/Nomor: 001\/YPIA-AT/i) as HTMLInputElement;
    expect(skInput).toHaveAttribute('readonly');
  });

  it('normalizes UUID vs slug for Akhwat and Ikhwan across organizationService & staffMasterConfigService', () => {
    organizationService.saveDivisions(customDivisionsAkhwat, AKHWAT_ID);

    expect(organizationService.getDivisions('akhwat')).toHaveLength(1);
    expect(organizationService.getDivisions(AKHWAT_ID)).toHaveLength(1);
    expect(staffMasterConfigService.getDivisions('akhwat')[0]?.name).toBe('Divisi Kesantrian Akhwat');

    useAuthStore.setState({
      activeInstitution: {
        id: AKHWAT_ID,
        name: 'Ponpes At Tibyan Akhwat',
        slug: 'ponpes-at-tibyan-akhwat',
        branch_type: 'akhwat',
        active: true,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    });

    const empAkhwat = makeEmployee({
      id: 'emp-akhwat-01',
      institution_id: AKHWAT_ID,
      gender: 'P',
      full_name: 'UMMI ALIYAH, S.Pd.',
    });

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        initialEmployee={empAkhwat}
        mode="self"
        initialTab="kepegawaian"
      />
    );

    selectOptionFromCombobox('Unit Kerja', 'Unit Tahfidz & Diniyah Akhwat');
    expect(getComboboxForLabel('Divisi Induk').textContent).toContain('Divisi Kesantrian Akhwat');
  });

  it('auto-populates Divisi Induk when Unit Kerja is chosen first and reacts to Admin HR master config updates', () => {
    organizationService.saveDivisions([], IKHWAN_ID);
    const emp = makeEmployee();

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        initialEmployee={emp}
        mode="self"
        initialTab="kepegawaian"
      />
    );

    // Initially Admin HR has not yet added custom divisions -> update while modal is open
    act(() => {
      organizationService.saveDivisions(customDivisionsIkhwan, IKHWAN_ID);
      staffMasterConfigService.savePositions([
        ...staffMasterConfigService.getPositions(),
        {
          id: 'pos-custom-it',
          name: 'Operator Pesantren & IT',
          code: 'OPR_IT',
          category: 'Penunjang',
          description: 'Operator sistem pesantren & IT',
          active: true,
          isStandard: false,
        },
      ]);
      window.dispatchEvent(new CustomEvent('tibyan:org-divisions-updated'));
      window.dispatchEvent(new CustomEvent(STAFF_CONFIG_UPDATED_EVENT));
    });

    // Selecting Unit Kerja first automatically sets parent Divisi Induk
    selectOptionFromCombobox('Unit Kerja', 'Unit Operator Pesantren & IT');
    expect(getComboboxForLabel('Divisi Induk').textContent).toContain(
      'Divisi Kesekretariatan & Operasional'
    );

    selectOptionFromCombobox('Jabatan Utama (Jabatan 1)', 'Operator Pesantren & IT');
    expect(getComboboxForLabel('Jabatan Utama (Jabatan 1)').textContent).toContain(
      'Operator Pesantren & IT'
    );
  });

  it('canonicalizes legacy personnel_status label (e.g. Guru / Tenaga Pendidik -> Guru) cleanly on open', () => {
    organizationService.saveDivisions(customDivisionsIkhwan, IKHWAN_ID);
    const empLegacy = makeEmployee({
      personnel_status: 'Guru / Tenaga Pendidik',
      employment_status: 'contract',
    });

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        initialEmployee={empLegacy}
        mode="self"
        initialTab="kepegawaian"
      />
    );

    const statusPersonelCombobox = getComboboxForLabel('Status Personel (Excel)');
    expect(statusPersonelCombobox.textContent).not.toContain('Belum Dikonfigurasi');
    expect(statusPersonelCombobox.textContent).toMatch(/Guru/i);
  });

  it('persists all 5 self-selected columns through EmployeeFormModal & EmployeeProfilePage', async () => {
    organizationService.saveDivisions(customDivisionsIkhwan, IKHWAN_ID);
    const seedEmp = makeEmployee();
    saveStoredEmployees([seedEmp]);

    const updateSpy = vi.spyOn(employeeService, 'updateEmployee').mockImplementation(async (id, payload) => ({
      ...seedEmp,
      id,
      ...payload,
    }));

    render(
      <MemoryRouter>
        <EmployeeProfilePage />
      </MemoryRouter>
    );

    // Open "Perbarui Data Diri Pegawai" modal from EmployeeProfilePage
    const editBtn = await screen.findByRole('button', { name: /Edit Data Diri Pegawai/i });
    fireEvent.click(editBtn);

    await screen.findByText('Perbarui Data Diri Pegawai');

    // Switch to Tab "2. Kepegawaian & SK" inside the open modal (uses role="tab")
    const kepegTabs = await waitFor(() => {
      const tabs = screen.getAllByRole('tab', { name: /2\.\s*Kepegawaian/i });
      expect(tabs.length).toBeGreaterThanOrEqual(2);
      return tabs;
    });
    fireEvent.click(kepegTabs[kepegTabs.length - 1]);

    // Select all 5 Admin-configured columns
    selectOptionFromCombobox('Divisi Induk', 'Divisi Kesekretariatan & Operasional');
    selectOptionFromCombobox('Unit Kerja', 'Unit Operator Pesantren & IT');
    selectOptionFromCombobox('Jabatan Utama (Jabatan 1)', 'Staf IT & Media Dokumentasi');
    selectOptionFromCombobox('Status Personel (Excel)', 'Pegawai / Staf');
    selectOptionFromCombobox('Status Kepegawaian *', 'Pegawai Tetap (PNS / Tetap Yayasan)');

    // Save changes
    const saveBtn = screen.getByRole('button', { name: /Simpan Perubahan/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    const [calledId, calledUpdates] = updateSpy.mock.calls[0];
    expect(calledId).toBe('emp-self-040');
    expect(calledUpdates.primary_assignment?.division?.name).toBe('Divisi Kesekretariatan & Operasional');
    expect(calledUpdates.primary_assignment?.unit?.name).toBe('Unit Operator Pesantren & IT');
    expect(calledUpdates.primary_assignment?.position?.name).toBe('Staf IT & Media Dokumentasi');
    expect(calledUpdates.personnel_status).toBe('Pegawai');
    expect(calledUpdates.employment_status).toBe('permanent');

    // Stored master cache and EmployeeProfilePage UI both reflect saved values
    await waitFor(() => {
      const updated = getStoredEmployees().find((e) => e.id === 'emp-self-040');
      expect(updated?.primary_assignment?.unit?.name).toBe('Unit Operator Pesantren & IT');
      expect(updated?.personnel_status).toBe('Pegawai');
      expect(updated?.employment_status).toBe('permanent');
    });

    expect(screen.getAllByText(/Unit Operator Pesantren & IT/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Divisi Kesekretariatan & Operasional/).length).toBeGreaterThan(0);

    // Switch EmployeeProfilePage tab to 2. Kepegawaian & SK and verify exact detail fields
    const pageKepegTab = screen.getByRole('tab', { name: /2\.\s*Kepegawaian/i });
    fireEvent.click(pageKepegTab);
    expect(screen.getByText('Unit Operator Pesantren & IT')).toBeInTheDocument();
    expect(screen.getByText('Divisi Kesekretariatan & Operasional')).toBeInTheDocument();
    expect(screen.getByText('Staf IT & Media Dokumentasi')).toBeInTheDocument();
  });

  it('preserves pending local self-edits during reconcileRemoteEmployees against stale remote null fields', async () => {
    organizationService.saveDivisions(customDivisionsIkhwan, IKHWAN_ID);
    const initialEmp = makeEmployee({
      updated_at: '2026-08-07T00:00:00.000Z',
    });
    saveStoredEmployees([initialEmp]);

    // Simulate local self-update (non-Supabase / failed remote RLS returning local update & marking pending mutation)
    const updatedLocal = await employeeService.updateEmployee(
      'emp-self-040',
      {
        primary_assignment: {
          id: 'assign-local-040',
          employee_id: 'emp-self-040',
          institution_id: IKHWAN_ID,
          unit_id: 'unit-surat-menyurat',
          position_id: 'pos-9',
          division: {
            id: 'div-kesekretariatan',
            institution_id: IKHWAN_ID,
            name: 'Divisi Kesekretariatan & Operasional',
            slug: 'divisi-kesekretariatan',
            order_index: 1,
            active: true,
          },
          unit: {
            id: 'unit-surat-menyurat',
            division_id: 'div-kesekretariatan',
            name: 'Unit Surat Menyurat',
            slug: 'unit-surat-menyurat',
            order_index: 1,
            active: true,
          },
          position: {
            id: 'pos-9',
            name: 'Staf Administrasi & Tata Usaha',
            code: 'STF_TU',
            level: 1,
            approval_scope: 'unit',
            active: true,
          },
          is_primary: true,
          effective_from: '2026-11-14',
          created_at: '2026-11-14T00:00:00.000Z',
        },
        personnel_status: 'Karyawan',
        employment_status: 'permanent',
      },
      'Pembaruan data mandiri pegawai'
    );

    expect(updatedLocal.primary_assignment?.unit?.name).toBe('Unit Surat Menyurat');
    expect(updatedLocal.personnel_status).toBe('Karyawan');

    // Now simulate stale remote Supabase row pulling NULL extended fields
    employeeService.reconcileRemoteEmployees([
      {
        id: 'emp-self-040',
        institution_id: IKHWAN_ID,
        employee_code: 'TYB-IKH-2026-0040',
        nik: '3201010101010040',
        full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        gender: 'L',
        birth_place: 'Deli Serdang',
        birth_date: '1994-05-12',
        marital_status: 'married',
        religion: 'Islam',
        phone: '081234567890',
        email: 'bagus@tibyan.sch.id',
        address: 'Jl. Pesantren At Tibyan No. 1',
        employment_status: 'contract',
        personnel_status: null,
        family_members: null,
        joined_date: '2026-08-07',
        active: true,
        updated_at: '2026-08-07T00:00:00.000Z',
      },
    ]);

    const afterReconcile = getStoredEmployees().find((e) => e.id === 'emp-self-040');
    expect(afterReconcile?.primary_assignment?.division?.name).toBe(
      'Divisi Kesekretariatan & Operasional'
    );
    expect(afterReconcile?.primary_assignment?.unit?.name).toBe('Unit Surat Menyurat');
    expect(afterReconcile?.primary_assignment?.position?.name).toBe(
      'Staf Administrasi & Tata Usaha'
    );
    expect(afterReconcile?.personnel_status).toBe('Karyawan');
    expect(afterReconcile?.employment_status).toBe('permanent');
  });
});
