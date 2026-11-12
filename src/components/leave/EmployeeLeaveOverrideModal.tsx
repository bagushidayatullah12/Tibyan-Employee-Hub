import { useState, useEffect, useMemo } from 'react';
import {
  X,
  Sliders,
  AlertCircle,
  CheckCircle,
  Trash2,
} from 'lucide-react';
import type { Employee } from '../../types/employee';
import type { EmployeeLeaveOverride } from '../../types/leave';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import { unitLeaveQuotaService } from '../../modules/leave/unitLeaveQuotaService';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ModalPortal } from '../common/ModalPortal';
import { showNativeAlert, showNativeConfirm } from '../../stores/useNativeModalStore';

interface EmployeeLeaveOverrideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (override: EmployeeLeaveOverride) => void;
  onDeleteSuccess?: (employeeId: string) => void;
  employee: Employee | null;
  employees: Employee[];
  existingOverride?: EmployeeLeaveOverride | null;
}

const QUICK_REASONS = [
  'Pencatatan cuti yang sudah diambil sebelum aplikasi berjalan (migrasi saldo awal)',
  'Penyesuaian rekapitulasi cuti manual semester berjalan oleh Admin HR',
  'Kompensasi dinas luar / kegiatan akbar pesantren',
  'Kebijakan pimpinan yayasan atas masa pengabdian',
  'Koreksi administratif kuota cuti',
];

export const EmployeeLeaveOverrideModal: React.FC<EmployeeLeaveOverrideModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onDeleteSuccess,
  employee,
  employees,
  existingOverride,
}) => {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  const [quota, setQuota] = useState<number>(14);
  const [adjustUsed, setAdjustUsed] = useState<boolean>(false);
  const [usedDays, setUsedDays] = useState<number>(0);
  const [reason, setReason] = useState<string>('');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Determine active target employee
  const activeEmployee = useMemo(() => {
    if (employee) return employee;
    if (selectedEmployeeId) {
      return employees.find((e) => e.id === selectedEmployeeId) || null;
    }
    return null;
  }, [employee, selectedEmployeeId, employees]);

  // Unit and division info
  const unitName = activeEmployee?.primary_assignment?.unit?.name || '';
  const divisionName = activeEmployee?.primary_assignment?.division?.name || '';

  // Standard unit quota
  const standardUnitQuota = useMemo(() => {
    return unitLeaveQuotaService.getQuotaForUnit(unitName, divisionName);
  }, [unitName, divisionName]);

  // Active override for active employee
  const activeOverride = useMemo(() => {
    if (existingOverride && (!activeEmployee || existingOverride.employee_id === activeEmployee.id)) {
      return existingOverride;
    }
    if (activeEmployee) {
      return unitLeaveQuotaService.getEmployeeLeaveOverride(activeEmployee.id, year);
    }
    return null;
  }, [existingOverride, activeEmployee, year]);

  // Initialize form state
  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      if (employee) {
        setSelectedEmployeeId(employee.id);
      } else {
        setSelectedEmployeeId('');
      }

      const ovr = activeOverride;
      if (ovr) {
        setQuota(ovr.annual_leave_quota);
        setReason(ovr.reason);
        setYear(ovr.year || new Date().getFullYear());
        if (ovr.used_leave_adjustment !== undefined) {
          setAdjustUsed(true);
          setUsedDays(ovr.used_leave_adjustment);
        } else {
          setAdjustUsed(false);
          setUsedDays(0);
        }
      } else {
        const std = standardUnitQuota > 0 ? standardUnitQuota : 12;
        setQuota(std);
        setReason('');
        setYear(new Date().getFullYear());
        setAdjustUsed(false);
        setUsedDays(0);
      }
    }
  }, [isOpen, employee, activeOverride, standardUnitQuota]);

  // Filtered employees for selector dropdown
  const filteredEmployees = useMemo(() => {
    if (!employeeSearch.trim()) return employees.slice(0, 30);
    const q = employeeSearch.toLowerCase();
    return employees
      .filter(
        (e) =>
          e.full_name?.toLowerCase().includes(q) ||
          formatEmployeeNameWithTitles(e).toLowerCase().includes(q) ||
          e.employee_code?.toLowerCase().includes(q) ||
          e.nip?.toLowerCase().includes(q) ||
          e.primary_assignment?.unit?.name?.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [employees, employeeSearch]);

  if (!isOpen) return null;

  const handleApplyQuickQuota = (newVal: number) => {
    setQuota(Math.max(1, Math.min(90, newVal)));
  };

  const handleApplyOffset = (offset: number) => {
    setQuota((prev) => Math.max(1, Math.min(90, prev + offset)));
  };

  const handleApplyUsedOffset = (offset: number) => {
    setAdjustUsed(true);
    setUsedDays((prev) => Math.max(0, Math.min(quota, prev + offset)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEmployee) {
      setErrorMsg('Silakan pilih pegawai terlebih dahulu.');
      return;
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setErrorMsg('Alasan override jatah cuti wajib diisi untuk kepatuhan dan audit.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      const savedOverride = await leaveService.overrideEmployeeLeave(
        {
          employee_id: activeEmployee.id,
          employee_name: formatEmployeeNameWithTitles(activeEmployee),
          employee_code: activeEmployee.employee_code || activeEmployee.nip || undefined,
          institution_id: activeEmployee.institution_id || null,
          unit_name: unitName,
          division_name: divisionName,
          annual_leave_quota: quota,
          used_leave_adjustment: adjustUsed || usedDays > 0 ? usedDays : undefined,
          year,
          reason: cleanReason,
        },
        profile
          ? {
              id: profile.id,
              full_name: profile.full_name,
            }
          : undefined
      );

      const usedNote =
        usedDays > 0
          ? ` Cuti terpakai tercatat ${usedDays} hari (sisa kuota: ${Math.max(0, quota - usedDays)} hari).`
          : '';
      showNativeAlert(
        `Alhamdulillah! Jatah cuti tahunan ${formatEmployeeNameWithTitles(activeEmployee)} berhasil di-override menjadi ${quota} hari/tahun.${usedNote}`,
        { type: 'success', title: 'Override Jatah Cuti Berhasil' }
      );

      onSuccess(savedOverride);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan override cuti.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteOverride = async () => {
    if (!activeEmployee || !activeOverride) return;

    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin menghapus override jatah cuti untuk ${formatEmployeeNameWithTitles(activeEmployee)}? Kuota akan dikembalikan ke standar unit (${standardUnitQuota} hari/tahun).`,
      {
        title: 'Hapus Override Cuti',
        type: 'danger',
        confirmText: 'Ya, Kembalikan ke Standar',
        cancelText: 'Batal',
      }
    );

    if (!confirmed) return;

    try {
      setIsSubmitting(true);
      await leaveService.deleteEmployeeLeaveOverride(
        activeEmployee.id,
        year,
        profile ? { id: profile.id, full_name: profile.full_name } : undefined
      );

      showNativeAlert(
        `Override jatah cuti ${formatEmployeeNameWithTitles(activeEmployee)} telah dihapus. Kuota kembali mengikuti standar unit (${standardUnitQuota} hari).`,
        { type: 'info', title: 'Reset Kuota Berhasil' }
      );

      if (onDeleteSuccess) {
        onDeleteSuccess(activeEmployee.id);
      }
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus override.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const deltaFromStandard = quota - standardUnitQuota;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-modal-title"
          className="relative w-full max-w-xl max-h-[92dvh] overflow-hidden bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] flex flex-col my-auto animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[var(--nx-hairline)] px-6 py-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
                <Sliders className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="override-modal-title"
                  className="text-base sm:text-lg font-medium text-[var(--nx-text)] tracking-tight truncate"
                >
                  {isAr ? 'تجاوز رصيد إجازة الموظف' : 'Override Jatah Cuti Pegawai'}
                </h2>
                <p className="text-xs text-[var(--nx-text-2)] mt-0.5 truncate">
                  {isAr
                    ? 'تخصيص رصيد الإجازة السنوية لموظف محدد مع تدقيق رسمي'
                    : 'Penyesuaian kuota cuti tahunan perorangan khusus Admin HR & Super Admin'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
            {/* Employee Selection */}
            {!employee && (
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--nx-text)] block">
                  Pilih Pegawai Target <span className="text-[var(--nx-danger)]">*</span>
                </label>
                <div className="space-y-2">
                  <input
                    type="text"
                    value={employeeSearch}
                    onChange={(e) => setEmployeeSearch(e.target.value)}
                    placeholder="Ketik nama, NIP, atau unit untuk mencari..."
                    className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1 border border-[var(--nx-hairline)] rounded-[16px] p-1.5 bg-[var(--nx-field)]">
                    {filteredEmployees.length === 0 ? (
                      <p className="p-2 text-center text-[var(--nx-text-3)] text-[11px]">
                        Tidak ada pegawai yang cocok.
                      </p>
                    ) : (
                      filteredEmployees.map((emp) => {
                        const isSelected = selectedEmployeeId === emp.id;
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => setSelectedEmployeeId(emp.id)}
                            className={`w-full text-start p-2 rounded-[12px] transition-all flex items-center justify-between gap-2 cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--nx-brand)] text-white font-semibold'
                                : 'hover:bg-[var(--nx-surface)] text-[var(--nx-text)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-xs">{formatEmployeeNameWithTitles(emp)}</p>
                              <p
                                className={`text-[10px] truncate ${
                                  isSelected ? 'text-white/80' : 'text-[var(--nx-text-2)]'
                                }`}
                              >
                                {emp.employee_code || emp.nip} •{' '}
                                {emp.primary_assignment?.unit?.name || 'Belum Dikonfigurasi'}
                              </p>
                            </div>
                            {isSelected && <CheckCircle className="w-4 h-4 shrink-0 text-white" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Selected Employee Identity Card */}
            {activeEmployee && (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xs text-[var(--nx-text)] truncate">
                      {formatEmployeeNameWithTitles(activeEmployee)}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--nx-text-2)] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-1.5 py-0.5 rounded">
                      {activeEmployee.employee_code || activeEmployee.nip || '-'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--nx-text-2)]">
                    {unitName || divisionName ? `${unitName || '-'} • ${divisionName || '-'}` : 'Belum Ada Penempatan Unit (Standar Yayasan)'}
                  </p>
                  <p className="text-[10px] text-[var(--nx-text-3)]">
                    Cabang:{' '}
                    {activeEmployee.institution_id === '22222222-2222-2222-2222-222222222222'
                      ? 'Ponpes At Tibyan Akhwat (Putri)'
                      : 'Ponpes At Tibyan Ikhwan (Putra)'}
                  </p>
                </div>

                <div className="text-end shrink-0">
                  <span className="text-[10px] text-[var(--nx-text-3)] block">Standar Unit</span>
                  <span className="text-xs font-mono font-bold text-[var(--nx-text)] nx-tabular">
                    {standardUnitQuota} Hari/Thn
                  </span>
                  {activeOverride ? (
                    <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-[var(--nx-success-bg)] text-[var(--nx-success)]">
                      Override Aktif
                    </span>
                  ) : (
                    <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-medium bg-[var(--nx-surface)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                      Standar
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Year & Quota Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[var(--nx-text)] block mb-1">
                  Tahun Periode Cuti
                </label>
                <input
                  type="number"
                  min="2020"
                  max="2040"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
                  className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none font-mono nx-tabular"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-[var(--nx-text)] block mb-1">
                  Jatah Cuti Baru (Hari/Tahun) <span className="text-[var(--nx-danger)]">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyOffset(-1)}
                    className="px-3 py-2 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] font-semibold text-xs cursor-pointer transition-colors"
                    title="Kurangi 1 Hari"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={quota}
                    onChange={(e) => setQuota(Math.max(1, Math.min(90, Number(e.target.value) || 1)))}
                    className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none text-center font-bold font-mono nx-tabular"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyOffset(1)}
                    className="px-3 py-2 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] font-semibold text-xs cursor-pointer transition-colors"
                    title="Tambah 1 Hari"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Preset Buttons */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-[var(--nx-text-2)] font-medium block">
                Preset Cepat Tambah / Set Kuota:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleApplyOffset(1)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +1 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(2)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +2 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(3)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +3 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(5)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +5 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(14)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  14 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(16)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  16 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(18)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  18 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(standardUnitQuota)}
                  className="px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  Standar ({standardUnitQuota} Hari)
                </button>
              </div>
            </div>

            {/* Jumlah Cuti yang Sudah Diambil Pegawai (Sebelum / Di Luar Aplikasi) */}
            <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="font-semibold text-[var(--nx-text)] block text-xs">
                    Jumlah Cuti yang Sudah Diambil (Hari Terpakai)
                  </label>
                  <p className="text-[11px] text-[var(--nx-text-2)]">
                    Catat hari cuti yang sudah digunakan pegawai sebelum aplikasi berjalan (otomatis memotong sisa cuti).
                  </p>
                </div>
                <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApplyUsedOffset(-1)}
                    className="px-2.5 py-1.5 rounded-full bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] hover:bg-[var(--nx-surface-pressed)] font-semibold text-xs cursor-pointer transition-colors"
                    title="Kurangi 1 Hari"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    max={quota}
                    value={usedDays}
                    onChange={(e) => {
                      setAdjustUsed(true);
                      setUsedDays(Math.max(0, Math.min(quota, Number(e.target.value) || 0)));
                    }}
                    className="w-16 px-2 py-1.5 text-xs rounded-[12px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] focus:border-[var(--nx-focus)] focus:outline-none text-center font-bold font-mono nx-tabular"
                    aria-label="Hari Cuti Terpakai"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyUsedOffset(1)}
                    className="px-2.5 py-1.5 rounded-full bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] hover:bg-[var(--nx-surface-pressed)] font-semibold text-xs cursor-pointer transition-colors"
                    title="Tambah 1 Hari"
                  >
                    +
                  </button>
                  <span className="text-[11px] font-semibold text-[var(--nx-text-2)] ps-1">Hari</span>
                </div>
              </div>

              {/* Quick Preset Buttons for Used Days */}
              <div className="pt-2 border-t border-[var(--nx-hairline)] flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] text-[var(--nx-text-2)] font-medium">
                  Tambah Cepat Cuti Terpakai:
                </span>
                <button
                  type="button"
                  data-testid="preset-used-1"
                  onClick={() => handleApplyUsedOffset(1)}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[10px] font-semibold text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +1 Hr Terpakai
                </button>
                <button
                  type="button"
                  data-testid="preset-used-2"
                  onClick={() => handleApplyUsedOffset(2)}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[10px] font-semibold text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +2 Hr Terpakai
                </button>
                <button
                  type="button"
                  data-testid="preset-used-3"
                  onClick={() => handleApplyUsedOffset(3)}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[10px] font-semibold text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +3 Hr Terpakai
                </button>
                <button
                  type="button"
                  data-testid="preset-used-5"
                  onClick={() => handleApplyUsedOffset(5)}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[10px] font-semibold text-[var(--nx-text)] border border-[var(--nx-hairline)] cursor-pointer transition"
                >
                  +5 Hr Terpakai
                </button>
                {usedDays > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustUsed(false);
                      setUsedDays(0);
                    }}
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold text-[var(--nx-danger)] hover:bg-[var(--nx-danger-bg)] cursor-pointer transition"
                  >
                    Reset (0 Hari)
                  </button>
                )}
              </div>
            </div>

            {/* Reason / Justification (Mandatory) */}
            <div className="space-y-1.5">
              <label className="font-semibold text-[var(--nx-text)] block">
                Alasan & Catatan Override <span className="text-[var(--nx-danger)]">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Tuliskan alasan penyesuaian kuota (wajib untuk keperluan audit & kepatuhan)..."
                className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)] resize-none"
              />

              {/* Quick Reason Suggestions */}
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {QUICK_REASONS.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => setReason(qr)}
                    className="text-[10px] px-2.5 py-1 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] hover:text-[var(--nx-brand)] text-[var(--nx-text-2)] transition cursor-pointer"
                  >
                    + {qr}
                  </button>
                ))}
              </div>
            </div>

            {/* Realtime Impact Summary */}
            <div className="p-3.5 rounded-[16px] bg-surface-2 border border-[var(--nx-hairline)] space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--nx-text)]">
                <span>Kalkulasi Saldo Efektif:</span>
                <span className="font-mono text-[var(--nx-text)] font-bold nx-tabular">
                  Jatah {quota} Hari{' '}
                  {deltaFromStandard !== 0 && (
                    <span className="text-[10px] text-[var(--nx-text-2)] font-normal">
                      ({deltaFromStandard > 0 ? `+${deltaFromStandard}` : deltaFromStandard} dari standar)
                    </span>
                  )}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-[var(--nx-hairline)] text-[11px]">
                <div className="flex items-center justify-between bg-black/5 dark:bg-white/5 px-2.5 py-1.5 rounded-[10px]">
                  <span className="text-[var(--nx-text-2)]">Cuti Sudah Diambil:</span>
                  <span className="font-mono font-bold text-[var(--nx-danger)] nx-tabular">
                    {usedDays} Hari
                  </span>
                </div>
                <div className="flex items-center justify-between bg-black/5 dark:bg-white/5 px-2.5 py-1.5 rounded-[10px]">
                  <span className="text-[var(--nx-text-2)]">Sisa Tersedia:</span>
                  <span className="font-mono font-bold text-[var(--nx-text)] nx-tabular">
                    {Math.max(0, quota - usedDays)} Hari
                  </span>
                </div>
              </div>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3.5 rounded-[14px] bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--nx-hairline)]">
              <div>
                {activeOverride && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDeleteOverride}
                    className="px-3.5 py-2 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                    title="Hapus override dan kembalikan ke kuota standar unit"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset ke Standar</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] text-xs font-medium cursor-pointer disabled:opacity-45"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  data-testid="btn-submit-override"
                  disabled={isSubmitting || !activeEmployee}
                  className="px-5 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] text-xs font-semibold cursor-pointer disabled:opacity-45 transition-all"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Override Jatah Cuti'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};
