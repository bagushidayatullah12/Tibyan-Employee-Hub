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
} from 'lucide-react';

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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-800 dark:text-slate-100 flex flex-col">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-md shadow-emerald-600/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                Yayasan Ponpes At Tibyan
              </span>
              <span className="block text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                Portal Karir & Pengabdian Asatidz
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/login"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
            >
              Masuk Pegawai (Internal Hub)
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-emerald-900 via-teal-900 to-slate-900 text-white py-16 px-4 sm:px-6 lg:px-8">
        <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#10b981_1px,transparent_1px)] [background-size:16px_16px]"></div>
        <div className="relative max-w-4xl mx-auto text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Peluang Pengabdian & Berkhidmat untuk Generasi Qur'ani</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
            Bergabung Bersama Kami di <br className="hidden sm:inline" />
            <span className="text-emerald-400">Pondok Pesantren At Tibyan</span>
          </h1>
          <p className="text-sm sm:text-base text-emerald-100 max-w-2xl mx-auto">
            Menumbuhkan generasi penghafal Al-Qur'an dengan adab dan keilmuan syar'i. Buka kesempatan
            pengabdian pada cabang Ikhwan dan Akhwat.
          </p>

          {/* Search Bar in Hero */}
          <div className="pt-4 max-w-xl mx-auto">
            <div className="relative flex items-center">
              <Search className="w-5 h-5 text-slate-400 absolute left-4" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari lowongan (e.g. Guru Tahfidz, Musyrif, Tata Usaha)..."
                className="w-full pl-12 pr-4 py-3 text-sm rounded-xl bg-white text-slate-900 placeholder-slate-400 shadow-xl focus:ring-2 focus:ring-emerald-400 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Branch Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2 p-1 bg-slate-200/60 dark:bg-slate-800 rounded-xl">
            <button
              onClick={() => setSelectedBranch('all')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                selectedBranch === 'all'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Semua Cabang
            </button>
            <button
              onClick={() => setSelectedBranch('ikhwan')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                selectedBranch === 'ikhwan'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Cabang Ikhwan (Putra)
            </button>
            <button
              onClick={() => setSelectedBranch('akhwat')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                selectedBranch === 'akhwat'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Cabang Akhwat (Putri)
            </button>
          </div>

          <div className="text-xs text-slate-500 font-medium">
            Menampilkan <strong>{filteredJobs.length}</strong> posisi aktif
          </div>
        </div>

        {/* Job Listings Grid */}
        {loading ? (
          <div className="py-20 text-center text-slate-500">
            <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
            <p className="text-sm">Memuat lowongan aktif...</p>
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="py-20 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 space-y-3">
            <Briefcase className="w-12 h-12 text-slate-400 mx-auto" />
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              Belum Ada Lowongan Aktif
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Saat ini belum tersedia posisi yang sesuai dengan filter pencarian Anda. Silakan periksa
              kembali secara berkala.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredJobs.map((job) => (
              <div
                key={job.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-600/60 p-6 flex flex-col justify-between shadow-sm hover:shadow-xl transition-all duration-200 group"
              >
                <div className="space-y-4">
                  {/* Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                        job.branch === 'ikhwan'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300'
                          : job.branch === 'akhwat'
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                      }`}
                    >
                      {job.branch === 'ikhwan'
                        ? 'Cabang Ikhwan'
                        : job.branch === 'akhwat'
                        ? 'Cabang Akhwat'
                        : 'Seluruh Cabang'}
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {job.employment_type === 'full_time'
                        ? 'Penuh Waktu'
                        : job.employment_type === 'contract'
                        ? 'Kontrak'
                        : 'Paruh Waktu'}
                    </span>
                  </div>

                  {/* Title & Division */}
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                      {job.title}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{job.unit_name || job.division_name || 'Unit Pondok'}</span>
                    </div>
                  </div>

                  {/* Snippet Description */}
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                    {job.description}
                  </p>

                  {/* Meta items */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-600" />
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
                    className="w-full py-2.5 px-4 text-xs font-semibold rounded-xl text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-emerald-700 to-teal-800 text-white flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                  Formulir Pengajuan Lamaran
                </span>
                <h2 className="text-lg font-bold text-white mt-0.5">{selectedJob.title}</h2>
              </div>
              <button
                onClick={() => setApplyModalOpen(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmitApplication} className="p-6 overflow-y-auto space-y-5">
              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Pengajuan Gagal</p>
                    <p className="mt-0.5">{formError}</p>
                  </div>
                </div>
              )}

              {/* Job Highlights Box */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Kualifikasi Utama:
                  </span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {selectedJob.compensation_range || 'Sesuai Standar Yayasan'}
                  </span>
                </div>
                <p className="whitespace-pre-line text-slate-500 dark:text-slate-400">
                  {selectedJob.requirements || 'Memenuhi kriteria umum pesantren.'}
                </p>
              </div>

              {/* Applicant Name */}
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Nama Lengkap (Sesuai KTP) *
                </label>
                <input
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="e.g. Ustadz Muhammad Ilham, S.Pd."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Email & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Alamat Email Aktif *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    No. WhatsApp / Telepon *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 081234567890"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Gender & Branch Preference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Jenis Kelamin *
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'L' | 'P')}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="L">Laki-laki (Ikhwan)</option>
                    <option value="P">Perempuan (Akhwat)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Pilihan Cabang Penempatan *
                  </label>
                  <select
                    value={branchPreference}
                    onChange={(e) => setBranchPreference(e.target.value as 'ikhwan' | 'akhwat')}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="ikhwan">Cabang Ikhwan (Putra)</option>
                    <option value="akhwat">Cabang Akhwat (Putri)</option>
                  </select>
                </div>
              </div>

              {/* Education */}
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Pendidikan Terakhir & Latar Belakang Keilmuan
                </label>
                <input
                  type="text"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder="e.g. S1 Pendidikan Agama Islam / Hafizh 30 Juz bersanad"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              {/* Cover letter / Intro */}
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Surat Pengantar Singkat / Pengalaman Terkait
                </label>
                <textarea
                  rows={3}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder="Tuliskan motivasi pengabdian atau ringkasan pengalaman mengajar / membina santri..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 resize-none"
                />
              </div>

              {/* CV File Upload */}
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Unggah Dokumen CV / Resume (Maksimal 5 MB, Format PDF/DOC/DOCX) *
                </label>
                <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-slate-300 dark:border-slate-700 border-dashed rounded-xl hover:border-emerald-500 transition-colors bg-slate-50/50 dark:bg-slate-800/20">
                  <div className="space-y-1 text-center">
                    <UploadCloud className="mx-auto h-9 w-9 text-slate-400" />
                    <div className="flex text-xs text-slate-600 dark:text-slate-400">
                      <label
                        htmlFor="file-upload"
                        className="relative cursor-pointer rounded-md font-semibold text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 focus-within:outline-none"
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
                      <p className="pl-1">atau seret ke sini</p>
                    </div>
                    <p className="text-[11px] text-slate-400">PDF, DOC, atau DOCX hingga 5 MB</p>
                  </div>
                </div>

                {cvFile && (
                  <div className="mt-2.5 p-2.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs flex items-center justify-between text-emerald-800 dark:text-emerald-300">
                    <div className="flex items-center gap-2 truncate">
                      <FileCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                      <span className="font-medium truncate">{cvFile.name}</span>
                      <span className="text-slate-400">
                        ({(cvFile.size / 1024).toFixed(0)} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCvFile(null)}
                      className="text-slate-400 hover:text-rose-500 px-1"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {cvError && (
                  <p className="text-xs text-rose-500 mt-1 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5" /> {cvError}
                  </p>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setApplyModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-md shadow-emerald-600/20 disabled:opacity-50 transition-all cursor-pointer"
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
      )}

      {/* Success Modal Showing Application Number */}
      {successApplicationNo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                Lamaran Berhasil Terkirim!
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Jazakumullahu khairan atas kesediaan Anda untuk berkhidmat di Yayasan Ponpes At Tibyan.
              </p>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Nomor Registrasi Lamaran Anda
              </span>
              <div className="flex items-center justify-center gap-2">
                <span className="text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400 tracking-wider">
                  {successApplicationNo}
                </span>
                <button
                  onClick={handleCopyAppNo}
                  className="p-1.5 text-slate-400 hover:text-emerald-600 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  title="Salin nomor lamaran"
                >
                  {copiedAppNo ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Simpan nomor registrasi ini sebagai bukti pengajuan dan verifikasi berkas.
              </p>
            </div>

            <p className="text-xs text-slate-500">
              Tim HR dan Kepala Divisi akan melakukan verifikasi berkas administrasi. Kandidat yang
              lolos akan dihubungi untuk tahapan wawancara dan tes praktik.
            </p>

            <button
              onClick={() => setSuccessApplicationNo(null)}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 rounded-xl transition-all"
            >
              Tutup & Kembali ke Beranda
            </button>
          </div>
        </div>
      )}

      {/* Public Footer */}
      <footer className="mt-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-6 text-center text-xs text-slate-400">
        <p>&copy; {new Date().getFullYear()} Yayasan Pondok Pesantren At Tibyan. All rights reserved.</p>
        <p className="mt-1 text-[11px]">Sistem Rekrutmen & Manajemen Kepegawaian Terpadu</p>
      </footer>
    </div>
  );
};
