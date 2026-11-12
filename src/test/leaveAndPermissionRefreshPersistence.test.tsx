import { describe, it, expect, vi, beforeEach } from 'vitest';
import { leaveService } from '../modules/leave/leaveService';
import { permissionService } from '../services/permissionService';

describe('Leave and Permission Refresh Persistence Test Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  describe('Leave Request Persistence & Admin HR Visibility', () => {
    it('should persist leave request locally and in cloudSync when created', async () => {
      const payload = {
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-1',
        start_date: '2026-12-01',
        end_date: '2026-12-03',
        reason: 'Keperluan keluarga di luar kota',
      };

      const created = await leaveService.createLeaveRequest(payload, 'user-001');

      expect(created).toBeDefined();
      expect(created.id).toBeDefined();
      expect(created.status).toBe('submitted');

      // Check localStorage store
      const storedRaw = localStorage.getItem('tibyan_leave_requests');
      expect(storedRaw).toBeTruthy();
      const stored = JSON.parse(storedRaw!);
      expect(stored.some((r: { id: string }) => r.id === created.id)).toBe(true);

      // Check cloudSync config store
      const cloudRaw = localStorage.getItem('tibyan_cloud_config_shared_leave_requests_v1');
      expect(cloudRaw).toBeTruthy();
      const cloud = JSON.parse(cloudRaw!);
      expect(cloud.some((r: { id: string }) => r.id === created.id)).toBe(true);
    });

    it('should return leave request upon page refresh (re-query via getLeaveRequests)', async () => {
      const payload = {
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-1',
        start_date: '2026-12-05',
        end_date: '2026-12-06',
        reason: 'Urusan mendesak keluarga',
      };

      const created = await leaveService.createLeaveRequest(payload);

      // Simulate F5 page refresh: call getLeaveRequests with filter for employee
      const refreshedRequests = await leaveService.getLeaveRequests({
        employeeId: 'emp-001',
      });

      expect(refreshedRequests.length).toBeGreaterThan(0);
      const match = refreshedRequests.find((r) => r.id === created.id);
      expect(match).toBeDefined();
      expect(match?.reason).toBe('Urusan mendesak keluarga');
    });

    it('should make pending leave requests visible in Admin HR approval queue', async () => {
      const payload = {
        employee_id: 'emp-002',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-1',
        start_date: '2026-12-10',
        end_date: '2026-12-12',
        reason: 'Cuti tahunan untuk ibadah umrah',
      };

      const created = await leaveService.createLeaveRequest(payload);

      // Admin HR retrieves all leave requests across the institution
      const adminQueue = await leaveService.getLeaveRequests({
        institutionId: '11111111-1111-1111-1111-111111111111',
      });

      expect(adminQueue.some((r) => r.id === created.id)).toBe(true);

      // Verify that status is considered part of the queue (submitted or in_review)
      const queueItems = adminQueue.filter(
        (r) => r.status === 'submitted' || r.status === 'in_review'
      );
      expect(queueItems.some((r) => r.id === created.id)).toBe(true);
    });
  });

  describe('Permission Request Persistence & Non-destructive Sync', () => {
    it('should persist permission request in local storage and write-through to cloudSyncService', async () => {
      const payload = {
        employee_id: 'emp-002',
        employee_code: 'TYB-IKH-200002',
        employee_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        unit_id: 'u-dik-kur',
        unit_name: 'Kurikulum & Guru MTs/MA',
        position_name: 'Guru',
        permission_type: 'leave_office' as const,
        date: '2026-11-10',
        start_time: '10:00',
        end_time: '12:00',
        reason: 'Keperluan mendesak mengurus dokumen dinas',
      };

      const created = await permissionService.createPermission(payload);
      expect(created).toBeDefined();
      expect(created.id).toBeDefined();

      // Verify stored in localStorage
      const stored = permissionService.getPermissions();
      expect(stored.some((p) => p.id === created.id)).toBe(true);

      // Verify written to cloud config
      const cloudRaw = localStorage.getItem('tibyan_cloud_config_shared_permission_requests_v1');
      expect(cloudRaw).toBeTruthy();
      const cloud = JSON.parse(cloudRaw!);
      expect(cloud.some((p: { id: string }) => p.id === created.id)).toBe(true);
    });

    it('should NOT wipe local permissions when syncFromRemote runs with empty remote', async () => {
      const payload = {
        employee_id: 'emp-002',
        employee_code: 'TYB-IKH-200002',
        employee_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        unit_id: 'u-dik-kur',
        unit_name: 'Kurikulum & Guru MTs/MA',
        position_name: 'Guru',
        permission_type: 'leave_office' as const,
        date: '2026-11-11',
        reason: 'Izin tugas luar dinas sekolah',
      };

      const created = await permissionService.createPermission(payload);

      // Run syncFromRemote (simulating page reload with remote data)
      const synced = await permissionService.syncFromRemote();
      expect(synced.some((p) => p.id === created.id)).toBe(true);

      // Verify getPermissions() still contains the request
      const afterSync = permissionService.getPermissions();
      expect(afterSync.some((p) => p.id === created.id)).toBe(true);
    });

    it('should match permission requests by multi-identity (ID, Code, or Name)', async () => {
      const payload = {
        employee_id: 'emp-002',
        employee_code: 'TYB-IKH-200002',
        employee_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        unit_id: 'u-dik-kur',
        unit_name: 'Kurikulum & Guru MTs/MA',
        position_name: 'Guru',
        permission_type: 'leave_office' as const,
        date: '2026-11-12',
        reason: 'Mengikuti musyawarah kurikulum terpadu',
      };

      const created = await permissionService.createPermission(payload);

      // Filter by employee ID
      const byId = permissionService.getPermissions({ employeeId: 'emp-002' });
      expect(byId.some((p) => p.id === created.id)).toBe(true);

      // Filter by employee Code
      const byCode = permissionService.getPermissions({ employeeId: 'TYB-IKH-200002' });
      expect(byCode.some((p) => p.id === created.id)).toBe(true);
    });

    it('should allow cancelling permission with multi-identity matching', async () => {
      const payload = {
        employee_id: 'emp-002',
        employee_code: 'TYB-IKH-200002',
        employee_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-dik',
        division_name: 'Pendidikan & Pengajaran',
        unit_id: 'u-dik-kur',
        unit_name: 'Kurikulum & Guru MTs/MA',
        position_name: 'Guru',
        permission_type: 'leave_office' as const,
        date: '2026-11-15',
        reason: 'Izin yang akan dibatalkan sendiri oleh pemohon',
      };

      const created = await permissionService.createPermission(payload);
      expect(created.status).toBe('pending');

      const cancelled = await permissionService.cancelPermission(created.id, 'emp-002');
      expect(cancelled.status).toBe('cancelled');

      const updated = permissionService.getPermissionById(created.id);
      expect(updated?.status).toBe('cancelled');
    });
  });
});
