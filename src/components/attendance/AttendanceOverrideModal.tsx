// src/components/attendance/AttendanceOverrideModal.tsx
// Modal for Admin HR to perform manual attendance override with mandatory reason & audit trail

import React, { useState } from 'react';
import { AttendanceDailyReportRow, AttendanceStatusExpanded } from '@/types/schedule';
import { ShieldAlert, Check, X, AlertCircle } from 'lucide-react';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 rounded-lg">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Koreksi / Override Presensi Manual
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Semua override wajib memiliki alasan dan tercatat di Audit Trail
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Current Row Info */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Pegawai:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {row.employeeName} ({row.employeeCode})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Tanggal & Jadwal:</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {row.date} &bull; {row.shiftName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Status Saat Ini:</span>
              <span className="font-bold text-amber-600 uppercase">{row.status}</span>
            </div>
          </div>

          {/* New Status Selection */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Status Baru Yang Ditetapkan <span className="text-rose-500">*</span>
            </label>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as AttendanceStatusExpanded)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900 dark:text-white"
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
            </select>
          </div>

          {/* Optional adjusted times */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-slate-600 dark:text-slate-400">
                Koreksi Jam Masuk (Opsional)
              </label>
              <input
                type="time"
                value={adjustedInTime}
                onChange={(e) => setAdjustedInTime(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-600 dark:text-slate-400">
                Koreksi Jam Pulang (Opsional)
              </label>
              <input
                type="time"
                value={adjustedOutTime}
                onChange={(e) => setAdjustedOutTime(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
              />
            </div>
          </div>

          {/* Mandatory Reason */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Alasan Penyesuaian (Wajib Audit) <span className="text-rose-500">*</span></span>
              <span className="text-[10px] text-slate-400 font-normal">Wajib diisi</span>
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Pegawai lupa tap pulang karena mati lampu di kantor TU / Dinas luar mengantar santri lomba"
              rows={3}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900 dark:text-white"
              required
            />
          </div>

          {/* Security Notice */}
          <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200/60 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300">
            Pemberitahuan: Penyesuaian ini akan dicatat permanen dalam audit trail atas nama akun Anda.
          </div>

          {/* Footer Actions */}
          <div className="pt-3 flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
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
  );
};
