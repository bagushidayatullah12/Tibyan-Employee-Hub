import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { NativeModal } from '@/components/feedback/NativeModal';
import { useNativeModalStore } from '@/stores/useNativeModalStore';
import { EmptyState } from '@/components/feedback/EmptyState';
import { DashboardEmptyState, DashboardErrorState } from '@/components/dashboard/common/DashboardStateWidgets';
import { PrayerScheduleModal } from '@/components/layout/PrayerScheduleModal';

const rootDir = path.resolve(__dirname, '../../');
const readFile = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf-8');

describe('Visual Reference Design Parity & Token Unification', () => {
  afterEach(() => {
    act(() => {
      useNativeModalStore.getState().closeModal();
    });
    cleanup();
    vi.restoreAllMocks();
  });

  it('defines warm alabaster (#F8F7F4), warm stone (#F3F1EC), champagne wash, golden-sheen ID card, sheet medallion, and gold spinner tokens in src/index.css and tailwind.config.js', () => {
    const css = readFile('src/index.css');
    const tailwind = readFile('tailwind.config.js');

    expect(css).toMatch(/--nx-canvas:\s*#F8F7F4/i);
    expect(css).toMatch(/--nx-field:\s*#F3F1EC/i);
    expect(css).toMatch(/--nx-surface-soft:\s*#F3F1EC/i);
    expect(css).toMatch(/--nx-surface-pressed:\s*#EAE6DE/i);
    expect(css).toMatch(/--nx-hairline:\s*rgba\(18,\s*16,\s*12,\s*0\.065\)/i);
    expect(css).toMatch(/--nx-hairline-strong:\s*rgba\(18,\s*16,\s*12,\s*0\.14\)/i);
    expect(css).toContain('--nx-id-card-sheen:');
    expect(css).toContain('.nx-sheet-icon-medallion');
    expect(css).toContain('.nx-spinner-gold');

    // Light wash must use soft champagne-sand instead of saturated bright yellow #F2B644
    expect(css).not.toContain('rgba(242, 182, 68, 0.45)');
    expect(tailwind).toContain('#F8F7F4');
    expect(tailwind).toContain('#F3F1EC');
  });

  it('renders NativeModal with the centered warm-stone circular icon medallion (.nx-sheet-icon-medallion)', () => {
    act(() => {
      useNativeModalStore.getState().openModal(
        {
          type: 'info',
          title: 'Konfirmasi Aksi',
          message: 'Pastikan rincian pengajuan sudah benar sebelum melanjutkan.',
        },
        vi.fn()
      );
    });

    render(<NativeModal />);

    const dialog = screen.getByRole('dialog');
    const medallion = dialog.querySelector('.nx-sheet-icon-medallion');
    expect(medallion).not.toBeNull();
    expect(medallion?.className).toContain('rounded-full');
    expect(medallion?.className).toContain('bg-[var(--nx-field)]');
    expect(screen.getByText('Konfirmasi Aksi')).toBeInTheDocument();
  });

  it('renders serene dashed warm-stone icon rings on EmptyState and DashboardEmptyState, and medallion on DashboardErrorState', () => {
    const { container } = render(
      <div>
        <EmptyState title="Belum Ada Catatan" description="Belum ada data pada periode terpilih." />
        <DashboardEmptyState title="Dashboard Kosong" description="Data operasional belum tersedia." />
        <DashboardErrorState message="Koneksi sementara terganggu" onRetry={vi.fn()} />
      </div>
    );

    const emptyRing = container.querySelector('.w-28.h-28.rounded-full');
    expect(emptyRing).not.toBeNull();
    expect(emptyRing?.className).toContain('border-dashed');
    expect(emptyRing?.className).toContain('bg-[var(--nx-field)]');

    const dashEmpty = screen.getByTestId('dashboard-empty-state');
    expect(dashEmpty.innerHTML).toContain('border-dashed');
    expect(dashEmpty.innerHTML).toContain('bg-[var(--nx-field)]');

    const dashError = screen.getByTestId('dashboard-error-state');
    expect(dashError.innerHTML).toContain('w-16 h-16 rounded-full bg-[var(--nx-field)]');
  });

  it('unifies all 7 Admin Dashboard views and DashboardStateWidgets to --nx-* tokens with zero leftover hardcoded bg-white dark:bg-neutral-900 cards', () => {
    const dashboardFiles = [
      'src/components/dashboard/common/DashboardStateWidgets.tsx',
      'src/components/dashboard/HRDashboardView.tsx',
      'src/components/dashboard/LeaderDashboardView.tsx',
      'src/components/dashboard/PayrollDashboardView.tsx',
      'src/components/dashboard/PembinaDashboardView.tsx',
      'src/components/dashboard/RecruiterDashboardView.tsx',
      'src/components/dashboard/SuperAdminDashboardView.tsx',
      'src/components/dashboard/UnitLeaderDashboardView.tsx',
    ];

    for (const rel of dashboardFiles) {
      const src = readFile(rel);
      expect(src, `${rel} must not contain hardcoded bg-white dark:bg-neutral-900`).not.toContain(
        'bg-white dark:bg-neutral-900'
      );
      expect(src, `${rel} must not contain hardcoded border-neutral-200`).not.toContain(
        'border-neutral-200'
      );
      expect(src, `${rel} must use warm-stone --nx-surface token`).toContain('var(--nx-surface)');
      expect(src, `${rel} must use warm-stone --nx-hairline token`).toContain('var(--nx-hairline');
    }
  });

  it('renders PrayerScheduleModal active-prayer-pill with warm floating elevation while preserving push controls', () => {
    render(
      <PrayerScheduleModal
        isOpen={true}
        onClose={vi.fn()}
        referenceDate={new Date('2026-11-13T04:00:00.000Z')}
      />
    );

    const activePill = screen.getByTestId('active-prayer-pill');
    expect(activePill.className).toContain('rounded-full');
    expect(activePill.className).toContain('bg-[var(--nx-surface)]');
    expect(activePill.className).toContain('shadow-[0_6px_20px_rgba(18,16,12,0.06)]');
    expect(screen.getByTestId('prayer-push-control-bar')).toBeInTheDocument();
  });

  it('preserves mission-critical PWA & Android APK push notification artifacts completely intact', () => {
    const sw = readFile('public/sw.js');
    const webPush = readFile('src/services/webPushService.ts');
    const notifService = readFile('src/services/notificationService.ts');
    const pushService = readFile(
      'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
    );
    const poller = readFile(
      'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
    );

    expect(sw).toContain('TIBYAN_SYNC_ACTIVE_USER');
    expect(webPush).toContain('push_subscriptions');
    expect(notifService).toContain('push-dispatch');
    expect(pushService).toContain('TibyanRealtimeWakeClient');
    expect(pushService).toContain('scheduleForSwipeRecovery');
    expect(poller).toContain('devicePollTokens');
  });
});
