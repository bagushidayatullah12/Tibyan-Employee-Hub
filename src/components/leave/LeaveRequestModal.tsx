import { useState, useMemo } from 'react';
import { Calendar, X, AlertCircle, CheckCircle2, Clock, FileText, ChevronRight } from 'lucide-react';
import type { LeaveType, LeaveBalance } from '../../types/leave';
import {
  calculateLeaveDuration,
  validateRetroactiveLeave,
  validateLeaveBalance,
  resolveApprovalChain,
} from '../../utils/leaveWorkflowEngine';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

interface LeaveRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  leaveTypes: LeaveType[];
  balances: LeaveBalance[];
}

export function LeaveRequestModal({
  isOpen,
  onClose,
  onSuccess,
  leaveTypes,
  balances,
}: LeaveRequestModalProps) {
  const { profile, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [selectedTypeId, setSelectedTypeId] = useState(leaveTypes[0]?.id || '');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [reason, setReason] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const currentType = leaveTypes.find((t) => t.id === selectedTypeId) || leaveTypes[0];
  const currentBalance = balances.find((b) => b.leave_type_id === currentType?.id);
  const duration = calculateLeaveDuration(startDate, endDate);

  // Dynamic preview of approval chain
  const approvalPreview = useMemo(() => {
    if (!currentType) return [];
    return resolveApprovalChain({
      durationDays: duration || 1,
      leaveTypeCode: currentType.code,
      requiresAttachment: currentType.requires_attachment,
    });
  }, [currentType, duration]);

  const remainingAvailable = currentBalance
    ? currentBalance.entitlement - currentBalance.used - currentBalance.pending
    : currentType?.default_quota || 12;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.employee_id) {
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

    // Attachment check
    if (currentType?.requires_attachment && !attachmentUrl.trim()) {
      setErrorMsg(`Jenis cuti ${currentType.name} mewajibkan lampiran bukti (surat dokter/keterangan).`);
      return;
    }

    // Balance check
    if (currentBalance) {
      const balCheck = validateLeaveBalance(
        {
          entitlement: currentBalance.entitlement,
          used: currentBalance.used,
          pending: currentBalance.pending,
        },
        duration
      );
      if (!balCheck.valid) {
        setErrorMsg(balCheck.error || 'Saldo cuti tidak mencukupi.');
        return;
      }
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      await leaveService.createLeaveRequest(
        {
          employee_id: profile.employee_id,
          institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
          leave_type_id: currentType.id,
          start_date: startDate,
          end_date: endDate,
          reason: reason.trim(),
          attachment_url: attachmentUrl.trim() || undefined,
        },
        profile.id
      );

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
        handleClose();
      }, 1000);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirimkan pengajuan cuti.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setErrorMsg(null);
    setReason('');
    setAttachmentUrl('');
    setSuccess(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
      <div className="bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-surface-darkElevated">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-appText dark:text-appText-dark">
                {isAr ? 'تقديم طلب إجازة أو استئذان' : 'Ajukan Permohonan Izin / Cuti'}
              </h2>
              <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
                {isAr ? 'سير العمل التلقائي ومتابعة الرصيد' : 'Alur persetujuan bertingkat sesuai hierarki organisasi'}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-lg text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="py-8 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-feedback-success mx-auto animate-bounce" />
            <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
              {isAr ? 'تم إرسال طلبك بنجاح!' : 'Pengajuan Berhasil Terkirim!'}
            </h3>
            <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
              Permohonan telah masuk ke antrean persetujuan atasan Anda.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Leave Type Selector */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'نوع الإجازة' : 'Jenis Izin / Cuti'} <span className="text-feedback-danger">*</span>
                </label>
                <span className="text-[11px] font-bold text-primary">
                  Sisa Kuota: {remainingAvailable} Hari
                </span>
              </div>
              <select
                value={selectedTypeId}
                onChange={(e) => setSelectedTypeId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {leaveTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.requires_attachment ? '(Wajib Lampiran)' : ''}
                  </option>
                ))}
              </select>
              {currentType?.description && (
                <p className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                  {currentType.description}
                </p>
              )}
            </div>

            {/* Date Pickers */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'من تاريخ' : 'Mulai Tanggal'} <span className="text-feedback-danger">*</span>
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'إلى تاريخ' : 'Sampai Tanggal'} <span className="text-feedback-danger">*</span>
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                />
              </div>
            </div>

            {/* Calculated Duration Card */}
            <div className="p-3 rounded-xl bg-gray-50/70 dark:bg-surface-darkElevated/40 border border-gray-100 dark:border-surface-darkElevated flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary" />
                <span className="font-semibold text-appText dark:text-appText-dark">Total Durasi Permohonan:</span>
              </div>
              <span
                className={`text-sm font-black ${
                  duration > remainingAvailable ? 'text-feedback-danger' : 'text-primary'
                }`}
              >
                {duration} Hari
              </span>
            </div>

            {/* Conditional Attachment Requirement */}
            {currentType?.requires_attachment && (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark flex items-center justify-between">
                  <span>
                    {isAr ? 'رابط وثيقة الإثبات / التقرير الطبي' : 'Bukti Dokumen / Surat Dokter'}
                    <span className="text-feedback-danger">*</span>
                  </span>
                  <span className="text-[10px] text-feedback-warning font-normal">Wajib diisi</span>
                </label>
                <div className="relative">
                  <FileText className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
                  <input
                    type="text"
                    value={attachmentUrl}
                    onChange={(e) => setAttachmentUrl(e.target.value)}
                    placeholder="Contoh: https://storage.../surat_dokter_2026.pdf atau nomor berkas"
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                    required
                  />
                </div>
              </div>
            )}

            {/* Reason */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'سبب الإجازة' : 'Alasan / Keterangan'} <span className="text-feedback-danger">*</span>
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Jelaskan alasan permohonan izin/cuti Anda secara jelas..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
            </div>

            {/* Approval Flow Preview */}
            <div className="space-y-2 p-3 rounded-xl bg-gray-50/50 dark:bg-surface-darkElevated/30 border border-gray-100 dark:border-surface-darkElevated">
              <span className="text-[10px] font-bold text-appText-muted dark:text-appText-darkMuted uppercase tracking-wider block">
                {isAr ? 'مسار الموافقة المتوقع' : 'Prakiraan Alur Persetujuan:'}
              </span>
              <div className="flex items-center gap-1.5 flex-wrap text-xs font-semibold text-appText dark:text-appText-dark">
                {approvalPreview.map((step, idx) => (
                  <div key={idx} className="flex items-center gap-1">
                    <span className="px-2 py-0.5 rounded-lg bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-[10px]">
                      {step.step_label}
                    </span>
                    {idx < approvalPreview.length - 1 && (
                      <ChevronRight className="w-3.5 h-3.5 text-appText-muted" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-surface-darkElevated">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-medium text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
              >
                {isAr ? 'إلغاء' : 'Batal'}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || duration <= 0 || duration > remainingAvailable}
                className="btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>{isAr ? 'جار الإرسال...' : 'Mengirimkan...'}</span>
                  </>
                ) : (
                  <>
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تأكيد التقديم' : 'Kirim Permohonan'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
