import { useRef } from 'react';
import { Calendar, CheckCircle2, X } from 'lucide-react';
import type { ApprovalStepDef } from '../../utils/leaveWorkflowEngine';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import { LeaveApprovalFlowPreview } from './LeaveApprovalFlowPreview';

export interface LeaveSubmittedFlowData {
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  duration: number;
  remainingAvailable: number;
  isUnifiedAnnualPool: boolean;
  requiresAttachment: boolean;
  hasAttachment: boolean;
  unitName?: string;
  approvalPreview: ApprovalStepDef[];
  applicantTierLabel: string;
  bypassedSelfRoles: Array<'kepala_unit' | 'kepala_divisi'>;
}

interface LeaveSubmittedFlowModalProps {
  data: LeaveSubmittedFlowData | null;
  isAr?: boolean;
  onClose: () => void;
}

export function LeaveSubmittedFlowModal({
  data,
  isAr = false,
  onClose,
}: LeaveSubmittedFlowModalProps) {
  const dialogContainerRef = useRef<HTMLDivElement>(null);
  const isOpen = Boolean(data);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogContainerRef,
  });

  if (!data) return null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-submitted-modal-title"
        data-testid="leave-submitted-flow-modal"
        className="fixed inset-0 z-[105] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
        onClick={onClose}
      >
        <div
          ref={dialogContainerRef}
          className="w-full max-w-md sm:max-w-lg rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[90dvh] flex flex-col animate-scaleIn"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div
            className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
            aria-hidden="true"
          />

          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between gap-3 shrink-0 bg-[var(--nx-surface)]">
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h2
                  id="leave-submitted-modal-title"
                  className="text-lg font-medium text-[var(--nx-ink)] truncate"
                >
                  {isAr ? 'تم إرسال طلبك بنجاح!' : 'Pengajuan Berhasil Terkirim!'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)] opacity-75 mt-0.5 truncate">
                  {isAr
                    ? 'فيما يلي مسار الموافقة المتوقع لطلبك.'
                    : 'Permohonan telah masuk ke antrean persetujuan berjenjang.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Tutup'}
              className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
            {/* Concise Submitted Receipt Strip */}
            <div className="rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <Calendar className="w-4 h-4 text-[var(--nx-ink)] opacity-75 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--nx-ink)] truncate">
                    {data.leaveTypeName}
                  </p>
                  <p className="text-[11px] text-[var(--nx-ink)] opacity-75 nx-tabular">
                    {data.startDate} {isAr ? 'إلى' : 's.d.'} {data.endDate}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] nx-tabular shrink-0">
                {data.duration} {isAr ? 'يوم' : 'Hari'}
              </span>
            </div>

            {/* Interactive Prakiraan Alur Persetujuan in Dedicated Post-Submit Modal */}
            <LeaveApprovalFlowPreview
              approvalPreview={data.approvalPreview}
              applicantTierLabel={data.applicantTierLabel}
              bypassedSelfRoles={data.bypassedSelfRoles}
              leaveTypeName={data.leaveTypeName}
              duration={data.duration}
              remainingAvailable={data.remainingAvailable}
              isUnifiedAnnualPool={data.isUnifiedAnnualPool}
              requiresAttachment={data.requiresAttachment}
              hasAttachment={data.hasAttachment}
              isDateStepReady={true}
              hasReason={true}
              isAr={isAr}
              unitName={data.unitName}
            />
          </div>

          {/* Footer Action */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] flex items-center justify-end shrink-0">
            <button
              type="button"
              data-testid="close-leave-submitted-modal-btn"
              onClick={onClose}
              className="h-11 px-6 rounded-full text-[13px] font-medium bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 cursor-pointer transition-opacity"
            >
              {isAr ? 'حسناً' : 'Selesai'}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
