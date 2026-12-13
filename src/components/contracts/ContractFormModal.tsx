import { useState, useEffect, useRef } from 'react';
import { Briefcase, Pencil, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { ContractType, ContractStatus, EmploymentContract } from '../../types/contract';
import type { Employee } from '../../types/employee';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import { contractService } from '../../modules/contracts/contractService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { NativeSelect } from '../ui/NativeSelect';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

interface ContractFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  employees: Employee[];
  initialContract?: EmploymentContract | null;
}

export function ContractFormModal({
  isOpen,
  onClose,
  onSuccess,
  employees,
  initialContract = null,
}: ContractFormModalProps) {
  const { profile, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const isEditMode = Boolean(initialContract);

  const defaultStartDate = new Date().toISOString().split('T')[0];
  const defaultEndDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const [employeeId, setEmployeeId] = useState(employees[0]?.id || '');
  const [contractNo, setContractNo] = useState(
    `PKWT/TB-${activeInstitution?.slug?.toUpperCase() || 'IKH'}/${new Date().getFullYear()}/${String(
      Math.floor(Math.random() * 900) + 100
    )}`
  );
  const [contractType, setContractType] = useState<ContractType>('pkwt');
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [effectiveDate, setEffectiveDate] = useState(defaultStartDate);
  const [status, setStatus] = useState<ContractStatus>('active');
  const [salaryRate, setSalaryRate] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccess(false);

    if (initialContract) {
      setEmployeeId(initialContract.employee_id);
      setContractNo(initialContract.contract_no);
      setContractType(initialContract.contract_type);
      setStartDate(initialContract.start_date);
      setEndDate(initialContract.end_date || defaultEndDate);
      setEffectiveDate(initialContract.effective_date || initialContract.start_date);
      setStatus(initialContract.status);
      setSalaryRate(
        initialContract.salary_rate !== null && initialContract.salary_rate !== undefined
          ? String(initialContract.salary_rate)
          : ''
      );
      setNotes(initialContract.notes || '');
    } else {
      setEmployeeId(employees[0]?.id || '');
      setContractNo(
        `PKWT/TB-${activeInstitution?.slug?.toUpperCase() || 'IKH'}/${new Date().getFullYear()}/${String(
          Math.floor(Math.random() * 900) + 100
        )}`
      );
      setContractType('pkwt');
      setStartDate(defaultStartDate);
      setEndDate(defaultEndDate);
      setEffectiveDate(defaultStartDate);
      setStatus('active');
      setSalaryRate('');
      setNotes('');
    }
  }, [isOpen, initialContract, employees, activeInstitution?.slug, defaultStartDate, defaultEndDate]);

  if (!isOpen) return null;

  const instId =
    initialContract?.institution_id ||
    activeInstitution?.id ||
    '11111111-1111-1111-1111-111111111111';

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
    if (contractType !== 'pkwtt' && endDate && startDate > endDate) {
      setErrorMsg('Tanggal berakhir kontrak tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      const payload = {
        employee_id: employeeId,
        institution_id: instId,
        contract_no: contractNo.trim(),
        contract_type: contractType,
        start_date: startDate,
        end_date: contractType === 'pkwtt' ? null : endDate,
        effective_date: effectiveDate,
        salary_rate: salaryRate ? parseFloat(salaryRate) : undefined,
        notes: notes.trim() || undefined,
        status,
      };

      if (initialContract) {
        await contractService.updateContract(initialContract.id, payload);
      } else {
        await contractService.createContract(payload, profile?.id);
      }

      setSuccess(true);
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        onSuccess();
        handleClose();
      }, 600);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEditMode
            ? 'Gagal memperbarui kontrak kerja.'
            : 'Gagal membuat kontrak kerja.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setErrorMsg(null);
    setSuccess(false);
    onClose();
  };

  useDialogAccessibility({
    isOpen,
    onClose: handleClose,
    containerRef: dialogCardRef,
  });

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
      <div
        ref={dialogCardRef}
        tabIndex={-1}
        className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden animate-scaleIn focus:outline-none"
        data-testid="contract-form-modal"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 pt-5 pb-3 border-b border-[var(--nx-hairline)] shrink-0">
          <div className="flex items-center gap-3">
            {isEditMode ? <Pencil className="w-5 h-5 text-[var(--nx-ink)] shrink-0" /> : <Briefcase className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />}
            <div>
              <h2 className="text-base font-bold text-[var(--nx-ink)]">
                {isEditMode
                  ? isAr
                    ? 'تعديل عقد العمل'
                    : 'Edit Kontrak Kerja Pegawai'
                  : isAr
                    ? 'إصدار عقد عمل جديد'
                    : 'Terbitkan Kontrak Kerja Baru'}
              </h2>
              <p className="text-xs text-[var(--nx-ink)]">
                {isEditMode
                  ? isAr
                    ? 'تحديث تفاصيل العقد وفترة السريان'
                    : 'Perbarui rincian masa berlaku, tipe, dan nomor SK kontrak kerja'
                  : isAr
                    ? 'عقود PKWT / PKWTT ومتابعة فترات التنبيه'
                    : 'Pencatatan legalitas kontrak kerja pegawai'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={isAr ? 'إغلاق' : 'Tutup'}
            className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="py-8 px-5 sm:px-6 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-[var(--nx-ink)] mx-auto" />
            <h3 className="text-sm font-bold text-[var(--nx-ink)]">
              {isEditMode
                ? isAr
                  ? 'تم حفظ تعديلات العقد بنجاح!'
                  : 'Perubahan Kontrak Berhasil Disimpan!'
                : isAr
                  ? 'تم إنشاء عقد العمل بنجاح!'
                  : 'Kontrak Kerja Berhasil Diterbitkan!'}
            </h3>
            <p className="text-xs text-[var(--nx-ink)]">
              Sistem pengingat 3, 2, dan 1 bulan aktif otomatis.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto flex-1 px-5 sm:px-6 py-4">
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Employee selection */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--nx-ink)]">
                {isAr ? 'الموظف' : 'Nama Pegawai'} <span className="text-[var(--nx-ink)]">*</span>
              </label>
              <NativeSelect
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="Pilih Pegawai..."
                searchable
                searchPlaceholder={
                  isAr
                    ? 'ابحث عن اسم الموظف أو الرقم الوظيفي...'
                    : 'Cari nama pegawai atau NIP (contoh: TYB-IKH)...'
                }
                fullWidth
                required
              >
                <option value="">Pilih Pegawai...</option>
                {employees.map((emp) => (
                  <option
                    key={emp.id}
                    value={emp.id}
                    data-description={emp.employee_code}
                  >
                    {formatEmployeeNameWithTitles(emp)}
                  </option>
                ))}
              </NativeSelect>
            </div>

            {/* Contract number & type */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'رقم العقد' : 'Nomor Kontrak'} <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <input
                  type="text"
                  data-testid="contract-no-input"
                  value={contractNo}
                  onChange={(e) => setContractNo(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'نوع العقد' : 'Tipe Kontrak'} <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <NativeSelect
                  value={contractType}
                  onChange={(e) => setContractType(e.target.value as ContractType)}
                  fullWidth
                >
                  <option value="pkwt">PKWT (Kontrak Berjangka)</option>
                  <option value="pkwtt">PKWTT (Tetap)</option>
                  <option value="probation">Masa Percobaan (Probation)</option>
                  <option value="magang">Magang / Praktik</option>
                  <option value="part_time">Paruh Waktu (Part-time)</option>
                  <option value="honor">Guru Honor / Ustadz Tamu</option>
                </NativeSelect>
              </div>
            </div>

            {/* Start and end dates */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'تاريخ البداية' : 'Tanggal Mulai'} <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <input
                  type="date"
                  data-testid="contract-start-date-input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'تاريخ الانتهاء' : 'Tanggal Berakhir'}{' '}
                  {contractType !== 'pkwtt' && <span className="text-[var(--nx-ink)]">*</span>}
                </label>
                <input
                  type="date"
                  data-testid="contract-end-date-input"
                  value={endDate}
                  disabled={contractType === 'pkwtt'}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)] disabled:opacity-50"
                  required={contractType !== 'pkwtt'}
                />
              </div>
            </div>

            {/* Effective date, status (in edit mode), and salary */}
            <div className={`grid ${isEditMode ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'} gap-3`}>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'تاريخ السريان' : 'Tanggal Efektif'} <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                  required
                />
              </div>

              {isEditMode && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'حالة العقد' : 'Status Kontrak'}
                  </label>
                  <NativeSelect
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ContractStatus)}
                    fullWidth
                  >
                    <option value="active">Aktif</option>
                    <option value="draft">Draft</option>
                    <option value="renewed">Diperpanjang</option>
                    <option value="terminated">Dihentikan</option>
                  </NativeSelect>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'الراتب الأساسي (اختياري)' : 'Gaji Pokok / Rate (Rp)'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="50000"
                  placeholder="Contoh: 3500000"
                  value={salaryRate}
                  onChange={(e) => setSalaryRate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--nx-ink)]">
                {isAr ? 'ملاحظات العقد' : 'Catatan / Ketentuan Khusus'}
              </label>
              <textarea
                rows={2}
                data-testid="contract-notes-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ketentuan evaluasi kinerja per semester atau komitmen asrama..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--nx-hairline)]">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Batal'}
              </button>
              <button
                type="submit"
                data-testid="contract-submit-btn"
                disabled={isSubmitting}
                className="rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-5 py-2 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>{isAr ? 'جار الحفظ...' : 'Menyimpan...'}</span>
                  </>
                ) : isEditMode ? (
                  <>
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حفظ التغييرات' : 'Simpan Perubahan'}</span>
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
    </ModalPortal>
  );
}
