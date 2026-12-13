import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  buildOsNotificationPayload,
  getPushPermissionStatus,
  isNotificationMatchedForUser,
} from '@/utils/notificationEngine';
import { PushNotificationBanner } from '@/components/notifications/PushNotificationBanner';
import { ApkUpdateBanner } from '@/components/feedback/ApkUpdateBanner';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import type { AppNotification } from '@/types/notification';

const rootDir = path.resolve(__dirname, '../..');

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
}

describe('Closed-App, Swipe-Removed, Screen-Off Android APK & PWA Push Deep Remediation (v1.17)', () => {
  const originalNotification = globalThis.Notification;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    useUIStore.setState({ locale: 'id' });
  });

  afterEach(() => {
    delete window.TibyanNativeAndroid;
    if (originalNotification) {
      Object.defineProperty(globalThis, 'Notification', {
        configurable: true,
        writable: true,
        value: originalNotification,
      });
    }
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('1. Android Native Deep-Sleep & Closed-App Reliability (v1.17 / versionCode 18)', () => {
    it('bumps APK build.gradle to versionCode 18 and versionName 1.17 while maintaining Play Protect compliance', () => {
      const gradle = readWorkspaceFile('android/app/build.gradle');
      expect(gradle).toContain('versionCode 18');
      expect(gradle).toContain('versionName "1.17"');

      const manifest = readWorkspaceFile('android/app/src/main/AndroidManifest.xml');
      expect(manifest).not.toContain('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
      expect(manifest).not.toContain('SCHEDULE_EXACT_ALARM');
      expect(manifest).not.toContain('USE_EXACT_ALARM');
    });

    it('prevents API 31-36 background ForegroundServiceDidNotStartInTimeException & STANDBY_BUCKET_RESTRICTED quarantine', () => {
      const serviceSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      const bootSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      const mainSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/MainActivity.java'
      );

      expect(serviceSrc).toContain('canStartForegroundServiceSafely');
      expect(serviceSrc).toContain('sIsActivityResumed');
      expect(serviceSrc).toContain('persistAlarmTimestamp');
      expect(serviceSrc).toContain('PREF_NEXT_PRIMARY_ALARM_MS');
      expect(serviceSrc).toContain('PREF_NEXT_DOZE_BACKUP_MS');
      expect(serviceSrc).toContain('SystemClock.elapsedRealtime()');
      expect(serviceSrc).toContain('verifyLivenessOrReconnect');
      expect(serviceSrc).toContain('POLL_SAFETY_NET_WS_CONNECTED_MS = 180_000L');
      expect(serviceSrc).toContain('POLL_FALLBACK_WS_DISCONNECTED_MS = 30_000L');

      expect(bootSrc).toContain('canStartFgsFromBackground');
      expect(bootSrc).toContain('verifyLivenessOrReconnect');
      expect(bootSrc).toContain('hasSucceededSince');

      expect(mainSrc).toContain('TibyanPushService.setActivityResumed(true)');
      expect(mainSrc).toContain('TibyanPushService.setActivityResumed(false)');
      expect(mainSrc).toContain('verifyLivenessOrReconnect');
    });

    it('protects 4.5G CGNAT Realtime WebSocket against zombie sockets & Doze suspend during reconnect', () => {
      const wsSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanRealtimeWakeClient.java'
      );
      const jobSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      const helperSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      const batterySrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBatteryHelper.java'
      );
      const jsBridgeSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );

      expect(wsSrc).toContain('LAST_INBOUND_ELAPSED_MS');
      expect(wsSrc).toContain('sBoundSocketNetwork');
      expect(wsSrc).toContain('sReconnectWakeLock');
      expect(wsSrc).toContain('verifyLivenessOrReconnect');
      expect(wsSrc).toContain('HEARTBEAT_INTERVAL_SEC = 40L');

      expect(jobSrc).toContain('JOB_ID_MEDIUM = 7708');
      expect(jobSrc).toContain('verifyLivenessOrReconnect');

      expect(helperSrc).toContain('sScreenWakeLock');
      expect(helperSrc).toContain('canUseFullScreenIntent');
      expect(helperSrc).toContain('openFullScreenIntentSettings');
      expect(helperSrc).toContain('getFirstContextSyncedAtMs');
      expect(helperSrc).toContain('HEADS_UP_RETRACT_DELAY_MS = 2500L');

      const batteryCodeOnly = batterySrc
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(batteryCodeOnly).toContain('openOemAutoStartSettings');
      expect(batteryCodeOnly).not.toContain('ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');

      expect(jsBridgeSrc).toContain('public boolean canUseFullScreenIntent()');
      expect(jsBridgeSrc).toContain('public void openFullScreenIntentSettings()');
      expect(jsBridgeSrc).toContain('public void openOemAutoStartSettings()');
    });

    it('preempts un-bound fallback polls with JobScheduler eBPF network polls, uses 24h window, and preserves post-login Doze alerts', () => {
      const pollerSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      expect(pollerSrc).toContain('ACTIVE_POLL_HAS_NETWORK');
      expect(pollerSrc).toContain('hasSucceededSince');
      expect(pollerSrc).toContain('24L * 60L * 60L * 1000L');
      expect(pollerSrc).toContain('getFirstContextSyncedAtMs');
      expect(pollerSrc).toContain('canUseFullScreenIntent');
      expect(pollerSrc).toContain('admin_hr');
    });
  });

  describe('2. PWA Service Worker, Feed Resync & Notification Engine Fixes', () => {
    it('gates mobile shade auto-retract strictly behind visible client tabs and hardens pushsubscriptionchange', () => {
      const swSrc = readWorkspaceFile('public/sw.js');
      expect(swSrc).toContain("CACHE_NAME = 'tibyan-hub-shell-v13'");
      expect(swSrc).toContain('DEFAULT_SW_VAPID_PUBLIC_KEY');
      expect(swSrc).toContain('rotatedEndpoint');
      expect(swSrc).toMatch(/hasVisibleClient\s*\?\s*scheduleSwMobileShadeRetract\(/);
      expect(swSrc).toContain('scheduleSwMobileShadeRetract(');
      expect(swSrc).toContain("'admin_hr'");
    });

    it('returns native APK notification permission status even without browser Notification API', () => {
      Object.defineProperty(globalThis, 'Notification', {
        configurable: true,
        writable: true,
        value: undefined,
      });

      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        areNotificationsEnabled: () => true,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };
      expect(getPushPermissionStatus()).toBe('granted');

      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        areNotificationsEnabled: () => false,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };
      expect(getPushPermissionStatus()).toBe('denied');
    });

    it('matches cross-branch admin_hr alerts and emits unified tibyan-{id} OS notification tags', () => {
      const hrNotif: AppNotification = {
        id: 'notif-hr-test-1',
        recipient_id: 'role:admin_hr',
        target_scope: 'role',
        target_role: 'admin_hr',
        institution_id: 'inst-ikhwan-test',
        event_type: 'leave.submitted',
        title: 'Pengajuan Cuti Uji',
        body: 'Pegawai Uji mengajukan cuti.',
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        deduplication_key: 'leave.submitted:test-1',
        action_url: '/admin/leave',
        created_at: new Date().toISOString(),
        read_at: null,
      };

      const matched = isNotificationMatchedForUser(hrNotif, {
        userId: 'profile-hr-akhwat-test',
        profileId: 'profile-hr-akhwat-test',
        institutionId: 'inst-akhwat-test',
        roleCodes: ['admin_hr'],
      });
      expect(matched).toBe(true);

      const osPayload = buildOsNotificationPayload(hrNotif);
      expect(osPayload.options.tag).toBe('tibyan-notif-hr-test-1');
    });

    it('resyncs push readiness on mount/auth refresh/online and preserves circular-import-free webPushService', () => {
      const hookSrc = readWorkspaceFile('src/hooks/useNotificationsFeed.ts');
      const webPushSrc = readWorkspaceFile('src/services/webPushService.ts');
      const notifSvcSrc = readWorkspaceFile('src/services/notificationService.ts');

      expect(hookSrc).toContain('performWebPushResync');
      expect(hookSrc).toContain("window.addEventListener('online'");
      expect(hookSrc).toContain('TOKEN_REFRESHED');

      expect(webPushSrc).not.toContain('capacitorPushBridge');
      expect(webPushSrc).toContain('TibyanNativeAndroid');

      expect(notifSvcSrc).toContain('requestNativeNotificationPermission');
      expect(notifSvcSrc).toContain('roleCodes: effectiveRoles');
    });
  });

  describe('3. Readiness UI Components & Remote APK Version Check', () => {
    it('renders actionable native readiness buttons in PushNotificationBanner when background or FSI permission is missing', async () => {
      const requestBatterySpy = vi.fn();
      const autoStartSpy = vi.fn();
      const fsiSpy = vi.fn();

      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        areNotificationsEnabled: () => true,
        isIgnoringBatteryOptimizations: () => false,
        requestIgnoreBatteryOptimizations: requestBatterySpy,
        canUseFullScreenIntent: () => false,
        openFullScreenIntentSettings: fsiSpy,
        openOemAutoStartSettings: autoStartSpy,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      useAuthStore.setState({
        isAuthenticated: true,
        profile: {
          id: 'profile-test-user-1',
          auth_user_id: 'auth-test-user-1',
          employee_id: 'emp-test-user-1',
          institution_id: 'inst-ikhwan-test',
          full_name: 'Pegawai Uji Tibyan',
          email: 'uji@example.invalid',
          preferred_language: 'id',
          preferred_theme: 'light',
          status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        assignedRoles: [],
        roles: [],
      });

      const firstRender = render(<PushNotificationBanner />);

      expect(await screen.findByText(/Lengkapi Izin Latar & Layar Kunci/i)).toBeInTheDocument();
      const bgBtn = screen.getByRole('button', { name: 'Izinkan Latar' });
      const autoBtn = screen.getByRole('button', { name: 'Mulai Otomatis' });
      const fsiBtn = screen.getByRole('button', { name: 'Layar Kunci Penuh' });
      expect(bgBtn).toBeInTheDocument();
      expect(autoBtn).toBeInTheDocument();
      expect(fsiBtn).toBeInTheDocument();

      fireEvent.click(bgBtn);
      fireEvent.click(fsiBtn);
      expect(requestBatterySpy).toHaveBeenCalledTimes(1);
      expect(fsiSpy).toHaveBeenCalledTimes(1);

      // Verify Mulai Otomatis triggers OEM auto-start screen before acknowledgement
      firstRender.unmount();
      localStorage.clear();
      render(<PushNotificationBanner />);
      fireEvent.click(await screen.findByRole('button', { name: 'Mulai Otomatis' }));
      expect(autoStartSpy).toHaveBeenCalledTimes(1);
    });

    it('resolves production Vercel manifest fallback when ApkUpdateBanner runs inside APK localhost origin', async () => {
      const openExternalSpy = vi.fn(() => true);
      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        getInstalledApkVersionCode: () => 13,
        getInstalledApkVersionName: () => '1.12',
        openExternalApkDownload: openExternalSpy,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...originalLocation, origin: 'https://localhost' },
      });

      const fetchMock = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ versionCode: 13, versionName: '1.12', apkDownloadUrl: '/tibyan-employee-hub.apk' }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            versionCode: 14,
            versionName: '1.13',
            apkDownloadUrl: '/tibyan-employee-hub.apk',
            releaseNotes: 'Perbaikan push closed-app v1.13',
          }),
        } as Response);

      try {
        render(<ApkUpdateBanner />);
        await waitFor(() => {
          expect(screen.getByTestId('apk-update-banner')).toBeInTheDocument();
        });

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(String(fetchMock.mock.calls[1]?.[0])).toContain('https://tibyan-employee-hub.vercel.app/version.json');

        screen.getByRole('button', { name: /Unduh Pembaruan/i }).click();
        expect(openExternalSpy).toHaveBeenCalledWith('https://tibyan-employee-hub.vercel.app/tibyan-employee-hub.apk');
      } finally {
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation,
        });
      }
    });
  });

  describe('4. Supabase Edge Functions & Migration 062 Contracts', () => {
    it('configures push-test verify_jwt = false and verifies ES256/user JWT cleanly inside Edge Function', () => {
      const configToml = readWorkspaceFile('supabase/config.toml');
      const pushTest = readWorkspaceFile('supabase/functions/push-test/index.ts');
      const pushDispatch = readWorkspaceFile('supabase/functions/push-dispatch/index.ts');
      const pushPoll = readWorkspaceFile('supabase/functions/push-poll/index.ts');

      expect(configToml).toMatch(/\[functions\.push-test\]\r?\nverify_jwt = false/);
      expect(pushTest).toContain('adminClient.auth.getUser(jwt)');
      expect(pushTest).toContain('tag: `tibyan-${notifId}`');
      expect(pushTest).toContain("sound_variant: 'announcement'");

      expect(pushDispatch).toContain('isCrossBranchRole');
      expect(pushPoll).toContain('24 * 60 * 60 * 1000');
      expect(pushPoll).toContain('isGlobalOrCrossBranchHrRole');
    });

    it('adds clean Migration 062 with 24h unread window and cross-branch admin_hr visibility without unsafe policies', () => {
      const sql062 = readWorkspaceFile('supabase/migrations/062_push_notification_deep_sleep_and_pwa_reliability.sql');
      const stripped = sql062.replace(/--.*$/gm, '');
      expect(stripped).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(stripped).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
      expect(stripped).not.toContain('shared_notifications_v1');
      expect(sql062).toContain('LEFT JOIN public.units u ON u.id = ea.unit_id');
      expect(sql062).toContain("INTERVAL '24 hours'");
      expect(sql062).toContain("'super_admin', 'pembina_yayasan', 'admin_hr'");
      expect(sql062).toContain('CREATE OR REPLACE FUNCTION public.poll_native_push_notifications');
      expect(sql062).toContain('CREATE OR REPLACE FUNCTION public.is_notification_visible_to_caller');
    });
  });
});
