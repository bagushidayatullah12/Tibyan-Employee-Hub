import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { ApprovalInstanceStep } from '../../types/leave';

interface LeaveTimelineProps {
  steps: ApprovalInstanceStep[];
  currentStep: number;
  overallStatus: string;
}

export function LeaveTimeline({ steps, currentStep, overallStatus }: LeaveTimelineProps) {
  if (!steps || steps.length === 0) {
    return (
      <div className="text-xs text-appText-muted dark:text-appText-darkMuted italic">
        Alur persetujuan belum diinisialisasi.
      </div>
    );
  }

  const sortedSteps = [...steps].sort((a, b) => a.step_number - b.step_number);

  return (
    <div className="space-y-3 py-1">
      {sortedSteps.map((step, idx) => {
        const isApproved = step.status === 'approved';
        const isRejected = step.status === 'rejected';
        const isCurrent = step.step_number === currentStep && overallStatus !== 'approved' && overallStatus !== 'rejected' && overallStatus !== 'cancelled';

        return (
          <div key={step.id || idx} className="relative flex items-start gap-3">
            {/* Step Icon */}
            <div className="flex flex-col items-center">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-medium nx-tabular transition-all ${
                  isApproved
                    ? 'bg-[var(--nx-success)] text-white'
                    : isRejected
                    ? 'bg-[var(--nx-danger)] text-white'
                    : isCurrent
                    ? 'bg-[var(--nx-gold-2)] text-white ring-4 ring-[var(--nx-gold)]/25'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : isRejected ? (
                  <XCircle className="w-4 h-4" />
                ) : isCurrent ? (
                  <Clock className="w-4 h-4" />
                ) : (
                  step.step_number
                )}
              </div>
              {idx < sortedSteps.length - 1 && (
                <div
                  className={`w-0.5 h-7 my-0.5 ${
                    isApproved
                      ? 'bg-[var(--nx-success)]/45'
                      : isRejected
                      ? 'bg-[var(--nx-danger)]/45'
                      : 'bg-[var(--nx-hairline-strong)]'
                  }`}
                />
              )}
            </div>

            {/* Step Content */}
            <div className="flex-1 pb-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-semibold text-[var(--nx-text)]">
                  {step.step_label}
                </h4>
                <span
                  className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full ${
                    isApproved
                      ? 'bg-[var(--nx-success-bg)] text-[var(--nx-success)]'
                      : isRejected
                      ? 'bg-[var(--nx-danger-bg)] text-[var(--nx-danger)]'
                      : isCurrent
                      ? 'bg-[var(--nx-warning-bg)] text-[var(--nx-warning)]'
                      : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
                  }`}
                >
                  {isApproved
                    ? 'Disetujui'
                    : isRejected
                    ? 'Ditolak'
                    : isCurrent
                    ? 'Menunggu Tindakan'
                    : 'Menunggu Giliran'}
                </span>
              </div>

              <div className="text-xs text-[var(--nx-text-2)] mt-0.5">
                <span>Peran: </span>
                <span className="font-medium text-[var(--nx-text)] capitalize">
                  {step.approver_role.replace(/_/g, ' ')}
                </span>
                {step.effective_approver && (
                  <span className="ms-1 text-[var(--nx-brand)]">
                    • Oleh: {step.effective_approver.full_name}
                  </span>
                )}
              </div>

              {step.action_date && (
                <div className="text-[11px] text-[var(--nx-text-3)] nx-tabular mt-0.5">
                  Waktu: {new Date(step.action_date).toLocaleString('id-ID')}
                </div>
              )}

              {/* Rejection / Approval Notes */}
              {step.notes && (
                <div
                  className={`mt-2 p-3 rounded-[16px] text-xs ${
                    isRejected
                      ? 'bg-[var(--nx-danger-bg)] text-[var(--nx-danger)]'
                      : 'bg-[var(--nx-field)] text-[var(--nx-text)]'
                  }`}
                >
                  <span className="font-semibold">{isRejected ? 'Alasan Penolakan: ' : 'Catatan: '}</span>
                  <span>{step.notes}</span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
