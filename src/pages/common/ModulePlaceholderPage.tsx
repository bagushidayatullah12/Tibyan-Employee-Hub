import type { LucideIcon } from 'lucide-react';
import { RiApps2Line } from '@remixicon/react';

interface Props {
  title: string;
  subtitle: string;
  phaseInfo: string;
  icon: LucideIcon;
}

export function ModulePlaceholderPage({ title, subtitle, phaseInfo, icon: Icon }: Props) {

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="nx-display-title text-[var(--nx-ink)]">
            {title}
          </h1>
          <p className="nx-page-subtitle mt-0.5">{subtitle}</p>
        </div>
      </div>

      <div className="bg-[var(--nx-surface)] rounded-[24px] border border-[var(--nx-hairline)] p-10 text-center flex flex-col items-center justify-center space-y-4 max-w-xl mx-auto my-12">
        <Icon className="w-9 h-9 text-[var(--nx-ink)]" />
        <div className="space-y-1.5">
          <h2 className="nx-card-title text-base sm:text-[17px] text-[var(--nx-ink)]">{title}</h2>
          <p className="text-[13px] sm:text-sm text-[var(--nx-ink)] opacity-80 max-w-md leading-relaxed">
            {subtitle}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-ink)]">
          <RiApps2Line className="w-3.5 h-3.5" />
          <span>{phaseInfo}</span>
        </div>
      </div>
    </div>
  );
}
