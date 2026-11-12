// src/components/fingerprint/DeviceMappingModal.tsx
// Modal for mapping unknown Solution P208 device_user_id to an employee

import React, { useState } from 'react';
import { RawFingerprintEvent } from '@/types/fingerprint';
import { Check, AlertCircle, X, UserCheck } from 'lucide-react';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { ModalPortal } from '@/components/common';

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
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] max-w-lg w-full overflow-hidden max-h-[92dvh] flex flex-col my-auto animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-semibold text-sm sm:text-base text-[var(--nx-text)] truncate">
                  Petakan PIN Mesin Fingerprint
                </h3>
                <p className="text-xs text-[var(--nx-text-2)] truncate">
                  Hubungkan ID Enroll Mesin ke Pegawai Yayasan
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal"
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
            {error && (
              <div className="p-3.5 rounded-[14px] bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-center gap-2 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Scanned Event Info Card */}
            <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--nx-text-2)]">Perangkat:</span>
                <span className="font-medium text-[var(--nx-text)] text-end">
                  {event.device?.name || 'Solution P208'}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--nx-text-2)]">PIN / Device User ID:</span>
                <span className="font-semibold text-[var(--nx-brand)] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-2.5 py-0.5 rounded-full nx-tabular">
                  {event.device_user_id}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--nx-text-2)]">Waktu Scan:</span>
                <span className="font-mono text-[var(--nx-text)] nx-tabular text-end">
                  {new Date(event.occurred_at).toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--nx-text-2)]">Transaction ID:</span>
                <span className="font-mono text-[var(--nx-text)] text-end truncate">
                  {event.transaction_id}
                </span>
              </div>
            </div>

            {/* Select Employee */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--nx-text)] block">
                Pilih Pegawai <span className="text-[var(--nx-danger)]">*</span>
              </label>
              <NativeSelect
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                placeholder="-- Pilih Pegawai --"
                fullWidth
                required
              >
                <option value="">-- Pilih Pegawai --</option>
                {SAMPLE_EMPLOYEES.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    [{emp.code}] {emp.name} — {emp.unit} ({emp.branch.toUpperCase()})
                  </option>
                ))}
              </NativeSelect>
              <p className="text-[11px] text-[var(--nx-text-2)]">
                Setelah dipetakan, event akan langsung dinormalisasi menjadi presensi hadir.
              </p>
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--nx-text)] block">
                Catatan Verifikasi (Opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Terdaftar ulang di mesin P208 TU"
                className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
              />
            </div>

            {/* Footer Actions */}
            <div className="pt-3 flex justify-end gap-2 border-t border-[var(--nx-hairline)]">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--nx-field)] text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer disabled:opacity-45"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 rounded-full text-xs font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {loading ? (
                  <span>Memproses...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Petakan & Validasi Kehadiran</span>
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
