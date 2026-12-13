// src/pages/public/PublicCareersPage.tsx
// Public Careers Portal & Application Submission for Yayasan Ponpes At Tibyan (No Login Required)
// [Prinsip: 01. User Experience] - Memastikan pemulihan galat eksplisit (tidak menelan error secara diam-diam).
// [Prinsip: 08. User Journey] - Alur lengkap dari pencarian posisi, pengisian dengan auto-save, validasi real-time, hingga bukti registrasi.

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { JobPosting, ApplicationSubmissionPayload } from '@/types/recruitment';
import { recruitmentService } from '@/services/recruitmentService';
import { validateCvFile } from '@/utils/recruitmentEngine';
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Copy,
  FileText,
  Search,
  UploadCloud,
  Users,
  AlertCircle,
  FileCheck,
  Check,
  X,
  RotateCcw,
} from 'lucide-react';
import { RiBuilding2Line, RiHandHeartLine } from '@remixicon/react';
import { NativeSelect } from '@/components/ui';
import { ModalPortal } from '@/components/common';
import { SectionLoadingState } from '@/components/feedback/LoadingSkeleton';
import {
  SkipToContentLink,
  NetworkStatusBanner,
  StepperTimeline,
  FieldValidationHint,
  SitemapIndex,
} from '@/components/ux';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';
import { useFormAutoSave } from '@/hooks/useFormAutoSave';
import { uxTelemetryService } from '@/services/uxTelemetryService';

export const PublicCareersPage: React.FC = () => {
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [loading, setLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 180);
  const [selectedJob, setSelectedJob] = useState<JobPosting | null>(null);

  // Application form modal state
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [applicantName, setApplicantName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [branchPreference, setBranchPreference] = useState<'ikhwan' | 'akhwat'>('ikhwan');
  const [education, setEducation] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [touchedFields, setTouchedFields] = useState<{
    name: boolean;
    email: boolean;
    phone: boolean;
  }>({ name: false, email: false, phone: false });

  // Submission state & feedback
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cvError, setCvError] = useState<string | null>(null);
  const [successApplicationNo, setSuccessApplicationNo] = useState<string | null>(null);
  const [copiedAppNo, setCopiedAppNo] = useState(false);

  const applyDialogRef = useRef<HTMLDivElement>(null);
  const successDialogRef = useRef<HTMLDivElement>(null);

  interface CareerDraftPayload {
    applicantName: string;
    email: string;
    phone: string;
    gender: 'L' | 'P';
    branchPreference: 'ikhwan' | 'akhwat';
    education: string;
    coverLetter: string;
  }

  const careerDraftState = useMemo<CareerDraftPayload>(
    () => ({
      applicantName,
      email,
      phone,
      gender,
      branchPreference,
      education,
      coverLetter,
    }),
    [applicantName, email, phone, gender, branchPreference, education, coverLetter]
  );

  const isCareerDraftDirty = Boolean(
    applicantName.trim() || email.trim() || phone.trim() || education.trim() || coverLetter.trim()
  );

  const {
    hasSavedDraft,
    lastAutoSavedAt,
    restoreDraft,
    dismissDraftPrompt,
    clearDraft,
  } = useFormAutoSave<CareerDraftPayload>({
    storageKey: `tibyan_draft_career_${selectedJob?.id || 'general'}`,
    data: careerDraftState,
    step: cvFile ? 'cv' : education.trim() || coverLetter.trim() ? 'background' : 'identity',
    enabled: applyModalOpen,
    isDirty: isCareerDraftDirty,
  });

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setJobsError(null);
    try {
      const data = await recruitmentService.getPublicJobs({
        branch: selectedBranch,
      });
      setJobs(data);
    } catch (err: unknown) {
      // [Prinsip: 01. User Experience] & [Prinsip: 19. Empathy Map] - Ekspos status galat beserta tombol muat ulang alih-alih menelan error
      setJobsError(
        err instanceof Error && err.message
          ? err.message
          : 'Daftar lowongan belum dapat dimuat saat ini karena gangguan koneksi sementara.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedBranch]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleCloseApplyModal = useCallback(() => {
    if (applyModalOpen) {
      uxTelemetryService.recordFunnelDropOff(
        'public_career_apply',
        cvFile ? 'document_upload' : 'applicant_details',
        cvFile ? 2 : 0
      );
    }
    setApplyModalOpen(false);
  }, [applyModalOpen, cvFile]);

  useDialogAccessibility({
    isOpen: applyModalOpen,
    onClose: handleCloseApplyModal,
    containerRef: applyDialogRef,
  });

  useDialogAccessibility({
    isOpen: Boolean(successApplicationNo),
    onClose: () => setSuccessApplicationNo(null),
    containerRef: successDialogRef,
  });

  const handleOpenApplyModal = (job: JobPosting) => {
    setSelectedJob(job);
    setBranchPreference(job.branch === 'akhwat' ? 'akhwat' : 'ikhwan');
    setGender(job.branch === 'akhwat' ? 'P' : 'L');
    setFormError(null);
    setCvError(null);
    setTouchedFields({ name: false, email: false, phone: false });
    setApplyModalOpen(true);
    uxTelemetryService.startTaskTimer('public_career_apply');
    uxTelemetryService.recordFunnelStep('public_career_apply', 'open_modal', 0);
  };

  const handleRestoreCareerDraft = () => {
    const draft = restoreDraft();
    if (!draft?.data) return;
    if (draft.data.applicantName) setApplicantName(draft.data.applicantName);
    if (draft.data.email) setEmail(draft.data.email);
    if (draft.data.phone) setPhone(draft.data.phone);
    if (draft.data.gender) setGender(draft.data.gender);
    if (draft.data.branchPreference) setBranchPreference(draft.data.branchPreference);
    if (draft.data.education) setEducation(draft.data.education);
    if (draft.data.coverLetter) setCoverLetter(draft.data.coverLetter);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCvError(null);
    if (!e.target.files || e.target.files.length === 0) {
      setCvFile(null);
      return;
    }

    const file = e.target.files[0];
    const validation = validateCvFile({
      name: file.name,
      size: file.size,
      type: file.type,
    });

    if (!validation.valid) {
      setCvError(validation.error || 'File tidak valid.');
      setCvFile(null);
    } else {
      setCvFile(file);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;

    if (!cvFile) {
      setCvError('File CV / resume wajib diunggah.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    const payload: ApplicationSubmissionPayload = {
      job_id: selectedJob.id,
      institution_id: selectedJob.institution_id,
      applicant_name: applicantName,
      email,
      phone,
      gender,
      branch_preference: branchPreference,
      unit_preference_id: selectedJob.unit_id,
      education,
      cover_letter: coverLetter,
      cv_file: {
        name: cvFile.name,
        size: cvFile.size,
        type: cvFile.type,
      },
    };

    try {
      const res = await recruitmentService.submitPublicApplication(payload);
      clearDraft();
      uxTelemetryService.completeTaskTimer('public_career_apply', 'submitted');
      setSuccessApplicationNo(res.application_no);
      setSubmitting(false);
      setApplyModalOpen(false);

      // Reset form
      setApplicantName('');
      setEmail('');
      setPhone('');
      setEducation('');
      setCoverLetter('');
      setCvFile(null);
    } catch (err: unknown) {
      setSubmitting(false);
      setFormError(err instanceof Error ? err.message : 'Gagal mengirimkan lamaran.');
    }
  };

  const handleCopyAppNo = async () => {
    if (!successApplicationNo) return;
    try {
      await navigator.clipboard?.writeText(successApplicationNo);
      setCopiedAppNo(true);
      setTimeout(() => setCopiedAppNo(false), 2000);
    } catch {
      // Clipboard dibatasi pada beberapa konteks browser
    }
  };

  const nameInlineError =
    touchedFields.name && applicantName.trim().length < 3
      ? 'Mohon isi nama lengkap minimal 3 karakter sesuai identitas.'
      : null;
  const emailInlineError =
    touchedFields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? 'Pastikan alamat email aktif ditulis lengkap (mis. nama@email.com).'
      : null;
  const phoneInlineError =
    touchedFields.phone && phone.replace(/[^0-9]/g, '').length < 9
      ? 'Masukkan nomor WhatsApp/telepon aktif minimal 9 digit angka.'
      : null;

  const isIdentityStepComplete =
    applicantName.trim().length >= 3 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    phone.replace(/[^0-9]/g, '').length >= 9;
  const careerJourneyStep = cvFile
    ? 2
    : isIdentityStepComplete && (education.trim() || coverLetter.trim())
    ? 1
    : 0;

  const filteredJobs = jobs.filter((job) => {
    if (!debouncedSearchTerm) return true;
    const q = debouncedSearchTerm.toLowerCase();
    return (
      job.title.toLowerCase().includes(q) ||
      (job.division_name && job.division_name.toLowerCase().includes(q)) ||
      (job.unit_name && job.unit_name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen bg-[var(--nx-canvas)] font-sans text-[var(--nx-ink)] flex flex-col">
      <SkipToContentLink targetId="careers-listings" />
      <NetworkStatusBanner onRetry={loadJobs} />
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[var(--nx-surface)] border-b border-[var(--nx-hairline)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <RiBuilding2Line className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            <div>
              <span className="font-bold text-base tracking-tight text-[var(--nx-ink)]">
                Yayasan Ponpes At Tibyan
              </span>
              <span className="block text-[11px] text-[var(--nx-ink)] font-medium">
                Portal Karir & Pengabdian Asatidz
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/login"
              className="h-9 inline-flex items-center text-xs sm:text-[13px] font-semibold text-[var(--nx-ink)] px-3.5 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-raised)] transition-colors"
            >
              Masuk Pegawai (Internal Hub)
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[var(--nx-brand)] text-white py-14 sm:py-16 px-4 sm:px-6 lg:px-8">
        <div className="relative max-w-4xl mx-auto text-center space-y-4">
          <div className="inline-flex items-center gap-2 text-emerald-100 text-xs font-medium">
            <RiHandHeartLine className="w-3.5 h-3.5" />
            <span>Peluang Pengabdian & Berkhidmat untuk Generasi Qur'ani</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
            Bergabung Bersama Kami di <br className="hidden sm:inline" />
            <span className="text-emerald-200">Pondok Pesantren At Tibyan</span>
          </h1>
          <p className="text-sm sm:text-[15px] text-white/90 max-w-2xl mx-auto">
            Menumbuhkan generasi penghafal Al-Qur'an dengan adab dan keilmuan syar'i. Buka kesempatan
            pengabdian pada cabang Ikhwan dan Akhwat.
          </p>

          {/* Search Bar in Hero */}
          <div className="pt-4 max-w-xl mx-auto">
            <div className="relative flex items-center">
              <Search className="w-5 h-5 text-[var(--nx-ink)] pointer-events-none absolute start-4" aria-hidden="true" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Cari posisi lowongan karir"
                placeholder="Cari lowongan (e.g. Guru Tahfidz, Musyrif, Tata Usaha)..."
                className="w-full ps-12 pe-12 py-3 text-sm rounded-full neuo-search-input"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Hapus kata kunci lowongan"
                  className="absolute end-1.5 min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <main
        id="careers-listings"
        tabIndex={-1}
        className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 space-y-8 focus:outline-none"
      >
        {/* Branch Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nx-hairline)] pb-4">
          <div
            className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] w-full sm:w-fit max-w-full"
            role="tablist"
          >
            {(
              [
                { id: 'all', label: 'Semua Cabang' },
                { id: 'ikhwan', label: 'Cabang Ikhwan (Putra)' },
                { id: 'akhwat', label: 'Cabang Akhwat (Putri)' },
              ] as const
            ).map((branch) => {
              const isSelected = selectedBranch === branch.id;
              return (
                <button
                  key={branch.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedBranch(branch.id)}
                  className={`min-h-[36px] w-full sm:w-auto px-3.5 py-1.5 text-xs font-semibold rounded-[14px] transition-colors cursor-pointer inline-flex items-center justify-start whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  {branch.label}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-[var(--nx-ink)] font-medium nx-tabular">
            Menampilkan <strong>{filteredJobs.length}</strong> posisi aktif
          </div>
        </div>

        {/* Job Listings Grid */}
        {jobsError ? (
          <div
            role="alert"
            data-testid="careers-error-state"
            className="py-12 text-center bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)] p-8 space-y-4"
          >
            <AlertCircle className="w-10 h-10 text-[var(--nx-ink)] mx-auto" aria-hidden="true" />
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-base font-bold text-[var(--nx-ink)]">
                Kendala Memuat Daftar Lowongan
              </h3>
              <p className="text-xs text-[var(--nx-ink)] opacity-80 leading-relaxed">
                {jobsError}
              </p>
            </div>
            <button
              type="button"
              onClick={loadJobs}
              className="min-h-[44px] px-5 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-transform"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Muat Ulang Lowongan</span>
            </button>
          </div>
        ) : loading ? (
          <SectionLoadingState label="Memuat lowongan aktif..." className="my-4" />
        ) : filteredJobs.length === 0 ? (
          <div className="py-20 text-center bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)] p-8 space-y-3">
            <Briefcase className="w-12 h-12 text-[var(--nx-ink)] mx-auto" />
            <h3 className="text-base font-bold text-[var(--nx-ink)]">
              Belum Ada Lowongan Aktif
            </h3>
            <p className="text-xs text-[var(--nx-ink)] max-w-md mx-auto">
              Saat ini belum tersedia posisi yang sesuai dengan filter pencarian Anda. Silakan periksa
              kembali secara berkala.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredJobs.map((job) => (
              <div
                key={job.id}
                className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)] hover:border-[var(--nx-ink)] p-6 flex flex-col justify-between transition-all duration-200 group"
              >
                <div className="space-y-4">
                  {/* Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-ink)]">
                      {job.branch === 'ikhwan'
                        ? 'Cabang Ikhwan'
                        : job.branch === 'akhwat'
                        ? 'Cabang Akhwat'
                        : 'Seluruh Cabang'}
                    </span>
                    <span className="text-[11px] text-[var(--nx-ink)] font-medium">
                      {job.employment_type === 'full_time'
                        ? 'Penuh Waktu'
                        : job.employment_type === 'contract'
                        ? 'Kontrak'
                        : 'Paruh Waktu'}
                    </span>
                  </div>

                  {/* Title & Division */}
                  <div>
                    <h3 className="text-lg font-bold text-[var(--nx-ink)] transition-colors">
                      {job.title}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-[var(--nx-ink)] mt-1">
                      <Building2 className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                      <span>{job.unit_name || job.division_name || 'Unit Pondok'}</span>
                    </div>
                  </div>

                  {/* Snippet Description */}
                  <p className="text-xs text-[var(--nx-ink)] line-clamp-3 leading-relaxed">
                    {job.description}
                  </p>

                  {/* Meta items */}
                  <div className="pt-3 border-t border-[var(--nx-hairline)] flex items-center justify-between text-xs text-[var(--nx-ink)]">
                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                      <span>{job.headcount} Posisi</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                      <span>Batas: {job.deadline}</span>
                    </div>
                  </div>
                </div>

                {/* Action CTA */}
                <div className="pt-5 mt-4">
                  <button
                    type="button"
                    onClick={() => handleOpenApplyModal(job)}
                    className="w-full min-h-[44px] py-2.5 px-4 text-xs font-semibold rounded-full text-white bg-[var(--nx-brand)] hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Lihat Rincian & Lamar</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Application Form Modal */}
      {applyModalOpen && selectedJob && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Formulir Pengajuan Lamaran ${selectedJob.title}`}
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCloseApplyModal();
            }}
          >
            <div
              ref={applyDialogRef}
              className="bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[28px] sm:rounded-[24px] max-w-2xl w-full border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh]"
            >
            {/* Header */}
            <div className="p-5 border-b border-[var(--nx-hairline)] bg-[var(--nx-surface-sunken)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-ink)]">
                  Formulir Pengajuan Lamaran
                </span>
                <h2 className="text-lg font-bold text-[var(--nx-ink)] mt-0.5">{selectedJob.title}</h2>
              </div>
              <button
                type="button"
                onClick={handleCloseApplyModal}
                className="text-[var(--nx-ink)] min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--nx-surface-raised)] inline-flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Tutup modal"
                title="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmitApplication} noValidate className="p-5 sm:p-6 overflow-y-auto space-y-5">
              {/* [Prinsip: 20. Journey Map] - Garis waktu progres lamaran */}
              <StepperTimeline
                currentStepIndex={careerJourneyStep}
                steps={[
                  { id: 'identity', label: 'Identitas & Kontak' },
                  { id: 'background', label: 'Kualifikasi & Profil' },
                  { id: 'cv', label: 'Unggah CV & Kirim' },
                ]}
              />

              {/* [Prinsip: 09. Pain Point] - Pemulihan draf lamaran tersimpan */}
              {hasSavedDraft && (
                <div
                  role="status"
                  className="p-3.5 rounded-[18px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--nx-ink)]"
                >
                  <span className="font-medium">
                    Draf pengisian lamaran Anda sebelumnya masih tersimpan.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRestoreCareerDraft}
                      className="min-h-[36px] px-3 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold cursor-pointer"
                    >
                      Pulihkan Draf
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        dismissDraftPrompt();
                        clearDraft();
                      }}
                      className="min-h-[36px] px-2.5 rounded-full border border-[var(--nx-hairline)] text-xs cursor-pointer"
                    >
                      Abaikan
                    </button>
                  </div>
                </div>
              )}

              {lastAutoSavedAt && (
                <p className="text-[11px] opacity-70 text-end" aria-live="polite">
                  Draf tersimpan otomatis di perangkat
                </p>
              )}

              {formError && (
                <div role="alert" className="p-3.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Pengajuan Gagal</p>
                    <p className="mt-0.5">{formError}</p>
                  </div>
                </div>
              )}

              {/* Job Highlights Box */}
              <div className="p-3.5 rounded-xl bg-[var(--nx-surface-sunken)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--nx-ink)]">
                    Kualifikasi Utama:
                  </span>
                  <span className="text-[11px] text-[var(--nx-ink)] font-medium">
                    {selectedJob.compensation_range || 'Sesuai Standar Yayasan'}
                  </span>
                </div>
                <p className="whitespace-pre-line text-[var(--nx-ink)]">
                  {selectedJob.requirements || 'Memenuhi kriteria umum pesantren.'}
                </p>
              </div>

              {/* Applicant Name */}
              <div>
                <label htmlFor="career-applicant-name" className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                  Nama Lengkap (Sesuai KTP) *
                </label>
                <input
                  id="career-applicant-name"
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  onBlur={() => setTouchedFields((p) => ({ ...p, name: true }))}
                  aria-invalid={Boolean(nameInlineError)}
                  placeholder="e.g. Ustadz Muhammad Ilham, S.Pd."
                  className="w-full min-h-[44px] px-3.5 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-ink)] focus:border-[var(--nx-ink)] focus:outline-none"
                />
                <FieldValidationHint error={nameInlineError} />
              </div>

              {/* Email & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="career-email" className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                    Alamat Email Aktif *
                  </label>
                  <input
                    id="career-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouchedFields((p) => ({ ...p, email: true }))}
                    aria-invalid={Boolean(emailInlineError)}
                    placeholder="nama@email.com"
                    className="w-full min-h-[44px] px-3.5 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-ink)] focus:border-[var(--nx-ink)] focus:outline-none"
                  />
                  <FieldValidationHint error={emailInlineError} />
                </div>
                <div>
                  <label htmlFor="career-phone" className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                    No. WhatsApp / Telepon *
                  </label>
                  <input
                    id="career-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    onBlur={() => setTouchedFields((p) => ({ ...p, phone: true }))}
                    aria-invalid={Boolean(phoneInlineError)}
                    placeholder="e.g. 081234567890"
                    className="w-full min-h-[44px] px-3.5 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-ink)] focus:border-[var(--nx-ink)] focus:outline-none"
                  />
                  <FieldValidationHint error={phoneInlineError} />
                </div>
              </div>

              {/* Gender & Branch Preference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                    Jenis Kelamin *
                  </label>
                  <NativeSelect
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'L' | 'P')}
                    className="w-full"
                  >
                    <option value="L">Laki-laki (Ikhwan)</option>
                    <option value="P">Perempuan (Akhwat)</option>
                  </NativeSelect>
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                    Pilihan Cabang Penempatan *
                  </label>
                  <NativeSelect
                    value={branchPreference}
                    onChange={(e) => setBranchPreference(e.target.value as 'ikhwan' | 'akhwat')}
                    className="w-full"
                  >
                    <option value="ikhwan">Cabang Ikhwan (Putra)</option>
                    <option value="akhwat">Cabang Akhwat (Putri)</option>
                  </NativeSelect>
                </div>
              </div>

              {/* Education */}
              <div>
                <label className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                  Pendidikan Terakhir & Latar Belakang Keilmuan
                </label>
                <input
                  type="text"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder="e.g. S1 Pendidikan Agama Islam / Hafizh 30 Juz bersanad"
                  className="w-full px-3 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-ink)] focus:border-[var(--nx-ink)] focus:outline-none"
                />
              </div>

              {/* Cover letter / Intro */}
              <div>
                <label className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                  Surat Pengantar Singkat / Pengalaman Terkait
                </label>
                <textarea
                  rows={3}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder="Tuliskan motivasi pengabdian atau ringkasan pengalaman mengajar / membina santri..."
                  className="w-full px-3 py-2 text-xs rounded-2xl border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-ink)] focus:border-[var(--nx-ink)] focus:outline-none resize-none"
                />
              </div>

              {/* CV File Upload */}
              <div>
                <label className="text-xs font-medium text-[var(--nx-ink)] block mb-1">
                  Unggah Dokumen CV / Resume (Maksimal 5 MB, Format PDF/DOC/DOCX) *
                </label>
                <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-[var(--nx-hairline-strong)] border-dashed rounded-2xl hover:border-[var(--nx-ink)] transition-colors bg-[var(--nx-surface-sunken)]">
                  <div className="space-y-1 text-center">
                    <UploadCloud className="mx-auto h-9 w-9 text-[var(--nx-ink)]" />
                    <div className="flex text-xs text-[var(--nx-ink)]">
                      <label
                        htmlFor="file-upload"
                        className="relative cursor-pointer rounded-md font-semibold text-[var(--nx-ink)] hover:underline focus-within:outline-none"
                      >
                        <span>Pilih File Dokumen</span>
                        <input
                          id="file-upload"
                          name="file-upload"
                          type="file"
                          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          onChange={handleFileChange}
                          className="sr-only"
                        />
                      </label>
                      <p className="ps-1">atau seret ke sini</p>
                    </div>
                    <p className="text-[11px] text-[var(--nx-ink)]">PDF, DOC, atau DOCX hingga 5 MB</p>
                  </div>
                </div>

                {cvFile && (
                  <div className="mt-2.5 p-2.5 bg-[var(--nx-surface-raised)] rounded-xl border border-[var(--nx-hairline)] text-xs flex items-center justify-between text-[var(--nx-ink)]">
                    <div className="flex items-center gap-2 truncate">
                      <FileCheck className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0" />
                      <span className="font-medium text-[var(--nx-ink)] truncate">{cvFile.name}</span>
                      <span className="text-[var(--nx-ink)]">
                        ({(cvFile.size / 1024).toFixed(0)} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCvFile(null)}
                      className="text-[var(--nx-ink)] min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full cursor-pointer"
                      title="Hapus file"
                      aria-label="Hapus file"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {cvError && (
                  <p className="text-xs text-[var(--nx-ink)] mt-1 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 text-[var(--nx-ink)]" /> {cvError}
                  </p>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 border-t border-[var(--nx-hairline)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseApplyModal}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[var(--nx-ink)] cursor-pointer rounded-full border border-[var(--nx-hairline)]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[var(--nx-brand)] hover:opacity-95 rounded-full disabled:opacity-50 transition-all cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Mengirimkan Lamaran...</span>
                    </>
                  ) : (
                    <>
                      <FileText className="w-4 h-4" />
                      <span>Kirim Lamaran Sekarang</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Success Modal Showing Application Number */}
      {successApplicationNo && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Pengiriman Lamaran"
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
            <div
              ref={successDialogRef}
              className="bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[28px] sm:rounded-[24px] max-w-md w-full border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] p-6 text-center space-y-4"
            >
            <CheckCircle2 className="w-10 h-10 text-[var(--nx-ink)] mx-auto" />

            <div>
              <h3 className="text-xl font-bold text-[var(--nx-ink)]">
                Lamaran Berhasil Terkirim!
              </h3>
              <p className="text-xs text-[var(--nx-ink)] mt-1">
                Jazakumullahu khairan atas kesediaan Anda untuk berkhidmat di Yayasan Ponpes At Tibyan.
              </p>
            </div>

            <div className="p-4 bg-[var(--nx-surface-sunken)] rounded-2xl border border-[var(--nx-hairline)] space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-ink)] block">
                Nomor Registrasi Lamaran Anda
              </span>
              <div className="flex items-center justify-center gap-2">
                <span className="text-2xl font-mono font-bold text-[var(--nx-ink)] nx-tabular tracking-wider">
                  {successApplicationNo}
                </span>
                <button
                  type="button"
                  onClick={handleCopyAppNo}
                  aria-label="Salin nomor lamaran"
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--nx-ink)] rounded-full hover:bg-[var(--nx-surface-raised)] transition-colors cursor-pointer"
                  title="Salin nomor lamaran"
                >
                  {copiedAppNo ? <Check className="w-4 h-4 text-[var(--nx-ink)]" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-[var(--nx-ink)]">
                Simpan nomor registrasi ini sebagai bukti pengajuan dan verifikasi berkas.
              </p>
            </div>

            <p className="text-xs text-[var(--nx-ink)]">
              Tim HR dan Kepala Divisi akan melakukan verifikasi berkas administrasi. Kandidat yang
              lolos akan dihubungi untuk tahapan wawancara dan tes praktik.
            </p>

            <button
              type="button"
              onClick={() => setSuccessApplicationNo(null)}
              className="w-full min-h-[44px] py-2.5 px-4 text-xs font-semibold text-white bg-[var(--nx-brand)] hover:opacity-95 rounded-full transition-all cursor-pointer"
            >
              Tutup & Kembali ke Beranda
            </button>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Public Footer + Sitemap Navigasi Publik */}
      <footer className="mt-auto border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] py-8 px-4 sm:px-6 text-xs text-[var(--nx-ink)] space-y-6">
        <div className="max-w-4xl mx-auto">
          <SitemapIndex compact includePublicOnly />
        </div>
        <div className="text-center">
          <p>&copy; {new Date().getFullYear()} Yayasan Pondok Pesantren At Tibyan. All rights reserved.</p>
          <p className="mt-1 text-[11px] opacity-75">Sistem Rekrutmen & Manajemen Kepegawaian Terpadu</p>
        </div>
      </footer>
    </div>
  );
};
