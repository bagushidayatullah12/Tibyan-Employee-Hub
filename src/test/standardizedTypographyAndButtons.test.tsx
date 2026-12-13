import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import {
  Button,
  buttonVariants,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { NativeModal } from '@/components/feedback/NativeModal';
import { useNativeModalStore } from '@/stores/useNativeModalStore';
import { useUIStore } from '@/stores/useUIStore';

// Mock stores & services for isolated page-level UI verification
vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    profile: {
      id: 'user-test-1',
      employee_id: 'emp-test-1',
      full_name: 'Fulan Al-Tibyani',
      email: 'fulan@attibyan.sch.id',
    },
    roles: [{ role_code: 'employee' }],
  }),
}));

vi.mock('@/modules/employees/initialEmployees', () => ({
  getStoredEmployees: () => [
    {
      id: 'emp-test-1',
      full_name: 'Fulan Al-Tibyani',
      email: 'fulan@attibyan.sch.id',
      primary_assignment: {
        division: { id: 'div-1', name: 'Pendidikan' },
        unit: { id: 'unit-1', name: 'SDIT' },
      },
    },
  ],
}));

vi.mock('@/modules/leave/leaveService', () => ({
  FALLBACK_LEAVE_TYPES: [
    {
      id: 'lt-1',
      code: 'cuti_tahunan',
      name: 'Cuti Tahunan',
      name_ar: 'إجازة سنوية',
      deducts_annual: true,
      max_days_per_year: 12,
      requires_attachment: false,
      is_active: true,
    },
  ],
  leaveService: {
    getLeaveTypes: vi.fn().mockResolvedValue([
      {
        id: 'lt-1',
        code: 'cuti_tahunan',
        name: 'Cuti Tahunan',
        name_ar: 'إجازة سنوية',
        deducts_annual: true,
        max_days_per_year: 12,
        requires_attachment: false,
        is_active: true,
      },
    ]),
    getLeaveBalances: vi.fn().mockResolvedValue([]),
    getLeaveRequests: vi.fn().mockResolvedValue([]),
    getCachedLeaveRequests: vi.fn().mockReturnValue([]),
    cancelLeaveRequest: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/modules/leave/unitLeaveQuotaService', () => ({
  unitLeaveQuotaService: {
    getEmployeeLeaveOverride: vi.fn().mockReturnValue(null),
    getQuotaForEmployee: vi.fn().mockReturnValue(12),
    formatAnnualLeavePeriod: vi.fn().mockReturnValue('1 Januari - 31 Desember'),
  },
}));

vi.mock('@/components/leave/LeaveRequestModal', () => ({
  LeaveRequestModal: () => null,
}));

vi.mock('@/components/leave/LeaveTimeline', () => ({
  LeaveTimeline: () => null,
}));

vi.mock('@/services/permissionService', () => ({
  permissionService: {
    getPermissions: vi.fn().mockReturnValue([]),
    syncFromRemote: vi.fn().mockResolvedValue([]),
    cancelPermission: vi.fn().mockResolvedValue(undefined),
    canActorApprove: vi.fn().mockReturnValue(false),
  },
}));

vi.mock('@/components/permission/PermissionRequestModal', () => ({
  PermissionRequestModal: () => null,
}));

vi.mock('@/components/permission/PermissionApprovalModal', () => ({
  PermissionApprovalModal: () => null,
}));

vi.mock('@/modules/payroll/payrollService', () => ({
  payrollService: {
    getPaychecks: vi.fn().mockResolvedValue([
      {
        id: 'pc-1',
        paycheck_no: 'SLIP-1447-01',
        employee_id: 'emp-test-1',
        institution_id: 'inst-1',
        institution: { id: 'inst-1', name: 'Ponpes At Tibyan Ikhwan' },
        period: {
          id: 'per-1',
          hijri_month_name: 'Jumadil Akhir',
          hijri_year: 1447,
        },
        status: 'published',
        gross: 5000000,
        deductions: 0,
        net: 5000000,
        items: [],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]),
    getPaycheckById: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('@/components/payroll/PaycheckDetailModal', () => ({
  PaycheckDetailModal: () => null,
}));

vi.mock('@/components/common/SensitiveDataGate', () => ({
  SensitiveDataGate: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/services/disciplinaryService', () => ({
  disciplinaryService: {
    getDisciplinaryRecords: vi.fn().mockResolvedValue([]),
    getDisciplinaryStats: vi.fn().mockReturnValue({
      total: 0,
      active: 0,
      sp1: 0,
      sp2: 0,
      sp3: 0,
      resolved: 0,
    }),
    deleteDisciplinaryRecord: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/components/disciplinary/DisciplinaryFormModal', () => ({
  DisciplinaryFormModal: () => null,
}));

import { EmployeeLeavePage } from '@/pages/employee/EmployeeLeavePage';
import { EmployeePermissionPage } from '@/pages/employee/EmployeePermissionPage';
import { EmployeePaycheckPage } from '@/pages/employee/EmployeePaycheckPage';
import { AdminDisciplinaryPage } from '@/pages/admin/AdminDisciplinaryPage';

describe('Standardized Typography Hierarchy & Proportional Button Sizes', () => {
  beforeEach(() => {
    useUIStore.setState({ locale: 'id' });
    useNativeModalStore.setState({
      isOpen: false,
      options: null,
      resolver: null,
    });
  });

  afterEach(() => {
    cleanup();
    useNativeModalStore.setState({
      isOpen: false,
      options: null,
      resolver: null,
    });
  });

  describe('1. Button size ladder (buttonVariants & Button primitive)', () => {
    it('defines proportional baseline-aligned classes for every button size variant', () => {
      expect(buttonVariants({ size: 'xs' })).toContain('h-8');
      expect(buttonVariants({ size: 'sm' })).toContain('h-9');
      expect(buttonVariants({ size: 'default' })).toContain('h-10');
      expect(buttonVariants({ size: 'lg' })).toContain('h-11');

      expect(buttonVariants({ size: 'iconXs' })).toContain('h-8');
      expect(buttonVariants({ size: 'iconXs' })).toContain('w-8');
      expect(buttonVariants({ size: 'iconSm' })).toContain('h-9');
      expect(buttonVariants({ size: 'iconSm' })).toContain('w-9');
      expect(buttonVariants({ size: 'iconMd' })).toContain('h-10');
      expect(buttonVariants({ size: 'iconMd' })).toContain('w-10');
      expect(buttonVariants({ size: 'icon' })).toContain('h-11');
      expect(buttonVariants({ size: 'icon' })).toContain('w-11');
    });

    it('renders Button with exact size classes and zero oversized h-12 defaults', () => {
      render(
        <div>
          <Button size="sm">Tombol Kecil</Button>
          <Button>Tombol Utama</Button>
        </div>
      );
      const smBtn = screen.getByRole('button', { name: 'Tombol Kecil' });
      const defaultBtn = screen.getByRole('button', { name: 'Tombol Utama' });

      expect(smBtn.className).toContain('h-9');
      expect(defaultBtn.className).toContain('h-10');
      expect(defaultBtn.className).not.toContain('h-12');
    });
  });

  describe('2. Global CSS Typography Tokens & Utility Classes (src/index.css)', () => {
    const cssPath = resolve(process.cwd(), 'src/index.css');
    const cssContent = readFileSync(cssPath, 'utf-8');

    it('defines complete responsive --nx-fs-* type scale tokens', () => {
      expect(cssContent).toContain('--nx-fs-display:');
      expect(cssContent).toContain('--nx-fs-section:');
      expect(cssContent).toContain('--nx-fs-card:');
      expect(cssContent).toContain('--nx-fs-body:');
      expect(cssContent).toContain('--nx-fs-caption:');
      expect(cssContent).toContain('--nx-fs-eyebrow:');
    });

    it('defines semantic heading/body classes and resets RTL letter-spacing', () => {
      expect(cssContent).toContain('.nx-display-title');
      expect(cssContent).toContain('.nx-section-title');
      expect(cssContent).toContain('.nx-card-title');
      expect(cssContent).toContain('.nx-page-subtitle');
      expect(cssContent).toContain('.nx-eyebrow');
      expect(cssContent).toContain("[dir='rtl'] .nx-display-title");
      expect(cssContent).toContain('letter-spacing: 0;');
    });
  });

  describe('3. Core Primitives & Feedback Monochrome + Proportional Hierarchy', () => {
    it('PageHeader renders nx-display-title h1, nx-page-subtitle, nx-eyebrow, and monochrome ink', () => {
      render(
        <MemoryRouter>
          <PageHeader
            eyebrow="Portal Admin HR"
            title="Manajemen Cuti"
            description="Pantau saldo dan persetujuan cuti pegawai."
          />
        </MemoryRouter>
      );

      const h1 = screen.getByRole('heading', { level: 1, name: 'Manajemen Cuti' });
      const desc = screen.getByText('Pantau saldo dan persetujuan cuti pegawai.');
      const eyebrow = screen.getByText('Portal Admin HR');

      expect(h1.className).toContain('nx-display-title');
      expect(h1.className).toContain('text-[var(--nx-ink)]');
      expect(desc.className).toContain('nx-page-subtitle');
      expect(desc.className).not.toContain('text-[var(--nx-text-2)]');
      expect(eyebrow.className).toContain('nx-eyebrow');
    });

    it('CardTitle and CardDescription use standardized card scale (15px -> 16px) and monochrome text-[var(--nx-ink)]', () => {
      render(
        <Card>
          <CardHeader>
            <CardTitle>Ringkasan Kehadiran</CardTitle>
            <CardDescription>Rekap absensi harian seluruh unit.</CardDescription>
          </CardHeader>
        </Card>
      );

      const title = screen.getByRole('heading', { name: 'Ringkasan Kehadiran' });
      const desc = screen.getByText('Rekap absensi harian seluruh unit.');

      expect(title.className).toContain('text-[15px]');
      expect(title.className).toContain('sm:text-base');
      expect(title.className).toContain('font-semibold');
      expect(title.className).toContain('text-[var(--nx-ink)]');
      expect(desc.className).toContain('text-[var(--nx-ink)]');
      expect(desc.className).not.toContain('text-[var(--nx-text-2)]');
    });

    it('TabsTrigger uses proportional h-8 pill height and monochrome ink', () => {
      render(
        <Tabs defaultValue="tab1">
          <TabsList>
            <TabsTrigger value="tab1">Daftar Pegawai</TabsTrigger>
            <TabsTrigger value="tab2">Riwayat</TabsTrigger>
          </TabsList>
        </Tabs>
      );

      const tab = screen.getByRole('tab', { name: 'Daftar Pegawai' });
      expect(tab.className).toContain('h-8');
      expect(tab.className).toContain('text-[var(--nx-ink)]');
    });

    it('EmptyState uses monochrome text-[var(--nx-ink)] and proportional h-9 action button', () => {
      const onAction = vi.fn();
      render(
        <EmptyState
          title="Belum Ada Data"
          description="Tambahkan entri baru untuk mulai."
          action={{ label: 'Muat Ulang Data', onClick: onAction }}
        />
      );

      const title = screen.getByRole('heading', { name: 'Belum Ada Data' });
      const desc = screen.getByText('Tambahkan entri baru untuk mulai.');
      const cta = screen.getByRole('button', { name: 'Muat Ulang Data' });

      expect(title.className).toContain('text-[var(--nx-ink)]');
      expect(desc.className).toContain('text-[var(--nx-ink)]');
      expect(desc.className).not.toContain('text-[var(--nx-text-2)]');
      expect(cta.className).toContain('h-9');
    });

    it('NativeModal uses proportional footer buttons (h-10 / h-9, no h-12) and monochrome ink', () => {
      useNativeModalStore.setState({
        isOpen: true,
        options: {
          title: 'Konfirmasi Aksi',
          message: 'Apakah Anda yakin ingin melanjutkan?',
          type: 'confirm',
          confirmText: 'Ya, Lanjutkan',
          cancelText: 'Batal',
        },
        resolver: vi.fn(),
      });

      render(<NativeModal />);

      const dialog = screen.getByRole('dialog');
      const heading = screen.getByRole('heading', { name: 'Konfirmasi Aksi' });
      const confirmBtn = screen.getByRole('button', { name: 'Ya, Lanjutkan' });
      const cancelBtn = screen.getByRole('button', { name: 'Batal' });
      const closeBtn = screen.getByRole('button', { name: 'Tutup' });

      expect(heading.className).toContain('text-[var(--nx-ink)]');
      expect(confirmBtn.className).toContain('h-10');
      expect(confirmBtn.className).not.toContain('h-12');
      expect(cancelBtn.className).toContain('h-9');
      expect(closeBtn.className).toContain('h-9');
      expect(closeBtn.className).toContain('w-9');
      expect(dialog.innerHTML).not.toContain('text-[var(--nx-text-2)]');
    });
  });

  describe('4. Rendered Page Headers, Refresh/CTA Proportion & Clean Button Labels', () => {
    it('EmployeeLeavePage renders nx-display-title, w-9 h-9 refresh, h-9 CTA without duplicate "+"', async () => {
      render(<EmployeeLeavePage />);

      const h1 = await screen.findByRole('heading', {
        level: 1,
        name: /Pengajuan Izin & Cuti Pegawai/i,
      });
      expect(h1.className).toContain('nx-display-title');

      const refreshBtn = screen.getByRole('button', { name: 'Muat Ulang' });
      expect(refreshBtn.className).toContain('w-9');
      expect(refreshBtn.className).toContain('h-9');

      const ctaBtn = screen.getByRole('button', { name: 'Ajukan Cuti / Izin' });
      expect(ctaBtn.className).toContain('h-9');
      expect(ctaBtn.textContent?.trim()).toBe('Ajukan Cuti / Izin');
      expect(ctaBtn.textContent).not.toContain('+ Ajukan');
    });

    it('EmployeePermissionPage renders nx-display-title, w-9 h-9 refresh, h-9 CTA without duplicate "+"', async () => {
      render(<EmployeePermissionPage />);

      const h1 = await screen.findByRole('heading', {
        level: 1,
        name: /Pengajuan Izin Kerja Pegawai/i,
      });
      expect(h1.className).toContain('nx-display-title');

      const refreshBtn = screen.getByRole('button', { name: 'Muat Ulang' });
      expect(refreshBtn.className).toContain('w-9');
      expect(refreshBtn.className).toContain('h-9');

      const ctaBtn = screen.getByRole('button', { name: 'Ajukan Izin Baru' });
      expect(ctaBtn.className).toContain('h-9');
      expect(ctaBtn.textContent?.trim()).toBe('Ajukan Izin Baru');
      expect(ctaBtn.textContent).not.toContain('+ Ajukan');
    });

    it('EmployeePaycheckPage renders nx-display-title, w-9 h-9 refresh, and aligned h-9 action buttons', async () => {
      render(<EmployeePaycheckPage />);

      const h1 = await screen.findByRole('heading', { level: 1 });
      await waitFor(() => {
        expect(h1.textContent).toContain('Jumadil Akhir 1447 H');
      });
      expect(h1.className).toContain('nx-display-title');

      const refreshBtn = screen.getByRole('button', { name: 'Muat Ulang' });
      const printBtn = screen.getByRole('button', { name: 'Cetak Format A4' });
      const pdfBtn = screen.getByRole('button', { name: 'Detail dan PDF' });

      expect(refreshBtn.className).toContain('w-9');
      expect(refreshBtn.className).toContain('h-9');
      expect(printBtn.className).toContain('h-9');
      expect(pdfBtn.className).toContain('h-9');
    });

    it('AdminDisciplinaryPage renders nx-display-title, w-9 h-9 refresh, h-9 CTAs without duplicate "+"', async () => {
      render(<AdminDisciplinaryPage />);

      const h1 = await screen.findByRole('heading', {
        level: 1,
        name: /Data Pelanggaran Pegawai/i,
      });
      expect(h1.className).toContain('nx-display-title');

      const refreshBtn = screen.getByRole('button', { name: 'Muat Ulang Data' });
      const exportBtn = screen.getByRole('button', { name: 'Ekspor CSV' });
      const addBtn = screen.getByRole('button', { name: 'Catat Pelanggaran' });

      expect(refreshBtn.className).toContain('w-9');
      expect(refreshBtn.className).toContain('h-9');
      expect(exportBtn.className).toContain('h-9');
      expect(addBtn.className).toContain('h-9');
      expect(addBtn.textContent?.trim()).toBe('Catat Pelanggaran');
      expect(addBtn.textContent).not.toContain('+ Catat');
    });
  });
});
