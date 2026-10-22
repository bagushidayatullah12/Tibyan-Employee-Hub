// src/components/fingerprint/DeviceMappingModal.tsx
// Modal for mapping unknown Solution P208 device_user_id to an employee

import React, { useState } from 'react';
import { RawFingerprintEvent } from '@/types/fingerprint';
import { Check, AlertCircle, X, UserCheck } from 'lucide-react';

interface DeviceMappingModalProps {
  event: RawFingerprintEvent | null;
  isOpen: boolean;
  onClose: () => void;
  onResolve: (eventId: string, employeeId: string, employeeName: string, employeeCode: string) => Promise<void>;
}

// Sample employees for selection matching both branches
const SAMPLE_EMPLOYEES = [
  { id: 'emp-uuid-ikhwan-a', code: 'TY-IKH-001', name: 'Ustadz Ahmad Fauzi, Lc.', branch: 'ikhwan', unit: 'Pendidikan' },
  { id: 'emp-uuid-ikhwan-b', code: 'TY-IKH-002', name: 'Ustadz Ridwan Hakim, M.Pd.', branch: 'ikhwan', unit: 'Akademik' },
  { id: 'emp-uuid-ikhwan-c', code: 'TY-IKH-003', name: 'Ustadz Salman Al-Farisi', branch: 'ikhwan', unit: 'Sarpras' },
  { id: 'emp-uuid-akhwat-a', code: 'TY-AKH-001', name: 'Ustadzah Maryam, S.Pd.', branch: 'akhwat', unit: 'Akademik' },
  { id: 'emp-uuid-akhwat-b', code: 'TY-AKH-002', name: 'Ustadzah Khadijah, Lc.', branch: 'akhwat', unit: 'Pendidikan' },
  { id: 'emp-uuid-akhwat-c', code: 'TY-AKH-003', name: 'Ustadzah Fatimah Azzahra', branch: 'akhwat', unit: 'Administrasi' },
];

export const DeviceMappingModal: React.FC<DeviceMappingModalProps> = ({
  event,
  isOpen,
  onClose,
  onResolve,
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !event) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmpId) {
      setError('Silakan pilih pegawai untuk dipetakan.');
      return;
    }

    const emp = SAMPLE_EMPLOYEES.find((item) => item.id === selectedEmpId);
    if (!emp) return;

    try {
      setLoading(true);
      setError(null);
      await onResolve(event.id, emp.id, emp.name, emp.code);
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
            <div className="p-2 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 rounded-lg">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Petakan PIN Mesin Fingerprint
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hubungkan ID Enroll Mesin ke Pegawai Yayasan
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
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl flex items-center gap-2 text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Scanned Event Info Card */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Perangkat:</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {event.device?.name || 'Solution P208'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">PIN / Device User ID:</span>
              <span className="font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                {event.device_user_id}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Waktu Scan:</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {new Date(event.occurred_at).toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Transaction ID:</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {event.transaction_id}
              </span>
            </div>
          </div>

          {/* Select Employee */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Pilih Pegawai <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none text-slate-900 dark:text-white"
              required
            >
              <option value="">-- Pilih Pegawai --</option>
              {SAMPLE_EMPLOYEES.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  [{emp.code}] {emp.name} — {emp.unit} ({emp.branch.toUpperCase()})
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-400">
              Setelah dipetakan, event akan langsung dinormalisasi menjadi presensi hadir.
            </p>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Catatan Verifikasi (Opsional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Terdaftar ulang di mesin P208 TU"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none text-slate-900 dark:text-white"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-xl flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
            >
              {loading ? (
                <span>Memproses...</span>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Petakan & Normalisasi</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
