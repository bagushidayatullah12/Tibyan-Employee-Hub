// src/test/pushNotificationDeepRootCauseFix.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { notificationService } from '../services/notificationService';
import { permissionService } from '../services/permissionService';
import { leaveService } from '../modules/leave/leaveService';
import { webPushService } from '../services/webPushService';
import { capacitorPushBridge } from '../services/capacitorPushBridge';
import { useAuthStore } from '../stores/useAuthStore';
import { resetDeduplicationStore } from '../utils/notificationEngine';
import * as supabaseModule from '../lib/supabase';
import { supabase } from '../lib/supabase';
import {
  classifyNotificationTarget,
  buildWebPushPayload,
} from '../../supabase/functions/_shared/pushRecipients';
import type { NotificationRecipientContext } from '../types/notification';

const rootDir = path.resolve(__dirname, '../..');
const readWorkspaceFile = (relPath: string) =>
  fs.readFileSync(path.join(rootDir, relPath), 'utf-8');

describe('Push Notification Deep Root-Cause Remediation Suite', () => {
  const originalVisibilityDescriptor = Object.getOwnPropertyDescriptor(
    document,
    'visibilityState'
  );

  beforeEach(() => {
    localStorage.clear();
    resetDeduplicationStore();
    notificationService._resetMockStore();
    permissionService._clearAll();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalVisibilityDescriptor) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityDescriptor);
    } else {
      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
      });
    }
    localStorage.clear();
    resetDeduplicationStore();
    vi.restoreAllMocks();
  });

  describe('1. Instant Realtime Ingestion & Sub-100ms Desktop Announcement Delivery', () => {
    it('ingests realtime notification rows immediately into cache and triggers OS push without polling delay', async () => {
      const showNotificationMock = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('Notification', {
        permission: 'granted',
        requestPermission: vi.fn().mockResolvedValue('granted'),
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

      const employeeCtx: NotificationRecipientContext = {
        userId: '11111111-aaaa-4000-8000-000000000901',
        profileId: '11111111-aaaa-4000-8000-000000000901',
        employeeId: 'bbbbbbbb-0901-0000-0000-000000000385',
        institutionId: '11111111-1111-1111-1111-111111111111',
        roleCodes: ['pegawai'],
      };

      const startTime = performance.now();
      const ingested = await notificationService.ingestRealtimeNotification(
        {
          id: '22222222-bbbb-4000-8000-000000000101',
          recipient_id: null,
          employee_id: null,
          institution_id: '11111111-1111-1111-1111-111111111111',
          target_scope: 'yayasan',
          target_id: null,
          target_role: null,
          event_type: 'announcement.published',
          title: 'Pengumuman Penting Yayasan',
          body: 'Jadwal briefing pekanaan dimajukan.',
          priority: 'high',
          delivery_channel: 'both',
          delivery_status: 'delivered',
          retry_count: 0,
          read_at: null,
          action_url: '/announcements?id=ann-test-1',
          created_at: new Date().toISOString(),
        },
        employeeCtx
      );
      const elapsedMs = performance.now() - startTime;

      expect(ingested).not.toBeNull();
      expect(elapsedMs).toBeLessThan(100);
      expect(showNotificationMock).toHaveBeenCalledTimes(1);
      expect(showNotificationMock).toHaveBeenCalledWith(
        'Pengumuman Penting Yayasan',
        expect.objectContaining({
          body: 'Jadwal briefing pekanaan dimajukan.',
        })
      );

      const list = await notificationService.getNotifications(employeeCtx);
      expect(list.some((n) => n.id === '22222222-bbbb-4000-8000-000000000101')).toBe(true);
    });
  });

  describe('2. Permission & Leave Approvals: Stage Deduplication & No Sender Self-Suppression', () => {
    it('delivers both Kadiv stage-1 approval and Admin HR final approval on leave_campus without dedup collision', async () => {
      const req = await permissionService.createPermission({
        employee_id: 'emp-099',
        employee_code: 'TYB-TEST-099',
        employee_name: 'Ustadz Penguji Izin',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        unit_id: 'u-dik-kur',
        unit_name: 'Kurikulum',
        position_name: 'Guru',
        permission_type: 'leave_campus',
        date: '2026-11-20',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Keperluan dinas eksternal pengujian sistem',
      });

      // Stage 1: Kepala Divisi approves -> status becomes 'pending_hr'
      const afterKadiv = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'usr-kadiv-test',
          approver_name: 'Kadiv Test',
          approver_role: 'Kepala Divisi',
          approver_division_id: 'div-dik',
          notes: 'Disetujui Kadiv',
        },
        [
          {
            id: 'ra-kadiv',
            profile_id: 'usr-kadiv-test',
            role_id: 'r-kadiv',
            role_code: 'kepala_divisi',
            role_name: 'Kepala Divisi',
            institution_id: '11111111-1111-1111-1111-111111111111',
            scope_type: 'division',
            scope_id: 'div-dik',
            created_at: '2026-11-16T00:00:00.000Z',
          },
        ],
        'div-dik',
        'Pendidikan & Pengajaran'
      );
      expect(afterKadiv.status).toBe('pending_hr');

      // Simulate Admin HR active on browser while approving Stage 2 (shared browser / sender device)
      localStorage.setItem(
        'tibyan-auth-storage',
        JSON.stringify({
          state: {
            isAuthenticated: true,
            profile: {
              id: 'prof-admin-hr-test',
              employee_id: 'emp-037',
              institution_id: '11111111-1111-1111-1111-111111111111',
            },
            roles: [{ role_code: 'admin_hr' }],
          },
        })
      );

      const showNotificationMock = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('Notification', {
        permission: 'granted',
        requestPermission: vi.fn().mockResolvedValue('granted'),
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

      // Stage 2: Admin HR approves -> final status 'approved'
      const afterHr = await permissionService.approvePermission(
        {
          request_id: req.id,
          decision: 'approved',
          approver_id: 'prof-admin-hr-test',
          approver_name: 'Admin HR Test',
          approver_role: 'Admin HR',
          notes: 'Disetujui Admin HR',
        },
        [
          {
            id: 'ra-hr',
            profile_id: 'prof-admin-hr-test',
            role_id: 'r-hr',
            role_code: 'admin_hr',
            role_name: 'Admin HR',
            institution_id: '11111111-1111-1111-1111-111111111111',
            scope_type: 'institution',
            created_at: '2026-11-16T00:00:00.000Z',
          },
        ]
      );
      expect(afterHr.status).toBe('approved');

      // Admin HR's own device must NOT have consumed/popped up the employee's approval banner
      expect(showNotificationMock).not.toHaveBeenCalled();

      // Switch session to the employee (emp-099): employee MUST see both stage notifications AND still receive OS push
      localStorage.setItem(
        'tibyan-auth-storage',
        JSON.stringify({
          state: {
            isAuthenticated: true,
            profile: {
              id: 'prof-emp-099',
              employee_id: 'emp-099',
              institution_id: '11111111-1111-1111-1111-111111111111',
            },
            roles: [{ role_code: 'pegawai' }],
          },
        })
      );

      const empNotifs = await notificationService.getNotifications({
        userId: 'prof-emp-099',
        employeeId: 'emp-099',
      });
      const approvedNotifs = empNotifs.filter(
        (n) => n.event_type === 'permission.approved' && n.entity_id === req.id
      );
      expect(approvedNotifs.length).toBe(2);
      expect(approvedNotifs.some((n) => n.title === 'Permohonan Izin Disetujui')).toBe(true);
      expect(approvedNotifs.some((n) => n.title === 'Izin Disetujui Tahap Awal')).toBe(true);

      const triggeredCount = await notificationService.syncAndTriggerUnreadPush({
        userId: 'prof-emp-099',
        employeeId: 'emp-099',
      });
      expect(triggeredCount).toBeGreaterThanOrEqual(1);
      expect(showNotificationMock).toHaveBeenCalledWith(
        'Permohonan Izin Disetujui',
        expect.any(Object)
      );
    });

    it('uses stage-specific deduplication keys in leaveService.processApprovalStep', () => {
      const leaveSrc = readWorkspaceFile('src/modules/leave/leaveService.ts');
      expect(leaveSrc).toContain('leave.approved:${request.id}:final:${request.employee_id}');
      expect(leaveSrc).toContain(
        'leave.approved:${request.id}:step-${currentStepNum}:${request.employee_id}'
      );
    });
  });

  describe('3. Hidden / Background State Mobile & Desktop Notification Dispatch', () => {
    it('dispatches OS notification with requireInteraction=false when document is hidden so banner retracts cleanly to Desktop/Mobile shade', async () => {
      const showNotificationMock = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('Notification', {
        permission: 'granted',
        requestPermission: vi.fn().mockResolvedValue('granted'),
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
      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true,
      });

      vi.spyOn(webPushService, 'isServerPushActiveOnDevice').mockReturnValue(true);

      const triggered = await notificationService.triggerOsNotification({
        id: 'notif-hidden-mobile-1',
        recipient_id: 'emp-901',
        employee_id: 'emp-901',
        event_type: 'permission.approved',
        title: 'Izin Disetujui HR',
        body: 'Permohonan izin Anda telah disetujui penuh.',
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        read_at: null,
        action_url: '/permissions',
        created_at: new Date().toISOString(),
      });

      expect(triggered).toBe(true);
      expect(showNotificationMock).toHaveBeenCalledTimes(1);
      expect(showNotificationMock).toHaveBeenCalledWith(
        'Izin Disetujui HR',
        expect.objectContaining({
          requireInteraction: false,
          body: 'Permohonan izin Anda telah disetujui penuh.',
        })
      );
    });
  });

  describe('4. Edge Function Target Classification & Broadcast Scope Preservation', () => {
    it('classifies employee IDs and synthetic UUIDs placed in recipient_id as employee target instead of profile', () => {
      expect(
        classifyNotificationTarget({
          id: 'n-emp-1',
          recipient_id: 'bbbbbbbb-0095-0000-0000-000000000095',
          employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
          event_type: 'permission.approved',
          title: 'Izin Disetujui',
          body: 'Izin Anda telah disetujui',
        })
      ).toEqual({
        kind: 'employee',
        employeeId: 'bbbbbbbb-0095-0000-0000-000000000095',
      });

      expect(
        classifyNotificationTarget({
          id: 'n-emp-2',
          recipient_id: 'emp-099',
          event_type: 'leave.approved',
          title: 'Cuti Disetujui',
          body: 'Cuti disetujui',
        })
      ).toEqual({
        kind: 'employee',
        employeeId: 'emp-099',
      });

      expect(
        classifyNotificationTarget({
          id: 'n-emp-3',
          recipient_id: 'TYB-TEST-901',
          event_type: 'permission.approved',
          title: 'Izin Disetujui',
          body: 'Izin disetujui',
        })
      ).toEqual({
        kind: 'employee',
        employeeId: 'TYB-TEST-901',
      });

      expect(
        classifyNotificationTarget({
          id: 'n-prof-1',
          recipient_id: '11111111-2222-3333-4444-555555555555',
          event_type: 'paycheck.published',
          title: 'Slip Gaji',
          body: 'Slip gaji diterbitkan',
        })
      ).toEqual({
        kind: 'profile',
        profileId: '11111111-2222-3333-4444-555555555555',
      });
    });

    it('classifies yayasan, institution, division, unit, position announcements without recipient_id as broadcast', () => {
      for (const scope of ['broadcast', 'yayasan', 'institution', 'division', 'unit', 'position']) {
        expect(
          classifyNotificationTarget({
            id: `n-${scope}`,
            recipient_id: null,
            target_scope: scope,
            institution_id: '11111111-1111-1111-1111-111111111111',
            event_type: 'announcement.published',
            title: 'Pengumuman',
            body: 'Isi',
          })
        ).toEqual({
          kind: 'broadcast',
          institutionId: '11111111-1111-1111-1111-111111111111',
        });
      }
    });
  });

  describe('5. Android Doze / Sleep Mode & SQL Migration 043 Structural Guarantees', () => {
    it('ensures TibyanBootReceiver accepts ACTION_RESTART and acquires poll wake lock', () => {
      const bootReceiver = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      expect(bootReceiver).toContain('TibyanPushService.ACTION_RESTART.equals(action)');
      expect(bootReceiver).toContain('TibyanPushService.acquirePollWakeLock(appCtx');
    });

    it('ensures TibyanPushService uses Doze allowWhileIdle alarms and non-canceling KeepAlive scheduling', () => {
      const service = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      expect(service).toContain('acquirePollWakeLock');
      expect(service).toContain('safeDelayMs >= 15L * 60L * 1000L');
      expect(service).toContain('TibyanBatteryHelper.isIgnoring(context)');
      expect(service).toContain('setAndAllowWhileIdle');
      expect(service).toContain('ensureFastScheduled');

      const jobService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      expect(jobService).toContain('ensureFastScheduled');
      expect(jobService).toContain('TibyanPushService.acquirePollWakeLock(appCtx');
    });

    it('ensures TibyanNotificationPoller fixes socket self-disconnect race and uses 3-tier resilient polling', () => {
      const poller = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      expect(poller).toContain('AtomicBoolean IS_POLLING');
      expect(poller).toContain('STUCK_POLL_TIMEOUT_MS');
      expect(poller).toContain('pollViaEdgePushPoll');
      expect(poller).toContain('pollViaNativeRpcWithDeviceToken');
      expect(poller).toContain('pollViaAuthenticatedFallback');
      expect(poller).toContain('selfHealDevicePollTokenIfMissing');
      expect(poller).toContain('/rest/v1/rpc/poll_native_push_notifications');
    });

    it('ensures Migration 043 enforces secure RLS helpers, recipient trigger, and poll RPC', () => {
      const sql043 = readWorkspaceFile(
        'supabase/migrations/043_push_notification_realtime_and_background_reliability.sql'
      );
      expect(sql043).toContain('public.extract_employee_seq_number');
      expect(sql043).toContain('public.is_notification_visible_to_caller');
      expect(sql043).toContain('public.trg_enrich_notification_recipient');
      expect(sql043).toContain('public.poll_native_push_notifications');
      expect(sql043).toContain("'shared_notifications_v1'");
      expect(sql043).toContain("'shared_permission_requests_v1'");
      expect(sql043).toContain("'shared_leave_requests_v1'");
      expect(sql043).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql043).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });
  });

  describe('6. Auto-Retract Heads-Up Banner to Notification Shade After 2-3s (Desktop, Mobile Web & Android APK)', () => {
    it('never enables sticky requireInteraction or interactive actions bloat on Desktop or Service Worker pushes', () => {
      const sw = readWorkspaceFile('public/sw.js');
      const notifSvc = readWorkspaceFile('src/services/notificationService.ts');
      const notifEngine = readWorkspaceFile('src/utils/notificationEngine.ts');

      expect(sw).not.toContain('requireInteraction: !hasVisibleClient');
      expect(sw).toContain('requireInteraction: false');
      expect(sw).toContain('scheduleSwMobileShadeRetract');
      expect(sw).toContain('2600');

      expect(notifSvc).not.toContain('osOptions.requireInteraction = true');
      expect(notifSvc).toContain('osOptions.requireInteraction = false');
      expect(notifEngine).toContain('requireInteraction: false');
    });

    it('retracts mobile Android Web PWA notification banner into silent shade after 2.6s while preserving drawer entry', async () => {
      vi.useFakeTimers();
      const origUaDescriptor = Object.getOwnPropertyDescriptor(navigator, 'userAgent');

      try {
        Object.defineProperty(navigator, 'userAgent', {
          value: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36',
          configurable: true,
        });
        vi.stubGlobal('Notification', {
          permission: 'granted',
          requestPermission: vi.fn().mockResolvedValue('granted'),
        });

        const closeMock = vi.fn();
        const showNotificationMock = vi.fn().mockResolvedValue(undefined);
        const getNotificationsMock = vi
          .fn()
          .mockResolvedValue([{ tag: 'tibyan-notif-mobile-retract-1', close: closeMock }]);

        Object.defineProperty(navigator, 'serviceWorker', {
          value: {
            ready: Promise.resolve({
              showNotification: showNotificationMock,
              getNotifications: getNotificationsMock,
            }),
          },
          configurable: true,
          writable: true,
        });

        const shown = await notificationService.triggerOsNotification({
          id: 'notif-mobile-retract-1',
          recipient_id: 'emp-901',
          employee_id: 'emp-901',
          event_type: 'announcement.published',
          title: 'Pengumuman Penting',
          body: 'Uji banner otomatis kembali ke shade setelah 2.6 detik',
          priority: 'high',
          delivery_channel: 'both',
          delivery_status: 'delivered',
          retry_count: 0,
          read_at: null,
          action_url: '/announcements',
          created_at: new Date().toISOString(),
        });

        expect(shown).toBe(true);
        expect(showNotificationMock).toHaveBeenCalledTimes(1);
        expect(showNotificationMock).toHaveBeenLastCalledWith(
          'Pengumuman Penting',
          expect.objectContaining({
            silent: false,
            requireInteraction: false,
          })
        );

        await vi.advanceTimersByTimeAsync(2700);

        expect(getNotificationsMock).toHaveBeenCalledTimes(1);
        expect(closeMock).toHaveBeenCalledTimes(1);
        expect(showNotificationMock).toHaveBeenCalledTimes(2);
        expect(showNotificationMock).toHaveBeenLastCalledWith(
          'Pengumuman Penting',
          expect.objectContaining({
            silent: true,
            renotify: false,
            requireInteraction: false,
          })
        );
      } finally {
        vi.useRealTimers();
        if (origUaDescriptor) {
          Object.defineProperty(navigator, 'userAgent', origUaDescriptor);
        }
      }
    });

    it('ensures Native Android TibyanNotificationHelper schedules 2.5s retract with disjoint shade ID and cancels urgent heads-up ID', () => {
      const helper = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );

      expect(helper).toContain('HEADS_UP_RETRACT_DELAY_MS = 2500L');
      expect(helper).toContain('tibyan_shade_silent_v2');
      expect(helper).toContain('ScheduledExecutorService RETRACT_SCHEDULER');
      expect(helper).toContain('int shadeCode = requestCode + 950_000_000');
      expect(helper).toContain('manager.notify(shadeCode, shadeBuilder.build())');
      expect(helper).toContain('manager.cancel(requestCode)');
      expect(helper).toContain('scheduleRetractAttempt(');
    });
  });

  describe('7. Strict Cross-Account Push & Notification Isolation (Web PWA & Android APK)', () => {
    it('never triggers OS or native notification on Admin HR approver device when logged in via tibyan_live_session_v1 and approving another employee leave', async () => {
      const showNotificationMock = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('Notification', {
        permission: 'granted',
        requestPermission: vi.fn().mockResolvedValue('granted'),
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

      const showHeadsUpMock = vi.fn();
      window.TibyanNativeAndroid = {
        showHeadsUp: showHeadsUpMock,
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        isNativeApk: () => true,
      };

      // Simulate production login state stored ONLY in tibyan_live_session_v1 (no manual tibyan-auth-storage key)
      localStorage.setItem(
        'tibyan_live_session_v1',
        JSON.stringify({
          profile: {
            id: '44444444-aaaa-4000-8000-000000000912',
            auth_user_id: '55555555-aaaa-4000-8000-000000000912',
            employee_id: 'emp-912',
            institution_id: '11111111-1111-1111-1111-111111111111',
            full_name: 'Admin HR Penguji',
            email: 'hr-approver-912@example.test',
            status: 'active',
          },
          roles: [
            {
              id: 'ra-hr-912',
              profile_id: '44444444-aaaa-4000-8000-000000000912',
              role_id: 'role-admin-hr',
              role_code: 'admin_hr',
              role_name: 'Admin HR',
              institution_id: '11111111-1111-1111-1111-111111111111',
              scope_type: 'institution',
              created_at: '2026-11-17T00:00:00.000Z',
            },
          ],
          activeInstitution: {
            id: '11111111-1111-1111-1111-111111111111',
            name: 'Ponpes At Tibyan Ikhwan',
            slug: 'ikhwan',
            branch_type: 'ikhwan',
          },
          updatedAt: '2026-11-17T09:50:00.000Z',
        })
      );

      // Employee emp-911 creates a 7-day leave request starting in the future
      const futureStart = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      const futureEnd = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000);
      const toYmd = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const req = await leaveService.createLeaveRequest({
        employee_id: 'emp-911',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: '50000000-0000-0000-0000-000000000001',
        start_date: toYmd(futureStart),
        end_date: toYmd(futureEnd),
        reason: 'Cuti pengujian isolasi notifikasi lintas akun',
      });

      const finalStepNum = req.approval_instance?.steps?.length || 1;
      if (req.approval_instance?.steps) {
        req.approval_instance.current_step = finalStepNum;
        req.approval_instance.steps.forEach((s, idx) => {
          if (idx < finalStepNum - 1) s.status = 'approved';
          else {
            s.status = 'pending';
            s.approver_role = 'admin_hr';
          }
        });
        const cached = leaveService.getCachedLeaveRequests();
        localStorage.setItem(
          'tibyan_leave_requests',
          JSON.stringify(cached.map((r) => (r.id === req.id ? req : r)))
        );
      }

      // Admin HR (emp-912) approves final step of emp-911's leave
      await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        notes: 'Disetujui Admin HR',
        actor_profile_id: '44444444-aaaa-4000-8000-000000000912',
        actor_roles: ['admin_hr'],
      });

      // Approver's own device must NEVER display or pop emp-911's "Pengajuan Cuti Disetujui" notification
      expect(showNotificationMock).not.toHaveBeenCalled();
      expect(showHeadsUpMock).not.toHaveBeenCalled();

      // Applicant (emp-911) still has the approved notification in their feed
      const applicantNotifs = await notificationService.getNotifications({
        employeeId: 'emp-911',
      });
      expect(
        applicantNotifs.some(
          (n) => n.event_type === 'leave.approved' && n.title === 'Pengajuan Cuti Disetujui'
        )
      ).toBe(true);

      // Realtime row addressed to emp-911 (even with null recipient_id fallback) must be rejected while emp-912 is logged in
      const foreignIngested = await notificationService.ingestRealtimeNotification({
        id: '88888888-bbbb-4000-8000-000000000911',
        recipient_id: null,
        employee_id: 'emp-911',
        institution_id: '11111111-1111-1111-1111-111111111111',
        target_scope: null,
        target_id: 'emp-911',
        target_role: null,
        event_type: 'leave.approved',
        title: 'Pengajuan Cuti Disetujui',
        body: 'Pengajuan cuti Anda selama 7 hari telah disetujui penuh hingga tahap akhir (Verifikasi Admin HR).',
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        read_at: null,
        action_url: '/leave',
        created_at: new Date().toISOString(),
      });
      expect(foreignIngested).toBeNull();
      expect(showNotificationMock).not.toHaveBeenCalled();
      expect(showHeadsUpMock).not.toHaveBeenCalled();

      delete window.TibyanNativeAndroid;
    });

    it('prunes prior account devicePollTokens, roleCodes, and stale JWTs when switching accounts on APK and Web', async () => {
      const syncUserContextMock = vi.fn();
      window.TibyanNativeAndroid = {
        showHeadsUp: vi.fn(),
        syncUserContext: syncUserContextMock,
        clearUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        isNativeApk: () => true,
      };

      const profA = '11111111-0000-4000-8000-00000000000a';
      const profB = '22222222-0000-4000-8000-00000000000b';
      const tokenA = 'a'.repeat(64);
      const tokenB = 'b'.repeat(64);

      localStorage.setItem(
        'tibyan_native_device_tokens_v1',
        JSON.stringify({ [profA]: tokenA, [profB]: tokenB })
      );
      localStorage.setItem(
        'sb-gclbfgszstthdsbtwsjg-auth-token',
        JSON.stringify({
          access_token: 'fake-access-a',
          refresh_token: 'fake-refresh-a',
          user: { id: '99999999-0000-4000-8000-00000000000a', email: 'user-a@example.test' },
        })
      );

      // Account A had super_admin + kepala_unit roles on this device
      webPushService.setDeviceRoles(['super_admin', 'kepala_unit', 'pegawai'], profA);

      // Switch active user to Account B (Admin HR)
      await capacitorPushBridge.syncNativeUserContext({
        userId: profB,
        profileId: profB,
        authUserId: '88888888-0000-4000-8000-00000000000b',
        email: 'user-b@example.test',
        employeeId: 'emp-912',
        employeeCode: 'TYB-TEST-912',
        institutionId: '11111111-1111-1111-1111-111111111111',
        roleCodes: ['admin_hr', 'pegawai'],
      });

      expect(syncUserContextMock).toHaveBeenCalledTimes(1);
      const sentPayload = JSON.parse(syncUserContextMock.mock.calls[0][0]) as {
        devicePollTokens: string[];
        roleCodes: string[];
        userAccessToken: string;
        userRefreshToken: string;
      };

      expect(sentPayload.devicePollTokens).toEqual([tokenB]);
      expect(sentPayload.devicePollTokens).not.toContain(tokenA);
      expect(sentPayload.roleCodes).toEqual(['admin_hr', 'pegawai']);
      expect(sentPayload.roleCodes).not.toContain('super_admin');
      expect(sentPayload.userAccessToken).toBe('');
      expect(sentPayload.userRefreshToken).toBe('');

      // Token store in localStorage must have pruned Account A's token
      expect(JSON.parse(localStorage.getItem('tibyan_native_device_tokens_v1') || '{}')).toEqual({
        [profB]: tokenB,
      });

      // Security check: webPushService and capacitorPushBridge must NEVER retry FORBIDDEN_SCOPE with p_profile_id: null
      const webPushSrc = readWorkspaceFile('src/services/webPushService.ts');
      const bridgeSrc = readWorkspaceFile('src/services/capacitorPushBridge.ts');
      expect(webPushSrc).not.toContain("res.error.message.includes('FORBIDDEN_SCOPE')");
      expect(bridgeSrc).not.toContain("error.message?.includes('FORBIDDEN_SCOPE')");
      expect(bridgeSrc).not.toContain('devicePollTokens: Object.values(readDeviceTokens())');

      delete window.TibyanNativeAndroid;
    });

    it('synchronizes tibyan-auth-storage from useAuthStore and includes recipient metadata in Service Worker Web Push defense', () => {
      const payload = buildWebPushPayload({
        id: 'notif-web-push-1',
        recipient_id: '11111111-0000-4000-8000-00000000000a',
        employee_id: 'emp-911',
        target_id: 'TYB-TEST-911',
        target_scope: 'user',
        institution_id: '11111111-1111-1111-1111-111111111111',
        event_type: 'leave.approved',
        title: 'Pengajuan Cuti Disetujui',
        body: 'Cuti Anda disetujui penuh.',
      });
      expect(payload.recipient_id).toBe('11111111-0000-4000-8000-00000000000a');
      expect(payload.employee_id).toBe('emp-911');
      expect(payload.target_id).toBe('TYB-TEST-911');
      expect(payload.target_scope).toBe('user');
      expect(JSON.stringify(payload).length).toBeLessThan(4096);

      const swSrc = readWorkspaceFile('public/sw.js');
      expect(swSrc).toContain('TIBYAN_SYNC_ACTIVE_USER');
      expect(swSrc).toContain('TIBYAN_CLEAR_ACTIVE_USER');
      expect(swSrc).toContain('tibyan-sw-state-v1');
      expect(swSrc).toContain('shouldDisplayPushForActiveUser');

      // Setting authenticated session via useAuthStore updates tibyan-auth-storage snapshot automatically
      useAuthStore.setState({
        isAuthenticated: true,
        profile: {
          id: '22222222-0000-4000-8000-00000000000b',
          auth_user_id: '88888888-0000-4000-8000-00000000000b',
          employee_id: 'emp-912',
          institution_id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Admin HR Uji',
          email: 'user-b@example.test',
          phone: null,
          avatar_url: null,
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'system',
          created_at: '2026-11-17T00:00:00.000Z',
          updated_at: '2026-11-17T00:00:00.000Z',
        },
        roles: [
          {
            id: 'ra-hr-test',
            profile_id: '22222222-0000-4000-8000-00000000000b',
            role_id: 'r-hr',
            role_code: 'admin_hr',
            role_name: 'Admin HR',
            institution_id: '11111111-1111-1111-1111-111111111111',
            scope_type: 'institution',
            created_at: '2026-11-17T00:00:00.000Z',
          },
        ],
        assignedRoles: [],
        activeInstitution: null,
      });
      const snapshot = JSON.parse(localStorage.getItem('tibyan-auth-storage') || '{}');
      expect(snapshot.state?.isAuthenticated).toBe(true);
      expect(snapshot.state?.profile?.id).toBe('22222222-0000-4000-8000-00000000000b');

      useAuthStore.setState({ isAuthenticated: false, profile: null, roles: [], assignedRoles: [] });
      expect(localStorage.getItem('tibyan-auth-storage')).toBeNull();
    });
  });

  describe('8. Closed/Swiped-Away App & Locked/Sleeping Device Reliability', () => {
    it('arms dual-job JobScheduler watchdog on onStartJob entry and uses Doze-piercing alarms with foreground broadcast priority', () => {
      const jobService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      expect(jobService).toContain('JOB_ID_WATCHDOG = 7706');
      expect(jobService).toContain('scheduleWatchdog(appCtx, watchdogDelay)');
      expect(jobService).toContain('params.getNetwork()');
      expect(jobService).toContain('JobInfo.NETWORK_TYPE_NONE');

      const pushService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      expect(pushService).toContain('Intent.FLAG_RECEIVER_FOREGROUND');
      expect(pushService).toContain('setExactAndAllowWhileIdle');
      expect(pushService).toContain('PendingIntent.FLAG_NO_CREATE');
      expect(pushService).toContain('sNextDozeBackupAtMs');

      const bootReceiver = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      expect(bootReceiver).toContain('for (int tick = 0; tick < 3; tick++)');
      expect(bootReceiver).toContain('TibyanKeepAliveJobService.schedule(appCtx)');
    });

    it('polls shared_notifications_v1, honors read receipts, expands employee sequences, and verifies Migration 052', () => {
      const poller = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      expect(poller).toContain('app_master_configs?select=value&key=eq.shared_notifications_v1');
      expect(poller).toContain('notification_read_receipts');
      expect(poller).toContain('extractEmployeeSequenceNumber');
      expect(poller).toContain('matchesSequenceAlias');
      expect(poller).toContain('https://gclbfgszstthdsbtwsjg.supabase.co');
      expect(poller).toContain('isJwtToken(anonKey)');

      const wakeClient = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanRealtimeWakeClient.java'
      );
      expect(wakeClient).toContain('gclbfgszstthdsbtwsjg.supabase.co');

      const sql052 = readWorkspaceFile(
        'supabase/migrations/052_background_push_doze_and_swipe_reliability.sql'
      );
      expect(sql052).toContain('CREATE OR REPLACE FUNCTION public.current_profile_id');
      expect(sql052).toContain('CREATE OR REPLACE FUNCTION public.poll_native_push_notifications');
      expect(sql052).toContain("'shared_notifications_v1'");
      expect(sql052).toContain('notification_read_receipts');
      expect(sql052).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql052).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });

    it('preserves userAccessToken for same-employee @tibyan/@attibyan aliases while still rejecting different-user tokens', async () => {
      const syncUserContextMock = vi.fn();
      window.TibyanNativeAndroid = {
        showHeadsUp: vi.fn(),
        syncUserContext: syncUserContextMock,
        clearUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        isNativeApk: () => true,
      };

      const profId = '44444444-aaaa-4000-8000-000000000999';
      localStorage.setItem(
        'sb-gclbfgszstthdsbtwsjg-auth-token',
        JSON.stringify({
          access_token: 'valid-alias-jwt-token',
          refresh_token: 'valid-alias-refresh-token',
          user: { id: 'aaaa1111-0000-4000-8000-000000000001', email: 'test.alias.099@tibyan.sch.id' },
        })
      );

      await capacitorPushBridge.syncNativeUserContext({
        userId: profId,
        profileId: profId,
        authUserId: 'bbbb2222-0000-4000-8000-000000000002',
        email: 'test.alias.099@attibyan.sch.id',
        employeeId: 'emp-099',
        employeeCode: 'TYB-TEST-099',
        institutionId: '11111111-1111-1111-1111-111111111111',
        roleCodes: ['pegawai'],
      });

      expect(syncUserContextMock).toHaveBeenCalledTimes(1);
      const sentAliasPayload = JSON.parse(syncUserContextMock.mock.calls[0][0]) as {
        userAccessToken: string;
        userRefreshToken: string;
      };
      expect(sentAliasPayload.userAccessToken).toBe('valid-alias-jwt-token');
      expect(sentAliasPayload.userRefreshToken).toBe('valid-alias-refresh-token');

      syncUserContextMock.mockClear();

      // Different user must STILL have token stripped
      await capacitorPushBridge.syncNativeUserContext({
        userId: '55555555-aaaa-4000-8000-000000000888',
        profileId: '55555555-aaaa-4000-8000-000000000888',
        authUserId: 'cccc3333-0000-4000-8000-000000000003',
        email: 'other.employee.088@attibyan.sch.id',
        employeeId: 'emp-088',
        employeeCode: 'TYB-TEST-088',
        institutionId: '11111111-1111-1111-1111-111111111111',
        roleCodes: ['pegawai'],
      });

      expect(syncUserContextMock).toHaveBeenCalledTimes(1);
      const sentForeignPayload = JSON.parse(syncUserContextMock.mock.calls[0][0]) as {
        userAccessToken: string;
        userRefreshToken: string;
      };
      expect(sentForeignPayload.userAccessToken).toBe('');
      expect(sentForeignPayload.userRefreshToken).toBe('');

      delete window.TibyanNativeAndroid;
    });
  });

  describe('9. Push-Dispatch 401 Remediation (Edge Function Bearer JWT & Authenticated Client Guard)', () => {
    it('hardens push-dispatch Edge Function JWT verification against PGRST116 multi-profile errors and alias profiles', () => {
      const pushDispatch = readWorkspaceFile('supabase/functions/push-dispatch/index.ts');
      expect(pushDispatch).toContain('adminAuthCheck.auth.getUser(jwt)');
      expect(pushDispatch).not.toContain(".eq('auth_user_id', user.id)\n            .eq('status', 'active')\n            .maybeSingle()");
      expect(pushDispatch).toContain("jwt !== supabaseAnonKey");
      expect(pushDispatch).toContain('notification_too_old');
      expect(pushDispatch).toContain('skipped_in_app_only');
    });

    it('invokes push-dispatch with verified Bearer token when session is active and skips when session is missing or expired', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
      notificationService._setForceLiveSupabaseForTest(true);

      const insertMock = vi.fn().mockResolvedValue({ error: null });
      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'notifications') {
          return {
            insert: insertMock,
          } as unknown as ReturnType<typeof supabase.from>;
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        } as unknown as ReturnType<typeof supabase.from>;
      }) as typeof supabase.from);

      const functionsProto = Object.getPrototypeOf(supabase.functions) as typeof supabase.functions;
      const invokeSpy = vi
        .spyOn(functionsProto, 'invoke')
        .mockResolvedValue({ data: { status: 'completed' }, error: null });

      // Case 1: Active authenticated Supabase session with non-expired access_token
      const futureEpochSec = Math.floor(Date.now() / 1000) + 3600;
      const getSessionSpy = vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
        data: {
          session: {
            access_token: 'valid-user-jwt-token',
            refresh_token: 'valid-refresh',
            expires_at: futureEpochSec,
            expires_in: 3600,
            token_type: 'bearer',
            user: { id: 'auth-u-1' },
          } as unknown as import('@supabase/supabase-js').Session,
        },
        error: null,
      });

      const res1 = await notificationService.dispatchNotification({
        recipient_id: 'broadcast-target',
        institution_id: '11111111-1111-1111-1111-111111111111',
        target_scope: 'institution',
        event_type: 'announcement.published',
        title: 'Pengumuman Uji 1',
        body: 'Konten pengumuman valid',
        entity_type: 'announcements',
        entity_id: 'ann-valid-1',
        channel: 'both',
      });
      await new Promise((r) => setTimeout(r, 10));

      expect(res1.success).toBe(true);
      expect(insertMock).toHaveBeenCalledTimes(1);
      expect(invokeSpy).toHaveBeenCalledTimes(1);
      expect(invokeSpy).toHaveBeenCalledWith('push-dispatch', {
        body: { notification_id: res1.notification_id },
        headers: { Authorization: 'Bearer valid-user-jwt-token' },
      });

      // Case 2: No active Supabase session (e.g., local demo/unauthenticated state) -> must skip push-dispatch to avoid 401
      invokeSpy.mockClear();
      getSessionSpy.mockResolvedValue({
        data: { session: null },
        error: null,
      });

      await notificationService.dispatchNotification({
        recipient_id: 'broadcast-target',
        institution_id: '11111111-1111-1111-1111-111111111111',
        target_scope: 'institution',
        event_type: 'announcement.published',
        title: 'Pengumuman Uji 2',
        body: 'Tanpa sesi Auth aktif tidak boleh memicu 401 push-dispatch',
        entity_type: 'announcements',
        entity_id: 'ann-valid-2',
        channel: 'both',
      });
      await new Promise((r) => setTimeout(r, 10));

      expect(invokeSpy).not.toHaveBeenCalled();

      // Case 3: Expired JWT and failed refresh -> must skip push-dispatch to avoid 401
      const expiredEpochSec = Math.floor(Date.now() / 1000) - 60;
      getSessionSpy.mockResolvedValue({
        data: {
          session: {
            access_token: 'expired-jwt-token',
            refresh_token: 'stale-refresh',
            expires_at: expiredEpochSec,
            expires_in: 0,
            token_type: 'bearer',
            user: { id: 'auth-u-1' },
          } as unknown as import('@supabase/supabase-js').Session,
        },
        error: null,
      });
      vi.spyOn(supabase.auth, 'refreshSession').mockResolvedValue({
        data: { user: null, session: null },
        error: { name: 'AuthApiError', message: 'Invalid Refresh Token', status: 400 } as unknown as import('@supabase/supabase-js').AuthError,
      });

      await notificationService.dispatchNotification({
        recipient_id: 'broadcast-target',
        institution_id: '11111111-1111-1111-1111-111111111111',
        target_scope: 'institution',
        event_type: 'announcement.published',
        title: 'Pengumuman Uji 3',
        body: 'Token kedaluwarsa tidak boleh memicu 401',
        entity_type: 'announcements',
        entity_id: 'ann-valid-3',
        channel: 'both',
      });
      await new Promise((r) => setTimeout(r, 10));

      expect(invokeSpy).not.toHaveBeenCalled();
    });
  });

  describe('10. Android 16 (API 36) Background Push, eBPF Firewall & Battery Settings Remediation', () => {
    it('enables NETWORK_TYPE_ANY and API 31+ expedited jobs in TibyanKeepAliveJobService while keeping offline prayer backup', () => {
      const jobService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      expect(jobService).toContain('JOB_ID_EXPEDITED = 7707');
      expect(jobService).toContain('public static void scheduleExpedited(Context context)');
      expect(jobService).toContain('.setExpedited(true)');
      expect(jobService).toContain('Build.VERSION.SDK_INT < Build.VERSION_CODES.S');
      expect(jobService).toContain('.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)');
      expect(jobService).toContain('.setRequiredNetworkType(JobInfo.NETWORK_TYPE_NONE)');
    });

    it('synchronously resolves cold-start active network and stops resetting inexact alarms on Android 16', () => {
      const pushService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      expect(pushService).toContain('public static Network getActiveNetwork(Context context)');
      expect(pushService).toContain('cm.getActiveNetwork()');
      expect(pushService).toContain('sNextPrimaryAlarmAtMs');
      expect(pushService).toContain('public static void resetPrimaryAlarmState()');
      expect(pushService).toContain('PendingIntent.getBroadcast(');
      expect(pushService).toContain('TibyanKeepAliveJobService.schedule(appCtx);');

      const bootReceiver = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      expect(bootReceiver).toContain('TibyanPushService.resetPrimaryAlarmState()');

      const poller = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      expect(poller).toContain('TibyanPushService.getActiveNetwork(context)');
    });

    it('opens working App Details battery settings with user Toast without restricted manifest permissions and refreshes UI on focus', () => {
      const batteryHelper = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBatteryHelper.java'
      );
      expect(batteryHelper).toContain('Settings.ACTION_APPLICATION_DETAILS_SETTINGS');
      expect(batteryHelper).toContain('Toast.makeText(');
      expect(batteryHelper).toContain('Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
      expect(batteryHelper).not.toContain('Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');

      const manifest = readWorkspaceFile('android/app/src/main/AndroidManifest.xml');
      expect(manifest).not.toContain('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');

      const notifPage = readWorkspaceFile('src/pages/notifications/NotificationsPage.tsx');
      expect(notifPage).toContain('isIgnoringBatteryOptimizations()');
      expect(notifPage).toContain('visibilitychange');
      expect(notifPage).toContain('refreshBatteryExemption');

      const diagPanel = readWorkspaceFile('src/components/notifications/PushDiagnosticsPanel.tsx');
      expect(diagPanel).toContain('requestIgnoreBatteryOptimizations');
      expect(diagPanel).toContain('visibilitychange');
    });

    it('captures pre-wake screen interactivity & keyguard lock state before acquireScreenWakeLock', () => {
      const helper = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      expect(helper).toContain('boolean needsWakeScreen = !isInteractive || isKeyguardLocked;');
      expect(helper).toContain('if (needsWakeScreen)');

      const keyguardCheckIdx = helper.indexOf('boolean isKeyguardLocked = km != null && km.isKeyguardLocked();');
      const wakeLockIdx = helper.indexOf('acquireScreenWakeLock(appCtx, 10000L);');
      expect(keyguardCheckIdx).toBeGreaterThan(-1);
      expect(wakeLockIdx).toBeGreaterThan(keyguardCheckIdx);
    });
  });

  describe('11. Android 16 (API 36) Real remoteMessaging FGS, Per-Job Network Binding, Sync Swipe-Away & Refresh-Token Isolation', () => {
    it('promotes TibyanPushService to a true remoteMessaging Foreground Service with silent IMPORTANCE_MIN channel and mandatory onTimeout()', () => {
      const manifest = readWorkspaceFile('android/app/src/main/AndroidManifest.xml');
      expect(manifest).toContain('android.permission.FOREGROUND_SERVICE_REMOTE_MESSAGING');
      expect(manifest).toContain('android:foregroundServiceType="remoteMessaging|dataSync"');
      expect(manifest).toContain('android:stopWithTask="false"');

      const helper = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      expect(helper).toContain('CHANNEL_ID_SERVICE_ACTIVE = "tibyan_bg_realtime_v2"');
      expect(helper).toContain('NotificationManager.IMPORTANCE_MIN');
      expect(helper).toContain('Notification.VISIBILITY_SECRET');
      expect(helper).toContain('public static Notification buildForegroundServiceNotification(Context context)');
      expect(helper).toContain('FOREGROUND_SERVICE_IMMEDIATE');
      const createChannelsBody = helper.slice(
        helper.indexOf('public static void createNotificationChannels'),
        helper.indexOf('public static Notification buildForegroundServiceNotification')
      );
      expect(createChannelsBody).not.toContain('manager.cancel(9901)');

      const pushService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      expect(pushService).toContain('ContextCompat.startForegroundService(appCtx, intent)');
      expect(pushService).toContain('ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING');
      expect(pushService).toContain('public void onTimeout(int startId, int fgsType)');
      expect(pushService).toContain('public static boolean isForegroundRunning()');
      expect(pushService).toContain('cm.registerDefaultNetworkCallback(');
      expect(pushService).toContain('hasInternetCapability(cm, active)');

      // Synchronous Binder IPC in onTaskRemoved before super.onTaskRemoved() so swipe-away SIGKILL cannot race it
      const onTaskRemovedBody = pushService.slice(
        pushService.indexOf('public void onTaskRemoved('),
        pushService.indexOf('public void onDestroy()')
      );
      const syncScheduleIdx = onTaskRemovedBody.indexOf('TibyanKeepAliveJobService.schedule(appCtx);');
      const superCallIdx = onTaskRemovedBody.indexOf('super.onTaskRemoved(rootIntent);');
      expect(syncScheduleIdx).toBeGreaterThan(-1);
      expect(superCallIdx).toBeGreaterThan(syncScheduleIdx);

      // Must never purge the active FGS notification while daemon is running
      const ensureDaemonBody = pushService.slice(
        pushService.indexOf('public static void ensureDaemonRunning('),
        pushService.indexOf('public static void stopDaemon(')
      );
      expect(ensureDaemonBody).not.toContain('purgeServiceNotification');
    });

    it('binds TibyanKeepAliveJobService sockets to params.getNetwork(), omits overrideDeadline on network jobs, and self-heals FGS without quota burn', () => {
      const jobService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      expect(jobService).toContain('params.getNetwork()');
      expect(jobService).toContain('TibyanNotificationPoller.pollOnce(appCtx, jobNetwork)');
      expect(jobService).toContain('if (!fgRunningBefore && TibyanBatteryHelper.isIgnoring(appCtx))');
      expect(jobService).not.toContain('Thread.sleep(4000L)');
      expect(jobService).not.toContain('purgeServiceNotification');

      // scheduleFast & scheduleWatchdog must NOT call setOverrideDeadline (preserves Android 16 eBPF NETWORK_TYPE_ANY grant)
      const scheduleFastBody = jobService.slice(
        jobService.indexOf('public static void scheduleFast('),
        jobService.indexOf('public static void scheduleWatchdog(')
      );
      const scheduleWatchdogBody = jobService.slice(
        jobService.indexOf('public static void scheduleWatchdog('),
        jobService.indexOf('private static void schedulePersisted(')
      );
      expect(scheduleFastBody).not.toContain('.setOverrideDeadline(');
      expect(scheduleWatchdogBody).not.toContain('.setOverrideDeadline(');

      const bootReceiver = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      expect(bootReceiver).toContain('MAX_RECEIVER_BUDGET_MS');
      expect(bootReceiver).toContain('if (pollSucceeded)');
      expect(bootReceiver).not.toContain('purgeServiceNotification');
    });

    it('isolates WebView refresh_token rotation, falls back across network routes, self-heals rejected device tokens, and re-syncs on TOKEN_REFRESHED', () => {
      const poller = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      expect(poller).toContain('public static boolean pollOnce(Context context, Network preferredNetwork)');
      expect(poller).toContain('if (!anyServerPollSucceeded && (!userAccessToken.isEmpty() || !userRefreshToken.isEmpty()))');
      expect(poller).toContain('routeCandidates');
      expect(poller).toContain('forceReRegister');
      expect(poller).toContain('getDiagnosticsJson');
      expect(poller).not.toContain('purgeServiceNotification');

      const feedHook = readWorkspaceFile('src/hooks/useNotificationsFeed.ts');
      expect(feedHook).toContain('onAuthStateChange');
      expect(feedHook).toContain("event === 'TOKEN_REFRESHED'");
      expect(feedHook).toContain('visibilitychange');

      const bridgeSrc = readWorkspaceFile('src/services/capacitorPushBridge.ts');
      expect(bridgeSrc).toContain('getNativePushDiagnostics');

      const jsBridge = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );
      expect(jsBridge).toContain('public String getNativePushDiagnostics()');
    });

    it('documents mandatory permanent PWA & Android APK push notification protection rule in AGENTS.md', () => {
      const agentsMd = readWorkspaceFile('AGENTS.md');
      expect(agentsMd).toContain('Aturan Perlindungan Push Notification (PWA & Android APK)');
      expect(agentsMd).toContain('PWA');
      expect(agentsMd).toContain('android.apk');
      expect(agentsMd).toContain('FOREGROUND_SERVICE_REMOTE_MESSAGING');
      expect(agentsMd).toContain('params.getNetwork()');
      expect(agentsMd).toContain('TibyanRealtimeWakeClient');
      expect(agentsMd).toContain('scheduleForSwipeRecovery');
      expect(agentsMd).toContain('npm run apk:build');
    });
  });

  describe('12. Android 16 (API 36) Realtime TLS Wakeup, Scoped WakeLock, Swipe-Away Recovery & Global Profile Token Registration (v1.11)', () => {
    it('implements pure-JDK RFC 6455 TLS WebSocket zero-PII wakeup listener with hostname verification and scoped wakelocks', () => {
      const wakeClient = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanRealtimeWakeClient.java'
      );
      expect(wakeClient).toContain('realtime:tibyan-push-wake');
      expect(wakeClient).toContain('HttpsURLConnection.getDefaultHostnameVerifier()');
      expect(wakeClient).toContain('verifier.verify(SUPABASE_HOST, ssl.getSession())');
      expect(wakeClient).toContain('phx_join');
      expect(wakeClient).toContain('heartbeat');
      expect(wakeClient).toContain('HEARTBEAT_INTERVAL_SEC = 40L');
      expect(wakeClient).toContain('TibyanNotificationPoller.pollOnce(appCtx, sPreferredNetwork, true)');
      expect(wakeClient).toContain('TibyanPushService.releasePollWakeLock()');

      const pushService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      expect(pushService).toContain('TibyanRealtimeWakeClient.ensureConnected(appCtx)');
      expect(pushService).toContain('public static void releasePollWakeLock()');
      expect(pushService).not.toContain('WAKE_LOCK_HOLD_MS = 90_000L');
      expect(pushService).toContain('DOZE_ALARM_STALE_WINDOW_MS');
      expect(pushService).toContain('Intent.ACTION_SCREEN_ON');
      expect(pushService).toContain('Intent.ACTION_USER_PRESENT');
      expect(pushService).toContain('PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED');
      expect(pushService).toContain('NET_CAPABILITY_VALIDATED');
      expect(pushService).toContain('if (sIsForegroundRunning && sActiveInstance != null)');

      const onTaskRemovedBody = pushService.slice(
        pushService.indexOf('public void onTaskRemoved('),
        pushService.indexOf('public void onDestroy()')
      );
      expect(onTaskRemovedBody).toContain('TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);');
      expect(onTaskRemovedBody.indexOf('scheduleForSwipeRecovery')).toBeLessThan(
        onTaskRemovedBody.indexOf('super.onTaskRemoved(rootIntent);')
      );
    });

    it('promotes FGS synchronously in MainActivity.onResume without onPause/onStop FGS churn and supports unconditional swipe recovery', () => {
      const mainAct = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/MainActivity.java'
      );
      expect(mainAct).toContain('TibyanNotificationHelper.hasUserContextFast(appCtx)');
      expect(mainAct).toContain('armBackgroundWatchdogsIfLoggedIn()');
      expect(mainAct).toContain('TibyanAndroidAPK/1.12');

      const onStopBody = mainAct.slice(
        mainAct.indexOf('public void onStop()'),
        mainAct.indexOf('public void onDestroy()')
      );
      expect(onStopBody).toContain('armBackgroundWatchdogsIfLoggedIn()');
      expect(onStopBody).not.toContain('armBackgroundServiceIfLoggedIn()');

      const jobService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanKeepAliveJobService.java'
      );
      expect(jobService).toContain('public static void scheduleForSwipeRecovery(Context context)');
      expect(jobService).toContain('TibyanPushService.releasePollWakeLock()');

      const bootReceiver = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanBootReceiver.java'
      );
      expect(bootReceiver).toContain('TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx)');
      expect(bootReceiver).toContain('TibyanPushService.releasePollWakeLock()');

      const poller = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      expect(poller).toContain('public static boolean pollOnce(Context context, Network preferredNetwork, boolean bypassMinInterval)');
      expect(poller).toContain('missing_device_and_session_token');
      expect(poller).toContain('realtimeSocketConnected');
      expect(poller).toContain('tibyan_apk_v1.12');

      const jsBridge = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanJsBridge.java'
      );
      expect(jsBridge).toContain('public void triggerImmediatePoll()');

      const helper = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationHelper.java'
      );
      expect(helper).toContain('public static boolean hasUserContextFast(Context context)');
      expect(helper).toContain('sChannelsCreated');
    });

    it('fixes global NULL-institution profile device token registration in Migration 058 and wires zero-PII Realtime wakeup end-to-end', () => {
      const sql058 = readWorkspaceFile(
        'supabase/migrations/058_fix_native_push_device_registration_and_poll_metadata.sql'
      );
      expect(sql058).toContain('CREATE OR REPLACE FUNCTION public.register_native_push_device');
      expect(sql058).toContain('IF NOT FOUND THEN');
      expect(sql058).not.toContain('IF v_inst_id IS NULL THEN');
      expect(sql058).toContain("'event_type'");
      expect(sql058).toContain("'deduplication_key'");
      expect(sql058).toContain('CREATE OR REPLACE FUNCTION public.is_notification_visible_to_caller');
      expect(sql058).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql058).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);

      const pushPollFn = readWorkspaceFile('supabase/functions/push-poll/index.ts');
      expect(pushPollFn).toContain('notification_read_receipts');
      expect(pushPollFn).toContain('60 * 60 * 1000');

      const pushDispatchFn = readWorkspaceFile('supabase/functions/push-dispatch/index.ts');
      expect(pushDispatchFn).toContain('/realtime/v1/api/broadcast');
      expect(pushDispatchFn).toContain('tibyan-push-wake');

      const pushTestFn = readWorkspaceFile('supabase/functions/push-test/index.ts');
      expect(pushTestFn).toContain('includeNativeNotification');
      expect(pushTestFn).toContain('tibyan-push-wake');

      const notifSvc = readWorkspaceFile('src/services/notificationService.ts');
      expect(notifSvc).toContain('broadcastNativeRealtimeWakeup');
      expect(notifSvc).toContain('tibyan-push-wake');

      const bridgeSrc = readWorkspaceFile('src/services/capacitorPushBridge.ts');
      expect(bridgeSrc).toContain("'tibyan.id'");
      expect(bridgeSrc).toContain('readSupabaseAuthTokensAsync');
      expect(bridgeSrc).toContain('triggerNativeImmediatePoll');

      const feedHook = readWorkspaceFile('src/hooks/useNotificationsFeed.ts');
      expect(feedHook).toContain('assignedRoles');
      expect(feedHook).toContain('effectiveRolesForPush');
    });

    it('enforces Supabase Free-Plan Egress & Log Ingestion quota guards without degrading real-time push delivery', () => {
      const pushPollFn = readWorkspaceFile('supabase/functions/push-poll/index.ts');
      expect(pushPollFn).not.toContain("'native_push_poll_telemetry_v1'");
      expect(pushPollFn).toContain('15 * 60 * 1000');

      const cloudSync = readWorkspaceFile('src/services/cloudSyncService.ts');
      expect(cloudSync).toContain('IGNORED_REALTIME_CONFIG_KEYS');
      expect(cloudSync).toContain('applyCloudConfigEntries');
      expect(cloudSync).toContain('PULL_DATA_THROTTLE_MS = 120_000');
      expect(cloudSync).toContain('CONFIG_FRESH_TTL_MS = 300_000');
      const visibilityBlock = cloudSync.slice(
        cloudSync.indexOf("window.addEventListener('visibilitychange'"),
        cloudSync.indexOf("window.addEventListener('focus'")
      );
      expect(visibilityBlock).toContain('this.pullAllCloudData(false)');
      expect(visibilityBlock).not.toContain('this.pullAllCloudData(true)');

      const feedHook = readWorkspaceFile('src/hooks/useNotificationsFeed.ts');
      expect(feedHook).toContain('isNotificationsRealtimeConnected()');
      expect(feedHook).toContain('180_000');
      expect(feedHook).not.toContain('}, 10000);');

      const pushService = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanPushService.java'
      );
      expect(pushService).toContain('POLL_SAFETY_NET_WS_CONNECTED_MS = 180_000L');
      expect(pushService).toContain('POLL_FALLBACK_WS_DISCONNECTED_MS = 30_000L');

      const poller = readWorkspaceFile(
        'android/app/src/main/java/id/sch/attibyan/employeehub/TibyanNotificationPoller.java'
      );
      const rpcTierIdx = poller.indexOf('pollViaNativeRpcWithDeviceToken(');
      const edgeTierIdx = poller.indexOf('pollViaEdgePushPoll(');
      expect(rpcTierIdx).toBeGreaterThan(-1);
      expect(edgeTierIdx).toBeGreaterThan(rpcTierIdx);

      const sql058 = readWorkspaceFile(
        'supabase/migrations/058_fix_native_push_device_registration_and_poll_metadata.sql'
      );
      expect(sql058).toContain("INTERVAL '15 minutes'");
    });
  });
});
