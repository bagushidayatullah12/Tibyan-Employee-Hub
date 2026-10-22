import { useState } from 'react';
import { UserCheck, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { Employee } from '../../types/employee';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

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

  const handleClose = () => {
    setErrorMsg(null);
    setReason('');
    setSuccess(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
      <div className="bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-surface-darkElevated">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-appText dark:text-appText-dark">
                {isAr ? 'تفويض صلاحيات الموافقة' : 'Delegasi Wewenang Persetujuan'}
              </h2>
              <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
                {isAr ? 'تعيين بديل مؤقت للموافقة على الإجازات' : 'Penunjukan pejabat pengganti selama masa cuti / dinas'}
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
              {isAr ? 'تم حفظ التفويض بنجاح!' : 'Delegasi Berhasil Diaktifkan!'}
            </h3>
            <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
              Penerima delegasi memiliki hak persetujuan pada rentang tanggal yang ditentukan.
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

            {/* Delegate Staff */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'الموظف المفوض له' : 'Penerima Delegasi'} <span className="text-feedback-danger">*</span>
              </label>
              <select
                value={delegateId}
                onChange={(e) => setDelegateId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                required
              >
                <option value="">Pilih Pegawai Pengganti...</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.employee_code})
                  </option>
                ))}
              </select>
            </div>

            {/* Effective Dates */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'تاريخ بداية التفويض' : 'Tanggal Mulai'} <span className="text-feedback-danger">*</span>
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
                  {isAr ? 'تاريخ نهاية التفويض' : 'Tanggal Berakhir'} <span className="text-feedback-danger">*</span>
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

            {/* Reason */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'سبب التفويض' : 'Alasan Pendelegasian'} <span className="text-feedback-danger">*</span>
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Menggantikan selama menjalankan ibadah umrah / dinas luar kota..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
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
                disabled={isSubmitting}
                className="btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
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
  );
}
