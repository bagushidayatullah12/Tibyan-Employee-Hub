import { useState, useRef } from 'react';
import {
  ShieldCheck,
  XCircle,
  X,
  AlertCircle,
  FileText,
  Calendar,
  Clock,
  Lock,
  CheckCircle2,
} from 'lucide-react';
import type { LeaveRequest } from '../../types/leave';
import {
  leaveService,
  doesApproverMatchApplicantOrgScope,
} from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { sanitizeUrl } from '../../utils/security';
import { validateSequentialStepTransition } from '../../utils/leaveWorkflowEngine';
import { isSameEmployeeIdentifier } from '../../utils/notificationEngine';
import { getDeterministicEmployeeUuid } from '../../utils/uuid';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

interface ApprovalActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  request: LeaveRequest | null;
  isDelegatedCurrentStep?: boolean;
}

export function ApprovalActionModal({
  isOpen,
  onClose,
  onSuccess,
  request,
  isDelegatedCurrentStep = false,
}: ApprovalActionModalProps) {
  const { profile, roles, assignedRoles, activeRoleCode } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [mode, setMode] = useState<'view' | 'reject'>('view');
  const [rejectionReason, setRejectionReason] = useState('');
  const [approvalNotes, setApprovalNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen: Boolean(isOpen && request),
    onClose,
    containerRef: dialogCardRef,
  });

  if (!isOpen || !request) return null;

  const sortedSteps = [...(request.approval_instance?.steps || [])].sort(
    (a, b) => a.step_number - b.step_number
  );
  const currentStepNum = request.approval_instance?.current_step || 1;
  const currentStep = sortedSteps.find((s) => s.step_number === currentStepNum);
  const totalSteps = Math.max(
    request.approval_instance?.total_steps || 0,
    sortedSteps.length
  );

  const lensSource = roles && roles.length > 0 ? roles : assignedRoles || [];
  const actorRoleCodes = Array.from(
    new Set(
      lensSource
        .map((r) => (r?.role_code ? String(r.role_code).toLowerCase() : ''))
        .filter((rc): rc is string => rc.length > 0)
    )
  );

  const stepValidation =
    sortedSteps.length > 0
      ? validateSequentialStepTransition(
          sortedSteps,
          currentStepNum,
          actorRoleCodes.length > 0 ? actorRoleCodes : undefined,
          { isDelegatedToActor: isDelegatedCurrentStep }
        )
      : { valid: true };

  const isFinalStep = totalSteps > 0 && currentStepNum >= totalSteps;
  const allPreviousApproved = sortedSteps
    .filter((s) => s.step_number < currentStepNum)
    .every((s) => s.status === 'approved');
  const isAllowedFinalHrSelfRecord =
    currentStep?.approver_role === 'admin_hr' && isFinalStep && allPreviousApproved;

  const profileEmpDet = profile?.employee_id
    ? getDeterministicEmployeeUuid(profile.employee_id)
    : '';
  const reqEmpDet = request.employee_id
    ? getDeterministicEmployeeUuid(request.employee_id)
    : '';
  const isSelfRequest = Boolean(
    profile?.employee_id &&
      request.employee_id &&
      (profile.employee_id === request.employee_id ||
        isSameEmployeeIdentifier(profile.employee_id, request.employee_id) ||
        (profileEmpDet && reqEmpDet && profileEmpDet === reqEmpDet))
  );
  const isBlockedSelfApproval = isSelfRequest && !isAllowedFinalHrSelfRecord;

  const scopeCheck =
    currentStep && typeof doesApproverMatchApplicantOrgScope === 'function'
      ? doesApproverMatchApplicantOrgScope(request, currentStep.approver_role, {
          employeeId: profile?.employee_id || undefined,
          profileId: profile?.id,
          fullName: profile?.full_name,
          email: profile?.email,
          roles: actorRoleCodes,
          activeRoleCode,
          isDelegated: isDelegatedCurrentStep,
        })
      : { allowed: true, reason: undefined as string | undefined };

  const actionLockReason = isBlockedSelfApproval
    ? 'Tidak diperbolehkan menyetujui atau menolak pengajuan cuti milik sendiri sebelum seluruh persetujuan atasan selesai.'
    : !stepValidation.valid
      ? stepValidation.error ||
        'Alur persetujuan berjenjang belum sampai pada giliran wewenang Anda.'
      : !scopeCheck.allowed
        ? scopeCheck.reason ||
          'Permohonan cuti ini berasal dari unit atau divisi di luar wewenang Anda.'
        : null;

  const isActionDisabled = isProcessing || Boolean(actionLockReason);

  const handleApprove = async () => {
    if (!profile?.id || actionLockReason) return;
    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await leaveService.processApprovalStep({
        request_id: request.id,
        action: 'approve',
        actor_profile_id: profile.id,
        actor_roles: actorRoleCodes.length > 0 ? actorRoleCodes : undefined,
        notes: approvalNotes.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyetujui pengajuan cuti.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!profile?.id || actionLockReason || isSelfRequest) return;
    if (!rejectionReason.trim()) {
      setErrorMsg('Alasan penolakan pengajuan cuti wajib diisi.');
      return;
    }
    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await leaveService.processApprovalStep({
        request_id: request.id,
        action: 'reject',
        actor_profile_id: profile.id,
        actor_roles: actorRoleCodes.length > 0 ? actorRoleCodes : undefined,
        notes: rejectionReason.trim(),
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menolak pengajuan cuti.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={onClose}
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="w-full max-w-lg bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col my-auto animate-in fade-in zoom-in-95 duration-200 focus:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--nx-hairline)] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-medium text-[var(--nx-ink)] truncate">
                  {isAr ? 'مراجعة طلب الإجازة' : 'Tinjau Permohonan Cuti'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)] truncate">
                  Tahap: {currentStep?.step_label || 'Persetujuan'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {errorMsg && (
              <div className="p-3.5 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {actionLockReason && (
              <div
                data-testid="sequential-lock-banner"
                className="p-3.5 rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5 text-xs"
              >
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {isAr
                      ? 'بانتظار إتمام المراحل السابقة'
                      : 'Tahap Persetujuan Berjenjang Terkunci'}
                  </div>
                  <p className="text-[11px] leading-relaxed">{actionLockReason}</p>
                </div>
              </div>
            )}

            {sortedSteps.length > 0 && (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--nx-ink)]">
                  {isAr ? 'تسلسل الموافقات المتدرج' : 'Alur Persetujuan Berjenjang'}
                </div>
                <div className="space-y-1.5">
                  {sortedSteps.map((s) => {
                    const isDone = s.status === 'approved';
                    const isCurr = s.step_number === currentStepNum && s.status === 'pending';
                    return (
                      <div
                        key={s.id || s.step_number}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isDone ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                          ) : isCurr ? (
                            <Clock className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-60 shrink-0" />
                          )}
                          <span className="truncate text-[var(--nx-ink)] font-medium">
                            {s.step_number}. {s.step_label}
                            {s.approver_name ? ` (${s.approver_name})` : ''}
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold text-[var(--nx-ink)] shrink-0">
                          {isDone
                            ? 'Disetujui'
                            : s.status === 'rejected'
                              ? 'Ditolak'
                              : isCurr
                                ? 'Giliran Saat Ini'
                                : 'Menunggu'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Request Details */}
            <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-[var(--nx-ink)] uppercase tracking-wider">
                    {request.leave_type?.name || 'Cuti'}
                  </span>
                  <h3 className="text-sm font-semibold text-[var(--nx-ink)]">
                    {request.employee?.full_name}
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                    NIP: {request.employee?.employee_code || '-'}
                  </p>
                  {(request.employee?.unit_name || request.employee?.division_name) && (
                    <p className="text-[11px] text-[var(--nx-ink)] opacity-75">
                      {[request.employee?.unit_name, request.employee?.division_name]
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  )}
                </div>
                <span className="text-xs font-semibold text-[var(--nx-ink)] nx-tabular shrink-0">
                  {request.duration_days} Hari
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-[var(--nx-ink)] pt-2 border-t border-[var(--nx-hairline)]">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                  <span className="nx-tabular">
                    {new Date(request.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                    {new Date(request.end_date).toLocaleDateString('id-ID')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                  <span className="nx-tabular">Diajukan: {new Date(request.created_at).toLocaleDateString('id-ID')}</span>
                </div>
              </div>

              <div className="text-xs pt-1">
                <span className="font-semibold text-[var(--nx-ink)]">Alasan: </span>
                <span className="text-[var(--nx-ink)]">{request.reason}</span>
              </div>

              {sanitizeUrl(request.attachment_url) && (
                <div className="text-xs pt-1 flex items-center gap-1.5 text-[var(--nx-ink)] font-medium">
                  <FileText className="w-3.5 h-3.5" />
                  <a
                    href={sanitizeUrl(request.attachment_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    Lihat Lampiran Dokumen Bukti
                  </a>
                </div>
              )}
            </div>

            {mode === 'reject' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleReject();
                }}
                className="space-y-3"
              >
                <label className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                  <XCircle className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>{isAr ? 'سبب الرفض' : 'Alasan Penolakan Permohonan'}</span>
                  <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Jelaskan alasan mengapa permohonan cuti tidak dapat disetujui (misal: jadwal ujian santri, personel piket tidak mencukupi)..."
                  className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
                  required
                />
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setMode('view')}
                    className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer"
                  >
                    {isAr ? 'رجوع' : 'Kembali'}
                  </button>
                  <button
                    type="submit"
                    disabled={isActionDisabled || isSelfRequest || !rejectionReason.trim()}
                    className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    {isProcessing ? 'Memproses...' : 'Konfirmasi Penolakan'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                    {isAr ? 'ملاحظات الموافقة (اختياري)' : 'Catatan Persetujuan (Opsional)'}
                  </label>
                  <input
                    type="text"
                    value={approvalNotes}
                    onChange={(e) => setApprovalNotes(e.target.value)}
                    disabled={Boolean(actionLockReason)}
                    placeholder="Contoh: Disetujui, harap koordinasi tugas badal mengajar dengan ustadz pengganti."
                    className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)] disabled:opacity-50"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-[var(--nx-hairline)]">
                  <button
                    type="button"
                    onClick={() => setMode('reject')}
                    disabled={isActionDisabled || isSelfRequest}
                    className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{isAr ? 'رفض' : 'Tolak Permohonan'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApprove}
                    disabled={isActionDisabled}
                    className="px-5 py-2 rounded-full text-xs font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {isProcessing
                        ? 'Menyimpan...'
                        : currentStep?.approver_role === 'admin_hr' && isFinalStep
                          ? 'Setujui & Catat Kuota'
                          : 'Setujui Permohonan'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
