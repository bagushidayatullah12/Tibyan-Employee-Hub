import fs from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import {
  DashboardMetaHeader,
  DashboardPartialErrorAlert,
} from '@/components/dashboard/common/DashboardStateWidgets';

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'test' || entry.name === 'node_modules') continue;
      results.push(...walkSourceFiles(fullPath));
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

describe('Anti-Stabilo Highlight Regression Guard (All Portals & Components)', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const srcDir = path.join(rootDir, 'src');

  it('contains zero pastel/semantic/stabilo highlight backgrounds across all pages and components', () => {
    const stabiloTokenRe =
      /bg-\[var\(--nx-(brand-soft|gold-wash|danger-bg|warning-bg|success-bg|info-bg)\)\]/;
    const pastelTailwindRe =
      /(?<!dark:hover:)(?<!hover:)bg-(amber|red|green|emerald|blue|yellow|orange|indigo|purple|pink|teal|cyan|lime|rose|sky|violet|fuchsia|feedback)-(50|100|200|300|400)(?![0-9])(\/[0-9]+)?/;
    const translucentHighlightRe =
      /bg-(red|amber|blue|emerald|rose|green|yellow)-[56]00\/[0-9]+|bg-white\/20/;
    const surfaceSoftPressedRe =
      /(?<!hover:)bg-\[var\(--nx-surface-soft\)\]|(?<!hover:)bg-\[var\(--nx-surface-pressed\)\]/;

    const violations: string[] = [];

    for (const filePath of walkSourceFiles(srcDir)) {
      const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
      const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);

      lines.forEach((line, idx) => {
        const lineNum = idx + 1;
        const trimmed = line.trim();

        if (stabiloTokenRe.test(line)) {
          violations.push(`${rel}:${lineNum} uses forbidden stabilo token: ${trimmed}`);
        }

        if (pastelTailwindRe.test(line)) {
          violations.push(`${rel}:${lineNum} uses pastel stabilo class: ${trimmed}`);
        }

        if (translucentHighlightRe.test(line)) {
          // 1px dividers inside dark emerald hero/sidebar are structural hairlines, not text highlights
          const isHairlineDivider = /(?:^|[\s"'])h-\[1px\]|(?:^|[\s"'])w-px\b/.test(line);
          if (!isHairlineDivider) {
            violations.push(`${rel}:${lineNum} uses translucent highlight class: ${trimmed}`);
          }
        }

        if (surfaceSoftPressedRe.test(line)) {
          const isTableHead = /<thead\b/.test(line);
          const isProgressTrack =
            /\b(h-1\.5|h-2|h-2\.5)\b/.test(line) && /rounded-full/.test(line);
          const isButtonSecondaryVariant =
            rel === 'src/components/ui/button.tsx' && trimmed.includes('--nx-surface-pressed');
          const isPdfBackdrop =
            rel === 'src/components/users/UserPdfExportModal.tsx' &&
            trimmed.includes('overflow-y-auto');

          if (
            !isTableHead &&
            !isProgressTrack &&
            !isButtonSecondaryVariant &&
            !isPdfBackdrop
          ) {
            violations.push(`${rel}:${lineNum} uses surface-soft/pressed highlight: ${trimmed}`);
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it('keeps StatusBadge and ui Badge backgrounds strictly transparent', () => {
    render(
      <div>
        <StatusBadge variant="success" label="Disetujui" />
        <StatusBadge variant="warning" label="Menunggu" />
        <StatusBadge variant="danger" label="Ditolak" />
        <Badge variant="default">Badge Default</Badge>
        <Badge variant="warning">Badge Warning</Badge>
      </div>
    );

    const statusBadge = screen.getByText('Disetujui').parentElement;
    expect(statusBadge?.className).toContain('bg-transparent');
    expect(screen.getByText('Badge Default').className).toContain('bg-transparent');
    expect(screen.getByText('Badge Warning').className).toContain('bg-transparent');
  });

  it('renders DashboardMetaHeader and DashboardPartialErrorAlert without neutral stabilo fills', () => {
    const { container } = render(
      <div>
        <DashboardMetaHeader
          lastUpdated="2026-11-13T08:40:38.000Z"
          isRealData
          onRefresh={() => {}}
        />
        <DashboardPartialErrorAlert
          partialErrors={{ contracts: 'Timeout jaringan' }}
          onRetry={() => {}}
        />
      </div>
    );

    expect(screen.getByTestId('source-indicator-real').className).not.toContain('bg-');
    const partialErrorBox = screen.getByTestId('dashboard-partial-error');
    expect(partialErrorBox.className).toContain('bg-[var(--nx-surface)]');
    expect(partialErrorBox.className).not.toContain('bg-neutral-100');
    expect(container.querySelector('.bg-emerald-100')).toBeNull();
  });
});
