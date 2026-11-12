import { Languages } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { cn } from '@/utils/cn';

interface LocaleToggleProps {
  variant?: 'default' | 'on-hero';
  className?: string;
}

export function LocaleToggle({ variant = 'default', className }: LocaleToggleProps = {}) {
  const { locale, setLocale } = useUIStore();

  const toggleLocale = () => {
    const nextLocale = locale === 'id' ? 'ar' : 'id';
    setLocale(nextLocale);
  };

  return (
    <button
      type="button"
      onClick={toggleLocale}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-full text-xs font-medium transition-[transform,background-color] duration-[160ms] ease-[var(--nx-ease)] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer shrink-0',
        variant === 'on-hero'
          ? 'bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] text-[var(--nx-hero-text)]'
          : 'bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text)]',
        className
      )}
      aria-label="Toggle bahasa Indonesia / Arab"
      title="Ganti Bahasa (Indonesia / العربية)"
    >
      <Languages className="w-4 h-4 opacity-85" />
      <span>{locale === 'id' ? 'ID' : 'العربية'}</span>
    </button>
  );
}
