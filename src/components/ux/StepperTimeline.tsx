// [Prinsip: 20. Journey Map] - Garis waktu visual progres pengguna yang transparan dari langkah awal hingga penyelesaian tugas.
// [Prinsip: 52. Progressive Disclosure] - Membagi formulir kompleks menjadi segmen langkah bertahap agar fokus terjaga.

import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface StepperStepItem {
  id: string;
  label: string;
  description?: string;
}

export interface StepperTimelineProps {
  steps: StepperStepItem[];
  currentStepIndex: number;
  onStepSelect?: (index: number) => void;
  allowJumpToCompleted?: boolean;
  className?: string;
}

export const StepperTimeline: React.FC<StepperTimelineProps> = ({
  steps,
  currentStepIndex,
  onStepSelect,
  allowJumpToCompleted = true,
  className,
}) => {
  const safeCurrent = Math.max(0, Math.min(currentStepIndex, Math.max(0, steps.length - 1)));
  const progressPct =
    steps.length > 1 ? Math.round((safeCurrent / (steps.length - 1)) * 100) : 100;

  return (
    <div
      data-testid="stepper-timeline"
      className={cn('space-y-2.5 text-[var(--nx-ink)]', className)}
    >
      {/* Indikator persentase tipis bebas clutter */}
      <div className="flex items-center justify-between text-xs font-medium">
        <span>
          Langkah {safeCurrent + 1} dari {steps.length}:{' '}
          <strong className="font-semibold">{steps[safeCurrent]?.label}</strong>
        </span>
        <span className="nx-tabular opacity-75">{progressPct}%</span>
      </div>

      <div
        className="w-full h-1.5 rounded-full bg-[var(--nx-field)] overflow-hidden"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={safeCurrent + 1}
        aria-label={steps[safeCurrent]?.label}
      >
        <div
          className="h-full rounded-full bg-[var(--nx-ink)] transition-[width] duration-300 ease-nx"
          style={{ width: `${Math.max(8, progressPct)}%` }}
        />
      </div>

      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((step, idx) => {
          const isCompleted = idx < safeCurrent;
          const isCurrent = idx === safeCurrent;
          const isClickable = Boolean(onStepSelect && allowJumpToCompleted && idx <= safeCurrent);

          return (
            <li key={step.id} className="min-w-0">
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => isClickable && onStepSelect?.(idx)}
                aria-current={isCurrent ? 'step' : undefined}
                data-step-state={isCurrent ? 'current' : isCompleted ? 'completed' : 'upcoming'}
                className={cn(
                  'w-full min-h-[48px] sm:min-h-[44px] px-2 py-2 sm:px-2.5 rounded-[16px] border flex flex-col sm:flex-row items-center justify-center sm:justify-start text-center sm:text-start gap-1.5 sm:gap-2 transition-colors',
                  isCurrent
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)] font-semibold'
                    : isCompleted
                    ? 'bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)] font-medium cursor-pointer'
                    : 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border-[var(--nx-hairline-strong)] opacity-90 font-medium cursor-default'
                )}
              >
                <span
                  className={cn(
                    'w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 border',
                    isCurrent
                      ? 'bg-[var(--nx-on-ink)] text-[var(--nx-ink)] border-transparent'
                      : isCompleted
                      ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)]'
                      : 'bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline-strong)]'
                  )}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" /> : idx + 1}
                </span>
                <span className="min-w-0 w-full sm:flex-1">
                  <span className="block text-[11px] leading-[1.2] break-words sm:truncate">{step.label}</span>
                  {step.description && (
                    <span className="hidden sm:block text-[10px] opacity-80 truncate mt-0.5">
                      {step.description}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
