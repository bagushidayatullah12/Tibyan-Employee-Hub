import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LoginPage } from '../pages/auth/LoginPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import {
  clearAllRememberedCredentials,
  saveRememberedCredential,
} from '../utils/rememberedCredentials';

describe('LoginPage Unified Desktop Split Container & Viewport Fit', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAllRememberedCredentials();
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: false,
      authTransition: 'idle',
      error: null,
      profile: null,
    });
    useUIStore.setState({ locale: 'id', theme: 'light' });
  });

  it('merges the hero showcase and login form into one cohesive gap-free unified split card tailored to desktop height', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    const grid = screen.getByTestId('login-desktop-grid');
    const heroPanel = screen.getByTestId('login-hero-panel');
    const formCard = screen.getByTestId('login-form-card');

    // Unified container holds both panes seamlessly inside a single outer frame
    expect(heroPanel.parentElement).toBe(grid);
    expect(formCard.parentElement).toBe(grid);
    expect(grid.className).toContain('overflow-hidden');
    expect(grid.className).toContain('lg:rounded-[28px]');
    expect(grid.className).toContain('lg:grid-cols-12');
    expect(grid.className).toContain('items-stretch');
    expect(grid.className).not.toMatch(/\bgap-/);

    expect(heroPanel.className).toContain('lg:col-span-5');
    expect(formCard.className).toContain('lg:col-span-7');
    expect(heroPanel.className).not.toContain('rounded-[28px]');
    expect(formCard.className).not.toContain('rounded-[28px]');

    // Compact desktop ergonomics without bloated min-height forcing vertical page scroll
    expect(heroPanel.className).not.toContain('min-h-[540px]');
    expect(formCard.className).not.toContain('min-h-[540px]');
    expect(screen.getByLabelText(/Username atau Email Akun/i).className).toContain('h-[44px]');

    // Editorial capabilities & unified attributions present cleanly
    expect(heroPanel.textContent).toContain('Presensi & Cuti Berjenjang');
    expect(heroPanel.textContent).toContain('Payroll Hijriah & Slip Digital');
    expect(heroPanel.textContent).toContain('Arsip Kontrak & Legalitas');
    expect(heroPanel.textContent).toContain('Cabang Ikhwan & Akhwat');
    expect(formCard.textContent).toContain('Yayasan Ponpes At Tibyan');
  });

  it('arranges multi-role saved accounts in a compact 2-column grid so 4 accounts fit without excessive vertical inflation', async () => {
    await saveRememberedCredential({
      identifier: 'kepala.unit.sim@example.test',
      resolvedEmail: 'kepala.unit.sim@example.test',
      password: 'PasswordSim1!',
      displayName: 'Pegawai Simulasi Multijabatan Panjang',
      roleCode: 'kepala_divisi',
      roleCodes: ['kepala_divisi', 'pegawai'],
      branchName: 'Cabang Ikhwan',
    });
    await saveRememberedCredential({
      identifier: 'pimpinan.sim@example.test',
      resolvedEmail: 'pimpinan.sim@example.test',
      password: 'PasswordSim2!',
      displayName: 'Pimpinan Simulasi Cabang Akhwat',
      roleCode: 'pimpinan_pesantren',
      roleCodes: ['pimpinan_pesantren', 'pegawai'],
      branchName: 'Cabang Akhwat',
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    const savedPanel = await screen.findByTestId('saved-credentials-panel');
    expect(savedPanel).toBeInTheDocument();
    expect(savedPanel.innerHTML).toContain('sm:grid-cols-2');

    const itemBtn = screen.getByTestId('select-saved-credential-kepala.unit.sim@example.test');
    expect(itemBtn.className).toContain('flex-col');
    expect(itemBtn.textContent).toContain('Pegawai Simulasi Multijabatan Panjang');
    expect(itemBtn.textContent).toContain('Kepala Divisi • Pegawai');

    fireEvent.click(itemBtn);
    await waitFor(() => {
      const emailInput = screen.getByLabelText(/Username atau Email Akun/i) as HTMLInputElement;
      expect(emailInput.value).toBe('kepala.unit.sim@example.test');
    });
  });

  it('localizes the unified split view to Arabic RTL and passes static Design System checks', () => {
    act(() => {
      useUIStore.setState({ locale: 'ar' });
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    const heroPanel = screen.getByTestId('login-hero-panel');
    const formCard = screen.getByTestId('login-form-card');
    expect(heroPanel.textContent).toContain('النظام الإداري الموحد');
    expect(heroPanel.textContent).toContain('الحضور والإجازات المتسلسلة');
    expect(formCard.textContent).toContain('بوابة موظفي معهد التبيان');
    expect(formCard.textContent).toContain('مؤسسة معهد التبيان');

    const loginSrc = fs.readFileSync(
      path.resolve(__dirname, '../pages/auth/LoginPage.tsx'),
      'utf-8'
    );
    expect(loginSrc).not.toMatch(/\b(pl|pr|ml|mr|left|right|text-left|text-right)-/);
    expect(loginSrc).not.toMatch(/backdrop-blur|shadow-2xl|shadow-xl|shadow-md|font-black/);
    expect(loginSrc).not.toMatch(/bg-white\/20/);
  });
});
