import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LoginPage } from '@/pages/auth/LoginPage';
import { DEFAULT_INSTITUTIONS, useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import type { RoleCode } from '@/types/auth';
import {
  REMEMBERED_CREDENTIALS_STORAGE_KEY,
  clearAllRememberedCredentials,
  formatRememberedRoleLabel,
  listRememberedCredentials,
  removeRememberedCredential,
  saveRememberedCredential,
} from '@/utils/rememberedCredentials';

const ALL_ROLES: { code: RoleCode; name: string; expectedBadgeId: string; expectedBadgeAr: string }[] = [
  { code: 'super_admin', name: 'Super Admin', expectedBadgeId: 'Super Admin', expectedBadgeAr: 'مدير النظام' },
  { code: 'pembina_yayasan', name: 'Pembina Yayasan', expectedBadgeId: 'Pembina Yayasan', expectedBadgeAr: 'مشرف المؤسسة' },
  { code: 'admin_hr', name: 'Admin HR', expectedBadgeId: 'Admin HR', expectedBadgeAr: 'إدارة الموارد البشرية' },
  { code: 'admin_payroll', name: 'Admin Payroll', expectedBadgeId: 'Admin Payroll', expectedBadgeAr: 'إدارة الرواتب' },
  { code: 'pimpinan_pesantren', name: 'Pimpinan Pesantren', expectedBadgeId: 'Pimpinan Pesantren', expectedBadgeAr: 'قائد المعهد' },
  { code: 'kepala_divisi', name: 'Kepala Divisi', expectedBadgeId: 'Kepala Divisi', expectedBadgeAr: 'رئيس القسم' },
  { code: 'kepala_unit', name: 'Kepala Unit', expectedBadgeId: 'Kepala Unit', expectedBadgeAr: 'رئيس الوحدة' },
  { code: 'recruiter', name: 'Admin Rekrutmen', expectedBadgeId: 'Admin Rekrutmen', expectedBadgeAr: 'مسؤول التوظيف' },
  { code: 'pegawai', name: 'Pegawai', expectedBadgeId: 'Pegawai', expectedBadgeAr: 'موظف' },
];

describe('LoginPage Remember Username & Password (All 9 User Roles + Encrypted Vault)', () => {
  const originalLogin = useAuthStore.getState().login;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
      activeViewMode: 'employee',
    });
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
      error: null,
      login: originalLogin,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.setState({ login: originalLogin });
  });

  it('encrypts remembered password so plaintext password never appears in localStorage and handles fallback cipher safely', async () => {
    const secretPass = 'Rahasia-Uji-Sintetis-987!';
    await saveRememberedCredential({
      identifier: 'pegawai.sintetis.01@example.test',
      resolvedEmail: 'pegawai.sintetis.01@example.test',
      password: secretPass,
      displayName: 'Pengguna Sintetis Satu',
      roleCode: 'pegawai',
      roleCodes: ['pegawai'],
      roleName: 'Pegawai',
      branchName: 'Ponpes At Tibyan Ikhwan',
    });

    const rawStored = localStorage.getItem(REMEMBERED_CREDENTIALS_STORAGE_KEY);
    expect(rawStored).toBeTruthy();
    expect(rawStored).not.toContain(secretPass);
    expect(rawStored).toContain('AES-GCM-');

    const loaded = await listRememberedCredentials();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].identifier).toBe('pegawai.sintetis.01@example.test');
    expect(loaded[0].password).toBe(secretPass);
    expect(loaded[0].roleCode).toBe('pegawai');

    // Non-HTTPS fallback mode (without crypto.subtle) also never stores raw plaintext
    const origCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: origCrypto.getRandomValues.bind(origCrypto),
      },
    });
    try {
      await clearAllRememberedCredentials();
      const fallbackPass = 'Fallback-Rahasia-456!';
      await saveRememberedCredential({
        identifier: 'pengguna.fallback',
        password: fallbackPass,
        displayName: 'Pengguna Fallback',
        roleCode: 'admin_hr',
      });
      const fallbackRaw = localStorage.getItem(REMEMBERED_CREDENTIALS_STORAGE_KEY);
      expect(fallbackRaw).toBeTruthy();
      expect(fallbackRaw).not.toContain(fallbackPass);
      expect(fallbackRaw).toContain('OBF-v1');

      const fallbackLoaded = await listRememberedCredentials();
      expect(fallbackLoaded).toHaveLength(1);
      expect(fallbackLoaded[0].password).toBe(fallbackPass);
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: origCrypto,
      });
    }
  });

  it('drops corrupted or tampered secret payloads gracefully without throwing', async () => {
    localStorage.setItem(
      REMEMBERED_CREDENTIALS_STORAGE_KEY,
      JSON.stringify([
        {
          version: 1,
          id: 'broken@example.test',
          identifier: 'broken@example.test',
          savedAt: '2026-01-01T00:00:00.000Z',
          lastUsedAt: '2026-01-01T00:00:00.000Z',
          secret: { alg: 'AES-GCM-DEV-v1', iv: 'invalid-iv', ct: 'invalid-ct' },
        },
      ])
    );

    const loaded = await listRememberedCredentials();
    expect(loaded).toEqual([]);
    expect(localStorage.getItem(REMEMBERED_CREDENTIALS_STORAGE_KEY)).toBeNull();
  });

  it('supports remembering and restoring username & password across ALL 9 user roles and switching between saved roles', async () => {
    const loginMock = vi.fn(async (identifier: string) => {
      const matched = ALL_ROLES.find((r) => identifier.includes(r.code));
      if (!matched) throw new Error('Akun uji tidak ditemukan');
      const isGlobal = matched.code === 'super_admin' || matched.code === 'pembina_yayasan';
      const inst = DEFAULT_INSTITUTIONS[0];

      useAuthStore.setState({
        profile: {
          id: `prof-uji-${matched.code}`,
          auth_user_id: `auth-uji-${matched.code}`,
          institution_id: inst.id,
          full_name: `Pengguna Uji ${matched.name}`,
          email: `${matched.code}.uji@example.test`,
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        roles: [
          {
            id: `ra-${matched.code}`,
            profile_id: `prof-uji-${matched.code}`,
            role_id: `role-${matched.code}`,
            role_code: matched.code,
            role_name: matched.name,
            institution_id: isGlobal ? null : inst.id,
            scope_type: isGlobal ? 'global' : 'institution',
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
        assignedRoles: [
          {
            id: `ra-${matched.code}`,
            profile_id: `prof-uji-${matched.code}`,
            role_id: `role-${matched.code}`,
            role_code: matched.code,
            role_name: matched.name,
            institution_id: isGlobal ? null : inst.id,
            scope_type: isGlobal ? 'global' : 'institution',
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
        activeRoleCode: matched.code,
        activeInstitution: inst,
        isAuthenticated: true,
        isLoading: false,
        error: null,
      });
    });

    useAuthStore.setState({ login: loginMock });

    for (const roleItem of ALL_ROLES) {
      cleanup();
      render(
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div data-testid="post-login-home">Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      );

      // Verify LoginPage is mounted
      const identInput = await screen.findByLabelText(/Username atau Email Akun/i);
      const passInput = screen.getByLabelText(/^Kata Sandi$/i);
      const rememberCheckbox = screen.getByTestId('remember-credentials-checkbox') as HTMLInputElement;

      const testIdentifier =
        roleItem.code === 'pegawai' ? `username.${roleItem.code}` : `${roleItem.code}.uji@example.test`;
      const testPass = `PassUji-${roleItem.code}-2026`;

      fireEvent.change(identInput, { target: { value: testIdentifier } });
      fireEvent.change(passInput, { target: { value: testPass } });
      if (!rememberCheckbox.checked) {
        fireEvent.click(rememberCheckbox);
      }
      expect(rememberCheckbox.checked).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: /Masuk Aplikasi/i }));

      await waitFor(() => {
        expect(screen.getByTestId('post-login-home')).toBeInTheDocument();
      });
    }

    // Reopen LoginPage (simulating reload/logout): all 9 role accounts are remembered cleanly
    cleanup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    const savedPanel = await screen.findByTestId('saved-credentials-panel');
    expect(savedPanel).toBeInTheDocument();

    // Latest saved account (pegawai username) auto-filled into form including username & password
    const emailInputReloaded = screen.getByLabelText(/Username atau Email Akun/i) as HTMLInputElement;
    const passInputReloaded = screen.getByLabelText(/^Kata Sandi$/i) as HTMLInputElement;
    const rememberReloaded = screen.getByTestId('remember-credentials-checkbox') as HTMLInputElement;

    await waitFor(() => {
      expect(emailInputReloaded.value).toBe('username.pegawai');
      expect(passInputReloaded.value).toBe('PassUji-pegawai-2026');
      expect(rememberReloaded.checked).toBe(true);
    });

    // Clicking another saved role account (e.g. super_admin) fills its credentials cleanly
    fireEvent.click(screen.getByTestId('select-saved-credential-super_admin.uji@example.test'));
    expect(emailInputReloaded.value).toBe('super_admin.uji@example.test');
    expect(passInputReloaded.value).toBe('PassUji-super_admin-2026');
    expect(rememberReloaded.checked).toBe(true);

    // Arabic RTL localization verifies all role labels cleanly
    act(() => {
      useUIStore.setState({ locale: 'ar' });
    });
    expect(screen.getByText('تذكر اسم المستخدم وكلمة المرور')).toBeInTheDocument();
    expect(screen.getByText('بيانات الدخول المحفوظة')).toBeInTheDocument();
    for (const r of ALL_ROLES) {
      expect(formatRememberedRoleLabel({ roleCode: r.code }, 'ar')).toBe(r.expectedBadgeAr);
    }
  });

  it('allows pure username without email warning, does not save on failed login, removes on opt-out, and confirms clear-all', async () => {
    const failingLogin = vi.fn(async () => {
      useAuthStore.setState({ error: 'Kata sandi salah' });
      throw new Error('Kata sandi salah');
    });
    useAuthStore.setState({ login: failingLogin });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div data-testid="home-target">Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    const identInput = screen.getByLabelText(/Username atau Email Akun/i) as HTMLInputElement;
    const passInput = screen.getByLabelText(/^Kata Sandi$/i) as HTMLInputElement;
    const rememberCheckbox = screen.getByTestId('remember-credentials-checkbox') as HTMLInputElement;

    // Entering pure username without '@' and blurring must NOT trigger format email error
    fireEvent.change(identInput, { target: { value: 'pengguna.uji.007' } });
    fireEvent.blur(identInput);
    expect(screen.queryByText(/Format email belum lengkap/i)).toBeNull();

    // Failed login must NOT persist invalid credentials
    fireEvent.change(passInput, { target: { value: 'salah-123' } });
    fireEvent.click(rememberCheckbox);
    fireEvent.click(screen.getByRole('button', { name: /Masuk Aplikasi/i }));

    await waitFor(() => {
      expect(failingLogin).toHaveBeenCalledTimes(1);
    });
    expect(await listRememberedCredentials()).toHaveLength(0);

    // Now succeed login and save 2 role accounts
    await saveRememberedCredential({
      identifier: 'kepala.unit.uji@example.test',
      password: 'PasswordUnit1!',
      displayName: 'Kepala Unit Uji',
      roleCode: 'kepala_unit',
    });
    await saveRememberedCredential({
      identifier: 'admin.payroll.uji',
      password: 'PasswordPayroll2!',
      displayName: 'Admin Payroll Uji',
      roleCode: 'admin_payroll',
    });

    cleanup();
    const okLogin = vi.fn(async () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-ok',
          auth_user_id: 'auth-ok',
          institution_id: DEFAULT_INSTITUTIONS[0].id,
          full_name: 'Admin Payroll Uji',
          email: 'admin.payroll.uji@example.test',
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        roles: [
          {
            id: 'ra-pay',
            profile_id: 'prof-ok',
            role_id: 'role-pay',
            role_code: 'admin_payroll',
            role_name: 'Admin Payroll',
            institution_id: DEFAULT_INSTITUTIONS[0].id,
            scope_type: 'institution',
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
        assignedRoles: [],
        activeRoleCode: 'admin_payroll',
        isAuthenticated: true,
        error: null,
      });
    });
    useAuthStore.setState({ login: okLogin });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div data-testid="home-target">Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByTestId('saved-credentials-panel');

    // Unchecking remember credentials before login forgets that account on success
    const checkbox2 = screen.getByTestId('remember-credentials-checkbox') as HTMLInputElement;
    await waitFor(() => {
      expect(checkbox2.checked).toBe(true);
    });
    fireEvent.click(checkbox2);
    expect(checkbox2.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Masuk Aplikasi/i }));

    await waitFor(() => {
      expect(screen.getByTestId('home-target')).toBeInTheDocument();
    });

    const remaining = await listRememberedCredentials();
    expect(remaining.map((r) => r.identifier)).toEqual(['kepala.unit.uji@example.test']);

    // Multi-role formatting check
    expect(
      formatRememberedRoleLabel({ roleCode: 'super_admin', roleCodes: ['super_admin', 'pegawai'] }, 'id')
    ).toBe('Super Admin • Pegawai');

    // Re-add second account to verify UI individual forget button & 2-step Clear All confirmation
    await saveRememberedCredential({
      identifier: 'recruiter.uji@example.test',
      password: 'PasswordRecruiter3!',
      displayName: 'Recruiter Uji',
      roleCode: 'recruiter',
    });

    cleanup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    // Clicking '×' on currently auto-filled recruiter account removes it & clears form inputs
    const removeRecruiterBtn = await screen.findByTestId(
      'remove-saved-credential-recruiter.uji@example.test'
    );
    fireEvent.click(removeRecruiterBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('saved-credential-item-recruiter.uji@example.test')).toBeNull();
      expect((screen.getByLabelText(/Username atau Email Akun/i) as HTMLInputElement).value).toBe('');
      expect((screen.getByLabelText(/^Kata Sandi$/i) as HTMLInputElement).value).toBe('');
      expect(screen.getByTestId('saved-credentials-status')).toBeInTheDocument();
    });

    // Re-add recruiter & test 2-step Clear All confirmation
    await saveRememberedCredential({
      identifier: 'recruiter.uji@example.test',
      password: 'PasswordRecruiter3!',
      displayName: 'Recruiter Uji',
      roleCode: 'recruiter',
    });

    cleanup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    await screen.findByTestId('clear-all-credentials-btn');
    fireEvent.click(screen.getByTestId('clear-all-credentials-btn'));
    expect(screen.getByTestId('confirm-clear-all-credentials')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-clear-all-credentials'));

    await waitFor(() => {
      expect(screen.queryByTestId('saved-credentials-panel')).toBeNull();
    });
    expect(await listRememberedCredentials()).toHaveLength(0);

    // removeRememberedCredential API helper direct check
    await saveRememberedCredential({
      identifier: 'pembina.uji@example.test',
      password: 'PasswordPembina4!',
      roleCode: 'pembina_yayasan',
    });
    const afterRemove = await removeRememberedCredential('pembina.uji@example.test');
    expect(afterRemove).toHaveLength(0);
  });
});
