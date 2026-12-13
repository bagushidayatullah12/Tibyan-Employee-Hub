import fs from 'node:fs';
import path from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { PushNotificationBanner } from '@/components/notifications/PushNotificationBanner';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { notificationService } from '@/services/notificationService';
import { getPushPermissionStatus } from '@/utils/notificationEngine';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import type { AppNotification, NotificationRecipientContext } from '@/types/notification';

const rootDir = path.resolve(__dirname, '../..');

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
}

function makeSyntheticUnreadNotification(id: string, title: string): AppNotification {
  return {
    id,
    recipient_id: 'profile-reopen-test-1',
    employee_id: 'emp-reopen-test-1',
    institution_id: '11111111-1111-1111-1111-111111111111',
    target_scope: 'user',
    event_type: 'announcement.published',
    title,
    body: `Isi notifikasi uji: ${title}`,
    priority: 'high',
    delivery_channel: 'both',
    delivery_status: 'delivered',
    retry_count: 0,
    deduplication_key: `test:${id}`,
    action_url: '/notifications',
    created_at: new Date(Date.now() - 120_000).toISOString(),
    read_at: null,
  };
}

describe('Banner Persistence, Safe-Top UI/UX & Zero Duplicate Re-Push on App Open', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    notificationService._resetMockStore();
    localStorage.clear();
    sessionStorage.clear();
    useUIStore.setState({ locale: 'id' });
  });

  afterEach(() => {
    cleanup();
    delete window.TibyanNativeAndroid;
    vi.restoreAllMocks();
  });

  describe('1. Closed-App Notifications Update Bell Badge ONLY on App Open/Reopen', () => {
    it('shows unread count on NotificationBell when app opens without re-popping OS banners or native heads-up', async () => {
      const triggerOsSpy = vi.spyOn(notificationService, 'triggerOsNotification');
      const showHeadsUpSpy = vi.fn();

      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        areNotificationsEnabled: () => true,
        isIgnoringBatteryOptimizations: () => true,
        isNotificationSeen: () => false,
        showHeadsUp: showHeadsUpSpy,
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      const syntheticUnread: AppNotification[] = [
        makeSyntheticUnreadNotification('33333333-0001-4000-8000-000000000001', 'Pengumuman Uji Latar 1'),
        makeSyntheticUnreadNotification('33333333-0001-4000-8000-000000000002', 'Persetujuan Cuti Uji 2'),
      ];
      localStorage.setItem('tibyan_notifications_store_v1', JSON.stringify(syntheticUnread));

      useAuthStore.setState({
        isAuthenticated: true,
        isDemoSession: true,
        profile: {
          id: 'profile-reopen-test-1',
          auth_user_id: 'auth-reopen-test-1',
          employee_id: 'emp-reopen-test-1',
          institution_id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Pegawai Uji Notifikasi',
          email: 'uji.notif@example.invalid',
          preferred_language: 'id',
          preferred_theme: 'light',
          status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        assignedRoles: [
          {
            id: 'role-assign-1',
            profile_id: 'profile-reopen-test-1',
            role_id: 'role-pegawai',
            role_code: 'pegawai',
            role_name: 'Pegawai',
            institution_id: '11111111-1111-1111-1111-111111111111',
            scope_type: 'institution',
            created_at: new Date().toISOString(),
          },
        ],
        roles: [
          {
            id: 'role-assign-1',
            profile_id: 'profile-reopen-test-1',
            role_id: 'role-pegawai',
            role_code: 'pegawai',
            role_name: 'Pegawai',
            institution_id: '11111111-1111-1111-1111-111111111111',
            scope_type: 'institution',
            created_at: new Date().toISOString(),
          },
        ],
      });

      render(
        <MemoryRouter>
          <NotificationBell variant="on-hero" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('2')).toBeInTheDocument();
      });

      // Returning to foreground with another background notification also updates badge ONLY
      const withThird = [
        makeSyntheticUnreadNotification('33333333-0001-4000-8000-000000000003', 'Pengumuman Baru Saat Tertutup 3'),
        ...syntheticUnread,
      ];
      localStorage.setItem('tibyan_notifications_store_v1', JSON.stringify(withThird));

      await act(async () => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'visible',
        });
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
      });

      await waitFor(() => {
        expect(screen.getByText('3')).toBeInTheDocument();
      });

      expect(triggerOsSpy).not.toHaveBeenCalled();
      expect(showHeadsUpSpy).not.toHaveBeenCalled();
    });

    it('matches both raw and user-scoped pushed OS keys and honors native seen registry', async () => {
      const notif = makeSyntheticUnreadNotification('44444444-0001-4000-8000-000000000010', 'Uji Deduplikasi Native');
      const ctx: NotificationRecipientContext = {
        userId: 'profile-reopen-test-1',
        profileId: 'profile-reopen-test-1',
        employeeId: 'emp-reopen-test-1',
      };

      notificationService.markNotificationsPushedToOsBatch([notif.id], ctx);
      const countTriggered = await notificationService.syncAndTriggerUnreadPush(ctx, [notif]);
      expect(countTriggered).toBe(0);

      // Native registry hit also blocks re-trigger even with clean localStorage
      localStorage.removeItem('tibyan_os_pushed_ids_v1');
      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        isNotificationSeen: (id: string) => id === notif.id,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };
      const reTriggered = await notificationService.triggerOsNotification(notif);
      expect(reTriggered).toBe(false);
    });
  });

  describe('2. PushNotificationBanner Safe-Top Floating UX & ColorOS Persistent Dismissal', () => {
    it('positions floating card cleanly below status bar safe-top and stays gone after ColorOS acknowledgement across remounts', async () => {
      let nativeBgAck = false;
      const requestBatterySpy = vi.fn();

      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        areNotificationsEnabled: () => true,
        // ColorOS keeps AOSP isIgnoringBatteryOptimizations() === false even after user enables OEM background toggle
        isIgnoringBatteryOptimizations: () => false,
        isBackgroundSetupAcknowledged: () => nativeBgAck,
        setBackgroundSetupAcknowledged: (ack: boolean) => {
          nativeBgAck = ack;
        },
        requestIgnoreBatteryOptimizations: requestBatterySpy,
        canUseFullScreenIntent: () => true,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      useAuthStore.setState({
        isAuthenticated: true,
        profile: {
          id: 'profile-banner-test-1',
          auth_user_id: 'auth-banner-test-1',
          employee_id: 'emp-banner-test-1',
          institution_id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Pegawai Uji Banner',
          email: 'uji.banner@example.invalid',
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
      const banner = await screen.findByTestId('push-notification-banner');
      expect(banner.className).toContain('fixed');
      expect(banner.className).toContain('top-[calc(var(--safe-top,0px)+10px)]');
      expect(banner.className).not.toContain('backdrop-blur');

      fireEvent.click(screen.getByRole('button', { name: 'Izinkan Latar' }));
      expect(requestBatterySpy).toHaveBeenCalledTimes(1);

      await waitFor(() => {
        expect(screen.queryByTestId('push-notification-banner')).not.toBeInTheDocument();
      });

      // Simulated focus return from Android Settings & full app reopen/remount
      fireEvent(window, new Event('focus'));
      firstRender.unmount();

      render(<PushNotificationBanner />);
      expect(screen.queryByTestId('push-notification-banner')).not.toBeInTheDocument();
    });
  });

  describe('3. Native Java & PWA Service Worker Source Invariants', () => {
    it('flushes native seen IDs synchronously off-main-thread and suppresses reopened foreground re-pops', () => {
      const helperSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      const pollerSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      const batterySrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBatteryHelper.java'
      );
      const bridgeSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );
      const mainSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/MainActivity.java'
      );
      const swSrc = readWorkspaceFile('public/sw.js');

      expect(helperSrc).toContain('markNotificationsSeenBatch');
      expect(helperSrc).toContain('reloadSeenIdsFromDisk');
      expect(helperSrc).toContain('fileWriteTask.run()');
      expect(helperSrc).not.toContain('.commit()');
      expect(helperSrc).toContain('putExtra("notif_req_code"');

      expect(pollerSrc).toContain('boolean silentSeedOnly');
      expect(pollerSrc).toContain('TibyanPushService.isActivityResumed()');
      expect(pollerSrc).toContain('suppressForOpenApp');
      expect(pollerSrc).toContain('TibyanNotificationHelper.reloadSeenIdsFromDisk(context)');

      expect(batterySrc).toContain('isBackgroundSetupAcknowledged');
      expect(batterySrc).toContain('setBackgroundSetupAcknowledged');

      expect(bridgeSrc).toContain('pollOnce(context, null, true, true)');
      expect(bridgeSrc).toContain('markNotificationsSeenBatch');
      expect(bridgeSrc).toContain('isBackgroundSetupAcknowledged');

      expect(mainSrc).toContain('notif_req_code');
      expect(mainSrc).toContain('TibyanNotificationHelper.reloadSeenIdsFromDisk(appCtx)');

      expect(swSrc).toContain("CACHE_NAME = 'tibyan-hub-shell-v13'");
      expect(swSrc).toContain('SW_PUSHED_IDS_KEY');
      expect(swSrc).toContain('TIBYAN_SYNC_PUSHED_IDS');
      expect(swSrc).toContain('recordSwPushedId');
    });
  });

  describe('4. Sleeping & Locked Screen Wake Invariants (v1.15)', () => {
    it('keeps a 1x1 keepScreenOn surface alive across ColorOS/Android 15-16 display wake latency and orders WakeLock after manager.notify()', () => {
      const wakeActivitySrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanWakeScreenActivity.java'
      );
      const helperSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      const bridgeSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );
      const guideSrc = readWorkspaceFile('src/components/notifications/HeadsUpGuide.tsx');
      const diagSrc = readWorkspaceFile('src/components/notifications/PushDiagnosticsPanel.tsx');

      expect(wakeActivitySrc).toContain('setContentView(wakeSurface');
      expect(wakeActivitySrc).toContain('setKeepScreenOn(true)');
      expect(wakeActivitySrc).toContain('WAKE_HOLD_AFTER_RESUME_MS = 1400L');
      expect(wakeActivitySrc).toContain('WAKE_SAFETY_CAP_MS = 2400L');
      expect(wakeActivitySrc).toContain('protected void onResume()');
      expect(wakeActivitySrc).toContain('protected void onNewIntent(Intent intent)');
      expect(wakeActivitySrc).toContain('overrideActivityTransition');

      // WakeLock must release held lock before re-acquiring so NOT_HELD -> HELD triggers wakeup,
      // and showHeadsUpNotification must post manager.notify() BEFORE acquireScreenWakeLock() to avoid FSI downgrade.
      expect(helperSrc).toContain('if (sScreenWakeLock.isHeld())');
      expect(helperSrc).toContain('sFallbackFullWakeLock');
      expect(helperSrc).toContain('MODE_BACKGROUND_ACTIVITY_START_ALLOWED');
      expect(helperSrc).toContain('PendingIntent.FLAG_CANCEL_CURRENT');
      expect(helperSrc).toContain('(isPrayer || !isInteractive)');
      expect(helperSrc).toContain('openLockscreenWakeSettings');
      const notifyIdx = helperSrc.indexOf('manager.notify(requestCode, builder.build());');
      const postWakeLockIdx = helperSrc.indexOf('acquireScreenWakeLock(appCtx, 10000L);', notifyIdx);
      expect(notifyIdx).toBeGreaterThan(-1);
      expect(postWakeLockIdx).toBeGreaterThan(notifyIdx);

      // No early WakeLock before notify() inside showHeadsUpNotification
      const showHeadsUpStart = helperSrc.indexOf('public static void showHeadsUpNotification(');
      const earlyWakeBetweenStartAndNotify = helperSrc
        .slice(showHeadsUpStart, notifyIdx)
        .includes('acquireScreenWakeLock(');
      expect(earlyWakeBetweenStartAndNotify).toBe(false);

      expect(bridgeSrc).toContain('public void openLockscreenWakeSettings()');
      expect(guideSrc).toContain('Bangunkan layar saat notifikasi diterima');
      expect(diagSrc).toContain('Bangunkan Layar OS');
    });
  });

  describe('5. Post-Reboot & Direct Boot Instant Real-Time Push Invariants (v1.16)', () => {
    it('supports Direct Boot awareness, OEM QuickBoot receivers, DE zero-PII session readiness, and validated network catch-up without opening the app', () => {
      const manifest = readWorkspaceFile('android/app/src/main/AndroidManifest.xml');
      const helperSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      const serviceSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      const bootSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      const jobSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      const batterySrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBatteryHelper.java'
      );
      const diagSrc = readWorkspaceFile('src/components/notifications/PushDiagnosticsPanel.tsx');

      // Manifest: Direct Boot aware service & receiver, OEM QuickBoot intents, zero forbidden permissions
      expect(manifest).toContain('android:directBootAware="true"');
      expect(manifest).toContain('android.intent.action.QUICKBOOT_POWERON');
      expect(manifest).toContain('com.htc.intent.action.QUICKBOOT_POWERON');
      expect(manifest).toContain('android.intent.action.REBOOT');
      expect(manifest).not.toContain('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
      expect(manifest).not.toContain('SCHEDULE_EXACT_ALARM');
      expect(manifest).not.toContain('USE_EXACT_ALARM');
      expect(manifest).not.toContain('android.intent.action.USER_UNLOCKED');

      // Helper: DE storage stores ONLY zero-PII readiness flags & recovery timestamp, never CE tokens; no .commit() / fsync
      expect(helperSrc).toContain('isUserUnlocked');
      expect(helperSrc).toContain('createDeviceProtectedStorageContext');
      expect(helperSrc).toContain('hasDeviceProtectedSessionFlag');
      expect(helperSrc).toContain('setDeviceProtectedSessionFlag');
      expect(helperSrc).toContain('recordBootRecoveryTimestamp');
      expect(helperSrc).toContain('hadReadOrDecryptFailure');
      expect(helperSrc).toContain('sawStoredBlob');
      expect(helperSrc).not.toContain('.commit()');
      expect(helperSrc).not.toContain('fos.getFD().sync()');

      // Service: boot FGS exemption + ACTION_USER_UNLOCKED + ACTION_SHUTDOWN pre-arm + validated network catch-up
      expect(serviceSrc).toContain('startFromBoot');
      expect(serviceSrc).toContain('initAppContext');
      expect(serviceSrc).toContain('fromBootExemption');
      expect(serviceSrc).toContain('ACTION_USER_UNLOCKED');
      expect(serviceSrc).toContain('ACTION_SHUTDOWN');
      expect(serviceSrc).toContain('onCapabilitiesChanged');
      expect(serviceSrc).toContain('NET_CAPABILITY_VALIDATED');
      expect(serviceSrc).toContain('scheduleForBootRecovery');

      // Boot receiver & JobScheduler
      expect(bootSrc).toContain('isBootExemptionAction');
      expect(bootSrc).toContain('TibyanPushService.initAppContext(appCtx)');
      expect(bootSrc).toContain('TibyanPushService.startFromBoot(appCtx)');
      expect(bootSrc).toContain('isUserUnlocked');
      expect(bootSrc).toContain('hasDeviceProtectedSessionFlag');

      expect(jobSrc).toContain('scheduleForBootRecovery');
      expect(jobSrc).toContain('isUserUnlocked');

      // Battery/OEM auto-start & diagnostics panel
      expect(batterySrc).toContain('com.oplus.battery');
      expect(batterySrc).not.toContain('resolveActivity');
      expect(diagSrc).toContain('Auto-Boot:');
      expect(diagSrc).toContain('Mulai Otomatis');
    });
  });

  describe('6. Recent-Apps Swallowing Fix, FGS Visibility Grace & Active UI Parity (v1.17)', () => {
    it('keeps fresh (<90s) unread IDs out of native markNotificationsSeenBatch while still acknowledging stale/read items', () => {
      const markBatchSpy = vi.fn();
      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        areNotificationsEnabled: () => true,
        markNotificationsSeenBatch: markBatchSpy,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      const freshUnread: AppNotification = {
        ...makeSyntheticUnreadNotification('55555555-0001-4000-8000-000000000001', 'Notifikasi Baru Real-Time'),
        created_at: new Date(Date.now() - 5_000).toISOString(),
        read_at: null,
      };
      const staleUnread: AppNotification = {
        ...makeSyntheticUnreadNotification('55555555-0001-4000-8000-000000000002', 'Notifikasi Lama Saat Tertutup'),
        created_at: new Date(Date.now() - 180_000).toISOString(),
        read_at: null,
      };
      const freshRead: AppNotification = {
        ...makeSyntheticUnreadNotification('55555555-0001-4000-8000-000000000003', 'Notifikasi Sudah Dibaca'),
        created_at: new Date(Date.now() - 5_000).toISOString(),
        read_at: new Date().toISOString(),
      };

      notificationService.acknowledgeExistingNotificationsSilently([freshUnread, staleUnread, freshRead], {
        userId: 'profile-reopen-test-1',
        profileId: 'profile-reopen-test-1',
      });

      expect(markBatchSpy).toHaveBeenCalledTimes(1);
      const sentIds = JSON.parse(String(markBatchSpy.mock.calls[0]?.[0] || '[]')) as string[];
      expect(sentIds).not.toContain(freshUnread.id);
      expect(sentIds).toContain(staleUnread.id);
      expect(sentIds).toContain(freshRead.id);

      const jsPushedIds = JSON.parse(localStorage.getItem('tibyan_os_pushed_ids_v1') || '[]') as string[];
      expect(jsPushedIds).toContain(freshUnread.id);
      expect(jsPushedIds).toContain(staleUnread.id);
    });

    it('delivers fresh in-session PWA notifications on online/announcements events without swallowing them', async () => {
      const triggerOsSpy = vi.spyOn(notificationService, 'triggerOsNotification').mockResolvedValue(true);

      const staleSeed = [
        makeSyntheticUnreadNotification('66666666-0001-4000-8000-000000000001', 'Pengumuman Lama Seed'),
      ];
      localStorage.setItem('tibyan_notifications_store_v1', JSON.stringify(staleSeed));

      useAuthStore.setState({
        isAuthenticated: true,
        isDemoSession: true,
        profile: {
          id: 'profile-reopen-test-1',
          auth_user_id: 'auth-reopen-test-1',
          employee_id: 'emp-reopen-test-1',
          institution_id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Pegawai Uji PWA',
          email: 'uji.pwa@example.invalid',
          preferred_language: 'id',
          preferred_theme: 'light',
          status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        assignedRoles: [],
        roles: [],
      });

      render(
        <MemoryRouter>
          <NotificationBell variant="on-hero" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('1')).toBeInTheDocument();
      });
      expect(triggerOsSpy).not.toHaveBeenCalled();

      // New notification arrives while app is already active / in Recent Apps and `online` fires
      const freshIncoming: AppNotification = {
        ...makeSyntheticUnreadNotification('66666666-0001-4000-8000-000000000002', 'Pengumuman Real-Time Baru'),
        created_at: new Date(Date.now() + 1_000).toISOString(),
      };
      localStorage.setItem('tibyan_notifications_store_v1', JSON.stringify([freshIncoming, ...staleSeed]));

      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });

      await waitFor(() => {
        expect(triggerOsSpy).toHaveBeenCalledWith(
          expect.objectContaining({ id: freshIncoming.id })
        );
      });
    });

    it('shows Push Notification Aktif with Diagnostik and Uji buttons on NotificationsPage inside Native APK without window.Notification', async () => {
      const originalNotification = globalThis.Notification;
      const originalCapacitor = (window as unknown as { Capacitor?: unknown }).Capacitor;
      Object.defineProperty(globalThis, 'Notification', {
        configurable: true,
        writable: true,
        value: undefined,
      });

      try {
        (window as unknown as { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor = {
          isNativePlatform: () => true,
        };
        expect(getPushPermissionStatus()).toBe('granted');

        window.TibyanNativeAndroid = {
          isNativeApk: () => true,
          areNotificationsEnabled: () => true,
          isIgnoringBatteryOptimizations: () => false,
          isBackgroundSetupAcknowledged: () => true,
          canUseFullScreenIntent: () => true,
          showHeadsUp: vi.fn(),
          syncUserContext: vi.fn(),
          markNotificationSeen: vi.fn(),
          openNotificationSettings: vi.fn(),
          openIgnoreBatteryOptimizationList: vi.fn(),
        };

        useAuthStore.setState({
          isAuthenticated: true,
          isDemoSession: true,
          profile: {
            id: 'profile-reopen-test-1',
            auth_user_id: 'auth-reopen-test-1',
            employee_id: 'emp-reopen-test-1',
            institution_id: '11111111-1111-1111-1111-111111111111',
            full_name: 'Pegawai Uji Halaman Notifikasi',
            email: 'uji.page@example.invalid',
            preferred_language: 'id',
            preferred_theme: 'light',
            status: 'active',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          assignedRoles: [],
          roles: [],
        });

        render(
          <MemoryRouter>
            <NotificationsPage />
          </MemoryRouter>
        );

        expect(await screen.findByText('Push Notification Aktif')).toBeInTheDocument();
        expect(screen.getByTestId('btn-open-push-diagnostics')).toBeInTheDocument();
        expect(screen.getByTestId('btn-send-test-push')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Jangan Optimalkan' })).toBeInTheDocument();
      } finally {
        if (originalNotification !== undefined) {
          Object.defineProperty(globalThis, 'Notification', {
            configurable: true,
            writable: true,
            value: originalNotification,
          });
        }
        if (originalCapacitor === undefined) {
          delete (window as unknown as { Capacitor?: unknown }).Capacitor;
        } else {
          (window as unknown as { Capacitor?: unknown }).Capacitor = originalCapacitor;
        }
      }
    });

    it('enforces v1.17 FGS visibility grace, non-destructive resyncs, in-process job daemon, and EdgeRuntime.waitUntil invariants', () => {
      const mainSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/MainActivity.java'
      );
      const serviceSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      const bridgeSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );
      const pollerSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      const jobSrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      const batterySrc = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBatteryHelper.java'
      );
      const pushTestSrc = readWorkspaceFile('supabase/functions/push-test/index.ts');

      expect(mainSrc).toContain('TibyanPushService.setActivityVisible(true)');
      expect(mainSrc).toContain('TibyanPushService.setActivityVisible(false)');
      expect(mainSrc).toContain('onRequestPermissionsResult');

      expect(serviceSrc).toContain('setActivityVisible');
      expect(serviceSrc).toContain('isProcessEligibleForFgs');
      expect(serviceSrc).toContain('scheduleDelayedSelfTestAlarm');

      expect(bridgeSrc).toContain('isInitialSeedDone(context)');
      expect(bridgeSrc).toContain('pollOnce(context, null, false, false)');
      expect(bridgeSrc).toContain('openIgnoreBatteryOptimizationList');
      expect(bridgeSrc).toContain('scheduleNativeDelayedTestPush');

      expect(pollerSrc).toContain('notificationAgeMs > 90_000L');

      expect(jobSrc).toContain('if (!fgRunningBefore && TibyanBatteryHelper.isIgnoring(appCtx))');
      expect(jobSrc).toContain('TibyanPushService.ensureDaemonRunning(appCtx)');
      const networkJobsSection = jobSrc.slice(
        jobSrc.indexOf('public static void scheduleFast('),
        jobSrc.indexOf('public static void schedulePrayerBackup(')
      );
      expect(networkJobsSection).not.toContain('.setOverrideDeadline(');

      expect(batterySrc).toContain('openIgnoreBatteryOptimizationList');
      expect(batterySrc).toContain('ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS');

      expect(pushTestSrc).toContain('edgeRuntime?.waitUntil');
    });
  });
});
