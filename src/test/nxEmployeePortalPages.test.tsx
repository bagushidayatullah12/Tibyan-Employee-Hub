import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LoginPage } from '@/pages/auth/LoginPage';
import { EmployeeHomePage } from '@/pages/employee/EmployeeHomePage';
import { EmployeeMenuPage } from '@/pages/employee/EmployeeMenuPage';
import { EmployeeProfilePage } from '@/pages/employee/EmployeeProfilePage';
import { EmployeePaycheckPage } from '@/pages/employee/EmployeePaycheckPage';
import { EmployeeKpiPage } from '@/pages/employee/EmployeeKpiPage';
import { EmployeePerformancePage } from '@/pages/employee/EmployeePerformancePage';
import { EmployeeDisciplinaryPage } from '@/pages/employee/EmployeeDisciplinaryPage';
import { LeaveRequestModal } from '@/components/leave/LeaveRequestModal';
import { PermissionRequestModal } from '@/components/permission/PermissionRequestModal';
import { DocumentUploadModal } from '@/components/documents/DocumentUploadModal';
import { PerformanceObjectionModal } from '@/components/performance/PerformanceObjectionModal';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { useDevPrayerSimulatorStore } from '@/stores/useDevPrayerSimulatorStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { getNextPrayerStatus } from '@/utils/prayerTimes';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { KPI_STORAGE_KEY, INITIAL_KPI_RECORDS } from '@/services/kpiService';
import { SOP_STORAGE_KEY, INITIAL_WORK_SOPS } from '@/services/sopService';
import { performanceService } from '@/services/performanceService';
import { FALLBACK_LEAVE_TYPES } from '@/modules/leave/leaveService';
import type { PerformanceReview } from '@/types/performance';

function getPegawaiUser() {
  const found = DEMO_USERS.find((u) => u.roleCode === 'pegawai');
  if (!found) throw new Error('Demo pegawai user not found');
  return found;
}

describe('Fase 4 — Portal Pegawai Redesign & Parity Verification', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(KPI_STORAGE_KEY, JSON.stringify(INITIAL_KPI_RECORDS));
    localStorage.setItem(SOP_STORAGE_KEY, JSON.stringify(INITIAL_WORK_SOPS));

    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });

    const emp = getPegawaiUser();
    useAuthStore.setState({
      profile: {
        ...emp.profile,
        employee_id: 'emp-ikh-002',
        full_name: 'Ustadz Zulkifli Harahap, Lc.',
      },
      roles: emp.roles,
      assignedRoles: emp.roles,
      activeRoleCode: emp.roleCode,
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'employee',
      primaryDashboard: 'employee',
      isAuthenticated: true,
      isDemoSession: false,
      isLoading: false,
      isImpersonating: false,
      impersonatedAccount: null,
      originalAdminSession: null,
    });

    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
      activeViewMode: 'employee',
    });
    useDevPrayerSimulatorStore.getState().resetToLiveTime();
  });

  afterEach(() => {
    useDevPrayerSimulatorStore.getState().resetToLiveTime();
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  it('renders EmployeeHomePage with HeroHeader, 4 secondary tiles, at most 1 highlight card, carousel with dots, and 4 summary cards in ID & AR RTL', async () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <EmployeeHomePage />
      </MemoryRouter>
    );

    const dashboard = await screen.findByTestId('employee-dashboard');
    expect(dashboard).toBeInTheDocument();
    expect(screen.getByTestId('employee-hero-header')).toBeInTheDocument();

    // 4 mobile-only thin-ring circle quick-access tiles (hidden on desktop md:hidden), zero shade, dynamic hero ring
    const secondarySection = screen.getByLabelText('Layanan Cepat Lainnya');
    expect(secondarySection.className).toContain('md:hidden');
    expect(secondarySection.className).toContain('shadow-none');
    expect(secondarySection.className).toContain('rounded-b-[32px]');
    expect(secondarySection.className).not.toContain('md:py-5');

    const secondaryGrid = secondarySection.firstElementChild as HTMLElement | null;
    expect(secondaryGrid).toBeInTheDocument();
    expect(secondaryGrid?.className).toContain('grid-cols-4');
    expect(secondaryGrid?.className).toContain('gap-2');
    expect(secondaryGrid?.className).toContain('sm:gap-3');
    expect(secondaryGrid?.className).not.toContain('grid-cols-5');
    expect(secondaryGrid?.className).not.toContain('md:max-w-[600px]');

    const secondaryButtons = secondarySection.querySelectorAll('button');
    expect(secondaryButtons).toHaveLength(4);
    secondaryButtons.forEach((btn) => {
      expect(btn.className).toContain('shadow-none');
      expect(btn.className).toContain('gap-2');
    });

    expect(screen.queryByTestId('secondary-tile-icon-documents')).not.toBeInTheDocument();

    const tileIds = ['employees', 'kpi', 'sop', 'disciplinary'];
    tileIds.forEach((id) => {
      const tileIcon = screen.getByTestId(`secondary-tile-icon-${id}`);
      const tokens = tileIcon.className.split(/\s+/);
      expect(tokens).toContain('rounded-full');
      expect(tokens).toContain('bg-transparent');
      expect(tokens).toContain('border');
      expect(tokens).not.toContain('border-[1.75px]');
      expect(tokens).not.toContain('border-2');
      expect(tokens).toContain('shadow-none');
      expect(tokens).toContain('w-12');
      expect(tokens).toContain('h-12');
      expect(tokens).toContain('sm:w-14');
      expect(tokens).toContain('sm:h-14');
      expect(tileIcon.className).not.toContain('bg-neutral-50');
      expect(tileIcon.className).not.toContain('bg-[var(--nx-field)]');
    });

    // Strictly MAX 1 contextual highlight card
    expect(container.querySelectorAll('.nx-highlight-card').length).toBeLessThanOrEqual(1);

    // Portrait carousel with pagination dots
    expect(container.querySelector('.nx-pagination-dots')).toBeInTheDocument();
    expect(container.querySelectorAll('.nx-pagination-dot').length).toBeGreaterThanOrEqual(2);

    // 4 summary cards
    const summarySection = screen.getByLabelText('Ringkasan Layanan');
    expect(summarySection.querySelectorAll('button')).toHaveLength(4);

    // Switch to Arabic RTL
    act(() => {
      useUIStore.setState({ locale: 'ar' });
    });

    rerender(
      <MemoryRouter>
        <EmployeeHomePage />
      </MemoryRouter>
    );

    expect(screen.getByLabelText('الخدمات المساندة')).toBeInTheDocument();
    expect(screen.getByLabelText('ملخص الخدمة')).toBeInTheDocument();
  });

  it('dynamically synchronizes the 5 mobile circle ring border colors with HeroBanner prayer theme across phases and light/dark mode', async () => {
    const normalizeBorderColor = (hex: string) => {
      const probe = document.createElement('span');
      probe.style.borderColor = hex;
      return probe.style.borderColor;
    };

    act(() => {
      useDevPrayerSimulatorStore.getState().setSimulatedPhase('subuh');
    });

    render(
      <MemoryRouter>
        <EmployeeHomePage />
      </MemoryRouter>
    );

    const coords = usePrayerLocationStore.getState().getActiveCoordinates();
    const subuhTheme = getNextPrayerStatus(
      useDevPrayerSimulatorStore.getState().simulatedDate!,
      coords
    ).visualTheme;

    const firstIconSubuh = await screen.findByTestId('secondary-tile-icon-employees');
    expect(firstIconSubuh).toHaveAttribute('data-prayer-phase', subuhTheme.phaseId);
    const subuhBorderLight = firstIconSubuh.style.borderColor;
    expect(subuhBorderLight).toBe(normalizeBorderColor(subuhTheme.statusBarHexLight));

    // Switch simulator phase to Syuruq -> circle ring updates immediately with Hero Banner theme
    act(() => {
      useDevPrayerSimulatorStore.getState().setSimulatedPhase('syuruq');
    });

    const syuruqTheme = getNextPrayerStatus(
      useDevPrayerSimulatorStore.getState().simulatedDate!,
      coords
    ).visualTheme;

    const firstIconSyuruq = await screen.findByTestId('secondary-tile-icon-employees');
    expect(firstIconSyuruq).toHaveAttribute('data-prayer-phase', syuruqTheme.phaseId);
    const syuruqBorderLight = firstIconSyuruq.style.borderColor;
    expect(syuruqBorderLight).toBe(normalizeBorderColor(syuruqTheme.statusBarHexLight));
    expect(syuruqBorderLight).not.toBe(subuhBorderLight);

    // Switch UI theme to Dark Mode -> ring adapts to Hero accent tint for dark surface legibility
    act(() => {
      useUIStore.setState({ theme: 'dark' });
    });

    const firstIconDark = await screen.findByTestId('secondary-tile-icon-employees');
    const syuruqBorderDark = firstIconDark.style.borderColor;
    expect(syuruqBorderDark).toBe(normalizeBorderColor(syuruqTheme.prayerAccentColor));
    expect(syuruqBorderDark).not.toBe(syuruqBorderLight);
  });

  it('renders EmployeeProfilePage gold-framed .nx-id-card WITHOUT any QR code and renders all 6 tabs', async () => {
    const { container } = render(
      <MemoryRouter>
        <EmployeeProfilePage />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Data Pegawai' })).toBeInTheDocument();

    // Verify proportional header hierarchy (h1 > h2), non-truncated full name, and single Edit CTA
    const pageTitle = screen.getByTestId('employee-profile-page-title');
    const nameHeading = screen.getByTestId('employee-profile-name-heading');
    expect(pageTitle.tagName).toBe('H1');
    expect(pageTitle.className).toContain('nx-display-title');
    expect(nameHeading.tagName).toBe('H2');
    expect(nameHeading.className).toContain('text-[15px]');
    expect(nameHeading.className).not.toContain('nx-display-title');
    expect(nameHeading.className).not.toContain('truncate');

    const identityRow = screen.getByTestId('employee-profile-identity-row');
    const avatarEl = identityRow.querySelector('[role="img"]');
    expect(avatarEl?.className).toContain('w-11 h-11');
    expect(avatarEl?.className).not.toContain('w-16');

    expect(screen.queryByRole('button', { name: /Perbarui Profil/i })).not.toBeInTheDocument();
    const editSelfBtn = screen.getByRole('button', { name: /Edit Data Diri Pegawai/i });
    expect(editSelfBtn.className).toContain('h-9');
    expect(editSelfBtn.className).toContain('[&_svg]:size-3.5');

    const idCard = container.querySelector('.nx-id-card');
    expect(idCard).toBeInTheDocument();

    // Verify ZERO QR code inside .nx-id-card or page
    const idCardHtml = idCard?.innerHTML || '';
    expect(idCardHtml).not.toMatch(/\bqr\b|qrcode|qr_code/i);
    expect(idCardHtml).not.toContain('lucide-qr-code');

    // All 6 profile tabs remain accessible
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(6);
    expect(container.querySelector('.nx-tabs-list')).toBeInTheDocument();
  });

  it('renders LoginPage, EmployeeMenuPage, EmployeePaycheckPage, EmployeeKpiPage, EmployeePerformancePage, and EmployeeDisciplinaryPage cleanly without legacy styling', async () => {
    vi.spyOn(performanceService, 'getReviews').mockResolvedValue([]);
    vi.spyOn(performanceService, 'getObjections').mockResolvedValue([]);

    // LoginPage
    const loginRender = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );
    expect(loginRender.container.querySelector('.nx-wash-gold')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Tibyan Employee Hub/i })).toBeInTheDocument();
    cleanup();

    // EmployeeMenuPage
    const menuRender = render(
      <MemoryRouter>
        <EmployeeMenuPage />
      </MemoryRouter>
    );
    expect(menuRender.container.querySelectorAll('.nx-tile-card').length).toBeGreaterThan(0);
    expect(menuRender.container.querySelectorAll('.nx-row-card').length).toBeGreaterThan(0);
    cleanup();

    // EmployeePaycheckPage
    const payRender = render(
      <MemoryRouter>
        <EmployeePaycheckPage />
      </MemoryRouter>
    );
    expect(payRender.container.querySelector('.nx-wash-gold-strong')).toBeInTheDocument();
    cleanup();

    // EmployeeKpiPage
    render(
      <MemoryRouter>
        <EmployeeKpiPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Rapor Capaian KPI Mandiri')).toBeInTheDocument();
    cleanup();

    // EmployeePerformancePage
    render(
      <MemoryRouter>
        <EmployeePerformancePage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Evaluasi Sedang Dalam Proses Tinjauan')).toBeInTheDocument();
    cleanup();

    // EmployeeDisciplinaryPage
    render(
      <MemoryRouter>
        <EmployeeDisciplinaryPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Catatan Disiplin & SP')).toBeInTheDocument();
  });

  it('renders Fase 4 bottom-sheet modals (Leave, Permission, Document, Objection) with zero backdrop-blur', () => {
    const noop = async () => {};

    render(
      <LeaveRequestModal
        isOpen={true}
        onClose={() => {}}
        onSuccess={() => {}}
        leaveTypes={FALLBACK_LEAVE_TYPES}
        balances={[]}
        employeeId="emp-ikh-002"
      />
    );
    const leaveDialog = screen.getByRole('dialog');
    expect(leaveDialog.className).toContain('bg-black/45');
    expect(leaveDialog.className).not.toContain('backdrop-blur');
    cleanup();

    render(
      <PermissionRequestModal
        isOpen={true}
        onClose={() => {}}
        onSuccess={() => {}}
      />
    );
    const permDialog = screen.getByRole('dialog');
    expect(permDialog.className).toContain('bg-black/45');
    expect(permDialog.className).not.toContain('backdrop-blur');
    cleanup();

    render(
      <DocumentUploadModal
        isOpen={true}
        onClose={() => {}}
        onSuccess={() => {}}
        categories={[]}
        targetEmployeeId="emp-ikh-002"
      />
    );
    const docDialog = screen.getByRole('dialog');
    expect(docDialog.className).toContain('bg-black/45');
    expect(docDialog.className).not.toContain('backdrop-blur');
    cleanup();

    const mockReview: PerformanceReview = {
      id: 'rev-1',
      cycle_id: 'cyc-1',
      employee_id: 'emp-ikh-002',
      reviewer_id: 'rev-user-1',
      institution_id: DEMO_INSTITUTIONS[0].id,
      status: 'released',
      total_score: 91,
      grade: 'A',
      scores_json: {},
      recommendations_json: [],
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
      released_at: '2026-10-15T00:00:00Z',
    };

    render(
      <PerformanceObjectionModal
        review={mockReview}
        isOpen={true}
        onClose={() => {}}
        onSubmitObjection={noop}
      />
    );
    const objDialog = screen.getByRole('dialog');
    expect(objDialog.className).toContain('bg-black/45');
    expect(objDialog.className).not.toContain('backdrop-blur');
  });

  it('passes strict static audit across all 21 Fase 4 files (zero neuo/min-*, zero backdrop-blur, zero shadow-xl/2xl/md, zero font-black, zero Nusuk string, RTL-safe)', () => {
    const rootDir = path.resolve(__dirname, '../../');
    const fase4Files = [
      'src/pages/auth/LoginPage.tsx',
      'src/pages/employee/EmployeeHomePage.tsx',
      'src/pages/employee/EmployeeMenuPage.tsx',
      'src/pages/employee/EmployeeLeavePage.tsx',
      'src/components/leave/LeaveRequestModal.tsx',
      'src/components/leave/LeaveTimeline.tsx',
      'src/pages/employee/EmployeePermissionPage.tsx',
      'src/components/permission/PermissionRequestModal.tsx',
      'src/components/permission/PermissionApprovalModal.tsx',
      'src/pages/employee/EmployeePaycheckPage.tsx',
      'src/components/payroll/PaycheckDetailModal.tsx',
      'src/pages/employee/EmployeeDocumentsPage.tsx',
      'src/components/documents/DocumentUploadModal.tsx',
      'src/pages/employee/EmployeeProfilePage.tsx',
      'src/pages/employee/EmployeeKpiPage.tsx',
      'src/pages/employee/EmployeePerformancePage.tsx',
      'src/components/performance/PerformanceObjectionModal.tsx',
      'src/pages/shared/SopKerjaPage.tsx',
      'src/components/sop/SopFormModal.tsx',
      'src/pages/employee/EmployeeDisciplinaryPage.tsx',
      'src/pages/announcements/AnnouncementsPage.tsx',
    ];

    const forbiddenClasses = [
      'neuo-raised',
      'neuo-inset',
      'neuo-well',
      'neuo-card',
      'neuo-hero',
      'neuo-btn',
      'neuo-modal',
      'neuo-input',
      'neuo-textarea',
      'neuo-button',
      'neuo-flat',
      'neuo-icon-btn',
      'min-card',
      'min-dialog',
      'min-input',
      'min-button',
      'backdrop-blur',
      'shadow-2xl',
      'shadow-xl',
      'shadow-md',
      'font-black',
    ];

    for (const relPath of fase4Files) {
      const content = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
      const stripped = content
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');

      for (const token of forbiddenClasses) {
        expect(stripped, `${relPath} must not contain "${token}"`).not.toContain(token);
      }

      expect(stripped, `${relPath} must not contain "nusuk" text`).not.toMatch(/nusuk/i);
      expect(stripped, `${relPath} must use RTL-safe spacing/alignment instead of pl-/pr-/ml-/mr-/left-/right-/text-left/text-right`).not.toMatch(
        /\b(pl|pr|ml|mr|left|right|text-left|text-right)-/
      );
    }

    // Also ensure EmployeeProfilePage contains zero QR references
    const profileSrc = fs.readFileSync(
      path.join(rootDir, 'src/pages/employee/EmployeeProfilePage.tsx'),
      'utf-8'
    );
    expect(profileSrc).not.toMatch(/QrCode/);
  });
});
