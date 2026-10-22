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
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold transition-all ${
                  isApproved
                    ? 'bg-feedback-success text-white shadow-sm shadow-feedback-success/30'
                    : isRejected
                    ? 'bg-feedback-danger text-white shadow-sm shadow-feedback-danger/30'
                    : isCurrent
                    ? 'bg-feedback-warning text-white ring-4 ring-feedback-warning/20 animate-pulse'
                    : 'bg-gray-100 dark:bg-surface-darkElevated text-appText-muted'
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
                      ? 'bg-feedback-success/50'
                      : isRejected
                      ? 'bg-feedback-danger/50'
                      : 'bg-gray-200 dark:bg-surface-darkElevated'
                  }`}
                />
              )}
            </div>

            {/* Step Content */}
            <div className="flex-1 pb-1">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-appText dark:text-appText-dark">
                  {step.step_label}
                </h4>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    isApproved
                      ? 'bg-feedback-success/10 text-feedback-success'
                      : isRejected
                      ? 'bg-feedback-danger/10 text-feedback-danger'
                      : isCurrent
                      ? 'bg-feedback-warning/10 text-feedback-warning'
                      : 'bg-gray-100 dark:bg-surface-darkElevated text-appText-muted'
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

              <div className="text-[11px] text-appText-muted dark:text-appText-darkMuted mt-0.5">
                <span>Peran: </span>
                <span className="font-medium text-appText dark:text-appText-dark capitalize">
                  {step.approver_role.replace(/_/g, ' ')}
                </span>
                {step.effective_approver && (
                  <span className="ml-1 text-primary">
                    • Oleh: {step.effective_approver.full_name}
                  </span>
                )}
              </div>

              {step.action_date && (
                <div className="text-[10px] text-appText-muted mt-0.5">
                  Waktu: {new Date(step.action_date).toLocaleString('id-ID')}
                </div>
              )}

              {/* Rejection / Approval Notes */}
              {step.notes && (
                <div
                  className={`mt-1.5 p-2 rounded-xl text-[11px] border ${
                    isRejected
                      ? 'bg-feedback-danger/10 border-feedback-danger/20 text-feedback-danger'
                      : 'bg-gray-50 dark:bg-surface-darkElevated/50 border-gray-200/50 text-appText dark:text-appText-dark'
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
