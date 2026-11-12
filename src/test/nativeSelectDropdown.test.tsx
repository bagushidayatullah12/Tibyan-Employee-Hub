// src/test/nativeSelectDropdown.test.tsx
// Comprehensive Unit & Interaction Tests for Native App Based Dropdown (NativeSelect)

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { NativeSelect } from '../components/ui/NativeSelect';

describe('NativeSelect Component (Native App Based Dropdown)', () => {
  it('renders trigger with selected value label when using option children', () => {
    const TestComponent = () => {
      const [val, setVal] = useState('ikhwan');
      return (
        <NativeSelect
          value={val}
          onChange={(e) => setVal(e.target.value)}
          aria-label="Pilih Cabang"
        >
          <option value="all">Semua Cabang</option>
          <option value="ikhwan">Ponpes At Tibyan Ikhwan</option>
          <option value="akhwat">Ponpes At Tibyan Akhwat</option>
        </NativeSelect>
      );
    };

    render(<TestComponent />);

    // Check trigger shows current selected label
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('Ponpes At Tibyan Ikhwan');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens native app popover menu on click and selects a new option', () => {
    const handleChange = vi.fn();

    const TestComponent = () => {
      const [val, setVal] = useState('all');
      return (
        <NativeSelect
          value={val}
          onChange={(e) => {
            setVal(e.target.value);
            handleChange(e.target.value);
          }}
          aria-label="Pilih Cabang"
        >
          <option value="all">Semua Cabang</option>
          <option value="ikhwan">Ponpes At Tibyan Ikhwan</option>
          <option value="akhwat">Ponpes At Tibyan Akhwat</option>
        </NativeSelect>
      );
    };

    render(<TestComponent />);

    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Click to open popover
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // Verify popover listbox is rendered
    const listbox = screen.getByRole('listbox');
    expect(listbox).toBeInTheDocument();

    // Click Akhwat option
    const akhwatOption = screen.getByRole('option', { name: /Ponpes At Tibyan Akhwat/i });
    fireEvent.click(akhwatOption);

    // Should close popover and trigger onChange
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(handleChange).toHaveBeenCalledWith('akhwat');
    expect(trigger).toHaveTextContent('Ponpes At Tibyan Akhwat');
  });

  it('supports options passed as array props', () => {
    const options = [
      { value: 'urgent', label: 'Urgent / Mendesak' },
      { value: 'normal', label: 'Normal' },
      { value: 'low', label: 'Rendah' },
    ];

    const TestComponent = () => {
      const [val, setVal] = useState('urgent');
      return (
        <NativeSelect
          value={val}
          options={options}
          onChange={(e) => setVal(e.target.value)}
        />
      );
    };

    render(<TestComponent />);

    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('Urgent / Mendesak');

    fireEvent.click(trigger);
    const lowOption = screen.getByRole('option', { name: /Rendah/i });
    fireEvent.click(lowOption);

    expect(trigger).toHaveTextContent('Rendah');
  });

  it('extracts options nested inside React.Fragment', () => {
    const TestComponent = () => {
      const [val, setVal] = useState('active');
      return (
        <NativeSelect value={val} onChange={(e) => setVal(e.target.value)}>
          <option value="">Semua Status</option>
          <React.Fragment>
            <option value="active">Aktif</option>
            <option value="expired">Kedaluwarsa</option>
          </React.Fragment>
        </NativeSelect>
      );
    };

    render(<TestComponent />);

    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('Aktif');

    fireEvent.click(trigger);
    const expiredOption = screen.getByRole('option', { name: /Kedaluwarsa/i });
    fireEvent.click(expiredOption);

    expect(trigger).toHaveTextContent('Kedaluwarsa');
  });

  it('closes when clicking outside or pressing Escape', () => {
    render(
      <div>
        <div data-testid="outside-area">Outside</div>
        <NativeSelect value="1">
          <option value="1">Item 1</option>
          <option value="2">Item 2</option>
        </NativeSelect>
      </div>
    );

    const trigger = screen.getByRole('combobox');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // Press escape
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Reopen and click outside
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.mouseDown(screen.getByTestId('outside-area'));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('filters options with search box when searchable is true', () => {
    const options = [
      { value: 'suhendri', label: 'SUHENDRI, S.Pd.I, M.Sos.' },
      { value: 'faisal', label: 'FAISAL, S.Pd., M.Pd.' },
      { value: 'saragih', label: 'MUHAMMAD RIZKI DERMAWAN SARAGIH' },
    ];

    render(
      <NativeSelect
        searchable
        searchPlaceholder="Cari pegawai..."
        options={options}
        defaultValue="suhendri"
      />
    );

    const trigger = screen.getByRole('combobox');
    fireEvent.click(trigger);

    // Search input should be rendered
    const searchInput = screen.getByPlaceholderText('Cari pegawai...');
    expect(searchInput).toBeInTheDocument();

    // Type query
    fireEvent.change(searchInput, { target: { value: 'saragih' } });

    // Only saragih should match in the listbox
    const listbox = screen.getByRole('listbox');
    expect(within(listbox).getByText('MUHAMMAD RIZKI DERMAWAN SARAGIH')).toBeInTheDocument();
    expect(within(listbox).queryByText('FAISAL, S.Pd., M.Pd.')).not.toBeInTheDocument();
    expect(within(listbox).queryByText('SUHENDRI, S.Pd.I, M.Sos.')).not.toBeInTheDocument();
  });

  it('supports searchable option children with data-description (NIP badge) and multi-word queries', () => {
    render(
      <NativeSelect
        searchable
        searchPlaceholder="Cari nama pegawai atau NIP (contoh: TYB-IKH)..."
        defaultValue=""
      >
        <option value="">Pilih Pegawai...</option>
        <option value="emp-1" data-description="TYB-IKH-200001">
          SUHENDRI
        </option>
        <option value="emp-2" data-description="TYB-IKH-200002">
          FAISAL, S.Pd., M.Pd.
        </option>
        <option value="emp-3" data-description="TYB-IKH-200003">
          MUHAMMAD RIZKI DERMAWAN SARAGIH, S.Pd., M.Pd.
        </option>
      </NativeSelect>
    );

    const trigger = screen.getByRole('combobox');
    fireEvent.click(trigger);

    const searchInput = screen.getByPlaceholderText(
      'Cari nama pegawai atau NIP (contoh: TYB-IKH)...'
    );
    expect(searchInput).toBeInTheDocument();

    // Filter by NIP description
    fireEvent.change(searchInput, { target: { value: '200003' } });
    const listbox = screen.getByRole('listbox');
    expect(
      within(listbox).getByText('MUHAMMAD RIZKI DERMAWAN SARAGIH, S.Pd., M.Pd.')
    ).toBeInTheDocument();
    expect(within(listbox).getByText('TYB-IKH-200003')).toBeInTheDocument();
    expect(within(listbox).queryByText('SUHENDRI')).not.toBeInTheDocument();

    // Pressing space in the search input does not close the dropdown
    fireEvent.keyDown(searchInput, { key: ' ' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders ContractFormModal in edit mode pre-filled with initialContract and updates contract on submit', async () => {
    const { ContractFormModal } = await import('../components/contracts/ContractFormModal');
    const { getStoredContracts, _seedTestContracts } = await import(
      '../modules/contracts/contractService'
    );
    const { getStoredEmployees } = await import('../modules/employees/initialEmployees');

    _seedTestContracts();
    const employees = getStoredEmployees().slice(0, 5);
    const existingContract = getStoredContracts()[0];
    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <ContractFormModal
        isOpen={true}
        onClose={onClose}
        onSuccess={onSuccess}
        employees={employees}
        initialContract={existingContract}
      />
    );

    expect(screen.getByText('Edit Kontrak Kerja Pegawai')).toBeInTheDocument();
    const contractNoInput = screen.getByTestId('contract-no-input') as HTMLInputElement;
    expect(contractNoInput.value).toBe(existingContract.contract_no);

    fireEvent.change(contractNoInput, { target: { value: 'SK/UPDATED/2026/777' } });
    fireEvent.click(screen.getByTestId('contract-submit-btn'));

    expect(
      await screen.findByText('Perubahan Kontrak Berhasil Disimpan!')
    ).toBeInTheDocument();

    const updatedContract = getStoredContracts().find((c) => c.id === existingContract.id);
    expect(updatedContract?.contract_no).toBe('SK/UPDATED/2026/777');

    await waitFor(
      () => {
        expect(onSuccess).toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
      },
      { timeout: 1500 }
    );
  });

  it('renders long option text with whitespace-normal and break-words so entire text is visible to admin HR', () => {
    const longUnitOption = 'Unit Kepegawaian & HR (TU_HR)';
    const anotherLongUnit = 'Unit Keuangan & Kasir (TU_KEU)';

    const TestDropdown = () => {
      const [val, setVal] = useState(longUnitOption);
      return (
        <NativeSelect
          value={val}
          onChange={(e) => setVal(e.target.value)}
          aria-label="Pilih Unit / Departemen"
          fullWidth
        >
          <option value="">-- Pilih Unit / Departemen --</option>
          <option value={longUnitOption}>{longUnitOption}</option>
          <option value={anotherLongUnit}>{anotherLongUnit}</option>
        </NativeSelect>
      );
    };

    render(<TestDropdown />);

    // 1. Verify trigger button shows full readable text with line-clamp-2 and title attribute
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent(longUnitOption);
    expect(trigger).toHaveAttribute('title', longUnitOption);

    // 2. Open popover
    fireEvent.click(trigger);

    // 3. Verify options rendered in popover have whitespace-normal and no truncate class
    const option1 = screen.getByRole('option', { name: longUnitOption });
    expect(option1).toBeInTheDocument();
    expect(option1).toHaveAttribute('title', longUnitOption);
    const labelSpan1 = option1.querySelector('span.whitespace-normal');
    expect(labelSpan1).toBeInTheDocument();
    expect(labelSpan1?.className).not.toContain('truncate');

    const option2 = screen.getByRole('option', { name: anotherLongUnit });
    expect(option2).toBeInTheDocument();
    expect(option2).toHaveAttribute('title', anotherLongUnit);
    const labelSpan2 = option2.querySelector('span.whitespace-normal');
    expect(labelSpan2).toBeInTheDocument();
    expect(labelSpan2?.className).not.toContain('truncate');
  });

  it('renders UnitFormModal with full-width unit dropdown so long department names are completely visible', async () => {
    const { UnitFormModal } = await import('../components/organization/UnitFormModal');
    const { organizationService } = await import('../modules/organization/organizationService');

    const divisions = organizationService.getDivisions();
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(
      <UnitFormModal
        isOpen={true}
        onClose={onClose}
        onSuccess={onSuccess}
        divisions={divisions}
        initialDivisionId="div-1"
      />
    );

    // Check modal title
    expect(screen.getByText('Tambah Unit / Departemen Baru')).toBeInTheDocument();

    // Verify Unit dropdown is present
    const unitCombobox = screen.getByRole('combobox', { name: /Nama Unit \/ Departemen/i });
    expect(unitCombobox).toBeInTheDocument();

    // Click to open unit dropdown
    fireEvent.click(unitCombobox);

    // Verify all long department names from division 1 are rendered in full without truncation
    expect(screen.getByRole('option', { name: /Unit Kepegawaian & HR \(TU_HR\)/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Unit Keuangan & Kasir \(TU_KEU\)/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Tata Usaha & Sekretariat \(TU_SEKRET\)/i })).toBeInTheDocument();

    // Select "Unit Kepegawaian & HR (TU_HR)"
    fireEvent.click(screen.getByRole('option', { name: /Unit Kepegawaian & HR \(TU_HR\)/i }));

    // Verify combobox shows full text
    expect(unitCombobox).toHaveTextContent('Unit Kepegawaian & HR (TU_HR)');
    expect(screen.getByDisplayValue('TU_HR')).toBeInTheDocument();
  });
});
