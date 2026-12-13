import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FastForward,
  GitBranch,
  Wallet,
} from 'lucide-react';
import type { ApprovalStepDef } from '../../utils/leaveWorkflowEngine';
import { NX_MOTION_SPRINGS, shouldReduceMotion } from '../../utils/motionEngine';

export interface LeaveApprovalFlowPreviewProps {
  approvalPreview: ApprovalStepDef[];
  applicantTierLabel: string;
  bypassedSelfRoles: Array<'kepala_unit' | 'kepala_divisi'>;
  leaveTypeName: string;
  duration: number;
  remainingAvailable: number;
  isUnifiedAnnualPool: boolean;
  requiresAttachment: boolean;
  hasAttachment: boolean;
  isDateStepReady: boolean;
  hasReason: boolean;
  isAr?: boolean;
  unitName?: string;
}

function getBypassRoleLabel(role: 'kepala_unit' | 'kepala_divisi', isAr: boolean): string {
  if (role === 'kepala_unit') {
    return isAr ? 'رئيس الوحدة' : 'Kepala Unit';
  }
  return isAr ? 'رئيس القسم' : 'Kepala Divisi';
}

function localizeStepLabel(step: ApprovalStepDef, isAr: boolean): string {
  if (!isAr) return step.step_label;
  switch (step.approver_role) {
    case 'kepala_unit':
      return 'موافقة رئيس الوحدة';
    case 'kepala_divisi':
      return 'موافقة رئيس القسم';
    case 'pimpinan_pesantren':
      return 'موافقة قيادة المعهد';
    case 'pembina_yayasan':
      return 'موافقة أمناء المؤسسة';
    case 'admin_hr':
    default:
      return 'التحقق وتسجيل الرصيد (الموارد البشرية)';
  }
}

function getPracticalStageDuty(params: {
  step: ApprovalStepDef;
  leaveTypeName: string;
  duration: number;
  unitName?: string;
  applicantTierLabel: string;
  isUnifiedAnnualPool: boolean;
  requiresAttachment: boolean;
  hasAttachment: boolean;
  isAr: boolean;
}): string {
  const {
    step,
    leaveTypeName,
    duration,
    unitName,
    applicantTierLabel,
    isUnifiedAnnualPool,
    requiresAttachment,
    hasAttachment,
    isAr,
  } = params;
  const safeDays = Math.max(0, duration);
  const unitText = step.target_unit_name || unitName || (isAr ? 'وحدة العمل' : 'unit kerja');
  const divText = step.target_division_name || (isAr ? 'القسم' : 'divisi terkait');
  const approverSuffix = step.approver_name ? ` (${step.approver_name})` : '';

  switch (step.approver_role) {
    case 'kepala_unit':
      return isAr
        ? `مراجعة التغطية التشغيلية في ${unitText}${approverSuffix} لمدة ${safeDays} يوم.`
        : `Verifikasi jadwal & pelimpahan tugas pada ${unitText}${approverSuffix} selama ${safeDays} hari.`;
    case 'kepala_divisi':
      return isAr
        ? `التنسيق على مستوى ${divText}${approverSuffix} لطلب ${leaveTypeName} (${safeDays} يوم).`
        : `Tinjauan SDM & unit di bawah ${divText}${approverSuffix} untuk ${leaveTypeName} (${safeDays} hari).`;
    case 'pimpinan_pesantren':
      return isAr
        ? `اعتماد قيادة الفرع لطلب ${applicantTierLabel} (${safeDays} يوم).`
        : `Persetujuan pimpinan cabang bagi ${applicantTierLabel} selama ${safeDays} hari.`;
    case 'pembina_yayasan':
      return isAr
        ? `اعتماد أمناء المؤسسة لطلب قيادة الفرع.`
        : `Otorisasi yayasan atas permohonan pimpinan cabang/pesantren.`;
    case 'admin_hr':
    default:
      if (isAr) {
        return requiresAttachment
          ? `فحص المرفق (${hasAttachment ? 'جاهز' : 'مطلوب'}) وتسجيل الرصيد النهائي.`
          : isUnifiedAnnualPool
            ? `التحقق النهائي وخصم ${safeDays} يوم من الرصيد السنوي.`
            : `التحقق النهائي وتسجيل ${leaveTypeName} دون المساس بالرصيد السنوي.`;
      }
      return requiresAttachment
        ? `Validasi lampiran wajib (${hasAttachment ? 'terlampir' : 'belum diunggah'}) & pencatatan akhir saldo.`
        : isUnifiedAnnualPool
          ? `Validasi akhir HR dan pencatatan potongan ${safeDays} hari kuota tahunan.`
          : `Validasi akhir HR & pencatatan ${leaveTypeName} tanpa memotong kuota tahunan.`;
  }
}

export function LeaveApprovalFlowPreview({
  approvalPreview,
  applicantTierLabel,
  bypassedSelfRoles,
  leaveTypeName,
  duration,
  remainingAvailable,
  isUnifiedAnnualPool,
  requiresAttachment,
  hasAttachment,
  isAr = false,
  unitName,
}: LeaveApprovalFlowPreviewProps) {
  const reduceMotion = shouldReduceMotion();
  const [selectedStepNumber, setSelectedStepNumber] = useState<number | null>(null);

  const selectedStep = useMemo(() => {
    if (selectedStepNumber === null) return null;
    return approvalPreview.find((s) => s.step_number === selectedStepNumber) || approvalPreview[0] || null;
  }, [approvalPreview, selectedStepNumber]);

  const safeDuration = Math.max(0, duration);
  const projectedRemaining = Math.max(0, remainingAvailable - safeDuration);

  const toggleStep = (stepNumber: number) => {
    setSelectedStepNumber((prev) => (prev === stepNumber ? null : stepNumber));
  };

  const toggleExpandSummary = () => {
    setSelectedStepNumber((prev) => (prev !== null ? null : approvalPreview[0]?.step_number ?? null));
  };

  const handleStepKeyDown = (e: React.KeyboardEvent<HTMLOListElement>) => {
    if (approvalPreview.length === 0) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const currentIdx = approvalPreview.findIndex((s) => s.step_number === selectedStep?.step_number);
    const moveForward = isAr ? e.key === 'ArrowLeft' : e.key === 'ArrowRight';
    if (currentIdx === -1) {
      setSelectedStepNumber(approvalPreview[0].step_number);
      return;
    }
    const nextIdx = moveForward
      ? Math.min(approvalPreview.length - 1, currentIdx + 1)
      : Math.max(0, currentIdx - 1);
    setSelectedStepNumber(approvalPreview[nextIdx].step_number);
  };

  return (
    <div
      data-testid="leave-approval-preview"
      className="rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] p-2.5 sm:p-3 space-y-2"
    >
      {/* Compact Header Strip */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <GitBranch className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase tracking-wider">
            {isAr ? 'مسار الموافقة المتوقع:' : 'Prakiraan Alur Persetujuan:'}
          </span>
          <span className="text-[10.5px] font-semibold text-[var(--nx-ink)] opacity-75">
            {isAr
              ? `${approvalPreview.length} مراحل • ${applicantTierLabel}`
              : `${approvalPreview.length} Tahap Wajib Berurutan • ${applicantTierLabel}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {safeDuration > 0 && (
            <span
              data-testid="leave-flow-quota-chip"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[10px] font-semibold text-[var(--nx-ink)] nx-tabular"
            >
              <Wallet className="w-2.5 h-2.5 opacity-75" aria-hidden="true" />
              <span>
                {isUnifiedAnnualPool
                  ? isAr
                    ? `-${safeDuration} ي سنوي`
                    : `-${safeDuration} Hr Tahunan`
                  : isAr
                    ? '0 خصم سنوي'
                    : '0 Potong Tahunan'}
              </span>
            </span>
          )}
          <button
            type="button"
            onClick={toggleExpandSummary}
            aria-expanded={Boolean(selectedStep)}
            aria-label={selectedStep ? 'Tutup rincian tahap' : 'Lihat rincian tahap'}
            className="min-h-[26px] px-2 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[10px] font-semibold text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center gap-0.5 cursor-pointer transition-colors"
          >
            <span>
              {selectedStep ? (isAr ? 'إغلاق' : 'Tutup') : isAr ? 'التفاصيل' : 'Rincian'}
            </span>
            {selectedStep ? (
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Zero-Scrollbar Wrapped Interactive Step Trail */}
      <ol
        role="tablist"
        aria-label={isAr ? 'مراحل الموافقة' : 'Tahapan Alur Persetujuan'}
        onKeyDown={handleStepKeyDown}
        className="flex items-center gap-1.5 flex-wrap"
      >
        {approvalPreview.map((step, idx) => {
          const isSelected = selectedStep?.step_number === step.step_number;
          const label = localizeStepLabel(step, isAr);

          return (
            <li key={step.step_number} className="inline-flex items-center gap-1">
              <motion.button
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`approval-node-step-${step.step_number}`}
                onClick={() => toggleStep(step.step_number)}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                transition={NX_MOTION_SPRINGS.snappyTap}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#064e3b] dark:bg-emerald-700 text-white border border-[#064e3b] dark:border-emerald-600'
                    : 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)]'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full text-[9.5px] font-bold inline-flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-[var(--nx-surface)] text-[var(--nx-ink)]'
                      : 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)]'
                  }`}
                >
                  {step.step_number}
                </span>
                <span>
                  {label}
                  {step.approver_name ? ` • ${step.approver_name}` : ''}
                </span>
              </motion.button>
              {idx < approvalPreview.length - 1 && (
                <ChevronRight
                  className="w-3 h-3 text-[var(--nx-ink)] opacity-45 rtl:rotate-180 shrink-0"
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>

      {/* Optional On-Click Practical Stage Detail Card */}
      <AnimatePresence mode="wait">
        {selectedStep && (
          <motion.div
            key={selectedStep.step_number}
            data-testid="leave-approval-step-detail"
            initial={reduceMotion ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -3 }}
            transition={reduceMotion ? { duration: 0 } : NX_MOTION_SPRINGS.routeTransition}
            className="rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] px-3 py-2.5 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[var(--nx-ink)]">
                {isAr
                  ? `المرحلة ${selectedStep.step_number}: ${localizeStepLabel(selectedStep, true)}`
                  : `Tahap ${selectedStep.step_number} dari ${approvalPreview.length}: ${selectedStep.step_label}`}
              </span>
              {selectedStep.approver_role === 'admin_hr' && (
                <span
                  data-testid="leave-quota-impact-ledger"
                  className="font-semibold text-[var(--nx-ink)] nx-tabular shrink-0"
                >
                  {isAr
                    ? `الرصيد: ${remainingAvailable} → ${projectedRemaining} ي`
                    : `Saldo: ${remainingAvailable} → ${projectedRemaining} Hari`}
                </span>
              )}
            </div>
            <p className="text-[11px] leading-snug text-[var(--nx-ink)] opacity-85">
              {getPracticalStageDuty({
                step: selectedStep,
                leaveTypeName,
                duration,
                unitName,
                applicantTierLabel,
                isUnifiedAnnualPool,
                requiresAttachment,
                hasAttachment,
                isAr,
              })}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Clean Summary / Bypass Footnote */}
      <div className="space-y-1">
        <p className="text-[10px] leading-snug text-[var(--nx-ink)] opacity-75">
          {isAr
            ? 'بالتسلسل من المرحلة 1 حتى التحقق النهائي من الموارد البشرية.'
            : isUnifiedAnnualPool
              ? 'Berurutan dari tahap 1 • kuota cuti tahunan dipotong saat tahap akhir Admin HR.'
              : 'Berurutan dari tahap 1 hingga Admin HR tanpa memotong kuota tahunan.'}
        </p>
        {bypassedSelfRoles.length > 0 && (
          <p
            data-testid="leave-auto-bypass-note"
            className="inline-flex items-start gap-1.5 text-[10px] font-semibold text-[var(--nx-ink)] opacity-90 leading-snug"
          >
            <FastForward className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {bypassedSelfRoles.includes('kepala_divisi')
                ? isAr
                  ? `تجاوز تلقائي لمرحلتي ${getBypassRoleLabel('kepala_unit', true)} و${getBypassRoleLabel('kepala_divisi', true)} (الصلاحية المشتركة).`
                  : 'Otomatis melewati/auto-approve tahap Kepala Unit & Kepala Divisi (pemohon merangkap peran pimpinan terkait).'
                : isAr
                  ? `تجاوز تلقائي لمرحلة ${getBypassRoleLabel('kepala_unit', true)} (الصلاحية المشتركة).`
                  : 'Otomatis melewati/auto-approve tahap Kepala Unit (pemohon merangkap Kepala Unit).'}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
