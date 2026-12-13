// src/test/employeeFormModal.test.tsx
// Unit & Integration Tests for EmployeeFormModal Component

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';

vi.mock('@/modules/employees/employeeService', () => ({
  employeeService: {
    createEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-created' }),
    updateEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-updated' }),
  },
}));

describe('EmployeeFormModal Component', () => {
  it('does not render when isOpen is false', () => {
    render(
      <EmployeeFormModal
        isOpen={false}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        existingCount={3}
      />
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders form and handles successful employee registration', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={handleClose}
        onSuccess={handleSuccess}
        existingCount={3}
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Pendaftaran Pegawai Baru')).toBeInTheDocument();

    // Fill form
    const nameInput = screen.getByPlaceholderText('e.g. Ustadz Abdullah, S.Pd.I.');
    const nikInput = screen.getByPlaceholderText('320101XXXXXXXXXX');

    fireEvent.change(nameInput, { target: { value: 'Ustadz Hamzah Al Faruq' } });
    fireEvent.change(nikInput, { target: { value: '3201011505920005' } });

    // Submit form
    const form = screen.getByRole('dialog').querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(handleSuccess).toHaveBeenCalledTimes(1);
    });

    const createdEmp = handleSuccess.mock.calls[0][0];
    expect(createdEmp.full_name).toBe('Ustadz Hamzah Al Faruq');
    expect(createdEmp.nik).toBe('3201011505920005');
    expect(createdEmp.employee_code).toContain('TYB-');
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('shows error validation when NIK is too short', async () => {
    const handleSuccess = vi.fn();

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={handleSuccess}
        existingCount={3}
      />
    );

    const nameInput = screen.getByPlaceholderText('e.g. Ustadz Abdullah, S.Pd.I.');
    const nikInput = screen.getByPlaceholderText('320101XXXXXXXXXX');

    fireEvent.change(nameInput, { target: { value: 'Ustadz Hamzah' } });
    fireEvent.change(nikInput, { target: { value: '123' } }); // Short NIK

    const submitBtn = screen.getByRole('button', { name: /Simpan Pegawai Baru/i });
    fireEvent.click(submitBtn);

    expect(
      await screen.findByText('Nomor Induk Kependudukan (NIK) minimal 8-16 digit angka.')
    ).toBeInTheDocument();
    expect(handleSuccess).not.toHaveBeenCalled();
  });

  it('renders all 5 section tabs including Tab 5 Riwayat Pendidikan and saves education data', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={handleClose}
        onSuccess={handleSuccess}
        existingCount={3}
      />
    );

    // Verify all 5 tabs exist and tablist exposes visible horizontal side-scroll/slider
    const tablist = screen.getByRole('tablist');
    expect(tablist).toHaveClass('overflow-x-auto');
    expect(tablist).not.toHaveClass('no-scrollbar');
    expect(tablist).not.toHaveClass('scrollbar-none');

    expect(screen.getByRole('tab', { name: /1\. Identitas Pokok/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /2\. Kepegawaian & SK/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /3\. Kontak & Domisili/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /4\. Keluarga & Bank/i })).toBeInTheDocument();
    const tab5 = screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i });
    expect(tab5).toBeInTheDocument();

    // Fill required basic info in Tab 1
    const nameInput = screen.getByPlaceholderText('e.g. Ustadz Abdullah, S.Pd.I.');
    const nikInput = screen.getByPlaceholderText('320101XXXXXXXXXX');
    fireEvent.change(nameInput, { target: { value: 'Ustadz Zaid Al-Anshari' } });
    fireEvent.change(nikInput, { target: { value: '3201011505920099' } });

    // Switch to Tab 5
    fireEvent.click(tab5);
    expect(screen.getByText(/Riwayat Pendidikan & Kualifikasi Akademik/i)).toBeInTheDocument();
    expect(screen.getByText(/Bagian aktif:/i).parentElement).toHaveTextContent(/Riwayat Pendidikan/i);

    // Fill education fields in Tab 5
    const institutionInput = screen.getByPlaceholderText(/UIN Sumatera Utara/i);
    fireEvent.change(institutionInput, { target: { value: 'Universitas Islam Madinah' } });

    const majorInput = screen.getByPlaceholderText(/Pendidikan Agama Islam \/ Hadits/i);
    fireEvent.change(majorInput, { target: { value: 'Kulliyatul Hadits' } });

    const educationTextarea = screen.getByPlaceholderText(/S1 Pendidikan Agama Islam - UIN/i);
    fireEvent.change(educationTextarea, {
      target: { value: 'S1 Hadits Nabawi - Universitas Islam Madinah (Cum Laude)' },
    });

    // Submit form
    const form = screen.getByRole('dialog').querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(handleSuccess).toHaveBeenCalledTimes(1);
    });

    const createdEmp = handleSuccess.mock.calls[0][0];
    expect(createdEmp.education).toBe('S1 Hadits Nabawi - Universitas Islam Madinah (Cum Laude)');
    expect(createdEmp.education_history).toBe('S1 Hadits Nabawi - Universitas Islam Madinah (Cum Laude)');
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('renders full-width NativeSelect comboboxes and compact mobile 2-column grid without wasted empty space', () => {
    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        mode="self"
      />
    );

    const dialog = screen.getByRole('dialog');
    // Verify modal container uses flex-col overflow-hidden with sticky header & footer
    const modalBox = dialog.firstElementChild as HTMLElement;
    expect(modalBox.className).toContain('flex-col');
    expect(modalBox.className).toContain('overflow-hidden');

    // Verify all comboboxes in Tab 1 (Jenis Kelamin, Status Pernikahan, Golongan Darah) have w-full on trigger button
    const comboboxes = screen.getAllByRole('combobox');
    expect(comboboxes.length).toBeGreaterThanOrEqual(3);
    comboboxes.forEach((cb) => {
      expect(cb.className).toContain('w-full');
      expect(cb.className).toContain('neuo-select');
      expect(cb.className).toContain('bg-[var(--nx-field)]');
    });

    // Verify mobile 2-column grid pairs compact fields cleanly
    const prefixInput = screen.getByPlaceholderText('e.g. Ustadz, Dr.');
    const gridWrapper = prefixInput.closest('.grid');
    expect(gridWrapper?.className).toContain('grid-cols-2');
  });

  it('renders smooth sub-pixel Side-Scroll Atas range slider on AdminEmployeesPage with 1:1 drag tracking', async () => {
    const { AdminEmployeesPage } = await import('../pages/admin/AdminEmployeesPage');
    const { useAuthStore } = await import('../stores/useAuthStore');
    const { MemoryRouter } = await import('react-router-dom');

    useAuthStore.setState({
      roles: [
        {
          id: 'r1',
          profile_id: 'p1',
          role_id: 'role-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter>
        <AdminEmployeesPage />
      </MemoryRouter>
    );

    const topSlider = screen.getByLabelText('Slider posisi kolom tabel top') as HTMLInputElement;
    expect(topSlider).toBeInTheDocument();
    expect(topSlider.getAttribute('step')).toBe('0.1');
    expect(topSlider.className).toContain('employee-table-range-slider');

    // Drag slider to 37.6% and verify immediate 1:1 tracking without bounce-back
    fireEvent.change(topSlider, { target: { value: '37.6' } });
    expect(topSlider.value).toBe('37.6');
    expect(screen.getAllByText('Tergeser 38%').length).toBeGreaterThanOrEqual(1);
  });

  it('renders employee profile view with tabs and data fields matching EmployeeFormModal 1:1', async () => {
    const { AdminEmployeesPage } = await import('../pages/admin/AdminEmployeesPage');
    const { useAuthStore } = await import('../stores/useAuthStore');
    const { MemoryRouter } = await import('react-router-dom');

    useAuthStore.setState({
      roles: [
        {
          id: 'r1',
          profile_id: 'p1',
          role_id: 'role-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter>
        <AdminEmployeesPage />
      </MemoryRouter>
    );

    // Click "Detail" on the first employee row to open dedicated employee detail view
    const detailButtons = screen.getAllByRole('button', { name: /^Detail$/i });
    expect(detailButtons.length).toBeGreaterThan(0);
    fireEvent.click(detailButtons[0]);

    // Verify all 5 tabs matching EmployeeFormModal exist on employee detail profile page
    expect(screen.getByRole('tab', { name: /Ringkasan/i })).toBeInTheDocument();
    const tab1 = screen.getByRole('tab', { name: /1\. Identitas Pokok/i });
    const tab2 = screen.getByRole('tab', { name: /2\. Kepegawaian & SK/i });
    const tab3 = screen.getByRole('tab', { name: /3\. Kontak & Domisili/i });
    const tab4 = screen.getByRole('tab', { name: /4\. Keluarga & Bank/i });
    const tab5 = screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i });

    expect(tab1).toBeInTheDocument();
    expect(tab2).toBeInTheDocument();
    expect(tab3).toBeInTheDocument();
    expect(tab4).toBeInTheDocument();
    expect(tab5).toBeInTheDocument();

    // Verify Ringkasan category cards match all 5 modal categories
    expect(screen.getByText('INDIKATOR KELENGKAPAN PER KATEGORI')).toBeInTheDocument();

    // Click Tab 1: Identitas Pokok
    fireEvent.click(tab1);
    expect(screen.getAllByText('1. Identitas Pokok').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Gelar Depan')).toBeInTheDocument();
    expect(screen.getByText('Nama Lengkap (Sesuai KTP / Ijazah)')).toBeInTheDocument();
    expect(screen.getByText('Gelar Belakang')).toBeInTheDocument();
    expect(screen.getByText('NIK (16 Digit)')).toBeInTheDocument();
    expect(screen.getByText('NIP / NIPTY')).toBeInTheDocument();
    expect(screen.getByText('Kode Pegawai')).toBeInTheDocument();

    // Click Tab 4: Keluarga & Bank
    fireEvent.click(tab4);
    expect(screen.getAllByText('4. Keluarga & Bank').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Susunan Anggota Keluarga')).toBeInTheDocument();
    expect(screen.getByText('Rekening Bank Penggajian (Payroll)')).toBeInTheDocument();
    expect(screen.getByText('Nama Bank')).toBeInTheDocument();
    expect(screen.getByText('Nomor Rekening')).toBeInTheDocument();
    expect(screen.getByText('Atas Nama Rekening')).toBeInTheDocument();

    // Click Tab 5: Riwayat Pendidikan
    fireEvent.click(tab5);
    expect(screen.getAllByText('5. Riwayat Pendidikan').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Kualifikasi Pendidikan Formal / Pesantren Terakhir')).toBeInTheDocument();
    expect(screen.getByText('Riwayat Pendidikan Per-Jenjang (Lengkap)')).toBeInTheDocument();
    expect(screen.getByText('Sanad Keilmuan & Rincian Ringkas Riwayat Pendidikan')).toBeInTheDocument();
  });

  it('renders EmployeeProfilePage with identical 5 tabs and fields from modal', async () => {
    const { EmployeeProfilePage } = await import('../pages/employee/EmployeeProfilePage');
    const { useAuthStore } = await import('../stores/useAuthStore');
    const { MemoryRouter } = await import('react-router-dom');

    useAuthStore.setState({
      profile: {
        id: 'p-emp-1',
        auth_user_id: 'auth-user-1',
        institution_id: '11111111-1111-1111-1111-111111111111',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        employee_id: 'emp-001',
        full_name: 'SUHENDRI',
        email: 'suhendri@tibyan.sch.id',
        phone: '081234567890',
        avatar_url: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });

    render(
      <MemoryRouter>
        <EmployeeProfilePage />
      </MemoryRouter>
    );

    // Verify all 5 matching tabs are present in EmployeeProfilePage
    expect(screen.getByRole('tab', { name: /1\. Identitas Pokok/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /2\. Kepegawaian & SK/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /3\. Kontak & Domisili/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /4\. Keluarga & Bank/i })).toBeInTheDocument();
    const tab5 = screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i });
    expect(tab5).toBeInTheDocument();

    // Click Tab 5: Riwayat Pendidikan
    fireEvent.click(tab5);
    expect(screen.getByText('5. Riwayat Pendidikan & Kualifikasi Akademik')).toBeInTheDocument();
    expect(screen.getByText('Kualifikasi Pendidikan Formal / Pesantren Terakhir')).toBeInTheDocument();
    expect(screen.getByText('Riwayat Pendidikan Per-Jenjang (Lengkap)')).toBeInTheDocument();
  });

  it('renders Bank Muamalat in Tab 4 Keluarga & Bank dropdown with full visibility and saves bank account', async () => {
    const { EmployeeFormModal } = await import('../components/employees/EmployeeFormModal');
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={onClose}
        onSuccess={onSuccess}
        initialTab="keluarga_bank"
      />
    );

    // Verify Tab 4 header is rendered
    expect(screen.getByText('Susunan Keluarga & Rekening Bank Gaji')).toBeInTheDocument();
    expect(screen.getByText('Rekening Bank Penggajian (Payroll)')).toBeInTheDocument();

    // Verify Bank Name dropdown trigger exists
    const bankCombobox = screen.getByRole('combobox', { name: /Nama Bank Penggajian/i });
    expect(bankCombobox).toBeInTheDocument();
    expect(bankCombobox).toHaveTextContent('Bank Syariah Indonesia (BSI)');

    // Click to open bank dropdown
    fireEvent.click(bankCombobox);

    // Verify Bank Muamalat and Bank Muamalat Indonesia are both present and visible
    const muamalatOpt = screen.getByRole('option', { name: 'Bank Muamalat' });
    expect(muamalatOpt).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Bank Muamalat Indonesia (BMI)' })).toBeInTheDocument();

    // Select Bank Muamalat
    fireEvent.click(muamalatOpt);

    // Trigger should now show Bank Muamalat
    expect(bankCombobox).toHaveTextContent('Bank Muamalat');
  });

  it('maintains identical locked modal geometry, resets scroll, centers active tab, and unifies section anatomy across all 5 tabs', () => {
    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        initialTab="identitas"
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('overflow-hidden');
    expect(dialog.className).not.toContain('overflow-y-auto');

    const modalCard = screen.getByTestId('employee-form-modal-card');
    const scrollBody = screen.getByTestId('employee-form-scroll-body');

    // Locked height across mobile bottom sheet & desktop centered modal prevents jumping between tall and short tabs
    expect(modalCard.className).toContain('h-[92dvh]');
    expect(modalCard.className).toContain('max-h-[92dvh]');
    expect(modalCard.className).toContain('md:h-[min(86dvh,760px)]');
    expect(modalCard.className).toContain('md:max-h-[90dvh]');
    expect(modalCard.className).toContain('w-full');
    expect(modalCard.className).toContain('max-w-3xl');
    expect(scrollBody.className).toContain('[scrollbar-gutter:stable]');

    const baselineCardClassName = modalCard.className;

    const tabsSpec = [
      {
        id: 'identitas',
        tabName: /1\. Identitas Pokok/i,
        footerLabel: 'Identitas Pokok',
        heading: 'Identitas Diri & Gelar Akademik',
      },
      {
        id: 'kepegawaian',
        tabName: /2\. Kepegawaian & SK/i,
        footerLabel: 'Kepegawaian & SK',
        heading: 'Penempatan, SK Pengangkatan & Mesin Fingerprint',
      },
      {
        id: 'kontak',
        tabName: /3\. Kontak & Domisili/i,
        footerLabel: 'Kontak & Domisili',
        heading: 'Kontak Aktif & Domisili Pegawai',
      },
      {
        id: 'keluarga_bank',
        tabName: /4\. Keluarga & Bank/i,
        footerLabel: 'Keluarga & Bank',
        heading: 'Susunan Keluarga & Rekening Bank Gaji',
      },
      {
        id: 'pendidikan',
        tabName: /5\. Riwayat Pendidikan/i,
        footerLabel: 'Riwayat Pendidikan',
        heading: 'Riwayat Pendidikan & Kualifikasi Akademik',
      },
    ];

    const scrollIntoViewMock = vi.fn();
    tabsSpec.forEach((spec) => {
      const tabBtn = screen.getByRole('tab', { name: spec.tabName });
      tabBtn.scrollIntoView = scrollIntoViewMock;
    });

    for (const spec of tabsSpec) {
      // Simulate scrolling down inside the form body before switching tab
      scrollBody.scrollTop = 240;

      const tabBtn = screen.getByRole('tab', { name: spec.tabName });
      fireEvent.click(tabBtn);

      // 1. Outer modal card class & fixed height remain 100% identical on every tab
      expect(modalCard.className).toBe(baselineCardClassName);

      // 2. Scroll body resets cleanly to top on tab switch
      expect(scrollBody.scrollTop).toBe(0);

      // 3. Proper ARIA tabpanel wiring & active tab state
      expect(tabBtn).toHaveAttribute('aria-selected', 'true');
      expect(tabBtn).toHaveAttribute('aria-controls', `employee-tabpanel-${spec.id}`);
      const panel = screen.getByRole('tabpanel');
      expect(panel).toHaveAttribute('id', `employee-tabpanel-${spec.id}`);
      expect(panel).toHaveAttribute('aria-labelledby', `employee-tab-${spec.id}`);

      // 4. Unified section heading styling (nx-card-title) & grouped card structure across all 5 tabs
      const headingEl = screen.getByText(spec.heading).closest('h3');
      expect(headingEl).not.toBeNull();
      expect(headingEl?.className).toContain('nx-card-title');
      expect(panel.querySelector('.rounded-\\[16px\\]')).not.toBeNull();

      // 5. Footer displays clean formatted tab label (never raw snake_case like "Keluarga Bank")
      const footerStatus = screen.getByText(/Bagian aktif:/i).parentElement;
      expect(footerStatus).toHaveTextContent(`Bagian aktif:${spec.footerLabel}`);
    }

    // Active tab pill centers smoothly during navigation
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  });
});
