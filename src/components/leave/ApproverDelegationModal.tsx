import { useState, useRef } from 'react';
import { UserCheck, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { Employee } from '../../types/employee';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { NativeSelect } from '../ui/NativeSelect';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

interface ApproverDelegationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  staffList: Employee[];
}

export function ApproverDelegationModal({
  isOpen,
  onClose,
  onSuccess,
  staffList,
}: ApproverDelegationModalProps) {
  const { profile, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [delegateId, setDelegateId] = useState(staffList[0]?.id || '');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  const handleClose = () => {
    setErrorMsg(null);
    setReason('');
    setSuccess(false);
    onClose();
  };

  useDialogAccessibility({
    isOpen,
    onClose: handleClose,
    containerRef: dialogCardRef,
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.id) {
      setErrorMsg('Sesi login tidak valid.');
      return;
    }
    if (!delegateId) {
      setErrorMsg('Harap pilih pegawai penerima delegasi.');
      return;
    }
    if (startDate > endDate) {
      setErrorMsg('Tanggal berakhir delegasi tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Alasan pendelegasian wewenang wajib diisi.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      await leaveService.createDelegation({
        delegator_id: profile.id,
        delegate_id: delegateId,
        institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      });

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
        handleClose();
      }, 1000);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat delegasi wewenang.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={handleClose}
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
              <UserCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-medium text-[var(--nx-ink)] truncate">
                  {isAr ? 'تفويض صلاحيات الموافقة' : 'Delegasi Wewenang Persetujuan'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)] truncate">
                  {isAr ? 'تعيين بديل مؤقت للموافقة على الإجازات' : 'Penunjukan pejabat pengganti selama masa cuti / dinas'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Tutup modal"
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 overflow-y-auto flex-1">
            {success ? (
              <div className="py-8 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-[var(--nx-ink)] mx-auto" />
                <h3 className="text-sm font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'تم حفظ التفويض بنجاح!' : 'Delegasi Berhasil Diaktifkan!'}
                </h3>
                <p className="text-xs text-[var(--nx-ink)]">
                  Penerima delegasi memiliki hak persetujuan pada rentang tanggal yang ditentukan.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {errorMsg && (
                  <div className="p-3.5 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Delegate Staff */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                    {isAr ? 'الموظف المفوض له' : 'Penerima Delegasi'} <span className="text-[var(--nx-ink)]">*</span>
                  </label>
                  <NativeSelect
                    value={delegateId}
                    onChange={(e) => setDelegateId(e.target.value)}
                    placeholder="Pilih Pegawai Pengganti..."
                    fullWidth
                    required
                  >
                    <option value="">Pilih Pegawai Pengganti...</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.employee_code})
                      </option>
                    ))}
                  </NativeSelect>
                </div>

                {/* Effective Dates */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                      {isAr ? 'تاريخ بداية التفويض' : 'Tanggal Mulai'} <span className="text-[var(--nx-ink)]">*</span>
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none nx-tabular"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                      {isAr ? 'تاريخ نهاية التفويض' : 'Tanggal Berakhir'} <span className="text-[var(--nx-ink)]">*</span>
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none nx-tabular"
                      required
                    />
                  </div>
                </div>

                {/* Reason */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                    {isAr ? 'سبب التفويض' : 'Alasan Pendelegasian'} <span className="text-[var(--nx-ink)]">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Contoh: Menggantikan selama menjalankan ibadah umrah / dinas luar kota..."
                    className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
                    required
                  />
                </div>

                {/* Actions */}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--nx-hairline)]">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={isSubmitting}
                    className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer disabled:opacity-45"
                  >
                    {isAr ? 'إلغاء' : 'Batal'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-full text-xs font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    {isSubmitting ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        <span>{isAr ? 'جار التفعيل...' : 'Mengaktifkan...'}</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تفعيل التفويض' : 'Aktifkan Delegasi'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
