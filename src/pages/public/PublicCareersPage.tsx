// src/pages/public/PublicCareersPage.tsx
// Public Careers Portal & Application Submission for Yayasan Ponpes At Tibyan (No Login Required)

import React, { useState, useEffect } from 'react';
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
  Sparkles,
  UploadCloud,
  Users,
  AlertCircle,
  FileCheck,
  Check,
  X,
} from 'lucide-react';
import { NativeSelect } from '@/components/ui';
import { ModalPortal } from '@/components/common';

export const PublicCareersPage: React.FC = () => {
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBranch, setSelectedBranch] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const [searchTerm, setSearchTerm] = useState('');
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

  // Submission state & feedback
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cvError, setCvError] = useState<string | null>(null);
  const [successApplicationNo, setSuccessApplicationNo] = useState<string | null>(null);
  const [copiedAppNo, setCopiedAppNo] = useState(false);

  useEffect(() => {
    loadJobs();
  }, [selectedBranch]);

  const loadJobs = async () => {
    setLoading(true);
    try {
      const data = await recruitmentService.getPublicJobs({
        branch: selectedBranch,
      });
      setJobs(data);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  const handleOpenApplyModal = (job: JobPosting) => {
    setSelectedJob(job);
    setBranchPreference(job.branch === 'akhwat' ? 'akhwat' : 'ikhwan');
    setGender(job.branch === 'akhwat' ? 'P' : 'L');
    setFormError(null);
    setCvError(null);
    setApplyModalOpen(true);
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

  const handleCopyAppNo = () => {
    if (!successApplicationNo) return;
    navigator.clipboard.writeText(successApplicationNo);
    setCopiedAppNo(true);
    setTimeout(() => setCopiedAppNo(false), 2000);
  };

  const filteredJobs = jobs.filter((job) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    return (
      job.title.toLowerCase().includes(q) ||
      (job.division_name && job.division_name.toLowerCase().includes(q)) ||
      (job.unit_name && job.unit_name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen bg-[var(--nx-canvas)] font-sans text-[var(--nx-text)] flex flex-col">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[var(--nx-surface)] border-b border-[var(--nx-hairline)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-brand)] flex items-center justify-center text-white">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-[var(--nx-text)]">
                Yayasan Ponpes At Tibyan
              </span>
              <span className="block text-[11px] text-[var(--nx-brand)] font-medium">
                Portal Karir & Pengabdian Asatidz
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/login"
              className="text-xs font-semibold text-[var(--nx-text-muted)] hover:text-[var(--nx-brand)] px-3.5 py-1.5 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-raised)] transition-colors"
            >
              Masuk Pegawai (Internal Hub)
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[var(--nx-brand)] text-white py-16 px-4 sm:px-6 lg:px-8">
        <div className="relative max-w-4xl mx-auto text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-white text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Peluang Pengabdian & Berkhidmat untuk Generasi Qur'ani</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">
            Bergabung Bersama Kami di <br className="hidden sm:inline" />
            <span className="text-emerald-200">Pondok Pesantren At Tibyan</span>
          </h1>
          <p className="text-sm sm:text-base text-white/90 max-w-2xl mx-auto">
            Menumbuhkan generasi penghafal Al-Qur'an dengan adab dan keilmuan syar'i. Buka kesempatan
            pengabdian pada cabang Ikhwan dan Akhwat.
          </p>

          {/* Search Bar in Hero */}
          <div className="pt-4 max-w-xl mx-auto">
            <div className="relative flex items-center">
              <Search className="w-5 h-5 text-[var(--nx-text-muted)] pointer-events-none absolute start-4" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari lowongan (e.g. Guru Tahfidz, Musyrif, Tata Usaha)..."
                className="w-full ps-12 pe-4 py-3 text-sm rounded-full neuo-search-input"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Branch Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nx-hairline)] pb-4">
          <div className="flex items-center gap-1.5 p-1.5 bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] rounded-full">
            <button
              onClick={() => setSelectedBranch('all')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-all ${
                selectedBranch === 'all'
                  ? 'bg-[var(--nx-brand)] text-white'
                  : 'text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]'
              }`}
            >
              Semua Cabang
            </button>
            <button
              onClick={() => setSelectedBranch('ikhwan')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-all ${
                selectedBranch === 'ikhwan'
                  ? 'bg-[var(--nx-brand)] text-white'
                  : 'text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]'
              }`}
            >
              Cabang Ikhwan (Putra)
            </button>
            <button
              onClick={() => setSelectedBranch('akhwat')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-all ${
                selectedBranch === 'akhwat'
                  ? 'bg-[var(--nx-brand)] text-white'
                  : 'text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]'
              }`}
            >
              Cabang Akhwat (Putri)
            </button>
          </div>

          <div className="text-xs text-[var(--nx-text-muted)] font-medium">
            Menampilkan <strong>{filteredJobs.length}</strong> posisi aktif
          </div>
        </div>

        {/* Job Listings Grid */}
        {loading ? (
          <div className="py-20 text-center text-[var(--nx-text-muted)]">
            <div className="inline-block w-8 h-8 border-4 border-[var(--nx-brand)] border-t-transparent rounded-full animate-spin mb-3"></div>
            <p className="text-sm">Memuat lowongan aktif...</p>
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="py-20 text-center bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)] p-8 space-y-3">
            <Briefcase className="w-12 h-12 text-[var(--nx-text-muted)] mx-auto" />
            <h3 className="text-base font-bold text-[var(--nx-text)]">
              Belum Ada Lowongan Aktif
            </h3>
            <p className="text-xs text-[var(--nx-text-muted)] max-w-md mx-auto">
              Saat ini belum tersedia posisi yang sesuai dengan filter pencarian Anda. Silakan periksa
              kembali secara berkala.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredJobs.map((job) => (
              <div
                key={job.id}
                className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)] hover:border-[var(--nx-brand)] p-6 flex flex-col justify-between transition-all duration-200 group"
              >
                <div className="space-y-4">
                  {/* Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium uppercase tracking-wider bg-[var(--nx-surface-sunken)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                      {job.branch === 'ikhwan'
                        ? 'Cabang Ikhwan'
                        : job.branch === 'akhwat'
                        ? 'Cabang Akhwat'
                        : 'Seluruh Cabang'}
                    </span>
                    <span className="text-[11px] text-[var(--nx-text-muted)] font-medium">
                      {job.employment_type === 'full_time'
                        ? 'Penuh Waktu'
                        : job.employment_type === 'contract'
                        ? 'Kontrak'
                        : 'Paruh Waktu'}
                    </span>
                  </div>

                  {/* Title & Division */}
                  <div>
                    <h3 className="text-lg font-bold text-[var(--nx-text)] group-hover:text-[var(--nx-brand)] transition-colors">
                      {job.title}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-[var(--nx-text-muted)] mt-1">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{job.unit_name || job.division_name || 'Unit Pondok'}</span>
                    </div>
                  </div>

                  {/* Snippet Description */}
                  <p className="text-xs text-[var(--nx-text-muted)] line-clamp-3 leading-relaxed">
                    {job.description}
                  </p>

                  {/* Meta items */}
                  <div className="pt-3 border-t border-[var(--nx-hairline)] flex items-center justify-between text-xs text-[var(--nx-text-muted)]">
                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
                      <span>{job.headcount} Posisi</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-amber-500" />
                      <span>Batas: {job.deadline}</span>
                    </div>
                  </div>
                </div>

                {/* Action CTA */}
                <div className="pt-5 mt-4">
                  <button
                    onClick={() => handleOpenApplyModal(job)}
                    className="w-full py-2.5 px-4 text-xs font-semibold rounded-full text-white bg-[var(--nx-brand)] hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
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
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn">
            <div className="bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-[28px] sm:rounded-[24px] max-w-2xl w-full border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="p-5 border-b border-[var(--nx-hairline)] bg-[var(--nx-surface-sunken)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-brand)]">
                  Formulir Pengajuan Lamaran
                </span>
                <h2 className="text-lg font-bold text-[var(--nx-text)] mt-0.5">{selectedJob.title}</h2>
              </div>
              <button
                onClick={() => setApplyModalOpen(false)}
                className="text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] p-1 rounded-full hover:bg-[var(--nx-surface-raised)] transition-colors cursor-pointer"
                aria-label="Tutup modal"
                title="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmitApplication} className="p-6 overflow-y-auto space-y-5">
              {formError && (
                <div className="p-3.5 rounded-xl bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-feedback-danger flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Pengajuan Gagal</p>
                    <p className="mt-0.5">{formError}</p>
                  </div>
                </div>
              )}

              {/* Job Highlights Box */}
              <div className="p-3.5 rounded-xl bg-[var(--nx-surface-sunken)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-text-muted)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--nx-text)]">
                    Kualifikasi Utama:
                  </span>
                  <span className="text-[11px] text-[var(--nx-brand)] font-medium">
                    {selectedJob.compensation_range || 'Sesuai Standar Yayasan'}
                  </span>
                </div>
                <p className="whitespace-pre-line text-[var(--nx-text-muted)]">
                  {selectedJob.requirements || 'Memenuhi kriteria umum pesantren.'}
                </p>
              </div>

              {/* Applicant Name */}
              <div>
                <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                  Nama Lengkap (Sesuai KTP) *
                </label>
                <input
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="e.g. Ustadz Muhammad Ilham, S.Pd."
                  className="w-full px-3 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-text)] focus:border-[var(--nx-brand)] focus:outline-none"
                />
              </div>

              {/* Email & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                    Alamat Email Aktif *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-text)] focus:border-[var(--nx-brand)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                    No. WhatsApp / Telepon *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 081234567890"
                    className="w-full px-3 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-text)] focus:border-[var(--nx-brand)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Gender & Branch Preference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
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
                  <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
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
                <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                  Pendidikan Terakhir & Latar Belakang Keilmuan
                </label>
                <input
                  type="text"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder="e.g. S1 Pendidikan Agama Islam / Hafizh 30 Juz bersanad"
                  className="w-full px-3 py-2 text-xs rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-text)] focus:border-[var(--nx-brand)] focus:outline-none"
                />
              </div>

              {/* Cover letter / Intro */}
              <div>
                <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                  Surat Pengantar Singkat / Pengalaman Terkait
                </label>
                <textarea
                  rows={3}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder="Tuliskan motivasi pengabdian atau ringkasan pengalaman mengajar / membina santri..."
                  className="w-full px-3 py-2 text-xs rounded-2xl border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface-sunken)] text-[var(--nx-text)] focus:border-[var(--nx-brand)] focus:outline-none resize-none"
                />
              </div>

              {/* CV File Upload */}
              <div>
                <label className="text-xs font-medium text-[var(--nx-text)] block mb-1">
                  Unggah Dokumen CV / Resume (Maksimal 5 MB, Format PDF/DOC/DOCX) *
                </label>
                <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-[var(--nx-hairline-strong)] border-dashed rounded-2xl hover:border-[var(--nx-brand)] transition-colors bg-[var(--nx-surface-sunken)]">
                  <div className="space-y-1 text-center">
                    <UploadCloud className="mx-auto h-9 w-9 text-[var(--nx-text-muted)]" />
                    <div className="flex text-xs text-[var(--nx-text-muted)]">
                      <label
                        htmlFor="file-upload"
                        className="relative cursor-pointer rounded-md font-semibold text-[var(--nx-brand)] hover:underline focus-within:outline-none"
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
                    <p className="text-[11px] text-[var(--nx-text-muted)]">PDF, DOC, atau DOCX hingga 5 MB</p>
                  </div>
                </div>

                {cvFile && (
                  <div className="mt-2.5 p-2.5 bg-[var(--nx-surface-raised)] rounded-xl border border-[var(--nx-hairline)] text-xs flex items-center justify-between text-[var(--nx-text-muted)]">
                    <div className="flex items-center gap-2 truncate">
                      <FileCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      <span className="font-medium text-[var(--nx-text)] truncate">{cvFile.name}</span>
                      <span className="text-[var(--nx-text-muted)]">
                        ({(cvFile.size / 1024).toFixed(0)} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCvFile(null)}
                      className="text-[var(--nx-text-muted)] hover:text-feedback-danger p-0.5 rounded cursor-pointer"
                      title="Hapus file"
                      aria-label="Hapus file"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {cvError && (
                  <p className="text-xs text-feedback-danger mt-1 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5" /> {cvError}
                  </p>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 border-t border-[var(--nx-hairline)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setApplyModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[var(--nx-brand)] hover:opacity-95 rounded-full disabled:opacity-50 transition-all cursor-pointer"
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
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn">
            <div className="bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-[28px] sm:rounded-[24px] max-w-md w-full border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--nx-surface-raised)] text-[var(--nx-brand)] border border-[var(--nx-hairline-strong)] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
            </div>

            <div>
              <h3 className="text-xl font-bold text-[var(--nx-text)]">
                Lamaran Berhasil Terkirim!
              </h3>
              <p className="text-xs text-[var(--nx-text-muted)] mt-1">
                Jazakumullahu khairan atas kesediaan Anda untuk berkhidmat di Yayasan Ponpes At Tibyan.
              </p>
            </div>

            <div className="p-4 bg-[var(--nx-surface-sunken)] rounded-2xl border border-[var(--nx-hairline)] space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-text-muted)] block">
                Nomor Registrasi Lamaran Anda
              </span>
              <div className="flex items-center justify-center gap-2">
                <span className="text-2xl font-mono font-bold text-[var(--nx-brand)] nx-tabular tracking-wider">
                  {successApplicationNo}
                </span>
                <button
                  onClick={handleCopyAppNo}
                  className="p-1.5 text-[var(--nx-text-muted)] hover:text-[var(--nx-brand)] rounded-lg hover:bg-[var(--nx-surface-raised)] transition-colors cursor-pointer"
                  title="Salin nomor lamaran"
                >
                  {copiedAppNo ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-[var(--nx-text-muted)]">
                Simpan nomor registrasi ini sebagai bukti pengajuan dan verifikasi berkas.
              </p>
            </div>

            <p className="text-xs text-[var(--nx-text-muted)]">
              Tim HR dan Kepala Divisi akan melakukan verifikasi berkas administrasi. Kandidat yang
              lolos akan dihubungi untuk tahapan wawancara dan tes praktik.
            </p>

            <button
              onClick={() => setSuccessApplicationNo(null)}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[var(--nx-brand)] hover:opacity-95 rounded-full transition-all cursor-pointer"
            >
              Tutup & Kembali ke Beranda
            </button>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Public Footer */}
      <footer className="mt-auto border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] py-6 text-center text-xs text-[var(--nx-text-muted)]">
        <p>&copy; {new Date().getFullYear()} Yayasan Pondok Pesantren At Tibyan. All rights reserved.</p>
        <p className="mt-1 text-[11px]">Sistem Rekrutmen & Manajemen Kepegawaian Terpadu</p>
      </footer>
    </div>
  );
};
