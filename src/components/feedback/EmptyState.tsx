import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { cn } from '../../utils/cn';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'neu-surface p-8 text-center flex flex-col items-center justify-center space-y-4 max-w-md mx-auto my-6',
        className
      )}
    >
      <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
        {icon || <Inbox className="w-7 h-7" />}
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-appText dark:text-appText-dark">
          {title}
        </h3>
        {description && (
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted max-w-xs">
            {description}
          </p>
        )}
      </div>
      {action && (
        <button
          onClick={action.onClick}
          className="btn-primary text-xs px-3 py-2"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
