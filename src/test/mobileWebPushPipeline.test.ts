// src/test/mobileWebPushPipeline.test.ts
// Unit and integration test suite for Mobile Web Push Pipeline, PushManager subscription,
// target classification, payload formatting, OEM detection, and security policies

import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  detectPushPlatform,
  isIosDevice,
  detectAndroidOem,
  canUseWebPush,
} from '../utils/pushPlatform';
import {
  classifyNotificationTarget,
  buildWebPushPayload,
  buildPushTopic,
  resolveWebPushSoundVariant,
  isValidWebPushSubscriptionKey,
  resolveUrgency,
  isExpiredSubscriptionStatus,
} from '../../supabase/functions/_shared/pushRecipients';
import { webPushService } from '../services/webPushService';
import { notificationService } from '../services/notificationService';
import { leaveService } from '../modules/leave/leaveService';
import { saveStoredEmployees } from '../modules/employees/initialEmployees';
import { capacitorPushBridge, buildEmployeeAliases } from '../services/capacitorPushBridge';
import {
  extractEmployeeSequenceNumber,
  isSameEmployeeIdentifier,
  isNotificationMatchedForUser,
} from '../utils/notificationEngine';
import {
  getAndroidNotificationChannelId,
  getNotificationSoundUrl,
  NOTIFICATION_SOUND_PATHS,
  playDistinctiveNotificationSound,
  resolveNotificationSoundVariant,
  isNotificationSoundEnabled,
  setNotificationSoundEnabled,
  resetNotificationSoundStateForTests,
} from '../utils/notificationSound';

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf-8');
const javaDir = 'android/app/src/main/java/id/sch/attibyan/employeehub';

describe('Mobile Web Push Pipeline & Architecture Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  describe('1. Platform & Mobile OEM Detection (pushPlatform.ts)', () => {
    it('should accurately detect Android, iOS, and Desktop platforms from userAgent', () => {
      const androidUa = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36';
      const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
      const windowsUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36';

      expect(detectPushPlatform(androidUa)).toBe('android');
      expect(detectPushPlatform(iosUa)).toBe('ios');
      expect(detectPushPlatform(windowsUa)).toBe('desktop');
      expect(detectPushPlatform('UnknownDevice/1.0')).toBe('unknown');

      expect(isIosDevice(iosUa)).toBe(true);
      expect(isIosDevice(androidUa)).toBe(false);
    });

    it('should detect Android OEM manufacturers for targeted Heads-Up instructions', () => {
      const samsungUa = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36';
      const xiaomiUa = 'Mozilla/5.0 (Linux; Android 14; 23117PN60G Build/UKQ1.230804.001; HyperOS)';
      const oppoUa = 'Mozilla/5.0 (Linux; Android 12; CPH2307 ColorOS/12.1)';
      const vivoUa = 'Mozilla/5.0 (Linux; Android 13; V2207 Funtouch)';
      const pixelUa = 'Mozilla/5.0 (Linux; Android 14; Pixel 8)';

      expect(detectAndroidOem(samsungUa)).toBe('samsung');
      expect(detectAndroidOem(xiaomiUa)).toBe('xiaomi');
      expect(detectAndroidOem(oppoUa)).toBe('oppo');
      expect(detectAndroidOem(vivoUa)).toBe('vivo');
      expect(detectAndroidOem(pixelUa)).toBe('other');
    });

    it('should restrict canUseWebPush on iOS unless standalone display mode is active', () => {
      const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4)';
      // In normal browser tab mode, iOS Safari does not support PushManager
      expect(canUseWebPush(iosUa)).toBe(false);
    });
  });

  describe('2. Push Target Classification & Payload Construction (pushRecipients.ts)', () => {
    it('should classify target_role and legacy role:xxx as role kind with optional institution scoping', () => {
      const explicitRole = classifyNotificationTarget({
        id: 'n-1',
        target_role: 'admin_hr',
        institution_id: 'inst-ikhwan',
        event_type: 'leave.submitted',
        title: 'Izin Baru',
        body: 'Pengajuan izin',
      });
      expect(explicitRole).toEqual({
        kind: 'role',
        roleCode: 'admin_hr',
        institutionId: 'inst-ikhwan',
      });

      const legacyRole = classifyNotificationTarget({
        id: 'n-2',
        recipient_id: 'role:kepala_divisi',
        event_type: 'permission.submitted',
        title: 'Izin Baru',
        body: 'Pengajuan izin',
      });
      expect(legacyRole).toEqual({
        kind: 'role',
        roleCode: 'kepala_divisi',
        institutionId: null,
      });
    });

    it('should classify broadcast and direct profile/employee targets correctly', () => {
      const broadcastTarget = classifyNotificationTarget({
        id: 'n-3',
        target_scope: 'broadcast',
        institution_id: 'inst-1',
        event_type: 'announcement.published',
        title: 'Pengumuman',
        body: 'Libur',
      });
      expect(broadcastTarget).toEqual({ kind: 'broadcast', institutionId: 'inst-1' });

      const profileTarget = classifyNotificationTarget({
        id: 'n-4',
        recipient_id: '11111111-2222-3333-4444-555555555555',
        event_type: 'paycheck.published',
        title: 'Slip Gaji',
        body: 'Gaji masuk',
      });
      expect(profileTarget).toEqual({
        kind: 'profile',
        profileId: '11111111-2222-3333-4444-555555555555',
      });
    });

    it('should build compact RFC-compliant Web Push payload (< 4 KB) with badge and vibrate pattern', () => {
      const payload = buildWebPushPayload({
        id: 'test-uuid-1234',
        title: ' Permohonan Izin Baru ',
        body: ' Pegawai mengajukan izin fingerprint '.repeat(3),
        action_url: ' /permissions ',
        event_type: 'permission.submitted',
        priority: 'high',
      });

      expect(payload.id).toBe('test-uuid-1234');
      expect(payload.tag).toBe('tibyan-test-uuid-1234');
      expect(payload.url).toBe('/permissions');
      expect(payload.title).toBe('Permohonan Izin Baru');
      expect(payload.badge).toBe('/tibyan-badge-96.png');
      expect(payload.vibrate).toEqual([300, 100, 300, 100, 300]);
      expect(payload.renotify).toBe(true);
      expect(payload.requireInteraction).toBe(false);
      expect(JSON.stringify(payload).length).toBeLessThan(4096);
    });

    it('should generate distinct Web Push topic header (< 32 chars) per notification ID to prevent FCM shadowing', () => {
      const topic1 = buildPushTopic('4839c5e8-7c59-4dfa-90be-ea3d6807ff4d');
      const topic2 = buildPushTopic('bbbbbbbb-1111-2222-3333-444444444444');
      expect(topic1).not.toBe(topic2);
      expect(topic1.length).toBeLessThanOrEqual(32);
      expect(topic1).toMatch(/^ty_[a-zA-Z0-9]+$/);
    });

    it('should validate cryptographic P-256 keys and reject invalid or mock endpoints', () => {
      // Create a real 65-byte ArrayBuffer starting with 0x04 (uncompressed NIST P-256 point)
      const p256Bytes = new Uint8Array(65);
      p256Bytes[0] = 0x04;
      for (let i = 1; i < 65; i++) p256Bytes[i] = i;
      const validBase64 = btoa(String.fromCharCode(...p256Bytes));

      const auth16Bytes = new Uint8Array(16);
      for (let i = 0; i < 16; i++) auth16Bytes[i] = i + 1;
      const validAuth = btoa(String.fromCharCode(...auth16Bytes));

      expect(
        isValidWebPushSubscriptionKey('https://fcm.googleapis.com/fcm/send/real-token', validBase64, validAuth)
      ).toBe(true);

      // Rejects mock endpoints
      expect(
        isValidWebPushSubscriptionKey('https://push.tibyan.local/sub/12345', validBase64, validAuth)
      ).toBe(false);
      expect(
        isValidWebPushSubscriptionKey('https://fcm.googleapis.com/fcm/send/sub-17942', validBase64, validAuth)
      ).toBe(false);

      // Rejects short 45-byte key
      const shortBytes = new Uint8Array(45);
      shortBytes[0] = 0x04;
      const shortBase64 = btoa(String.fromCharCode(...shortBytes));
      expect(
        isValidWebPushSubscriptionKey('https://fcm.googleapis.com/fcm/send/real-token', shortBase64, validAuth)
      ).toBe(false);
    });

    it('should resolve high urgency for mobile heads-up wake-up and identify 404/410 expiration', () => {
      expect(resolveUrgency('urgent')).toBe('high');
      expect(resolveUrgency('high')).toBe('high');
      expect(resolveUrgency('normal')).toBe('high');
      expect(resolveUrgency('low')).toBe('normal');

      expect(isExpiredSubscriptionStatus(404)).toBe(true);
      expect(isExpiredSubscriptionStatus(410)).toBe(true);
      expect(isExpiredSubscriptionStatus(200)).toBe(false);
      expect(isExpiredSubscriptionStatus(500)).toBe(false);
    });
  });

  describe('3. Code Hygiene: Elimination of Fake Push Endpoints', () => {
    it('should not contain any fake fcm.googleapis.com sub- or hardcoded test keys in src/services', () => {
      const servicesDir = path.resolve(process.cwd(), 'src/services');
      const files = fs.readdirSync(servicesDir);

      files.forEach((file) => {
        if (file.endsWith('.ts') || file.endsWith('.tsx')) {
          const content = fs.readFileSync(path.join(servicesDir, file), 'utf-8');
          expect(content).not.toContain('https://fcm.googleapis.com/fcm/send/sub-');
          expect(content).not.toContain('BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QT9h0qvqUKQD7ZWO8mn2o');
        }
      });
    });
  });

  describe('4. Database Migration 034 & 035 Security & Schema Compliance', () => {
    it('migration 034 should define upsert_my_push_subscription with SECURITY DEFINER and current_profile_id', () => {
      const migrationPath = path.resolve(
        process.cwd(),
        'supabase/migrations/034_web_push_delivery_pipeline.sql'
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, 'utf-8');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.upsert_my_push_subscription');
      expect(sql).toContain('SECURITY DEFINER');
      expect(sql).toContain('public.current_profile_id()');
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.push_delivery_logs');
      expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
      expect(sql).toContain('CREATE POLICY "View own or admin push logs"');
      expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS pg_net');
      expect(sql).toContain('vault.decrypted_secrets');
    });

    it('migration 035 should define subscribed_roles, purge corrupt mock rows, and prioritize p_profile_id', () => {
      const migrationPath = path.resolve(
        process.cwd(),
        'supabase/migrations/035_mobile_push_profile_and_role_binding.sql'
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, 'utf-8');
      expect(sql).toContain('subscribed_roles TEXT[]');
      expect(sql).toContain('DELETE FROM public.push_subscriptions');
      expect(sql).toContain('p_profile_id');
      expect(sql).toContain('SECURITY DEFINER');
    });
  });

  describe('5. Web Push Diagnostics & Subscription Service', () => {
    it('should produce complete diagnostics object without crashing', async () => {
      const diagnostics = await webPushService.getDiagnostics();
      expect(diagnostics).toBeDefined();
      expect(typeof diagnostics.isPushSupported).toBe('boolean');
      expect(typeof diagnostics.isStandalone).toBe('boolean');
      expect(['android', 'ios', 'desktop', 'unknown']).toContain(diagnostics.platform);
    });

    it('should accumulate multi-role device subscriptions across account switches', () => {
      const firstMerge = webPushService.mergeDeviceRoles(['admin_hr', 'pegawai']);
      expect(firstMerge).toEqual(expect.arrayContaining(['admin_hr', 'pegawai']));

      const secondMerge = webPushService.mergeDeviceRoles(['kepala_divisi', 'pegawai']);
      expect(secondMerge).toEqual(
        expect.arrayContaining(['admin_hr', 'kepala_divisi', 'pegawai'])
      );
    });
  });

  describe('6. Cross-Format Employee Identifier Resolution & Capacitor Android Bridge', () => {
    it('should match emp-095 with bbbbbbbb-0095-0000-0000-000000000095 and hex UUIDs', () => {
      expect(extractEmployeeSequenceNumber('emp-095')).toBe(95);
      expect(extractEmployeeSequenceNumber('bbbbbbbb-0095-0000-0000-000000000095')).toBe(95);
      expect(extractEmployeeSequenceNumber('bbbbbbbb-0095-0000-0000-00000000005f')).toBe(95);

      expect(
        isSameEmployeeIdentifier('emp-095', 'bbbbbbbb-0095-0000-0000-000000000095')
      ).toBe(true);
      expect(
        isSameEmployeeIdentifier('emp-095', 'bbbbbbbb-0095-0000-0000-00000000005f')
      ).toBe(true);
      expect(
        isSameEmployeeIdentifier('emp-095', 'bbbbbbbb-0098-0000-0000-000000000062')
      ).toBe(false);

      const matched = isNotificationMatchedForUser(
        {
          id: 'f6120209-baae-4d5a-8e0f-433cce138af7',
          recipient_id: 'emp-095',
          employee_id: 'emp-095',
          event_type: 'permission.approved',
          title: 'Permohonan Izin Disetujui',
          body: 'Izin Anda disetujui.',
          priority: 'high',
          delivery_channel: 'both',
          delivery_status: 'delivered',
          retry_count: 0,
          read_at: null,
          created_at: new Date().toISOString(),
        },
        {
          userId: '40b8df02-7c20-4270-b385-76c7d2c8dd1d',
          employeeId: 'bbbbbbbb-0095-0000-0000-000000000095',
          roleCodes: ['pegawai'],
        }
      );
      expect(matched).toBe(true);
    });

    it('should build comprehensive employee aliases and invoke native Android Heads-Up bridge when present', async () => {
      const aliases = buildEmployeeAliases(
        '40b8df02-7c20-4270-b385-76c7d2c8dd1d',
        '40b8df02-7c20-4270-b385-76c7d2c8dd1d',
        'bbbbbbbb-0095-0000-0000-000000000095',
        'TYB-IKH-260040'
      );
      expect(aliases).toContain('emp-095');
      expect(aliases).toContain('bbbbbbbb-0095-0000-0000-000000000095');
      expect(aliases).toContain('bbbbbbbb-0095-0000-0000-00000000005f');
      expect(aliases).toContain('40b8df02-7c20-4270-b385-76c7d2c8dd1d');

      const showHeadsUpMock = vi.fn();
      const syncUserContextMock = vi.fn();
      window.TibyanNativeAndroid = {
        showHeadsUp: showHeadsUpMock,
        syncUserContext: syncUserContextMock,
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        isNativeApk: () => true,
      };

      expect(capacitorPushBridge.isNativeAndroidApk()).toBe(true);

      await capacitorPushBridge.syncNativeUserContext({
        userId: '40b8df02-7c20-4270-b385-76c7d2c8dd1d',
        employeeId: 'emp-095',
        roleCodes: ['admin_hr'],
      });
      expect(syncUserContextMock).toHaveBeenCalledTimes(1);

      const triggered = capacitorPushBridge.triggerNativeHeadsUp({
        id: 'notif-native-1',
        recipient_id: 'emp-095',
        event_type: 'permission.approved',
        title: 'Izin Disetujui',
        body: 'Permohonan izin Anda disetujui.',
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        read_at: null,
        action_url: '/permissions',
        created_at: new Date().toISOString(),
      });
      expect(triggered).toBe(true);
      expect(showHeadsUpMock).toHaveBeenCalledWith(
        'notif-native-1',
        'Izin Disetujui',
        'Permohonan izin Anda disetujui.',
        '/permissions'
      );

      delete window.TibyanNativeAndroid;
    });
  });

  describe('7. Closed-App (Swipe from Recent Apps) Persistence', () => {
    const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf-8');
    const javaDir = 'android/app/src/main/java/id/sch/attibyan/employeehub';

    it('migration 036 stores only token hashes, enables RLS and has no client write policies', () => {
      const sql = read('supabase/migrations/036_native_push_devices.sql');
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.native_push_devices');
      expect(sql).toContain('token_hash TEXT NOT NULL UNIQUE');
      expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
      expect(sql).toContain("'sha256'");
      expect(sql).toContain('SECURITY DEFINER');
      expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)\s+TO authenticated/);
      expect(sql).toContain('REVOKE ALL ON public.native_push_devices FROM anon');
    });

    it('push-poll authenticates by device token hash and resolves recipients server-side', () => {
      const src = read('supabase/functions/push-poll/index.ts');
      expect(src).toContain("from('native_push_devices')");
      expect(src).toContain('sha256Hex(token)');
      expect(src).toContain('device_revoked');
      expect(src).toContain("from('role_assignments')");
      // client-supplied roles/aliases must never be trusted
      expect(src).not.toContain('body.role');
      expect(src).not.toContain('body.alias');
    });

    it('service survives swipe-away: onTaskRemoved, alarm, job watchdog, stopWithTask=false', () => {
      const service = read(`${javaDir}/TibyanPushService.java`);
      expect(service).toContain('public void onTaskRemoved');
      expect(service).toContain('setAndAllowWhileIdle');
      expect(service).toContain('START_STICKY');
      expect(read(`${javaDir}/TibyanKeepAliveJobService.java`)).toContain('setPersisted(true)');
      const manifest = read('android/app/src/main/AndroidManifest.xml');
      expect(manifest).toContain('android:stopWithTask="false"');
      expect(manifest).toContain('TibyanKeepAliveJobService');
      expect(manifest).toContain('FOREGROUND_SERVICE_DATA_SYNC');
    });

    it('logout clears the native context and revokes the local device token', async () => {
      const clearMock = vi.fn();
      window.TibyanNativeAndroid = {
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        clearUserContext: clearMock,
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        isNativeApk: () => true,
      };
      const profileId = '40b8df02-7c20-4270-b385-76c7d2c8dd1d';
      localStorage.setItem(
        'tibyan_native_device_tokens_v1',
        JSON.stringify({ [profileId]: 'a'.repeat(64) })
      );
      await capacitorPushBridge.clearNativeUserContext(profileId);
      expect(clearMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(localStorage.getItem('tibyan_native_device_tokens_v1') || '{}')).toEqual({});
      delete window.TibyanNativeAndroid;
    });
  });

  describe('8. Lockscreen Screen-Wake & FullScreenIntent Architecture', () => {
    it('declares TibyanWakeScreenActivity with transparent theme and lockscreen display attributes', () => {
      const manifest = read('android/app/src/main/AndroidManifest.xml');
      expect(manifest).toContain('TibyanWakeScreenActivity');
      expect(manifest).toContain('android:theme="@android:style/Theme.Translucent.NoTitleBar"');
      expect(manifest).toContain('android:showWhenLocked="true"');
      expect(manifest).toContain('android:turnScreenOn="true"');
      expect(manifest).toContain('android.permission.USE_FULL_SCREEN_INTENT');

      const wakeActivity = read(`${javaDir}/TibyanWakeScreenActivity.java`);
      expect(wakeActivity).toContain('class TibyanWakeScreenActivity extends Activity');
      expect(wakeActivity).toContain('setShowWhenLocked(true)');
      expect(wakeActivity).toContain('setTurnScreenOn(true)');
      expect(wakeActivity).toContain('FLAG_SHOW_WHEN_LOCKED');
      expect(wakeActivity).toContain('FLAG_TURN_SCREEN_ON');
      expect(wakeActivity).toContain('acquireScreenWakeLock');
      expect(wakeActivity).toContain('overridePendingTransition(0, 0)');
    });

    it('TibyanNotificationHelper avoids illegal WakeLock flags, configures 6 MP3 channels, and binds fullScreenIntent', () => {
      const helper = read(`${javaDir}/TibyanNotificationHelper.java`);

      // Bug 1 Fix: Must not combine PARTIAL_WAKE_LOCK with ACQUIRE_CAUSES_WAKEUP
      expect(helper).not.toContain('PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP');
      expect(helper).toContain('PowerManager.SCREEN_BRIGHT_WAKE_LOCK');
      expect(helper).toContain('PowerManager.ACQUIRE_CAUSES_WAKEUP');

      // Bug 2 & 4 Fix: Dedicated stage/announcement/general channels, PRIORITY_MAX, CATEGORY_MESSAGE, and setFullScreenIntent
      expect(helper).toContain('tibyan_cuti_tahap_1_v1');
      expect(helper).toContain('tibyan_cuti_tahap_4_v1');
      expect(helper).toContain('tibyan_pengumuman_v1');
      expect(helper).toContain('tibyan_notifikasi_umum_v1');
      expect(helper).toContain('deleteNotificationChannel("tibyan_urgent_heads_up_v7")');
      expect(helper).toContain('setFullScreenIntent');
      expect(helper).toContain('TibyanWakeScreenActivity.class');
      expect(helper).toContain('NotificationCompat.PRIORITY_MAX');
      expect(helper).toContain('NotificationCompat.CATEGORY_MESSAGE');
      expect(helper).toContain('ch.setBypassDnd(true)');

      // Bug 3 Fix: demoteHeadsUpToShade guarded against sleeping screen or locked keyguard
      expect(helper).toContain('isInteractive && !isKeyguardLocked');
      expect(helper).toContain('isKeyguardLocked()');
    });

    it('Service Worker sets requireInteraction=false and schedules 2.6s mobile shade retract', () => {
      const sw = read('public/sw.js');
      expect(sw).toContain('requireInteraction: false');
      expect(sw).not.toContain('requireInteraction: !hasVisibleClient');
      expect(sw).toContain('scheduleSwMobileShadeRetract');
      expect(sw).toContain('[350, 120, 350, 120, 450]');
    });
  });

  describe('9. Google Play Protect & Enhanced Fraud Protection Compliance', () => {
    const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf-8');
    const javaDir = 'android/app/src/main/java/id/sch/attibyan/employeehub';

    it('enforces network security config and disables cleartext traffic', () => {
      const manifest = read('android/app/src/main/AndroidManifest.xml');
      expect(manifest).toContain('android:usesCleartextTraffic="false"');
      expect(manifest).toContain('android:networkSecurityConfig="@xml/network_security_config"');

      const netSec = read('android/app/src/main/res/xml/network_security_config.xml');
      expect(netSec).toContain('cleartextTrafficPermitted="false"');
      expect(netSec).toContain('<domain includeSubdomains="true">localhost</domain>');
    });

    it('purges malware heuristic triggers (AudioTrack, WifiLock, restricted permissions)', () => {
      const service = read(`${javaDir}/TibyanPushService.java`);
      expect(service).not.toContain('AudioTrack');
      expect(service).not.toContain('sSilentAudioTrack');
      expect(service).not.toContain('WifiLock');
      expect(service).not.toContain('WIFI_MODE_FULL_HIGH_PERF');

      const manifest = read('android/app/src/main/AndroidManifest.xml');
      expect(manifest).not.toContain('FOREGROUND_SERVICE_MEDIA_PLAYBACK');
      expect(manifest).not.toContain('FOREGROUND_SERVICE_SPECIAL_USE');
      expect(manifest).not.toContain('FOREGROUND_SERVICE_CONNECTED_DEVICE');
      expect(manifest).not.toContain('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
      expect(manifest).not.toContain('USE_EXACT_ALARM');
      expect(manifest).not.toContain('SCHEDULE_EXACT_ALARM');
      expect(manifest).not.toContain('CHANGE_WIFI_STATE');
      expect(manifest).not.toContain('CHANGE_NETWORK_STATE');
    });

    it('configures production hardened v2+v3+v4 signing (minSdk 24+) and assembleRelease pipeline', () => {
      const gradle = read('android/app/build.gradle');
      expect(gradle).toContain('signingConfigs');
      expect(gradle).toContain('storeFile file(\'tibyan-release.keystore\')');
      expect(gradle).toContain('v1SigningEnabled false');
      expect(gradle).toContain('v2SigningEnabled true');
      expect(gradle).toContain('enableV3Signing true');
      expect(gradle).toContain('enableV4Signing true');

      const buildScript = read('scripts/build-android-apk.ps1');
      expect(buildScript).toContain('assembleRelease');
      expect(buildScript).toContain('app-release.apk');
      expect(buildScript).not.toContain('app-debug.apk');
    });
  });

  describe('10. Custom Notification Ringtones (Tahap 1-4 Cuti, Pengumuman, Notifikasi Umum across Web/PWA & APK)', () => {
    beforeEach(() => {
      resetNotificationSoundStateForTests();
      notificationService._resetMockStore();
    });

    it('bundles identical MP3 ringtones from notification ringtones folder into public/ringtones and Android res/raw', () => {
      const pairs = [
        {
          src: 'notification ringtones/Tahap 1 Cuti.mp3',
          web: 'public/ringtones/tahap-1-cuti.mp3',
          raw: 'android/app/src/main/res/raw/notif_cuti_tahap_1.mp3',
        },
        {
          src: 'notification ringtones/Tahap 2 Cuti.mp3',
          web: 'public/ringtones/tahap-2-cuti.mp3',
          raw: 'android/app/src/main/res/raw/notif_cuti_tahap_2.mp3',
        },
        {
          src: 'notification ringtones/Tahap 3 Cuti.mp3',
          web: 'public/ringtones/tahap-3-cuti.mp3',
          raw: 'android/app/src/main/res/raw/notif_cuti_tahap_3.mp3',
        },
        {
          src: 'notification ringtones/Tahap 4 Cuti.mp3',
          web: 'public/ringtones/tahap-4-cuti.mp3',
          raw: 'android/app/src/main/res/raw/notif_cuti_tahap_4.mp3',
        },
        {
          src: 'notification ringtones/Pengumuman.mp3',
          web: 'public/ringtones/pengumuman.mp3',
          raw: 'android/app/src/main/res/raw/notif_pengumuman.mp3',
        },
        {
          src: 'notification ringtones/Notifikasi Umum.mp3',
          web: 'public/ringtones/notifikasi-umum.mp3',
          raw: 'android/app/src/main/res/raw/notif_umum.mp3',
        },
      ];

      for (const pair of pairs) {
        const srcBuf = fs.readFileSync(path.resolve(process.cwd(), pair.src));
        const webBuf = fs.readFileSync(path.resolve(process.cwd(), pair.web));
        const rawBuf = fs.readFileSync(path.resolve(process.cwd(), pair.raw));
        expect(srcBuf.length).toBeGreaterThan(20_000);
        expect(webBuf.equals(srcBuf)).toBe(true);
        expect(rawBuf.equals(srcBuf)).toBe(true);
      }
    });

    it('resolves exact sound variants & MP3 paths for leave approval stages 1-4, announcements, and general alerts', () => {
      // Stage 1 approved
      expect(
        resolveNotificationSoundVariant({
          event_type: 'leave.approved',
          title: 'Cuti Disetujui Tahap 1',
          body: 'Pengajuan cuti Anda disetujui (Persetujuan Kepala Unit) dan dilanjutkan ke tahap berikutnya.',
          deduplication_key: 'leave.approved:req-1:step-1:emp-1',
        })
      ).toBe('leave_stage_1');
      expect(getNotificationSoundUrl('leave_stage_1')).toBe('/ringtones/tahap-1-cuti.mp3');
      expect(getAndroidNotificationChannelId('leave_stage_1')).toBe('tibyan_cuti_tahap_1_v1');

      // Stage 2 approved
      expect(
        resolveNotificationSoundVariant({
          event_type: 'leave.approved',
          title: 'Cuti Disetujui Tahap 2',
          deduplication_key: 'leave.approved:req-1:step-2:emp-1',
        })
      ).toBe('leave_stage_2');
      expect(getNotificationSoundUrl('leave_stage_2')).toBe('/ringtones/tahap-2-cuti.mp3');

      // Stage 3 approved (both 4-stage intermediate & 3-stage final)
      expect(
        resolveNotificationSoundVariant({
          event_type: 'leave.approved',
          title: 'Cuti Disetujui Tahap 3',
          deduplication_key: 'leave.approved:req-1:step-3:emp-1',
        })
      ).toBe('leave_stage_3');
      expect(
        resolveNotificationSoundVariant({
          event_type: 'leave.approved',
          title: 'Pengajuan Cuti Disetujui',
          body: 'Pengajuan cuti Anda selama 2 hari telah disetujui penuh pada Tahap 3 (Verifikasi & Pencatatan Kuota Admin HR).',
          deduplication_key: 'leave.approved:req-3stage:final:emp-1',
        })
      ).toBe('leave_stage_3');
      expect(getNotificationSoundUrl('leave_stage_3')).toBe('/ringtones/tahap-3-cuti.mp3');

      // Stage 4 approved (4-stage final)
      expect(
        resolveNotificationSoundVariant({
          event_type: 'leave.approved',
          title: 'Pengajuan Cuti Disetujui',
          body: 'Pengajuan cuti Anda selama 3 hari telah disetujui penuh pada Tahap 4 (Verifikasi & Pencatatan Kuota Admin HR).',
          deduplication_key: 'leave.approved:req-4stage:final:emp-1',
        })
      ).toBe('leave_stage_4');
      expect(getNotificationSoundUrl('leave_stage_4')).toBe('/ringtones/tahap-4-cuti.mp3');

      // Announcements
      expect(
        resolveNotificationSoundVariant({
          event_type: 'announcement.published',
          title: 'Pengumuman Baru: Jadwal Rapat Yayasan',
        })
      ).toBe('announcement');
      expect(getNotificationSoundUrl('announcement')).toBe('/ringtones/pengumuman.mp3');
      expect(getAndroidNotificationChannelId('announcement')).toBe('tibyan_pengumuman_v1');

      // All other notifications (including leave.submitted queue even with :step-2:, leave.rejected, permission, payroll, prayer) -> general
      expect(
        resolveNotificationSoundVariant({
          event_type: 'leave.submitted',
          title: 'Antrean Persetujuan Cuti',
          body: 'Pengajuan cuti memerlukan persetujuan Anda (Persetujuan Kepala Divisi).',
          deduplication_key: 'leave.submitted:req-1:step-2:kepala_divisi',
        })
      ).toBe('general');
      expect(
        resolveNotificationSoundVariant({
          event_type: 'leave.rejected',
          title: 'Pengajuan Cuti Ditolak',
          body: 'Pengajuan cuti Anda tidak disetujui pada Tahap 2.',
        })
      ).toBe('general');
      expect(
        resolveNotificationSoundVariant({
          event_type: 'permission.approved',
          title: 'Izin Disetujui Tahap Awal',
        })
      ).toBe('general');
      expect(resolveNotificationSoundVariant({ event_type: 'paycheck.published', priority: 'high' })).toBe('general');
      expect(resolveNotificationSoundVariant({ event_type: 'prayer.time_entered', id: 'prayer-subuh-2026-11-18' })).toBe('general');
      expect(getNotificationSoundUrl('general')).toBe('/ringtones/notifikasi-umum.mp3');
      expect(getAndroidNotificationChannelId('general')).toBe('tibyan_notifikasi_umum_v1');

      // Server Edge Function Web Push payload resolver parity
      expect(
        resolveWebPushSoundVariant({
          event_type: 'leave.approved',
          title: 'Pengajuan Cuti Disetujui',
          body: 'Disetujui penuh pada Tahap 3.',
        })
      ).toBe('leave_stage_3');
      expect(
        resolveWebPushSoundVariant({
          event_type: 'announcement.published',
          title: 'Pengumuman Baru',
        })
      ).toBe('announcement');
      expect(
        resolveWebPushSoundVariant({
          event_type: 'permission.submitted',
          title: 'Permohonan Izin Baru',
        })
      ).toBe('general');
    });

    it('plays exact MP3 ringtones via HTML5 Audio, enforces deduplication/cooldown/pref, and falls back to WebAudio when Audio is unavailable', () => {
      const playAudioMock = vi.fn().mockResolvedValue(undefined);
      const audioCtorMock = vi.fn(function (src: string) {
        return {
          src,
          loop: true,
          volume: 1,
          preload: 'none',
          currentTime: 0,
          pause: vi.fn(),
          onended: null as (() => void) | null,
          play: playAudioMock,
        };
      });
      const createdOscillators: number[] = [];
      class MockAudioContext {
        state: AudioContextState = 'running';
        currentTime = 1.0;
        destination = {};
        resume = vi.fn().mockResolvedValue(undefined);
        createGain = vi.fn(() => ({
          gain: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
        }));
        createOscillator = vi.fn(() => ({
          type: 'sine' as OscillatorType,
          frequency: { setValueAtTime: vi.fn((freq: number) => createdOscillators.push(freq)) },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          disconnect: vi.fn(),
          onended: null as (() => void) | null,
        }));
      }

      const origAudioContext = (window as unknown as { AudioContext?: unknown }).AudioContext;
      const origAudio = (window as unknown as { Audio?: unknown }).Audio;
      Object.defineProperty(window, 'Audio', {
        value: audioCtorMock,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(window, 'AudioContext', {
        value: MockAudioContext,
        configurable: true,
        writable: true,
      });

      try {
        expect(isNotificationSoundEnabled()).toBe(true);
        expect(
          playDistinctiveNotificationSound({
            variant: 'leave_stage_1',
            notificationId: 'notif-ringtone-1',
          })
        ).toBe(true);
        expect(audioCtorMock).toHaveBeenCalledWith(NOTIFICATION_SOUND_PATHS.leave_stage_1);
        expect(playAudioMock).toHaveBeenCalledTimes(1);

        // Same notificationId is deduplicated
        expect(
          playDistinctiveNotificationSound({
            variant: 'leave_stage_1',
            notificationId: 'notif-ringtone-1',
          })
        ).toBe(false);

        // Cooldown blocks immediate second sound unless forced
        expect(
          playDistinctiveNotificationSound({
            variant: 'announcement',
            notificationId: 'notif-ringtone-2',
          })
        ).toBe(false);
        expect(
          playDistinctiveNotificationSound({
            variant: 'announcement',
            notificationId: 'notif-ringtone-ann-force',
            force: true,
          })
        ).toBe(true);
        expect(audioCtorMock).toHaveBeenLastCalledWith('/ringtones/pengumuman.mp3');

        // Respects user disable toggle when not forced
        setNotificationSoundEnabled(false);
        expect(isNotificationSoundEnabled()).toBe(false);
        expect(
          playDistinctiveNotificationSound({
            variant: 'general',
            notificationId: 'notif-ringtone-disabled',
          })
        ).toBe(false);
        setNotificationSoundEnabled(true);

        // Fallback to WebAudio synthesizer when HTML5 Audio constructor throws
        resetNotificationSoundStateForTests();
        Object.defineProperty(window, 'Audio', {
          value: undefined,
          configurable: true,
          writable: true,
        });
        const fallbackPlayed = playDistinctiveNotificationSound({
          variant: 'leave_stage_4',
          notificationId: 'notif-ringtone-webaudio-fallback',
        });
        expect(fallbackPlayed).toBe(true);
        expect(createdOscillators.length).toBeGreaterThan(0);
      } finally {
        Object.defineProperty(window, 'AudioContext', {
          value: origAudioContext,
          configurable: true,
          writable: true,
        });
        if (origAudio !== undefined) {
          Object.defineProperty(window, 'Audio', {
            value: origAudio,
            configurable: true,
            writable: true,
          });
        }
      }
    });

    it('plays matching stage/general/announcement MP3 ringtone during notificationService.triggerOsNotification on Web/Desktop/PWA', async () => {
      const playAudioMock = vi.fn().mockResolvedValue(undefined);
      const audioCtorMock = vi.fn(function (src: string) {
        return {
          src,
          loop: false,
          volume: 0.9,
          preload: 'auto',
          currentTime: 0,
          pause: vi.fn(),
          onended: null,
          play: playAudioMock,
        };
      });
      const origAudioContext = (window as unknown as { AudioContext?: unknown }).AudioContext;
      const origAudio = (window as unknown as { Audio?: unknown }).Audio;
      const origNotification = window.Notification;
      const showNotificationMock = vi.fn().mockResolvedValue(undefined);

      Object.defineProperty(window, 'AudioContext', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(window, 'Audio', {
        value: audioCtorMock,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(window, 'Notification', {
        value: Object.assign(vi.fn(), {
          permission: 'granted',
          requestPermission: vi.fn().mockResolvedValue('granted'),
        }),
        configurable: true,
        writable: true,
      });
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          ready: Promise.resolve({
            showNotification: showNotificationMock,
          }),
        },
        configurable: true,
        writable: true,
      });

      try {
        const leaveStage3Result = await notificationService.triggerOsNotification(
          {
            id: 'desktop-sound-push-stage3',
            recipient_id: 'user-current',
            event_type: 'leave.approved',
            title: 'Cuti Disetujui Tahap 3',
            body: 'Pengajuan cuti Anda disetujui (Persetujuan Pimpinan Pesantren) dan dilanjutkan ke tahap berikutnya.',
            priority: 'normal',
            delivery_channel: 'both',
            delivery_status: 'delivered',
            retry_count: 0,
            created_at: new Date().toISOString(),
            action_url: '/leave',
          },
          { force: true }
        );
        expect(leaveStage3Result).toBe(true);
        expect(audioCtorMock).toHaveBeenCalledWith('/ringtones/tahap-3-cuti.mp3');
        expect(playAudioMock).toHaveBeenCalledTimes(1);
      } finally {
        Object.defineProperty(window, 'AudioContext', {
          value: origAudioContext,
          configurable: true,
          writable: true,
        });
        if (origAudio !== undefined) {
          Object.defineProperty(window, 'Audio', {
            value: origAudio,
            configurable: true,
            writable: true,
          });
        }
        Object.defineProperty(window, 'Notification', {
          value: origNotification,
          configurable: true,
          writable: true,
        });
      }
    });

    it('wires all 6 MP3 ringtone caches + variant resolver in sw.js and native non-looping channels/MediaPlayer in Android Java layer', () => {
      const sw = read('public/sw.js');
      expect(sw).toContain("'/ringtones/tahap-1-cuti.mp3'");
      expect(sw).toContain("'/ringtones/tahap-2-cuti.mp3'");
      expect(sw).toContain("'/ringtones/tahap-3-cuti.mp3'");
      expect(sw).toContain("'/ringtones/tahap-4-cuti.mp3'");
      expect(sw).toContain("'/ringtones/pengumuman.mp3'");
      expect(sw).toContain("'/ringtones/notifikasi-umum.mp3'");
      expect(sw).toContain('resolveSwNotificationSoundVariant');
      expect(sw).toContain('playSound: true');
      expect(sw).toContain('TIBYAN_PLAY_NOTIFICATION_SOUND');

      const helper = read(`${javaDir}/TibyanNotificationHelper.java`);
      expect(helper).toContain('R.raw.notif_cuti_tahap_1');
      expect(helper).toContain('R.raw.notif_cuti_tahap_2');
      expect(helper).toContain('R.raw.notif_cuti_tahap_3');
      expect(helper).toContain('R.raw.notif_cuti_tahap_4');
      expect(helper).toContain('R.raw.notif_pengumuman');
      expect(helper).toContain('R.raw.notif_umum');
      expect(helper).toContain('resolveNotificationSoundVariant');
      expect(helper).toContain('resolveNotificationChannelId');
      expect(helper).toContain('playDistinctiveNativeChime');
      expect(helper).toContain('setLooping(false)');
      expect(helper).not.toContain('setLooping(true)');

      const bridge = read(`${javaDir}/TibyanJsBridge.java`);
      expect(bridge).toContain('showHeadsUpWithSound');

      const poller = read(`${javaDir}/TibyanNotificationPoller.java`);
      expect(poller).toContain('event_type,deduplication_key');
    });

    it('dispatches exact stage 1..4 ringtone variants across real 4-stage and 3-stage leaveService approvals while queues stay general', async () => {
      const dispatchSpy = vi.spyOn(notificationService, 'dispatchNotification');
      saveStoredEmployees([
        {
          id: 'emp-ring-staff',
          institution_id: '11111111-1111-1111-1111-111111111111',
          employee_code: 'RNG-001',
          full_name: 'Staf Uji Ringtone',
          gender: 'L',
          email: 'rng001@attibyan.invalid',
          employment_status: 'permanent',
          joined_date: '2024-01-01',
          active: true,
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z',
          primary_assignment: {
            id: 'asg-rng-1',
            employee_id: 'emp-ring-staff',
            institution_id: '11111111-1111-1111-1111-111111111111',
            unit_id: 'unit-rng-1',
            position_id: 'pos-rng-1',
            is_primary: true,
            effective_from: '2024-01-01',
            created_at: '2024-01-01T00:00:00.000Z',
            unit: { id: 'unit-rng-1', division_id: 'div-rng-1', code: 'URNG', name: 'Unit Uji' },
            division: { id: 'div-rng-1', code: 'DRNG', name: 'Divisi Uji' },
            position: { id: 'pos-rng-1', code: 'PRNG-1', name: 'Guru Tahfidz' },
          },
        },
        {
          id: 'emp-ring-kaunit',
          institution_id: '11111111-1111-1111-1111-111111111111',
          employee_code: 'RNG-002',
          full_name: 'Kepala Unit Uji Ringtone',
          gender: 'L',
          email: 'rng002@attibyan.invalid',
          employment_status: 'permanent',
          joined_date: '2024-01-01',
          active: true,
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z',
          primary_assignment: {
            id: 'asg-rng-2',
            employee_id: 'emp-ring-kaunit',
            institution_id: '11111111-1111-1111-1111-111111111111',
            unit_id: 'unit-rng-1',
            position_id: 'pos-rng-2',
            is_primary: true,
            effective_from: '2024-01-01',
            created_at: '2024-01-01T00:00:00.000Z',
            unit: { id: 'unit-rng-1', division_id: 'div-rng-1', code: 'URNG', name: 'Unit Uji' },
            division: { id: 'div-rng-1', code: 'DRNG', name: 'Divisi Uji' },
            position: { id: 'pos-rng-2', code: 'PRNG-2', name: 'Kepala Unit Asrama' },
          },
        },
      ]);

      // 4-stage workflow (Staff): Tahap 1 -> 2 -> 3 -> 4 (final)
      const req4 = await leaveService.createLeaveRequest({
        employee_id: 'emp-ring-staff',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-1',
        start_date: '2026-12-20',
        end_date: '2026-12-21',
        reason: 'Keperluan keluarga uji 4 tahap',
      });
      await leaveService.processApprovalStep({
        request_id: req4.id,
        action: 'approve',
        actor_profile_id: 'prof-ku',
        actor_roles: ['kepala_unit'],
      });
      await leaveService.processApprovalStep({
        request_id: req4.id,
        action: 'approve',
        actor_profile_id: 'prof-kd',
        actor_roles: ['kepala_divisi'],
      });
      await leaveService.processApprovalStep({
        request_id: req4.id,
        action: 'approve',
        actor_profile_id: 'prof-pm',
        actor_roles: ['pimpinan_pesantren'],
      });
      await leaveService.processApprovalStep({
        request_id: req4.id,
        action: 'approve',
        actor_profile_id: 'prof-hr',
        actor_roles: ['admin_hr'],
      });

      const req4ApprovedVariants = dispatchSpy.mock.calls
        .map((c) => c[0])
        .filter((ev) => ev.entity_id === req4.id && ev.event_type === 'leave.approved')
        .map((ev) => resolveNotificationSoundVariant(ev));
      expect(req4ApprovedVariants).toEqual([
        'leave_stage_1',
        'leave_stage_2',
        'leave_stage_3',
        'leave_stage_4',
      ]);

      const req4QueueVariants = dispatchSpy.mock.calls
        .map((c) => c[0])
        .filter((ev) => ev.entity_id === req4.id && ev.event_type === 'leave.submitted')
        .map((ev) => resolveNotificationSoundVariant(ev));
      expect(req4QueueVariants.length).toBeGreaterThanOrEqual(4);
      expect(req4QueueVariants.every((v) => v === 'general')).toBe(true);

      // 3-stage workflow (Kepala Unit): Tahap 1 -> 2 -> 3 (final)
      const req3 = await leaveService.createLeaveRequest({
        employee_id: 'emp-ring-kaunit',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-1',
        start_date: '2026-12-23',
        end_date: '2026-12-24',
        reason: 'Keperluan keluarga uji 3 tahap',
      });
      await leaveService.processApprovalStep({
        request_id: req3.id,
        action: 'approve',
        actor_profile_id: 'prof-kd',
        actor_roles: ['kepala_divisi'],
      });
      await leaveService.processApprovalStep({
        request_id: req3.id,
        action: 'approve',
        actor_profile_id: 'prof-pm',
        actor_roles: ['pimpinan_pesantren'],
      });
      await leaveService.processApprovalStep({
        request_id: req3.id,
        action: 'approve',
        actor_profile_id: 'prof-hr',
        actor_roles: ['admin_hr'],
      });

      const req3ApprovedVariants = dispatchSpy.mock.calls
        .map((c) => c[0])
        .filter((ev) => ev.entity_id === req3.id && ev.event_type === 'leave.approved')
        .map((ev) => resolveNotificationSoundVariant(ev));
      expect(req3ApprovedVariants).toEqual([
        'leave_stage_1',
        'leave_stage_2',
        'leave_stage_3',
      ]);
      dispatchSpy.mockRestore();
    });
  });
});
