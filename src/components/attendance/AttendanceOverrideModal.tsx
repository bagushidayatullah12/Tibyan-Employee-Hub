// src/components/attendance/AttendanceOverrideModal.tsx
// Modal for Admin HR to perform manual attendance override with mandatory reason & audit trail

import React, { useState, useRef } from 'react';
import { AttendanceDailyReportRow, AttendanceStatusExpanded } from '@/types/schedule';
import { ShieldAlert, Check, X, AlertCircle } from 'lucide-react';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { ModalPortal } from '@/components/common';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';

interface AttendanceOverrideModalProps {
  row: AttendanceDailyReportRow | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (updatedRowId: string) => void;
  onSaveOverride: (params: {
    employeeId: string;
    date: string;
    institutionId: string;
    newStatus: AttendanceStatusExpanded;
    reason: string;
    adjustedCheckIn?: string;
    adjustedCheckOut?: string;
  }) => Promise<void>;
}

export const AttendanceOverrideModal: React.FC<AttendanceOverrideModalProps> = ({
  row,
  isOpen,
  onClose,
  onSuccess,
  onSaveOverride,
}) => {
  const [newStatus, setNewStatus] = useState<AttendanceStatusExpanded>('on_time');
  const [reason, setReason] = useState('');
  const [adjustedInTime, setAdjustedInTime] = useState('');
  const [adjustedOutTime, setAdjustedOutTime] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen: Boolean(isOpen && row),
    onClose,
    containerRef: dialogCardRef,
  });

  if (!isOpen || !row) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason || reason.trim().length < 5) {
      setError('Alasan penyesuaian presensi wajib diisi minimal 5 karakter (aturan audit).');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const adjustedCheckIn = adjustedInTime ? `${row.date}T${adjustedInTime}:00+07:00` : undefined;
      const adjustedCheckOut = adjustedOutTime ? `${row.date}T${adjustedOutTime}:00+07:00` : undefined;

      await onSaveOverride({
        employeeId: row.employeeId,
        date: row.date,
        institutionId: row.institutionId,
        newStatus,
        reason: reason.trim(),
        adjustedCheckIn,
        adjustedCheckOut,
      });

      onSuccess(row.id);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setLoading(false);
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
          className="bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] max-w-lg w-full overflow-hidden max-h-[92dvh] flex flex-col my-auto animate-in fade-in zoom-in-95 duration-200 focus:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <ShieldAlert className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div className="min-w-0">
                <h3 className="font-semibold text-sm sm:text-base text-[var(--nx-ink)] truncate">
                  Koreksi / Override Presensi Manual
                </h3>
                <p className="text-xs text-[var(--nx-ink)] truncate">
                  Semua override wajib memiliki alasan dan tercatat di Audit Trail
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal"
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
            {error && (
              <div className="p-3.5 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Current Row Info */}
            <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--nx-ink)]">Pegawai:</span>
                <span className="font-semibold text-[var(--nx-ink)] text-end">
                  {row.employeeName} ({row.employeeCode})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--nx-ink)]">Tanggal & Jadwal:</span>
                <span className="font-medium text-[var(--nx-ink)] nx-tabular text-end">
                  {row.date} &bull; {row.shiftName}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--nx-ink)]">Status Saat Ini:</span>
                <span className="font-semibold text-[var(--nx-ink)] uppercase">
                  {row.status}
                </span>
              </div>
            </div>

            {/* New Status Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                Status Baru Yang Ditetapkan <span className="text-[var(--nx-ink)]">*</span>
              </label>
              <NativeSelect
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as AttendanceStatusExpanded)}
                fullWidth
                required
              >
                <option value="on_time">Hadir Tepat Waktu (On Time)</option>
                <option value="late">Hadir Terlambat (Late)</option>
                <option value="early_leave">Pulang Cepat (Early Leave)</option>
                <option value="permit">Izin Resmi (Permit)</option>
                <option value="sick">Sakit dengan Surat Dokter (Sick)</option>
                <option value="leave">Cuti Disetujui (Leave)</option>
                <option value="business_trip">Dinas Luar / Tugas Pondok (Business Trip)</option>
                <option value="overtime">Lembur Diakui (Overtime)</option>
              </NativeSelect>
            </div>

            {/* Optional adjusted times */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                  Koreksi Jam Masuk (Opsional)
                </label>
                <input
                  type="time"
                  value={adjustedInTime}
                  onChange={(e) => setAdjustedInTime(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none nx-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--nx-ink)] block">
                  Koreksi Jam Pulang (Opsional)
                </label>
                <input
                  type="time"
                  value={adjustedOutTime}
                  onChange={(e) => setAdjustedOutTime(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none nx-tabular"
                />
              </div>
            </div>

            {/* Mandatory Reason */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--nx-ink)] flex items-center justify-between">
                <span>Alasan Penyesuaian (Wajib Audit) <span className="text-[var(--nx-ink)]">*</span></span>
                <span className="text-[11px] text-[var(--nx-ink)] font-normal">Wajib diisi</span>
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Pegawai lupa tap pulang karena mati lampu di kantor TU / Dinas luar mengantar santri lomba"
                rows={3}
                className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
                required
              />
            </div>

            {/* Security Notice */}
            <div className="p-3.5 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[11px] text-[var(--nx-ink)] font-medium">
              Pemberitahuan: Penyesuaian ini akan dicatat permanen dalam audit trail atas nama akun Anda.
            </div>

            {/* Footer Actions */}
            <div className="pt-3 flex justify-end gap-2 border-t border-[var(--nx-hairline)]">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer disabled:opacity-45"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 rounded-full text-xs font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {loading ? (
                  <span>Menyimpan...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Simpan Override & Audit</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};
