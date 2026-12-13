import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isDummyEmployeeRecord,
  getStoredEmployees,
  saveStoredEmployees,
  STORAGE_EMPLOYEES_KEY,
  STORAGE_INITIALIZED_KEY,
  STORAGE_DELETED_EMPLOYEES_KEY,
} from '../modules/employees/initialEmployees';
import { employeeService } from '../modules/employees/employeeService';
import {
  userManagementService,
  isDummyUserAccount,
  DEFAULT_EMAIL_CONFIG,
} from '../services/userManagementService';
import { performanceService } from '../services/performanceService';
import { fingerprintService } from '../services/fingerprintService';
import { scheduleService } from '../services/scheduleService';
import { recruitmentService } from '../services/recruitmentService';
import { announcementService } from '../services/announcementService';
import { migrationService } from '../services/migrationService';
import { auditService, AUDIT_STORAGE_KEY } from '../modules/audit/auditService';
import { disciplinaryService } from '../services/disciplinaryService';
import { kpiService, KPI_STORAGE_KEY } from '../services/kpiService';
import { sopService, SOP_STORAGE_KEY } from '../services/sopService';
import { notificationService } from '../services/notificationService';
import { reportService } from '../modules/reports/reportService';
import type { Employee } from '../types/employee';
import type { UserAccount } from '../types/userManagement';

const rootDir = path.resolve(__dirname, '../..');

function makeSyntheticRealEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-sim-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-SIM-001',
    full_name: 'PEGAWAI SIMULASI NYATA',
    email: 'pegawai.simulasi.001@attibyan.sch.id',
    phone: '081200000001',
    gender: 'L',
    employment_status: 'permanent',
    joined_date: '2024-01-01',
    active: true,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Production Dummy Data Purge & Cache Synchronization', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  describe('1. Dummy Identity Detection & Real Employee Protection', () => {
    it('flags residual seed dummy employees (including EMP-IKH-010 & EMP-IKH-012) while protecting real TYB-* codes', () => {
      expect(
        isDummyEmployeeRecord({
          id: 'bbbbbbbb-0010-0000-0000-000000000010',
          employee_code: 'EMP-IKH-010',
          full_name: 'Ustadz Muhammad Ridwan, Al-Hafizh',
          email: 'muhammad.ridwan.1010@attibyan.sch.id',
        })
      ).toBe(true);

      expect(
        isDummyEmployeeRecord({
          id: 'bbbbbbbb-0012-0000-0000-000000000012',
          employee_code: 'EMP-IKH-012',
          full_name: 'Ustadz Abdullah Halim, S.Ag.',
          email: 'abdullah.halim@tibyan.sch.id',
        })
      ).toBe(true);

      expect(
        isDummyEmployeeRecord({
          id: 'emp-uuid-ikhwan-a',
          employee_code: 'TY-IKH-001',
          full_name: 'Ustadz Ahmad Fauzi, Lc.',
        })
      ).toBe(true);

      // Reused 0001..0009 UUIDs carrying real TYB-* codes must NEVER be flagged as dummy
      expect(
        isDummyEmployeeRecord({
          id: 'bbbbbbbb-0001-0000-0000-000000000001',
          employee_code: 'TYB-SIM-001',
          full_name: 'PEGAWAI SIMULASI NYATA',
          email: 'pegawai.simulasi.001@attibyan.sch.id',
        })
      ).toBe(false);

      expect(
        isDummyUserAccount({
          id: 'usr-dummy',
          employee_id: 'bbbbbbbb-0010-0000-0000-000000000010',
          employee_code: 'EMP-IKH-010',
          full_name: 'Ustadz Muhammad Ridwan, Al-Hafizh',
          email: 'muhammad.ridwan.1010@attibyan.sch.id',
        })
      ).toBe(true);
    });

    it('scrubs dummy employees from cached localStorage and honors synced cloud tombstones in production mode', () => {
      vi.stubEnv('DEV', false);

      const realEmp = makeSyntheticRealEmployee({
        id: 'bbbbbbbb-0099-0000-0000-000000000063',
        employee_code: 'TYB-SIM-099',
        full_name: 'PEGAWAI SIMULASI TETAP',
        email: 'simulasi.tetap.099@attibyan.sch.id',
      });
      const dummyRidwan: Employee = {
        ...makeSyntheticRealEmployee(),
        id: 'bbbbbbbb-0010-0000-0000-000000000010',
        employee_code: 'EMP-IKH-010',
        full_name: 'Ustadz Muhammad Ridwan, Al-Hafizh',
        email: 'ridwan.hafizh@tibyan.sch.id',
      };
      const tombstonedReal = makeSyntheticRealEmployee({
        id: 'bbbbbbbb-0098-0000-0000-000000000062',
        employee_code: 'TYB-SIM-098',
        full_name: 'PEGAWAI SIMULASI DIHAPUS',
        email: 'simulasi.dihapus.098@attibyan.sch.id',
      });

      localStorage.setItem(
        STORAGE_EMPLOYEES_KEY,
        JSON.stringify([realEmp, dummyRidwan, tombstonedReal])
      );
      localStorage.setItem(STORAGE_INITIALIZED_KEY, 'true');
      localStorage.setItem(STORAGE_DELETED_EMPLOYEES_KEY, JSON.stringify([]));
      localStorage.setItem(
        'tibyan_cloud_config_deleted_employee_tombstones',
        JSON.stringify(['TYB-SIM-098'])
      );

      const loaded = getStoredEmployees();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].employee_code).toBe('TYB-SIM-099');

      // Saving a payload containing dummy rows also strips them automatically
      saveStoredEmployees([realEmp, dummyRidwan]);
      const reloaded = getStoredEmployees();
      expect(reloaded).toHaveLength(1);
      expect(reloaded[0].employee_code).toBe('TYB-SIM-099');
    });
  });

  describe('2. Employee Reconciler & User Management Sync Purge', () => {
    it('rejects remote dummy rows and prunes deleted employees during full branch sync while keeping real staff', () => {
      vi.stubEnv('DEV', false);

      const keptEmployees = Array.from({ length: 10 }, (_, idx) => {
        const num = String(idx + 1).padStart(3, '0');
        return makeSyntheticRealEmployee({
          id: `bbbbbbbb-01${num.slice(1)}-0000-0000-0000000001${num.slice(1)}`,
          employee_code: `TYB-SIM-${num}`,
          full_name: `PEGAWAI SIMULASI ${num}`,
          email: `simulasi.${num}@attibyan.sch.id`,
        });
      });

      const deletedFromServer = makeSyntheticRealEmployee({
        id: 'bbbbbbbb-0200-0000-0000-0000000000c8',
        employee_code: 'TYB-SIM-200',
        full_name: 'PEGAWAI SIMULASI KELUAR',
        email: 'simulasi.keluar@attibyan.sch.id',
      });

      saveStoredEmployees([...keptEmployees, deletedFromServer]);

      const remoteRows = [
        ...keptEmployees.map((e) => ({ ...e })),
        {
          id: 'bbbbbbbb-0010-0000-0000-000000000010',
          institution_id: '11111111-1111-1111-1111-111111111111',
          employee_code: 'EMP-IKH-010',
          full_name: 'Ustadz Muhammad Ridwan, Al-Hafizh',
          email: 'ridwan.hafizh@tibyan.sch.id',
          active: true,
        },
      ];

      const res = employeeService.reconcileRemoteEmployees(remoteRows, { pruneMissingRemote: true });
      expect(res.success).toBe(true);
      expect(res.remoteCount).toBe(10);

      const finalStored = getStoredEmployees();
      expect(finalStored.map((e) => e.employee_code)).not.toContain('EMP-IKH-010');
      expect(finalStored.map((e) => e.employee_code)).not.toContain('TYB-SIM-200');
      expect(finalStored).toHaveLength(10);
    });

    it('never offers dummy seed employees inside bulk user candidates or unprovisioned list in production mode', () => {
      vi.stubEnv('DEV', false);

      const realEmp = makeSyntheticRealEmployee({
        id: 'bbbbbbbb-0301-0000-0000-00000000012d',
        employee_code: 'TYB-SIM-301',
        full_name: 'PEGAWAI SIMULASI BARU',
        email: 'pegawai.baru.301@attibyan.sch.id',
      });
      const dummyEmp: Employee = {
        ...makeSyntheticRealEmployee(),
        id: 'bbbbbbbb-0010-0000-0000-000000000010',
        employee_code: 'EMP-IKH-010',
        full_name: 'Ustadz Muhammad Ridwan, Al-Hafizh',
        email: 'ridwan.hafizh@tibyan.sch.id',
      };
      const existingAccounts: UserAccount[] = [];

      const unprovisioned = userManagementService.getUnprovisionedEmployees(
        [realEmp, dummyEmp],
        existingAccounts
      );
      expect(unprovisioned).toHaveLength(1);
      expect(unprovisioned[0].employee_code).toBe('TYB-SIM-301');

      const candidates = userManagementService.generateBulkCandidates(
        [realEmp, dummyEmp],
        existingAccounts,
        DEFAULT_EMAIL_CONFIG
      );
      expect(candidates).toHaveLength(1);
      expect(candidates[0].employee_code).toBe('TYB-SIM-301');
    });
  });

  describe('3. Zero Dummy Fallback Leakage Across All Domain Services in Production', () => {
    it('returns clean empty arrays / strips legacy mock storage when DEV is false across every service', async () => {
      vi.stubEnv('DEV', false);

      // Seed poisoned legacy mock keys that might sit in a returning user's browser cache
      localStorage.setItem(
        'tibyan_announcements_cache_v1',
        JSON.stringify([
          {
            id: 'a0000000-0000-0000-0000-000000000001',
            title: 'Dummy Announcement',
            body: 'Dummy',
            target_scope: 'yayasan',
            priority: 'normal',
            starts_at: '2026-01-01T00:00:00Z',
            ends_at: '2099-01-01T00:00:00Z',
            is_mandatory_read: false,
            status: 'published',
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ])
      );
      localStorage.setItem(
        AUDIT_STORAGE_KEY,
        JSON.stringify([{ id: 'aud-001', action: 'LOGIN_SUCCESS', entity_type: 'auth', entity_id: 'x', created_at: '2026-01-01T00:00:00Z' }])
      );
      localStorage.setItem('tibyan_disciplinary_records', JSON.stringify([{ id: 'disc-004', employee_name: 'Dodi Supriatna' }]));
      localStorage.setItem(KPI_STORAGE_KEY, JSON.stringify([{ id: 'kpi-001' }]));
      localStorage.setItem(SOP_STORAGE_KEY, JSON.stringify([{ id: 'sop-001' }]));

      expect(await performanceService.getCycles()).toEqual([]);
      expect(await performanceService.getRubrics()).toEqual([]);
      expect(await performanceService.getReviews({})).toEqual([]);

      expect(await fingerprintService.getDevices()).toEqual([]);
      expect(await fingerprintService.getMappings()).toEqual([]);
      expect(await fingerprintService.getQuarantinedEvents()).toEqual([]);
      expect(await fingerprintService.getAttendanceRecords()).toEqual([]);

      expect(await scheduleService.getScheduleAssignments()).toEqual([]);
      expect(await scheduleService.getDailyAttendanceReport({ date: '2026-10-22' })).toEqual([]);
      expect(await scheduleService.getMonthlyAttendanceReport({ month: '2026-10' })).toEqual([]);

      expect(await recruitmentService.getPublicJobs()).toEqual([]);
      expect(await recruitmentService.getPublicJobById('c0000000-0000-0000-0000-000000000001')).toBeNull();
      expect(await recruitmentService.getApplications()).toEqual([]);
      expect(await recruitmentService.getApplicationById('app-001')).toBeNull();

      expect(announcementService.getCachedAnnouncements()).toEqual([]);
      expect(await announcementService.getAnnouncements()).toEqual([]);

      expect(await migrationService.getSources()).toEqual([]);
      expect(await migrationService.getBatches()).toEqual([]);
      expect(await migrationService.getDiscrepancies()).toEqual([]);
      expect(await migrationService.getUATChecklists()).toEqual([]);
      expect(await migrationService.getUATSignOffs()).toEqual([]);

      expect(getStoredEmployees()).toEqual([]);
      expect(await auditService.getAuditLogs()).toEqual([]);
      expect(await disciplinaryService.getDisciplinaryRecords()).toEqual([]);
      expect(await kpiService.getKpiRecords()).toEqual([]);
      expect(await sopService.getSopRecords()).toEqual([]);
      expect(await notificationService.getNotifications({ userId: 'usr-sim-001' }, { limit: 20 })).toEqual([]);

      const auditReport = await reportService.generateAuditReport({});
      expect(auditReport.rows).toEqual([]);
    });
  });

  describe('4. Migration 046 SQL Security & Safety Invariants', () => {
    it('protects real TYB-* rows, purges all known seed IDs, and hardens delete_employee_admin RPC', () => {
      const sql = fs.readFileSync(
        path.join(rootDir, 'supabase/migrations/046_purge_all_dummy_seed_data.sql'),
        'utf-8'
      );

      expect(sql).toContain("COALESCE(employee_code, '') NOT ILIKE 'TYB-%'");
      expect(sql).toContain('bbbbbbbb-0010-0000-0000-000000000010');
      expect(sql).toContain('bbbbbbbb-0012-0000-0000-000000000012');
      expect(sql).toContain('contract_no');
      expect(sql).not.toContain('contract_number');
      expect(sql).toContain('official_letters');
      expect(sql).toContain('audit_official_letters_mutation');
      expect(sql).toContain('v_entity_id := OLD.id');
      expect(sql).not.toMatch(/FROM\s+public\.disciplinary_records[\s\S]{0,200}employee_name/i);
      expect(sql).toContain('77777701-0000-0000-0000-000000000001');
      expect(sql).toContain('a1000000-0000-0000-0000-000000000001');
      expect(sql).toContain('deleted_employee_tombstones');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.delete_employee_admin');
      expect(sql).toContain('SECURITY DEFINER');
      expect(sql).toContain('REVOKE ALL ON FUNCTION public.delete_employee_admin(UUID, TEXT) FROM PUBLIC, anon');
      expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.delete_employee_admin(UUID, TEXT) TO authenticated, service_role');
      expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql).not.toMatch(/WITH CHECK\s*\(\s*true\s*\)/i);
    });
  });
});
