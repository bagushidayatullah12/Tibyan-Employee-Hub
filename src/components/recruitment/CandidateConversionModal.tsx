// src/components/recruitment/CandidateConversionModal.tsx
// Modal for previewing and confirming conversion of hired candidate to employee profile without re-entry

import React, { useState, useEffect } from 'react';
import { JobApplication, ConversionPreview, CandidateConversionPayload } from '@/types/recruitment';
import { EmploymentStatus } from '@/types/employee';
import { recruitmentService } from '@/services/recruitmentService';
import {
  UserCheck,
  Building2,
  Briefcase,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';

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
        unit_id: preview.suggestedProfile.unit_id,
        position_id: preview.suggestedProfile.position_id,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/20 rounded-xl backdrop-blur-sm">
              <UserCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Konversi Kandidat Diterima ke Pegawai</h2>
              <p className="text-emerald-100 text-xs">
                Otomasi pembuatan profil kepegawaian dari lamaran #{application.application_no}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-rose-600" />
              <div>
                <p className="font-semibold">Konversi Gagal</p>
                <p className="text-xs mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-slate-500">
              <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
              <p className="text-sm">Menyiapkan pratinjau konversi data...</p>
            </div>
          ) : preview ? (
            <>
              {/* Info banner */}
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>
                  Kandidat <strong>{preview.applicant.name}</strong> telah dinyatakan diterima.
                  Data di bawah akan otomatis disimpan ke database kepegawaian tanpa perlu input ulang.
                </span>
              </div>

              {/* Side-by-Side Preview */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Source Candidate Data */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                    Data Pelamar Asli (Sumber)
                  </span>
                  <div>
                    <p className="text-xs text-slate-400">Nama Lengkap</p>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {preview.applicant.name}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-slate-400">Email</p>
                      <p className="font-medium text-slate-700 dark:text-slate-300 truncate">
                        {preview.applicant.email}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Telepon / WhatsApp</p>
                      <p className="font-medium text-slate-700 dark:text-slate-300">
                        {preview.applicant.phone}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-slate-400">Jenis Kelamin</p>
                      <p className="font-medium text-slate-700 dark:text-slate-300">
                        {preview.applicant.gender === 'L' ? 'Laki-laki (Ikhwan)' : 'Perempuan (Akhwat)'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Pendidikan</p>
                      <p className="font-medium text-slate-700 dark:text-slate-300 truncate">
                        {preview.applicant.education || '-'}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                    <p className="text-xs text-slate-400">Posisi Lowongan Dilamar</p>
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {preview.applicant.job_title}
                    </p>
                  </div>
                </div>

                {/* Target Employee Profile */}
                <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                      Target Profil Pegawai Baru
                    </span>
                    <ArrowRight className="w-4 h-4 text-emerald-600" />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                      Nomor Induk Pegawai (NIP) *
                    </label>
                    <input
                      type="text"
                      value={employeeCode}
                      onChange={(e) => setEmployeeCode(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-semibold text-emerald-700 dark:text-emerald-400 focus:ring-2 focus:ring-emerald-500"
                      placeholder="e.g. TY-IKH-003"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-slate-500 block mb-1">Unit Penempatan</label>
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        <span className="truncate">{preview.suggestedProfile.unit_name}</span>
                      </div>
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-1">Jabatan Awal</label>
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                        <span className="truncate">{preview.suggestedProfile.position_name}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-slate-500 block mb-1">Tanggal Mulai Tugas</label>
                      <input
                        type="date"
                        value={joinedDate}
                        onChange={(e) => setJoinedDate(e.target.value)}
                        className="w-full px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-1">Status Kepegawaian</label>
                      <select
                        value={employmentStatus}
                        onChange={(e) => setEmploymentStatus(e.target.value as 'permanent' | 'contract')}
                        className="w-full px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
                      >
                        <option value="contract">Kontrak</option>
                        <option value="permanent">Tetap</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                      Nomor Induk Kependudukan (NIK)
                    </label>
                    <input
                      type="text"
                      value={nik}
                      onChange={(e) => setNik(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-mono"
                      placeholder="16 digit NIK KTP"
                    />
                  </div>
                </div>
              </div>

              {/* Warning guard */}
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span>
                  Aksi ini bersifat permanen dan akan mencatat audit log konversi. Pelamar tidak dapat
                  dikonversi ulang setelah proses ini selesai.
                </span>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-800 transition-colors"
          >
            Batal
          </button>
          <button
            onClick={handleConfirmConversion}
            disabled={submitting || loading || !preview}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-md shadow-emerald-600/20 disabled:opacity-50 transition-all cursor-pointer"
          >
            {submitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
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
  );
};
