import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DevPrayerThemeSimulator } from '../components/dev/DevPrayerThemeSimulator';
import { HeroHeader } from '../components/layout/HeroHeader';
import { useDevPrayerSimulatorStore } from '../stores/useDevPrayerSimulatorStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '../modules/auth/demoUsers';
import { ALL_SOLAR_PRAYER_PHASES } from '../utils/prayerTimes';

describe('DevPrayerThemeSimulator — Developer Mode Prayer Theme Inspector & 24h Simulator', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.classList.remove('dark');

    // Reset simulator store to live time
    useDevPrayerSimulatorStore.getState().resetToLiveTime();
    useDevPrayerSimulatorStore.getState().setIsPlayingCycle(false);

    // Setup demo user session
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
    cleanup();
    useDevPrayerSimulatorStore.getState().resetToLiveTime();
    useDevPrayerSimulatorStore.getState().setIsPlayingCycle(false);
  });

  it('renders floating trigger pill in DEV environment', () => {
    render(<DevPrayerThemeSimulator />);

    const trigger = screen.getByTestId('dev-prayer-theme-trigger');
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveTextContent(/DEV/i);
    expect(trigger).toHaveTextContent(/Tema Sholat/i);
  });

  it('opens simulator dialog upon clicking trigger pill and toggles via Alt+T shortcut', () => {
    render(<DevPrayerThemeSimulator />);

    const trigger = screen.getByTestId('dev-prayer-theme-trigger');
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Inspektur & Simulator Tema Waktu Sholat/i)).toBeInTheDocument();

    // Close via Close button in footer
    fireEvent.click(screen.getByText('Tutup Simulator'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Reopen via Alt+T keyboard shortcut
    fireEvent.keyDown(window, { key: 't', altKey: true });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Close via Alt+T
    fireEvent.keyDown(window, { key: 't', altKey: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lists all 12 dynamic prayer & solar phases as interactive cards', () => {
    render(<DevPrayerThemeSimulator />);

    fireEvent.click(screen.getByTestId('dev-prayer-theme-trigger'));

    expect(ALL_SOLAR_PRAYER_PHASES).toHaveLength(12);

    for (const phase of ALL_SOLAR_PRAYER_PHASES) {
      const card = screen.getByTestId(`dev-phase-card-${phase.id}`);
      expect(card).toBeInTheDocument();
      expect(card).toHaveTextContent(phase.labelId);
    }
  });

  it('clicking a phase card updates simulatedDate and reactive HeroHeader theme', () => {
    render(
      <MemoryRouter>
        <div>
          <HeroHeader />
          <DevPrayerThemeSimulator />
        </div>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    expect(hero).toBeInTheDocument();

    // Open simulator
    fireEvent.click(screen.getByTestId('dev-prayer-theme-trigger'));

    // Select Menjelang Maghrib phase
    const maghribCard = screen.getByTestId('dev-phase-card-menjelang_maghrib');
    fireEvent.click(maghribCard);

    // Verify simulated store state
    const storeState = useDevPrayerSimulatorStore.getState();
    expect(storeState.simulatedDate).not.toBeNull();

    // Verify HeroHeader re-rendered with menjelang_maghrib phase
    expect(hero).toHaveAttribute('data-prayer-phase', 'menjelang_maghrib');

    // Select Syuruq phase
    const syuruqCard = screen.getByTestId('dev-phase-card-syuruq');
    fireEvent.click(syuruqCard);

    expect(hero).toHaveAttribute('data-prayer-phase', 'syuruq');

    // Trigger pill now displays current simulated phase
    const trigger = screen.getByTestId('dev-prayer-theme-trigger');
    expect(trigger).toHaveTextContent(/Syuruq/i);
  });

  it('scrubs time through the 24-hour range slider', () => {
    render(
      <MemoryRouter>
        <div>
          <HeroHeader />
          <DevPrayerThemeSimulator />
        </div>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('dev-prayer-theme-trigger'));

    const slider = screen.getByTestId('dev-prayer-time-slider') as HTMLInputElement;
    expect(slider).toBeInTheDocument();

    // Scrub to 12:15 PM (735 minutes from midnight) -> Dzuhur
    fireEvent.change(slider, { target: { value: '735' } });

    const storeState = useDevPrayerSimulatorStore.getState();
    expect(storeState.simulatedDate).not.toBeNull();
    expect(storeState.simulatedDate?.getHours()).toBe(12);
    expect(storeState.simulatedDate?.getMinutes()).toBe(15);

    const hero = screen.getByTestId('employee-hero-header');
    expect(hero).toHaveAttribute('data-prayer-phase', 'dzuhur');
  });

  it('clicking quick jump buttons jumps to specific prayer time', () => {
    render(
      <MemoryRouter>
        <div>
          <HeroHeader />
          <DevPrayerThemeSimulator />
        </div>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('dev-prayer-theme-trigger'));

    // Jump to Ashar via dedicated data-testid
    const asharBtn = screen.getByTestId('dev-quick-jump-ashar');
    fireEvent.click(asharBtn);

    const hero = screen.getByTestId('employee-hero-header');
    expect(hero).toHaveAttribute('data-prayer-phase', 'ashar');

    // Jump to Tengah Malam
    const tengahMalamBtn = screen.getByTestId('dev-quick-jump-tengah-malam');
    fireEvent.click(tengahMalamBtn);

    expect(hero).toHaveAttribute('data-prayer-phase', 'tengah_malam');
  });

  it('clicking "Reset Waktu Nyata" resets simulatedDate to null', () => {
    render(
      <MemoryRouter>
        <div>
          <HeroHeader />
          <DevPrayerThemeSimulator />
        </div>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('dev-prayer-theme-trigger'));

    // Select Dzuhur first
    fireEvent.click(screen.getByTestId('dev-phase-card-dzuhur'));
    expect(useDevPrayerSimulatorStore.getState().simulatedDate).not.toBeNull();

    // Click Reset
    const resetBtn = screen.getByTestId('reset-live-time-btn');
    fireEvent.click(resetBtn);

    expect(useDevPrayerSimulatorStore.getState().simulatedDate).toBeNull();
  });

  it('navigates to token inspector tab and verifies CSS variable breakdown', () => {
    render(<DevPrayerThemeSimulator />);

    fireEvent.click(screen.getByTestId('dev-prayer-theme-trigger'));

    // Switch to inspector tab
    const inspectorTab = screen.getByTestId('dev-inspector-tab');
    fireEvent.click(inspectorTab);

    // Inspector content
    expect(screen.getByText(/WCAG AA Kontras/i)).toBeInTheDocument();
    expect(screen.getByText('--nx-hero-bg (Light)')).toBeInTheDocument();
    expect(screen.getByText('--nx-hero-bg (Dark)')).toBeInTheDocument();
    expect(screen.getByText('--nx-hero-ink-accent')).toBeInTheDocument();
    expect(screen.getByText('--nx-prayer-banner-bg')).toBeInTheDocument();
    expect(screen.getByText(/Nama Token \/ Properti/i)).toBeInTheDocument();
  });

  it('toggles dark mode inside simulator', () => {
    render(<DevPrayerThemeSimulator />);

    fireEvent.click(screen.getByTestId('dev-prayer-theme-trigger'));

    expect(useUIStore.getState().theme).toBe('light');

    const darkToggleBtn = screen.getByTestId('dev-dark-mode-toggle');
    fireEvent.click(darkToggleBtn);

    expect(useUIStore.getState().theme).toBe('dark');
  });
});
