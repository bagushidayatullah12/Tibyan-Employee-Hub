import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminOrganizationPage } from '@/pages/admin/AdminOrganizationPage';
import { MigrationAndUATPage } from '@/pages/admin/MigrationAndUATPage';
import { StaffMasterConfigManager } from '@/components/organization/StaffMasterConfigManager';
import { PrayerLocationModal } from '@/components/layout/PrayerLocationModal';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { EmployeePermissionPage } from '@/pages/employee/EmployeePermissionPage';
import { PublicCareersPage } from '@/pages/public/PublicCareersPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';

describe('Consistent Green Active Tabs Across Entire Application (Pusat Dokumen Style)', () => {
  const rootDir = path.resolve(__dirname, '../../');

  beforeEach(() => {
    cleanup();
    const superAdmin = DEMO_USERS.find((u) => u.roleCode === 'super_admin')!;
    useAuthStore.setState({
      profile: superAdmin.profile,
      roles: superAdmin.roles,
      assignedRoles: superAdmin.roles,
      activeRoleCode: 'super_admin',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'admin',
      isAuthenticated: true,
    });
  });

  it('defines emerald green (#064e3b / #059669 dark) active pill styles with white text in src/index.css', () => {
    const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');

    // .nx-tabs-list & .nx-tab must use green pill instead of flat black underline ::after
    expect(css).toContain('.nx-tab[aria-selected="true"]');
    expect(css).toContain('.nx-tab[data-state="active"]');
    expect(css).toContain('.nx-tab[data-active="true"]');
    expect(css).not.toContain('.nx-tab[aria-selected="true"]::after');

    // .nx-segmented-item variants including .nx-segmented-item-active
    expect(css).toContain('.nx-segmented-item[aria-selected="true"]');
    expect(css).toContain('.nx-segmented-item[data-active="true"]');
    expect(css).toContain('.nx-segmented-item-active');

    // Legacy alias classes & minimal tab class
    expect(css).toContain('.neuo-tab-btn-active');
    expect(css).toContain('.neuo-tab-active');
    expect(css).toContain('.min-tab[aria-selected="true"]');

    // Dark theme active tab green override
    expect(css).toContain('#064e3b');
    expect(css).toContain('#059669');
  });

  it('applies Pusat Dokumen green pill styling to shared Radix TabsTrigger primitive', () => {
    render(
      <Tabs defaultValue="tab1">
        <TabsList>
          <TabsTrigger value="tab1">Tab Pertama</TabsTrigger>
          <TabsTrigger value="tab2">Tab Kedua</TabsTrigger>
        </TabsList>
        <TabsContent value="tab1">Isi Pertama</TabsContent>
        <TabsContent value="tab2">Isi Kedua</TabsContent>
      </Tabs>
    );

    const t1 = screen.getByRole('tab', { name: 'Tab Pertama' });
    expect(t1.className).toContain('data-[state=active]:bg-[#064e3b]');
    expect(t1.className).toContain('dark:data-[state=active]:bg-emerald-600');
    expect(t1.className).toContain('data-[state=active]:text-white');
  });

  it('renders AdminOrganizationPage view tabs with emerald green active styling and readable sub-label', async () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    const tabsWrap = await screen.findByTestId('org-view-tabs');
    expect(tabsWrap.className).toContain('rounded-full');
    expect(tabsWrap.className).toContain('bg-[var(--nx-surface)]');

    const treeBtn = screen.getByRole('button', { name: /Bagan Struktur Organisasi/i });
    const configBtn = screen.getByRole('button', { name: /Konfigurasi 5 Kolom Kepegawaian/i });

    expect(treeBtn.className).toContain('bg-[#064e3b]');
    expect(treeBtn.className).toContain('dark:bg-emerald-600');
    expect(treeBtn.className).toContain('text-white');
    expect(configBtn.className).not.toContain('bg-[#064e3b]');

    fireEvent.click(configBtn);
    expect(configBtn.className).toContain('bg-[#064e3b]');
    expect(configBtn.className).toContain('dark:bg-emerald-600');
    expect(configBtn.className).toContain('text-white');
    expect(treeBtn.className).not.toContain('bg-[#064e3b]');

    const countTag = screen.getByText('(5 Kolom)');
    expect(countTag.className).toContain('text-white');
  });

  it('renders MigrationAndUATPage all 4 navigation tabs with green active pills', async () => {
    render(
      <MemoryRouter>
        <MigrationAndUATPage />
      </MemoryRouter>
    );

    const stagingTab = await screen.findByRole('button', { name: /Pemeriksaan Kelayakan Data/i });
    const reconTab = screen.getByRole('button', { name: /Laporan Selisih & Rekonsiliasi/i });
    const templateTab = screen.getByRole('button', { name: /Template Migrasi/i });
    const uatTab = screen.getByRole('button', { name: /Checklist UAT/i });

    expect(stagingTab.className).toContain('bg-[#064e3b]');
    expect(stagingTab.className).toContain('dark:bg-emerald-600');
    expect(stagingTab.className).toContain('text-white');
    expect(stagingTab.className).toContain('rounded-full');
    expect(stagingTab.className).not.toContain('border-b-2');

    fireEvent.click(reconTab);
    expect(reconTab.className).toContain('bg-[#064e3b]');
    expect(reconTab.className).toContain('text-white');
    expect(stagingTab.className).not.toContain('bg-[#064e3b]');

    fireEvent.click(templateTab);
    expect(templateTab.className).toContain('bg-[#064e3b]');

    fireEvent.click(uatTab);
    expect(uatTab.className).toContain('bg-[#064e3b]');
  });

  it('renders StaffMasterConfigManager, PrayerLocationModal, EmployeePermissionPage, PublicCareersPage, and NotificationsPage with green active tabs', async () => {
    render(
      <MemoryRouter>
        <StaffMasterConfigManager />
      </MemoryRouter>
    );
    const orgTabs = screen.getAllByRole('tab');
    expect(orgTabs.length).toBeGreaterThanOrEqual(5);
    expect(orgTabs[0].className).toContain('bg-[#064e3b]');
    expect(orgTabs[0].className).toContain('text-white');
    cleanup();

    render(
      <MemoryRouter>
        <PrayerLocationModal isOpen={true} onClose={() => {}} />
      </MemoryRouter>
    );
    const gpsTab = screen.getByTestId('tab-gps');
    const manualTab = screen.getByTestId('tab-manual');
    expect(gpsTab.className).toContain('bg-[#064e3b]');
    expect(gpsTab.className).toContain('text-white');
    fireEvent.click(manualTab);
    expect(manualTab.className).toContain('bg-[#064e3b]');
    cleanup();

    render(
      <MemoryRouter>
        <PublicCareersPage />
      </MemoryRouter>
    );
    const allBranchTab = await screen.findByRole('tab', { name: /Semua Cabang/i });
    const ikhwanBranchTab = screen.getByRole('tab', { name: /Cabang Ikhwan/i });
    expect(allBranchTab.className).toContain('bg-[#064e3b]');
    fireEvent.click(ikhwanBranchTab);
    expect(ikhwanBranchTab.className).toContain('bg-[#064e3b]');
    cleanup();

    render(
      <MemoryRouter>
        <EmployeePermissionPage />
      </MemoryRouter>
    );
    const permFilterAll = await screen.findByRole('tab', { name: 'Semua' });
    expect(permFilterAll.className).toContain('bg-[#064e3b]');
    expect(permFilterAll.className).toContain('text-white');
    cleanup();

    render(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>
    );
    const allStatusBtn = await screen.findByRole('button', { name: 'Semua Status' });
    const unreadStatusBtn = screen.getByRole('button', { name: 'Belum Dibaca' });
    expect(allStatusBtn.className).toContain('bg-[#064e3b]');
    expect(allStatusBtn.className).toContain('text-white');
    fireEvent.click(unreadStatusBtn);
    expect(unreadStatusBtn.className).toContain('bg-[#064e3b]');
  });

  it('guards all portal tab source files against reverting to monochrome active tab classes', () => {
    const tabSourceFiles = [
      'src/components/ui/tabs.tsx',
      'src/pages/admin/AdminDocumentsPage.tsx',
      'src/pages/admin/AdminOrganizationPage.tsx',
      'src/pages/admin/MigrationAndUATPage.tsx',
      'src/pages/admin/AdminLeaveApprovalsPage.tsx',
      'src/pages/admin/AdminPerformancePage.tsx',
      'src/pages/admin/AdminPermissionsPage.tsx',
      'src/pages/admin/AdminRecruitmentPage.tsx',
      'src/pages/admin/AdminEmployeesPage.tsx',
      'src/pages/admin/AdminDashboardPage.tsx',
      'src/pages/admin/AdminPortalJumperPage.tsx',
      'src/pages/admin/AttendancePage.tsx',
      'src/pages/reports/ReportsPage.tsx',
      'src/pages/announcements/AnnouncementsPage.tsx',
      'src/pages/notifications/NotificationsPage.tsx',
      'src/pages/employee/EmployeeProfilePage.tsx',
      'src/pages/employee/EmployeeLeavePage.tsx',
      'src/pages/employee/EmployeePermissionPage.tsx',
      'src/pages/employee/EmployeeKpiPage.tsx',
      'src/pages/public/PublicCareersPage.tsx',
      'src/components/organization/StaffMasterConfigManager.tsx',
      'src/components/employees/EmployeeFormModal.tsx',
      'src/components/layout/PrayerLocationModal.tsx',
      'src/components/dev/DevPrayerThemeSimulator.tsx',
      'src/components/dev/DevRoleFixtureModal.tsx',
      'src/components/ux/CommandPalette.tsx',
      'src/components/dashboard/PembinaDashboardView.tsx',
      'src/components/notifications/HeadsUpGuide.tsx',
      'src/components/users/UserPdfExportModal.tsx',
      'src/components/payroll/PayrollImportModal.tsx',
    ];

    for (const rel of tabSourceFiles) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      expect(content, `${rel} must use Pusat Dokumen emerald green active tab class`).toContain('bg-[#064e3b]');
    }
  });
});
