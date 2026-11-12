import { Moon, Sun } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { cn } from '@/utils/cn';

interface ThemeToggleProps {
  variant?: 'default' | 'on-hero';
  className?: string;
}

export function ThemeToggle({ variant = 'default', className }: ThemeToggleProps = {}) {
  const { theme, setTheme } = useUIStore();

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
  };

  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        'w-11 h-11 rounded-full inline-flex items-center justify-center transition-[transform,background-color] duration-[160ms] ease-[var(--nx-ease)] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer shrink-0',
        variant === 'on-hero'
          ? 'bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] text-[var(--nx-hero-text)]'
          : 'bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text)]',
        className
      )}
      aria-label="Toggle tema gelap/terang"
      title={isDark ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
    >
      {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
    </button>
  );
}
