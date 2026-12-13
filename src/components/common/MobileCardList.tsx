import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import { useAnimeStagger } from '../motion/TibyanMotionPrimitives';

export interface MobileCardListProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => ReactNode;
  emptyState?: ReactNode;
  className?: string;
  getKey?: (item: T, index: number) => string | number;
}

export function MobileCardList<T>({
  items,
  renderItem,
  emptyState,
  className,
  getKey = (_, index) => index,
}: MobileCardListProps<T>) {
  const listRef = useAnimeStagger<HTMLDivElement>(
    [items.length],
    '[data-nx-motion-item="mobile-card"]',
    { staggerMs: 24, duration: 260, translateY: 8 }
  );

  if (items.length === 0 && emptyState) {
    return <div className={cn('w-full', className)}>{emptyState}</div>;
  }

  return (
    <div ref={listRef} className={cn('flex flex-col gap-3 w-full', className)}>
      {items.map((item, idx) => (
        <div key={getKey(item, idx)} data-nx-motion-item="mobile-card" className="w-full">
          {renderItem(item, idx)}
        </div>
      ))}
    </div>
  );
}
