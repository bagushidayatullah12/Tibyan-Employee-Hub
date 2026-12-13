import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  AppAuthLoader,
  CardSkeleton,
  PageLoadingSkeleton,
  SectionLoadingState,
  Skeleton,
  TableRowSkeleton,
} from '@/components/feedback/LoadingSkeleton';
import { DashboardSkeleton } from '@/components/dashboard/common/DashboardStateWidgets';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { AdminDocumentsPage } from '@/pages/admin/AdminDocumentsPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { documentService } from '@/modules/documents/documentService';
import { authService } from '@/modules/auth/authService';
import { DEFAULT_INSTITUTIONS, useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    from: vi.fn(),
  },
  isSupabaseConfigured: vi.fn(() => false),
}));

const syntheticProfile = {
  id: 'usr-test-skeleton-001',
  auth_user_id: 'auth-test-skeleton-001',
  institution_id: '11111111-1111-1111-1111-111111111111',
  full_name: 'Petugas Uji Sistem HR',
  email: 'hr-test@tibyan-sandbox.local',
  status: 'active' as const,
  preferred_language: 'id' as const,
  preferred_theme: 'system' as const,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const syntheticRole = {
  id: 'ra-test-hr-001',
  profile_id: 'usr-test-skeleton-001',
  role_id: 'r-hr',
  role_code: 'admin_hr' as const,
  role_name: 'Admin HR',
  institution_id: '11111111-1111-1111-1111-111111111111',
  scope_type: 'institution' as const,
  created_at: '2026-01-01T00:00:00.000Z',
};

describe('Branded Auth Loader Scope vs In-App Loading Skeletons', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUIStore.setState({ locale: 'id', theme: 'light' });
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
      authTransition: 'idle',
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders branded TibyanOrbitalCrest loader ONLY during hard-refresh/reset boot, login, and logout transitions', () => {
    // 1. Hard refresh / initial auth bootstrap via ProtectedRoute
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: true,
      authTransition: 'idle',
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <div data-testid="protected-content">Konten Portal</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<div data-testid="login-screen">Login</div>} />
        </Routes>
      </MemoryRouter>
    );

    const bootLoader = screen.getByTestId('app-auth-loader');
    expect(bootLoader).toBeInTheDocument();
    expect(bootLoader.querySelector('.nx-loading-logo-pulse')).toBeInTheDocument();
    expect(bootLoader.querySelector('[data-testid="loading-dots"]')).toBeInTheDocument();
    expect(bootLoader.querySelectorAll('.nx-loading-dot')).toHaveLength(3);
    expect(bootLoader.querySelector('img[src="/tibyan-icon.svg"]')).toBeInTheDocument();
    expect(bootLoader.querySelector('[data-testid="loading-brand-title"]')).toHaveTextContent(
      'Tibyan Employee Hub'
    );
    expect(screen.queryByTestId('protected-content')).toBeNull();

    // 2. Logout transition while ProtectedRoute is mounted
    act(() => {
      useAuthStore.setState({
        isAuthenticated: false,
        isLoading: false,
        authTransition: 'logging_out',
      });
    });
    rerender(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <div data-testid="protected-content">Konten Portal</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<div data-testid="login-screen">Login</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByTestId('app-auth-loader')).toBeInTheDocument();

    // 3. Authenticated & idle -> shows app content without branded auth loader
    act(() => {
      useAuthStore.setState({
        profile: syntheticProfile,
        roles: [syntheticRole],
        isAuthenticated: true,
        isLoading: false,
        authTransition: 'idle',
      });
    });
    rerender(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <div data-testid="protected-content">Konten Portal</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<div data-testid="login-screen">Login</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    expect(screen.queryByTestId('app-auth-loader')).toBeNull();
  });

  it('displays branded AppAuthLoader overlay on LoginPage when logging in and tracks authTransition in store', async () => {
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: true,
      authTransition: 'logging_in',
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    const loginOverlay = screen.getByTestId('app-auth-loader');
    expect(loginOverlay).toBeInTheDocument();
    expect(loginOverlay.querySelector('.nx-loading-logo-pulse')).toBeInTheDocument();
    expect(loginOverlay.querySelector('[data-testid="loading-dots"]')).toBeInTheDocument();
    expect(loginOverlay.querySelector('img[src="/tibyan-icon.svg"]')).toBeInTheDocument();
    expect(loginOverlay.querySelector('[data-testid="loading-brand-title"]')).toHaveTextContent(
      'Tibyan Employee Hub'
    );

    // Verify logout() toggles authTransition: 'logging_out' while awaiting async signOut and resets to 'idle'
    cleanup();
    let resolveSignOut: (() => void) | undefined;
    vi.spyOn(authService, 'logAudit').mockResolvedValue(undefined);
    const signOutSpy = vi.spyOn(authService, 'signOut').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSignOut = resolve;
        })
    );

    act(() => {
      useAuthStore.setState({
        profile: syntheticProfile,
        roles: [syntheticRole],
        isAuthenticated: true,
        isLoading: false,
        authTransition: 'idle',
      });
    });

    const logoutPromise = useAuthStore.getState().logout();
    // Immediately enters 'logging_out' before async shutdown completes
    expect(useAuthStore.getState().authTransition).toBe('logging_out');

    // Wait until logout reaches authService.signOut so resolveSignOut is initialized
    await vi.waitFor(() => {
      expect(signOutSpy).toHaveBeenCalledTimes(1);
    });
    expect(useAuthStore.getState().authTransition).toBe('logging_out');

    resolveSignOut?.();
    await logoutPromise;

    expect(useAuthStore.getState().authTransition).toBe('idle');
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('renders loading skeletons (NEVER branded logo crest) in AdminDocumentsPage and all in-app skeleton components', async () => {
    useAuthStore.setState({
      profile: syntheticProfile,
      roles: [syntheticRole],
      isAuthenticated: true,
      isLoading: false,
      authTransition: 'idle',
    });

    // Keep documentService.getDocuments pending so AdminDocumentsPage stays in loading state
    vi.spyOn(documentService, 'getDocuments').mockImplementation(
      () => new Promise(() => {})
    );

    render(
      <MemoryRouter>
        <AdminDocumentsPage />
      </MemoryRouter>
    );

    const sectionSkeleton = await screen.findByTestId('section-loading-skeleton');
    expect(sectionSkeleton).toHaveAttribute('aria-busy', 'true');
    expect(sectionSkeleton.querySelectorAll('.nx-skeleton-shimmer').length).toBeGreaterThan(0);
    expect(sectionSkeleton.querySelector('.nx-loading-logo-pulse')).toBeNull();
    expect(sectionSkeleton.querySelector('[data-testid="loading-dots"]')).toBeNull();
    expect(sectionSkeleton.querySelector('img[src="/tibyan-icon.svg"]')).toBeNull();
    expect(screen.queryByTestId('loading-brand-title')).toBeNull();
    expect(screen.queryByText('Tibyan Employee Hub')).toBeNull();

    cleanup();

    // Check every in-app skeleton primitive directly
    const { container } = render(
      <div>
        <Skeleton className="h-4 w-24" />
        <CardSkeleton />
        <PageLoadingSkeleton />
        <SectionLoadingState label="Memuat konten..." />
        <DashboardSkeleton count={4} />
        <DashboardSkeleton count={2} />
        <table>
          <tbody>
            <TableRowSkeleton columns={6} rows={3} label="Memuat baris tabel..." />
          </tbody>
        </table>
      </div>
    );

    expect(container.querySelectorAll('.nx-skeleton-shimmer').length).toBeGreaterThan(10);
    expect(container.querySelector('.nx-loading-logo-pulse')).toBeNull();
    expect(container.querySelector('[data-testid="loading-dots"]')).toBeNull();
    expect(container.querySelector('img[src="/tibyan-icon.svg"]')).toBeNull();
    expect(screen.queryByTestId('loading-brand-title')).toBeNull();
    expect(screen.queryByText('Tibyan Employee Hub')).toBeNull();
    expect(screen.getByTestId('table-row-skeleton')).toBeInTheDocument();
    expect(AppAuthLoader).toBeDefined();
  });

  it('enforces static codebase boundary: TibyanOrbitalCrest & AppAuthLoader are never imported or rendered inside feature pages or dashboard modules', () => {
    const rootDir = path.resolve(__dirname, '../../');
    const allowedOrbitalOrAuthLoaderFiles = new Set([
      'src/components/feedback/LoadingSkeleton.tsx',
      'src/components/feedback/index.ts',
      'src/routes/ProtectedRoute.tsx',
      'src/routes/index.tsx',
      'src/components/layout/AppShell.tsx',
      'src/pages/auth/LoginPage.tsx',
      'src/App.tsx',
    ]);

    const walkFiles = (dir: string, acc: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'test' || entry.name === 'node_modules') continue;
          walkFiles(full, acc);
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          acc.push(path.relative(rootDir, full).replace(/\\/g, '/'));
        }
      }
      return acc;
    };

    const srcFiles = walkFiles(path.join(rootDir, 'src'));
    const offenders: string[] = [];

    for (const rel of srcFiles) {
      if (allowedOrbitalOrAuthLoaderFiles.has(rel)) continue;
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf-8');
      if (content.includes('TibyanOrbitalCrest') || content.includes('AppAuthLoader')) {
        offenders.push(rel);
      }
    }

    expect(offenders).toEqual([]);
  });
});
