// src/components/recruitment/CandidateConversionModal.tsx
// Modal for previewing and confirming conversion of hired candidate to employee profile without re-entry

import React, { useState, useEffect } from 'react';
import { JobApplication, ConversionPreview, CandidateConversionPayload } from '@/types/recruitment';
import { EmploymentStatus } from '@/types/employee';
import { recruitmentService } from '@/services/recruitmentService';
import {
  UserCheck,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ShieldAlert,
  X,
} from 'lucide-react';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { ModalPortal } from '../common/ModalPortal';
import { useStaffMasterConfig } from '@/hooks/useStaffMasterConfig';

interface CandidateConversionModalProps {
  application: JobApplication;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (employeeCode: string) => void;
}

export const CandidateConversionModal: React.FC<CandidateConversionModalProps> = ({
  application,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [preview, setPreview] = useState<ConversionPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form states for confirmation & fine-tuning
  const [employeeCode, setEmployeeCode] = useState('');
  const [nik, setNik] = useState('3201000000000000');
  const [joinedDate, setJoinedDate] = useState(new Date().toISOString().split('T')[0]);
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>('contract');
  const [unitId, setUnitId] = useState('');
  const [positionId, setPositionId] = useState('');

  const branchKey = preview?.suggestedProfile.institution_id?.includes('22222222') ? 'akhwat' : 'ikhwan';
  const staffConfig = useStaffMasterConfig(branchKey);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);

    recruitmentService
      .previewCandidateConversion(application.id)
      .then((data) => {
        setPreview(data);
        setEmployeeCode(data.suggestedProfile.employee_code);
        setEmploymentStatus(data.suggestedProfile.employment_status);
        setJoinedDate(data.suggestedProfile.joined_date);
        setUnitId(data.suggestedProfile.unit_id);
        setPositionId(data.suggestedProfile.position_id);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || 'Gagal memuat preview konversi kandidat.');
        setLoading(false);
      });
  }, [isOpen, application.id]);

  if (!isOpen) return null;

  const handleConfirmConversion = async () => {
    if (!preview) return;
    if (!employeeCode.trim()) {
      setError('Nomor Induk Pegawai (NIP / Kode Pegawai) wajib diisi.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const payload: CandidateConversionPayload = {
        application_id: application.id,
        employee_code: employeeCode.trim(),
        nik: nik.trim(),
        full_name: application.applicant_name,
        gender: application.gender,
        birth_place: 'Bogor',
        birth_date: '1995-01-01',
        marital_status: 'single',
        religion: 'Islam',
        phone: application.phone,
        email: application.email,
        address: 'Komplek Pondok Pesantren At Tibyan',
        employment_status: employmentStatus,
        joined_date: joinedDate,
        institution_id: preview.suggestedProfile.institution_id,
        unit_id: unitId || preview.suggestedProfile.unit_id,
        position_id: positionId || preview.suggestedProfile.position_id,
      };

      const result = await recruitmentService.convertCandidateToEmployee(payload);
      setSubmitting(false);
      onSuccess(result.employeeCode);
      onClose();
    } catch (err: unknown) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengonversi kandidat.');
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/45 overflow-y-auto"
      >
      <div className="rounded-t-[28px] sm:rounded-[24px] max-w-3xl w-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-6 border-b border-[var(--nx-hairline)] bg-[#0F4C2A] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-2xl">
              <UserCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Konversi Kandidat Diterima ke Pegawai</h2>
              <p className="text-emerald-100 text-xs nx-tabular">
                Otomasi pembuatan profil kepegawaian dari lamaran #{application.application_no}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/80 hover:text-white w-8 h-8 rounded-full hover:bg-white/15 inline-flex items-center justify-center transition-colors cursor-pointer"
            title="Tutup modal"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div className="p-4 rounded-2xl bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline-strong)] text-[var(--nx-danger)] text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[var(--nx-danger)]" />
              <div>
                <p className="font-semibold text-[var(--nx-text)]">Konversi Gagal</p>
                <p className="text-xs mt-0.5 text-[var(--nx-text-2)]">{error}</p>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-[var(--nx-text-2)]">
              <div className="inline-block w-8 h-8 border-4 border-[var(--nx-brand)] border-t-transparent rounded-full animate-spin mb-3"></div>
              <p className="text-sm">Menyiapkan pratinjau konversi data...</p>
            </div>
          ) : preview ? (
            <>
              {/* Info banner */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] text-xs flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--nx-success)] shrink-0" />
                <span>
                  Kandidat <strong className="text-[var(--nx-text)]">{preview.applicant.name}</strong> telah dinyatakan diterima.
                  Data di bawah akan otomatis disimpan ke database kepegawaian tanpa perlu input ulang.
                </span>
              </div>

              {/* Side-by-Side Preview */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Source Candidate Data */}
                <div className="p-4 rounded-[20px] border border-[var(--nx-hairline)] bg-[var(--nx-field)] space-y-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-text-2)] block">
                    Data Pelamar Asli (Sumber)
                  </span>
                  <div>
                    <p className="text-xs text-[var(--nx-text-3)]">Nama Lengkap</p>
                    <p className="text-sm font-semibold text-[var(--nx-text)]">
                      {preview.applicant.name}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-[var(--nx-text-3)]">Email</p>
                      <p className="font-medium text-[var(--nx-text)] truncate">
                        {preview.applicant.email}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--nx-text-3)]">Telepon / WhatsApp</p>
                      <p className="font-medium text-[var(--nx-text)] nx-tabular">
                        {preview.applicant.phone}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-[var(--nx-text-3)]">Jenis Kelamin</p>
                      <p className="font-medium text-[var(--nx-text)]">
                        {preview.applicant.gender === 'L' ? 'Laki-laki (Ikhwan)' : 'Perempuan (Akhwat)'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--nx-text-3)]">Pendidikan</p>
                      <p className="font-medium text-[var(--nx-text)] truncate">
                        {preview.applicant.education || '-'}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[var(--nx-hairline)]">
                    <p className="text-xs text-[var(--nx-text-3)]">Posisi Lowongan Dilamar</p>
                    <p className="text-xs font-semibold text-[var(--nx-brand)]">
                      {preview.applicant.job_title}
                    </p>
                  </div>
                </div>

                {/* Target Employee Profile */}
                <div className="p-4 rounded-[20px] border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-text)] block">
                      Target Profil Pegawai Baru
                    </span>
                    <ArrowRight className="w-4 h-4 text-[var(--nx-brand)] rtl:rotate-180" />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                      Nomor Induk Pegawai (NIP) *
                    </label>
                    <input
                      type="text"
                      value={employeeCode}
                      onChange={(e) => setEmployeeCode(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm rounded-xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] nx-tabular font-semibold text-[var(--nx-brand)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      placeholder="e.g. TY-IKH-003"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[var(--nx-text-2)] block mb-1">Unit Penempatan</label>
                      <NativeSelect
                        value={unitId || preview.suggestedProfile.unit_id}
                        onChange={(e) => setUnitId(e.target.value)}
                        fullWidth
                        size="sm"
                      >
                        <option value={preview.suggestedProfile.unit_id}>{preview.suggestedProfile.unit_name || 'Unit Utama'}</option>
                        {staffConfig.unitOptions
                          .filter((u) => u.value !== preview.suggestedProfile.unit_id)
                          .map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                      </NativeSelect>
                    </div>
                    <div>
                      <label className="text-[var(--nx-text-2)] block mb-1">Jabatan Awal</label>
                      <NativeSelect
                        value={positionId || preview.suggestedProfile.position_id}
                        onChange={(e) => setPositionId(e.target.value)}
                        fullWidth
                        size="sm"
                      >
                        <option value={preview.suggestedProfile.position_id}>{preview.suggestedProfile.position_name || 'Jabatan Pokok'}</option>
                        {staffConfig.positions
                          .filter((p) => p.id !== preview.suggestedProfile.position_id)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </NativeSelect>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[var(--nx-text-2)] block mb-1">Tanggal Mulai Tugas</label>
                      <input
                        type="date"
                        value={joinedDate}
                        onChange={(e) => setJoinedDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-text)] nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      />
                    </div>
                    <div>
                      <label className="text-[var(--nx-text-2)] block mb-1">Status Kepegawaian</label>
                      <NativeSelect
                        value={employmentStatus}
                        onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
                        fullWidth
                        size="sm"
                      >
                        {staffConfig.employmentStatusOptions.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                      Nomor Induk Kependudukan (NIK)
                    </label>
                    <input
                      type="text"
                      value={nik}
                      onChange={(e) => setNik(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-text)] nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      placeholder="16 digit NIK KTP"
                    />
                  </div>
                </div>
              </div>

              {/* Warning guard */}
              <div className="p-3 bg-[var(--nx-warning-bg)] rounded-2xl border border-[var(--nx-hairline)] text-[var(--nx-text)] text-xs flex items-center gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[var(--nx-warning)] shrink-0" />
                <span>
                  Aksi ini bersifat permanen dan akan mencatat audit log konversi. Pelamar tidak dapat
                  dikonversi ulang setelah proses ini selesai.
                </span>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-[var(--nx-hairline)] bg-[var(--nx-field)] flex items-center justify-between">
          <button
            onClick={onClose}
            className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] px-4 py-2 text-xs font-semibold text-[var(--nx-text)] transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            onClick={handleConfirmConversion}
            disabled={submitting || loading || !preview}
            className="rounded-full inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[var(--nx-on-ink)] bg-[var(--nx-ink)] hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {submitting ? (
              <>
                <div className="w-4 h-4 border-2 border-[var(--nx-on-ink)] border-t-transparent rounded-full animate-spin" />
                <span>Menyimpan Pegawai...</span>
              </>
            ) : (
              <>
                <UserCheck className="w-4 h-4" />
                <span>Konfirmasi & Buat Profil Pegawai</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
