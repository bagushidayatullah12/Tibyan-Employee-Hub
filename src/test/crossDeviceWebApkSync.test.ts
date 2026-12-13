import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as supabaseModule from '../lib/supabase';
import { supabase } from '../lib/supabase';
import {
  clearLiveEmployeeUuidCache,
  getDeterministicEmployeeUuid,
  registerLiveEmployeeUuidAliases,
  resolveLiveEmployeeUuid,
  syncResolveEmployeeUuid,
} from '../utils/uuid';
import {
  dedupePermissionRequests,
  permissionService,
} from '../services/permissionService';
import { leaveService, mergeLeaveRequests } from '../modules/leave/leaveService';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import { notificationService } from '../services/notificationService';
import { cloudSyncService } from '../services/cloudSyncService';
import { offlineMutationQueue } from '../utils/offlineMutationQueue';
import { registerOfflineMutationExecutors } from '../utils/offlineMutationExecutors';
import type { PermissionRequest } from '../types/permission';
import type { LeaveRequest } from '../types/leave';

const rootDir = path.resolve(__dirname, '../..');

function createQueryChain(resolvedValue: { data: unknown; error: unknown }) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(resolvedValue),
    single: vi.fn().mockResolvedValue(resolvedValue),
    then: vi.fn((fn: (val: unknown) => unknown) => Promise.resolve(resolvedValue).then(fn)),
  };
  return chain;
}

describe('Cross-Device Web PWA <-> Android APK Synchronization Suite', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    clearLiveEmployeeUuidCache();
    cloudSyncService.resetWriteGuards();
    notificationService._resetMockStore();
    permissionService._clearAll();
    const pending = await offlineMutationQueue.list();
    for (const item of pending) {
      await offlineMutationQueue.discard(item.id);
    }
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
      writable: true,
    });
  });

  afterEach(() => {
    clearLiveEmployeeUuidCache();
    cloudSyncService.resetWriteGuards();
    vi.restoreAllMocks();
  });

  describe('1. Canonical Employee UUID Bridge (emp-095 / Hex vs Override)', () => {
    it('keeps getDeterministicEmployeeUuid intact for unit compatibility while live alias bridges Postgres canonical IDs', async () => {
      // Preserve deterministic legacy contract
      expect(getDeterministicEmployeeUuid('emp-095')).toBe(
        'bbbbbbbb-0095-0000-0000-000000000095'
      );

      // Register live DB row with hex UUID (...005f) loaded from Postgres
      const canonicalDbUuid = 'bbbbbbbb-0095-0000-0000-00000000005f';
      registerLiveEmployeeUuidAliases(canonicalDbUuid, [
        'TYB-SIM-095',
        'simulasi.095@tibyan.sch.id',
        'emp-095',
      ]);

      expect(syncResolveEmployeeUuid('emp-095')).toBe(canonicalDbUuid);
      expect(syncResolveEmployeeUuid('bbbbbbbb-0095-0000-0000-000000000095')).toBe(
        canonicalDbUuid
      );
      expect(syncResolveEmployeeUuid(null, 'simulasi.095@tibyan.sch.id')).toBe(
        canonicalDbUuid
      );
      expect(await resolveLiveEmployeeUuid('emp-095')).toBe(canonicalDbUuid);
    });
  });

  describe('2. Permission Duplicate Elimination & Remote Reconciliation', () => {
    it('collapses optimistic prm-... copy when authoritative Postgres UUID row exists for same submission', () => {
      const localDraft: PermissionRequest = {
        id: 'prm-1794822000-abc12',
        employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
        employee_code: 'TYB-SIM-095',
        employee_name: 'PEGAWAI SIMULASI 095',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'late_fingerprint',
        date: '2026-11-16',
        start_time: null,
        end_time: '11:30',
        reason: 'Kendala ban kendaraan di perjalanan',
        status: 'pending_hr',
        also_skip_fingerprint: false,
        kadiv_status: null,
        hr_status: 'pending',
        created_at: '2026-11-16T08:00:00Z',
        updated_at: '2026-11-16T08:00:00Z',
      };

      const postgresCanonical: PermissionRequest = {
        ...localDraft,
        id: '9e2c11a4-7b23-4b88-9001-123456789001',
        employee_id: 'bbbbbbbb-0095-0000-0000-00000000005f',
        updated_at: '2026-11-16T08:00:01Z',
      };

      const separatePermission: PermissionRequest = {
        ...postgresCanonical,
        id: '9e2c11a4-7b23-4b88-9001-123456789002',
        date: '2026-11-17',
        reason: 'Keperluan keluarga resmi',
      };

      const deduped = dedupePermissionRequests([
        localDraft,
        postgresCanonical,
        separatePermission,
      ]);

      expect(deduped).toHaveLength(2);
      expect(deduped.some((r) => r.id === localDraft.id)).toBe(false);
      expect(deduped.some((r) => r.id === postgresCanonical.id)).toBe(true);
      expect(deduped.some((r) => r.id === separatePermission.id)).toBe(true);
    });

    it('reconciles empty remote permission_requests cleanly while retaining pending offline outbox mutations', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const staleOrphan: PermissionRequest = {
        id: '9e2c11a4-7b23-4b88-9001-000000000099',
        employee_id: 'emp-002',
        employee_code: 'TYB-SIM-002',
        employee_name: 'PEGAWAI SIMULASI 002',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'leave_office',
        date: '2026-11-15',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Sudah dihapus di server',
        status: 'pending',
        also_skip_fingerprint: false,
        kadiv_status: 'pending',
        hr_status: null,
        created_at: '2026-11-15T08:00:00Z',
        updated_at: '2026-11-15T08:00:00Z',
      };

      const outboxPending: PermissionRequest = {
        ...staleOrphan,
        id: 'prm-local-queued-1',
        date: '2026-11-18',
        reason: 'Antrean offline pending',
      };

      localStorage.setItem(
        'tibyan_permission_requests_v1',
        JSON.stringify([staleOrphan, outboxPending])
      );

      await offlineMutationQueue.enqueue({
        kind: 'permission.create',
        idempotencyKey: `permission:${outboxPending.id}`,
        summary: 'Pending permission',
        payload: { ...outboxPending, local_id: outboxPending.id },
      });

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'permission_requests') {
          return createQueryChain({ data: [], error: null });
        }
        return createQueryChain({ data: [], error: null });
      }) as never);

      const result = await permissionService.syncFromRemote();
      expect(result.some((r) => r.id === staleOrphan.id)).toBe(false);
      expect(result.some((r) => r.id === outboxPending.id)).toBe(true);
    });

    it('replaces temp prm-... ID during offline outbox flush without writing forbidden shared_permission_requests_sync_ts', async () => {
      registerOfflineMutationExecutors();
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const setCloudSpy = vi.spyOn(cloudSyncService, 'setCloudConfig').mockResolvedValue(true);
      const insertedUuid = '8b1d11a4-7b23-4b88-9001-123456789088';

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'permission_requests') {
          return createQueryChain({ data: { id: insertedUuid }, error: null });
        }
        return createQueryChain({ data: null, error: null });
      }) as never);

      const tempPerm: PermissionRequest = {
        id: 'prm-offline-temp-7',
        employee_id: 'bbbbbbbb-0095-0000-0000-00000000005f',
        employee_code: 'TYB-SIM-095',
        employee_name: 'PEGAWAI SIMULASI 095',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        permission_type: 'late_fingerprint',
        date: '2026-11-19',
        start_time: null,
        end_time: '10:30',
        reason: 'Offline outbox sync test',
        status: 'pending_hr',
        also_skip_fingerprint: false,
        kadiv_status: null,
        hr_status: 'pending',
        created_at: '2026-11-19T07:00:00Z',
        updated_at: '2026-11-19T07:00:00Z',
      };

      localStorage.setItem('tibyan_permission_requests_v1', JSON.stringify([tempPerm]));
      await offlineMutationQueue.enqueue({
        kind: 'permission.create',
        idempotencyKey: `permission:${tempPerm.id}`,
        summary: 'Flush permission',
        payload: { ...tempPerm, local_id: tempPerm.id },
      });

      await offlineMutationQueue.flushAll();

      const updatedStored = permissionService.getPermissions();
      expect(updatedStored.some((p) => p.id === 'prm-offline-temp-7')).toBe(false);
      expect(updatedStored.some((p) => p.id === insertedUuid)).toBe(true);
      expect(
        setCloudSpy.mock.calls.some(([key]) => key === 'shared_permission_requests_sync_ts')
      ).toBe(false);
    });
  });

  describe('3. Leave Sync & Quota Override Field Mapping', () => {
    it('maps notes column from Postgres overrides and resolves aliases cleanly', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const canonicalUuid = 'bbbbbbbb-0095-0000-0000-00000000005f';
      registerLiveEmployeeUuidAliases(canonicalUuid, ['emp-095', 'TYB-SIM-095']);

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'employee_leave_quota_overrides') {
          return createQueryChain({
            data: [
              {
                id: 'ovr-db-1',
                employee_id: canonicalUuid,
                institution_id: '11111111-1111-1111-1111-111111111111',
                year: 2026,
                annual_leave_quota: 18,
                used_leave_adjustment: 2,
                notes: 'Penyesuaian kuota khusus simulasi',
                created_at: '2026-11-01T00:00:00Z',
                updated_at: '2026-11-01T00:00:00Z',
              },
            ],
            error: null,
          });
        }
        return createQueryChain({ data: [], error: null });
      }) as never);

      const synced = await unitLeaveQuotaService.syncEmployeeLeaveOverridesFromRemote();
      expect(synced).toHaveLength(1);
      expect(synced[0].reason).toBe('Penyesuaian kuota khusus simulasi');

      const matchedViaLegacy = unitLeaveQuotaService.getEmployeeLeaveOverride('emp-095', 2026);
      expect(matchedViaLegacy?.annual_leave_quota).toBe(18);
    });

    it('deduplicates temp leave-loc-... entries against Postgres UUID leave_requests', () => {
      const dbLeave: LeaveRequest = {
        id: 'c3d4e5f6-1111-4000-8000-000000000001',
        employee_id: 'bbbbbbbb-0002-0000-0000-000000000002',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: '50000000-0000-0000-0000-000000000001',
        start_date: '2026-12-10',
        end_date: '2026-12-12',
        duration_days: 3,
        reason: 'Cuti keluarga simulasi',
        status: 'submitted',
        is_retroactive: false,
        created_at: '2026-11-16T08:00:00Z',
        updated_at: '2026-11-16T08:00:00Z',
      };

      const tempLeave: LeaveRequest = {
        ...dbLeave,
        id: 'leave-loc-1794822000',
        employee_id: 'emp-002',
      };

      const merged = mergeLeaveRequests([dbLeave], [tempLeave]);
      expect(merged).toHaveLength(1);
      expect(merged[0].id).toBe(dbLeave.id);

      // Suppress unused import lint on leaveService
      expect(typeof leaveService.getLeaveRequests).toBe('function');
    });
  });

  describe('4. Cross-Device Notification Read Receipts & Sync', () => {
    it('syncs broadcast/role read receipts via mark_notifications_read_for_caller and excludes INITIAL_MOCK_NOTIFICATIONS without clobbering shared_notifications_v1', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
      notificationService._setForceLiveSupabaseForTest(true);

      const broadcastId = 'f1000000-0000-4000-8000-000000000101';
      const syncedRemoteBroadcastId = 'f1000000-0000-4000-8000-000000000202';
      let mockReadReceipts: Array<{ notification_id: string }> = [
        { notification_id: syncedRemoteBroadcastId },
      ];

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'notifications') {
          return createQueryChain({
            data: [
              {
                id: broadcastId,
                recipient_id: null,
                target_role: 'admin_hr',
                target_scope: 'role',
                institution_id: '11111111-1111-1111-1111-111111111111',
                event_type: 'permission.submitted',
                title: 'Permohonan Izin Baru',
                body: 'Simulasi izin menunggu persetujuan Admin HR',
                priority: 'high',
                delivery_channel: 'both',
                delivery_status: 'delivered',
                retry_count: 0,
                read_at: null,
                created_at: '2026-11-16T08:00:00Z',
              },
              {
                id: syncedRemoteBroadcastId,
                recipient_id: null,
                target_role: 'admin_hr',
                target_scope: 'role',
                institution_id: '11111111-1111-1111-1111-111111111111',
                event_type: 'announcement.published',
                title: 'Pengumuman Cabang',
                body: 'Sudah dibaca di perangkat Web Desktop',
                priority: 'normal',
                delivery_channel: 'in_app',
                delivery_status: 'delivered',
                retry_count: 0,
                read_at: null,
                created_at: '2026-11-16T07:00:00Z',
              },
            ],
            error: null,
          });
        }
        if (table === 'notification_read_receipts') {
          return createQueryChain({ data: mockReadReceipts, error: null });
        }
        return createQueryChain({ data: [], error: null });
      }) as never);

      const rpcSpy = vi
        .spyOn(supabase, 'rpc')
        .mockImplementation((fnName: string, params?: Record<string, unknown>) => {
          if (fnName === 'mark_notifications_read_for_caller') {
            const ids = (params?.p_notification_ids as string[]) || [];
            mockReadReceipts = [
              ...mockReadReceipts,
              ...ids.map((id) => ({ notification_id: id })),
            ];
            return Promise.resolve({ data: { ok: true, marked_count: ids.length }, error: null }) as never;
          }
          return Promise.resolve({ data: { ok: true }, error: null }) as never;
        });

      const setCloudSpy = vi.spyOn(cloudSyncService, 'setCloudConfig').mockResolvedValue(true);

      const ctx = {
        userId: 'aaaaaaaa-0001-0000-0000-000000000001',
        profileId: 'aaaaaaaa-0001-0000-0000-000000000001',
        employeeId: 'bbbbbbbb-0001-0000-0000-000000000001',
        institutionId: '11111111-1111-1111-1111-111111111111',
        roleCodes: ['admin_hr'],
      };

      const unreadBefore = await notificationService.getNotifications(ctx, {
        unreadOnly: true,
        forceRefresh: true,
      });
      // Unread: only broadcastId; syncedRemoteBroadcastId is already read in DB receipts
      expect(unreadBefore.some((n) => n.id === broadcastId)).toBe(true);
      expect(unreadBefore.some((n) => n.id === syncedRemoteBroadcastId)).toBe(false);
      // Mock seed items (a1000000-...) must never appear
      expect(unreadBefore.some((n) => n.id.startsWith('a1000000-'))).toBe(false);

      await notificationService.markAsRead(broadcastId, ctx);

      expect(rpcSpy).toHaveBeenCalledWith('mark_notifications_read_for_caller', {
        p_notification_ids: [broadcastId],
      });
      // Must NOT overwrite shared_notifications_v1 for other users when 1 user marks read
      expect(
        setCloudSpy.mock.calls.some(([key]) => key === 'shared_notifications_v1')
      ).toBe(false);

      const unreadAfter = await notificationService.getNotifications(ctx, {
        unreadOnly: true,
        forceRefresh: true,
      });
      expect(unreadAfter.some((n) => n.id === broadcastId)).toBe(false);
    });

    it('Migration 044 enforces secure caller-scoped notification_read_receipts, canonicalizer trigger, and Realtime', () => {
      const sql044 = fs.readFileSync(
        path.join(rootDir, 'supabase/migrations/044_cross_device_data_and_notification_read_sync.sql'),
        'utf-8'
      );
      expect(sql044).toContain('CREATE TABLE IF NOT EXISTS public.notification_read_receipts');
      expect(sql044).toContain('public.mark_notifications_read_for_caller');
      expect(sql044).toContain('public.get_my_notification_read_ids');
      expect(sql044).toContain('public.trg_canonicalize_employee_reference');
      expect(sql044).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I');
      const stripped = sql044.replace(/--.*$/gm, '');
      expect(stripped).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(stripped).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });
  });
});
