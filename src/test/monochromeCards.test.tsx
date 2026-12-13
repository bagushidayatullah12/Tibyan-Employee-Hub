import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CheckCircle2, FileText } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/feedback/EmptyState';

function walkTsSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'test' || entry.name === 'node_modules') continue;
      results.push(...walkTsSourceFiles(fullPath));
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Monochrome Black Card & Menu Regression Guard', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const srcDir = path.join(rootDir, 'src');
  const indexCss = fs.readFileSync(path.join(srcDir, 'index.css'), 'utf-8');

  it('defines black --nx-ink (#0A0A0A light / #F4F4F4 dark) and uses var(--nx-ink) on .nx-tile-icon-pill', () => {
    expect(indexCss).toMatch(/--nx-ink:\s*#0A0A0A/i);
    expect(indexCss).toMatch(/--nx-ink:\s*#F4F4F4/i);

    const tilePillMatch = indexCss.match(/\.nx-tile-icon-pill\s*\{[^}]*\}/);
    expect(tilePillMatch).not.toBeNull();
    expect(tilePillMatch![0]).toContain('color: var(--nx-ink)');
    expect(tilePillMatch![0]).not.toContain('color: var(--nx-brand)');
  });

  it('renders Card primitives with monochrome --nx-ink text and without gray/brand text tokens', () => {
    render(
      <Card data-testid="mono-card">
        <CardHeader>
          <CardTitle>Judul Kartu</CardTitle>
          <CardDescription>Deskripsi kartu pegawai</CardDescription>
        </CardHeader>
        <CardContent>
          <FileText data-testid="card-icon" className="w-4 h-4" />
        </CardContent>
        <CardFooter>Footer</CardFooter>
      </Card>
    );

    const card = screen.getByTestId('mono-card');
    expect(card.className).toContain('text-[var(--nx-ink)]');
    expect(screen.getByText('Judul Kartu').className).toContain('text-[var(--nx-ink)]');
    expect(screen.getByText('Deskripsi kartu pegawai').className).toContain('text-[var(--nx-ink)]');
    expect(screen.getByText('Deskripsi kartu pegawai').className).not.toContain('--nx-text-2');
  });

  it('renders StatusBadge across all semantic variants using monochrome --nx-ink icons, dots, and labels', () => {
    const variants = ['success', 'warning', 'danger', 'info', 'neutral'] as const;
    const { container } = render(
      <div>
        {variants.map((variant) => (
          <StatusBadge
            key={`${variant}-dot`}
            variant={variant}
            label={`dot-${variant}`}
          />
        ))}
        {variants.map((variant) => (
          <StatusBadge
            key={`${variant}-icon`}
            variant={variant}
            label={`icon-${variant}`}
            icon={CheckCircle2}
          />
        ))}
      </div>
    );

    variants.forEach((variant) => {
      const badge = screen.getByText(`dot-${variant}`).parentElement!;
      expect(badge.className).toContain('text-[var(--nx-ink)]');
      expect(badge.className).not.toMatch(/text-\[var\(--nx-(success|warning|danger|info|text-2)\)\]/);

      const dot = badge.querySelector('.rounded-full');
      expect(dot?.className).toContain('bg-[var(--nx-ink)]');
    });

    container.querySelectorAll('svg').forEach((svg) => {
      const svgClass = svg.getAttribute('class') ?? '';
      expect(svgClass).toContain('text-[var(--nx-ink)]');
      expect(svgClass).not.toMatch(/--nx-(success|warning|danger|info)/);
    });
  });

  it('renders EmptyState icon ring, heading, and description in monochrome --nx-ink', () => {
    const { container } = render(
      <EmptyState
        title="Data Kosong"
        description="Belum ada data yang tercatat pada unit ini."
      />
    );

    const iconWrap = container.querySelector('.w-28.h-28.rounded-full');
    expect(iconWrap?.className).toContain('text-[var(--nx-ink)]');
    expect(screen.getByText('Data Kosong').className).toContain('text-[var(--nx-ink)]');
    expect(screen.getByText('Belum ada data yang tercatat pada unit ini.').className).toContain(
      'text-[var(--nx-ink)]'
    );
  });

  it('enforces monochrome black ink across non-hero cards, modals, and pages in src/pages, src/components, and src/modules', () => {
    const preservedDarkOrBadgeFiles = new Set([
      'HeroHeader.tsx',
      'AdminSidebar.tsx',
      'EmployeeShell.tsx',
      'badge.tsx',
      'PwaUpdateToast.tsx',
      'PortalJumperBanner.tsx',
      'PushNotificationBanner.tsx',
    ]);

    const nonMonoTokenRe = /text-\[var\(--nx-(brand|success|warning|danger|info|text|text-2|text-3|text-muted)[^)]*\)\]/;
    const chromaticTailwindTextRe =
      /text-(emerald|green|teal|blue|sky|indigo|violet|purple|amber|yellow|orange|red|rose|cyan|pink|slate|gray|primary)-[0-9]{2,3}/;
    const feedbackTextRe = /text-feedback-/;
    const goldTextRe = /text-\[var\(--nx-gold[^)]*\)\]/;

    const targetDirs = ['pages', 'components', 'modules'].map((d) => path.join(srcDir, d));
    const violations: string[] = [];

    for (const dir of targetDirs) {
      if (!fs.existsSync(dir)) continue;
      for (const filePath of walkTsSourceFiles(dir)) {
        const baseName = path.basename(filePath);
        if (preservedDarkOrBadgeFiles.has(baseName)) continue;

        const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
        const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);

        lines.forEach((line, idx) => {
          // Input placeholder hints remain subtly styled while card/input values use --nx-ink
          const lineWithoutPlaceholder = line.replace(/placeholder:[^\s"'`]+/g, '');
          // text-[var(--nx-text-inverse)] sits on bg-[var(--nx-surface-inverse)] buttons/active pills
          const cleanLine = lineWithoutPlaceholder.replace(/text-\[var\(--nx-text-inverse\)\]/g, '');

          // Preserve gold/emerald highlights exclusively inside dark hero / dark header containers & dark CTAs
          const isDarkHeroOrCtaHighlight =
            (baseName === 'LoginPage.tsx' && cleanLine.includes('text-[var(--nx-gold-soft)]')) ||
            ((baseName === 'EmployeeKpiPage.tsx' || baseName === 'EmployeePerformancePage.tsx') &&
              cleanLine.includes('text-[var(--nx-gold)]')) ||
            (baseName === 'PublicCareersPage.tsx' && /text-emerald-[12]00/.test(cleanLine)) ||
            (baseName === 'CandidateConversionModal.tsx' && cleanLine.includes('text-emerald-100')) ||
            (baseName === 'AdminUsersPage.tsx' && cleanLine.includes('text-emerald-300'));

          if (isDarkHeroOrCtaHighlight) return;

          if (
            nonMonoTokenRe.test(cleanLine) ||
            chromaticTailwindTextRe.test(cleanLine) ||
            feedbackTextRe.test(cleanLine) ||
            goldTextRe.test(cleanLine)
          ) {
            violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
          }
        });
      }
    }

    expect(violations).toEqual([]);
  });

  it('uses consistent closed CheckCircle2 (w-8 h-8 text-[var(--nx-ink)] mx-auto) on Leave, Documents, and Disciplinary empty states without deprecated CheckCircle', () => {
    const pagesToAlign = [
      'src/pages/admin/AdminDisciplinaryPage.tsx',
      'src/pages/admin/AdminLeaveApprovalsPage.tsx',
      'src/pages/admin/AdminDocumentsPage.tsx',
    ];

    for (const rel of pagesToAlign) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf-8');
      expect(content).toContain('<CheckCircle2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />');
      expect(content).not.toMatch(/\bCheckCircle\b(?!2)/);
    }

    const targetDirs = ['pages', 'components', 'modules'].map((d) => path.join(srcDir, d));
    const deprecatedHits: string[] = [];
    for (const dir of targetDirs) {
      if (!fs.existsSync(dir)) continue;
      for (const filePath of walkTsSourceFiles(dir)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        if (/\bCheckCircle\b(?!2)/.test(content)) {
          deprecatedHits.push(path.relative(rootDir, filePath).replace(/\\/g, '/'));
        }
      }
    }
    expect(deprecatedHits).toEqual([]);
  });
});
