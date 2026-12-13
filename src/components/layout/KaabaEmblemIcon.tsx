import { cn } from '@/utils/cn';

/**
 * Geometric Kaaba / Mihrab monochrome emblem SVG.
 */
export function KaabaEmblemIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('w-5 h-5', className)}
    >
      <polygon points="12 3 20 7 12 11 4 7 12 3" />
      <polyline points="4 7 4 17 12 21 20 17 20 7" />
      <line x1="12" y1="11" x2="12" y2="21" />
      <polyline points="4 11 12 15 20 11" />
    </svg>
  );
}
