import { LucideIcon, Sparkles } from 'lucide-react';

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
          <h1 className="text-xl md:text-2xl font-bold text-[var(--nx-text)] tracking-tight">
            {title}
          </h1>
          <p className="text-xs text-[var(--nx-text-2)]">{subtitle}</p>
        </div>
      </div>

      <div className="bg-[var(--nx-surface)] rounded-[24px] border border-[var(--nx-hairline)] p-12 text-center flex flex-col items-center justify-center space-y-4 max-w-xl mx-auto my-12">
        <div className="w-16 h-16 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center">
          <Icon className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h3 className="text-lg font-bold text-[var(--nx-text)]">{title}</h3>
          <p className="text-xs text-[var(--nx-text-2)] max-w-md leading-relaxed">
            {subtitle}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[var(--nx-brand-soft)] text-[var(--nx-brand)]">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{phaseInfo}</span>
        </div>
      </div>
    </div>
  );
}
