// src/utils/recruitmentEngine.ts
// Pure utility engine for file validation, rate limiting, application number generation, and candidate mapping

import {
  ApplicationSubmissionPayload,
  ConversionPreview,
  EmploymentType,
  JobApplication,
  JobPostingInputPayload,
  JobPostingStatus,
  PipelineStage,
  RecruitmentBranch,
} from '@/types/recruitment';

// Max file size: 5 MB
export const MAX_CV_FILE_SIZE_BYTES = 5 * 1024 * 1024;

// Allowed MIME types for CV
export const ALLOWED_CV_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

// Disallowed executable extensions
export const DANGEROUS_EXTENSIONS = [
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.php',
  '.js',
  '.py',
  '.vbs',
  '.jar',
  '.msi',
];

/**
 * Validates uploaded CV file for size, MIME type, and dangerous extension
 */
export function validateCvFile(file: { name: string; size: number; type: string }): {
  valid: boolean;
  error?: string;
} {
  if (!file || !file.name) {
    return { valid: false, error: 'File CV / resume wajib diunggah.' };
  }

  // Check file size
  if (file.size > MAX_CV_FILE_SIZE_BYTES) {
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Ukuran file CV (${sizeInMb} MB) melebihi batas maksimum 5 MB.`,
    };
  }

  if (file.size === 0) {
    return { valid: false, error: 'File CV kosong (0 bytes).' };
  }

  // Check dangerous extensions anywhere in the extension chain
  const lowerName = file.name.toLowerCase();
  for (const ext of DANGEROUS_EXTENSIONS) {
    if (lowerName.endsWith(ext) || lowerName.includes(`${ext}.`)) {
      return {
        valid: false,
        error: `Format file ${ext} tidak diizinkan demi keamanan sistem.`,
      };
    }
  }

  // Check allowed extensions (.pdf, .doc, .docx)
  const hasAllowedExt =
    lowerName.endsWith('.pdf') || lowerName.endsWith('.doc') || lowerName.endsWith('.docx');

  if (!hasAllowedExt) {
    return {
      valid: false,
      error: 'Format file tidak didukung. Mohon unggah dokumen format PDF atau Word (.doc, .docx).',
    };
  }

  // If MIME type is provided, verify it is among allowed types or binary stream
  if (file.type) {
    const isAllowedMime =
      ALLOWED_CV_MIME_TYPES.includes(file.type) || file.type === 'application/octet-stream';
    if (!isAllowedMime) {
      return {
        valid: false,
        error: 'Format file tidak didukung. Mohon unggah dokumen format PDF atau Word (.doc, .docx).',
      };
    }
  }

  return { valid: true };
}

/**
 * Validates public application form inputs
 */
export function validateApplicationForm(payload: ApplicationSubmissionPayload): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};

  if (!payload.applicant_name || payload.applicant_name.trim().length < 3) {
    errors.applicant_name = 'Nama lengkap wajib diisi minimal 3 karakter.';
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!payload.email || !emailRegex.test(payload.email.trim())) {
    errors.email = 'Format alamat email tidak valid.';
  }

  const phoneDigits = (payload.phone || '').replace(/\D/g, '');
  if (!phoneDigits || phoneDigits.length < 9 || phoneDigits.length > 15) {
    errors.phone = 'Nomor telepon/WhatsApp wajib diisi (9-15 digit).';
  }

  if (!payload.gender || !['L', 'P'].includes(payload.gender)) {
    errors.gender = 'Jenis kelamin wajib dipilih.';
  }

  if (!payload.branch_preference || !['ikhwan', 'akhwat'].includes(payload.branch_preference)) {
    errors.branch_preference = 'Cabang penempatan wajib dipilih.';
  }

  const cvValidation = validateCvFile(payload.cv_file);
  if (!cvValidation.valid && cvValidation.error) {
    errors.cv_file = cvValidation.error;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Generates human-readable application number
 * Example: APP-202610-0042
 */
let applicationSequence = 1;

export function generateApplicationNumber(sequence?: number): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const seq = sequence ?? applicationSequence++;
  const paddedSeq = String(seq).padStart(4, '0');
  return `APP-${year}${month}-${paddedSeq}`;
}

export function resetApplicationSequence(): void {
  applicationSequence = 1;
}

// In-Memory Rate Limiter Store
interface RateLimitEntry {
  ipHash: string;
  email: string;
  jobId: string;
  timestamp: number;
}

const rateLimitStore: RateLimitEntry[] = [];

/**
 * Checks client rate limit:
 * 1. Max 3 submissions per 10 minutes per IP/client hash
 * 2. Max 1 submission per email for the same job in 24 hours (Duplicate protection)
 */
export function checkApplicationRateLimit(
  ipHash: string,
  email: string,
  jobId: string
): { allowed: boolean; reason?: string } {
  const now = Date.now();
  const tenMinutesAgo = now - 10 * 60 * 1000;
  const oneDayAgo = now - 24 * 60 * 60 * 1000;

  // Purge entries older than 24h
  for (let i = rateLimitStore.length - 1; i >= 0; i--) {
    if (rateLimitStore[i].timestamp < oneDayAgo) {
      rateLimitStore.splice(i, 1);
    }
  }

  // 1. Check duplicate email for the same job
  const normalizedEmail = email.toLowerCase().trim();
  const duplicate = rateLimitStore.find(
    (e) =>
      e.email === normalizedEmail &&
      e.jobId === jobId &&
      e.timestamp >= oneDayAgo
  );

  if (duplicate) {
    return {
      allowed: false,
      reason:
        'Anda telah mengajukan lamaran untuk posisi ini. Mohon tunggu proses seleksi atau hubungi panitia rekrutmen.',
    };
  }

  // 2. Check submissions from this IP/client in last 10 minutes
  const recentSubmissionsFromIp = rateLimitStore.filter(
    (e) => e.ipHash === ipHash && e.timestamp >= tenMinutesAgo
  );

  if (recentSubmissionsFromIp.length >= 3) {
    return {
      allowed: false,
      reason:
        'Terlalu banyak pengajuan lamaran dalam waktu singkat (rate limit). Mohon coba kembali dalam 10 menit.',
    };
  }

  return { allowed: true };
}

/**
 * Records an attempt into the rate limit store
 */
export function recordApplicationAttempt(ipHash: string, email: string, jobId: string): void {
  rateLimitStore.push({
    ipHash,
    email: email.toLowerCase().trim(),
    jobId,
    timestamp: Date.now(),
  });
}

/**
 * Resets the rate limit store (used in test suites)
 */
export function resetRateLimitStore(): void {
  rateLimitStore.length = 0;
}

/**
 * Pipeline stages metadata & labels
 */
export const PIPELINE_STAGES: Record<
  PipelineStage,
  { label: string; ar: string; description: string; step: number }
> = {
  administrasi: {
    label: 'Seleksi Administrasi',
    ar: 'فرز الملفات الإدارية',
    description: 'Pemeriksaan berkas CV, kualifikasi syar`i, dan kelengkapan dokumen',
    step: 1,
  },
  shortlist: {
    label: 'Shortlist Berkas',
    ar: 'القائمة القصيرة',
    description: 'Kandidat lolos kualifikasi awal yang siap dipanggil wawancara',
    step: 2,
  },
  wawancara: {
    label: 'Wawancara (Interview)',
    ar: 'المقابلة الشخصية',
    description: 'Wawancara kompetensi dengan Kepala Divisi terkait dan HR',
    step: 3,
  },
  tes_praktik: {
    label: 'Tes Praktik / Microteaching',
    ar: 'الاختبار العملي',
    description: 'Uji hafalan/tilawah Quran, praktik mengajar, atau tes teknis',
    step: 4,
  },
  keputusan: {
    label: 'Keputusan Akhir',
    ar: 'القرار النهائي',
    description: 'Penetapan kandidat diterima (hired), cadangan, atau ditolak',
    step: 5,
  },
};

/**
 * Builds preview for converting a hired candidate into an Employee profile
 */
export function buildConversionPreview(
  application: JobApplication,
  existingEmployeeCount: number = 2
): ConversionPreview {
  const branchPrefix = application.branch_preference === 'ikhwan' ? 'IKH' : 'AKH';
  const seq = String(existingEmployeeCount + 1).padStart(3, '0');
  const suggestedNip = `TY-${branchPrefix}-${seq}`;

  const todayStr = new Date().toISOString().split('T')[0];

  return {
    applicant: {
      id: application.id,
      application_no: application.application_no,
      name: application.applicant_name,
      email: application.email,
      phone: application.phone,
      gender: application.gender,
      branch: application.branch_preference,
      job_title: application.job?.title || 'Pegawai Ponpes At Tibyan',
      education: application.education,
    },
    suggestedProfile: {
      employee_code: suggestedNip,
      full_name: application.applicant_name,
      email: application.email,
      phone: application.phone,
      gender: application.gender,
      institution_id: application.institution_id,
      unit_id: application.unit_preference_id || application.job?.unit_id || '',
      unit_name: application.unit_name || application.job?.unit_name || 'Unit Penempatan',
      position_id: application.job?.position_id || '',
      position_name: application.job?.position_name || application.job?.title || 'Staf / Guru',
      employment_status:
        application.job?.employment_type === 'full_time' ? 'permanent' : 'contract',
      joined_date: todayStr,
    },
  };
}

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: 'Penuh Waktu (Full-Time)',
  part_time: 'Paruh Waktu (Part-Time)',
  contract: 'Kontrak (PKWT)',
  internship: 'Magang',
  honorary: 'Honorer / Pengabdian',
};

export const JOB_STATUS_LABELS: Record<JobPostingStatus, string> = {
  published: 'Dibuka (Publik)',
  draft: 'Draft (Internal)',
  closed: 'Ditutup',
  archived: 'Diarsipkan',
};

export const RECRUITMENT_BRANCH_LABELS: Record<RecruitmentBranch, string> = {
  ikhwan: 'Cabang Ikhwan (Putra)',
  akhwat: 'Cabang Akhwat (Putri)',
  all: 'Semua Cabang (Ikhwan & Akhwat)',
};

const VALID_BRANCHES: RecruitmentBranch[] = ['ikhwan', 'akhwat', 'all'];
const VALID_EMPLOYMENT_TYPES: EmploymentType[] = [
  'full_time',
  'part_time',
  'contract',
  'internship',
  'honorary',
];
const VALID_JOB_STATUSES: JobPostingStatus[] = ['draft', 'published', 'closed', 'archived'];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pure validation helper for creating or editing a job posting
 */
export function validateJobPostingForm(payload: Partial<JobPostingInputPayload>): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};

  if (!payload.title || payload.title.trim().length < 3) {
    errors.title = 'Judul posisi lowongan wajib diisi minimal 3 karakter.';
  }

  if (!payload.branch || !VALID_BRANCHES.includes(payload.branch)) {
    errors.branch = 'Cabang penempatan wajib dipilih.';
  }

  if (!payload.employment_type || !VALID_EMPLOYMENT_TYPES.includes(payload.employment_type)) {
    errors.employment_type = 'Jenis hubungan kerja wajib dipilih.';
  }

  const headcountNum = Number(payload.headcount);
  if (!Number.isInteger(headcountNum) || headcountNum < 1 || headcountNum > 100) {
    errors.headcount = 'Kuota kebutuhan harus berupa angka bulat antara 1 hingga 100 orang.';
  }

  if (!payload.deadline || !ISO_DATE_RE.test(payload.deadline.trim())) {
    errors.deadline = 'Batas akhir lamaran (deadline) wajib diisi dengan format tanggal valid.';
  }

  if (!payload.description || payload.description.trim().length < 10) {
    errors.description = 'Deskripsi pekerjaan wajib diisi minimal 10 karakter.';
  }

  if (payload.status && !VALID_JOB_STATUSES.includes(payload.status)) {
    errors.status = 'Status publikasi lowongan tidak valid.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
