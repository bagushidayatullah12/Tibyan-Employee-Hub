import { Moon, Sun } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';

export function ThemeToggle() {
  const { theme, setTheme } = useUIStore();

  const toggleTheme = () => {
    // If dark, switch to light, else switch to dark
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
  };

  const isDark = theme === 'dark';

  return (
    <button
      onClick={toggleTheme}
      className="p-2.5 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200/80 dark:border-surface-darkElevated text-appText dark:text-appText-dark hover:scale-105 active:scale-95 transition-all shadow-sm"
      aria-label="Toggle tema gelap/terang"
      title={isDark ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
    >
      {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-primary" />}
    </button>
  );
}
