// src/test/nxAdminPortalPages.test.tsx
// Comprehensive Vitest suite for Fase 5 Admin Portal & Shared Modals (--nx-* design system)

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Fase 5 — Admin Portal Pages & Shared Modals (--nx-* Design System)', () => {
  const rootDir = path.resolve(__dirname, '../../');

  const adminFiles = [
    // Admin Pages
    'src/pages/admin/AdminContractsPage.tsx',
    'src/pages/admin/AdminDashboardPage.tsx',
    'src/pages/admin/AdminDisciplinaryPage.tsx',
    'src/pages/admin/AdminDocumentsPage.tsx',
    'src/pages/admin/AdminEmployeesPage.tsx',
    'src/pages/admin/AdminKpiPage.tsx',
    'src/pages/admin/AdminLeaveApprovalsPage.tsx',
    'src/pages/admin/AdminOrganizationPage.tsx',
    'src/pages/admin/AdminPayrollPage.tsx',
    'src/pages/admin/AdminPerformancePage.tsx',
    'src/pages/admin/AdminPermissionsPage.tsx',
    'src/pages/admin/AdminPortalJumperPage.tsx',
    'src/pages/admin/AdminRecruitmentPage.tsx',
    'src/pages/admin/AdminUsersPage.tsx',
    'src/pages/admin/AttendancePage.tsx',
    'src/pages/admin/MigrationAndUATPage.tsx',
    'src/pages/reports/ReportsPage.tsx',
    'src/pages/audit/AuditPage.tsx',
    'src/pages/announcements/AnnouncementsPage.tsx',
    'src/pages/public/PublicCareersPage.tsx',

    // Shared Admin Modals & Dashboard Views
    'src/components/contracts/ContractFormModal.tsx',
    'src/components/disciplinary/DisciplinaryFormModal.tsx',
    'src/components/documents/DocumentVerificationModal.tsx',
    'src/components/documents/DocumentUploadModal.tsx',
    'src/components/employees/BulkImportModal.tsx',
    'src/components/employees/EmployeeHistoryTimeline.tsx',
    'src/components/fingerprint/DeviceMappingModal.tsx',
    'src/components/kpi/KpiFormModal.tsx',
    'src/components/leave/ApprovalActionModal.tsx',
    'src/components/leave/ApproverDelegationModal.tsx',
    'src/components/leave/LeaveTimeline.tsx',
    'src/components/payroll/PaycheckDetailModal.tsx',
    'src/components/payroll/PayrollImportModal.tsx',
    'src/components/payroll/PeriodCreateModal.tsx',
    'src/components/performance/PerformanceEvaluationModal.tsx',
    'src/components/performance/PerformanceObjectionModal.tsx',
    'src/components/recruitment/CandidateConversionModal.tsx',
    'src/components/announcements/MandatoryAnnouncementModal.tsx',
    'src/components/attendance/AttendanceOverrideModal.tsx',
    'src/components/dashboard/HRDashboardView.tsx',
    'src/components/dashboard/LeaderDashboardView.tsx',
    'src/components/dashboard/PayrollDashboardView.tsx',
    'src/components/dashboard/PembinaDashboardView.tsx',
    'src/components/dashboard/RecruiterDashboardView.tsx',
    'src/components/dashboard/SuperAdminDashboardView.tsx',
    'src/components/dashboard/UnitLeaderDashboardView.tsx',
    'src/components/dashboard/common/DashboardStateWidgets.tsx',
  ];

  const allowedNeuoFiles = new Set([
    'AdminContractsPage.tsx',
    'AdminDisciplinaryPage.tsx',
    'AdminDocumentsPage.tsx',
    'AdminEmployeesPage.tsx',
    'AdminLeaveApprovalsPage.tsx',
    'AdminOrganizationPage.tsx',
    'AdminPayrollPage.tsx',
    'AdminPerformancePage.tsx',
    'AdminPermissionsPage.tsx',
    'AdminPortalJumperPage.tsx',
    'AdminRecruitmentPage.tsx',
    'AdminUsersPage.tsx',
    'AttendancePage.tsx',
    'MigrationAndUATPage.tsx',
    'AnnouncementsPage.tsx',
    'AuditPage.tsx',
    'PublicCareersPage.tsx',
    'ReportsPage.tsx',
  ]);

  it('verifies all Fase 5 files exist on disk', () => {
    adminFiles.forEach((fileRel) => {
      const fullPath = path.join(rootDir, fileRel);
      expect(fs.existsSync(fullPath), `Expected ${fileRel} to exist`).toBe(true);
    });
  });

  it('verifies ContractFormModal safely clears timers with useRef on close and unmount', () => {
    const modalPath = path.join(rootDir, 'src/components/contracts/ContractFormModal.tsx');
    const content = fs.readFileSync(modalPath, 'utf-8');

    expect(content).toContain('closeTimerRef');
    expect(content).toContain('useRef<ReturnType<typeof setTimeout> | null>(null)');
    expect(content).toContain('clearTimeout(closeTimerRef.current)');
  });

  it('verifies financial and audit surfaces are solid without gradients or backdrop blur', () => {
    const financialFiles = [
      'src/pages/admin/AdminPayrollPage.tsx',
      'src/pages/audit/AuditPage.tsx',
      'src/pages/reports/ReportsPage.tsx',
    ];

    financialFiles.forEach((f) => {
      const fullPath = path.join(rootDir, f);
      const content = fs.readFileSync(fullPath, 'utf-8');

      expect(content).not.toMatch(/backdrop-blur/);
      expect(content).not.toMatch(/bg-gradient-to/);
      expect(content).toContain('var(--nx-surface)');
    });
  });

  it('verifies modals use solid bg-black/45 backdrop and var(--nx-shadow-menu) panels', () => {
    const modalFiles = [
      'src/components/payroll/PayrollImportModal.tsx',
      'src/components/payroll/PeriodCreateModal.tsx',
      'src/components/contracts/ContractFormModal.tsx',
      'src/components/documents/DocumentVerificationModal.tsx',
      'src/components/recruitment/CandidateConversionModal.tsx',
      'src/components/disciplinary/DisciplinaryFormModal.tsx',
      'src/components/performance/PerformanceEvaluationModal.tsx',
      'src/components/kpi/KpiFormModal.tsx',
    ];

    modalFiles.forEach((f) => {
      const fullPath = path.join(rootDir, f);
      const content = fs.readFileSync(fullPath, 'utf-8');

      expect(content).toMatch(/bg-black\/45/);
      expect(content).toMatch(/var\(--nx-shadow-menu\)/);
      expect(content).not.toMatch(/backdrop-blur/);
    });
  });

  it('verifies ZERO forbidden classes or tokens across all Fase 5 admin portal files', () => {
    const violations: string[] = [];

    adminFiles.forEach((fileRel) => {
      const fullPath = path.join(rootDir, fileRel);
      const content = fs.readFileSync(fullPath, 'utf-8');
      const lines = content.split('\n');
      const fileName = path.basename(fileRel);

      lines.forEach((line, idx) => {
        const lineNum = idx + 1;

        // 1. Nusuk brand word
        if (/Nusuk/i.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Brand word Nusuk found: ${line.trim()}`);
        }

        // 2. Legacy min-* classes
        if (/min-(card|dialog|input|button|surface|data-surface|table-row|border)/.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Legacy min-* class found: ${line.trim()}`);
        }

        // 3. Legacy btn-* classes
        if (/\bbtn-(primary|secondary)\b/.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Legacy btn-* class found: ${line.trim()}`);
        }

        // 4. Backdrop blur
        if (/backdrop-blur/.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Forbidden backdrop-blur found: ${line.trim()}`);
        }

        // 5. font-black
        if (/\bfont-black\b/.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Forbidden font-black found: ${line.trim()}`);
        }

        // 6. Non-permitted animations
        if (/animate-(pulse|bounce|ping|spin-slow)/.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Forbidden animation found: ${line.trim()}`);
        }

        // 7. Gradients
        if (/bg-gradient-to-/.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Forbidden gradient found: ${line.trim()}`);
        }

        // 8. neuo-* (strict check)
        if (/neuo-/.test(line)) {
          if (allowedNeuoFiles.has(fileName) && /neuo-search-input/.test(line)) {
            if (/shadow-none/.test(line) || /bg-white/.test(line) || /bg-slate-50/.test(line)) {
              violations.push(`[${fileRel}:${lineNum}] neuo-search-input has forbidden flattener classes: ${line.trim()}`);
            }
          } else {
            violations.push(`[${fileRel}:${lineNum}] Forbidden neuo-* class found: ${line.trim()}`);
          }
        }

        // 9. Physical RTL utilities
        if (/\b(pl-\d|pr-\d|ml-\d|mr-\d|left-\d|right-\d|text-left|text-right)\b/.test(line)) {
          if (/className/.test(line) || /class/.test(line)) {
            violations.push(`[${fileRel}:${lineNum}] Physical RTL utility found: ${line.trim()}`);
          }
        }

        // 10. Shadows
        if (/\bshadow-(xs|sm|md|lg|xl|2xl|inner)\b/.test(line) && !/print:shadow-none/.test(line)) {
          violations.push(`[${fileRel}:${lineNum}] Forbidden shadow utility found: ${line.trim()}`);
        }
      });
    });

    expect(violations).toEqual([]);
  });
});
