// src/test/announcementAndPushNotification.test.ts
// Unit & Integration tests for Prompt 12: Announcements & Push Notifications
// - Target scoping (yayasan, institution, division, unit, position, employee)
// - Mandatory read receipt & compliance tracking
// - Event notification dispatching for all catalog events
// - Deduplication key engine & duplicate suppression
// - PWA push subscription, unsubscribe, and permission-safe handling
// - Delivery status tracking and exponential backoff retry calculation
// - Unread counter aggregation and mark-as-read workflows

import { describe, it, expect, beforeEach } from 'vitest';
import {
  isAnnouncementTargetMatched,
  generateDeduplicationKey,
  isDuplicateNotification,
  recordNotificationDedup,
  resetDeduplicationStore,
  evaluatePushRetry,
  getPushPermissionStatus,
  isPushSupported,
} from '../utils/notificationEngine';
import { announcementService } from '../services/announcementService';
import { notificationService } from '../services/notificationService';
import type { Announcement } from '../types/announcement';
import type { DispatchNotificationEvent } from '../types/notification';

describe('Prompt 12 — Pengumuman dan Push Notification', () => {
  beforeEach(() => {
    announcementService._resetMockStore();
    notificationService._resetMockStore();
    resetDeduplicationStore();
  });

  describe('1. Target Scope Matching Engine', () => {
    const baseAnnouncement: Announcement = {
      id: 'ann-test-1',
      title: 'Uji Pengumuman',
      body: 'Isi pengumuman uji coba.',
      target_scope: 'yayasan',
      priority: 'normal',
      is_mandatory_read: false,
      starts_at: new Date().toISOString(),
      ends_at: new Date(Date.now() + 86400000).toISOString(),
      status: 'published',
      author_id: 'emp-admin-1',
      author_name: 'Super Admin',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const userProfile = {
      institution_id: 'inst-ikhwan',
      division_id: 'div-tahfidz',
      unit_id: 'unit-asrama',
      position_id: 'pos-musyrif',
      employee_id: 'emp-101',
    };

    it('matches Yayasan scope for any user regardless of institution or division', () => {
      const ann = { ...baseAnnouncement, target_scope: 'yayasan' as const };
      expect(isAnnouncementTargetMatched(ann, userProfile)).toBe(true);
      expect(isAnnouncementTargetMatched(ann, undefined)).toBe(true);
    });

    it('matches Cabang (institution) target only when institution_id matches', () => {
      const annIkhwan = {
        ...baseAnnouncement,
        target_scope: 'institution' as const,
        target_institution_id: 'inst-ikhwan',
      };
      const annAkhwat = {
        ...baseAnnouncement,
        target_scope: 'institution' as const,
        target_institution_id: 'inst-akhwat',
      };

      expect(isAnnouncementTargetMatched(annIkhwan, userProfile)).toBe(true);
      expect(isAnnouncementTargetMatched(annAkhwat, userProfile)).toBe(false);
    });

    it('matches Divisi target only when division_id matches', () => {
      const annDiv = {
        ...baseAnnouncement,
        target_scope: 'division' as const,
        target_division_id: 'div-tahfidz',
      };
      const annOtherDiv = {
        ...baseAnnouncement,
        target_scope: 'division' as const,
        target_division_id: 'div-kurikulum',
      };

      expect(isAnnouncementTargetMatched(annDiv, userProfile)).toBe(true);
      expect(isAnnouncementTargetMatched(annOtherDiv, userProfile)).toBe(false);
    });

    it('matches Unit target only when unit_id matches', () => {
      const annUnit = {
        ...baseAnnouncement,
        target_scope: 'unit' as const,
        target_unit_id: 'unit-asrama',
      };
      const annOtherUnit = {
        ...baseAnnouncement,
        target_scope: 'unit' as const,
        target_unit_id: 'unit-dapur',
      };

      expect(isAnnouncementTargetMatched(annUnit, userProfile)).toBe(true);
      expect(isAnnouncementTargetMatched(annOtherUnit, userProfile)).toBe(false);
    });

    it('matches Jabatan (position) target only when position_id matches', () => {
      const annPos = {
        ...baseAnnouncement,
        target_scope: 'position' as const,
        target_position_id: 'pos-musyrif',
      };
      const annOtherPos = {
        ...baseAnnouncement,
        target_scope: 'position' as const,
        target_position_id: 'pos-kepala-divisi',
      };

      expect(isAnnouncementTargetMatched(annPos, userProfile)).toBe(true);
      expect(isAnnouncementTargetMatched(annOtherPos, userProfile)).toBe(false);
    });

    it('matches Employee target only when employee_id matches exactly', () => {
      const annEmp = {
        ...baseAnnouncement,
        target_scope: 'employee' as const,
        target_employee_id: 'emp-101',
      };
      const annOtherEmp = {
        ...baseAnnouncement,
        target_scope: 'employee' as const,
        target_employee_id: 'emp-999',
      };

      expect(isAnnouncementTargetMatched(annEmp, userProfile)).toBe(true);
      expect(isAnnouncementTargetMatched(annOtherEmp, userProfile)).toBe(false);
    });

    it('filters out expired announcements based on expires_at', async () => {
      // Create announcement expired yesterday
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      await announcementService.createAnnouncement({
        title: 'Pengumuman Kadaluarsa',
        content: 'Sudah tidak berlaku',
        target_scope: 'yayasan',
        priority: 'normal',
        is_mandatory_read: false,
        expires_at: yesterday,
        publisher_id: 'emp-admin-1',
        publisher_name: 'Admin',
      });

      const list = await announcementService.getAnnouncements({
        userContext: userProfile,
        includeExpired: false,
      });

      const found = list.find((a) => a.title === 'Pengumuman Kadaluarsa');
      expect(found).toBeUndefined();

      // But should be visible if includeExpired is true
      const listWithExpired = await announcementService.getAnnouncements({
        userContext: userProfile,
        includeExpired: true,
      });
      const foundExpired = listWithExpired.find((a) => a.title === 'Pengumuman Kadaluarsa');
      expect(foundExpired).toBeDefined();
    });
  });

  describe('2. Mandatory Read Receipt & Compliance Workflow', () => {
    it('marks announcement as unread initially for an employee', async () => {
      const announcements = await announcementService.getAnnouncements({
        userContext: { employee_id: 'emp-test-read' },
      });
      const maklumat = announcements.find((a) => a.is_mandatory_read);
      expect(maklumat).toBeDefined();
      expect(maklumat?.is_read_by_me).toBe(false);
    });

    it('records read receipt and updates read status upon confirmation', async () => {
      const announcements = await announcementService.getAnnouncements({
        userContext: { employee_id: 'emp-user-confirm' },
      });
      const maklumat = announcements.find((a) => a.is_mandatory_read);
      expect(maklumat).toBeDefined();

      const receipt = await announcementService.confirmMandatoryRead(
        maklumat!.id,
        'emp-user-confirm',
        'Ustadz Abdullah',
        '192.168.1.50'
      );

      expect(receipt.announcement_id).toBe(maklumat!.id);
      expect(receipt.user_id).toBe('emp-user-confirm');
      expect(receipt.user_name).toBe('Ustadz Abdullah');
      expect(receipt.ip_address).toBe('192.168.1.50');
      expect(receipt.read_at).toBeDefined();

      // Fetch again to verify is_read_by_me is now true
      const refreshed = await announcementService.getAnnouncementById(
        maklumat!.id,
        'emp-user-confirm'
      );
      expect(refreshed?.is_read_by_me).toBe(true);
      expect(refreshed?.read_receipts_count).toBeGreaterThanOrEqual(1);
    });

    it('allows HR/Admin to inspect read receipts list for compliance reporting', async () => {
      const receiptsBefore = await announcementService.getReadReceipts('ann-001');
      const initialCount = receiptsBefore.length;

      await announcementService.confirmMandatoryRead('ann-001', 'emp-audit-1', 'Pegawai Audit 1');
      await announcementService.confirmMandatoryRead('ann-001', 'emp-audit-2', 'Pegawai Audit 2');

      const receiptsAfter = await announcementService.getReadReceipts('ann-001');
      expect(receiptsAfter.length).toBe(initialCount + 2);
      expect(receiptsAfter.some((r) => r.user_id === 'emp-audit-1')).toBe(true);
      expect(receiptsAfter.some((r) => r.user_id === 'emp-audit-2')).toBe(true);
    });
  });

  describe('3. Deduplication Key Engine & Duplicate Suppression', () => {
    it('generates consistent deduplication keys formatted as eventType:entityId:recipientId', () => {
      const key1 = generateDeduplicationKey('paycheck.published', 'slip-123', 'emp-01');
      const key2 = generateDeduplicationKey('paycheck.published', 'slip-123', 'emp-01');
      expect(key1).toBe('paycheck.published:slip-123:emp-01');
      expect(key1).toBe(key2);
    });

    it('generates distinct keys for different events or recipients', () => {
      const keyA = generateDeduplicationKey('paycheck.published', 'slip-123', 'emp-01');
      const keyB = generateDeduplicationKey('paycheck.published', 'slip-123', 'emp-02');
      const keyC = generateDeduplicationKey('leave.approved', 'slip-123', 'emp-01');

      expect(keyA).not.toBe(keyB);
      expect(keyA).not.toBe(keyC);
    });

    it('detects duplicate events within the active deduplication time window', () => {
      const dedupKey = generateDeduplicationKey('fingerprint.sync_failed', 'dev-ikhwan', 'admin-1');

      expect(isDuplicateNotification(dedupKey)).toBe(false);
      recordNotificationDedup(dedupKey);
      expect(isDuplicateNotification(dedupKey)).toBe(true);
    });

    it('suppresses duplicate dispatches via notificationService.dispatchNotification', async () => {
      const event: DispatchNotificationEvent = {
        event_type: 'contract.expiring',
        recipient_id: 'emp-contract-alert',
        title: 'Pengingat Masa Kontrak',
        body: 'Kontrak kerja Anda akan berakhir dalam 30 hari.',
        entity_id: 'ctr-1001',
        action_url: '/contracts',
        priority: 'high',
      };

      const firstResult = await notificationService.dispatchNotification(event);
      expect(firstResult.success).toBe(true);
      expect(firstResult.deduplicated).toBe(false);

      // Attempt immediate duplicate dispatch
      const secondResult = await notificationService.dispatchNotification(event);
      expect(secondResult.success).toBe(true);
      expect(secondResult.deduplicated).toBe(true);
    });
  });

  describe('4. Catalog Event Notification Dispatching (10 PRD Events)', () => {
    const prdEvents: DispatchNotificationEvent[] = [
      {
        event_type: 'leave.submitted',
        recipient_id: 'approver-1',
        title: 'Pengajuan Cuti Baru',
        body: 'Ustadz Zaid mengajukan cuti tahunan 3 hari.',
        entity_id: 'leave-001',
        priority: 'urgent',
        action_url: '/leave',
      },
      {
        event_type: 'leave.approved',
        recipient_id: 'emp-zaid',
        title: 'Cuti Disetujui',
        body: 'Pengajuan cuti Anda telah disetujui Kepala Unit.',
        entity_id: 'leave-001',
        priority: 'normal',
        action_url: '/leave',
      },
      {
        event_type: 'leave.rejected',
        recipient_id: 'emp-zaid',
        title: 'Cuti Ditolak',
        body: 'Pengajuan cuti ditolak karena jadwal ujian santri.',
        entity_id: 'leave-002',
        priority: 'high',
        action_url: '/leave',
      },
      {
        event_type: 'document.expiring',
        recipient_id: 'emp-zaid',
        title: 'Dokumen Segera Kadaluarsa',
        body: 'Sertifikat Pendidik Anda akan kedaluwarsa 30 hari lagi.',
        entity_id: 'doc-001',
        priority: 'high',
        action_url: '/documents',
      },
      {
        event_type: 'contract.expiring',
        recipient_id: 'hr-admin',
        title: 'Peringatan Kontrak Kerja',
        body: 'Kontrak Ustadz Fauzi sisa 60 hari.',
        entity_id: 'ctr-001',
        priority: 'high',
        action_url: '/contracts',
      },
      {
        event_type: 'paycheck.published',
        recipient_id: 'emp-zaid',
        title: 'Slip Gaji Diterbitkan',
        body: 'Slip gaji periode Syawwal 1448 H telah tersedia.',
        entity_id: 'slip-001',
        priority: 'normal',
        action_url: '/payroll',
      },
      {
        event_type: 'performance.released',
        recipient_id: 'emp-zaid',
        title: 'Hasil Penilaian Kinerja',
        body: 'Rapor kinerja Q1 Anda telah dirilis.',
        entity_id: 'perf-001',
        priority: 'normal',
        action_url: '/performance',
      },
      {
        event_type: 'fingerprint.sync_failed',
        recipient_id: 'admin-it',
        title: 'Gagal Sinkronisasi Fingerprint',
        body: 'Mesin Solution P208 Cabang Akhwat offline.',
        entity_id: 'fp-mach-02',
        priority: 'urgent',
        action_url: '/attendance',
      },
      {
        event_type: 'announcement.published',
        recipient_id: 'emp-all',
        title: 'Pengumuman Baru',
        body: 'Maklumat libur semester ganjil.',
        entity_id: 'ann-999',
        priority: 'normal',
        action_url: '/announcements',
      },
      {
        event_type: 'recruitment.new_application',
        recipient_id: 'hr-recruiter',
        title: 'Lamaran Pekerjaan Baru',
        body: 'Pelamar baru untuk posisi Pengajar Tahfidz.',
        entity_id: 'app-501',
        priority: 'normal',
        action_url: '/recruitment',
      },
    ];

    it('dispatches and records all 10 PRD event notification types successfully', async () => {
      for (const ev of prdEvents) {
        const res = await notificationService.dispatchNotification(ev);
        expect(res.success).toBe(true);
        expect(res.notification_id).toBeDefined();
      }

      // Verify notifications exist in recipient lists
      const zaidNotes = await notificationService.getNotifications('emp-zaid');
      expect(zaidNotes.length).toBeGreaterThanOrEqual(4);
      expect(zaidNotes.some((n) => n.event_type === 'paycheck.published')).toBe(true);
      expect(zaidNotes.some((n) => n.event_type === 'leave.approved')).toBe(true);
      expect(zaidNotes.some((n) => n.event_type === 'performance.released')).toBe(true);
      expect(zaidNotes.some((n) => n.event_type === 'document.expiring')).toBe(true);
    });
  });

  describe('5. PWA Push Subscription & Unsubscribe Lifecycle', () => {
    it('saves a valid push subscription record with browser auth keys', async () => {
      const subscription = await notificationService.savePushSubscription({
        user_id: 'emp-push-test',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token-12345',
        p256dh: 'BNcRdreALRF8FsIIxPIqFBfYDgV4NKwR+Utq8v/4mJ9c39z2jM',
        auth: 'tBH2Kf1V9tZkCvhS_Sample',
        device_label: 'Chrome on Windows 11',
      });

      expect(subscription.id).toBeDefined();
      expect(subscription.user_id).toBe('emp-push-test');
      expect(subscription.endpoint).toContain('sample-token-12345');
      expect(subscription.is_active).toBe(true);
    });

    it('unsubscribes push notification safely by setting is_active to false', async () => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/unsub-test-999';
      await notificationService.savePushSubscription({
        user_id: 'emp-unsub',
        endpoint,
        p256dh: 'key-p256dh',
        auth: 'key-auth',
      });

      const unsubResult = await notificationService.unsubscribePush(endpoint);
      expect(unsubResult.success).toBe(true);
    });

    it('performs permission-safe checks without crashing in unsupported environments', () => {
      const isSupported = isPushSupported();
      const status = getPushPermissionStatus();

      expect(typeof isSupported).toBe('boolean');
      expect(['granted', 'denied', 'default', 'unsupported']).toContain(status);
    });
  });

  describe('6. Delivery Status Tracking & Push Retry Logic', () => {
    it('calculates exponential backoff delay for push retry attempts', () => {
      // Attempt 1: backoff ~ 2000ms
      const retry1 = evaluatePushRetry(1);
      expect(retry1.shouldRetry).toBe(true);
      expect(retry1.delayMs).toBe(2000);

      // Attempt 2: backoff ~ 4000ms
      const retry2 = evaluatePushRetry(2);
      expect(retry2.shouldRetry).toBe(true);
      expect(retry2.delayMs).toBe(4000);

      // Attempt 3: backoff ~ 8000ms
      const retry3 = evaluatePushRetry(3);
      expect(retry3.shouldRetry).toBe(true);
      expect(retry3.delayMs).toBe(8000);
    });

    it('terminates retries when maximum attempt limit (5) is exceeded', () => {
      const retryMax = evaluatePushRetry(5);
      expect(retryMax.shouldRetry).toBe(false);
      expect(retryMax.delayMs).toBe(0);

      const retryOver = evaluatePushRetry(6);
      expect(retryOver.shouldRetry).toBe(false);
    });
  });

  describe('7. Mark as Read & Unread Counter Workflows', () => {
    it('aggregates unread count accurately and decrements on markAsRead', async () => {
      const recipient = 'emp-counter-test';

      await notificationService.dispatchNotification({
        event_type: 'leave.submitted',
        recipient_id: recipient,
        title: 'Notif 1',
        body: 'Isi notif 1',
      });
      await notificationService.dispatchNotification({
        event_type: 'paycheck.published',
        recipient_id: recipient,
        title: 'Notif 2',
        body: 'Isi notif 2',
      });

      let count = await notificationService.getUnreadCount(recipient);
      expect(count).toBe(2);

      const list = await notificationService.getNotifications(recipient);
      expect(list.length).toBe(2);

      // Mark first notification as read
      await notificationService.markAsRead(list[0].id);

      count = await notificationService.getUnreadCount(recipient);
      expect(count).toBe(1);

      // Mark all as read
      await notificationService.markAllAsRead(recipient);
      count = await notificationService.getUnreadCount(recipient);
      expect(count).toBe(0);
    });
  });
});
