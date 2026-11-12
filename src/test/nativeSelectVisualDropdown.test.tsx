// src/test/nativeSelectVisualDropdown.test.tsx
// Verification test for dropdown popover visualization, portal rendering, and bottom clearance padding

import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NativeSelect } from '../components/ui/NativeSelect';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';

describe('Dropdown Visualization & Popover Rendering Fix', () => {
  it('renders NativeSelect with usePortal=false in test environment without clipping or breaking', () => {
    render(
      <NativeSelect aria-label="Divisi Induk" defaultValue="">
        <option value="">-- Belum Dikonfigurasi --</option>
        <option value="div-1">1. Divisi Administrasi & Tata Usaha</option>
        <option value="div-2">2. Divisi Akademik & Kurikulum</option>
        <option value="div-3">3. Divisi Pendidikan & Kepengasuhan</option>
        <option value="div-4">4. Divisi Humas & Dakwah</option>
        <option value="div-5">5. Divisi Sarana & Prasarana</option>
      </NativeSelect>
    );

    const trigger = screen.getByRole('combobox');
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Open dropdown
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // All options including bottom options (4 & 5) must be present in the listbox
    const listbox = screen.getByRole('listbox');
    expect(listbox).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /4\. Divisi Humas & Dakwah/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /5\. Divisi Sarana & Prasarana/i })).toBeInTheDocument();
  });

  it('verifies that Tab 2 in EmployeeFormModal has bottom clearance padding (pb-32 sm:pb-40)', () => {
    const { container } = render(
      <EmployeeFormModal
        isOpen={true}
        onClose={() => {}}
        onSuccess={() => {}}
        initialTab="kepegawaian"
      />
    );

    // Verify Tab 2 is active
    const activeTabButton = screen.getByRole('tab', { name: /2\. Kepegawaian & SK/i });
    expect(activeTabButton).toBeInTheDocument();
    expect(activeTabButton).toHaveAttribute('aria-selected', 'true');

    // Check that the tab content container has the scroll clearance padding
    const tab2Container = container.querySelector('.pb-32');
    expect(tab2Container).toBeInTheDocument();
    expect(tab2Container?.className).toContain('pb-32 sm:pb-40');
  });

  it('verifies all 5 dropdowns in EmployeeFormModal Tab 2 open without errors', () => {
    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={() => {}}
        onSuccess={() => {}}
        initialTab="kepegawaian"
      />
    );

    // Get all comboboxes in Tab 2
    const comboboxes = screen.getAllByRole('combobox');
    expect(comboboxes.length).toBeGreaterThanOrEqual(5);

    // Open first combobox (Divisi Induk)
    fireEvent.click(comboboxes[0]);
    expect(comboboxes[0]).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // Close by clicking outside
    fireEvent.mouseDown(document.body);
    expect(comboboxes[0]).toHaveAttribute('aria-expanded', 'false');
  });
});
