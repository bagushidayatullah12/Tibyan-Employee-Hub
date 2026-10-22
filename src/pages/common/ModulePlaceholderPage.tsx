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
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark tracking-tight">
            {title}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">{subtitle}</p>
        </div>
      </div>

      <div className="neu-surface p-12 text-center flex flex-col items-center justify-center space-y-4 max-w-xl mx-auto my-12">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shadow-inner">
          <Icon className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h3 className="text-lg font-bold text-appText dark:text-appText-dark">{title}</h3>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted max-w-md leading-relaxed">
            {subtitle}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{phaseInfo}</span>
        </div>
      </div>
    </div>
  );
}
