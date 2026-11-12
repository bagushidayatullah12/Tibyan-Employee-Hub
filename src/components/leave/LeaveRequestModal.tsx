import { useState, useMemo, useEffect, useRef } from 'react';
import { Calendar, X, AlertCircle, CheckCircle2, Clock, FileText, ChevronRight, Info, Upload } from 'lucide-react';
import type { LeaveType, LeaveBalance } from '../../types/leave';
import {
  calculateLeaveDuration,
  validateRetroactiveLeave,
  resolveApprovalChain,
} from '../../utils/leaveWorkflowEngine';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { NativeSelect } from '../ui/NativeSelect';
import { ModalPortal } from '../common/ModalPortal';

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
  const { profile, activeInstitution } = useAuthStore();
  const effectiveEmployeeId = employeeId || profile?.employee_id;
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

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
  const [success, setSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  // Sync selectedTypeId with available leaveTypes when modal opens or types update
  useEffect(() => {
    if (isOpen) {
      if (!selectedTypeId || !leaveTypes.some((t) => t.id === selectedTypeId)) {
        if (leaveTypes.length > 0) {
          setSelectedTypeId(leaveTypes[0].id);
        }
      }
      setErrorMsg(null);
      setFileUploadError(null);
      setSuccess(false);
    }
  }, [isOpen, leaveTypes, selectedTypeId]);

  const currentType = leaveTypes.find((t) => t.id === selectedTypeId) || leaveTypes[0];
  const currentBalance = balances.find((b) => b.leave_type_id === currentType?.id);
  const duration = calculateLeaveDuration(startDate, endDate);

  // Dynamic preview of approval chain (unconditional hook execution)
  const approvalPreview = useMemo(() => {
    if (!currentType) return [];
    return resolveApprovalChain({
      durationDays: duration || 1,
      leaveTypeCode: currentType.code,
      requiresAttachment: currentType.requires_attachment,
    });
  }, [currentType, duration]);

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

  const handleClose = () => {
    setErrorMsg(null);
    setReason('');
    setAttachmentUrl('');
    setSelectedFile(null);
    setFileUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setSuccess(false);
    onClose();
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

  // Safe early exit for closed modal - strictly placed after all React hooks
  if (!isOpen) return null;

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

      setSuccess(true);
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
      successTimerRef.current = setTimeout(() => {
        onSuccess();
        handleClose();
      }, 1000);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirimkan pengajuan cuti.');
    } finally {
      setIsSubmitting(false);
      setIsUploading(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-modal-title"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
        onClick={handleClose}
      >
        <div
          className="w-full max-w-md sm:max-w-lg rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col animate-scaleIn"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between gap-3 shrink-0 bg-[var(--nx-surface)]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="leave-modal-title"
                  className="text-lg font-medium text-[var(--nx-text)] truncate"
                >
                  {isAr ? 'تقديم طلب إجازة' : 'Ajukan Permohonan Izin / Cuti'}
                </h2>
                <p className="text-xs text-[var(--nx-text-2)] mt-0.5 truncate">
                  {isAr ? 'سير العمل التلقائي ومتابعة الرصيد' : 'Alur persetujuan bertingkat sesuai hierarki organisasi'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label={isAr ? 'إغلاق' : 'Tutup'}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {success ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-16 h-16 rounded-full bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-medium text-[var(--nx-text)]">
                {isAr ? 'تم إرسال طلبك بنجاح!' : 'Pengajuan Berhasil Terkirim!'}
              </h3>
              <p className="text-xs text-[var(--nx-text-2)] max-w-xs mx-auto leading-relaxed">
                Permohonan telah masuk ke antrean persetujuan atasan Anda secara berjenjang.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
              {/* Scrollable Form Body */}
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {errorMsg && (
                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-start gap-2.5 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Leave Type Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-[13px] font-medium text-[var(--nx-text)]">
                      {isAr ? 'نوع الإجازة' : 'Jenis Izin / Cuti'} <span className="text-[var(--nx-danger)]">*</span>
                    </label>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] text-xs font-medium nx-tabular">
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
                    <p className="text-xs font-normal text-[var(--nx-text-2)] bg-[var(--nx-field)] p-3 rounded-[16px] flex items-start gap-2">
                      <Info className="w-4 h-4 text-[var(--nx-text-2)] shrink-0 mt-0.5" />
                      <span>Pengajuan {currentType?.name} memotong kuota Cuti Tahunan Anda (Unit {unitName || 'Pegawai'}: {annualLeaveEntitlement || 12} hari/tahun).</span>
                    </p>
                  )}
                  {!isUnifiedAnnualPool && currentType?.code !== 'cuti_tahunan' && (
                    <p className="text-xs font-normal text-[var(--nx-text-2)] bg-[var(--nx-field)] p-3 rounded-[16px] flex items-start gap-2">
                      <Info className="w-4 h-4 text-[var(--nx-text-2)] shrink-0 mt-0.5" />
                      <span>Pengajuan {currentType?.name} berada <strong>di luar jatah cuti tahunan</strong> (kuota tersendiri: {remainingAvailable} hari).</span>
                    </p>
                  )}
                  {currentType?.description && (
                    <p className="text-xs text-[var(--nx-text-3)] leading-relaxed">
                      {currentType.description}
                    </p>
                  )}
                </div>

                {/* Date Picker 2-Col Tiles */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                    <label htmlFor="leave-start-date" className="text-xs font-medium text-[var(--nx-text-2)] block">
                      {isAr ? 'من تاريخ' : 'Mulai Tanggal'} <span className="text-[var(--nx-danger)]">*</span>
                    </label>
                    <input
                      id="leave-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-medium focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      required
                    />
                  </div>

                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                    <label htmlFor="leave-end-date" className="text-xs font-medium text-[var(--nx-text-2)] block">
                      {isAr ? 'إلى تاريخ' : 'Sampai Tanggal'} <span className="text-[var(--nx-danger)]">*</span>
                    </label>
                    <input
                      id="leave-end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-medium focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      required
                    />
                  </div>
                </div>

                {/* Calculated Duration Card */}
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-[var(--nx-text-2)] font-medium">
                    <Clock className="w-4 h-4 text-[var(--nx-brand)]" />
                    <span>Total Durasi Permohonan:</span>
                  </div>
                  <span
                    className={`text-sm font-semibold nx-tabular ${
                      duration > remainingAvailable || duration <= 0 ? 'text-[var(--nx-danger)]' : 'text-[var(--nx-brand)]'
                    }`}
                  >
                    {duration} Hari
                  </span>
                </div>

                {/* Attachment Section: Required for Berkepanjangan / Melahirkan / Umrah / Haji, Optional for others */}
                {(currentType?.requires_attachment || !isUnifiedAnnualPool || currentType?.code === 'cuti_sakit_jangka_pendek') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[13px] font-medium text-[var(--nx-text)] flex items-center gap-1">
                        <span>
                          {isAr ? 'وثيقة الإثبات / التقرير الطبي' : 'Bukti Dokumen / Surat Dokter'}
                        </span>
                        {currentType?.requires_attachment && (
                          <span className="text-[var(--nx-danger)]">*</span>
                        )}
                      </label>
                      {currentType?.requires_attachment ? (
                        <span className="text-[11px] text-[var(--nx-warning)] font-medium bg-[var(--nx-warning-bg)] px-2.5 py-0.5 rounded-full">
                          {isAr ? 'مطلوب (PDF / JPG)' : 'Wajib Lampiran (PDF / JPG)'}
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--nx-text-2)] font-medium bg-[var(--nx-field)] px-2.5 py-0.5 rounded-full">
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
                          className="mx-auto px-4 py-2 rounded-full bg-[var(--nx-surface)] text-[var(--nx-brand)] text-xs font-medium inline-flex items-center gap-1.5 border border-[var(--nx-hairline)] transition-colors cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{isAr ? 'رفع ملف المرفق (PDF / JPG)' : 'Unggah File Lampiran (PDF / JPG)'}</span>
                        </button>
                        <p className="text-[11px] text-[var(--nx-text-2)]">
                          {isAr
                            ? 'صيغ الملفات المعتمدة: PDF, JPG, JPEG (الحد الأقصى 5 ميغابايت)'
                            : 'Format didukung: PDF, JPG, JPEG (Maksimal 5 MB)'}
                        </p>
                      </div>
                    ) : (
                      <div className="p-3 rounded-[16px] bg-[var(--nx-field)] flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-[var(--nx-surface)] text-[var(--nx-brand)] border border-[var(--nx-hairline)]">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-[var(--nx-text)] truncate max-w-[190px] sm:max-w-[240px]">
                              {selectedFile.name}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px] text-[var(--nx-text-2)] nx-tabular">
                              <span className="font-medium uppercase px-1.5 py-0.2 rounded-full bg-[var(--nx-surface)] text-[var(--nx-text)]">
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
                            className="px-3 py-1 rounded-full text-xs font-medium text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)] cursor-pointer transition-colors"
                          >
                            {isAr ? 'تغيير' : 'Ganti'}
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveFile}
                            className="p-1.5 rounded-full text-[var(--nx-text-3)] hover:text-[var(--nx-danger)] hover:bg-[var(--nx-danger-bg)] cursor-pointer transition-colors"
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
                      <div className="p-2.5 rounded-[16px] bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] text-xs flex items-center gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{fileUploadError}</span>
                      </div>
                    )}

                    {/* Manual URL / Cloud Link Input (Fallback / Alternate) */}
                    <div className="pt-0.5">
                      <div className="relative">
                        <FileText className="w-3.5 h-3.5 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
                        <input
                          type="text"
                          value={attachmentUrl}
                          onChange={(e) => setAttachmentUrl(e.target.value)}
                          placeholder={
                            selectedFile
                              ? `File terlampir: ${selectedFile.name}`
                              : 'Atau tempel tautan dokumen/surat dokter di sini...'
                          }
                          className="w-full ps-9 pe-4 py-2.5 text-xs rounded-[20px] bg-[var(--nx-field)] border-0 text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Reason */}
                <div className="space-y-1.5">
                  <label htmlFor="leave-reason" className="text-[13px] font-medium text-[var(--nx-text)] block">
                    {isAr ? 'سبب الإجازة' : 'Alasan / Keterangan'} <span className="text-[var(--nx-danger)]">*</span>
                  </label>
                  <textarea
                    id="leave-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Jelaskan alasan permohonan cuti Anda secara jelas..."
                    className="w-full px-4 py-3 text-xs rounded-[20px] bg-[var(--nx-field)] border-0 text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] resize-none leading-relaxed"
                    required
                  />
                </div>

                {/* Approval Flow Preview */}
                <div className="space-y-2 p-4 rounded-[20px] bg-[var(--nx-field)]">
                  <span className="text-[11px] font-medium text-[var(--nx-text-3)] uppercase tracking-wider block">
                    {isAr ? 'مسار الموافقة المتوقع' : 'Prakiraan Alur Persetujuan:'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap text-xs font-medium text-[var(--nx-text)]">
                    {approvalPreview.map((step, idx) => (
                      <div key={idx} className="flex items-center gap-1">
                        <span className="px-3 py-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs font-medium text-[var(--nx-text)]">
                          {step.step_label}
                        </span>
                        {idx < approvalPreview.length - 1 && (
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--nx-text-3)] rtl:rotate-180" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="px-6 py-4 border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] space-y-2 shrink-0">
                {(duration <= 0 || duration > remainingAvailable) && (
                  <p className="text-xs text-[var(--nx-danger)] text-end">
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
                    className="h-11 px-5 rounded-full text-[13px] font-medium text-[var(--nx-text)] bg-[var(--nx-surface-pressed)] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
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
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
