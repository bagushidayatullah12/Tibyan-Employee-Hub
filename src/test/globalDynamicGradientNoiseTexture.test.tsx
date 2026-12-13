import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDevPrayerSimulatorStore } from '@/stores/useDevPrayerSimulatorStore';
import { useUIStore } from '@/stores/useUIStore';
import type { DashboardKind, RoleCode } from '@/types/auth';
import {
  getPrayerTimeVisualTheme,
  getRepresentativeDateForPhase,
  type SolarPrayerPhaseId,
} from '@/utils/prayerTimes';

function getDemoUser(roleCode: RoleCode) {
  const found = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!found) {
    throw new Error(`Demo user not found: ${roleCode}`);
  }
  return found;
}

function assertSubtleNoiseOnly(container: HTMLElement, label: string) {
  const noiseLayer = within(container).getByTestId('sidebar-ornament-layer');
  expect(noiseLayer, `${label}: data-ornament-style`).toHaveAttribute(
    'data-ornament-style',
    'subtle-noise-grain'
  );
  expect(noiseLayer, `${label}: data-noise-texture`).toHaveAttribute(
    'data-noise-texture',
    'subtle-monochromatic-grain'
  );
  const turbulence = noiseLayer.querySelector('feTurbulence[type="fractalNoise"]');
  expect(turbulence, `${label}: feTurbulence`).toBeInTheDocument();
  expect(turbulence, `${label}: fine Nusuk grain frequency`).toHaveAttribute(
    'baseFrequency',
    '1.45'
  );
  expect(noiseLayer.querySelector('feColorMatrix'), `${label}: feColorMatrix`).toBeInTheDocument();
  expect(
    noiseLayer.querySelector('feComponentTransfer'),
    `${label}: feComponentTransfer`
  ).toBeInTheDocument();
  expect(
    noiseLayer.querySelector('feFuncA[type="table"]'),
    `${label}: feFuncA[type="table"]`
  ).toBeInTheDocument();
  expect(noiseLayer.style.mixBlendMode, `${label}: mixBlendMode`).toBe('normal');
  expect(noiseLayer.style.backgroundImage, `${label}: no double-stacked CSS noise`).toBe('');
  const layerOpacity = parseFloat(noiseLayer.style.opacity);
  expect(layerOpacity, `${label}: calibrated Nusuk opacity >= 0.7`).toBeGreaterThanOrEqual(0.7);
  expect(layerOpacity, `${label}: calibrated Nusuk opacity <= 0.85`).toBeLessThanOrEqual(0.85);
  const noiseSvg = noiseLayer.querySelector('svg');
  expect(noiseSvg, `${label}: svg child`).toBeInTheDocument();
  expect(noiseSvg?.getAttribute('class') || '', `${label}: no double-attenuated opacity-[0.14]`).not.toContain(
    'opacity-[0.14]'
  );
  expect(noiseLayer.querySelector('pattern'), `${label}: no SVG pattern`).toBeNull();
  expect(noiseLayer.querySelector('polygon'), `${label}: no SVG polygon`).toBeNull();
  expect(noiseLayer.querySelector('circle'), `${label}: no SVG circle`).toBeNull();
  expect(noiseLayer.querySelector('path'), `${label}: no SVG path`).toBeNull();
}

const ALL_ROLE_PORTALS: Array<{
  roleCode: RoleCode;
  shellKind: 'admin' | 'employee';
  portalKind: DashboardKind;
}> = [
  { roleCode: 'super_admin', shellKind: 'admin', portalKind: 'super_admin' },
  { roleCode: 'pembina_yayasan', shellKind: 'admin', portalKind: 'pembina' },
  { roleCode: 'admin_hr', shellKind: 'admin', portalKind: 'hr' },
  { roleCode: 'admin_payroll', shellKind: 'admin', portalKind: 'payroll' },
  { roleCode: 'pimpinan_pesantren', shellKind: 'admin', portalKind: 'leader' },
  { roleCode: 'kepala_divisi', shellKind: 'admin', portalKind: 'leader' },
  { roleCode: 'kepala_unit', shellKind: 'admin', portalKind: 'unit' },
  { roleCode: 'recruiter', shellKind: 'admin', portalKind: 'recruiter' },
  { roleCode: 'pegawai', shellKind: 'employee', portalKind: 'employee' },
];

const PRAYER_PHASES_TO_VERIFY: SolarPrayerPhaseId[] = [
  'tengah_malam',
  'subuh',
  'syuruq',
  'dhuha',
  'dzuhur',
  'ashar',
  'menjelang_maghrib',
  'isya',
];

describe('Global Dynamic Gradient + Subtle Noise Texture Across All Portals & Roles', () => {
  const originalInnerWidth = window.innerWidth;
  const baseDate = new Date(2026, 10, 12, 12, 0, 0);

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.classList.remove('dark');
    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
      activeViewMode: 'admin',
    });
    useDevPrayerSimulatorStore.getState().resetToLiveTime();
  });

  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove('dark');
    useDevPrayerSimulatorStore.getState().resetToLiveTime();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  it('keeps 1:1 calm Dynamic Gradient parity between Hero Banner and Desktop/Mobile navigation surfaces across all prayer phases & light/dark modes', () => {
    for (const phaseId of PRAYER_PHASES_TO_VERIFY) {
      const refDate = getRepresentativeDateForPhase(phaseId, baseDate);
      const theme = getPrayerTimeVisualTheme(refDate);

      expect(theme.sidebarBgLight, `${phaseId} light parity`).toBe(theme.heroBgLight);
      expect(theme.sidebarBgDark, `${phaseId} dark parity`).toBe(theme.heroBgDark);
    }
  });

  it('excludes geometric star/girih patterns from src/index.css and SidebarOrnamentLayer and uses subtle monochromatic fractalNoise grain', () => {
    const rootDir = path.resolve(__dirname, '../../');
    const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf-8');
    const ornamentSource = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/SidebarOrnamentLayer.tsx'),
      'utf-8'
    );

    expect(indexCss).toContain('--nx-noise-svg:');
    expect(indexCss).toContain('feTurbulence');
    expect(indexCss).toContain('feComponentTransfer');
    expect(indexCss).toContain('mix-blend-mode: normal');
    expect(indexCss).toContain('.nx-hero[data-has-noise-layer="true"]::before');
    expect(indexCss).not.toContain("<polygon points='32,4 39,25");
    expect(indexCss).not.toContain('middle-east-girih');

    expect(ornamentSource).not.toContain('middle-east-girih');
    expect(ornamentSource).not.toContain('<pattern');
    expect(ornamentSource).not.toContain('<polygon');
    expect(ornamentSource).not.toContain('opacity-[0.14]');
    expect(ornamentSource).toContain('feComponentTransfer');
    expect(ornamentSource).toContain('subtle-noise-grain');
    expect(ornamentSource).toContain('subtle-monochromatic-grain');
  });

  it('applies identical active Hero Dynamic Gradient + Subtle Noise Texture to Desktop Sidebar, Mobile Bottom Navbar, and Hero Banner across all 9 roles and 8 portal kinds', () => {
    const refDate = getRepresentativeDateForPhase('dhuha', baseDate);
    const activeTheme = getPrayerTimeVisualTheme(refDate);
    const expectedGradient = activeTheme.heroBgLight;

    act(() => {
      useDevPrayerSimulatorStore.getState().setSimulatedDate(refDate);
    });

    for (const { roleCode, shellKind, portalKind } of ALL_ROLE_PORTALS) {
      const user = getDemoUser(roleCode);
      act(() => {
        useAuthStore.setState({
          profile: user.profile,
          roles: user.roles,
          assignedRoles: user.roles,
          activeRoleCode: user.roleCode,
          activeInstitution: DEMO_INSTITUTIONS[0],
          institutions: DEMO_INSTITUTIONS,
          shellKind,
          primaryDashboard: portalKind,
          isAuthenticated: true,
        });
      });

      // Desktop render: Hero Banner + Desktop Sidebar
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1280,
      });

      const ShellComponent = shellKind === 'employee' ? EmployeeShell : AdminShell;
      const desktopRender = render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<ShellComponent />}>
              <Route path="/" element={<HeroHeader portalKind={portalKind} referenceDate={refDate} />} />
            </Route>
          </Routes>
        </MemoryRouter>
      );

      const sidebar = screen.getByTestId(
        shellKind === 'employee' ? 'employee-sidebar' : 'admin-sidebar'
      );
      const desktopHero = screen.getByTestId('employee-hero-header');

      expect(sidebar, `${roleCode} desktop sidebar phase`).toHaveAttribute('data-prayer-phase', 'dhuha');
      expect(desktopHero, `${roleCode} desktop hero phase`).toHaveAttribute('data-prayer-phase', 'dhuha');
      expect(sidebar.style.getPropertyValue('--nx-sidebar-bg')).toBe(expectedGradient);
      expect(sidebar.style.getPropertyValue('--nx-hero-bg')).toBe(expectedGradient);
      expect(desktopHero.style.getPropertyValue('--nx-hero-bg')).toBe(expectedGradient);
      expect(sidebar.style.backgroundImage).toBeTruthy();

      assertSubtleNoiseOnly(sidebar, `${roleCode} desktop sidebar`);
      assertSubtleNoiseOnly(desktopHero, `${roleCode} desktop hero`);
      desktopRender.unmount();
      cleanup();

      // Mobile render: Hero Banner (default + compact bar) + Mobile Bottom Navbar
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 390,
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<ShellComponent />}>
              <Route
                path="/"
                element={<HeroHeader variant="mobile" portalKind={portalKind} referenceDate={refDate} />}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      );

      const bottomNav = screen.getByTestId(
        shellKind === 'employee' ? 'employee-bottom-nav' : 'admin-bottom-nav'
      );
      const mobileCompactBar = screen.getByTestId('hero-compact-bar');
      const mobileHeroSection = screen.getByTestId('employee-hero-header').querySelector('section.nx-hero') as HTMLElement;

      expect(bottomNav, `${roleCode} bottom nav phase`).toHaveAttribute('data-prayer-phase', 'dhuha');
      expect(bottomNav.style.getPropertyValue('--nx-hero-bg')).toBe(expectedGradient);
      expect(bottomNav.style.getPropertyValue('--nx-sidebar-bg')).toBe(expectedGradient);
      expect(bottomNav.style.backgroundImage).toBeTruthy();
      expect(mobileHeroSection.style.getPropertyValue('--nx-hero-bg')).toBe(expectedGradient);

      assertSubtleNoiseOnly(bottomNav, `${roleCode} bottom nav`);
      assertSubtleNoiseOnly(mobileCompactBar, `${roleCode} mobile compact bar`);
      assertSubtleNoiseOnly(mobileHeroSection, `${roleCode} mobile main hero`);

      cleanup();
    }
  });

  it('dynamically updates Hero Banner, Desktop Sidebar, and Mobile Bottom Navbar together when time phase or dark mode changes', () => {
    const hrUser = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.setState({
        profile: hrUser.profile,
        roles: hrUser.roles,
        assignedRoles: hrUser.roles,
        activeRoleCode: hrUser.roleCode,
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'admin',
        primaryDashboard: 'hr',
        isAuthenticated: true,
      });
    });

    const subuhDate = getRepresentativeDateForPhase('subuh', baseDate);
    const asharDate = getRepresentativeDateForPhase('ashar', baseDate);
    const subuhTheme = getPrayerTimeVisualTheme(subuhDate);
    const asharTheme = getPrayerTimeVisualTheme(asharDate);

    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });

    act(() => {
      useDevPrayerSimulatorStore.getState().setSimulatedDate(subuhDate);
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AdminShell />}>
            <Route path="/" element={<HeroHeader portalKind="hr" />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const sidebar = screen.getByTestId('admin-sidebar');
    const hero = screen.getByTestId('employee-hero-header');
    const bottomNav = screen.getByTestId('admin-bottom-nav');

    expect(sidebar.style.getPropertyValue('--nx-sidebar-bg')).toBe(subuhTheme.heroBgLight);
    expect(hero.style.getPropertyValue('--nx-hero-bg')).toBe(subuhTheme.heroBgLight);
    expect(bottomNav.style.getPropertyValue('--nx-hero-bg')).toBe(subuhTheme.heroBgLight);

    // Transition to Ashar
    act(() => {
      useDevPrayerSimulatorStore.getState().setSimulatedDate(asharDate);
    });

    expect(sidebar).toHaveAttribute('data-prayer-phase', 'ashar');
    expect(hero).toHaveAttribute('data-prayer-phase', 'ashar');
    expect(bottomNav).toHaveAttribute('data-prayer-phase', 'ashar');
    expect(sidebar.style.getPropertyValue('--nx-sidebar-bg')).toBe(asharTheme.heroBgLight);
    expect(hero.style.getPropertyValue('--nx-hero-bg')).toBe(asharTheme.heroBgLight);
    expect(bottomNav.style.getPropertyValue('--nx-hero-bg')).toBe(asharTheme.heroBgLight);

    // Transition to Dark mode
    act(() => {
      document.documentElement.classList.add('dark');
      useUIStore.setState({ theme: 'dark' });
    });

    expect(sidebar.style.getPropertyValue('--nx-sidebar-bg')).toBe(asharTheme.heroBgDark);
    expect(hero.style.getPropertyValue('--nx-hero-bg')).toBe(asharTheme.heroBgDark);
    expect(bottomNav.style.getPropertyValue('--nx-hero-bg')).toBe(asharTheme.heroBgDark);
  });
});
