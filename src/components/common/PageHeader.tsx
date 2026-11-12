import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../../utils/cn';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface PageHeaderProps {
  eyebrow?: string;
  title: ReactNode;
  description?: string;
  badge?: ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  breadcrumbs?: BreadcrumbItem[];
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  badge,
  icon: Icon,
  breadcrumbs,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-2 mb-6', className)}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumbs" className="flex items-center gap-1.5 text-[13px] font-normal text-[var(--nx-text-3)] mb-0.5">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <div key={idx} className="flex items-center gap-1.5">
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180 text-[var(--nx-text-3)]" />}
                {crumb.href && !isLast ? (
                  <Link
                    to={crumb.href}
                    className="hover:text-[var(--nx-brand)] transition-colors"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={cn(isLast && 'font-medium text-[var(--nx-text-2)]')}>
                    {crumb.label}
                  </span>
                )}
              </div>
            );
          })}
        </nav>
      )}

      {eyebrow && (
        <span className="nx-eyebrow">
          {eyebrow}
        </span>
      )}

      <div className="flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-4">
        <div className="space-y-1.5 flex-1 min-w-[280px]">
          <div className="flex items-center gap-3 flex-wrap">
            {Icon && (
              <span className="w-10 h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </span>
            )}
            <h1 className="text-[26px] sm:text-[28px] leading-[1.15] [font-weight:var(--nx-display-weight,300)] tracking-[-0.01em] text-[var(--nx-text)]">
              {title}
            </h1>
            {badge && <div className="shrink-0">{badge}</div>}
          </div>
          {description && (
            <p className="text-sm sm:text-[15px] text-[var(--nx-text-2)] leading-relaxed max-w-3xl">
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap w-full 2xl:w-auto">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
