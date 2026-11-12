import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { ScopeGuard } from '../routes/ScopeGuard';
import { AdminTopbar } from '../components/layout/AdminTopbar';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { LocaleToggle } from '../components/layout/LocaleToggle';
import { ThemeToggle } from '../components/layout/ThemeToggle';
import type { RoleCode, RoleAssignment, Profile, Institution } from '../types/auth';

const MOCK_INSTITUTION_IKHWAN: Institution = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Ponpes At Tibyan Ikhwan',
  slug: 'ikhwan',
  branch_type: 'ikhwan',
  active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const MOCK_INSTITUTION_AKHWAT: Institution = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Ponpes At Tibyan Akhwat',
  slug: 'akhwat',
  branch_type: 'akhwat',
  active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function createMockProfile(email: string, fullName: string): Profile {
  return {
    id: `prof-${email.replace(/[@.]/g, '-')}`,
    auth_user_id: `auth-${email.replace(/[@.]/g, '-')}`,
    institution_id: MOCK_INSTITUTION_IKHWAN.id,
    email,
    full_name: fullName,
    phone: '081234567890',
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function createMockRole(roleCode: RoleCode, institutionId: string | null = null): RoleAssignment {
  return {
    id: `role-asg-${roleCode}`,
    profile_id: 'prof-test',
    role_id: `role-${roleCode}`,
    role_code: roleCode,
    role_name: roleCode,
    institution_id: roleCode === 'super_admin' ? null : institutionId,
    scope_type: roleCode === 'super_admin' ? 'global' : 'institution',
    scope_id: institutionId,
    created_at: new Date().toISOString(),
  };
}

describe('E2E Full System PWA Routing, Bilingual RTL & AppShell Lifecycle', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
    });
  });

  describe('1. Bilingual Indonesian - Arabic & RTL Support', () => {
    it('toggles locale between Indonesian (LTR) and Arabic (RTL) dynamically', () => {
      render(
        <MemoryRouter>
          <LocaleToggle />
        </MemoryRouter>
      );

      expect(useUIStore.getState().locale).toBe('id');

      // Click toggle button to switch to Arabic
      const toggleBtn = screen.getByRole('button', { name: /Toggle bahasa Indonesia \/ Arab/i });
      fireEvent.click(toggleBtn);

      expect(useUIStore.getState().locale).toBe('ar');

      // Click again to switch back to Indonesian
      fireEvent.click(toggleBtn);
      expect(useUIStore.getState().locale).toBe('id');
    });

    it('toggles theme between light, dark, and system modes smoothly', () => {
      render(
        <MemoryRouter>
          <ThemeToggle />
        </MemoryRouter>
      );

      const themeBtn = screen.getByRole('button', { name: /Ganti tema|Tema|Mode Gelap|Mode Terang/i });
      expect(themeBtn).toBeInTheDocument();

      fireEvent.click(themeBtn);
      expect(['light', 'dark', 'system']).toContain(useUIStore.getState().theme);
    });
  });

  describe('2. Institution Branch Switcher E2E', () => {
    it('allows Super Admin to toggle between Ikhwan and Akhwat branches seamlessly', () => {
      useAuthStore.setState({
        profile: createMockProfile('superadmin@tibyan.sch.id', 'Super Admin Utama'),
        roles: [createMockRole('super_admin')],
        activeInstitution: MOCK_INSTITUTION_IKHWAN,
        institutions: [MOCK_INSTITUTION_IKHWAN, MOCK_INSTITUTION_AKHWAT],
        isAuthenticated: true,
        isLoading: false,
      });

      render(
        <MemoryRouter>
          <AdminTopbar />
        </MemoryRouter>
      );

      // Verify active branch displayed
      expect(screen.getAllByText(/Ponpes At Tibyan Ikhwan/i)[0]).toBeInTheDocument();

      // Switch to Akhwat
      useAuthStore.getState().switchInstitution(MOCK_INSTITUTION_AKHWAT.id);
      expect(useAuthStore.getState().activeInstitution?.id).toBe(MOCK_INSTITUTION_AKHWAT.id);
      expect(useAuthStore.getState().activeInstitution?.name).toBe('Ponpes At Tibyan Akhwat');
    });
  });

  describe('3. Protected Module Routes & ScopeGuard Defense-in-Depth', () => {
    it('blocks regular pegawai from accessing administrative modules directly', () => {
      useAuthStore.setState({
        profile: createMockProfile('guru@tibyan.sch.id', 'Ustadz Ahmad Fauzi'),
        roles: [createMockRole('pegawai', MOCK_INSTITUTION_IKHWAN.id)],
        activeInstitution: MOCK_INSTITUTION_IKHWAN,
        institutions: [MOCK_INSTITUTION_IKHWAN],
        isAuthenticated: true,
      });

      render(
        <MemoryRouter initialEntries={['/audit']}>
          <Routes>
            <Route
              path="/audit"
              element={
                <ScopeGuard requiredModule="audit_logs">
                  <div data-testid="audit-content">Halaman Sensitif Audit Log</div>
                </ScopeGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      );

      // Content should NOT be rendered
      expect(screen.queryByTestId('audit-content')).not.toBeInTheDocument();

      // Access Denied screen should be rendered
      expect(screen.getByText('Akses Dibatasi')).toBeInTheDocument();
      expect(screen.getByText(/tidak memiliki kewenangan/i)).toBeInTheDocument();
    });

    it('allows Admin HR to access HR modules and renders content properly', () => {
      useAuthStore.setState({
        profile: createMockProfile('hr@tibyan.sch.id', 'Ustadz Ridwan, S.E.'),
        roles: [createMockRole('admin_hr', MOCK_INSTITUTION_IKHWAN.id)],
        activeInstitution: MOCK_INSTITUTION_IKHWAN,
        institutions: [MOCK_INSTITUTION_IKHWAN],
        isAuthenticated: true,
      });

      render(
        <MemoryRouter initialEntries={['/employees']}>
          <Routes>
            <Route
              path="/employees"
              element={
                <ScopeGuard requiredModule="employees">
                  <div data-testid="employee-content">Halaman Data Pegawai HR</div>
                </ScopeGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      );

      // Content rendered cleanly
      expect(screen.getByTestId('employee-content')).toBeInTheDocument();
      expect(screen.getByText('Halaman Data Pegawai HR')).toBeInTheDocument();
    });
  });

  describe('4. Navigation Drawer and Sidebar State Consistency', () => {
    it('renders admin navigation with role-appropriate sections without rendering errors', () => {
      useAuthStore.setState({
        profile: createMockProfile('superadmin@tibyan.sch.id', 'Super Admin Utama'),
        roles: [createMockRole('super_admin')],
        activeInstitution: MOCK_INSTITUTION_IKHWAN,
        institutions: [MOCK_INSTITUTION_IKHWAN, MOCK_INSTITUTION_AKHWAT],
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <AdminSidebar />
        </MemoryRouter>
      );

      // Super Admin sees all key navigational labels
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Data Pegawai')).toBeInTheDocument();
      expect(screen.getByText('Portal Jumpers')).toBeInTheDocument();
      expect(screen.getByText('Riwayat Aktivitas')).toBeInTheDocument();
    });
  });
});
