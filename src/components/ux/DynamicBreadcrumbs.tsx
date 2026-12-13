// [Prinsip: 31. Navigation] - Breadcrumb dinamis berbasis taksonomi rute agar pengguna selalu mengetahui lokasi dan hierarkinya.
// [Prinsip: 35. Tree Testing] - Menampilkan hierarki maksimal 3 tingkat secara konsisten dan dapat diklik kembali.

import React, { memo, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { APP_NAVIGATION_CATALOG, UX_TAXONOMY_LABELS } from '@/data/uxTaxonomy';
import { useUIStore } from '@/stores/useUIStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { cn } from '@/utils/cn';
import { preloadRouteByPath } from '@/utils/routePreloader';

interface DynamicBreadcrumbsProps {
  className?: string;
  currentPageLabel?: string;
}

export const DynamicBreadcrumbs: React.FC<DynamicBreadcrumbsProps> = memo(function DynamicBreadcrumbs({
  className,
  currentPageLabel,
}) {
  const location = useLocation();
  const locale = useUIStore((s) => s.locale);
  const shellKind = useAuthStore((s) => s.shellKind);
  const isAr = locale === 'ar';
  const activeShell = shellKind === 'employee' ? 'employee' : 'admin';

  const crumbs = useMemo(() => {
    const pathname = location.pathname || '/';
    const normalizedPath = pathname === '/paychecks' ? '/payroll' : pathname;
    const matched =
      APP_NAVIGATION_CATALOG.find(
        (item) => item.path !== '/' && normalizedPath === item.path
      ) ||
      APP_NAVIGATION_CATALOG.find(
        (item) => item.path !== '/' && normalizedPath.startsWith(`${item.path}/`)
      );

    const homeLabel = isAr ? 'الرئيسية' : 'Beranda';
    const items: Array<{ label: string; to?: string }> = [{ label: homeLabel, to: '/' }];

    if (!matched) {
      if (currentPageLabel) {
        items.push({ label: currentPageLabel });
      }
      return items;
    }

    const cat = UX_TAXONOMY_LABELS[matched.taxonomy];
    if (matched.depth === 3 && matched.parentPath) {
      const parentItem = APP_NAVIGATION_CATALOG.find((p) => p.path === matched.parentPath);
      if (parentItem) {
        items.push({
          label: isAr ? parentItem.labelAr : parentItem.labelId,
          to: parentItem.path,
        });
      }
    } else if (cat && matched.taxonomy !== 'overview') {
      items.push({ label: isAr ? cat.ar : cat.id });
    }

    items.push({
      label: currentPageLabel || (isAr ? matched.labelAr : matched.labelId),
    });

    return items.slice(0, 3);
  }, [location.pathname, isAr, currentPageLabel]);

  if (crumbs.length <= 1) return null;

  return (
    <nav
      aria-label={isAr ? 'مسار التنقل' : 'Navigasi Breadcrumb'}
      data-testid="dynamic-breadcrumbs"
      className={cn(
        'flex items-center flex-wrap gap-1.5 text-xs text-[var(--nx-ink)]',
        className
      )}
    >
      <ol className="flex items-center flex-wrap gap-1.5">
        {crumbs.map((crumb, idx) => {
          const isLast = idx === crumbs.length - 1;
          return (
            <li
              key={`${crumb.label}-${idx}`}
              data-nx-motion-item="crumb"
              className="inline-flex items-center gap-1.5 min-w-0"
            >
              {idx > 0 && (
                <ChevronRight
                  aria-hidden="true"
                  className="w-3.5 h-3.5 opacity-50 shrink-0 rtl:rotate-180"
                />
              )}
              {crumb.to && !isLast ? (
                <Link
                  to={crumb.to}
                  onPointerEnter={() => preloadRouteByPath(crumb.to!, activeShell)}
                  onFocus={() => preloadRouteByPath(crumb.to!, activeShell)}
                  className="inline-flex items-center min-h-[36px] sm:min-h-[28px] px-2 -mx-2 rounded-full opacity-75 hover:opacity-100 hover:underline underline-offset-4 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={cn(isLast ? 'font-semibold' : 'opacity-75')}
                >
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
});
