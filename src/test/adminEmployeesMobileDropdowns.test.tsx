import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import { useAuthStore } from '../stores/useAuthStore';

describe('AdminEmployeesPage & NativeSelect Mobile Responsive Dropdowns', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({
      profile: {
        id: 'u-hr-mobile',
        auth_user_id: 'auth-hr-mobile',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        email: 'hr@attibyan.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'dark',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: [
        {
          id: 'r-super-1',
          profile_id: 'u-hr-mobile',
          role_id: 'role-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: null,
          scope_type: 'global',
          scope_id: null,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      isAuthenticated: true,
    });
  });

  it('uses symmetric 2-column grid for header action pills on mobile and prevents title crushing on desktop laptops', () => {
    render(<AdminEmployeesPage />);

    const header = screen.getByTestId('employees-header');
    expect(header.className).toContain('flex-col');
    expect(header.className).toContain('2xl:flex-row');
    expect(header.className).not.toContain('lg:flex-row');

    const headerActions = screen.getByTestId('employees-header-actions');
    expect(headerActions.className).toContain('grid-cols-2');
    expect(headerActions.className).toContain('sm:flex');

    const addBtn = screen.getByRole('button', { name: /Tambah Pegawai/i });
    expect(addBtn.className).toContain('col-span-2');
    expect(addBtn.className).toContain('sm:col-span-1');
    expect(addBtn.className).toContain('whitespace-nowrap');
  });

  it('organizes all 5 filter dropdowns into a 2-col mobile grid and 5-col symmetric desktop row without breaking mobile geometry', () => {
    render(<AdminEmployeesPage />);

    const panel = screen.getByTestId('employee-filters-panel');
    expect(panel.className).toContain('rounded-[20px]');
    expect(panel.className).toContain('bg-[var(--nx-surface)]');

    const grid = screen.getByTestId('employee-filters-grid');
    expect(grid.className).toContain('grid-cols-2');
    expect(grid.className).toContain('sm:grid-cols-6');
    expect(grid.className).toContain('lg:grid-cols-5');
    expect(grid.className).toContain('2xl:flex');

    const branchCombobox = screen.getByRole('combobox', { name: 'Filter Cabang' });
    const unitCombobox = screen.getByRole('combobox', { name: 'Filter Unit Kerja' });
    const posCombobox = screen.getByRole('combobox', { name: 'Filter Jabatan' });
    const empStatusCombobox = screen.getByRole('combobox', { name: 'Filter Status Kerja' });
    const activeStatusCombobox = screen.getByRole('combobox', { name: 'Filter Status Aktif' });

    expect(branchCombobox.parentElement?.className).toContain('col-span-2');
    [branchCombobox, unitCombobox, posCombobox, empStatusCombobox, activeStatusCombobox].forEach(
      (combo) => {
        expect(combo.parentElement?.className).toContain('w-full');
        expect(combo.className).toContain('h-8');
      }
    );

    const filterActions = screen.getByTestId('employee-filters-actions');
    expect(filterActions.className).toContain('grid-cols-2');
    expect(filterActions.className).toContain('md:col-start-2');
    expect(filterActions.className).toContain('md:row-start-1');
  });

  it('tracks active filter badge count, supports searchable unit/jabatan dropdowns, and resets cleanly', () => {
    render(<AdminEmployeesPage />);

    expect(screen.queryByText(/Aktif$/i, { selector: 'span.nx-tabular' })).toBeNull();

    // Open searchable Unit Kerja dropdown and verify search input inside listbox
    const unitCombobox = screen.getByRole('combobox', { name: 'Filter Unit Kerja' });
    fireEvent.click(unitCombobox);
    expect(screen.getByPlaceholderText('Cari unit kerja...')).toBeInTheDocument();
    fireEvent.keyDown(unitCombobox, { key: 'Escape' });

    // Select Cabang Ikhwan and Aktif status -> active counter becomes 2 Aktif
    fireEvent.click(screen.getByRole('combobox', { name: 'Filter Cabang' }));
    fireEvent.click(screen.getByRole('option', { name: /Ponpes At Tibyan Ikhwan/i }));

    fireEvent.click(screen.getByRole('combobox', { name: 'Filter Status Aktif' }));
    fireEvent.click(screen.getByRole('option', { name: 'Aktif' }));

    expect(screen.getByText('2 Aktif')).toBeInTheDocument();

    // Wilayah toggle updates aria-pressed cleanly
    const wilayahBtn = screen.getByRole('button', { name: 'Wilayah' });
    expect(wilayahBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(wilayahBtn);
    expect(wilayahBtn).toHaveAttribute('aria-pressed', 'true');

    // Reset clears both dropdown filters and search term
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByText('2 Aktif')).toBeNull();
    expect(wilayahBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders employee detail view category tabs as a compact 2-column grid on mobile', () => {
    render(<AdminEmployeesPage />);

    const detailButtons = screen.getAllByRole('button', { name: /Detail/i });
    fireEvent.click(detailButtons[0]);

    const tablist = screen.getByRole('tablist', { name: 'Kategori Data Pegawai' });
    expect(tablist.className).toContain('grid-cols-2');
    expect(tablist.className).toContain('sm:flex');
  });
});
