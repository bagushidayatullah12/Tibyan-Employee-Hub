import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import fs from 'fs';
import path from 'path';
import {
  buildPrayerNotificationContent,
  buildPrayerNotificationId,
  clearSentPrayerNotifications,
  findDueObligatoryPrayers,
  getNextPrayerAlarmTarget,
  loadPrayerPushPrefs,
  markPrayerNotificationSent,
  OBLIGATORY_PRAYER_IDS,
  setPrayerPushEnabled,
  setSinglePrayerPushEnabled,
} from '@/utils/prayerNotificationEngine';
import { getDailyPrayerSchedule } from '@/utils/prayerTimes';
import { resolveNotificationCategory } from '@/utils/notificationEngine';
import { prayerNotificationService } from '@/services/prayerNotificationService';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { notificationService } from '@/services/notificationService';
import { webPushService } from '@/services/webPushService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { DEMO_USERS } from '@/modules/auth/demoUsers';
import { PrayerScheduleModal } from '@/components/layout/PrayerScheduleModal';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';

const readFile = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');

describe('5-Time Obligatory Prayer Push Notifications (All Roles & Native Parity)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearSentPrayerNotifications();
    notificationService._resetMockStore();
    useUIStore.setState({ locale: 'id', theme: 'light' });
    usePrayerLocationStore.getState().resetToTibyanDefault('IKHWAN');
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      activeInstitution: null,
      isAuthenticated: false,
    });
    vi.restoreAllMocks();
    delete (window as unknown as Record<string, unknown>).TibyanNativeAndroid;
  });

  describe('1. Pure Prayer Push Calculation & Deduplication Engine', () => {
    it('detects every one of the 5 obligatory prayers accurately and strictly excludes non-obligatory syuruq/sunnah', () => {
      const refDay = new Date(2026, 10, 13, 12, 0, 0);
      const schedule = getDailyPrayerSchedule(refDay);

      for (const prayerId of OBLIGATORY_PRAYER_IDS) {
        const entry = schedule.mainPrayers.find((p) => p.id === prayerId)!;
        expect(entry).toBeDefined();
        expect(entry.isObligatory).toBe(true);

        const hour = Math.floor(entry.minutesFromMidnight / 60);
        const minute = entry.minutesFromMidnight % 60;
        const exactTime = new Date(2026, 10, 13, hour, minute, 10);

        const matches = findDueObligatoryPrayers(exactTime);
        expect(matches.map((m) => m.prayer.id)).toEqual([prayerId]);
        expect(matches[0].notificationId).toBe(`prayer-${prayerId}-2026-11-13`);
      }

      // Syuruq must never trigger an obligatory prayer notification
      const syuruqEntry = schedule.mainPrayers.find((p) => p.id === 'syuruq')!;
      const syuruqTime = new Date(
        2026,
        10,
        13,
        Math.floor(syuruqEntry.minutesFromMidnight / 60),
        syuruqEntry.minutesFromMidnight % 60,
        15
      );
      expect(findDueObligatoryPrayers(syuruqTime)).toEqual([]);
    });

    it('catches up within the 5-minute grace window, skips stale times (>5 min), and deduplicates once per day', () => {
      const schedule = getDailyPrayerSchedule(new Date(2026, 10, 13, 12, 0, 0));
      const dzuhur = schedule.mainPrayers.find((p) => p.id === 'dzuhur')!;
      const h = Math.floor(dzuhur.minutesFromMidnight / 60);
      const m = dzuhur.minutesFromMidnight % 60;

      // 3 minutes after entry -> still due
      const plus3Min = new Date(2026, 10, 13, h, m + 3, 0);
      const dueWithinGrace = findDueObligatoryPrayers(plus3Min);
      expect(dueWithinGrace).toHaveLength(1);
      expect(dueWithinGrace[0].prayer.id).toBe('dzuhur');

      // Already marked sent -> excluded
      const sentSet = new Set([buildPrayerNotificationId('dzuhur', plus3Min)]);
      expect(findDueObligatoryPrayers(plus3Min, undefined, { sentIds: sentSet })).toEqual([]);

      // 8 minutes after entry -> stale, ignored
      const plus8Min = new Date(2026, 10, 13, h, m + 8, 0);
      expect(findDueObligatoryPrayers(plus8Min)).toEqual([]);
    });

    it('generates localized Indonesian & Arabic push copy and finds next alarm target across midnight', () => {
      const schedule = getDailyPrayerSchedule(new Date(2026, 10, 13, 12, 0, 0));
      const maghrib = schedule.mainPrayers.find((p) => p.id === 'maghrib')! as Parameters<
        typeof buildPrayerNotificationContent
      >[0];

      const idCopy = buildPrayerNotificationContent(maghrib, {
        locale: 'id',
        locationName: 'Medan Baru',
        timezoneLabel: 'WIB',
        date: new Date(2026, 10, 13),
      });
      expect(idCopy.title).toContain('Masuk Waktu Sholat Maghrib');
      expect(idCopy.body).toContain('Medan Baru');

      const arCopy = buildPrayerNotificationContent(maghrib, {
        locale: 'ar',
        locationName: 'ميدان',
        timezoneLabel: 'WIB',
        date: new Date(2026, 10, 13),
      });
      expect(arCopy.title).toContain('حان الآن موعد صلاة المغرب');
      expect(arCopy.body).toContain('ميدان');

      // Late night (23:30) rolls forward cleanly to tomorrow Subuh
      const lateNight = new Date(2026, 10, 13, 23, 30, 0);
      const nextTarget = getNextPrayerAlarmTarget(lateNight);
      expect(nextTarget).not.toBeNull();
      expect(nextTarget!.prayer.id).toBe('subuh');
      expect(nextTarget!.dateKey).toBe('2026-11-14');
      expect(nextTarget!.delayMs).toBeGreaterThan(0);
    });
  });

  describe('2. Universal Multi-Role Push Dispatch & Preference Management', () => {
    it('dispatches prayer push notifications identically for EVERY role in the system', async () => {
      expect(DEMO_USERS.length).toBeGreaterThanOrEqual(5);
      const osSpy = vi
        .spyOn(notificationService, 'triggerOsNotification')
        .mockResolvedValue(true);

      // Simulate browser tab minimized + active VAPID subscription (must STILL fire prayer alerts locally!)
      vi.spyOn(webPushService, 'isServerPushActiveOnDevice').mockReturnValue(true);

      const schedule = getDailyPrayerSchedule(new Date(2026, 10, 13, 12, 0, 0));
      const ashar = schedule.mainPrayers.find((p) => p.id === 'ashar')!;
      const asharTime = new Date(
        2026,
        10,
        13,
        Math.floor(ashar.minutesFromMidnight / 60),
        ashar.minutesFromMidnight % 60,
        5
      );

      for (const fixture of DEMO_USERS) {
        clearSentPrayerNotifications();
        notificationService._resetMockStore();
        osSpy.mockClear();

        useAuthStore.setState({
          profile: fixture.profile,
          roles: fixture.roles,
          assignedRoles: fixture.roles,
          activeRoleCode: fixture.roleCode,
          activeInstitution: fixture.targetInstitution,
          isAuthenticated: true,
        });

        const dispatched = await prayerNotificationService.checkAndDispatchPrayerNotifications({
          now: asharTime,
        });

        expect(
          dispatched,
          `Role ${fixture.roleCode} must receive obligatory Ashar prayer push`
        ).toHaveLength(1);
        expect(dispatched[0].prayer.id).toBe('ashar');
        expect(osSpy).toHaveBeenCalledTimes(1);
        expect(osSpy.mock.calls[0][1]).toEqual(
          expect.objectContaining({ allowHiddenLocalDispatch: true })
        );

        // Must be visible in user's in-app NotificationBell regardless of role
        const feed = await notificationService.getNotifications({
          userId: fixture.profile.id,
          employeeId: fixture.profile.employee_id,
          institutionId: fixture.targetInstitution.id,
          roleCodes: fixture.roles.map((r) => r.role_code),
        });
        expect(feed.some((n) => n.event_type === 'prayer.time_entered')).toBe(true);
      }
    });

    it('respects master toggle and per-prayer toggles, and deduplicates against Android native seen registry', async () => {
      const empUser = DEMO_USERS.find((u) => u.roleCode === 'pegawai')!;
      useAuthStore.setState({
        profile: empUser.profile,
        roles: empUser.roles,
        assignedRoles: empUser.roles,
        activeRoleCode: empUser.roleCode,
        activeInstitution: empUser.targetInstitution,
        isAuthenticated: true,
      });

      const schedule = getDailyPrayerSchedule(new Date(2026, 10, 13, 12, 0, 0));
      const isya = schedule.mainPrayers.find((p) => p.id === 'isya')!;
      const isyaTime = new Date(
        2026,
        10,
        13,
        Math.floor(isya.minutesFromMidnight / 60),
        isya.minutesFromMidnight % 60,
        0
      );

      // Master toggle OFF -> skips
      setPrayerPushEnabled(false);
      expect(
        await prayerNotificationService.checkAndDispatchPrayerNotifications({ now: isyaTime })
      ).toEqual([]);

      // Re-enable master, disable Isya individually -> skips Isya
      setPrayerPushEnabled(true);
      setSinglePrayerPushEnabled('isya', false);
      expect(
        await prayerNotificationService.checkAndDispatchPrayerNotifications({ now: isyaTime })
      ).toEqual([]);

      // Re-enable Isya, but simulate native Android APK already triggered it on lockscreen -> skips double toast
      setSinglePrayerPushEnabled('isya', true);
      (window as unknown as Record<string, unknown>).TibyanNativeAndroid = {
        isNativeApk: () => true,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        isNotificationSeen: (id: string) => id === `prayer-isya-2026-11-13`,
      };

      expect(
        await prayerNotificationService.checkAndDispatchPrayerNotifications({ now: isyaTime })
      ).toEqual([]);
    });

    it('synchronizes prayer coordinates & notification toggles to Android Native bridge', () => {
      const syncPrayerConfigMock = vi.fn();
      (window as unknown as Record<string, unknown>).TibyanNativeAndroid = {
        isNativeApk: () => true,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        syncPrayerConfig: syncPrayerConfigMock,
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      usePrayerLocationStore.getState().setManualLocation({
        provinceId: '31',
        provinceName: 'DKI Jakarta',
        regencyId: '3171',
        regencyName: 'Kota Jakarta Pusat',
        latitude: -6.1805,
        longitude: 106.8284,
        timezoneOffset: 7,
        timezoneLabel: 'WIB',
      });
      useUIStore.setState({ locale: 'ar' });

      prayerNotificationService.syncNativePrayerBridge();

      expect(syncPrayerConfigMock).toHaveBeenCalledTimes(1);
      const payload = JSON.parse(syncPrayerConfigMock.mock.calls[0][0]);
      expect(payload.enabled).toBe(true);
      expect(payload.locale).toBe('ar');
      expect(payload.latitude).toBeCloseTo(-6.1805, 4);
      expect(payload.prayers).toEqual({
        subuh: true,
        dzuhur: true,
        ashar: true,
        maghrib: true,
        isya: true,
      });
    });

    it('requests native notification permission when disabled and triggers heads-up safely', () => {
      const showHeadsUpMock = vi.fn();
      const requestPermMock = vi.fn();
      (window as unknown as Record<string, unknown>).TibyanNativeAndroid = {
        isNativeApk: () => true,
        areNotificationsEnabled: () => false,
        requestNotificationPermission: requestPermMock,
        showHeadsUp: showHeadsUpMock,
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      const handled = capacitorPushBridge.triggerNativeHeadsUp({
        id: 'prayer-subuh-2026-11-15',
        recipient_id: 'broadcast-target',
        event_type: 'prayer.time_entered',
        title: 'Masuk Waktu Sholat Subuh',
        body: 'Telah masuk waktu sholat Subuh',
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        action_url: '/',
        created_at: new Date().toISOString(),
      });

      expect(handled).toBe(true);
      expect(requestPermMock).toHaveBeenCalledTimes(1);
      expect(showHeadsUpMock).toHaveBeenCalledWith(
        'prayer-subuh-2026-11-15',
        'Masuk Waktu Sholat Subuh',
        'Telah masuk waktu sholat Subuh',
        '/'
      );
    });
  });

  describe('3. UI Integration: PrayerScheduleModal Controls & NotificationBell Category', () => {
    it('renders 5-time prayer push toggle switch & test button inside PrayerScheduleModal', async () => {
      const hrUser = DEMO_USERS.find((u) => u.roleCode === 'admin_hr')!;
      useAuthStore.setState({
        profile: hrUser.profile,
        roles: hrUser.roles,
        activeInstitution: hrUser.targetInstitution,
        isAuthenticated: true,
      });

      const testSpy = vi
        .spyOn(prayerNotificationService, 'sendTestPrayerNotification')
        .mockResolvedValue(true);

      (window as unknown as Record<string, unknown>).TibyanNativeAndroid = {
        isNativeApk: () => true,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        syncPrayerConfig: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      render(
        <PrayerScheduleModal
          isOpen={true}
          onClose={() => {}}
          referenceDate={new Date(2026, 10, 13, 10, 0, 0)}
        />
      );

      expect(screen.getByTestId('prayer-push-control-bar')).toBeInTheDocument();
      const masterSwitch = screen.getByTestId('toggle-prayer-push-master');
      expect(masterSwitch).toHaveAttribute('aria-checked', 'true');

      // Trigger test push button
      const testBtn = screen.getByTestId('btn-test-prayer-push');
      fireEvent.click(testBtn);
      await waitFor(() => {
        expect(testSpy).toHaveBeenCalledTimes(1);
      });

      // Toggle master switch OFF
      fireEvent.click(masterSwitch);
      expect(masterSwitch).toHaveAttribute('aria-checked', 'false');
      expect(loadPrayerPushPrefs().enabled).toBe(false);
    });

    it('resolves prayer.time_entered category and renders Sholat filter tab in NotificationBell', async () => {
      const cat = resolveNotificationCategory('prayer.time_entered');
      expect(cat.category).toBe('prayer');
      expect(cat.labelId).toBe('Jadwal Sholat');

      const recruiter = DEMO_USERS.find((u) => u.roleCode === 'recruiter')!;
      useAuthStore.setState({
        profile: recruiter.profile,
        roles: recruiter.roles,
        activeInstitution: recruiter.targetInstitution,
        isAuthenticated: true,
      });

      const schedule = getDailyPrayerSchedule(new Date(2026, 10, 13, 12, 0, 0));
      const subuh = schedule.mainPrayers.find((p) => p.id === 'subuh')!;
      const subuhTime = new Date(
        2026,
        10,
        13,
        Math.floor(subuh.minutesFromMidnight / 60),
        subuh.minutesFromMidnight % 60,
        0
      );

      markPrayerNotificationSent('noop-other');
      await prayerNotificationService.checkAndDispatchPrayerNotifications({ now: subuhTime });

      render(
        <MemoryRouter initialEntries={['/']}>
          <NotificationBell />
          <Routes>
            <Route path="/" element={<div data-testid="home-placeholder" />} />
            <Route path="/notifications" element={<NotificationsPage />} />
          </Routes>
        </MemoryRouter>
      );

      const bell = screen.getByRole('button', { name: /notifikasi/i });
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByTestId('notifications-full-page')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^sholat$/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /^sholat$/i }));
      await waitFor(() => {
        expect(screen.getByText(/Masuk Waktu Sholat Subuh/i)).toBeInTheDocument();
      });
    });
  });

  describe('4. Native Android APK Prayer Alarm & Security Compliance Audit', () => {
    const javaDir = 'android/app/src/main/java/id/sch/attibyan/employeehub';

    it('registers TibyanPrayerAlarmReceiver cleanly without restricted exact-alarm permissions and handles time/timezone broadcasts', () => {
      const manifest = readFile('android/app/src/main/AndroidManifest.xml');
      expect(manifest).toContain('TibyanPrayerAlarmReceiver');
      expect(manifest).toContain('android.intent.action.TIME_SET');
      expect(manifest).toContain('android.intent.action.TIMEZONE_CHANGED');
      expect(manifest).not.toContain('SCHEDULE_EXACT_ALARM');
      expect(manifest).not.toContain('USE_EXACT_ALARM');
    });

    it('implements native prayer calculation, Doze-safe AlarmManager, shared dedup, and logout cleanup', () => {
      const calc = readFile(`${javaDir}/TibyanPrayerCalculator.java`);
      const scheduler = readFile(`${javaDir}/TibyanPrayerScheduler.java`);
      const receiver = readFile(`${javaDir}/TibyanPrayerAlarmReceiver.java`);
      const bridge = readFile(`${javaDir}/TibyanJsBridge.java`);
      const boot = readFile(`${javaDir}/TibyanBootReceiver.java`);
      const mainAct = readFile(`${javaDir}/MainActivity.java`);
      const helper = readFile(`${javaDir}/TibyanNotificationHelper.java`);
      const jobService = readFile(`${javaDir}/TibyanKeepAliveJobService.java`);
      const pushService = readFile(`${javaDir}/TibyanPushService.java`);
      const statIcon = readFile('android/app/src/main/res/drawable/ic_stat_tibyan.xml');
      const capBridgeTs = readFile('src/services/capacitorPushBridge.ts');
      const appShell = readFile('src/components/layout/AppShell.tsx');

      expect(calc).toContain('"subuh", "dzuhur", "ashar", "maghrib", "isya"');
      expect(scheduler).toContain('AlarmManager.RTC_WAKEUP');
      expect(scheduler).toContain('setAndAllowWhileIdle');
      expect(scheduler).toContain('GRACE_WINDOW_SECONDS = 45 * 60');
      expect(scheduler).toContain('FLAG_RECEIVER_FOREGROUND');
      expect(scheduler).toContain('isSessionActive');
      expect(scheduler).toContain('TibyanKeepAliveJobService.schedulePrayerBackup');
      expect(scheduler).toContain('TibyanNotificationHelper.isNotificationSeen');
      expect(scheduler).toContain('TibyanNotificationHelper.showHeadsUpNotification');
      expect(receiver).toContain('TibyanPrayerScheduler.checkDuePrayersAndNotify');
      expect(receiver).toContain('PARTIAL_WAKE_LOCK');
      expect(bridge).toContain('syncPrayerConfig');
      expect(bridge).toContain('isNotificationSeen');
      expect(bridge).toContain('areNotificationsEnabled');
      expect(bridge).toContain('TibyanPrayerScheduler.cancelNextAlarm');
      expect(boot).toContain('TibyanPrayerScheduler.scheduleNextPrayerAlarm');
      expect(mainAct).toContain('protected void load()');
      expect(mainAct).toContain('addJavascriptInterface(new TibyanJsBridge(this), "TibyanNativeAndroid")');
      expect(mainAct.indexOf('configureWebViewBridge(webView)')).toBeLessThan(mainAct.indexOf('super.load()'));
      expect(mainAct).toContain('TibyanPrayerScheduler.scheduleNextPrayerAlarm');
      expect(helper).toContain('R.drawable.ic_stat_tibyan');
      expect(helper).toContain('NotificationCompat.CATEGORY_ALARM');
      expect(helper).toContain('manager.notify(requestCode, builder.build())');
      expect(statIcon).toContain('android:fillColor="#FFFFFFFF"');
      expect(jobService).toContain('JOB_ID_PRAYER_BACKUP');
      expect(jobService).toContain('NETWORK_TYPE_NONE');
      expect(pushService).toContain('safeDelayMs >= 15L * 60L * 1000L');
      expect(capBridgeTs).toContain('isExactNotification: false');
      expect(appShell).toContain('prayerNotificationService.startScheduler()');
    });
  });
});
