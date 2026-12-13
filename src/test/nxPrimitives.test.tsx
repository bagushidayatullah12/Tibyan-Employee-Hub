import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Building2, CheckCircle2 } from 'lucide-react';
import { RiSettings3Line } from '@remixicon/react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import {
  Avatar,
  CommandBar,
  DataTable,
  MobileCardList,
  PageHeader,
  ScopeSelector,
  StatusBadge,
  getAvatarInitials,
} from '@/components/common';
import {
  AppAuthLoader,
  CardSkeleton,
  EmptyState,
  ErrorBoundary,
  NativeModal,
  PageLoadingSkeleton,
  PwaUpdateToast,
  SectionLoadingState,
  Skeleton,
} from '@/components/feedback';
import { DashboardSkeleton } from '@/components/dashboard/common/DashboardStateWidgets';
import { RouteErrorFallback } from '@/components/feedback/RouteErrorFallback';
import { LocaleToggle } from '@/components/layout/LocaleToggle';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  showNativeAlert,
  showNativeConfirm,
  showNativePrompt,
  useNativeModalStore,
} from '@/stores/useNativeModalStore';
import { useUIStore } from '@/stores/useUIStore';

const mockApplyPwaUpdate = vi.fn();
let capturedPwaListener: ((state: { hasUpdate: boolean; registration: ServiceWorkerRegistration | null }) => void) | null = null;

vi.mock('@/utils/pwaRegistrar', () => ({
  onPwaUpdateAvailable: (cb: (state: { hasUpdate: boolean; registration: ServiceWorkerRegistration | null }) => void) => {
    capturedPwaListener = cb;
    return () => {
      if (capturedPwaListener === cb) {
        capturedPwaListener = null;
      }
    };
  },
  applyPwaUpdate: (...args: unknown[]) => mockApplyPwaUpdate(...args),
}));

describe('Fase 2 — Nusuk Style Primitives & CSS Neumorphism Removal', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const indexCssPath = path.join(rootDir, 'src/index.css');
  const indexCss = fs.readFileSync(indexCssPath, 'utf-8');

  beforeEach(() => {
    cleanup();
    mockApplyPwaUpdate.mockReset();
    capturedPwaListener = null;
    act(() => {
      useNativeModalStore.getState().closeModal();
      useUIStore.setState({ locale: 'id', theme: 'light' });
      useAuthStore.setState({
        activeInstitution: {
          id: 'inst-ikhwan',
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      });
    });
  });

  describe('1. CSS Static Audit (Zero Inset / Dual Shadow / Blur / #E6EBE6)', () => {
    it('contains zero CSS box-shadow inset declarations anywhere in src/index.css', () => {
      expect(indexCss).not.toMatch(/box-shadow:[^;]*\binset\b/i);
      expect(indexCss).not.toMatch(/-webkit-box-shadow:[^;]*\binset\b/i);
    });

    it('contains zero dual neumorphic shadow formulas inside @layer components', () => {
      const componentsSection = indexCss.split('@layer components')[1] ?? '';
      expect(componentsSection).not.toContain('--neuo-shadow-dark');
      expect(componentsSection).not.toContain('--neuo-shadow-light');
    });

    it('contains zero backdrop-filter blur rules in src/index.css', () => {
      expect(indexCss).not.toMatch(/backdrop-filter:\s*blur/i);
      expect(indexCss).not.toMatch(/-webkit-backdrop-filter:\s*blur/i);
    });

    it('contains zero legacy #E6EBE6 canvas hex references anywhere in src/', () => {
      const srcFiles: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
            srcFiles.push(full);
          }
        }
      };
      walk(path.join(rootDir, 'src'));

      for (const file of srcFiles) {
        if (file.endsWith('nxPrimitives.test.tsx') || file.endsWith('nxDesignTokens.test.ts')) {
          continue;
        }
        const content = fs.readFileSync(file, 'utf-8');
        expect(content.toUpperCase()).not.toContain('#E6EBE6');
      }
    });

    it('declares core .nx-* primitive classes in src/index.css', () => {
      const requiredNxClasses = [
        '.nx-eyebrow',
        '.nx-display-title',
        '.nx-section-title',
        '.nx-tabular',
        '.nx-wash-gold',
        '.nx-wash-gold-strong',
        '.nx-card',
        '.nx-card-dense',
        '.nx-tile-card',
        '.nx-tile-icon-pill',
        '.nx-row-card',
        '.nx-id-card',
        '.nx-highlight-card',
        '.nx-field-block',
        '.nx-hero',
        '.nx-tabs-list',
        '.nx-tab',
        '.nx-segmented',
        '.nx-segmented-item',
        '.nx-pagination-dots',
        '.nx-pagination-dot',
        '.nx-avatar',
      ];
      for (const cls of requiredNxClasses) {
        expect(indexCss).toContain(cls);
      }
    });
  });

  describe('2. UI Primitives Variants & Accessibility States', () => {
    it('renders Button across all Nusuk pill variants, sizes, solid disabled state, and asChild', () => {
      render(
        <div>
          <Button variant="default">Primer</Button>
          <Button variant="secondary">Sekunder</Button>
          <Button variant="outline">Garis</Button>
          <Button variant="ghost">Samar</Button>
          <Button variant="destructive">Bahaya</Button>
          <Button variant="link">Tautan</Button>
          <Button size="sm">Kecil</Button>
          <Button size="lg">Besar</Button>
          <Button size="icon" aria-label="Aksi ikon">
            <RiSettings3Line className="w-4 h-4" />
          </Button>
          <Button disabled>Nonaktif</Button>
          <Button asChild>
            <a href="#test">Link Child</a>
          </Button>
        </div>
      );

      expect(screen.getByRole('button', { name: 'Primer' }).className).toContain('rounded-full');
      expect(screen.getByRole('button', { name: 'Primer' }).className).toContain('bg-[var(--nx-ink)]');
      expect(screen.getByRole('button', { name: 'Sekunder' }).className).toContain('bg-[var(--nx-surface-pressed)]');
      expect(screen.getByRole('button', { name: 'Garis' }).className).toContain('border-[var(--nx-hairline-strong)]');
      expect(screen.getByRole('button', { name: 'Bahaya' }).className).toContain('bg-[var(--nx-danger)]');
      expect(screen.getByRole('button', { name: 'Tautan' }).className).toContain('underline');
      expect(screen.getByRole('button', { name: 'Aksi ikon' }).className).toContain('h-11 w-11');

      const disabledBtn = screen.getByRole('button', { name: 'Nonaktif' });
      expect(disabledBtn).toBeDisabled();
      expect(disabledBtn.className).toContain('disabled:opacity-100');
      expect(disabledBtn.className).toContain('disabled:bg-[var(--nx-disabled-bg)]');

      expect(screen.getByRole('link', { name: 'Link Child' })).toBeInTheDocument();
    });

    it('renders Input in pill-radius --nx-field surface and supports disabled state', () => {
      render(
        <div>
          <Input placeholder="Nama lengkap" />
          <Input placeholder="Terkunci" disabled />
        </div>
      );

      const active = screen.getByPlaceholderText('Nama lengkap');
      expect(active.className).toContain('rounded-[20px]');
      expect(active.className).toContain('bg-[var(--nx-field)]');
      expect(active.className).toContain('min-h-[48px]');

      const locked = screen.getByPlaceholderText('Terkunci');
      expect(locked).toBeDisabled();
      expect(locked.className).toContain('disabled:opacity-100');
    });

    it('renders Card without neumorphic shadow and Badge across semantic variants', () => {
      render(
        <Card data-testid="nx-card">
          <CardHeader>
            <CardTitle>Ringkasan</CardTitle>
            <CardDescription>Cabang Ikhwan</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2">
              <Badge variant="default">Default</Badge>
              <Badge variant="secondary">Secondary</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="success">Disetujui</Badge>
              <Badge variant="warning">Menunggu</Badge>
              <Badge variant="destructive">Ditolak</Badge>
              <Badge variant="info">Info</Badge>
            </div>
          </CardContent>
          <CardFooter>Footer</CardFooter>
        </Card>
      );

      const card = screen.getByTestId('nx-card');
      expect(card.className).toContain('rounded-[24px]');
      expect(card.className).toContain('shadow-none');
      expect(screen.getByText('Disetujui').className).toContain('bg-transparent');
      expect(screen.getByText('Disetujui').className).toContain('text-feedback-success');
      expect(screen.getByText('Info')).toBeInTheDocument();
    });

    it('renders both segmented and underline Tabs variants and switches tabs cleanly', () => {
      render(
        <div>
          <Tabs defaultValue="a">
            <TabsList data-testid="seg-list">
              <TabsTrigger value="a">Tab Seg A</TabsTrigger>
              <TabsTrigger value="b">Tab Seg B</TabsTrigger>
            </TabsList>
            <TabsContent value="a">Konten Seg A</TabsContent>
            <TabsContent value="b">Konten Seg B</TabsContent>
          </Tabs>

          <Tabs defaultValue="u1">
            <TabsList variant="underline" data-testid="underline-list">
              <TabsTrigger variant="underline" value="u1">
                Tab Garis 1
              </TabsTrigger>
              <TabsTrigger variant="underline" value="u2">
                Tab Garis 2
              </TabsTrigger>
            </TabsList>
            <TabsContent value="u1">Konten Garis 1</TabsContent>
            <TabsContent value="u2">Konten Garis 2</TabsContent>
          </Tabs>
        </div>
      );

      expect(screen.getByTestId('seg-list')).toHaveAttribute('data-variant', 'segmented');
      expect(screen.getByTestId('underline-list').className).toContain('nx-tabs-list');
      expect(screen.getByText('Tab Garis 1').className).toContain('nx-tab');

      const tab2 = screen.getByText('Tab Garis 2');
      fireEvent.pointerDown(tab2, { button: 0 });
      fireEvent.pointerUp(tab2, { button: 0 });
      fireEvent.click(tab2);
      fireEvent.keyDown(tab2, { key: ' ' });
      expect(tab2).toHaveAttribute('data-state', 'active');
    });

    it('renders Dialog as mobile bottom sheet and centered desktop modal without backdrop blur', () => {
      render(
        <Dialog>
          <DialogTrigger asChild>
            <Button>Buka Sheet</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Detail Data</DialogTitle>
              <DialogDescription>Informasi pegawai cabang</DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Buka Sheet' }));
      const dialog = screen.getByRole('dialog');
      expect(dialog.className).toContain('rounded-t-[32px]');
      expect(dialog.className).toContain('md:left-1/2');
      expect(dialog.className).toContain('md:top-1/2');
      expect(dialog.className).toContain('md:rounded-[28px]');
      expect(document.body.innerHTML).not.toContain('backdrop-blur');
    });

    it('renders Table, PageHeader (eyebrow + weight 300), CommandBar, DataTable, MobileCardList, ScopeSelector, StatusBadge', () => {
      render(
        <MemoryRouter>
          <div>
            <PageHeader
              eyebrow="Kepegawaian"
              title="Data Pegawai"
              description="Daftar resmi pegawai aktif"
              icon={Building2}
              breadcrumbs={[
                { label: 'Beranda', href: '/' },
                { label: 'Data Pegawai' },
              ]}
              actions={<Button size="sm">Ekspor</Button>}
            />
            <ScopeSelector />
            <CommandBar
              searchValue=""
              onSearchChange={() => {}}
              searchPlaceholder="Cari cepat..."
              filters={<StatusBadge variant="neutral" label="Semua" />}
            />
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kolom</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Nilai</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <DataTable
              headers={[
                { key: 'nama', label: 'Nama' },
                { key: 'status', label: 'Status' },
              ]}
            >
              <tr>
                <td>Ustadz Umar</td>
                <td>
                  <StatusBadge variant="success" label="Aktif" icon={CheckCircle2} />
                </td>
              </tr>
            </DataTable>
            <MobileCardList
              items={[]}
              renderItem={() => null}
              emptyState={<p>Daftar kosong</p>}
            />
          </div>
        </MemoryRouter>
      );

      expect(screen.getByText('Kepegawaian').className).toContain('nx-eyebrow');
      const h1 = screen.getByRole('heading', { level: 1, name: 'Data Pegawai' });
      expect(h1.className).toContain('[font-weight:var(--nx-display-weight,700)]');
      expect(screen.getByText('Ponpes At Tibyan Ikhwan')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Cari cepat...').className).toContain('neuo-search-input');
      expect(screen.getByText('Aktif')).toBeInTheDocument();
      expect(screen.getByText('Daftar kosong')).toBeInTheDocument();
    });
  });

  describe('3. Avatar, Feedback, Modals & Toggles', () => {
    it('renders Avatar with size variants, initials extraction, and image fallback on error', () => {
      expect(getAvatarInitials('Bagus Hidayatullah')).toBe('BH');
      expect(getAvatarInitials('Zaid')).toBe('Z');
      expect(getAvatarInitials('')).toBe('?');

      render(
        <div>
          <Avatar name="Bagus Hidayatullah" size="sm" />
          <Avatar name="Fatimah Az-Zahra" size="md" variant="on-hero" />
          <Avatar name="Umar" src="https://example.com/broken.jpg" size="lg" />
        </div>
      );

      expect(screen.getByText('BH')).toBeInTheDocument();
      expect(screen.getByText('FA')).toBeInTheDocument();

      const img = screen.getByAltText('Umar');
      fireEvent.error(img);
      expect(screen.getByText('U')).toBeInTheDocument();
    });

    it('renders EmptyState with 112px circle, weight-700 title, and CTA callback', () => {
      const onAction = vi.fn();
      const { container } = render(
        <EmptyState
          title="Belum ada pengajuan"
          description="Data cuti pegawai akan tampil di sini."
          action={{ label: 'Ajukan Cuti', onClick: onAction }}
        />
      );

      expect(container.querySelector('.w-28.h-28.rounded-full')).toBeInTheDocument();
      expect(screen.getByText('Belum ada pengajuan').className).toContain('[font-weight:var(--nx-display-weight,700)]');
      fireEvent.click(screen.getByRole('button', { name: 'Ajukan Cuti' }));
      expect(onAction).toHaveBeenCalledTimes(1);
    });

    it('renders AppAuthLoader for app auth transitions and skeleton placeholders for PageLoadingSkeleton, CardSkeleton, SectionLoadingState, and DashboardSkeleton elegantly without bounce or inset well', () => {
      const { container } = render(
        <div>
          <AppAuthLoader />
          <Skeleton data-testid="skel" className="h-4 w-20" />
          <CardSkeleton />
          <PageLoadingSkeleton />
          <SectionLoadingState label="Memuat daftar dokumen..." />
          <DashboardSkeleton count={2} />
        </div>
      );

      const skel = screen.getByTestId('skel');
      expect(skel.className).toContain('bg-[var(--nx-field)]');
      expect(skel.className).toContain('nx-skeleton-shimmer');

      // Branded Tibyan crest loader renders ONLY in AppAuthLoader
      const authLoader = screen.getByTestId('app-auth-loader');
      expect(authLoader).toHaveAttribute('role', 'status');
      expect(authLoader).toHaveAttribute('aria-busy', 'true');
      expect(authLoader.className).toContain('bg-[var(--nx-canvas)]');
      expect(authLoader.querySelector('.nx-loading-logo-pulse')).toBeInTheDocument();
      expect(authLoader.querySelector('[data-testid="loading-dots"]')).toBeInTheDocument();
      expect(authLoader.querySelectorAll('[data-testid="loading-dots"] .nx-loading-dot')).toHaveLength(3);
      expect(authLoader.querySelector('circle')).toBeNull();
      expect(authLoader.querySelector('.nx-loading-orbit')).toBeNull();
      expect(authLoader.querySelector('img[src="/tibyan-icon.svg"]')).toBeInTheDocument();
      expect(authLoader.querySelector('.nx-skeleton-shimmer')).toBeNull();
      expect(authLoader.querySelector('.nx-loading-track-bar')).toBeNull();
      const authBrand = authLoader.querySelector('[data-testid="loading-brand-title"]') as HTMLElement | null;
      expect(authBrand).toHaveTextContent('Tibyan Employee Hub');
      expect(authBrand?.style.fontFamily).toContain('Plus Jakarta Sans');

      // In-app components use skeleton placeholders — NEVER the branded crest loader
      const pageSkel = screen.getByTestId('page-loading-skeleton');
      expect(pageSkel).toHaveAttribute('role', 'status');
      expect(pageSkel).toHaveAttribute('aria-busy', 'true');
      expect(pageSkel.querySelectorAll('.nx-skeleton-shimmer').length).toBeGreaterThan(0);
      expect(pageSkel.querySelector('.nx-loading-logo-pulse')).toBeNull();
      expect(pageSkel.querySelector('[data-testid="loading-dots"]')).toBeNull();
      expect(pageSkel.querySelector('img[src="/tibyan-icon.svg"]')).toBeNull();
      expect(pageSkel.querySelector('[data-testid="loading-brand-title"]')).toBeNull();

      const sectionLoader = screen.getByTestId('section-loading-skeleton');
      expect(sectionLoader).toHaveAttribute('aria-busy', 'true');
      expect(sectionLoader).toHaveAttribute('aria-label', 'Memuat daftar dokumen...');
      expect(sectionLoader.querySelectorAll('.nx-skeleton-shimmer').length).toBeGreaterThan(0);
      expect(sectionLoader.querySelector('.nx-loading-logo-pulse')).toBeNull();
      expect(sectionLoader.querySelector('[data-testid="loading-dots"]')).toBeNull();
      expect(sectionLoader.querySelector('img[src="/tibyan-icon.svg"]')).toBeNull();
      expect(sectionLoader.querySelector('[data-testid="loading-brand-title"]')).toBeNull();

      const dashSkel = screen.getByTestId('dashboard-skeleton');
      expect(dashSkel).toHaveAttribute('aria-busy', 'true');
      expect(dashSkel.querySelectorAll('.nx-skeleton-shimmer').length).toBeGreaterThan(0);
      expect(dashSkel.querySelector('.nx-loading-logo-pulse')).toBeNull();
      expect(dashSkel.querySelector('[data-testid="loading-dots"]')).toBeNull();
      expect(dashSkel.querySelector('img[src="/tibyan-icon.svg"]')).toBeNull();
      expect(dashSkel.querySelector('[data-testid="loading-brand-title"]')).toBeNull();

      // Only the app auth loader renders the branded "Tibyan Employee Hub" title
      expect(screen.getAllByText('Tibyan Employee Hub')).toHaveLength(1);
      expect(container.innerHTML).not.toContain('animate-bounce');
      expect(container.innerHTML).not.toContain('neuo-well');

      // Bilingual Arabic RTL localization for AppAuthLoader and PageLoadingSkeleton
      act(() => {
        useUIStore.setState({ locale: 'ar' });
      });
      expect(screen.getAllByText('جاري تحميل البيانات...').length).toBeGreaterThanOrEqual(2);

      // CSS shimmer / pulse / dot-wave keyframes + dark fallback + index.html boot splash brand & theme sync
      expect(indexCss).toContain('@keyframes nxShimmerSweep');
      expect(indexCss).toContain('@keyframes nxLoadingTrackSweep');
      expect(indexCss).toContain('@keyframes nxLogoPulse');
      expect(indexCss).toContain('@keyframes nxLoadingDotWave');
      expect(indexCss).toContain(':root:not(.light)');
      const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
      expect(indexHtml).toContain('nx-boot-shell');
      expect(indexHtml).toContain('nx-boot-crest');
      expect(indexHtml).toContain('nx-boot-badge');
      expect(indexHtml).toContain('nx-boot-brand');
      expect(indexHtml).toContain('nx-boot-dots');
      expect(indexHtml).toContain('nxBootPulse');
      expect(indexHtml).toContain('nxBootDotWave');
      const bootThemeJs = fs.readFileSync(path.join(rootDir, 'public', 'boot-theme.js'), 'utf-8');
      expect(indexHtml).toContain('Tibyan Employee Hub');
      expect(indexHtml).toContain('Plus Jakarta Sans');
      expect(indexHtml).toContain('<script src="/boot-theme.js"></script>');
      expect(bootThemeJs).toContain('tibyan_theme');
      expect(indexHtml).toContain('/tibyan-icon.svg');
      expect(indexHtml).not.toContain('<circle');
      expect(indexHtml).not.toContain('nxBootOrbit');
      expect(indexHtml).not.toContain('nx-boot-track');
      expect(indexHtml).not.toContain('Menyiapkan ruang kerja');
    });

    it('synchronizes .dark and .light classes on documentElement synchronously via useUIStore.setTheme', () => {
      act(() => {
        useUIStore.getState().setTheme('dark');
      });
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(document.documentElement.classList.contains('light')).toBe(false);
      expect(document.documentElement.style.colorScheme).toBe('dark');

      act(() => {
        useUIStore.getState().setTheme('light');
      });
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(document.documentElement.style.colorScheme).toBe('light');

      localStorage.removeItem('tibyan_theme');
    });

    it('renders NativeModal as responsive bottom sheet, prevents accidental backdrop close on danger, and validates required prompt', async () => {
      render(<NativeModal />);

      // 1. Danger confirm: destructive red pill CTA, backdrop click must NOT dismiss
      let dangerResult: boolean | null = null;
      act(() => {
        showNativeConfirm('Tindakan ini tidak dapat dibatalkan.', {
          title: 'Hapus Data',
          type: 'danger',
          confirmText: 'Hapus Permanen',
          cancelText: 'Batal',
        }).then((res) => {
          dangerResult = res;
        });
      });

      const dialog = screen.getByRole('dialog');
      expect(dialog.className).toContain('rounded-t-[32px]');
      expect(dialog.className).toContain('md:left-1/2');
      expect(dialog.className).toContain('md:rounded-[28px]');

      const confirmBtn = screen.getByRole('button', { name: 'Hapus Permanen' });
      expect(confirmBtn.className).toContain('bg-[var(--nx-danger)]');

      const scrim = document.querySelector('[aria-hidden="true"]') as HTMLElement;
      fireEvent.click(scrim);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(dangerResult).toBeNull();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
      });
      expect(dangerResult).toBe(false);

      // 2. Prompt validation & Escape close
      act(() => {
        showNativePrompt('Tuliskan catatan:', {
          title: 'Catatan',
          promptRequired: true,
        });
      });

      fireEvent.click(screen.getByRole('button', { name: 'Kirim' }));
      expect(screen.getByText('Kolom ini wajib diisi')).toBeInTheDocument();

      await act(async () => {
        fireEvent.keyDown(window, { key: 'Escape' });
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // 3. Alert
      let alerted = false;
      act(() => {
        showNativeAlert('Data berhasil tersimpan.', { title: 'Berhasil', type: 'success' }).then(() => {
          alerted = true;
        });
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Mengerti' }));
      });
      expect(alerted).toBe(true);
    });

    it('keeps PwaUpdateToast disabled system-wide (renders nothing even if mounted)', () => {
      const { container } = render(<PwaUpdateToast />);
      expect(container.firstChild).toBeNull();
      expect(screen.queryByTestId('pwa-update-toast')).not.toBeInTheDocument();
      expect(screen.queryByText('Pembaruan Aplikasi Tersedia')).not.toBeInTheDocument();

      const fakeRegistration = {} as ServiceWorkerRegistration;
      act(() => {
        capturedPwaListener?.({ hasUpdate: true, registration: fakeRegistration });
      });

      expect(screen.queryByTestId('pwa-update-toast')).not.toBeInTheDocument();
      expect(mockApplyPwaUpdate).not.toHaveBeenCalled();
    });

    it('renders ErrorBoundary fallback and RouteErrorFallback cleanly without neumorphic classes', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const ThrowingComponent = () => {
        throw new Error('Simulasi galat render');
      };

      const { container } = render(
        <MemoryRouter>
          <ErrorBoundary>
            <ThrowingComponent />
          </ErrorBoundary>
          <RouteErrorFallback error={new Error('Galat rute')} />
        </MemoryRouter>
      );

      expect(screen.getByText('Terjadi Kendala pada Sistem')).toBeInTheDocument();
      expect(screen.getByText('Simulasi galat render')).toBeInTheDocument();
      expect(screen.getByText('Kendala Antarmuka Aplikasi')).toBeInTheDocument();
      expect(screen.getByText('Galat rute')).toBeInTheDocument();
      expect(container.innerHTML).not.toContain('neuo-inset');
      expect(container.innerHTML).not.toContain('neuo-raised');
      consoleErrorSpy.mockRestore();
    });

    it('renders 44px circular ThemeToggle and pill LocaleToggle (default and on-hero variants)', () => {
      render(
        <div>
          <ThemeToggle />
          <LocaleToggle />
          <ThemeToggle variant="on-hero" />
          <LocaleToggle variant="on-hero" />
        </div>
      );

      const themeBtns = screen.getAllByRole('button', { name: 'Toggle tema gelap/terang' });
      expect(themeBtns[0].className).toContain('w-11 h-11 rounded-full');
      expect(themeBtns[0].className).toContain('bg-[var(--nx-field)]');
      expect(themeBtns[1].className).toContain('bg-[var(--nx-hero-glass)]');

      const localeBtns = screen.getAllByRole('button', { name: 'Toggle bahasa Indonesia / Arab' });
      expect(localeBtns[0].className).toContain('h-11 px-4 rounded-full');
      expect(localeBtns[1].className).toContain('bg-[var(--nx-hero-glass)]');
    });
  });
});
