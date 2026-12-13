// [Prinsip: 07. User Flow] & [Prinsip: 09. Pain Point] - Alur pengajuan cuti terpandu dengan auto-save draf lokal, validasi real-time, dan pelacakan langkah.
import { useState, useMemo, useEffect, useRef } from 'react';
import { Calendar, X, AlertCircle, Clock, FileText, Info, Upload, RotateCcw } from 'lucide-react';
import {
  LeaveSubmittedFlowModal,
  type LeaveSubmittedFlowData,
} from './LeaveSubmittedFlowModal';
import type { LeaveType, LeaveBalance } from '../../types/leave';
import {
  calculateLeaveDuration,
  validateRetroactiveLeave,
  resolveApprovalChain,
  getBypassedSelfRolesForApplicant,
} from '../../utils/leaveWorkflowEngine';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { NativeSelect } from '../ui/NativeSelect';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import { useFormAutoSave } from '../../hooks/useFormAutoSave';
import { uxTelemetryService } from '../../services/uxTelemetryService';
import { FieldValidationHint, StepperTimeline, triggerPostActionSurvey } from '../ux';

interface LeaveRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  leaveTypes: LeaveType[];
  balances: LeaveBalance[];
  unitName?: string;
  annualLeaveEntitlement?: number;
  annualLeaveAvailable?: number;
  employeeId?: string;
}

export function LeaveRequestModal({
  isOpen,
  onClose,
  onSuccess,
  leaveTypes = [],
  balances = [],
  unitName,
  annualLeaveEntitlement,
  annualLeaveAvailable,
  employeeId,
}: LeaveRequestModalProps) {
  const { profile, activeInstitution, roles, assignedRoles } = useAuthStore();
  const effectiveEmployeeId = employeeId || profile?.employee_id;
  const actorRoleCodes = useMemo(
    () =>
      Array.from(
        new Set(
          [...(assignedRoles || []), ...(roles || [])]
            .map((r) => (r?.role_code ? String(r.role_code).toLowerCase() : ''))
            .filter((rc): rc is string => rc.length > 0)
        )
      ),
    [assignedRoles, roles]
  );
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [hierarchyTick, setHierarchyTick] = useState(0);
  const [liveApplicantRoles, setLiveApplicantRoles] = useState<string[]>([]);
  const [selectedTypeId, setSelectedTypeId] = useState(leaveTypes[0]?.id || '');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [reason, setReason] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileUploadError, setFileUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<LeaveSubmittedFlowData | null>(null);
  const [reasonTouched, setReasonTouched] = useState(false);
  const [qualitativeOpen, setQualitativeOpen] = useState(false);
  const [qualitativeIssue, setQualitativeIssue] = useState('');
  const [qualitativeSent, setQualitativeSent] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogContainerRef = useRef<HTMLDivElement>(null);
  const prevIsOpenRef = useRef(isOpen);

  const showFormModal = isOpen && !submittedReceipt;

  interface LeaveDraftPayload {
    selectedTypeId: string;
    startDate: string;
    endDate: string;
    reason: string;
    attachmentUrl: string;
  }

  // [Prinsip: 09. Pain Point] - Auto-save draf lokal saat pengisian agar isian cuti aman jika browser dimuat ulang
  const draftState = useMemo<LeaveDraftPayload>(
    () => ({ selectedTypeId, startDate, endDate, reason, attachmentUrl }),
    [selectedTypeId, startDate, endDate, reason, attachmentUrl]
  );

  const isDraftDirty = Boolean(reason.trim() || attachmentUrl.trim());
  const {
    hasSavedDraft,
    lastAutoSavedAt,
    restoreDraft,
    dismissDraftPrompt,
    clearDraft,
  } = useFormAutoSave<LeaveDraftPayload>({
    storageKey: `tibyan_draft_leave_${effectiveEmployeeId || 'anon'}`,
    data: draftState,
    step: reason.trim() ? 'review' : 'dates',
    enabled: showFormModal,
    isDirty: isDraftDirty,
  });

  useEffect(() => {
    if (!showFormModal) return;
    uxTelemetryService.startTaskTimer('leave_request_flow');
    uxTelemetryService.recordFunnelStep('leave_request_flow', 'open_modal', 0);
  }, [showFormModal]);

  // Sync selectedTypeId with available leaveTypes when modal opens or types update
  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;

    if (isOpen && !wasOpen) {
      setSubmittedReceipt(null);
    }

    if (isOpen) {
      if (!selectedTypeId || !leaveTypes.some((t) => t.id === selectedTypeId)) {
        if (leaveTypes.length > 0) {
          setSelectedTypeId(leaveTypes[0].id);
        }
      }
      setErrorMsg(null);
      setFileUploadError(null);
    }
  }, [isOpen, leaveTypes, selectedTypeId]);

  const currentType = leaveTypes.find((t) => t.id === selectedTypeId) || leaveTypes[0];
  const currentBalance = balances.find((b) => b.leave_type_id === currentType?.id);
  const duration = calculateLeaveDuration(startDate, endDate);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    let cancelled = false;

    const handleHierarchyRefresh = () => setHierarchyTick((n) => n + 1);
    window.addEventListener('tibyan:employees-updated', handleHierarchyRefresh);
    window.addEventListener('tibyan:organization-updated', handleHierarchyRefresh);
    window.addEventListener('tibyan:org-divisions-updated', handleHierarchyRefresh);
    window.addEventListener('tibyan:users-updated', handleHierarchyRefresh);

    if (effectiveEmployeeId && typeof leaveService.fetchLiveApplicantRoles === 'function') {
      leaveService
        .fetchLiveApplicantRoles(effectiveEmployeeId, profile?.email, profile?.full_name)
        .then((codes) => {
          if (!cancelled && Array.isArray(codes) && codes.length > 0) {
            setLiveApplicantRoles(codes);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener('tibyan:employees-updated', handleHierarchyRefresh);
      window.removeEventListener('tibyan:organization-updated', handleHierarchyRefresh);
      window.removeEventListener('tibyan:org-divisions-updated', handleHierarchyRefresh);
      window.removeEventListener('tibyan:users-updated', handleHierarchyRefresh);
    };
  }, [isOpen, effectiveEmployeeId, profile?.email, profile?.full_name]);

  // Dynamic preview of hierarchical approval chain (unconditional hook execution)
  const { approvalPreview, applicantTierLabel, bypassedSelfRoles, resolvedUnitName } = useMemo(() => {
    void hierarchyTick;
    if (!currentType) {
      return {
        approvalPreview: [],
        applicantTierLabel: 'Staff / Pegawai',
        bypassedSelfRoles: [] as Array<'kepala_unit' | 'kepala_divisi'>,
        resolvedUnitName: unitName,
      };
    }
    const mergedExplicitRoles = Array.from(new Set([...actorRoleCodes, ...liveApplicantRoles]));
    const hierarchy = leaveService.resolveApplicantHierarchy(
      effectiveEmployeeId || '',
      mergedExplicitRoles.length > 0 ? mergedExplicitRoles : undefined,
      undefined,
      profile?.full_name
    );
    const tierLabel = hierarchy.applicantIsBranchHead
      ? 'Pimpinan Pesantren'
      : hierarchy.applicantIsAdminHR && hierarchy.applicantIsDivisionHead
        ? 'Admin HR (Kepala Divisi)'
        : hierarchy.applicantIsAdminHR && hierarchy.applicantIsUnitHead
          ? 'Admin HR (Kepala Unit)'
          : hierarchy.applicantIsAdminHR
            ? 'Admin HR'
            : hierarchy.applicantIsDivisionHead
              ? 'Kepala Divisi'
              : hierarchy.applicantIsUnitHead
                ? 'Kepala Unit'
                : 'Staff / Pegawai';

    const chainInput = {
      applicantPositionCode: hierarchy.applicantPositionCode,
      applicantRoleCode: hierarchy.applicantRoleCode,
      applicantRoles: hierarchy.applicantRoles,
      applicantIsUnitHead: hierarchy.applicantIsUnitHead,
      applicantIsDivisionHead: hierarchy.applicantIsDivisionHead,
      applicantIsBranchHead: hierarchy.applicantIsBranchHead,
      applicantIsAdminHR: hierarchy.applicantIsAdminHR,
      unitId: hierarchy.unitId,
      unitName: hierarchy.unitName || unitName,
      unitHeadName: hierarchy.unitHeadName,
      unitHeadEmployeeId: hierarchy.unitHeadEmployeeId,
      divisionId: hierarchy.divisionId,
      divisionName: hierarchy.divisionName,
      divisionHeadName: hierarchy.divisionHeadName,
      divisionHeadEmployeeId: hierarchy.divisionHeadEmployeeId,
    };

    const bypassed = getBypassedSelfRolesForApplicant(chainInput);
    const steps = resolveApprovalChain({
      ...chainInput,
      durationDays: duration || 1,
      leaveTypeCode: currentType.code,
      requiresAttachment: currentType.requires_attachment,
    });
    return {
      approvalPreview: steps,
      applicantTierLabel: tierLabel,
      bypassedSelfRoles: bypassed,
      resolvedUnitName: unitName || hierarchy.unitName,
    };
  }, [
    currentType,
    duration,
    effectiveEmployeeId,
    actorRoleCodes,
    liveApplicantRoles,
    profile?.full_name,
    hierarchyTick,
    unitName,
  ]);

  const isUnifiedAnnualPool = [
    'cuti_tahunan',
    'izin_sakit',
    'cuti_sakit_jangka_pendek',
    'izin_keperluan_mendesak',
  ].includes(currentType?.code || '');

  const remainingAvailable =
    isUnifiedAnnualPool && annualLeaveAvailable !== undefined
      ? annualLeaveAvailable
      : currentBalance
      ? currentBalance.entitlement - currentBalance.used - currentBalance.pending
      : currentType?.default_quota || 12;

  const resetFormFields = () => {
    setErrorMsg(null);
    setReason('');
    setReasonTouched(false);
    setQualitativeOpen(false);
    setQualitativeIssue('');
    setQualitativeSent(false);
    setAttachmentUrl('');
    setSelectedFile(null);
    setFileUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    uxTelemetryService.recordFunnelDropOff(
      'leave_request_flow',
      reason.trim() ? 'pre_submit' : 'form_entry',
      reason.trim() ? 1 : 0,
      qualitativeIssue.trim() || undefined
    );
    resetFormFields();
    onClose();
  };

  useDialogAccessibility({
    isOpen: showFormModal,
    onClose: handleClose,
    containerRef: dialogContainerRef,
  });

  const handleRestoreDraft = () => {
    const recovered = restoreDraft();
    if (!recovered?.data) return;
    if (recovered.data.selectedTypeId) setSelectedTypeId(recovered.data.selectedTypeId);
    if (recovered.data.startDate) setStartDate(recovered.data.startDate);
    if (recovered.data.endDate) setEndDate(recovered.data.endDate);
    if (recovered.data.reason) setReason(recovered.data.reason);
    if (recovered.data.attachmentUrl) setAttachmentUrl(recovered.data.attachmentUrl);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const extMatch = file.name.match(/\.[^.]+$/);
    const ext = extMatch ? extMatch[0].toLowerCase() : '';
    const isPdf = ext === '.pdf' || file.type === 'application/pdf';
    const isJpg =
      ext === '.jpg' ||
      ext === '.jpeg' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/pjpeg';

    if (!isPdf && !isJpg) {
      setFileUploadError(
        isAr
          ? 'صيغة الملف غير مدعومة. يرجى رفع ملف بصيغة PDF أو JPG/JPEG.'
          : 'Format file tidak didukung. Harap unggah berkas bertipe PDF atau JPG/JPEG.'
      );
      e.target.value = '';
      return;
    }

    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      setFileUploadError(
        isAr
          ? `حجم الملف يتجاوز الحد المسموح به 5 ميغابايت (${sizeMb} ميغابايت).`
          : `Ukuran file melebihi batas 5 MB (ukuran file Anda: ${sizeMb} MB).`
      );
      e.target.value = '';
      return;
    }

    setFileUploadError(null);
    setSelectedFile(file);
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setFileUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Safe early exit for closed modals - strictly placed after all React hooks
  if (!isOpen && !submittedReceipt) return null;

  const isDateStepReady = Boolean(currentType?.id) && duration > 0 && duration <= remainingAvailable;
  const attachmentOk =
    !currentType?.requires_attachment || Boolean(selectedFile || attachmentUrl.trim());
  const isDetailsReady = isDateStepReady && Boolean(reason.trim()) && attachmentOk;
  const journeyStepIndex = isDetailsReady ? 2 : isDateStepReady ? 1 : 0;

  const dateRangeInlineError =
    duration <= 0
      ? isAr
        ? 'تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية.'
        : 'Tanggal selesai harus sama atau lebih besar dari tanggal mulai.'
      : duration > remainingAvailable
      ? isAr
        ? `المدة (${duration} يوم) تتجاوز الرصيد المتاح (${remainingAvailable} يوم).`
        : `Durasi (${duration} hari) melebihi sisa kuota tersedia (${remainingAvailable} hari).`
      : null;

  const reasonInlineError =
    reasonTouched && !reason.trim()
      ? isAr
        ? 'يرجى كتابة سبب واضح لطلب الإجازة.'
        : 'Tuliskan alasan singkat agar atasan dapat meninjau permohonan dengan cepat.'
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveEmployeeId) {
      setErrorMsg('ID Pegawai tidak ditemukan pada sesi login Anda.');
      return;
    }
    if (duration <= 0) {
      setErrorMsg('Tanggal berakhir cuti tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Alasan pengajuan cuti/izin wajib diisi.');
      return;
    }

    // Retroactive validation
    const retroVal = validateRetroactiveLeave(
      startDate,
      currentType?.allows_retroactive || false,
      currentType?.max_retroactive_days || 0
    );
    if (!retroVal.valid) {
      setErrorMsg(retroVal.error || 'Pengajuan tanggal lampau tidak diizinkan.');
      return;
    }

    // Attachment check: required if leave type demands it (e.g. Cuti Sakit Berkepanjangan)
    const hasAttachment = Boolean(selectedFile || attachmentUrl.trim());
    if (currentType?.requires_attachment && !hasAttachment) {
      setErrorMsg(
        isAr
          ? `نوع الإجازة ${currentType.name} يتطلب إرفاق وثيقة إثبات (بصيغة PDF أو JPG).`
          : `Jenis cuti ${currentType.name} mewajibkan lampiran bukti dokumen berformat PDF atau JPG (surat dokter / keterangan).`
      );
      return;
    }

    // Balance check (memotong cuti tahunan jika cuti tahunan, sakit, atau mendadak)
    if (duration > remainingAvailable) {
      setErrorMsg(
        isUnifiedAnnualPool
          ? `Saldo Cuti Tahunan tidak mencukupi (cuti sakit & mendadak memotong kuota cuti tahunan unit ${unitName || 'pegawai'}). Kuota tersedia: ${remainingAvailable} hari, diajukan: ${duration} hari.`
          : `Saldo cuti tidak mencukupi. Kuota tersedia: ${remainingAvailable} hari, diajukan: ${duration} hari.`
      );
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      let finalAttachmentUrl = attachmentUrl.trim() || undefined;

      // Upload file if selected
      if (selectedFile) {
        setIsUploading(true);
        const uploadRes = await leaveService.uploadLeaveAttachment(
          selectedFile,
          effectiveEmployeeId,
          activeInstitution?.id
        );
        finalAttachmentUrl = uploadRes.url;
        setIsUploading(false);
      }

      await leaveService.createLeaveRequest(
        {
          employee_id: effectiveEmployeeId,
          institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
          leave_type_id: currentType.id,
          start_date: startDate,
          end_date: endDate,
          reason: reason.trim(),
          attachment_url: finalAttachmentUrl,
        },
        profile?.id
      );

      const receiptSnapshot: LeaveSubmittedFlowData = {
        leaveTypeName: currentType.name,
        startDate,
        endDate,
        duration,
        remainingAvailable,
        isUnifiedAnnualPool,
        requiresAttachment: Boolean(currentType.requires_attachment),
        hasAttachment: Boolean(finalAttachmentUrl),
        unitName: resolvedUnitName,
        approvalPreview,
        applicantTierLabel,
        bypassedSelfRoles,
      };

      clearDraft();
      uxTelemetryService.completeTaskTimer('leave_request_flow', 'submitted');
      triggerPostActionSurvey('leave_request');
      resetFormFields();
      setSubmittedReceipt(receiptSnapshot);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirimkan pengajuan cuti.');
    } finally {
      setIsSubmitting(false);
      setIsUploading(false);
    }
  };

  return (
    <>
      {showFormModal && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-modal-title"
            className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
            onClick={handleClose}
          >
            <div
              ref={dialogContainerRef}
              className="w-full max-w-md sm:max-w-lg rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col animate-scaleIn"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Mobile Sheet Handle Pill */}
              <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

              {/* Header */}
              <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between gap-3 shrink-0 bg-[var(--nx-surface)]">
                <div className="flex items-center gap-3 min-w-0">
                  <Calendar className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                  <div className="min-w-0">
                    <h2
                      id="leave-modal-title"
                      className="text-lg font-medium text-[var(--nx-ink)] truncate"
                    >
                      {isAr ? 'تقديم طلب إجازة' : 'Ajukan Permohonan Izin / Cuti'}
                    </h2>
                    <p className="text-xs text-[var(--nx-ink)] mt-0.5 truncate">
                      {isAr ? 'سير العمل التلقائي ومتابعة الرصيد' : 'Alur persetujuan bertingkat sesuai hierarki organisasi'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label={isAr ? 'إغلاق' : 'Tutup'}
                  className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 overflow-hidden">
              {/* Scrollable Form Body */}
              <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
                {/* [Prinsip: 20. Journey Map] - Garis waktu progres pengisian secara real-time */}
                <StepperTimeline
                  currentStepIndex={journeyStepIndex}
                  steps={[
                    { id: 'type-date', label: isAr ? 'النوع والتاريخ' : 'Jenis & Tanggal' },
                    { id: 'reason-doc', label: isAr ? 'السبب والمرفق' : 'Alasan & Bukti' },
                    { id: 'review', label: isAr ? 'المراجعة والإرسال' : 'Siap Kirim' },
                  ]}
                />

                {/* [Prinsip: 09. Pain Point] - Pemulihan draf lokal otomatis agar isian sebelumnya tidak hilang */}
                {hasSavedDraft && (
                  <div
                    role="status"
                    data-testid="leave-draft-recovery-banner"
                    className="p-3.5 rounded-[18px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--nx-ink)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="font-medium">
                        {isAr ? 'تم العثور على مسودة سابقة غير مكتملة.' : 'Draf pengajuan sebelumnya ditemukan.'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleRestoreDraft}
                        className="min-h-[36px] px-3 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold cursor-pointer"
                      >
                        {isAr ? 'استعادة' : 'Pulihkan Draf'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          dismissDraftPrompt();
                          clearDraft();
                        }}
                        className="min-h-[36px] px-2.5 rounded-full border border-[var(--nx-hairline)] text-xs font-medium cursor-pointer"
                      >
                        {isAr ? 'تجاهل' : 'Abaikan'}
                      </button>
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5 text-xs"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Leave Type Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-[13px] font-medium text-[var(--nx-ink)]">
                      {isAr ? 'نوع الإجازة' : 'Jenis Izin / Cuti'} <span className="text-[var(--nx-ink)]">*</span>
                    </label>
                    <span className="text-xs font-medium text-[var(--nx-ink)] nx-tabular">
                      Sisa Kuota: {remainingAvailable} Hari
                      {currentType?.code === 'cuti_sakit_berkepanjangan' ? ' (3 Bulan)' : ''}
                      {currentType?.code === 'cuti_melahirkan' ? ' (1 Bulan)' : ''}
                    </span>
                  </div>
                  <NativeSelect
                    value={selectedTypeId}
                    onChange={(e) => setSelectedTypeId(e.target.value)}
                    fullWidth
                    triggerClassName="bg-[var(--nx-field)] border-0 rounded-[20px] min-h-[48px] text-xs"
                  >
                    {leaveTypes.map((t) => {
                      const hasWajib = t.name.toLowerCase().includes('wajib lampiran');
                      const label = t.requires_attachment && !hasWajib ? `${t.name} (Wajib Lampiran)` : t.name;
                      return (
                        <option key={t.id} value={t.id}>
                          {label}
                        </option>
                      );
                    })}
                  </NativeSelect>
                  {isUnifiedAnnualPool && currentType?.code !== 'cuti_tahunan' && (
                    <p className="text-xs font-normal text-[var(--nx-ink)] bg-[var(--nx-field)] p-3 rounded-[16px] flex items-start gap-2">
                      <Info className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                      <span>Pengajuan {currentType?.name} memotong kuota Cuti Tahunan Anda (Unit {unitName || 'Pegawai'}: {annualLeaveEntitlement || 12} hari/tahun).</span>
                    </p>
                  )}
                  {!isUnifiedAnnualPool && currentType?.code !== 'cuti_tahunan' && (
                    <p className="text-xs font-normal text-[var(--nx-ink)] bg-[var(--nx-field)] p-3 rounded-[16px] flex items-start gap-2">
                      <Info className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                      <span>Pengajuan {currentType?.name} berada <strong>di luar jatah cuti tahunan</strong> (kuota tersendiri: {remainingAvailable} hari).</span>
                    </p>
                  )}
                  {currentType?.description && (
                    <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                      {currentType.description}
                    </p>
                  )}
                </div>

                {/* Date Picker 2-Col Tiles */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                    <label htmlFor="leave-start-date" className="text-xs font-medium text-[var(--nx-ink)] block">
                      {isAr ? 'من تاريخ' : 'Mulai Tanggal'} <span className="text-[var(--nx-ink)]">*</span>
                    </label>
                    <input
                      id="leave-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] font-medium focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      required
                    />
                  </div>

                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                    <label htmlFor="leave-end-date" className="text-xs font-medium text-[var(--nx-ink)] block">
                      {isAr ? 'إلى تاريخ' : 'Sampai Tanggal'} <span className="text-[var(--nx-ink)]">*</span>
                    </label>
                    <input
                      id="leave-end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] font-medium focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      required
                    />
                  </div>
                </div>

                {/* Calculated Duration Card */}
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-medium">
                    <Clock className="w-4 h-4 text-[var(--nx-ink)]" aria-hidden="true" />
                    <span>Total Durasi Permohonan:</span>
                  </div>
                  <span className="text-sm font-semibold nx-tabular text-[var(--nx-ink)]">
                    {duration} Hari
                  </span>
                </div>
                <FieldValidationHint error={dateRangeInlineError} />

                {/* Attachment Section: Required for Berkepanjangan / Melahirkan / Umrah / Haji, Optional for others */}
                {(currentType?.requires_attachment || !isUnifiedAnnualPool || currentType?.code === 'cuti_sakit_jangka_pendek') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[13px] font-medium text-[var(--nx-ink)] flex items-center gap-1">
                        <span>
                          {isAr ? 'وثيقة الإثبات / التقرير الطبي' : 'Bukti Dokumen / Surat Dokter'}
                        </span>
                        {currentType?.requires_attachment && (
                          <span className="text-[var(--nx-ink)]">*</span>
                        )}
                      </label>
                      {currentType?.requires_attachment ? (
                        <span className="text-[11px] text-[var(--nx-ink)] font-medium">
                          {isAr ? 'مطلوب (PDF / JPG)' : 'Wajib Lampiran (PDF / JPG)'}
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--nx-ink)] font-medium">
                          {isAr ? 'اختياري (غير إلزامي)' : 'Tidak Wajib Lampiran'}
                        </span>
                      )}
                    </div>

                    {/* Hidden Native File Input */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,application/pdf,image/jpeg"
                      onChange={handleFileSelect}
                      className="hidden"
                      id="leave-file-upload-input"
                    />

                    {/* Upload Drop Zone / Button */}
                    {!selectedFile ? (
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className="border border-dashed border-[var(--nx-hairline-strong)] rounded-[20px] p-4 bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer text-center space-y-2"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            fileInputRef.current?.click();
                          }}
                          className="mx-auto px-4 py-2 rounded-full bg-[var(--nx-surface)] text-[var(--nx-ink)] text-xs font-medium inline-flex items-center gap-1.5 border border-[var(--nx-hairline)] transition-colors cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{isAr ? 'رفع ملف المرفق (PDF / JPG)' : 'Unggah File Lampiran (PDF / JPG)'}</span>
                        </button>
                        <p className="text-[11px] text-[var(--nx-ink)]">
                          {isAr
                            ? 'صيغ الملفات المعتمدة: PDF, JPG, JPEG (الحد الأقصى 5 ميغابايت)'
                            : 'Format didukung: PDF, JPG, JPEG (Maksimal 5 MB)'}
                        </p>
                      </div>
                    ) : (
                      <div className="p-3 rounded-[16px] bg-[var(--nx-field)] flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                          <div className="min-w-0">
                            <p className="font-medium text-[var(--nx-ink)] truncate max-w-[190px] sm:max-w-[240px]">
                              {selectedFile.name}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px] text-[var(--nx-ink)] nx-tabular">
                              <span className="font-semibold uppercase text-[var(--nx-ink)]">
                                {selectedFile.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'JPG'}
                              </span>
                              <span>•</span>
                              <span>{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-medium text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] cursor-pointer transition-colors"
                          >
                            {isAr ? 'تغيير' : 'Ganti'}
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveFile}
                            className="min-w-[44px] min-h-[44px] rounded-full bg-transparent text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] inline-flex items-center justify-center cursor-pointer transition-colors"
                            title={isAr ? 'حذف الملف' : 'Hapus file'}
                            aria-label={isAr ? 'حذف الملف' : 'Hapus file'}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* File Upload Error Alert */}
                    {fileUploadError && (
                      <div className="p-2.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-center gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{fileUploadError}</span>
                      </div>
                    )}

                    {/* Manual URL / Cloud Link Input (Fallback / Alternate) */}
                    <div className="pt-0.5">
                      <div className="relative">
                        <FileText className="w-3.5 h-3.5 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                        <input
                          type="text"
                          value={attachmentUrl}
                          onChange={(e) => setAttachmentUrl(e.target.value)}
                          placeholder={
                            selectedFile
                              ? `File terlampir: ${selectedFile.name}`
                              : 'Atau tempel tautan dokumen/surat dokter di sini...'
                          }
                          className="w-full ps-9 pe-4 py-2.5 text-xs rounded-[20px] bg-[var(--nx-field)] border-0 text-[var(--nx-ink)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Reason */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="leave-reason" className="text-[13px] font-medium text-[var(--nx-ink)] block">
                      {isAr ? 'سبب الإجازة' : 'Alasan / Keterangan'} <span className="text-[var(--nx-ink)]">*</span>
                    </label>
                    {lastAutoSavedAt && (
                      <span className="text-[10px] opacity-70" aria-live="polite">
                        {isAr ? 'تم الحفظ التلقائي' : 'Draf tersimpan otomatis'}
                      </span>
                    )}
                  </div>
                  <textarea
                    id="leave-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    onBlur={() => setReasonTouched(true)}
                    aria-invalid={Boolean(reasonInlineError)}
                    aria-describedby={reasonInlineError ? 'leave-reason-hint' : undefined}
                    placeholder="Jelaskan alasan permohonan cuti Anda secara jelas..."
                    className="w-full px-4 py-3 text-xs rounded-[20px] bg-[var(--nx-field)] border-0 text-[var(--nx-ink)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] resize-none leading-relaxed"
                    required
                  />
                  <FieldValidationHint id="leave-reason-hint" error={reasonInlineError} />
                </div>

                {/* [Prinsip: 16. Qualitative Research] & [Prinsip: 52. Progressive Disclosure] - Masukan kendala opsional saat pengguna ragu/batal */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setQualitativeOpen((prev) => !prev)}
                    aria-expanded={qualitativeOpen}
                    className="min-h-[36px] text-[11px] font-medium underline underline-offset-4 opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    {isAr ? 'هل تواجه صعوبة في تعبئة النموذج؟' : 'Ada kendala saat mengisi formulir?'}
                  </button>
                  {qualitativeOpen && (
                    <div className="mt-2 p-3 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2">
                      {qualitativeSent ? (
                        <p className="text-xs font-medium">
                          Terima kasih, masukan Anda tersimpan untuk evaluasi peningkatan formulir.
                        </p>
                      ) : (
                        <>
                          <label htmlFor="leave-qualitative-note" className="block text-[11px] font-semibold">
                            Ceritakan bagian yang membingungkan (opsional)
                          </label>
                          <div className="flex gap-2">
                            <input
                              id="leave-qualitative-note"
                              type="text"
                              value={qualitativeIssue}
                              onChange={(e) => setQualitativeIssue(e.target.value)}
                              placeholder="Mis. kuota cuti unit atau pilihan lampiran kurang jelas..."
                              className="flex-1 min-h-[40px] px-3 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!qualitativeIssue.trim()) return;
                                uxTelemetryService.recordQualitativeFeedback({
                                  source: 'leave_abandon',
                                  category: 'leave_request_form',
                                  narrative: qualitativeIssue,
                                  stepId: reason.trim() ? 'review' : 'dates',
                                });
                                setQualitativeSent(true);
                              }}
                              className="min-h-[40px] px-3.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold cursor-pointer"
                            >
                              Kirim
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Pinned Bottom Actions Footer */}
              <div className="px-4 sm:px-6 pt-3 pb-4 border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] space-y-2 shrink-0">
                {(duration <= 0 || duration > remainingAvailable) && (
                  <p className="text-xs text-[var(--nx-ink)] font-medium text-end">
                    {duration <= 0
                      ? 'Tanggal selesai harus sama atau lebih besar dari tanggal mulai.'
                      : `Durasi (${duration} hari) melebihi sisa kuota tersedia (${remainingAvailable} hari).`}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={isSubmitting}
                    className="h-11 px-5 rounded-full text-[13px] font-medium text-[var(--nx-ink)] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isAr ? 'إلغاء' : 'Batal'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || isUploading || duration <= 0 || duration > remainingAvailable}
                    className="h-11 px-6 rounded-full text-[13px] font-medium bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer transition-opacity"
                  >
                    {isSubmitting || isUploading ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        <span>
                          {isUploading
                            ? isAr
                              ? 'جار رفع الملف...'
                              : 'Mengunggah file...'
                            : isAr
                            ? 'جار الإرسال...'
                            : 'Mengirimkan...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Calendar className="w-4 h-4" />
                        <span>{isAr ? 'تأكيد التقديم' : 'Kirim Permohonan'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal 2: Tampil terpisah sesaat setelah Modal 1 tertutup pasca-submit */}
      <LeaveSubmittedFlowModal
        data={submittedReceipt}
        isAr={isAr}
        onClose={() => setSubmittedReceipt(null)}
      />
    </>
  );
}
