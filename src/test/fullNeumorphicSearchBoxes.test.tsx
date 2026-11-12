import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Full Neumorphism Search Boxes Verification', () => {
  const rootDir = path.resolve(__dirname, '../../');

  it('verifies src/index.css defines flat pill Nusuk-style .neuo-search-input styling without inset shadows', () => {
    const cssPath = path.join(rootDir, 'src/index.css');
    const cssContent = fs.readFileSync(cssPath, 'utf-8');

    expect(cssContent).toContain('.neuo-search-input {');
    expect(cssContent).toContain('background-color: var(--nx-field) !important;');
    expect(cssContent).toContain('border-radius: var(--nx-r-pill) !important;');
    expect(cssContent).toContain('box-shadow: none !important;');
    expect(cssContent).toContain('.neuo-search-input:focus');
    expect(cssContent).toContain('outline: 2px solid var(--nx-focus) !important;');
    expect(cssContent).toContain('.neuo-search-input::placeholder');
  });

  const searchBoxFiles = [
    { file: 'src/components/layout/AdminTopbar.tsx', desc: 'Admin Topbar Global Search' },
    { file: 'src/components/common/CommandBar.tsx', desc: 'Reusable CommandBar Search' },
    { file: 'src/components/ui/NativeSelect.tsx', desc: 'NativeSelect Dropdown Search' },
    { file: 'src/pages/admin/AdminContractsPage.tsx', desc: 'Admin Contracts Search' },
    { file: 'src/pages/admin/AdminDisciplinaryPage.tsx', desc: 'Admin Disciplinary Search' },
    { file: 'src/pages/admin/AdminDocumentsPage.tsx', desc: 'Admin Documents Search' },
    { file: 'src/pages/admin/AdminEmployeesPage.tsx', desc: 'Admin Employees Search' },
    { file: 'src/pages/admin/AdminLeaveApprovalsPage.tsx', desc: 'Admin Leave Approvals Search' },
    { file: 'src/pages/admin/AdminOrganizationPage.tsx', desc: 'Admin Organization Search' },
    { file: 'src/pages/admin/AdminPayrollPage.tsx', desc: 'Admin Payroll Search' },
    { file: 'src/pages/admin/AdminPerformancePage.tsx', desc: 'Admin Performance Search' },
    { file: 'src/pages/admin/AdminPermissionsPage.tsx', desc: 'Admin Permissions Search' },
    { file: 'src/pages/admin/AdminPortalJumperPage.tsx', desc: 'Admin Portal Jumper Search' },
    { file: 'src/pages/admin/AdminRecruitmentPage.tsx', desc: 'Admin Recruitment Search' },
    { file: 'src/pages/admin/AdminUsersPage.tsx', desc: 'Admin Users Search' },
    { file: 'src/pages/admin/AttendancePage.tsx', desc: 'Admin Attendance Search' },
    { file: 'src/pages/admin/MigrationAndUATPage.tsx', desc: 'Admin Migration & UAT Search' },
    { file: 'src/pages/announcements/AnnouncementsPage.tsx', desc: 'Announcements Search' },
    { file: 'src/pages/audit/AuditPage.tsx', desc: 'Audit Page Search' },
    { file: 'src/pages/employee/EmployeeDocumentsPage.tsx', desc: 'Employee Documents Search' },
    { file: 'src/pages/employee/EmployeePermissionPage.tsx', desc: 'Employee Permission Search' },
    { file: 'src/pages/public/PublicCareersPage.tsx', desc: 'Public Careers Search' },
    { file: 'src/pages/reports/ReportsPage.tsx', desc: 'Reports Search' },
  ];

  for (const { file, desc } of searchBoxFiles) {
    it(`verifies ${desc} (${file}) uses neuo-search-input and no flat shadow-none/bg-slate-50`, () => {
      const fullPath = path.join(rootDir, file);
      expect(fs.existsSync(fullPath)).toBe(true);

      const content = fs.readFileSync(fullPath, 'utf-8');

      // Must include the full neumorphic search class
      expect(content).toContain('neuo-search-input');

      // Must NOT contain flat/minimalist artifacts on the search input
      expect(content).not.toMatch(/neuo-search-input[^"'>]*shadow-none/);
      expect(content).not.toMatch(/neuo-search-input[^"'>]*bg-slate-50/);
      expect(content).not.toMatch(/neuo-search-input[^"'>]*bg-white/);
    });
  }
});
