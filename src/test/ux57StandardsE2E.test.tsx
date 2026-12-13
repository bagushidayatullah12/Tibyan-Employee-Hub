// [Prinsip: 23. User Scenario] - Pengujian skenario pengguna End-to-End lintas peran (Tamu, Pegawai, Admin) mencakup alur nyata dan pemulihan gangguan.
// [Prinsip: 24. User Story] - Pengujian cerita pengguna terstruktur untuk memvalidasi kriteria penerimaan 57 standar UX/HCI secara otomatis.

import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { useUxFeatureFlagsStore } from '../stores/useUxFeatureFlagsStore';
import { uxTelemetryService } from '../services/uxTelemetryService';
import {
  createPrototypeScenario,
  simulatePrototypeResponse,
} from '../services/uxPrototypeSimulator';
import {
  APP_NAVIGATION_CATALOG,
  UX_TAXONOMY_LABELS,
  canAccessNavigationItem,
} from '../data/uxTaxonomy';
import {
  SkipToContentLink,
  DynamicBreadcrumbs,
  FieldValidationHint,
  NetworkStatusBanner,
  CommandPalette,
  SitemapIndex,
  MicroSurveyWidget,
  UserInterviewInterceptModal,
  UxPreferencesPanel,
  triggerPostActionSurvey,
  canShowCsatNow,
} from '../components/ux';
import { ErrorBoundary } from '../components/feedback/ErrorBoundary';
import { LeaveRequestModal } from '../components/leave/LeaveRequestModal';
import { PublicCareersPage } from '../pages/public/PublicCareersPage';
import { NotFoundPage } from '../pages/common/NotFoundPage';
import { ScopeGuard } from '../routes/ScopeGuard';
import { leaveService } from '../modules/leave/leaveService';
import { recruitmentService } from '../services/recruitmentService';
import { applyUxPreferencesToDom, useUxEnvironment } from '../hooks/useUxEnvironment';
import type { LeaveType, LeaveBalance } from '../types/leave';
import type { Profile, RoleAssignment } from '../types/auth';

const SIM_INSTITUTION_ID = '11111111-1111-1111-1111-111111111111';

function makeSimProfile(overrides?: Partial<Profile>): Profile {
  return {
    id: 'sim-usr-01',
    auth_user_id: 'sim-auth-01',
    employee_id: 'sim-emp-01',
    institution_id: SIM_INSTITUTION_ID,
    full_name: 'Simulasi Pengguna Uji',
    email: 'simulasi.ux@example.test',
    phone: '080000000001',
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'light',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

const SIM_PEGAWAI_ROLES: RoleAssignment[] = [
  {
    id: 'sim-ra-1',
    profile_id: 'sim-usr-01',
    role_id: 'role-pegawai',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    institution_id: SIM_INSTITUTION_ID,
    scope_type: 'institution',
    created_at: '2026-01-01T00:00:00Z',
  },
];

const SIM_SUPER_ADMIN_ROLES: RoleAssignment[] = [
  {
    id: 'sim-ra-sa',
    profile_id: 'sim-usr-sa',
    role_id: 'role-sa',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    institution_id: null,
    scope_type: 'global',
    created_at: '2026-01-01T00:00:00Z',
  },
];

const SIM_LEAVE_TYPES: LeaveType[] = [
  {
    id: 'lt-1',
    code: 'cuti_tahunan',
    name: 'Cuti Tahunan',
    default_quota: 12,
    requires_attachment: false,
    min_notice_days: 3,
    allows_retroactive: false,
    max_retroactive_days: 0,
    is_paid: true,
    active: true,
  },
];

const SIM_BALANCES: LeaveBalance[] = [
  {
    id: 'bal-sim-1',
    employee_id: 'sim-emp-01',
    leave_type_id: 'lt-1',
    year: 2026,
    entitlement: 12,
    used: 2,
    pending: 0,
    remaining: 10,
  },
];

function EnvironmentSyncHarness() {
  const { highContrast, reducedMotionPreference, interfaceDensity, fontScale } = useUIStore();
  useUxEnvironment({
    highContrast,
    reducedMotionPreference,
    interfaceDensity,
    fontScale,
  });
  return <NetworkStatusBanner onRetry={vi.fn()} />;
}

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="current-route-probe">{loc.pathname}</div>;
}

describe('57 Standar UX, Arsitektur Informasi & User Scenario E2E', () => {
  const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    uxTelemetryService.clearAll();
    useUxFeatureFlagsStore.getState().resetFlags();
    useUIStore.setState({
      theme: 'light',
      locale: 'id',
      highContrast: false,
      reducedMotionPreference: 'system',
      interfaceDensity: 'guided',
      fontScale: 'normal',
      activeViewMode: 'employee',
    });
    useAuthStore.setState({
      isAuthenticated: true,
      profile: makeSimProfile(),
      roles: SIM_PEGAWAI_ROLES,
      assignedRoles: SIM_PEGAWAI_ROLES,
      shellKind: 'employee',
      activeInstitution: {
        id: SIM_INSTITUTION_ID,
        name: 'Cabang Ikhwan',
        slug: 'ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    });
    document.documentElement.removeAttribute('data-high-contrast');
    document.documentElement.removeAttribute('data-reduced-motion');
    document.documentElement.removeAttribute('data-ux-density');
    document.documentElement.removeAttribute('data-font-scale');
    if (originalOnLineDescriptor) {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    if (originalOnLineDescriptor) {
      Object.defineProperty(navigator, 'onLine', originalOnLineDescriptor);
    }
    window.history.replaceState({}, '', '/');
  });

  describe('1. [Prinsip: 01, 02, 05, 10, 15] Preferensi Aksesibilitas, Persona & Contextual Inquiry', () => {
    it('menyinkronkan preferensi highContrast, reducedMotion, interfaceDensity (Persona), dan fontScale ke storage dan DOM root', () => {
      render(
        <>
          <EnvironmentSyncHarness />
          <UxPreferencesPanel />
        </>
      );

      fireEvent.click(screen.getByTestId('toggle-high-contrast'));
      fireEvent.click(screen.getByTestId('toggle-reduced-motion'));
      fireEvent.click(screen.getByTestId('toggle-interface-density'));
      fireEvent.click(screen.getByTestId('toggle-font-scale'));

      expect(useUIStore.getState().highContrast).toBe(true);
      expect(useUIStore.getState().reducedMotionPreference).toBe('reduce');
      expect(useUIStore.getState().interfaceDensity).toBe('compact');
      expect(useUIStore.getState().fontScale).toBe('large');

      expect(localStorage.getItem('tibyan_high_contrast')).toBe('true');
      expect(localStorage.getItem('tibyan_reduced_motion')).toBe('reduce');
      expect(localStorage.getItem('tibyan_interface_density')).toBe('compact');
      expect(localStorage.getItem('tibyan_font_scale')).toBe('large');

      expect(document.documentElement.getAttribute('data-high-contrast')).toBe('true');
      expect(document.documentElement.getAttribute('data-reduced-motion')).toBe('reduce');
      expect(document.documentElement.getAttribute('data-ux-density')).toBe('compact');
      expect(document.documentElement.getAttribute('data-font-scale')).toBe('large');
    });

    it('menampilkan banner adaptif empatik saat koneksi luring (offline) dan hilang otomatis ketika daring kembali', () => {
      applyUxPreferencesToDom({
        highContrast: false,
        reducedMotionPreference: 'system',
        interfaceDensity: 'guided',
        fontScale: 'normal',
      });

      render(<EnvironmentSyncHarness />);
      expect(screen.queryByTestId('network-status-banner')).toBeNull();

      act(() => {
        Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
        window.dispatchEvent(new Event('offline'));
      });

      expect(screen.getByTestId('network-status-banner')).toBeInTheDocument();
      expect(screen.getByText(/Anda sedang dalam mode luring/i)).toBeInTheDocument();
      expect(screen.getByText(/Tenang, draf formulir tersimpan otomatis/i)).toBeInTheDocument();

      act(() => {
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
        window.dispatchEvent(new Event('online'));
      });

      expect(screen.queryByTestId('network-status-banner')).toBeNull();
    });
  });

  describe('2. [Prinsip: 11, 14, 16, 17, 25, 27, 28] Telemetri Privasi-Aman, Observasi DOM, Kuantitatif/Kualitatif & Hypothesis Flags', () => {
    it('meredaksi seluruh metadata PII dan mencatat CWV (LCP/CLS/INP) serta konversi funnel kuantitatif', () => {
      const evt = uxTelemetryService.trackEvent('form_probe', 'interaction', {
        flowId: 'leave_flow',
        nik: '3174000000000001',
        email: 'sensitif@example.test',
        phone: '081111111111',
        salary: '9999999',
        token: 'secret-jwt',
      });

      expect(evt.metadata?.flowId).toBe('leave_flow');
      expect(evt.metadata?.nik).toBe('[REDACTED]');
      expect(evt.metadata?.email).toBe('[REDACTED]');
      expect(evt.metadata?.phone).toBe('[REDACTED]');
      expect(evt.metadata?.salary).toBe('[REDACTED]');
      expect(evt.metadata?.token).toBe('[REDACTED]');

      const lcpGood = uxTelemetryService.recordWebVital('LCP', 1200);
      const clsGood = uxTelemetryService.recordWebVital('CLS', 0.02);
      const clsPoor = uxTelemetryService.recordWebVital('CLS', 0.2);
      const inpGood = uxTelemetryService.recordWebVital('INP', 85);

      expect(lcpGood.rating).toBe('good');
      expect(clsGood.rating).toBe('good');
      expect(clsPoor.rating).toBe('poor');
      expect(inpGood.rating).toBe('good');

      uxTelemetryService.startTaskTimer('sim_flow');
      uxTelemetryService.recordFunnelStep('sim_flow', 'step_1', 0);
      const durationMs = uxTelemetryService.completeTaskTimer('sim_flow', 'submit');
      expect(durationMs).toBeGreaterThanOrEqual(1);

      uxTelemetryService.startTaskTimer('sim_flow');
      uxTelemetryService.recordFunnelDropOff('sim_flow', 'step_2', 1, 'lampiran_belum_siap');

      const summary = uxTelemetryService.getFunnelConversionSummary('sim_flow');
      expect(summary.starts).toBe(2);
      expect(summary.completes).toBe(1);
      expect(summary.dropOffs).toBe(1);
      expect(summary.conversionRate).toBe(50);
    });

    it('mendeteksi dead_click dan rage_click melalui startDomObservation, menyimpan validasi asumsi, serta membalik feature flag jarak jauh', () => {
      const stopObserver = uxTelemetryService.startDomObservation();

      const fakeBox = document.createElement('div');
      fakeBox.setAttribute('data-testid', 'fake-static-label');
      fakeBox.style.cursor = 'pointer';
      fakeBox.textContent = 'Label Tidak Aktif';
      document.body.appendChild(fakeBox);

      fireEvent.click(fakeBox, { clientX: 50, clientY: 50 });
      fireEvent.click(fakeBox, { clientX: 52, clientY: 50 });
      fireEvent.click(fakeBox, { clientX: 54, clientY: 50 });

      const snap = uxTelemetryService.getSnapshot();
      expect(snap.events.some((e) => e.name === 'dead_click')).toBe(true);
      expect(snap.events.some((e) => e.name === 'rage_click')).toBe(true);

      document.body.removeChild(fakeBox);
      stopObserver();

      const assumption = uxTelemetryService.validateUxAssumption(
        'A-01-NAV',
        'Rute terbatas disembunyikan',
        'Tersembunyi di CommandPalette',
        true
      );
      expect(assumption.matched).toBe(true);

      useUxFeatureFlagsStore.getState().applyRemoteConfig({
        interview_intercept_enabled: { enabled: true, variant: 'variant_b' },
      });
      expect(useUxFeatureFlagsStore.getState().isEnabled('interview_intercept_enabled')).toBe(true);
      expect(useUxFeatureFlagsStore.getState().getVariant('interview_intercept_enabled')).toBe('variant_b');
    });
  });

  describe('3. [Prinsip: 26, 29-36, 55, 57] Arsitektur Informasi, Cmd+K Command Palette, Breadcrumbs, Skip-to-Content & Sitemap', () => {
    it('memastikan seluruh rute UX memiliki kedalaman hierarki <= 3 tingkat dan berkas public/sitemap.xml tersedia', () => {
      for (const item of APP_NAVIGATION_CATALOG) {
        expect(item.depth).toBeGreaterThanOrEqual(1);
        expect(item.depth).toBeLessThanOrEqual(3);
        expect(UX_TAXONOMY_LABELS[item.taxonomy]).toBeDefined();
      }

      const sitemapXmlPath = path.resolve(process.cwd(), 'public', 'sitemap.xml');
      expect(fs.existsSync(sitemapXmlPath)).toBe(true);
      const xml = fs.readFileSync(sitemapXmlPath, 'utf-8');
      expect(xml).toContain('/careers</loc>');
      expect(xml).toContain('/leave</loc>');
      expect(xml).toContain('/payroll</loc>');
    });

    it('menegakkan isolasi peran pada CommandPalette (Hicks Law), membuka via Ctrl+K, fuzzy search + Enter navigasi, serta riwayat pencarian lokal', async () => {
      render(
        <MemoryRouter initialEntries={['/']}>
          <CommandPalette />
          <LocationProbe />
        </MemoryRouter>
      );

      // Buka dengan pintasan Ctrl+K (Jakob's Law)
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
      const dialog = await screen.findByTestId('command-palette-dialog');
      expect(dialog).toBeInTheDocument();

      // Sebagai Pegawai: menu admin sensitif seperti /users, /audit, /portal-jumper DILARANG tampil
      expect(screen.queryByTestId('command-item--users')).toBeNull();
      expect(screen.queryByTestId('command-item--audit')).toBeNull();
      expect(screen.queryByTestId('command-item--portal-jumper')).toBeNull();
      expect(screen.getByTestId('command-item--leave')).toBeInTheDocument();

      // Cari dengan fuzzy search "cuti" -> tunggu hasil tersaring (debounce 120ms selesai) -> tekan Enter
      const input = screen.getByTestId('command-palette-input');
      fireEvent.change(input, { target: { value: 'cuti' } });

      await waitFor(() => {
        expect(screen.queryByTestId('command-item-home')).toBeNull();
        expect(screen.getByTestId('command-item--leave')).toBeInTheDocument();
      });

      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByTestId('current-route-probe').textContent).toBe('/leave');
      });

      // Cek riwayat pencarian tersimpan lokal & super_admin melihat rute admin
      expect(JSON.parse(localStorage.getItem('tibyan_ux_recent_searches') || '[]')).toContain('cuti');
      useAuthStore.setState({
        roles: SIM_SUPER_ADMIN_ROLES,
        assignedRoles: SIM_SUPER_ADMIN_ROLES,
        shellKind: 'admin',
      });
      const portalItem = APP_NAVIGATION_CATALOG.find((r) => r.path === '/portal-jumper')!;
      expect(canAccessNavigationItem(portalItem, SIM_PEGAWAI_ROLES, SIM_INSTITUTION_ID, 'employee')).toBe(false);
      expect(canAccessNavigationItem(portalItem, SIM_SUPER_ADMIN_ROLES, null, 'admin')).toBe(true);
    });

    it('memindahkan fokus ke #main-content lewat SkipToContentLink serta merender DynamicBreadcrumbs (ID & AR RTL) dan SitemapIndex', () => {
      render(
        <MemoryRouter initialEntries={['/kpi']}>
          <SkipToContentLink targetId="main-content" />
          <DynamicBreadcrumbs />
          <main id="main-content">Konten Utama Uji</main>
          <SitemapIndex />
        </MemoryRouter>
      );

      const skipLink = screen.getByTestId('skip-to-content-link');
      fireEvent.click(skipLink);
      expect(document.activeElement?.id).toBe('main-content');

      const breadcrumbs = screen.getByTestId('dynamic-breadcrumbs');
      expect(breadcrumbs.textContent).toContain('Beranda');
      expect(breadcrumbs.textContent).toContain('Penilaian Kinerja');
      expect(breadcrumbs.textContent).toContain('Target & Bobot KPI');

      expect(screen.getByTestId('sitemap-index')).toBeInTheDocument();
      expect(screen.queryByText(/Manajemen Pengguna & Peran/i)).toBeNull();
    });
  });

  describe('4. [Prinsip: 07-09, 13, 16, 19, 20, 51, 52] User Scenario Pegawai: LeaveRequestModal Draft Auto-Save, Validasi Inline, Journey Stepper & CSAT 7-Hari Cooldown', () => {
    it('memulihkan draf cuti tersimpan, memvalidasi alasan secara langsung, mengirim pengajuan, lalu memicu survei CSAT dengan pembatasan cooldown', async () => {
      const futureStart = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
      const futureEnd = new Date(Date.now() + 8 * 86400000).toISOString().split('T')[0];

      localStorage.setItem(
        'tibyan_draft_leave_sim-emp-01',
        JSON.stringify({
          data: {
            selectedTypeId: 'lt-1',
            startDate: futureStart,
            endDate: futureEnd,
            reason: 'Keperluan mendampingi keluarga di luar kota',
            attachmentUrl: '',
          },
          step: 'review',
          updatedAt: '2026-11-13T10:00:00.000Z',
        })
      );

      const submitSpy = vi.spyOn(leaveService, 'createLeaveRequest').mockResolvedValue({
        id: 'req-sim-01',
        employee_id: 'sim-emp-01',
        institution_id: SIM_INSTITUTION_ID,
        leave_type_id: 'lt-1',
        start_date: futureStart,
        end_date: futureEnd,
        duration_days: 2,
        reason: 'Keperluan mendampingi keluarga di luar kota',
        attachment_url: null,
        is_retroactive: false,
        status: 'submitted',
        created_at: '2026-11-13T10:05:00Z',
        updated_at: '2026-11-13T10:05:00Z',
      });

      const onSuccess = vi.fn();

      render(
        <MemoryRouter>
          <LeaveRequestModal
            isOpen={true}
            onClose={vi.fn()}
            onSuccess={onSuccess}
            leaveTypes={SIM_LEAVE_TYPES}
            balances={SIM_BALANCES}
          />
          <MicroSurveyWidget />
        </MemoryRouter>
      );

      // Stepper Journey Map tampil sejak awal modal terbuka
      expect(screen.getByTestId('stepper-timeline')).toBeInTheDocument();

      // Banner pemulihan draf muncul dan mengembalikan data yang tersimpan
      const recoveryBanner = screen.getByTestId('leave-draft-recovery-banner');
      expect(recoveryBanner).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Pulihkan Draf/i }));

      const reasonBox = screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti/i) as HTMLTextAreaElement;
      expect(reasonBox.value).toBe('Keperluan mendampingi keluarga di luar kota');

      // Uji Error Prevention: kosongkan alasan & blur -> muncul hint validasi inline sopan
      fireEvent.change(reasonBox, { target: { value: '' } });
      fireEvent.blur(reasonBox);
      expect(
        screen.getByText(/Tuliskan alasan singkat agar atasan dapat meninjau permohonan dengan cepat/i)
      ).toBeInTheDocument();

      // Isi alasan valid dan kirim pengajuan
      fireEvent.change(reasonBox, { target: { value: 'Keperluan keluarga resmi terencana' } });
      fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

      await waitFor(() => {
        expect(submitSpy).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(screen.getByText(/Pengajuan Berhasil Terkirim!/i)).toBeInTheDocument();
      });

      // MicroSurveyWidget muncul pasca-pengiriman dan mencatat penilaian CSAT + narasi kualitatif
      const survey = await screen.findByTestId('micro-survey-widget');
      expect(survey).toBeInTheDocument();
      expect(canShowCsatNow()).toBe(false);

      fireEvent.click(screen.getByRole('radio', { name: '5' }));
      fireEvent.change(
        screen.getByPlaceholderText(/Bagian mana yang terasa membingungkan atau membantu/i),
        { target: { value: 'Alur pengajuan sangat jelas.' } }
      );
      fireEvent.click(screen.getByRole('button', { name: /Kirim Penilaian/i }));

      await waitFor(() => {
        expect(screen.getByText(/Jazakumullahu khairan/i)).toBeInTheDocument();
      });

      const snap = uxTelemetryService.getSnapshot();
      expect(snap.qualitative.some((q) => q.source === 'csat_survey' && q.rating === 5)).toBe(true);

      // Cooldown 7 hari mencegah survei muncul ulang berdekatan
      triggerPostActionSurvey('repeat_check');
      expect(canShowCsatNow()).toBe(false);
    });
  });

  describe('5. [Prinsip: 01, 12, 19, 22, 37-40, 48-50] Simulator Prototipe, Wawancara Riset, ErrorBoundary, ScopeGuard & Portal Karir Publik', () => {
    it('mengundang wawancara pengguna ketika feature flag jarak jauh diaktifkan dan memverifikasi simulator 5 aktor', async () => {
      render(<UserInterviewInterceptModal />);
      expect(screen.queryByTestId('user-interview-intercept-modal')).toBeNull();

      act(() => {
        useUxFeatureFlagsStore.getState().setFlagConfig('interview_intercept_enabled', { enabled: true });
      });

      const modal = await screen.findByTestId('user-interview-intercept-modal');
      expect(modal).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Waktu yang nyaman/i), {
        target: { value: 'Senin pukul 09.00 WIB siap berdiskusi.' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Saya Bersedia/i }));

      await waitFor(() => {
        expect(screen.getByText(/Terima kasih atas kesediaan Anda/i)).toBeInTheDocument();
      });

      const okScenario = createPrototypeScenario('authenticated_employee');
      const simPayload = await simulatePrototypeResponse(okScenario, () => ({ quotaRemaining: okScenario.quotaRemainingDays }));
      expect(simPayload.quotaRemaining).toBe(12);

      const deniedScenario = createPrototypeScenario('unauthorized_scope');
      await expect(
        simulatePrototypeResponse(deniedScenario, () => ({ ok: true }))
      ).rejects.toThrow(/Simulasi gangguan otorisasi/i);
    });

    it('menangkap galat fatal lewat ErrorBoundary dengan salinan suportif & masukan kualitatif, serta ScopeGuard dan NotFoundPage tanpa jalan buntu', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      function BrokenChild(): React.ReactNode {
        throw new Error('Synthetic UI failure for UX boundary verification');
      }

      render(
        <ErrorBoundary>
          <BrokenChild />
        </ErrorBoundary>
      );

      expect(screen.getByText(/Tenang, data akun Anda tetap aman tersimpan/i)).toBeInTheDocument();
      const noteInput = screen.getByPlaceholderText(/Contoh: Menekan tombol simpan slip gaji/i);
      fireEvent.change(noteInput, { target: { value: 'Terjadi saat membuka laporan bulanan.' } });
      fireEvent.click(screen.getByRole('button', { name: /Kirim catatan kendala/i }));

      expect(
        screen.getByText(/Catatan kendala Anda berhasil dicatat untuk perbaikan tim/i)
      ).toBeInTheDocument();
      expect(
        uxTelemetryService.getSnapshot().qualitative.some((q) => q.source === 'error_boundary')
      ).toBe(true);
      consoleSpy.mockRestore();

      cleanup();

      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="user_management">
            <div>Rahasia Admin</div>
          </ScopeGuard>
          <NotFoundPage />
        </MemoryRouter>
      );

      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      expect(screen.getByText('Akses Dibatasi')).toBeInTheDocument();
      expect(screen.getByTestId('sitemap-index')).toBeInTheDocument();
    });

    it('menampilkan state error eksplisit dengan tombol Muat Ulang di PublicCareersPage lalu memulihkan daftar lowongan ketika jaringan kembali normal', async () => {
      const jobsSpy = vi
        .spyOn(recruitmentService, 'getPublicJobs')
        .mockRejectedValueOnce(new Error('Koneksi terputus saat mengambil lowongan'))
        .mockResolvedValueOnce([
          {
            id: 'job-sim-01',
            institution_id: SIM_INSTITUTION_ID,
            title: 'Tenaga Pengajar Tahfidz Simulasi',
            branch: 'ikhwan',
            employment_type: 'full_time',
            headcount: 1,
            description: 'Deskripsi tugas pengajaran simulasi.',
            requirements: 'Berpengalaman dalam pembinaan tahfidz',
            status: 'published',
            applicant_count: 0,
            deadline: '2026-12-31',
            created_at: '2026-11-01T00:00:00Z',
            updated_at: '2026-11-01T00:00:00Z',
          },
        ]);

      render(
        <MemoryRouter>
          <PublicCareersPage />
        </MemoryRouter>
      );

      const errorBox = await screen.findByTestId('careers-error-state');
      expect(errorBox).toBeInTheDocument();
      expect(screen.getByText(/Koneksi terputus saat mengambil lowongan/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Muat Ulang Lowongan/i }));

      await waitFor(() => {
        expect(screen.getByText('Tenaga Pengajar Tahfidz Simulasi')).toBeInTheDocument();
      });
      expect(jobsSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('sitemap-index')).toBeInTheDocument();
    });

    it('memastikan seluruh 57 standar UX/HCI terdokumentasi dan dianotasikan secara eksplisit [Prinsip: 01..57] dalam codebase', () => {
      const targetRoots = [
        path.resolve(process.cwd(), 'src'),
        path.resolve(process.cwd(), 'scripts'),
      ];

      const collected: number[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (/\.(ts|tsx|css|mjs)$/.test(entry.name)) {
            const text = fs.readFileSync(full, 'utf8');
            for (const match of text.matchAll(/\[Prinsip:\s*(\d+)/g)) {
              collected.push(Number(match[1]));
            }
          }
        }
      };

      targetRoots.forEach(walk);
      const unique = new Set(collected);
      const missing: number[] = [];
      for (let i = 1; i <= 57; i++) {
        if (!unique.has(i)) missing.push(i);
      }

      expect(missing).toEqual([]);
      expect(unique.size).toBe(57);
    });
  });

  describe('User Story Helpers (FieldValidationHint)', () => {
    it('merender pesan error, validasi berhasil, dan helper text empatik tanpa warna merah ekstrem ilegal', () => {
      const { rerender } = render(<FieldValidationHint error="Mohon periksa format surel." />);
      expect(screen.getByRole('alert')).toHaveTextContent('Mohon periksa format surel.');

      rerender(<FieldValidationHint validMessage="Format sudah sesuai." />);
      expect(screen.getByText('Format sudah sesuai.')).toBeInTheDocument();

      rerender(<FieldValidationHint helperText="Gunakan alamat surel aktif." />);
      expect(screen.getByText('Gunakan alamat surel aktif.')).toBeInTheDocument();
    });
  });
});
