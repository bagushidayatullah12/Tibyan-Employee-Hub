import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  PageHeader,
  CommandBar,
  StatusBadge,
  ScopeSelector,
  DataTable,
  MobileCardList,
  Surface,
  SurfaceSolid,
  Elevated,
} from '../components/common';
import { Building2, CheckCircle2 } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';

describe('Full Minimalism Design System & Minimal Primitives Suite', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const indexCss = fs.readFileSync(path.resolve(rootDir, 'src/index.css'), 'utf-8');
  const tailwindConfig = fs.readFileSync(path.resolve(rootDir, 'tailwind.config.js'), 'utf-8');
  const manifest = fs.readFileSync(path.resolve(rootDir, 'public/manifest.webmanifest'), 'utf-8');
  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf-8');

  describe('1. Full Minimalism Design Tokens & Official Tibyan Palette', () => {
    it('defines official Tibyan palette and semantic --min-* tokens in light and dark mode', () => {
      const requiredTokens = [
        '--min-canvas',
        '--min-canvas-deep',
        '--min-surface',
        '--min-surface-raised',
        '--min-surface-solid',
        '--min-surface-pressed',
        '--min-border',
        '--min-border-strong',
        '--min-text-primary',
        '--min-text-secondary',
        '--min-text-tertiary',
        '--min-brand',
        '--min-brand-hover',
        '--min-brand-pressed',
        '--min-brand-text',
        '--min-focus',
        '--min-success',
        '--min-warning',
        '--min-danger',
        '--min-info',
        '--min-shadow-dialog',
      ];

      for (const token of requiredTokens) {
        expect(indexCss).toContain(token);
      }
    });

    it('integrates official Tibyan 6-color palette in CSS and Tailwind', () => {
      const brandColors = ['#06141B', '#11212D', '#253745', '#4A5C6A', '#9BA8AB', '#CCD0CF'];
      for (const hex of brandColors) {
        expect(indexCss.toUpperCase()).toContain(hex.toUpperCase());
        expect(tailwindConfig.toUpperCase()).toContain(hex.toUpperCase());
      }
    });

    it('contains all core Full Minimalism utility classes in src/index.css', () => {
      const requiredClasses = [
        '.min-canvas',
        '.min-surface',
        '.min-surface-solid',
        '.min-card',
        '.min-card-interactive',
        '.min-elevated',
        '.min-dialog',
        '.min-dialog-backdrop',
        '.min-input',
        '.min-button-primary',
        '.min-button-secondary',
        '.min-button-danger',
        '.min-nav-item',
        '.min-nav-item-active',
        '.min-active-indicator',
        '.min-data-surface',
        '.min-table-row',
        '.min-tab',
        '.min-chip',
        '.min-divider',
      ];

      for (const cls of requiredClasses) {
        expect(indexCss).toContain(cls);
      }
    });

    it('verifies PWA Tahfidz At Tibyan Neumorphism tokens and classes in src/index.css', () => {
      expect(indexCss).toContain('--neuo-bg');
      expect(indexCss).toContain('--neuo-shadow-dark');
      expect(indexCss).toContain('--neuo-shadow-light');
      expect(indexCss).toContain('--neuo-active-color');
      expect(indexCss).toContain('.neuo-card');
      expect(indexCss).toContain('.neuo-inset');
      expect(indexCss).toContain('.neuo-raised');
      expect(indexCss).toContain('.neuo-well');
      expect(indexCss).toContain('.neuo-nav-bar');
      expect(indexCss).toContain('.neuo-sidebar');
      expect(indexCss).toContain('.neuo-topbar');
    });

    it('verifies tailwind.config.js contains neuo color tokens and shadows', () => {
      expect(tailwindConfig).toContain('var(--neuo-bg)');
      expect(tailwindConfig).toContain('neuo-card');
      expect(tailwindConfig).toContain('min-dialog');
    });
  });

  describe('2. Accessibility, RTL Logical Properties & Print Layout', () => {
    it('supports prefers-reduced-motion by disabling transitions and transforms', () => {
      expect(indexCss).toContain('prefers-reduced-motion');
      expect(indexCss).toContain('transition: none !important');
      expect(indexCss).toContain('transform: none !important');
    });

    it('supports prefers-reduced-transparency without decorative blur', () => {
      expect(indexCss).toContain('prefers-reduced-transparency');
      expect(indexCss).toContain('backdrop-filter: none !important');
    });

    it('defines solid monochrome A4 print styles removing all shadows and decorative chrome', () => {
      expect(indexCss).toContain('@media print');
      expect(indexCss).toContain('box-shadow: none !important');
      expect(indexCss).toContain('background: white !important');
      expect(indexCss).toContain('border: 1px solid #E5E7EB !important');
    });

    it('defines logical direction active indicator using inset-inline-start', () => {
      expect(indexCss).toContain('inset-inline-start: 0');
      expect(indexCss).toContain('.min-active-indicator');
    });

    it('supports Arabic typography and dir="rtl"', () => {
      expect(indexCss).toContain('[dir="rtl"]');
      expect(indexCss).toContain('Cairo');
    });
  });

  describe('3. Minimal Primitives & Reusable Components', () => {
    beforeEach(() => {
      useAuthStore.setState({
        activeInstitution: {
          id: 'inst-ikhwan',
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      });
    });

    it('renders Surface, SurfaceSolid, and Elevated minimal primitives', () => {
      render(
        <>
          <Surface data-testid="surface">Surface</Surface>
          <SurfaceSolid data-testid="surface-solid">Solid Surface</SurfaceSolid>
          <Elevated data-testid="elevated">Elevated Modal Surface</Elevated>
        </>
      );

      const surface = screen.getByTestId('surface');
      expect(surface.className).toContain('min-surface');
      expect(screen.getByText('Surface')).toBeInTheDocument();

      const solid = screen.getByTestId('surface-solid');
      expect(solid.className).toContain('min-surface-solid');

      const elevated = screen.getByTestId('elevated');
      expect(elevated.className).toContain('min-elevated');
    });

    it('renders StatusBadge without shadow-inner and with high-contrast semantic styles', () => {
      const { container, rerender } = render(
        <StatusBadge
          variant="success"
          label="Operasional Normal"
          icon={CheckCircle2}
        />
      );

      expect(screen.getByText('Operasional Normal')).toBeInTheDocument();
      expect(container.firstChild).not.toHaveClass('shadow-inner');

      rerender(<StatusBadge variant="warning" label="Perlu Perhatian" />);
      expect(screen.getByText('Perlu Perhatian')).toBeInTheDocument();

      rerender(<StatusBadge variant="danger" label="Kritis" />);
      expect(screen.getByText('Kritis')).toBeInTheDocument();

      rerender(<StatusBadge variant="neutral" label="Arsip" />);
      expect(screen.getByText('Arsip')).toBeInTheDocument();
    });

    it('renders PageHeader with title, description, badge, icon, and actions', () => {
      render(
        <MemoryRouter>
          <PageHeader
            title="Dashboard Utama"
            description="Ringkasan operasional SDM"
            badge={<span data-testid="test-badge">Aktif</span>}
            icon={Building2}
            actions={<button data-testid="test-action">Cetak</button>}
          />
        </MemoryRouter>
      );

      expect(screen.getByText('Dashboard Utama')).toBeInTheDocument();
      expect(screen.getByText('Ringkasan operasional SDM')).toBeInTheDocument();
      expect(screen.getByTestId('test-badge')).toBeInTheDocument();
      expect(screen.getByTestId('test-action')).toBeInTheDocument();
    });

    it('renders CommandBar with search input and action buttons', () => {
      render(
        <CommandBar
          searchValue="Ustadz"
          onSearchChange={() => {}}
          searchPlaceholder="Cari pegawai..."
          primaryAction={<button>Tambah</button>}
        />
      );

      expect(screen.getByPlaceholderText('Cari pegawai...')).toBeInTheDocument();
      expect(screen.getByText('Tambah')).toBeInTheDocument();
    });

    it('renders ScopeSelector with active branch', () => {
      render(<ScopeSelector />);
      expect(screen.getByText('Ponpes At Tibyan Ikhwan')).toBeInTheDocument();
    });

    it('renders DataTable with column headers and rows', () => {
      const headers = [
        { key: 'name', label: 'Nama Pegawai' },
        { key: 'role', label: 'Peran' },
      ];

      render(
        <DataTable headers={headers}>
          <tr>
            <td>Ahmad Dahlan</td>
            <td>Pengajar</td>
          </tr>
        </DataTable>
      );

      expect(screen.getByText('Nama Pegawai')).toBeInTheDocument();
      expect(screen.getByText('Peran')).toBeInTheDocument();
      expect(screen.getByText('Ahmad Dahlan')).toBeInTheDocument();
      expect(screen.getByText('Pengajar')).toBeInTheDocument();
    });

    it('renders MobileCardList with items', () => {
      const items = [{ id: '1', title: 'Kartu 1' }];
      render(
        <MobileCardList
          items={items}
          renderItem={(item) => <div data-testid={`card-${item.id}`}>{item.title}</div>}
        />
      );

      expect(screen.getByTestId('card-1')).toBeInTheDocument();
      expect(screen.getByText('Kartu 1')).toBeInTheDocument();
    });
  });

  describe('4. PWA Metadata & Manifest Consistency', () => {
    it('configures manifest.webmanifest with official Tibyan colors and icons', () => {
      const manifestJson = JSON.parse(manifest);

      expect(manifestJson.name).toBe('Tibyan Employee Hub');
      expect(manifestJson.short_name).toBe('Tibyan Employee Hub');
      expect(['#eaefef', '#e7eded', '#ccd0cf', '#f4f6f8']).toContain(manifestJson.background_color.toLowerCase());
      expect(manifestJson.theme_color).toBe('#253745');
      expect(manifestJson.icons.length).toBeGreaterThanOrEqual(2);
      expect(manifestJson.icons[0].src).toBe('/tibyan-icon.svg');
      expect(manifestJson.icons[0].src).not.toContain('vite');
    });

    it('ensures index.html uses tibyan-icon.svg and correct theme color', () => {
      expect(indexHtml).toContain('href="/tibyan-icon.svg"');
      expect(indexHtml).not.toContain('vite.svg');
      expect(indexHtml).toContain('content="#253745"');
    });
  });
});
