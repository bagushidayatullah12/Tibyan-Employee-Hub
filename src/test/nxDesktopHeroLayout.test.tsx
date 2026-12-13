import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { Users, CalendarClock, FileBadge, FileText } from 'lucide-react';

describe('Desktop Hero Banner — Precision & Proportions', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.classList.remove('dark');

    const admin = DEMO_USERS.find((u) => u.roleCode === 'admin_hr')!;
    useAuthStore.setState({
      profile: admin.profile,
      roles: admin.roles,
      assignedRoles: admin.roles,
      activeRoleCode: admin.roleCode,
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'admin',
      primaryDashboard: 'hr',
      isAuthenticated: true,
      isDemoSession: false,
      isLoading: false,
    });

    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      activeViewMode: 'admin',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders desktop hero with proportional dual cards and quick actions', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="desktop"
          portalKind="hr"
          roleTitleId="Admin HR Hub"
          customStatusPrimary={<>Aktif <strong className="font-semibold nx-tabular">117 pegawai</strong></>}
          customStatusSub="0 cuti • 0 dokumen menunggu verifikasi"
          customQuickActions={[
            { id: 'emp', path: '/employees', labelId: 'Data Pegawai', labelAr: 'بيانات الموظفين', icon: Users },
            { id: 'leave', path: '/leave', labelId: 'Approval Cuti', labelAr: 'اعتماد الإجازات', icon: CalendarClock },
            { id: 'contracts', path: '/contracts', labelId: 'Kontrak & SK', labelAr: 'العقود والقرارات', icon: FileBadge },
            { id: 'docs', path: '/documents', labelId: 'Dokumen', labelAr: 'الوثائق', icon: FileText },
          ]}
        />
      </MemoryRouter>
    );

    // Verify main desktop hero exists
    const hero = screen.getByTestId('employee-hero-header');
    expect(hero).toBeInTheDocument();

    // Verify desktop status widget is omitted (redundant with KPI cards below) and prayer widget is elongated
    expect(screen.queryByTestId('hero-default-widget')).not.toBeInTheDocument();

    // Verify Prayer Widget is rendered elongated with full width, clean heading without redundant phase badge, and Kiblat label
    const prayerWidget = screen.getByTestId('hero-prayer-widget');
    expect(prayerWidget).toBeInTheDocument();
    expect(prayerWidget.className).toContain('w-full');
    expect(prayerWidget).toHaveTextContent(/WIB/i);
    expect(screen.queryByTestId('hero-prayer-phase-badge')).not.toBeInTheDocument();
    expect(prayerWidget).toHaveTextContent(/Arah Kiblat 293° BBL/i);

    // Verify minimalist countdown timer (jam | menit | detik) is rendered with pipe delimiters
    const countdownTimer = screen.getByTestId('hero-prayer-countdown-timer');
    expect(countdownTimer).toBeInTheDocument();
    expect(countdownTimer).toHaveTextContent(/\|/);
    expect(countdownTimer.querySelector('[dir="ltr"]')).toBeInTheDocument();

    // Verify quick actions are present and styled with white circular shade and theme foreground icon
    const quickActions = screen.getByTestId('hero-quick-actions');
    expect(quickActions).toBeInTheDocument();
    expect(screen.getByText('Data Pegawai')).toBeInTheDocument();
    expect(screen.getByText('Approval Cuti')).toBeInTheDocument();
    expect(screen.getByText('Kontrak & SK')).toBeInTheDocument();
    expect(screen.getByText('Dokumen')).toBeInTheDocument();

    const actionContainers = quickActions.querySelectorAll('.rounded-full');
    expect(actionContainers.length).toBe(4);
    actionContainers.forEach((container) => {
      expect(container.className).toContain('rounded-full');
      expect(container.className).toContain('bg-[var(--nx-prayer-emblem-bg,#ffffff)]');
      expect(container.className).toContain('text-[var(--nx-prayer-emblem-fg,#0f4c2a)]');
      expect(container.className).toContain('shadow-sm');
    });

    // Verify header metadata row
    expect(screen.getByText('Admin HR Hub')).toBeInTheDocument();
    expect(screen.getByTestId('hero-hijri-badge')).toBeInTheDocument();

    // Verify topbar Pusat Laporan and prayer trigger have zero frosted/stabilo shade background
    const reportsBtn = screen.getByRole('button', { name: 'Pusat Laporan' });
    expect(reportsBtn.className).toContain('bg-transparent');
    expect(reportsBtn.className).not.toContain('bg-[var(--nx-hero-glass)]');
    expect(reportsBtn.className).not.toContain('border-white/25');

    const prayerTrigger = screen.getByTestId('hero-prayer-trigger');
    expect(prayerTrigger.className).toContain('bg-transparent');
    expect(prayerTrigger.className).not.toContain('nx-prayer-banner');
    expect(prayerTrigger.className).not.toContain('border-[var(--nx-prayer-banner-border)]');
  });

  it('preserves mobile hero layout when variant="mobile"', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          portalKind="hr"
          roleTitleId="Admin HR Hub"
          customStatusPrimary={<>Aktif <strong className="font-semibold nx-tabular">117 pegawai</strong></>}
          customStatusSub="0 cuti • 0 dokumen menunggu verifikasi"
          customQuickActions={[
            { id: 'emp', path: '/employees', labelId: 'Data Pegawai', labelAr: 'بيانات الموظفين', icon: Users },
            { id: 'leave', path: '/leave', labelId: 'Approval Cuti', labelAr: 'اعتماد الإجازات', icon: CalendarClock },
          ]}
        />
      </MemoryRouter>
    );

    // Mobile layout has bottom drag handle pill, omits redundant status widget for admin, and omits inline Kiblat chip on prayer widget
    expect(screen.getByTestId('employee-hero-header')).toBeInTheDocument();
    expect(screen.queryByTestId('hero-default-widget')).not.toBeInTheDocument();
    const mobilePrayerWidget = screen.getByTestId('hero-prayer-widget');
    expect(mobilePrayerWidget).toBeInTheDocument();
    expect(mobilePrayerWidget).not.toHaveTextContent(/Kiblat/i);
    expect(mobilePrayerWidget).not.toHaveTextContent(/القبلة/);
    expect(mobilePrayerWidget.querySelector('svg.lucide-compass')).toBeNull();
    const quickActions = screen.getByTestId('hero-quick-actions');
    expect(quickActions).toBeInTheDocument();

    const actionContainers = quickActions.querySelectorAll('.rounded-full');
    expect(actionContainers.length).toBe(2);
    actionContainers.forEach((container) => {
      expect(container.className).toContain('rounded-full');
      expect(container.className).toContain('bg-[var(--nx-prayer-emblem-bg,#ffffff)]');
      expect(container.className).toContain('text-[var(--nx-prayer-emblem-fg,#0f4c2a)]');
      expect(container.className).toContain('shadow-sm');
    });
  });

  it('omits inline Kiblat chip in mobile prayer widget for employee portal and Arabic RTL while retaining desktop Kiblat', () => {
    const emp = DEMO_USERS.find((u) => u.roleCode === 'pegawai')!;
    useAuthStore.setState({
      profile: emp.profile,
      roles: emp.roles,
      assignedRoles: emp.roles,
      activeRoleCode: emp.roleCode,
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'employee',
      primaryDashboard: 'employee',
    });

    useUIStore.setState({ locale: 'ar', theme: 'dark', activeViewMode: 'employee' });

    render(
      <MemoryRouter>
        <HeroHeader variant="mobile" portalKind="employee" />
      </MemoryRouter>
    );

    const mobileWidget = screen.getByTestId('hero-prayer-widget');
    expect(mobileWidget).not.toHaveTextContent(/Kiblat/i);
    expect(mobileWidget).not.toHaveTextContent(/القبلة/);
    expect(mobileWidget.querySelector('svg.lucide-compass')).toBeNull();
    cleanup();

    useUIStore.setState({ locale: 'id', theme: 'light', activeViewMode: 'employee' });
    render(
      <MemoryRouter>
        <HeroHeader variant="desktop" portalKind="employee" />
      </MemoryRouter>
    );
    const desktopWidget = screen.getByTestId('hero-prayer-widget');
    expect(desktopWidget).toHaveTextContent(/Arah Kiblat 293° BBL/i);
  });

  it('renders live HH | MM | SS countdown timer in mobile hero prayer card across collapsed, expanded, and RTL modes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-15T05:50:15+07:00'));

    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          portalKind="hr"
          roleTitleId="Admin HR Hub"
          customQuickActions={[
            { id: 'emp', path: '/employees', labelId: 'Data Pegawai', labelAr: 'بيانات الموظفين', icon: Users },
          ]}
        />
      </MemoryRouter>
    );

    const mobileWidget = screen.getByTestId('hero-prayer-widget');
    expect(mobileWidget).toBeInTheDocument();
    expect(mobileWidget).toHaveTextContent(/WIB/i);
    expect(screen.getByTestId('hero-prayer-phase-badge')).toBeInTheDocument();

    const countdownTimers = screen.getAllByTestId('hero-prayer-countdown-timer');
    expect(countdownTimers).toHaveLength(1);
    const countdownTimer = countdownTimers[0];
    expect(countdownTimer).toHaveTextContent(/\d{2}\s*\|\s*\d{2}\s*\|\s*\d{2}/);
    expect(countdownTimer.querySelector('[dir="ltr"]')).toBeInTheDocument();

    const initialDigits = countdownTimer.querySelector('[dir="ltr"]')?.textContent?.trim();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const nextDigits = screen.getByTestId('hero-prayer-countdown-timer').querySelector('[dir="ltr"]')?.textContent?.trim();
    expect(nextDigits).toBeDefined();
    expect(nextDigits).not.toBe(initialDigits);

    cleanup();

    // Verify Employee Portal in Arabic RTL + Expanded Hero Mode preserves single active LTR HH | MM | SS countdown
    const emp = DEMO_USERS.find((u) => u.roleCode === 'pegawai')!;
    useAuthStore.setState({
      profile: emp.profile,
      roles: emp.roles,
      assignedRoles: emp.roles,
      activeRoleCode: emp.roleCode,
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'employee',
      primaryDashboard: 'employee',
    });
    useUIStore.setState({ locale: 'ar', theme: 'light', activeViewMode: 'employee' });

    render(
      <MemoryRouter>
        <HeroHeader variant="mobile" portalKind="employee" />
      </MemoryRouter>
    );

    const collapsedTimers = screen.getAllByTestId('hero-prayer-countdown-timer');
    expect(collapsedTimers).toHaveLength(1);
    expect(collapsedTimers[0].querySelector('[dir="ltr"]')).toBeInTheDocument();
    expect(collapsedTimers[0]).toHaveTextContent(/\d{2}\s*\|\s*\d{2}\s*\|\s*\d{2}/);

    fireEvent.click(screen.getByTestId('hero-expand-handle'));
    const expandedTimers = screen.getAllByTestId('hero-prayer-countdown-timer');
    expect(expandedTimers).toHaveLength(1);
    expect(expandedTimers[0]).toHaveTextContent(/\d{2}\s*\|\s*\d{2}\s*\|\s*\d{2}/);
    expect(expandedTimers[0].querySelector('[dir="ltr"]')).toBeInTheDocument();
  });
});
