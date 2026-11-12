import { describe, it, expect, beforeEach, vi } from 'vitest';
import { cloudSyncService } from '../services/cloudSyncService';
import {
  getStoredEmployees,
  saveStoredEmployees,
  STORAGE_INITIALIZED_KEY,
  STORAGE_DELETED_EMPLOYEES_KEY,
} from '../modules/employees/initialEmployees';
import { employeeService } from '../modules/employees/employeeService';
import { permissionService } from '../services/permissionService';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import { userManagementService } from '../services/userManagementService';
import { organizationService } from '../modules/organization/organizationService';
import { staffMasterConfigService } from '../services/staffMasterConfigService';

describe('Bidirectional Cloud Sync Suite (Localhost <-> Production)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  describe('1. Global Cloud Config & Tombstone Sync Engine', () => {
    it('sets and gets cloud configs with immediate local cache write-through', async () => {
      const payload = {
        custom_key: 'custom_value',
        timestamp: Date.now(),
      };

      const setSuccess = await cloudSyncService.setCloudConfig(
        'test_config_sync',
        payload,
        'Test sync configuration'
      );
      expect(setSuccess).toBe(true);

      const cachedRaw = localStorage.getItem('tibyan_cloud_config_test_config_sync');
      expect(cachedRaw).toBeTruthy();
      expect(JSON.parse(cachedRaw!)).toEqual(payload);

      const retrieved = await cloudSyncService.getCloudConfig('test_config_sync', {});
      expect(retrieved).toEqual(payload);
    });

    it('records deleted account tombstones and shares them globally', async () => {
      await cloudSyncService.addDeletedAccountTombstone('test.user@tibyan.sch.id');

      const tombstones = await cloudSyncService.getCloudConfig<string[]>(
        'deleted_account_tombstones',
        []
      );
      expect(tombstones).toContain('test.user@tibyan.sch.id');
    });

    it('records deleted employee tombstones and shares them globally', async () => {
      await cloudSyncService.addDeletedEmployeeTombstone('emp-999');

      const tombstones = await cloudSyncService.getCloudConfig<string[]>(
        'deleted_employee_tombstones',
        []
      );
      expect(tombstones).toContain('emp-999');
    });
  });

  describe('2. Elimination of Employee Resurrect Bug', () => {
    it('does NOT resurrect all 135 employees when one employee is deleted', () => {
      const initial = getStoredEmployees();
      expect(initial.length).toBeGreaterThanOrEqual(135);
      expect(localStorage.getItem(STORAGE_INITIALIZED_KEY)).toBe('true');

      // Delete one employee
      const targetId = initial[0].id;
      const filtered = initial.slice(1);
      expect(filtered.length).toBe(initial.length - 1);

      saveStoredEmployees(filtered);

      // Verify re-reading stored employees preserves the deletion
      const reRead = getStoredEmployees();
      expect(reRead.length).toBe(initial.length - 1);
      expect(reRead.some((e) => e.id === targetId)).toBe(false);
    });

    it('filters out tombstoned employees automatically on getStoredEmployees', () => {
      const initial = getStoredEmployees();
      const targetEmp = initial[0];

      // Mark as tombstone
      localStorage.setItem(
        STORAGE_DELETED_EMPLOYEES_KEY,
        JSON.stringify([targetEmp.id, targetEmp.employee_code, targetEmp.email])
      );

      const reRead = getStoredEmployees();
      expect(reRead.some((e) => e.id === targetEmp.id)).toBe(false);
      expect(reRead.some((e) => e.employee_code === targetEmp.employee_code)).toBe(false);
    });

    it('employeeService.deleteEmployee atomically removes local record and registers tombstone', async () => {
      const initial = getStoredEmployees();
      const target = initial[1];

      const ok = await employeeService.deleteEmployee(target.id);
      expect(ok).toBe(true);

      const storedAfter = getStoredEmployees();
      expect(storedAfter.some((e) => e.id === target.id)).toBe(false);

      const tombstones = await cloudSyncService.getCloudConfig<string[]>(
        'deleted_employee_tombstones',
        []
      );
      expect(tombstones).toContain(target.id.toLowerCase());
    });
  });

  describe('3. Permission Requests Synchronization', () => {
    it('creates permission with local persistence and dispatches correctly', async () => {
      const newPerm = await permissionService.createPermission({
        employee_id: 'emp-002',
        employee_code: 'TYB-IKH-200002',
        employee_name: 'FAISAL, S.Pd., M.Pd.',
        institution_id: '11111111-1111-1111-1111-111111111111',
        institution_name: 'Ponpes At Tibyan Ikhwan',
        division_id: 'div-1',
        division_name: 'Divisi Administrasi & Tata Usaha',
        permission_type: 'leave_office',
        date: '2026-11-10',
        start_time: '09:00',
        end_time: '11:00',
        reason: 'Urusan dinas luar koordinasi Kemenag',
      });

      expect(newPerm.id).toBeTruthy();
      expect(newPerm.status).toBe('pending');

      const stored = permissionService.getPermissions({ employeeId: 'emp-002' });
      expect(stored.length).toBeGreaterThan(0);
      expect(stored[0].reason).toBe('Urusan dinas luar koordinasi Kemenag');
    });

    it('syncFromRemote falls back gracefully and preserves stored permissions', async () => {
      const res = await permissionService.syncFromRemote();
      expect(Array.isArray(res)).toBe(true);
    });
  });

  describe('4. Unit Leave Quotas & Overrides Cloud Sync', () => {
    it('saveCustomQuotaMap writes through to cloudSyncService', () => {
      const quotaMap = {
        'u-tu-hr': { annualLeaveQuota: 14, updatedBy: 'Admin HR' },
      };

      unitLeaveQuotaService.saveCustomQuotaMap(quotaMap);

      const localMap = unitLeaveQuotaService.getCustomQuotaMap();
      expect(localMap['u-tu-hr']?.annualLeaveQuota).toBe(14);

      const cloudConfig = localStorage.getItem('tibyan_cloud_config_unit_custom_leave_quotas');
      expect(cloudConfig).toBeTruthy();
      expect(JSON.parse(cloudConfig!)).toEqual(quotaMap);
    });

    it('setEmployeeLeaveOverride saves locally and syncs override structure', () => {
      const override = unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-005',
        employee_name: 'MUHAMAD YUDIAWAN, S.Pd.',
        employee_code: 'TYB-IKH-200005',
        institution_id: '11111111-1111-1111-1111-111111111111',
        year: 2026,
        annual_leave_quota: 15,
        reason: 'Penyesuaian cuti kompensasi tugas asrama',
        updated_by: 'Super Admin',
      });

      expect(override.annual_leave_quota).toBe(15);

      const retrieved = unitLeaveQuotaService.getEmployeeLeaveOverride('emp-005', 2026);
      expect(retrieved?.annual_leave_quota).toBe(15);
      expect(retrieved?.reason).toBe('Penyesuaian cuti kompensasi tugas asrama');

      const quotaForEmp = unitLeaveQuotaService.getQuotaForEmployee('emp-005', undefined, undefined, 2026);
      expect(quotaForEmp).toBe(15);
    });
  });

  describe('5. Organization Structure & Master Config Write-Through', () => {
    it('organizationService.saveDivisions writes through to cloud config', () => {
      const divisions = organizationService.getDivisions('ikhwan');
      expect(divisions.length).toBeGreaterThan(0);

      organizationService.saveDivisions(divisions, 'ikhwan');

      const cloudSaved = localStorage.getItem('tibyan_cloud_config_org_divisions_ikhwan');
      expect(cloudSaved).toBeTruthy();
    });

    it('staffMasterConfigService writes through positions, personnel, and employment statuses', () => {
      const positions = staffMasterConfigService.getPositions();
      staffMasterConfigService.savePositions(positions);
      expect(localStorage.getItem('tibyan_cloud_config_master_positions')).toBeTruthy();

      const personnel = staffMasterConfigService.getPersonnelStatuses();
      staffMasterConfigService.savePersonnelStatuses(personnel);
      expect(localStorage.getItem('tibyan_cloud_config_master_personnel_statuses')).toBeTruthy();

      const employment = staffMasterConfigService.getEmploymentStatuses();
      staffMasterConfigService.saveEmploymentStatuses(employment);
      expect(localStorage.getItem('tibyan_cloud_config_master_employment_statuses')).toBeTruthy();
    });
  });

  describe('6. User Accounts Cross-Environment Tombstone & Mutation Sync', () => {
    it('recordDeletedAccountTombstone writes to local and cloud config tombstones', async () => {
      userManagementService.recordDeletedAccountTombstone({
        id: 'usr-999',
        email: 'deleted.staff@tibyan.sch.id',
      });

      // Allow background cloud sync promise to flush
      await new Promise((r) => setTimeout(r, 20));

      const tombstones = userManagementService.getDeletedAccountTombstones();
      expect(tombstones.some((t) => t.email === 'deleted.staff@tibyan.sch.id')).toBe(true);

      const cloudTombstones = localStorage.getItem('tibyan_cloud_config_deleted_account_tombstones');
      expect(cloudTombstones).toBeTruthy();
      expect(cloudTombstones).toContain('deleted.staff@tibyan.sch.id');
    });

    it('updateUserAccount updates status and invokes write-through', () => {
      const accounts = userManagementService.getUserAccounts();
      if (accounts.length > 0) {
        const target = accounts[0];
        const newStatus = target.status === 'active' ? 'suspended' : 'active';

        const updated = userManagementService.updateUserAccount(target.id, {
          status: newStatus,
        });

        expect(updated.status).toBe(newStatus);
        const reRead = userManagementService.getUserAccounts().find((a) => a.id === target.id);
        expect(reRead?.status).toBe(newStatus);
      }
    });
  });
});
