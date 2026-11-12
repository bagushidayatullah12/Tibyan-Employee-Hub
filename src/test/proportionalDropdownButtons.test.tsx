import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NativeSelect } from '../components/ui/NativeSelect';

describe('Proportional Dropdown and Button Sizing across PWA Tibyan Employee Hub', () => {
  it('renders standard NativeSelect trigger button with sleek h-9 and proportional sizing', () => {
    render(
      <NativeSelect
        value="all"
        options={[
          { value: 'all', label: 'Semua Prioritas' },
          { value: 'urgent', label: 'Urgent / Mendesak' },
        ]}
        className="w-44"
      />
    );

    const button = screen.getByRole('combobox');
    expect(button).toBeDefined();

    // Must use neuo-select (tactile soft neumorphic select) instead of oversized neuo-card
    expect(button.className).toContain('neuo-select');
    expect(button.className).not.toContain('neuo-card');

    // Standard md size must be h-9 (36px) matching search boxes
    expect(button.className).toContain('h-9');

    // Must ensure text does not wrap into 2 lines
    const labelSpan = button.querySelector('span.truncate');
    expect(labelSpan).toBeDefined();
    expect(labelSpan?.className).toContain('whitespace-nowrap');
    expect(labelSpan?.className).not.toContain('line-clamp-2');
  });

  it('renders compact sm NativeSelect trigger button with h-8', () => {
    render(
      <NativeSelect
        size="sm"
        value="ikhwan"
        options={[
          { value: 'all', label: 'Semua Cabang' },
          { value: 'ikhwan', label: 'Ponpes At Tibyan Ikhwan' },
        ]}
      />
    );

    const button = screen.getByRole('combobox');
    expect(button.className).toContain('h-8');
    expect(button.className).toContain('text-xs');

    const labelSpan = button.querySelector('span.truncate');
    expect(labelSpan?.className).toContain('whitespace-nowrap');
  });

  it('strips layout-distorting padding classes from container when passed via className', () => {
    const { container } = render(
      <NativeSelect
        value="all"
        options={[{ value: 'all', label: 'Semua Status' }]}
        className="w-full px-2.5 py-1.5 text-xs"
      />
    );

    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toBeDefined();
    // Container should not have px or py classes that cause double padding
    expect(wrapper.className).not.toContain('px-2.5');
    expect(wrapper.className).not.toContain('py-1.5');
    expect(wrapper.className).toContain('w-full');
  });

  it('keeps long department and role labels on a single line with truncate and whitespace-nowrap', () => {
    render(
      <NativeSelect
        value="master"
        options={[
          {
            value: 'master',
            label: '4. Profil Pegawai (Master Employee)',
          },
        ]}
        className="w-64"
      />
    );

    const button = screen.getByRole('combobox');
    expect(button.textContent).toContain('4. Profil Pegawai (Master Employee)');

    const textSpan = button.querySelector('span.truncate');
    expect(textSpan?.className).toContain('whitespace-nowrap');
    expect(textSpan?.className).not.toContain('line-clamp-2');
  });

  it('renders NativeSelect with w-full when fullWidth prop is set', () => {
    const { container } = render(
      <NativeSelect
        value="all"
        fullWidth
        options={[{ value: 'all', label: 'Semua Kategori' }]}
      />
    );

    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain('w-full');
    const button = screen.getByRole('combobox');
    expect(button.className).toContain('w-full');
    expect(button.className).toContain('h-9');
  });
});
