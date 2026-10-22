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
import {
  Users,
  Search,
  CheckCircle2,
  UserCheck,
  Download,
  ExternalLink,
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
      alert(err instanceof Error ? err.message : 'Gagal memperbarui status lamaran.');
    } finally {
      setUpdating(false);
    }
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
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Users className="w-7 h-7 text-emerald-600" />
            <span>Manajemen Rekrutmen & Seleksi Calon Pegawai</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pipeline terpadu seleksi berkas, wawancara, tes praktik hingga konversi kandidat diterima
            ke direktori pegawai.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/careers"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl hover:bg-emerald-100 transition-colors"
          >
            <span>Buka Portal Karir Publik</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Success Notification Banner for Conversion */}
      {conversionSuccessMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-sm flex items-center justify-between shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <span>{conversionSuccessMsg}</span>
          </div>
          <button
            onClick={() => setConversionSuccessMsg(null)}
            className="text-xs text-emerald-700 hover:text-emerald-900 font-semibold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Stats Counter Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-medium text-slate-500">Total Pelamar</p>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
            {totalApplicants}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-medium text-slate-500">1. Administrasi</p>
          <p className="text-xl font-bold text-slate-700 dark:text-slate-300 mt-0.5">
            {adminStageCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-medium text-blue-600">2. Shortlist</p>
          <p className="text-xl font-bold text-blue-700 dark:text-blue-400 mt-0.5">
            {shortlistCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-medium text-indigo-600">3. Wawancara</p>
          <p className="text-xl font-bold text-indigo-700 dark:text-indigo-400 mt-0.5">
            {interviewCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-medium text-purple-600">4. Praktik</p>
          <p className="text-xl font-bold text-purple-700 dark:text-purple-400 mt-0.5">
            {practicalCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-medium text-emerald-600">5. Diterima (Hired)</p>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
            {hiredCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/30 dark:bg-emerald-950/20 shadow-sm">
          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            Dikonversi ke Pegawai
          </p>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
            {convertedCount}
          </p>
        </div>
      </div>

      {/* Main Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Filters Bar */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/20">
          {/* Stage Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto p-1 bg-slate-200/60 dark:bg-slate-800 rounded-xl">
            <button
              onClick={() => setSelectedStage('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                selectedStage === 'all'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Semua Tahap
            </button>
            {Object.entries(PIPELINE_STAGES).map(([stageKey, meta]) => (
              <button
                key={stageKey}
                onClick={() => setSelectedStage(stageKey)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                  selectedStage === stageKey
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {meta.step}. {meta.label}
              </button>
            ))}
          </div>

          {/* Job Filter & Search */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <select
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                className="pl-3 pr-8 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
              >
                <option value="all">Semua Posisi Lowongan</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.branch.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama / no. lamaran..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 w-48 focus:w-60 transition-all"
              />
            </div>
          </div>
        </div>

        {/* Applications Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-slate-500 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">No. Registrasi</th>
                <th className="py-3 px-4">Pelamar</th>
                <th className="py-3 px-4">Posisi & Cabang</th>
                <th className="py-3 px-4">Tahap Seleksi</th>
                <th className="py-3 px-4 text-center">Wawancara</th>
                <th className="py-3 px-4 text-center">Praktik</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    Memuat data pelamar...
                  </td>
                </tr>
              ) : filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    Tidak ada pelamar pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredApps.map((app) => (
                  <tr
                    key={app.id}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-slate-800 dark:text-slate-200">
                      {app.application_no}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {app.applicant_name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {app.email} • {app.phone}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {app.job?.title || 'Posisi Pondok'}
                      </p>
                      <span className="text-[10px] text-slate-400 uppercase tracking-wide">
                        {app.branch_preference === 'ikhwan' ? 'Cabang Ikhwan' : 'Cabang Akhwat'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {PIPELINE_STAGES[app.pipeline_stage]?.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-semibold">
                      {app.interview_score !== null && app.interview_score !== undefined ? (
                        <span className="text-indigo-600 dark:text-indigo-400">
                          {app.interview_score}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-semibold">
                      {app.practical_score !== null && app.practical_score !== undefined ? (
                        <span className="text-purple-600 dark:text-purple-400">
                          {app.practical_score}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                          app.status === 'hired'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300'
                            : app.status === 'converted'
                            ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/80 dark:text-teal-300 border border-teal-300'
                            : app.status === 'rejected'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {app.status === 'hired'
                          ? 'Diterima'
                          : app.status === 'converted'
                          ? 'Dikonversi'
                          : app.status === 'rejected'
                          ? 'Ditolak'
                          : app.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5">
                      <button
                        onClick={() => handleOpenDetailModal(app)}
                        className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors border border-slate-200 dark:border-slate-700"
                      >
                        Review / Nilai
                      </button>

                      {app.status === 'hired' && !app.converted_employee_id && (
                        <button
                          onClick={() => setSelectedAppForConversion(app)}
                          className="px-3 py-1 text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-lg shadow-sm shadow-emerald-600/20 transition-all inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Konversi ke Pegawai</span>
                        </button>
                      )}

                      {app.converted_employee_id && (
                        <span className="text-[11px] text-teal-600 dark:text-teal-400 font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Pegawai Aktif</span>
                        </span>
                      )}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {selectedAppForDetail.application_no}
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Evaluasi & Tahap Seleksi Pelamar
                </h3>
              </div>
              <button
                onClick={() => setSelectedAppForDetail(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                ✕
              </button>
            </div>

            {/* Candidate Card Summary */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {selectedAppForDetail.applicant_name}
                </span>
                <span className="text-slate-500">{selectedAppForDetail.phone}</span>
              </div>
              <p className="text-slate-500">
                Pendidikan: <strong>{selectedAppForDetail.education || '-'}</strong>
              </p>
              {selectedAppForDetail.cover_letter && (
                <p className="text-slate-600 dark:text-slate-400 italic">
                  "{selectedAppForDetail.cover_letter}"
                </p>
              )}
              <div className="pt-2 flex items-center justify-between border-t border-slate-200 dark:border-slate-700">
                <span className="text-[11px] text-slate-400">
                  File CV: {selectedAppForDetail.cv_file_name || 'CV Dokumen'}
                </span>
                <button
                  onClick={() => alert(`Mengunduh file: ${selectedAppForDetail.cv_path}`)}
                  className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh CV</span>
                </button>
              </div>
            </div>

            {/* Inputs: Stage & Status */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                  Tahap Pipeline
                </label>
                <select
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value as PipelineStage)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
                >
                  <option value="administrasi">1. Seleksi Administrasi</option>
                  <option value="shortlist">2. Shortlist Berkas</option>
                  <option value="wawancara">3. Wawancara (Interview)</option>
                  <option value="tes_praktik">4. Tes Praktik / Microteaching</option>
                  <option value="keputusan">5. Keputusan Akhir</option>
                </select>
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                  Status Pelamar
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ApplicationStatus)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
                >
                  <option value="applied">Applied (Baru)</option>
                  <option value="screening">Screening</option>
                  <option value="shortlist">Shortlisted</option>
                  <option value="interview">Dalam Wawancara</option>
                  <option value="practical_test">Tes Praktik</option>
                  <option value="hired">Diterima (Hired)</option>
                  <option value="rejected">Ditolak (Rejected)</option>
                  <option value="withdrawn">Mengundurkan Diri</option>
                </select>
              </div>
            </div>

            {/* Scores (Interview & Practical) */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                />
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                />
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1 text-xs">
                Catatan Penilai / Asatidz Pewawancara
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Catatan hasil verifikasi sanad, akhlak, atau penguasaan materi..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 resize-none"
              />
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedAppForDetail(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveStageUpdate}
                disabled={updating}
                className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all shadow-md shadow-emerald-600/20"
              >
                {updating ? 'Menyimpan...' : 'Simpan Pembaruan'}
              </button>
            </div>
          </div>
        </div>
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
