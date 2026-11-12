// src/test/productionDesktopPushDelivery.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { notificationService } from '../services/notificationService';
import {
  startBackgroundTicker,
  NOTIFICATION_TICKER_WORKER_PATH,
} from '../utils/backgroundPushWorker';
import {
  isNotificationMatchedForUser,
  resetDeduplicationStore,
} from '../utils/notificationEngine';
import type { NotificationRecipientContext } from '../types/notification';

describe('Production Desktop Push Delivery & Hardening', () => {
  let tickerSubscription: { stop: () => void } | null = null;

  beforeEach(() => {
    localStorage.clear();
    resetDeduplicationStore();
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (tickerSubscription) {
      tickerSubscription.stop();
      tickerSubscription = null;
    }
  });

  describe('1. Vercel Security & Asset Configuration (vercel.json)', () => {
    it('should have CSP directives explicitly allowing worker-src self and manifest-src self', () => {
      const vercelJsonPath = path.resolve(process.cwd(), 'vercel.json');
      const vercelJsonContent = fs.readFileSync(vercelJsonPath, 'utf-8');
      const config = JSON.parse(vercelJsonContent);

      expect(config.headers).toBeDefined();
      const allRoutesHeader = config.headers.find(
        (h: { source: string }) => h.source === '/(.*)'
      );
      expect(allRoutesHeader).toBeDefined();

      const cspHeader = allRoutesHeader.headers.find(
        (header: { key: string }) =>
          header.key.toLowerCase() === 'content-security-policy'
      );
      expect(cspHeader).toBeDefined();
      const cspValue = cspHeader.value;

      expect(cspValue).toContain("worker-src 'self'");
      expect(cspValue).toContain("manifest-src 'self'");
    });

    it('should configure cache control no-cache for workers, sw, and manifest', () => {
      const vercelJsonPath = path.resolve(process.cwd(), 'vercel.json');
      const config = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf-8'));

      const workerCacheRule = config.headers.find((h: { source: string }) =>
        h.source.includes('workers/') || h.source.includes('sw.js')
      );
      expect(workerCacheRule).toBeDefined();

      const cacheHeader = workerCacheRule.headers.find(
        (header: { key: string }) =>
          header.key.toLowerCase() === 'cache-control'
      );
      expect(cacheHeader).toBeDefined();
      expect(cacheHeader.value).toContain('no-cache');
    });
  });

  describe('2. Standalone Web Worker Scripts', () => {
    it('notification-ticker.worker.js should exist and listen for START/STOP messages', () => {
      const tickerWorkerPath = path.resolve(
        process.cwd(),
        'public/workers/notification-ticker.worker.js'
      );
      expect(fs.existsSync(tickerWorkerPath)).toBe(true);

      const content = fs.readFileSync(tickerWorkerPath, 'utf-8');
      expect(content).toContain("data.type === 'START'");
      expect(content).toContain("data.type === 'STOP'");
      expect(content).toContain("postMessage('TICK')");
    });

    it('realtime-heartbeat.worker.js should exist and implement Supabase Realtime keepalive protocol', () => {
      const heartbeatWorkerPath = path.resolve(
        process.cwd(),
        'public/workers/realtime-heartbeat.worker.js'
      );
      expect(fs.existsSync(heartbeatWorkerPath)).toBe(true);

      const content = fs.readFileSync(heartbeatWorkerPath, 'utf-8');
      expect(content).toContain("event === 'start'");
      expect(content).toContain("postMessage({ event: 'keepAlive'");
    });
  });

  describe('3. Background Push Worker Initialization & Fallback', () => {
    it('should initialize background push ticker without crashing even in test/JSDOM environment', () => {
      expect(NOTIFICATION_TICKER_WORKER_PATH).toBe('/workers/notification-ticker.worker.js');

      let _tickCount = 0;
      tickerSubscription = startBackgroundTicker(() => {
        _tickCount++;
      }, 100);

      expect(tickerSubscription).toBeDefined();
      expect(typeof tickerSubscription.stop).toBe('function');
    });
  });

  describe('4. Notification Targeting & Multi-ID Resolution', () => {
    const adminHrContext: NotificationRecipientContext = {
      userId: 'user-hr-uuid-1',
      employeeId: 'emp-001',
      roles: ['admin_hr', 'staff'],
      institutionId: '11111111-1111-1111-1111-111111111111',
    };

    const regularStaffContext: NotificationRecipientContext = {
      userId: 'user-teacher-uuid-2',
      employeeId: 'emp-095',
      roles: ['guru_mapel'],
      institutionId: '11111111-1111-1111-1111-111111111111',
    };

    it('should match role-targeted notification (role:admin_hr) for Admin HR only', () => {
      const roleNotif = {
        id: 'notif-1',
        recipient_id: 'role:admin_hr',
        target_role: 'admin_hr',
        target_scope: 'role' as const,
        event_type: 'leave.submitted' as const,
        title: 'Pengajuan Cuti Baru',
        body: 'Pegawai mengajukan cuti',
        institution_id: '11111111-1111-1111-1111-111111111111',
        priority: 'high' as const,
        delivery_channel: 'both' as const,
        delivery_status: 'delivered' as const,
        retry_count: 0,
        read_at: null,
        created_at: new Date().toISOString(),
      };

      expect(isNotificationMatchedForUser(roleNotif, adminHrContext)).toBe(true);
      expect(isNotificationMatchedForUser(roleNotif, regularStaffContext)).toBe(false);
    });

    it('should match broadcast-target notifications for all users in the institution', () => {
      const broadcastNotif = {
        id: 'notif-2',
        recipient_id: 'broadcast-target',
        target_scope: 'broadcast' as const,
        event_type: 'announcement.published' as const,
        title: 'Pengumuman Libur',
        body: 'Libur Idul Fitri',
        institution_id: '11111111-1111-1111-1111-111111111111',
        priority: 'urgent' as const,
        delivery_channel: 'push' as const,
        delivery_status: 'delivered' as const,
        retry_count: 0,
        read_at: null,
        created_at: new Date().toISOString(),
      };

      expect(isNotificationMatchedForUser(broadcastNotif, adminHrContext)).toBe(true);
      expect(isNotificationMatchedForUser(broadcastNotif, regularStaffContext)).toBe(true);
    });

    it('should dispatch role-based notification without errors and record locally', async () => {
      const result = await notificationService.dispatchNotification({
        event_type: 'leave.submitted',
        title: 'Permohonan Izin Baru',
        body: 'BAGUS HIDAYATULLAH mengajukan izin',
        recipient_id: 'role:admin_hr',
        institution_id: '11111111-1111-1111-1111-111111111111',
        priority: 'high',
        channel: 'both',
        action_url: '/permissions',
      });

      expect(result.success).toBe(true);
      expect(result.dispatched).toBe(true);

      const notifications = await notificationService.getNotifications(adminHrContext);
      expect(notifications.some((n) => n.id === result.notification_id)).toBe(true);
    });
  });

  describe('5. Database Migration 033 Compliance', () => {
    it('migration 033 should drop NOT NULL on recipient_id and provide comprehensive RLS policies', () => {
      const migrationPath = path.resolve(
        process.cwd(),
        'supabase/migrations/033_notifications_nullable_recipient_targeting.sql'
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, 'utf-8');
      expect(sql).toContain('ALTER COLUMN recipient_id DROP NOT NULL');
      expect(sql).toContain('CREATE POLICY "Users view relevant notifications"');
      expect(sql).toContain("target_scope = 'broadcast'");
      expect(sql).toContain('target_role');
      expect(sql).toContain('public.current_profile_id()');
    });
  });
});
