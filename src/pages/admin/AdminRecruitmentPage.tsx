// src/pages/admin/AdminRecruitmentPage.tsx
// Internal Recruitment & Pipeline Portal for Super Admin, Admin HR, and Kepala Divisi Terkait

import React, { useState, useEffect, useRef } from 'react';
import {
  JobApplication,
  JobPosting,
  JobPostingStatus,
  PipelineStage,
  ApplicationStatus,
} from '@/types/recruitment';
import { recruitmentService } from '@/services/recruitmentService';
import {
  EMPLOYMENT_TYPE_LABELS,
  JOB_STATUS_LABELS,
  PIPELINE_STAGES,
  RECRUITMENT_BRANCH_LABELS,
} from '@/utils/recruitmentEngine';
import { CandidateConversionModal } from '@/components/recruitment/CandidateConversionModal';
import { JobPostingFormModal } from '@/components/recruitment/JobPostingFormModal';
import { useAuthStore } from '@/stores/useAuthStore';
import { PageHeader, ModalPortal } from '@/components/common';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { TableRowSkeleton } from '@/components/feedback/LoadingSkeleton';
import { showNativeAlert, showNativeConfirm } from '@/stores/useNativeModalStore';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';
import {
  Users,
  Search,
  CheckCircle2,
  UserCheck,
  Download,
  ExternalLink,
  Trash2,
  X,
  Plus,
  Briefcase,
  Calendar,
  Pencil,
  Power,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';

export const AdminRecruitmentPage: React.FC = () => {
  const { profile, roles } = useAuthStore();
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Role authorization (mirrors PostgreSQL RLS policy job_postings_manage_hardened)
  const canManageJobs = roles.some((r) =>
    ['super_admin', 'admin_hr', 'recruiter'].includes(r.role_code)
  );

  // Filters
  const [selectedStage, setSelectedStage] = useState<string>('all');
  const [selectedJobId, setSelectedJobId] = useState<string>('all');
  const [selectedJobStatusFilter, setSelectedJobStatusFilter] = useState<'all' | JobPostingStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [isJobModalOpen, setIsJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobPosting | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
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
  const detailDialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen: Boolean(selectedAppForDetail),
    onClose: () => setSelectedAppForDetail(null),
    containerRef: detailDialogCardRef,
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [jobsData, appsData] = await Promise.all([
        recruitmentService.getManageableJobs(),
        recruitmentService.getApplications(),
      ]);
      setJobs(jobsData);
      setApplications(appsData);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memuat data rekrutmen dan lowongan pekerjaan. Silakan coba lagi.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateJobModal = () => {
    setEditingJob(null);
    setIsJobModalOpen(true);
  };

  const handleOpenEditJobModal = (job: JobPosting) => {
    setEditingJob(job);
    setIsJobModalOpen(true);
  };

  const handleJobSaved = (savedJob: JobPosting, isEdit: boolean) => {
    setJobs((prev) => {
      if (isEdit) {
        return prev.map((j) => (j.id === savedJob.id ? savedJob : j));
      }
      return [savedJob, ...prev.filter((j) => j.id !== savedJob.id)];
    });
    setConversionSuccessMsg(
      isEdit
        ? `Lowongan "${savedJob.title}" berhasil diperbarui (${JOB_STATUS_LABELS[savedJob.status]}).`
        : savedJob.status === 'published'
        ? `Lowongan "${savedJob.title}" berhasil dibuka dan ditayangkan di Portal Karir Publik (/careers).`
        : `Lowongan "${savedJob.title}" berhasil disimpan dengan status ${JOB_STATUS_LABELS[savedJob.status]}.`
    );
  };

  const handleToggleJobStatus = async (job: JobPosting) => {
    const nextStatus: JobPostingStatus = job.status === 'published' ? 'closed' : 'published';
    if (nextStatus === 'closed') {
      const confirmed = await showNativeConfirm(
        `Tutup lowongan "${job.title}"? Lowongan yang ditutup tidak akan tampil lagi di Portal Karir Publik, namun data pelamar tetap tersimpan.`,
        {
          title: 'Tutup Lowongan Pekerjaan',
          confirmText: 'Ya, Tutup Lowongan',
          cancelText: 'Batal',
        }
      );
      if (!confirmed) return;
    }

    setBusyJobId(job.id);
    try {
      const updated = await recruitmentService.updateJobPostingStatus(
        job.id,
        nextStatus,
        profile?.id
      );
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? { ...j, ...updated } : j)));
      setConversionSuccessMsg(
        nextStatus === 'published'
          ? `Lowongan "${updated.title}" kembali dibuka dan tayang di Portal Karir Publik.`
          : `Lowongan "${updated.title}" berhasil ditutup.`
      );
    } catch (err: unknown) {
      showNativeAlert(
        err instanceof Error ? err.message : 'Gagal memperbarui status lowongan pekerjaan.',
        {
          type: 'danger',
          title: 'Kesalahan',
        }
      );
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDeleteJob = async (job: JobPosting) => {
    const confirmed = await showNativeConfirm(
      `Hapus permanen lowongan "${job.title}"? Tindakan ini tidak dapat dibatalkan.`,
      {
        title: 'Hapus Lowongan Pekerjaan',
        confirmText: 'Ya, Hapus Permanen',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) return;

    setBusyJobId(job.id);
    try {
      await recruitmentService.deleteJobPosting(job.id, profile?.id);
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
      if (selectedJobId === job.id) {
        setSelectedJobId('all');
      }
      setConversionSuccessMsg(`Lowongan "${job.title}" berhasil dihapus dari sistem.`);
    } catch (err: unknown) {
      showNativeAlert(
        err instanceof Error ? err.message : 'Gagal menghapus lowongan pekerjaan.',
        {
          type: 'danger',
          title: 'Kesalahan',
        }
      );
    } finally {
      setBusyJobId(null);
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

  // Filtered jobs for vacancy management panel
  const openJobsCount = jobs.filter((j) => j.status === 'published').length;
  const filteredJobs = jobs.filter((job) => {
    if (selectedJobStatusFilter !== 'all' && job.status !== selectedJobStatusFilter) return false;
    return true;
  });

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
          <div className="flex flex-wrap items-center gap-2">
            {canManageJobs && (
              <button
                type="button"
                onClick={handleOpenCreateJobModal}
                data-testid="open-create-job-modal-btn"
                className="h-9 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Buka Lowongan Pekerjaan</span>
              </button>
            )}
            {applications.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllApplications}
                className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] active:scale-[0.98] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 text-[var(--nx-ink)] transition-all cursor-pointer"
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
              className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] active:scale-[0.98] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 transition-all"
            >
              <span>Buka Portal Karir Publik</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        }
      />

      {/* Load Error Banner with Retry */}
      {loadError && (
        <div
          role="alert"
          className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-sm flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="h-8 px-3.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* Success Notification Banner for Conversion */}
      {conversionSuccessMsg && (
        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-sm flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            <span>{conversionSuccessMsg}</span>
          </div>
          <button
            onClick={() => setConversionSuccessMsg(null)}
            className="text-xs text-[var(--nx-ink)] p-1 rounded-full cursor-pointer"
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
          <p className="text-[11px] font-medium text-[var(--nx-ink)]">Total Pelamar</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-ink)]">
            {totalApplicants}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-ink)]">1. Administrasi</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-ink)]">
            {adminStageCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-ink)]">2. Shortlist</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-ink)]">
            {shortlistCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-ink)]">3. Wawancara</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-ink)]">
            {interviewCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-ink)]">4. Praktik</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-ink)]">
            {practicalCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1">
          <p className="text-[11px] font-medium text-[var(--nx-ink)]">5. Diterima (Hired)</p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-ink)]">
            {hiredCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-3.5 space-y-1 col-span-2 sm:col-span-1 lg:col-span-1">
          <p className="text-[11px] font-medium text-[var(--nx-ink)]">
            Dikonversi ke Pegawai
          </p>
          <p className="text-xl font-bold nx-tabular text-[var(--nx-ink)]">
            {convertedCount}
          </p>
        </div>
      </div>

      {/* Job Vacancies Management Section */}
      <div
        data-testid="job-vacancies-section"
        className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden"
      >
        <div className="p-3.5 sm:p-4 border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Briefcase className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--nx-ink)] tracking-tight">
                Daftar Lowongan Pekerjaan
              </h2>
              <p className="text-[11px] text-[var(--nx-ink)] opacity-75 nx-tabular">
                {openJobsCount} dibuka publik • {jobs.length} total lowongan tercatat
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'published', label: 'Dibuka' },
                  { id: 'draft', label: 'Draft' },
                  { id: 'closed', label: 'Ditutup' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedJobStatusFilter(tab.id)}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-full whitespace-nowrap transition-colors cursor-pointer ${
                    selectedJobStatusFilter === tab.id
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          {loading ? (
            <div className="py-6 text-center text-xs text-[var(--nx-ink)] opacity-75">
              Memuat daftar lowongan pekerjaan...
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="py-8 px-4 text-center flex flex-col items-center justify-center space-y-2.5">
              <Briefcase className="w-7 h-7 text-[var(--nx-ink)] stroke-1" />
              <p className="text-sm font-semibold text-[var(--nx-ink)]">
                {jobs.length === 0
                  ? 'Belum Ada Lowongan Pekerjaan'
                  : 'Tidak Ada Lowongan pada Filter Ini'}
              </p>
              <p className="text-xs text-[var(--nx-ink)] opacity-75 max-w-md">
                {jobs.length === 0
                  ? 'Klik tombol "Buka Lowongan Pekerjaan" untuk menayangkan lowongan baru ke Portal Karir Publik.'
                  : 'Ubah filter status di atas atau buka lowongan pekerjaan baru.'}
              </p>
              {canManageJobs && jobs.length === 0 && (
                <button
                  type="button"
                  onClick={handleOpenCreateJobModal}
                  className="mt-1 h-9 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Buka Lowongan Pertama</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredJobs.map((job) => {
                const jobApplicantCount = applications.filter((a) => a.job_id === job.id).length;
                const isBusy = busyJobId === job.id;
                return (
                  <div
                    key={job.id}
                    data-testid={`job-vacancy-card-${job.id}`}
                    className="rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 sm:p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--nx-ink)] leading-snug">
                          {job.title}
                        </h3>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[11px] font-semibold text-[var(--nx-ink)] shrink-0">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              job.status === 'published'
                                ? 'bg-[var(--nx-ink)]'
                                : 'border border-[var(--nx-ink)] bg-transparent'
                            }`}
                          />
                          <span>{JOB_STATUS_LABELS[job.status]}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--nx-ink)] opacity-80">
                        <span>{RECRUITMENT_BRANCH_LABELS[job.branch]}</span>
                        <span>•</span>
                        <span>{EMPLOYMENT_TYPE_LABELS[job.employment_type]}</span>
                        <span>•</span>
                        <span className="nx-tabular font-medium">Kuota {job.headcount} orang</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--nx-ink)] opacity-80 nx-tabular">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>Batas: {job.deadline}</span>
                        </span>
                        <span>•</span>
                        <span>{jobApplicantCount} pelamar</span>
                        {job.compensation_range && (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[220px]">{job.compensation_range}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {canManageJobs && (
                      <div className="pt-2.5 border-t border-[var(--nx-hairline)] flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOpenEditJobModal(job)}
                          className="h-8 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-[11px] font-semibold inline-flex items-center gap-1 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleJobStatus(job)}
                          className="h-8 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-[11px] font-semibold inline-flex items-center gap-1 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                        >
                          <Power className="w-3 h-3" />
                          <span>
                            {job.status === 'published' ? 'Tutup Lowongan' : 'Publikasikan'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteJob(job)}
                          className="h-8 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-[11px] font-semibold inline-flex items-center gap-1 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                          aria-label={`Hapus lowongan ${job.title}`}
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main Container */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden">
        {/* Filters Bar */}
        <div className="p-3 sm:p-4 border-b border-[var(--nx-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[var(--nx-field)]">
          {/* Stage Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1.5 bg-[var(--nx-surface)] rounded-full border border-[var(--nx-hairline)] max-w-full">
            <button
              onClick={() => setSelectedStage('all')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                selectedStage === 'all'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              Semua Tahap
            </button>
            {Object.entries(PIPELINE_STAGES).map(([stageKey, meta]) => (
              <button
                key={stageKey}
                onClick={() => setSelectedStage(stageKey)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  selectedStage === stageKey
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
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
              <Search className="w-3.5 h-3.5 text-[var(--nx-ink)] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama / no. lamaran..."
                className="neuo-search-input rounded-full ps-8 pe-3 py-2 text-xs text-[var(--nx-ink)] w-full sm:w-48 sm:focus:w-60 transition-all"
              />
            </div>
          </div>
        </div>

        {/* Applications Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-xs min-w-[850px]">
            <thead>
              <tr className="border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-ink)] font-semibold uppercase tracking-wider text-[11px] whitespace-nowrap">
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
                <TableRowSkeleton columns={8} rows={5} label="Memuat data pelamar..." />
              ) : filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--nx-ink)]">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <Users className="w-8 h-8 text-[var(--nx-ink)] stroke-1" />
                      <p className="font-semibold text-[var(--nx-ink)] text-sm">Belum Ada Pelamar</p>
                      <p className="text-xs text-[var(--nx-ink)] max-w-sm">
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
                    <td className="py-3 px-4 nx-tabular font-bold text-[var(--nx-ink)]">
                      {app.application_no}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[var(--nx-ink)]">
                        {app.applicant_name}
                      </p>
                      <p className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                        {app.email} • {app.phone}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[var(--nx-ink)]">
                        {app.job?.title || 'Posisi Pondok'}
                      </p>
                      <span className="text-[10px] text-[var(--nx-ink)] uppercase tracking-wide">
                        {app.branch_preference === 'ikhwan' ? 'Cabang Ikhwan' : 'Cabang Akhwat'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                        {PIPELINE_STAGES[app.pipeline_stage]?.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-semibold nx-tabular">
                      {app.interview_score !== null && app.interview_score !== undefined ? (
                        <span className="text-[var(--nx-ink)] font-bold">
                          {app.interview_score}
                        </span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-semibold nx-tabular">
                      {app.practical_score !== null && app.practical_score !== undefined ? (
                        <span className="text-[var(--nx-ink)] font-bold">
                          {app.practical_score}
                        </span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--nx-ink)]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            app.status === 'hired' || app.status === 'converted'
                              ? 'bg-[var(--nx-ink)]'
                              : 'border border-[var(--nx-ink)] bg-transparent'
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
                          className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold py-1 px-3 text-xs inline-flex items-center transition-colors cursor-pointer"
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
                          <span className="text-[11px] text-[var(--nx-ink)] font-semibold inline-flex items-center gap-1">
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
            <div
              ref={detailDialogCardRef}
              tabIndex={-1}
              className="rounded-t-[28px] sm:rounded-[24px] max-w-xl w-full max-h-[92dvh] flex flex-col overflow-hidden bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] focus:outline-none"
            >
            <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] px-6 pt-5 pb-3 shrink-0">
              <div>
                <span className="text-[11px] nx-tabular font-bold text-[var(--nx-ink)]">
                  {selectedAppForDetail.application_no}
                </span>
                <h3 className="text-base font-bold text-[var(--nx-ink)]">
                  Evaluasi & Tahap Seleksi Pelamar
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppForDetail(null)}
                className="w-8 h-8 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Tutup modal"
                title="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveStageUpdate();
              }}
              className="overflow-y-auto flex-1 px-6 py-4 space-y-5"
            >

            {/* Candidate Card Summary */}
            <div className="p-3.5 bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-[var(--nx-ink)]">
                  {selectedAppForDetail.applicant_name}
                </span>
                <span className="text-[var(--nx-ink)] nx-tabular">{selectedAppForDetail.phone}</span>
              </div>
              <p className="text-[var(--nx-ink)]">
                Pendidikan: <strong className="text-[var(--nx-ink)]">{selectedAppForDetail.education || '-'}</strong>
              </p>
              {selectedAppForDetail.cover_letter && (
                <p className="text-[var(--nx-ink)] italic">
                  "{selectedAppForDetail.cover_letter}"
                </p>
              )}
              <div className="pt-2 flex items-center justify-between border-t border-[var(--nx-hairline)]">
                <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                  File CV: {selectedAppForDetail.cv_file_name || 'CV Dokumen'}
                </span>
                <button
                  onClick={() =>
                    showNativeAlert(`Mengunduh file: ${selectedAppForDetail.cv_path}`, {
                      title: 'Unduh CV',
                      type: 'info',
                    })
                  }
                  className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] py-1 px-2.5 text-[11px] inline-flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh CV</span>
                </button>
              </div>
            </div>

            {/* Inputs: Stage & Status */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[var(--nx-ink)] font-medium block mb-1">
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
                <label className="text-[var(--nx-ink)] font-medium block mb-1">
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
                <label className="text-[var(--nx-ink)] font-medium block mb-1">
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
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] font-semibold nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                />
              </div>

              <div>
                <label className="text-[var(--nx-ink)] font-medium block mb-1">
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
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] font-semibold nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                />
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="text-[var(--nx-ink)] font-medium block mb-1 text-xs">
                Catatan Penilai / Asatidz Pewawancara
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Catatan hasil verifikasi sanad, akhlak, atau penguasaan materi..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)] placeholder:opacity-55 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] resize-none"
              />
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--nx-hairline)]">
              <button
                type="button"
                onClick={() => setSelectedAppForDetail(null)}
                className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updating}
                className="rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-5 py-2 text-xs font-semibold disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {updating ? 'Menyimpan...' : 'Simpan Pembaruan'}
              </button>
            </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Open / Edit Job Vacancy Modal */}
      <JobPostingFormModal
        isOpen={isJobModalOpen}
        initialJob={editingJob}
        onClose={() => {
          setIsJobModalOpen(false);
          setEditingJob(null);
        }}
        onSuccess={handleJobSaved}
      />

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
