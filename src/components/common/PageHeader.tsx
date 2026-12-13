import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { cn } from '../../utils/cn';
import {
  hasCompletedInitialAppPaint,
  NX_MOTION_SPRINGS,
  shouldReduceMotion,
} from '../../utils/motionEngine';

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
  const reduce = shouldReduceMotion();
  const shouldAnimate = !reduce && hasCompletedInitialAppPaint();
  const containerClassName = cn('flex flex-col gap-1.5 mb-5', className);

  const headerInner = (
    <>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumbs" className="flex items-center gap-1.5 text-xs font-normal text-[var(--nx-ink)] opacity-80 mb-0.5">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <div key={idx} className="flex items-center gap-1.5">
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180 text-[var(--nx-ink)] opacity-75" />}
                {crumb.href && !isLast ? (
                  <Link
                    to={crumb.href}
                    className="hover:underline transition-colors text-[var(--nx-ink)] opacity-80 hover:opacity-100"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={cn(isLast && 'font-medium text-[var(--nx-ink)]')}>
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

      <div className="flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-3 sm:gap-4">
        <div className="space-y-1 flex-1 min-w-[260px]">
          <div className="flex items-center gap-2.5 flex-wrap">
            {Icon && (
              <Icon className="w-5 h-5 sm:w-6 sm:h-6 text-[var(--nx-ink)] shrink-0" />
            )}
            <h1 className="nx-display-title [font-weight:var(--nx-display-weight,700)] text-[var(--nx-ink)]">
              {title}
            </h1>
            {badge && <div className="shrink-0">{badge}</div>}
          </div>
          {description && (
            <p className="nx-page-subtitle max-w-3xl">
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex items-center gap-2 flex-wrap w-full 2xl:w-auto">
            {actions}
          </div>
        )}
      </div>
    </>
  );

  if (!shouldAnimate) {
    return <div className={containerClassName}>{headerInner}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0.92, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={NX_MOTION_SPRINGS.routeTransition}
      className={containerClassName}
    >
      {headerInner}
    </motion.div>
  );
}
