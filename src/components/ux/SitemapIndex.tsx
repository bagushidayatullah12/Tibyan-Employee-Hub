// [Prinsip: 30. Sitemap] - Komponen indeks peta situs terstruktur untuk membantu pengguna menemukan seluruh halaman resmi sesuai perannya.

import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Compass, ChevronRight } from 'lucide-react';
import {
  APP_NAVIGATION_CATALOG,
  UX_TAXONOMY_LABELS,
  canAccessNavigationItem,
} from '@/data/uxTaxonomy';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import type { UxCategoryTaxonomy } from '@/types/ux';

interface SitemapIndexProps {
  compact?: boolean;
  includePublicOnly?: boolean;
}

export const SitemapIndex: React.FC<SitemapIndexProps> = ({
  compact = false,
  includePublicOnly = false,
}) => {
  const { roles, activeInstitution, isAuthenticated, shellKind } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const grouped = useMemo(() => {
    const visibleItems = APP_NAVIGATION_CATALOG.filter((item) => {
      if (includePublicOnly) return item.allowedModules === null;
      if (!isAuthenticated) return item.allowedModules === null;
      return canAccessNavigationItem(item, roles, activeInstitution?.id, shellKind);
    });

    const buckets = new Map<UxCategoryTaxonomy, typeof visibleItems>();
    visibleItems.forEach((item) => {
      const list = buckets.get(item.taxonomy) ?? [];
      list.push(item);
      buckets.set(item.taxonomy, list);
    });

    return Array.from(buckets.entries()).sort(
      (a, b) => UX_TAXONOMY_LABELS[a[0]].order - UX_TAXONOMY_LABELS[b[0]].order
    );
  }, [includePublicOnly, isAuthenticated, roles, activeInstitution?.id, shellKind]);

  return (
    <section
      aria-label={isAr ? 'خريطة الموقع والتنقل' : 'Peta Situs Aplikasi'}
      data-testid="sitemap-index"
      className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 text-[var(--nx-ink)] space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass aria-hidden="true" className="w-4 h-4" />
          <h2 className="text-sm font-bold tracking-tight">
            {isAr ? 'خريطة صفحات النظام' : 'Peta Situs & Direktori Layanan'}
          </h2>
        </div>
        <span className="text-[11px] opacity-70 nx-tabular">
          {grouped.reduce((sum, [, list]) => sum + list.length, 0)}{' '}
          {isAr ? 'وجهة' : 'halaman'}
        </span>
      </div>

      <div
        className={
          compact
            ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
            : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
        }
      >
        {grouped.map(([taxonomy, items]) => (
          <div key={taxonomy} className="space-y-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider opacity-70">
              {isAr ? UX_TAXONOMY_LABELS[taxonomy].ar : UX_TAXONOMY_LABELS[taxonomy].id}
            </h3>
            <ul className="space-y-1">
              {items.map((item) => (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    className="group flex items-center justify-between gap-2 min-h-[36px] px-2.5 py-1.5 rounded-[12px] text-xs font-medium hover:bg-[var(--nx-surface-soft)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                  >
                    <span className="truncate">{isAr ? item.labelAr : item.labelId}</span>
                    <ChevronRight
                      aria-hidden="true"
                      className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100 shrink-0 rtl:rotate-180"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
};
