import { useState } from 'react';
import { Briefcase, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { ContractType, ContractStatus } from '../../types/contract';
import type { Employee } from '../../types/employee';
import { contractService } from '../../modules/contracts/contractService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

interface ContractFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  employees: Employee[];
}

export function ContractFormModal({
  isOpen,
  onClose,
  onSuccess,
  employees,
}: ContractFormModalProps) {
  const { profile, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [employeeId, setEmployeeId] = useState(employees[0]?.id || '');
  const [contractNo, setContractNo] = useState(
    `PKWT/TB-${activeInstitution?.slug?.toUpperCase() || 'IKH'}/${new Date().getFullYear()}/${String(
      Math.floor(Math.random() * 900) + 100
    )}`
  );
  const [contractType, setContractType] = useState<ContractType>('pkwt');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [salaryRate, setSalaryRate] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const instId = activeInstitution?.id || '11111111-1111-1111-1111-111111111111';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId) {
      setErrorMsg('Harap pilih pegawai penerima kontrak.');
      return;
    }
    if (!contractNo.trim()) {
      setErrorMsg('Nomor kontrak kerja wajib diisi.');
      return;
    }
    if (contractType !== 'pkwtt' && !endDate) {
      setErrorMsg('Kontrak berjangka (PKWT) wajib memiliki tanggal berakhir.');
      return;
    }
    if (endDate && startDate > endDate) {
      setErrorMsg('Tanggal berakhir kontrak tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      await contractService.createContract(
        {
          employee_id: employeeId,
          institution_id: instId,
          contract_no: contractNo.trim(),
          contract_type: contractType,
          start_date: startDate,
          end_date: contractType === 'pkwtt' ? null : endDate,
          effective_date: effectiveDate,
          salary_rate: salaryRate ? parseFloat(salaryRate) : undefined,
          notes: notes.trim() || undefined,
          status: 'active' as ContractStatus,
        },
        profile?.id
      );

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
        handleClose();
      }, 1000);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat kontrak kerja.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setErrorMsg(null);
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
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-appText dark:text-appText-dark">
                {isAr ? 'إصدار عقد عمل جديد' : 'Terbitkan Kontrak Kerja Baru'}
              </h2>
              <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
                {isAr ? 'عقود PKWT / PKWTT ومتابعة فترات التنبيه' : 'Pencatatan legalitas kontrak kerja pegawai'}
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
              {isAr ? 'تم إنشاء عقد العمل بنجاح!' : 'Kontrak Kerja Berhasil Diterbitkan!'}
            </h3>
            <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
              Sistem pengingat 3, 2, dan 1 bulan aktif otomatis.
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

            {/* Employee selection */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'الموظف' : 'Nama Pegawai'} <span className="text-feedback-danger">*</span>
              </label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                required
              >
                <option value="">Pilih Pegawai...</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            </div>

            {/* Contract number & type */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'رقم العقد' : 'Nomor Kontrak'} <span className="text-feedback-danger">*</span>
                </label>
                <input
                  type="text"
                  value={contractNo}
                  onChange={(e) => setContractNo(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'نوع العقد' : 'Tipe Kontrak'} <span className="text-feedback-danger">*</span>
                </label>
                <select
                  value={contractType}
                  onChange={(e) => setContractType(e.target.value as ContractType)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="pkwt">PKWT (Kontrak Berjangka)</option>
                  <option value="pkwtt">PKWTT (Tetap)</option>
                  <option value="probation">Masa Percobaan (Probation)</option>
                  <option value="magang">Magang / Praktik</option>
                  <option value="part_time">Paruh Waktu (Part-time)</option>
                  <option value="honor">Guru Honor / Ustadz Tamu</option>
                </select>
              </div>
            </div>

            {/* Start and end dates */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'تاريخ البداية' : 'Tanggal Mulai'} <span className="text-feedback-danger">*</span>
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
                  {isAr ? 'تاريخ الانتهاء' : 'Tanggal Berakhir'}{' '}
                  {contractType !== 'pkwtt' && <span className="text-feedback-danger">*</span>}
                </label>
                <input
                  type="date"
                  value={endDate}
                  disabled={contractType === 'pkwtt'}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
                  required={contractType !== 'pkwtt'}
                />
              </div>
            </div>

            {/* Effective date and salary */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'تاريخ السريان' : 'Tanggal Efektif'} <span className="text-feedback-danger">*</span>
                </label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'الراتب الأساسي (اختياري)' : 'Gaji Pokok / Rate (Rp)'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="50000"
                  placeholder="Contoh: 3500000"
                  value={salaryRate}
                  onChange={(e) => setSalaryRate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'ملاحظات العقد' : 'Catatan / Ketentuan Khusus'}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ketentuan evaluasi kinerja per semester atau komitmen asrama..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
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
                    <span>{isAr ? 'جار الحفظ...' : 'Menyimpan...'}</span>
                  </>
                ) : (
                  <>
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إصدار العقد' : 'Terbitkan Kontrak'}</span>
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
