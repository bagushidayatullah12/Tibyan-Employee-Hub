// src/pages/admin/AdminRecruitmentPage.tsx
// Internal Recruitment & Pipeline Portal for Super Admin, Admin HR, and Kepala Divisi Terkait

import React, { useState, useEffect } from 'react';
import {
  JobApplication,
  JobPosting,
  PipelineStage,
  ApplicationStatus,
} from '@/types/recruitment';
import { recruitmentService } from '@/services/recruitmentService';
import { PIPELINE_STAGES } from '@/utils/recruitmentEngine';
import { CandidateConversionModal } from '@/components/recruitment/CandidateConversionModal';
import { useAuthStore } from '@/stores/useAuthStore';
import { PageHeader, ModalPortal } from '@/components/common';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { showNativeAlert, showNativeConfirm } from '@/stores/useNativeModalStore';
import {
  Users,
  Search,
  CheckCircle2,
  UserCheck,
  Download,
  ExternalLink,
  Trash2,
  X,
} from 'lucide-react';

export const AdminRecruitmentPage: React.FC = () => {
  const { profile } = useAuthStore();
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedStage, setSelectedStage] = useState<string>('all');
  const [selectedJobId, setSelectedJobId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [selectedAppForDetail, setSelectedAppForDetail] = useState<JobApplication | null>(null);
  const [selectedAppForConversion, setSelectedAppForConversion] = useState<JobApplication | null>(
    null
  );
  const [conversionSuccessMsg, setConversionSuccessMsg] = useState<string | null>(null);

  // Detail Modal Form state
  const [editStage, setEditStage] = useState<PipelineStage>('administrasi');
  const [editStatus, setEditStatus] = useState<ApplicationStatus>('applied');
  const [editNotes, setEditNotes] = useState('');
  const [editInterviewScore, setEditInterviewScore] = useState<number | ''>('');
  const [editPracticalScore, setEditPracticalScore] = useState<number | ''>('');
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [jobsData, appsData] = await Promise.all([
        recruitmentService.getPublicJobs(),
        recruitmentService.getApplications(),
      ]);
      setJobs(jobsData);
      setApplications(appsData);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDetailModal = (app: JobApplication) => {
    setSelectedAppForDetail(app);
    setEditStage(app.pipeline_stage);
    setEditStatus(app.status);
    setEditNotes(app.stage_notes || '');
    setEditInterviewScore(app.interview_score ?? '');
    setEditPracticalScore(app.practical_score ?? '');
  };

  const handleSaveStageUpdate = async () => {
    if (!selectedAppForDetail) return;
    setUpdating(true);
    try {
      const updated = await recruitmentService.updateApplicationStage({
        applicationId: selectedAppForDetail.id,
        stage: editStage,
        status: editStatus,
        stageNotes: editNotes,
        interviewScore: editInterviewScore !== '' ? Number(editInterviewScore) : undefined,
        practicalScore: editPracticalScore !== '' ? Number(editPracticalScore) : undefined,
        actorId: profile?.id,
      });

      setApplications((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setSelectedAppForDetail(null);
    } catch (err: unknown) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal memperbarui status lamaran.', {
        type: 'danger',
        title: 'Kesalahan',
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleClearAllApplications = async () => {
    const confirmed = await showNativeConfirm(
      'Apakah Anda yakin ingin menghapus seluruh data pelamar dari sistem? Aksi ini akan membersihkan seluruh pipeline rekrutmen.',
      {
        title: 'Hapus Semua Data Pelamar',
        confirmText: 'Ya, Hapus Semua',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) return;

    recruitmentService.clearAllApplications();
    await loadData();
    showNativeAlert('Seluruh data pelamar rekrutmen berhasil dibersihkan dari sistem.', {
      type: 'info',
      title: 'Data Berhasil Dibersihkan',
    });
  };

  // Stats calculation
  const totalApplicants = applications.length;
  const adminStageCount = applications.filter((a) => a.pipeline_stage === 'administrasi').length;
  const shortlistCount = applications.filter((a) => a.pipeline_stage === 'shortlist').length;
  const interviewCount = applications.filter((a) => a.pipeline_stage === 'wawancara').length;
  const practicalCount = applications.filter((a) => a.pipeline_stage === 'tes_praktik').length;
  const hiredCount = applications.filter((a) => a.status === 'hired').length;
  const convertedCount = applications.filter((a) => a.status === 'converted').length;

  // Filtered applications
  const filteredApps = applications.filter((app) => {
    if (selectedStage !== 'all' && app.pipeline_stage !== selectedStage) return false;
    if (selectedJobId !== 'all' && app.job_id !== selectedJobId) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchName = app.applicant_name.toLowerCase().includes(q);
      const matchNo = app.application_no.toLowerCase().includes(q);
      const matchEmail = app.email.toLowerCase().includes(q);
      if (!matchName && !matchNo && !matchEmail) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        title="Manajemen Rekrutmen & Seleksi Calon Pegawai"
        description="Pipeline terpadu seleksi berkas, wawancara, tes praktik hingga konversi kandidat diterima ke direktori pegawai."
        icon={Users}
        actions={
          <div className="flex items-center gap-2">
            {applications.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllApplications}
                className="rounded-full bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline)] text-xs font-semibold px-3.5 py-2 inline-flex items-center gap-1.5 text-[var(--nx-danger)] hover:opacity-90 transition-opacity cursor-pointer"
                title="Hapus semua data pelamar dari sistem"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Data Pelamar</span>
              </button>
            )}
            <a
              href="/careers"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] text-xs font-semibold px-3.5 py-2 inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Buka Portal Karir Publik</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        }
      />

      {/* Success Notification Banner for Conversion */}
      {conversionSuccessMsg && (
        <div className="p-4 rounded-[20px] bg-[var(--nx-success-bg)] border border-[var(--nx-hairline-strong)] text-[var(--nx-text)] text-sm flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[var(--nx-success)] shrink-0" />
            <span>{conversionSuccessMsg}</span>
          </div>
          <button
            onClick={() => setConversionSuccessMsg(null)}
            className="text-xs text-[var(--nx-text-2)] hover:text-[var(--nx-text)] p-1 rounded-full cursor-pointer"
            aria-label="Tutup notifikasi"
            title="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Stats Counter Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3">
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-text-2)]">Total Pelamar</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-text)]">
            {totalApplicants}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-text-2)]">1. Administrasi</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-text-2)]">
            {adminStageCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-info)]">2. Shortlist</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-info)]">
            {shortlistCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-brand)]">3. Wawancara</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-brand)]">
            {interviewCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-warning)]">4. Praktik</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-warning)]">
            {practicalCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-success)]">5. Diterima (Hired)</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-success)]">
            {hiredCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1 col-span-2 sm:col-span-1 lg:col-span-1">
          <p className="text-[11px] font-medium text-[var(--nx-text-2)]">
            Dikonversi ke Pegawai
          </p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-text)]">
            {convertedCount}
          </p>
        </div>
      </div>

      {/* Main Container */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden">
        {/* Filters Bar */}
        <div className="p-3 sm:p-4 border-b border-[var(--nx-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[var(--nx-field)]">
          {/* Stage Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 bg-[var(--nx-surface-soft)] rounded-full border border-[var(--nx-hairline)] max-w-full">
            <button
              onClick={() => setSelectedStage('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                selectedStage === 'all'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)]'
              }`}
            >
              Semua Tahap
            </button>
            {Object.entries(PIPELINE_STAGES).map(([stageKey, meta]) => (
              <button
                key={stageKey}
                onClick={() => setSelectedStage(stageKey)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  selectedStage === stageKey
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)]'
                }`}
              >
                {meta.step}. {meta.label}
              </button>
            ))}
          </div>

          {/* Job Filter & Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <NativeSelect
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                size="sm"
                className="w-full sm:w-56"
              >
                <option value="all">Semua Posisi Lowongan</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.branch.toUpperCase()})
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="relative flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-[var(--nx-text-3)] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama / no. lamaran..."
                className="neuo-search-input rounded-full ps-8 pe-3 py-2 text-xs w-full sm:w-48 sm:focus:w-60 transition-all"
              />
            </div>
          </div>
        </div>

        {/* Applications Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-xs min-w-[850px]">
            <thead>
              <tr className="border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-text-2)] font-semibold uppercase tracking-wider text-[11px] whitespace-nowrap">
                <th className="py-3 px-4 min-w-[120px]">No. Registrasi</th>
                <th className="py-3 px-4 min-w-[180px]">Pelamar</th>
                <th className="py-3 px-4 min-w-[160px]">Posisi & Cabang</th>
                <th className="py-3 px-4 min-w-[130px]">Tahap Seleksi</th>
                <th className="py-3 px-4 text-center min-w-[90px]">Wawancara</th>
                <th className="py-3 px-4 text-center min-w-[90px]">Praktik</th>
                <th className="py-3 px-4 min-w-[100px]">Status</th>
                <th className="py-3 px-4 text-end min-w-[130px]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nx-hairline)]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--nx-text-3)]">
                    Memuat data pelamar...
                  </td>
                </tr>
              ) : filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--nx-text-3)]">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <Users className="w-8 h-8 text-[var(--nx-text-3)] stroke-1" />
                      <p className="font-semibold text-[var(--nx-text)] text-sm">Belum Ada Pelamar</p>
                      <p className="text-xs text-[var(--nx-text-2)] max-w-sm">
                        Seluruh data pelamar telah dibersihkan. Pelamar baru yang mendaftar melalui Portal Karir Publik akan muncul di sini.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredApps.map((app) => (
                  <tr
                    key={app.id}
                    className="hover:bg-[var(--nx-field)] transition-colors"
                  >
                    <td className="py-3 px-4 nx-tabular font-bold text-[var(--nx-text)]">
                      {app.application_no}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[var(--nx-text)]">
                        {app.applicant_name}
                      </p>
                      <p className="text-[11px] text-[var(--nx-text-2)] nx-tabular">
                        {app.email} • {app.phone}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[var(--nx-text)]">
                        {app.job?.title || 'Posisi Pondok'}
                      </p>
                      <span className="text-[10px] text-[var(--nx-text-3)] uppercase tracking-wide">
                        {app.branch_preference === 'ikhwan' ? 'Cabang Ikhwan' : 'Cabang Akhwat'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--nx-surface-soft)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                        {PIPELINE_STAGES[app.pipeline_stage]?.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-semibold nx-tabular">
                      {app.interview_score !== null && app.interview_score !== undefined ? (
                        <span className="text-[var(--nx-brand)] font-bold">
                          {app.interview_score}
                        </span>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-semibold nx-tabular">
                      {app.practical_score !== null && app.practical_score !== undefined ? (
                        <span className="text-[var(--nx-brand)] font-bold">
                          {app.practical_score}
                        </span>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-surface-soft)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            app.status === 'hired'
                              ? 'bg-[var(--nx-success)]'
                              : app.status === 'converted'
                              ? 'bg-[var(--nx-brand)]'
                              : app.status === 'rejected'
                              ? 'bg-[var(--nx-danger)]'
                              : 'bg-[var(--nx-text-3)]'
                          }`}
                        />
                        <span>
                          {app.status === 'hired'
                            ? 'Diterima'
                            : app.status === 'converted'
                            ? 'Dikonversi'
                            : app.status === 'rejected'
                            ? 'Ditolak'
                            : app.status}
                        </span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenDetailModal(app)}
                          className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold py-1 px-3 text-xs inline-flex items-center transition-colors cursor-pointer"
                        >
                          Review / Nilai
                        </button>

                        {app.status === 'hired' && !app.converted_employee_id && (
                          <button
                            onClick={() => setSelectedAppForConversion(app)}
                            className="rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 font-semibold py-1 px-3 text-xs inline-flex items-center gap-1 transition-opacity cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Konversi ke Pegawai</span>
                          </button>
                        )}

                        {app.converted_employee_id && (
                          <span className="text-[11px] text-[var(--nx-success)] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Pegawai Aktif</span>
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review & Update Stage Modal */}
      {selectedAppForDetail && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/45 overflow-y-auto"
          >
            <div className="rounded-t-[28px] sm:rounded-[24px] max-w-xl w-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
              <div>
                <span className="text-[11px] nx-tabular font-bold text-[var(--nx-brand)]">
                  {selectedAppForDetail.application_no}
                </span>
                <h3 className="text-base font-bold text-[var(--nx-text)]">
                  Evaluasi & Tahap Seleksi Pelamar
                </h3>
              </div>
              <button
                onClick={() => setSelectedAppForDetail(null)}
                className="w-8 h-8 rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] inline-flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Tutup modal"
                title="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Candidate Card Summary */}
            <div className="p-3.5 bg-[var(--nx-field)] rounded-2xl border border-[var(--nx-hairline)] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-[var(--nx-text)]">
                  {selectedAppForDetail.applicant_name}
                </span>
                <span className="text-[var(--nx-text-2)] nx-tabular">{selectedAppForDetail.phone}</span>
              </div>
              <p className="text-[var(--nx-text-2)]">
                Pendidikan: <strong className="text-[var(--nx-text)]">{selectedAppForDetail.education || '-'}</strong>
              </p>
              {selectedAppForDetail.cover_letter && (
                <p className="text-[var(--nx-text-2)] italic">
                  "{selectedAppForDetail.cover_letter}"
                </p>
              )}
              <div className="pt-2 flex items-center justify-between border-t border-[var(--nx-hairline)]">
                <span className="text-[11px] text-[var(--nx-text-3)] nx-tabular">
                  File CV: {selectedAppForDetail.cv_file_name || 'CV Dokumen'}
                </span>
                <button
                  onClick={() =>
                    showNativeAlert(`Mengunduh file: ${selectedAppForDetail.cv_path}`, {
                      title: 'Unduh CV',
                      type: 'info',
                    })
                  }
                  className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] py-1 px-2.5 text-[11px] inline-flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh CV</span>
                </button>
              </div>
            </div>

            {/* Inputs: Stage & Status */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[var(--nx-text-2)] font-medium block mb-1">
                  Tahap Pipeline
                </label>
                <NativeSelect
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value as PipelineStage)}
                  fullWidth
                >
                  <option value="administrasi">1. Seleksi Administrasi</option>
                  <option value="shortlist">2. Shortlist Berkas</option>
                  <option value="wawancara">3. Wawancara (Interview)</option>
                  <option value="tes_praktik">4. Tes Praktik / Microteaching</option>
                  <option value="keputusan">5. Keputusan Akhir</option>
                </NativeSelect>
              </div>

              <div>
                <label className="text-[var(--nx-text-2)] font-medium block mb-1">
                  Status Pelamar
                </label>
                <NativeSelect
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ApplicationStatus)}
                  fullWidth
                >
                  <option value="applied">Applied (Baru)</option>
                  <option value="screening">Screening</option>
                  <option value="shortlist">Shortlisted</option>
                  <option value="interview">Dalam Wawancara</option>
                  <option value="practical_test">Tes Praktik</option>
                  <option value="hired">Diterima (Hired)</option>
                  <option value="rejected">Ditolak (Rejected)</option>
                  <option value="withdrawn">Mengundurkan Diri</option>
                </NativeSelect>
              </div>
            </div>

            {/* Scores (Interview & Practical) */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[var(--nx-text-2)] font-medium block mb-1">
                  Nilai Wawancara (0 - 100)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={editInterviewScore}
                  onChange={(e) =>
                    setEditInterviewScore(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  placeholder="e.g. 85"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                />
              </div>

              <div>
                <label className="text-[var(--nx-text-2)] font-medium block mb-1">
                  Nilai Tes Praktik / Hafalan (0 - 100)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={editPracticalScore}
                  onChange={(e) =>
                    setEditPracticalScore(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  placeholder="e.g. 90"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                />
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="text-[var(--nx-text-2)] font-medium block mb-1 text-xs">
                Catatan Penilai / Asatidz Pewawancara
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Catatan hasil verifikasi sanad, akhlak, atau penguasaan materi..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] resize-none"
              />
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--nx-hairline)]">
              <button
                type="button"
                onClick={() => setSelectedAppForDetail(null)}
                className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveStageUpdate}
                disabled={updating}
                className="rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-5 py-2 text-xs font-semibold disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {updating ? 'Menyimpan...' : 'Simpan Pembaruan'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Candidate Conversion Modal */}
      {selectedAppForConversion && (
        <CandidateConversionModal
          application={selectedAppForConversion}
          isOpen={Boolean(selectedAppForConversion)}
          onClose={() => setSelectedAppForConversion(null)}
          onSuccess={(employeeCode) => {
            setConversionSuccessMsg(
              `Alhamdulillah! Kandidat ${selectedAppForConversion.applicant_name} berhasil dikonversi menjadi Pegawai Aktif dengan NIP ${employeeCode}. Data otomatis tersedia di Employee Directory.`
            );
            loadData();
          }}
        />
      )}
    </div>
  );
};
