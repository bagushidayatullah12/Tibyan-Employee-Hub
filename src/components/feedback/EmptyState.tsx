import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Button } from '@/components/ui';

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
        'rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-8 text-center flex flex-col items-center justify-center max-w-md mx-auto my-6',
        className
      )}
    >
      <div className="w-28 h-28 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] flex items-center justify-center mb-5 [&_svg]:w-10 [&_svg]:h-10 [&_svg]:stroke-[1.5]">
        {icon || <Inbox className="w-10 h-10 stroke-[1.5]" />}
      </div>
      <div className="space-y-2">
        <h3 className="text-[22px] leading-[1.2] [font-weight:var(--nx-display-weight,300)] tracking-[-0.005em] text-[var(--nx-text)]">
          {title}
        </h3>
        {description && (
          <p className="text-[15px] leading-relaxed text-[var(--nx-text-2)] max-w-[32ch] mx-auto">
            {description}
          </p>
        )}
      </div>
      {action && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={action.onClick}
          className="mt-6 h-11 px-6 rounded-full"
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}
