// src/components/recruitment/JobPostingFormModal.tsx
// Modal for opening (creating) and editing job vacancies in the Recruitment module

import React, { useState, useEffect, useRef } from 'react';
import {
  Briefcase,
  FileText,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type {
  EmploymentType,
  JobPosting,
  JobPostingInputPayload,
  JobPostingStatus,
  RecruitmentBranch,
} from '@/types/recruitment';
import { recruitmentService } from '@/services/recruitmentService';
import {
  EMPLOYMENT_TYPE_LABELS,
  JOB_STATUS_LABELS,
  RECRUITMENT_BRANCH_LABELS,
  validateJobPostingForm,
} from '@/utils/recruitmentEngine';
import { useAuthStore } from '@/stores/useAuthStore';
import { ModalPortal } from '@/components/common/ModalPortal';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';

export interface JobPostingFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (savedJob: JobPosting, isEdit: boolean) => void;
  initialJob?: JobPosting | null;
}

function getDefaultDeadlineDate(daysAhead = 30): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const JobPostingFormModal: React.FC<JobPostingFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialJob = null,
}) => {
  const { profile, activeInstitution } = useAuthStore();
  const isEditMode = Boolean(initialJob);

  const defaultBranch: RecruitmentBranch =
    activeInstitution?.branch_type === 'akhwat' ? 'akhwat' : 'ikhwan';

  const [title, setTitle] = useState('');
  const [branch, setBranch] = useState<RecruitmentBranch>(defaultBranch);
  const [employmentType, setEmploymentType] = useState<EmploymentType>('full_time');
  const [headcount, setHeadcount] = useState<string>('1');
  const [deadline, setDeadline] = useState<string>(getDefaultDeadlineDate(30));
  const [status, setStatus] = useState<JobPostingStatus>('published');
  const [compensationRange, setCompensationRange] = useState('');
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState('');
  const [responsibilities, setResponsibilities] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dialogCardRef = useRef<HTMLDivElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }

    if (initialJob) {
      setTitle(initialJob.title || '');
      setBranch(initialJob.branch || defaultBranch);
      setEmploymentType(initialJob.employment_type || 'full_time');
      setHeadcount(String(initialJob.headcount || 1));
      setDeadline(initialJob.deadline || getDefaultDeadlineDate(30));
      setStatus(initialJob.status || 'published');
      setCompensationRange(initialJob.compensation_range || '');
      setDescription(initialJob.description || '');
      setRequirements(initialJob.requirements || '');
      setResponsibilities(initialJob.responsibilities || '');
    } else {
      setTitle('');
      setBranch(defaultBranch);
      setEmploymentType('full_time');
      setHeadcount('1');
      setDeadline(getDefaultDeadlineDate(30));
      setStatus('published');
      setCompensationRange('');
      setDescription('');
      setRequirements('');
      setResponsibilities('');
    }
  }, [isOpen, initialJob, defaultBranch]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const payload: JobPostingInputPayload = {
      institution_id:
        branch === 'ikhwan'
          ? '11111111-1111-1111-1111-111111111111'
          : branch === 'akhwat'
          ? '22222222-2222-2222-2222-222222222222'
          : activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
      title: title.trim(),
      branch,
      employment_type: employmentType,
      headcount: Number(headcount),
      deadline: deadline.trim(),
      status,
      compensation_range: compensationRange.trim() || null,
      description: description.trim(),
      requirements: requirements.trim() || null,
      responsibilities: responsibilities.trim() || null,
    };

    const validation = validateJobPostingForm(payload);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] || 'Mohon lengkapi data lowongan.';
      setErrorMsg(firstError);
      if (scrollBodyRef.current) {
        scrollBodyRef.current.scrollTop = 0;
      }
      return;
    }

    setSaving(true);
    try {
      const saved = initialJob
        ? await recruitmentService.updateJobPosting(initialJob.id, payload, profile?.id)
        : await recruitmentService.createJobPosting(payload, profile?.id);

      onSuccess(saved, isEditMode);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan lowongan pekerjaan. Silakan coba lagi.'
      );
      if (scrollBodyRef.current) {
        scrollBodyRef.current.scrollTop = 0;
      }
    } finally {
      setSaving(false);
    }
  };

  const inputFieldClass =
    'w-full min-h-[38px] px-3 py-2 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)] placeholder:opacity-50 focus:outline-none focus:border-[var(--nx-ink)] transition-colors';

  const selectTriggerClass =
    'min-h-[38px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px] hover:border-[var(--nx-hairline-strong)]';

  const sectionCardClass =
    'p-3.5 sm:p-4 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-3';

  const submitLabel = saving
    ? 'Menyimpan...'
    : isEditMode
    ? 'Simpan Perubahan'
    : status === 'published'
    ? 'Publikasikan Lowongan'
    : 'Simpan Lowongan';

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="job-posting-modal-title"
        className="fixed inset-0 z-[110] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 overflow-hidden animate-fade-in"
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          data-testid="job-posting-form-modal-card"
          className="w-full max-w-2xl h-[92dvh] max-h-[92dvh] md:h-[min(86dvh,760px)] md:max-h-[90dvh] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)] flex flex-col overflow-hidden focus:outline-none"
        >
          {/* Mobile sheet drag handle */}
          <div
            className="md:hidden w-9 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mt-2.5 shrink-0"
            aria-hidden="true"
          />

          {/* Sticky Modal Header */}
          <div className="px-4 pt-3 pb-3 sm:px-6 sm:pt-5 sm:pb-4 border-b border-[var(--nx-hairline)] shrink-0 bg-[var(--nx-surface)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Briefcase className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div className="min-w-0">
                  <h2
                    id="job-posting-modal-title"
                    className="text-base sm:text-lg font-bold text-[var(--nx-ink)] tracking-tight truncate"
                  >
                    {isEditMode ? 'Edit Lowongan Pekerjaan' : 'Buka Lowongan Pekerjaan Baru'}
                  </h2>
                  <p className="text-[11px] sm:text-xs text-[var(--nx-ink)] opacity-80 truncate">
                    Lowongan berstatus Dibuka otomatis tayang pada Portal Karir Publik (/careers)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer shrink-0 inline-flex items-center justify-center"
                aria-label="Tutup"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Form Body + Sticky Footer */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs"
          >
            <div
              ref={scrollBodyRef}
              className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] px-4 py-3.5 sm:px-6 sm:py-4 space-y-3.5 overscroll-contain pb-10"
            >
              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Section 1: Informasi Utama */}
              <div className={sectionCardClass}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--nx-hairline)]">
                  <h3 className="nx-card-title text-[13px] sm:text-sm font-semibold text-[var(--nx-ink)] flex items-center gap-2">
                    <Briefcase className="w-4 h-4 shrink-0 text-[var(--nx-ink)]" />
                    <span>Informasi Utama Lowongan</span>
                  </h3>
                  <span className="text-[11px] text-[var(--nx-ink)] opacity-75">
                    Kolom bertanda * wajib diisi
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="job-title"
                    className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                  >
                    Judul Posisi Lowongan *
                  </label>
                  <input
                    id="job-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Guru Tahfidz Al-Qur'an Putra / Staf Tata Usaha"
                    className={inputFieldClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="job-branch"
                      className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                    >
                      Cabang Penempatan *
                    </label>
                    <NativeSelect
                      id="job-branch"
                      aria-label="Cabang Penempatan"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value as RecruitmentBranch)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                    >
                      {(Object.keys(RECRUITMENT_BRANCH_LABELS) as RecruitmentBranch[]).map((key) => (
                        <option key={key} value={key}>
                          {RECRUITMENT_BRANCH_LABELS[key]}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div>
                    <label
                      htmlFor="job-employment-type"
                      className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                    >
                      Jenis Hubungan Kerja *
                    </label>
                    <NativeSelect
                      id="job-employment-type"
                      aria-label="Jenis Hubungan Kerja"
                      value={employmentType}
                      onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                    >
                      {(Object.keys(EMPLOYMENT_TYPE_LABELS) as EmploymentType[]).map((key) => (
                        <option key={key} value={key}>
                          {EMPLOYMENT_TYPE_LABELS[key]}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="job-headcount"
                      className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                    >
                      Kuota Kebutuhan (Orang) *
                    </label>
                    <input
                      id="job-headcount"
                      type="number"
                      min={1}
                      max={100}
                      required
                      value={headcount}
                      onChange={(e) => setHeadcount(e.target.value)}
                      className={`${inputFieldClass} font-mono nx-tabular`}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="job-deadline"
                      className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                    >
                      Batas Akhir Lamaran *
                    </label>
                    <input
                      id="job-deadline"
                      type="date"
                      required
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      className={`${inputFieldClass} nx-tabular`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="job-status"
                      className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                    >
                      Status Publikasi *
                    </label>
                    <NativeSelect
                      id="job-status"
                      aria-label="Status Publikasi"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as JobPostingStatus)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                    >
                      {(Object.keys(JOB_STATUS_LABELS) as JobPostingStatus[]).map((key) => (
                        <option key={key} value={key}>
                          {JOB_STATUS_LABELS[key]}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div>
                    <label
                      htmlFor="job-compensation"
                      className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                    >
                      Kisaran Kompensasi / Tunjangan
                    </label>
                    <input
                      id="job-compensation"
                      type="text"
                      value={compensationRange}
                      onChange={(e) => setCompensationRange(e.target.value)}
                      placeholder="Contoh: Rp 3.500.000 - Rp 4.500.000 + Asrama"
                      className={inputFieldClass}
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Uraian, Kualifikasi & Tanggung Jawab */}
              <div className={sectionCardClass}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--nx-hairline)]">
                  <h3 className="nx-card-title text-[13px] sm:text-sm font-semibold text-[var(--nx-ink)] flex items-center gap-2">
                    <FileText className="w-4 h-4 shrink-0 text-[var(--nx-ink)]" />
                    <span>Deskripsi, Kualifikasi & Tanggung Jawab</span>
                  </h3>
                  <span className="text-[11px] text-[var(--nx-ink)] opacity-75">
                    Ditampilkan di halaman detail lowongan
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="job-description"
                    className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                  >
                    Deskripsi Pekerjaan *
                  </label>
                  <textarea
                    id="job-description"
                    rows={3}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Jelaskan ringkasan peran, lingkungan kerja pesantren, dan tujuan posisi ini..."
                    className={`${inputFieldClass} resize-y`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="job-requirements"
                    className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                  >
                    Kualifikasi & Persyaratan
                  </label>
                  <textarea
                    id="job-requirements"
                    rows={3}
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    placeholder="- Pendidikan minimal S1 relevan&#10;- Mampu membaca Al-Qur'an dengan baik&#10;- Berakhlak mulia dan siap bekerjasama"
                    className={`${inputFieldClass} resize-y`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="job-responsibilities"
                    className="block font-semibold mb-1 text-[var(--nx-ink)] text-[11px] sm:text-xs"
                  >
                    Tanggung Jawab Utama
                  </label>
                  <textarea
                    id="job-responsibilities"
                    rows={3}
                    value={responsibilities}
                    onChange={(e) => setResponsibilities(e.target.value)}
                    placeholder="- Melaksanakan tugas harian unit sesuai SOP yayasan&#10;- Menyusun laporan berkala kepada kepala unit/divisi"
                    className={`${inputFieldClass} resize-y`}
                  />
                </div>
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div className="px-4 pt-2.5 pb-[calc(10px+var(--safe-bottom))] sm:px-6 sm:py-3.5 min-h-[60px] sm:min-h-[68px] border-t border-[var(--nx-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--nx-surface)]">
              <span className="text-[11px] text-[var(--nx-ink)] opacity-75 truncate">
                Status: <strong className="opacity-100">{JOB_STATUS_LABELS[status]}</strong>
              </span>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="h-10 px-4 text-[13px] font-semibold bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] active:scale-[0.98] rounded-full inline-flex items-center justify-center transition-all cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 text-[13px] bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold rounded-full inline-flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-[var(--nx-on-ink)] border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{submitLabel}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};
