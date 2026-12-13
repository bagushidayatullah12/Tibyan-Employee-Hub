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
      <div className="text-xs text-[var(--nx-ink)] italic">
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
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)]'
                    : isRejected
                    ? 'border-2 border-[var(--nx-ink)] bg-[var(--nx-surface)] text-[var(--nx-ink)]'
                    : isCurrent
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] ring-4 ring-[var(--nx-hairline-strong)]'
                    : 'bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)]'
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
                    isApproved || isRejected
                      ? 'bg-[var(--nx-ink)]/45'
                      : 'bg-[var(--nx-hairline-strong)]'
                  }`}
                />
              )}
            </div>

            {/* Step Content */}
            <div className="flex-1 pb-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-semibold text-[var(--nx-ink)]">
                  {step.step_label}
                </h4>
                <span className="text-[11px] font-semibold px-0 py-0.5 bg-transparent text-[var(--nx-ink)]">
                  {isApproved
                    ? 'Disetujui'
                    : isRejected
                    ? 'Ditolak'
                    : isCurrent
                    ? 'Menunggu Tindakan'
                    : 'Menunggu Giliran'}
                </span>
              </div>

              <div className="text-xs text-[var(--nx-ink)] mt-0.5">
                <span>Peran: </span>
                <span className="font-medium text-[var(--nx-ink)] capitalize">
                  {step.approver_role.replace(/_/g, ' ')}
                </span>
                {step.effective_approver && (
                  <span className="ms-1 text-[var(--nx-ink)] font-medium">
                    • Oleh: {step.effective_approver.full_name}
                  </span>
                )}
              </div>

              {step.action_date && (
                <div className="text-[11px] text-[var(--nx-ink)] nx-tabular mt-0.5">
                  Waktu: {new Date(step.action_date).toLocaleString('id-ID')}
                </div>
              )}

              {/* Rejection / Approval Notes */}
              {step.notes && (
                <div
                  className={`mt-2 p-3 rounded-[16px] text-xs border text-[var(--nx-ink)] ${
                    isRejected
                      ? 'bg-[var(--nx-surface)] border-[var(--nx-hairline-strong)]'
                      : 'bg-[var(--nx-field)] border-[var(--nx-hairline)]'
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
