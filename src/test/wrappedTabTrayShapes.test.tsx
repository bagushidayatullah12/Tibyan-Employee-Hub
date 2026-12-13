import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminLeaveApprovalsPage } from '@/pages/admin/AdminLeaveApprovalsPage';
import { StaffMasterConfigManager } from '@/components/organization/StaffMasterConfigManager';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { PublicCareersPage } from '@/pages/public/PublicCareersPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';

function collectTsxFiles(dirPath: string): string[] {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(full));
    } else if (entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

describe('Proportional Wrapped Tab Tray Shapes (Anti Egg/Stadium Distortion)', () => {
  const rootDir = path.resolve(__dirname, '../../');

  beforeEach(() => {
    cleanup();
    localStorage.clear();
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

  it('renders AdminLeaveApprovalsPage tab tray without wrapped rounded-full egg distortion and with uniform tab sizing', async () => {
    render(
      <MemoryRouter>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    const tray = await screen.findByTestId('leave-approval-tabs');
    expect(tray.className).not.toContain('flex-wrap');
    expect(tray.className).toContain('rounded-full');

    const scrollTrack = tray.querySelector('.overflow-x-auto');
    expect(scrollTrack).not.toBeNull();

    const tabButtons = tray.querySelectorAll('button');
    expect(tabButtons.length).toBe(5);
    tabButtons.forEach((btn) => {
      expect(btn.className).toContain('h-9');
      expect(btn.className).toContain('rounded-full');
      expect(btn.className).not.toContain('h-8');
    });
  });

  it('automatically switches TabsList container radius from rounded-full to rounded-[20px] when flex-wrap is used', () => {
    render(
      <div>
        <Tabs defaultValue="a">
          <TabsList data-testid="single-line-list">
            <TabsTrigger value="a">Satu</TabsTrigger>
            <TabsTrigger value="b">Dua</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs defaultValue="c">
          <TabsList data-testid="wrapped-list" className="flex-wrap">
            <TabsTrigger value="c">Tiga</TabsTrigger>
            <TabsTrigger value="d">Empat</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
    );

    const singleList = screen.getByTestId('single-line-list');
    const wrappedList = screen.getByTestId('wrapped-list');
    expect(singleList.className).toContain('rounded-full');
    expect(wrappedList.className).toContain('rounded-[20px]');
    expect(wrappedList.className).not.toContain('rounded-full');
  });

  it('uses proportional rounded-[20px] trays on wrapped filter groups in StaffMasterConfigManager, PublicCareersPage, and NotificationsPage', async () => {
    render(
      <MemoryRouter>
        <StaffMasterConfigManager />
      </MemoryRouter>
    );
    const staffTablist = screen.getByRole('tablist');
    expect(staffTablist.className).toContain('rounded-[20px]');
    expect(staffTablist.className).not.toContain('rounded-full');
    cleanup();

    render(
      <MemoryRouter>
        <PublicCareersPage />
      </MemoryRouter>
    );
    const careerTablist = await screen.findByRole('tablist');
    expect(careerTablist.className).toContain('rounded-[20px]');
    expect(careerTablist.className).not.toContain('rounded-full');
    cleanup();

    render(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>
    );
    const allStatusBtn = await screen.findByRole('button', { name: 'Semua Status' });
    const statusGroup = allStatusBtn.closest('[role="group"]');
    expect(statusGroup).not.toBeNull();
    expect(statusGroup!.className).toContain('rounded-[20px]');
    expect(statusGroup!.className).not.toContain('rounded-full');
  });

  it('enforces var(--nx-r-lg) guard in src/index.css when .nx-tabs-list or .nx-segmented uses .flex-wrap', () => {
    const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
    expect(css).toMatch(/\.nx-tabs-list\.flex-wrap,\s*\.nx-segmented\.flex-wrap\s*\{[\s\S]*border-radius:\s*var\(--nx-r-lg\)/);
  });

  it('verifies no multi-button tray container across src/pages or src/components combines flex-wrap with rounded-full', () => {
    const srcDirs = [
      path.join(rootDir, 'src/pages'),
      path.join(rootDir, 'src/components'),
    ];
    const files = srcDirs.flatMap(collectTsxFiles);
    const offending: string[] = [];

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const divMatches = content.matchAll(/<div\b[^>]*className=\{?["'`][^"'`{}]*["'`]/g);
      for (const match of divMatches) {
        const snippet = match[0];
        if (snippet.includes('data-testid="qibla-action-bar"')) {
          continue;
        }
        const hasWrap = /\bflex-wrap\b/.test(snippet);
        const hasSurfaceTray = /bg-\[var\(--nx-(?:surface|field)\)\]/.test(snippet);
        const hasPillRadius = /\b(?:sm:)?rounded-full\b/.test(snippet);
        if (hasWrap && hasSurfaceTray && hasPillRadius) {
          offending.push(`${path.relative(rootDir, filePath)}: ${snippet}`);
        }
      }
    }

    expect(offending).toEqual([]);
  });
});
