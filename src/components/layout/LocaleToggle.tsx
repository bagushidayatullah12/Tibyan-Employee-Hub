import { Languages } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';

export function LocaleToggle() {
  const { locale, setLocale } = useUIStore();

  const toggleLocale = () => {
    const nextLocale = locale === 'id' ? 'ar' : 'id';
    setLocale(nextLocale);
  };

  return (
    <button
      onClick={toggleLocale}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200/80 dark:border-surface-darkElevated text-xs font-semibold text-appText dark:text-appText-dark hover:scale-105 active:scale-95 transition-all shadow-sm"
      aria-label="Toggle bahasa Indonesia / Arab"
      title="Ganti Bahasa (Indonesia / العربية)"
    >
      <Languages className="w-3.5 h-3.5 text-primary" />
      <span>{locale === 'id' ? 'ID' : 'العربية'}</span>
    </button>
  );
}
