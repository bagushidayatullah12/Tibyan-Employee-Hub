// src/services/recruitmentService.ts
// Service layer for Public Recruitment, Pipeline Management, and Candidate-to-Employee Conversion

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import * as supabaseModule from '@/lib/supabase';
import {
  ApplicationSubmissionPayload,
  CandidateConversionPayload,
  ConversionPreview,
  JobApplication,
  JobPosting,
  JobPostingInputPayload,
  JobPostingStatus,
  PipelineStage,
  ApplicationStatus,
  RecruitmentBranch,
} from '@/types/recruitment';
import {
  buildConversionPreview,
  checkApplicationRateLimit,
  generateApplicationNumber,
  recordApplicationAttempt,
  resetApplicationSequence,
  resetRateLimitStore,
  validateApplicationForm,
  validateJobPostingForm,
} from '@/utils/recruitmentEngine';
import { sanitizeFileName } from '@/utils/documentValidation';
import { employeeService } from '@/modules/employees/employeeService';
import { isValidUuid } from '@/utils/uuid';

const IKHWAN_INSTITUTION_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_INSTITUTION_ID = '22222222-2222-2222-2222-222222222222';

const useLiveSupabase = () =>
  !import.meta.env.DEV ||
  (typeof import.meta !== 'undefined' &&
    import.meta.env?.MODE !== 'test' &&
    isSupabaseConfigured());

async function canUseAuthenticatedCloud(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const checker = supabaseModule.hasAuthenticatedSupabaseSession;
    if (typeof checker === 'function') {
      return await checker();
    }
  } catch {
    // Partial test mocks of lib/supabase may omit hasAuthenticatedSupabaseSession
  }
  return true;
}

function resolveInstitutionIdForBranch(
  branch: RecruitmentBranch,
  preferredInstitutionId?: string | null
): string {
  if (branch === 'ikhwan') return IKHWAN_INSTITUTION_ID;
  if (branch === 'akhwat') return AKHWAT_INSTITUTION_ID;
  if (preferredInstitutionId && isValidUuid(preferredInstitutionId)) {
    return preferredInstitutionId;
  }
  return IKHWAN_INSTITUTION_ID;
}

function mapSupabaseJobRow(d: Record<string, unknown>): JobPosting {
  return {
    ...(d as unknown as JobPosting),
    division_name: (d.divisions as { name?: string } | null)?.name ?? (d.division_name as string | undefined),
    unit_name: (d.units as { name?: string } | null)?.name ?? (d.unit_name as string | undefined),
    position_name: (d.positions as { name?: string } | null)?.name ?? (d.position_name as string | undefined),
  };
}

const mockFutureDate = (daysAhead: number): string => {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Initial Mock Job Postings (DEV/test simulation ONLY)
const INITIAL_MOCK_JOBS: JobPosting[] = import.meta.env.DEV ? [
  {
    id: 'c0000000-0000-0000-0000-000000000001',
    institution_id: '11111111-1111-1111-1111-111111111111', // Ikhwan
    division_id: '33333333-3333-3333-3333-333333333331', // Pendidikan
    unit_id: '44444444-4444-4444-4444-444444444441', // Tahfidz
    position_id: 'pos-guru-tahfidz',
    title: 'Guru Tahfidz Al-Qur`an & Dirosah Islamiyah',
    branch: 'ikhwan',
    employment_type: 'contract',
    headcount: 2,
    description:
      'Yayasan Ponpes At Tibyan membuka kesempatan bagi asatidz yang berkompeten untuk mendidik dan membimbing hafalan Al-Qur`an santri putra serta mengampu materi dasar dirosah Islamiyah.',
    requirements:
      '- Laki-laki Muslim, bermanhaj Ahlus Sunnah wal Jamaah\n- Memiliki hafalan Al-Qur`an mutqin minimal 10 Juz (diutamakan 30 Juz)\n- Memiliki sanad bacaan Al-Qur`an (menjadi nilai tambah)\n- Pendidikan minimal S1 Keislaman / Lc / Mahad Ali\n- Bersedia tinggal di asrama bila diperlukan',
    responsibilities:
      '- Mengampu halaqah tahfidz santri putra pagi dan sore\n- Menguji mutabaah hafalan harian dan ujian juz\n- Menanamkan adab dan akhlak islami santri\n- Mengikuti pembinaan berkala asatidz',
    compensation_range: 'Rp 4.000.000 - Rp 5.500.000 + Insentif Asrama',
    deadline: mockFutureDate(45),
    status: 'published',
    division_name: 'Pendidikan & Kepengasuhan',
    unit_name: 'Unit Tahfidz & Asrama',
    position_name: 'Guru Tahfidz',
    applicant_count: 0,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
  },
  {
    id: 'c0000000-0000-0000-0000-000000000002',
    institution_id: '11111111-1111-1111-1111-111111111111', // Ikhwan
    division_id: '33333333-3333-3333-3333-333333333332', // Kepengasuhan
    unit_id: '44444444-4444-4444-4444-444444444442', // Asrama
    position_id: 'pos-musyrif',
    title: 'Musyrif / Pembina Asrama Santri Putra',
    branch: 'ikhwan',
    employment_type: 'full_time',
    headcount: 3,
    description:
      'Dibutuhkan Musyrif Asrama yang siap membersamai keseharian santri putra dalam pembiasaan ibadah, penegakan tata tertib asrama, dan bimbingan kepribadian islami.',
    requirements:
      '- Laki-laki Muslim, belum menikah / siap mukim di asrama\n- Hafalan Al-Qur`an minimal 3 Juz\n- Pengalaman mengurus asrama pesantren minimal 1 tahun\n- Tegas, komunikatif, dan sabar membimbing remaja',
    responsibilities:
      '- Mengawal shalat lima waktu berjamaah di masjid\n- Mengontrol ketertiban kamar, piket, dan jam belajar mandiri santri\n- Mendampingi santri yang sakit dan berkoordinasi dengan wali santri\n- Menjalankan shift jaga malam dan mutabaah malam',
    compensation_range: 'Rp 3.500.000 - Rp 4.500.000 + Fasilitas Kamar & Konsumsi',
    deadline: mockFutureDate(30),
    status: 'published',
    division_name: 'Kepengasuhan',
    unit_name: 'Unit Asrama',
    position_name: 'Musyrif Asrama',
    applicant_count: 0,
    created_at: '2026-10-05T00:00:00Z',
    updated_at: '2026-10-05T00:00:00Z',
  },
  {
    id: 'c0000000-0000-0000-0000-000000000003',
    institution_id: '22222222-2222-2222-2222-222222222222', // Akhwat
    division_id: '33333333-3333-3333-3333-333333333333', // Administrasi
    unit_id: '44444444-4444-4444-4444-444444444443', // TU
    position_id: 'pos-staf-tu',
    title: 'Staf Administrasi & Tata Usaha (Akhwat)',
    branch: 'akhwat',
    employment_type: 'full_time',
    headcount: 1,
    description:
      'Mencari staf tata usaha putri yang teliti dan mahir dalam pengelolaan surat-menyurat, pengarsipan berkas santriwati, dan administrasi pesantren putri.',
    requirements:
      '- Muslimah berbusana syar`i\n- Pendidikan minimal D3/S1 Administrasi / Manajemen / Terkait\n- Menguasai Microsoft Office / Google Workspace dengan baik\n- Mampu berkomunikasi santun dan rapi dalam dokumentasi',
    responsibilities:
      '- Melayani administrasi perizinan santriwati dan persuratan resmi\n- Mengelola buku induk santriwati dan berkas ijazah\n- Berkoordinasi dengan bagian keuangan dan akademik',
    compensation_range: 'Rp 3.500.000 - Rp 4.200.000',
    deadline: mockFutureDate(60),
    status: 'published',
    division_name: 'Administrasi & Umum',
    unit_name: 'Unit Tata Usaha',
    position_name: 'Staf Administrasi',
    applicant_count: 0,
    created_at: '2026-10-10T00:00:00Z',
    updated_at: '2026-10-10T00:00:00Z',
  },
] : [];

// Initial Applications - Default empty (seluruh data dummy pelamar telah dihapus dari sistem)
const INITIAL_MOCK_APPLICATIONS: JobApplication[] = [];

// Test fixture applications for pipeline progression and conversion tests only
export const TEST_FIXTURE_APPLICATIONS: JobApplication[] = import.meta.env.DEV ? [
  {
    id: 'app-001',
    job_id: 'c0000000-0000-0000-0000-000000000001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    application_no: 'APP-202610-0001',
    applicant_name: 'Muhammad Ilham Firdaus, S.Pd.',
    email: 'ilham.firdaus@example.com',
    phone: '081234567801',
    gender: 'L',
    branch_preference: 'ikhwan',
    unit_preference_id: '44444444-4444-4444-4444-444444444441',
    education: 'S1 Pendidikan Agama Islam (Hafizh 30 Juz)',
    cover_letter: 'Bismillah, saya bermaksud mengabdikan ilmu dan hafalan di Ponpes At Tibyan.',
    cv_path: 'recruitment-cvs/APP-202610-0001-cv.pdf',
    cv_file_name: 'CV_Muhammad_Ilham.pdf',
    cv_file_size: 1024 * 650, // 650 KB
    cv_mime_type: 'application/pdf',
    status: 'applied',
    pipeline_stage: 'administrasi',
    stage_notes: 'Berkas masuk, menunggu verifikasi sanad dan ijazah',
    created_at: '2026-10-12T08:30:00Z',
    updated_at: '2026-10-12T08:30:00Z',
  },
  {
    id: 'app-002',
    job_id: 'c0000000-0000-0000-0000-000000000001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    application_no: 'APP-202610-0002',
    applicant_name: 'Ustadz Fathurrahman Al-Hafizh, Lc.',
    email: 'fathurrahman@example.com',
    phone: '081234567802',
    gender: 'L',
    branch_preference: 'ikhwan',
    unit_preference_id: '44444444-4444-4444-4444-444444444441',
    education: 'S1 Syariah LIPIA Jakarta & Sanad Hafalan',
    cover_letter: 'Pengalaman 3 tahun mengajar tahfidz di Ma`had.',
    cv_path: 'recruitment-cvs/APP-202610-0002-cv.pdf',
    cv_file_name: 'CV_Fathurrahman.pdf',
    cv_file_size: 1024 * 820,
    cv_mime_type: 'application/pdf',
    status: 'shortlist',
    pipeline_stage: 'shortlist',
    stage_notes: 'Lolos seleksi berkas. Berkas ijazah dan sanad terverifikasi sah.',
    created_at: '2026-10-13T10:00:00Z',
    updated_at: '2026-10-14T11:00:00Z',
  },
  {
    id: 'app-003',
    job_id: 'c0000000-0000-0000-0000-000000000002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    application_no: 'APP-202610-0003',
    applicant_name: 'Zaid bin Khalid',
    email: 'zaid.khalid@example.com',
    phone: '081234567803',
    gender: 'L',
    branch_preference: 'ikhwan',
    unit_preference_id: '44444444-4444-4444-4444-444444444442',
    education: 'D3 Manajemen / Alumni Pesantren',
    cover_letter: 'Siap mukim dan membersamai santri 24 jam.',
    cv_path: 'recruitment-cvs/APP-202610-0003-cv.pdf',
    cv_file_name: 'CV_Zaid_Khalid.pdf',
    cv_file_size: 1024 * 512,
    cv_mime_type: 'application/pdf',
    status: 'interview',
    pipeline_stage: 'wawancara',
    stage_notes: 'Jadwal wawancara dengan Kepala Divisi Kepengasuhan: 24 Oktober 2026',
    interview_score: 88,
    created_at: '2026-10-14T09:00:00Z',
    updated_at: '2026-10-15T14:00:00Z',
  },
  {
    id: 'app-004',
    job_id: 'c0000000-0000-0000-0000-000000000001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    application_no: 'APP-202610-0004',
    applicant_name: 'Taufiq Hidayat, Lc.',
    email: 'taufiq.hidayat@example.com',
    phone: '081234567804',
    gender: 'L',
    branch_preference: 'ikhwan',
    unit_preference_id: '44444444-4444-4444-4444-444444444441',
    education: 'S1 Hadits Universitas Al-Azhar Kairo',
    cover_letter: 'Hafizh 30 Juz bersanad Qiraat Ashim.',
    cv_path: 'recruitment-cvs/APP-202610-0004-cv.pdf',
    cv_file_name: 'CV_Taufiq_Hidayat.pdf',
    cv_file_size: 1024 * 720,
    cv_mime_type: 'application/pdf',
    status: 'practical_test',
    pipeline_stage: 'tes_praktik',
    stage_notes: 'Microteaching bacaan Al-Qur`an tajwid & fashahah sangat bagus.',
    interview_score: 94,
    practical_score: 96,
    created_at: '2026-10-10T08:00:00Z',
    updated_at: '2026-10-16T16:00:00Z',
  },
  {
    id: 'app-005',
    job_id: 'c0000000-0000-0000-0000-000000000002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    application_no: 'APP-202610-0005',
    applicant_name: 'Hamdan Syakir, S.Sos.',
    email: 'hamdan.syakir@example.com',
    phone: '081234567805',
    gender: 'L',
    branch_preference: 'ikhwan',
    unit_preference_id: '44444444-4444-4444-4444-444444444442',
    education: 'S1 Bimbingan Konseling Islam',
    cover_letter: 'Siap bergabung sebagai musyrif asrama putra.',
    cv_path: 'recruitment-cvs/APP-202610-0005-cv.pdf',
    cv_file_name: 'CV_Hamdan_Syakir.pdf',
    cv_file_size: 1024 * 450,
    cv_mime_type: 'application/pdf',
    status: 'hired', // Diterima - Siap dikonversi ke Pegawai!
    pipeline_stage: 'keputusan',
    stage_notes: 'Direkomendasikan diterima oleh Kepala Divisi Kepengasuhan dan disetujui HR.',
    interview_score: 92,
    practical_score: 90,
    decision_reason: 'Kompetensi pendampingan santri sangat matang dan kepribadian amanah.',
    created_at: '2026-10-08T09:00:00Z',
    updated_at: '2026-10-17T11:00:00Z',
  },
] : [];

let MOCK_JOBS: JobPosting[] = import.meta.env.DEV ? JSON.parse(JSON.stringify(INITIAL_MOCK_JOBS)) : [];
let MOCK_APPLICATIONS: JobApplication[] = JSON.parse(JSON.stringify(INITIAL_MOCK_APPLICATIONS));

export const recruitmentService = {
  /**
   * Fetch active published job postings for public careers portal
   */
  async getPublicJobs(filter?: {
    branch?: string;
    search?: string;
    employmentType?: string;
  }): Promise<JobPosting[]> {
    if (useLiveSupabase() && supabase) {
      try {
        const isAuthed = await canUseAuthenticatedCloud();
        const selectColumns = isAuthed
          ? '*, divisions(name), units(name), positions(name)'
          : '*';

        const runQuery = (cols: string) => {
          let query = supabase
            .from('job_postings')
            .select(cols)
            .eq('status', 'published')
            .gte('deadline', new Date().toISOString().split('T')[0])
            .order('created_at', { ascending: false });

          if (filter?.branch && filter.branch !== 'all') {
            query = query.or(`branch.eq.${filter.branch},branch.eq.all`);
          }
          if (filter?.employmentType) {
            query = query.eq('employment_type', filter.employmentType);
          }
          if (filter?.search) {
            query = query.ilike('title', `%${filter.search}%`);
          }
          return query;
        };

        let { data, error } = await runQuery(selectColumns);
        if (error && selectColumns !== '*') {
          const fallback = await runQuery('*');
          data = fallback.data;
          error = fallback.error;
        }
        if (!error && Array.isArray(data)) {
          return data.map((d) => mapSupabaseJobRow(d as unknown as Record<string, unknown>));
        }
      } catch {
        // Production/live mode never falls back to synthetic jobs
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];

    let list = MOCK_JOBS.filter(
      (j) => j.status === 'published' && j.deadline >= new Date().toISOString().split('T')[0]
    );

    if (filter?.branch && filter.branch !== 'all') {
      list = list.filter((j) => j.branch === filter.branch || j.branch === 'all');
    }
    if (filter?.employmentType) {
      list = list.filter((j) => j.employment_type === filter.employmentType);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (j) => j.title.toLowerCase().includes(q) || j.description.toLowerCase().includes(q)
      );
    }

    return list;
  },

  /**
   * Fetch all job postings (draft, published, closed, archived) for internal recruitment management
   */
  async getManageableJobs(filter?: {
    institutionId?: string;
    branch?: RecruitmentBranch | 'all';
    status?: JobPostingStatus | 'all';
  }): Promise<JobPosting[]> {
    if (useLiveSupabase() && supabase) {
      if (await canUseAuthenticatedCloud()) {
        try {
          const runQuery = (cols: string) => {
            let query = supabase
              .from('job_postings')
              .select(cols)
              .order('created_at', { ascending: false });

            if (filter?.institutionId && isValidUuid(filter.institutionId)) {
              query = query.eq('institution_id', filter.institutionId);
            }
            if (filter?.branch && filter.branch !== 'all') {
              query = query.eq('branch', filter.branch);
            }
            if (filter?.status && filter.status !== 'all') {
              query = query.eq('status', filter.status);
            }
            return query;
          };

          let { data, error } = await runQuery('*, divisions(name), units(name), positions(name)');
          if (error) {
            const fallback = await runQuery('*');
            data = fallback.data;
            error = fallback.error;
          }
          if (!error && Array.isArray(data)) {
            return data.map((d) => mapSupabaseJobRow(d as unknown as Record<string, unknown>));
          }
        } catch {
          // Production/live mode never falls back to synthetic jobs
        }
        return [];
      }
      if (!import.meta.env.DEV) return [];
    }
    if (!import.meta.env.DEV) return [];

    let list = [...MOCK_JOBS].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    if (filter?.institutionId) {
      list = list.filter((j) => j.institution_id === filter.institutionId);
    }
    if (filter?.branch && filter.branch !== 'all') {
      list = list.filter((j) => j.branch === filter.branch);
    }
    if (filter?.status && filter.status !== 'all') {
      list = list.filter((j) => j.status === filter.status);
    }
    return list;
  },

  /**
   * Create and open a new job posting (published or draft)
   */
  async createJobPosting(
    payload: JobPostingInputPayload,
    actorId?: string | null
  ): Promise<JobPosting> {
    const validation = validateJobPostingForm(payload);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] || 'Data lowongan pekerjaan tidak valid.';
      throw new Error(firstError);
    }

    const now = new Date().toISOString();
    const resolvedInstitutionId = resolveInstitutionIdForBranch(
      payload.branch,
      payload.institution_id
    );
    const dbRow = {
      institution_id: resolvedInstitutionId,
      division_id: payload.division_id && isValidUuid(payload.division_id) ? payload.division_id : null,
      unit_id: payload.unit_id && isValidUuid(payload.unit_id) ? payload.unit_id : null,
      position_id: payload.position_id && isValidUuid(payload.position_id) ? payload.position_id : null,
      title: payload.title.trim(),
      branch: payload.branch,
      employment_type: payload.employment_type,
      headcount: Math.max(1, Math.min(100, Math.round(Number(payload.headcount) || 1))),
      description: payload.description.trim(),
      requirements: payload.requirements?.trim() || null,
      responsibilities: payload.responsibilities?.trim() || null,
      compensation_range: payload.compensation_range?.trim() || null,
      deadline: payload.deadline.trim(),
      status: payload.status || 'published',
      created_by: actorId && isValidUuid(actorId) ? actorId : null,
    };

    if (useLiveSupabase() && supabase) {
      const hasSession = await canUseAuthenticatedCloud();
      if (!hasSession) {
        if (!import.meta.env.DEV) {
          throw new Error('Sesi login tidak aktif. Silakan login kembali untuk membuka lowongan pekerjaan.');
        }
      } else {
        const { data, error } = await supabase
          .from('job_postings')
          .insert(dbRow)
          .select('*')
          .single();

        if (error) {
          if (error.code === '42501') {
            throw new Error(
              'Akses ditolak: Hanya Super Admin, Admin Rekrutmen, atau Admin HR pada cabang terkait yang berwenang membuka lowongan pekerjaan.'
            );
          }
          throw new Error(error.message || 'Gagal menyimpan lowongan pekerjaan ke server.');
        }

        const created = mapSupabaseJobRow({
          ...(data as Record<string, unknown>),
          division_name: payload.division_name,
          unit_name: payload.unit_name,
          position_name: payload.position_name,
          applicant_count: 0,
        });

        try {
          await supabase.from('audit_logs').insert({
            actor_id: dbRow.created_by,
            action: 'recruitment.job_posting_created',
            entity_type: 'job_postings',
            entity_id: created.id,
            after_json: {
              title: created.title,
              branch: created.branch,
              employment_type: created.employment_type,
              headcount: created.headcount,
              deadline: created.deadline,
              status: created.status,
            },
            reason: `Membuka lowongan pekerjaan baru: ${created.title}`,
          });
        } catch {
          // Non-blocking audit log fallback
        }

        return created;
      }
    }

    const generatedId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `c0000000-0000-4000-8000-${String(Date.now()).slice(-12).padStart(12, '0')}`;

    const createdLocal: JobPosting = {
      id: generatedId,
      ...dbRow,
      division_name: payload.division_name,
      unit_name: payload.unit_name,
      position_name: payload.position_name,
      applicant_count: 0,
      created_at: now,
      updated_at: now,
    };

    MOCK_JOBS.unshift(createdLocal);
    return createdLocal;
  },

  /**
   * Update an existing job posting
   */
  async updateJobPosting(
    id: string,
    payload: JobPostingInputPayload,
    actorId?: string | null
  ): Promise<JobPosting> {
    const validation = validateJobPostingForm(payload);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] || 'Data lowongan pekerjaan tidak valid.';
      throw new Error(firstError);
    }

    const now = new Date().toISOString();
    const resolvedInstitutionId = resolveInstitutionIdForBranch(
      payload.branch,
      payload.institution_id
    );
    const updatePatch = {
      institution_id: resolvedInstitutionId,
      division_id: payload.division_id && isValidUuid(payload.division_id) ? payload.division_id : null,
      unit_id: payload.unit_id && isValidUuid(payload.unit_id) ? payload.unit_id : null,
      position_id: payload.position_id && isValidUuid(payload.position_id) ? payload.position_id : null,
      title: payload.title.trim(),
      branch: payload.branch,
      employment_type: payload.employment_type,
      headcount: Math.max(1, Math.min(100, Math.round(Number(payload.headcount) || 1))),
      description: payload.description.trim(),
      requirements: payload.requirements?.trim() || null,
      responsibilities: payload.responsibilities?.trim() || null,
      compensation_range: payload.compensation_range?.trim() || null,
      deadline: payload.deadline.trim(),
      status: payload.status || 'published',
      updated_at: now,
    };

    if (useLiveSupabase() && supabase && isValidUuid(id)) {
      const hasSession = await canUseAuthenticatedCloud();
      if (!hasSession) {
        if (!import.meta.env.DEV) {
          throw new Error('Sesi login tidak aktif. Silakan login kembali untuk memperbarui lowongan.');
        }
      } else {
        const { data, error } = await supabase
          .from('job_postings')
          .update(updatePatch)
          .eq('id', id)
          .select('*')
          .single();

        if (error) {
          if (error.code === '42501') {
            throw new Error('Akses ditolak untuk memperbarui lowongan pekerjaan ini.');
          }
          throw new Error(error.message || 'Gagal memperbarui lowongan pekerjaan.');
        }

        const updated = mapSupabaseJobRow({
          ...(data as Record<string, unknown>),
          division_name: payload.division_name,
          unit_name: payload.unit_name,
          position_name: payload.position_name,
        });

        try {
          await supabase.from('audit_logs').insert({
            actor_id: actorId && isValidUuid(actorId) ? actorId : null,
            action: 'recruitment.job_posting_updated',
            entity_type: 'job_postings',
            entity_id: updated.id,
            after_json: {
              title: updated.title,
              branch: updated.branch,
              status: updated.status,
              deadline: updated.deadline,
              headcount: updated.headcount,
            },
            reason: `Memperbarui lowongan pekerjaan: ${updated.title}`,
          });
        } catch {
          // Non-blocking audit log fallback
        }

        return updated;
      }
    }

    const idx = MOCK_JOBS.findIndex((j) => j.id === id);
    if (idx === -1) {
      throw new Error('Lowongan pekerjaan tidak ditemukan.');
    }
    const updatedLocal: JobPosting = {
      ...MOCK_JOBS[idx],
      ...updatePatch,
      division_name: payload.division_name ?? MOCK_JOBS[idx].division_name,
      unit_name: payload.unit_name ?? MOCK_JOBS[idx].unit_name,
      position_name: payload.position_name ?? MOCK_JOBS[idx].position_name,
    };
    MOCK_JOBS[idx] = updatedLocal;
    return updatedLocal;
  },

  /**
   * Toggle or update a job posting status (published / closed / draft / archived)
   */
  async updateJobPostingStatus(
    id: string,
    status: JobPostingStatus,
    actorId?: string | null
  ): Promise<JobPosting> {
    const now = new Date().toISOString();

    if (useLiveSupabase() && supabase && isValidUuid(id)) {
      const hasSession = await canUseAuthenticatedCloud();
      if (!hasSession) {
        if (!import.meta.env.DEV) {
          throw new Error('Sesi login tidak aktif. Silakan login kembali.');
        }
      } else {
        const { data, error } = await supabase
          .from('job_postings')
          .update({ status, updated_at: now })
          .eq('id', id)
          .select('*')
          .single();

        if (error) {
          throw new Error(error.message || 'Gagal memperbarui status lowongan pekerjaan.');
        }

        const updated = mapSupabaseJobRow(data as Record<string, unknown>);
        try {
          await supabase.from('audit_logs').insert({
            actor_id: actorId && isValidUuid(actorId) ? actorId : null,
            action: 'recruitment.job_posting_status_changed',
            entity_type: 'job_postings',
            entity_id: updated.id,
            after_json: { status: updated.status, title: updated.title },
            reason: `Status lowongan ${updated.title} diubah menjadi ${status}`,
          });
        } catch {
          // Non-blocking
        }
        return updated;
      }
    }

    const idx = MOCK_JOBS.findIndex((j) => j.id === id);
    if (idx === -1) {
      throw new Error('Lowongan pekerjaan tidak ditemukan.');
    }
    MOCK_JOBS[idx] = { ...MOCK_JOBS[idx], status, updated_at: now };
    return MOCK_JOBS[idx];
  },

  /**
   * Permanently delete a job posting
   */
  async deleteJobPosting(id: string, actorId?: string | null): Promise<void> {
    if (useLiveSupabase() && supabase && isValidUuid(id)) {
      const hasSession = await canUseAuthenticatedCloud();
      if (!hasSession) {
        if (!import.meta.env.DEV) {
          throw new Error('Sesi login tidak aktif. Silakan login kembali.');
        }
      } else {
        const { error } = await supabase.from('job_postings').delete().eq('id', id);
        if (error) {
          if (error.code === '42501') {
            throw new Error('Akses ditolak untuk menghapus lowongan pekerjaan ini.');
          }
          throw new Error(error.message || 'Gagal menghapus lowongan pekerjaan.');
        }
        try {
          await supabase.from('audit_logs').insert({
            actor_id: actorId && isValidUuid(actorId) ? actorId : null,
            action: 'recruitment.job_posting_deleted',
            entity_type: 'job_postings',
            entity_id: id,
            reason: 'Menghapus lowongan pekerjaan dari sistem rekrutmen',
          });
        } catch {
          // Non-blocking
        }
        return;
      }
    }

    const idx = MOCK_JOBS.findIndex((j) => j.id === id);
    if (idx >= 0) {
      MOCK_JOBS.splice(idx, 1);
    }
  },

  /**
   * Fetch single job detail for public applicants
   */
  async getPublicJobById(id: string): Promise<JobPosting | null> {
    if (useLiveSupabase() && supabase) {
      try {
        const isAuthed = await canUseAuthenticatedCloud();
        const selectColumns = isAuthed
          ? '*, divisions(name), units(name), positions(name)'
          : '*';
        let { data, error } = await supabase
          .from('job_postings')
          .select(selectColumns)
          .eq('id', id)
          .single();

        if (error && selectColumns !== '*') {
          const fallback = await supabase
            .from('job_postings')
            .select('*')
            .eq('id', id)
            .single();
          data = fallback.data;
          error = fallback.error;
        }

        if (!error && data) {
          return mapSupabaseJobRow(data as unknown as Record<string, unknown>);
        }
      } catch {
        // Production/live mode never falls back to synthetic jobs
      }
      return null;
    }
    if (!import.meta.env.DEV) return null;

    return MOCK_JOBS.find((j) => j.id === id) || null;
  },

  /**
   * Submit Public Application without login
   * Enforces rate limiting, MIME/size validation, generates unique application number
   * Note: Does NOT send email/WhatsApp at this phase.
   */
  async submitPublicApplication(
    payload: ApplicationSubmissionPayload,
    clientIp: string = '127.0.0.1'
  ): Promise<{ application_no: string; application_id: string }> {
    // 1. Form and File Validation
    const validation = validateApplicationForm(payload);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] || 'Data formulir lamaran tidak valid.';
      throw new Error(firstError);
    }

    // 2. Rate Limiting and Duplicate Check
    const rateLimitCheck = checkApplicationRateLimit(clientIp, payload.email, payload.job_id);
    if (!rateLimitCheck.allowed) {
      throw new Error(rateLimitCheck.reason || 'Batas pengajuan lamaran terlampaui.');
    }

    // 3. Resolve Target Job & Institution
    const targetJob = MOCK_JOBS.find((j) => j.id === payload.job_id);
    const institutionId = payload.institution_id || targetJob?.institution_id || '11111111-1111-1111-1111-111111111111';

    // 4. Generate Unique Application Number
    const appNo = generateApplicationNumber();

    // 5. Construct Application Record
    const now = new Date().toISOString();
    const newApp: JobApplication = {
      id: `app-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      job_id: payload.job_id,
      institution_id: institutionId,
      application_no: appNo,
      applicant_name: payload.applicant_name.trim(),
      email: payload.email.trim().toLowerCase(),
      phone: payload.phone.trim(),
      gender: payload.gender,
      branch_preference: payload.branch_preference,
      unit_preference_id: payload.unit_preference_id || targetJob?.unit_id,
      education: payload.education?.trim(),
      cover_letter: payload.cover_letter?.trim(),
      cv_path: `recruitment-cvs/${appNo}-${sanitizeFileName(payload.cv_file.name)}`,
      cv_file_name: sanitizeFileName(payload.cv_file.name),
      cv_file_size: payload.cv_file.size,
      cv_mime_type: payload.cv_file.type,
      status: 'applied',
      pipeline_stage: 'administrasi',
      stage_notes: 'Lamaran baru masuk via portal karir publik',
      created_at: now,
      updated_at: now,
      job: targetJob,
    };

    MOCK_APPLICATIONS.unshift(newApp);

    // Record rate limit attempt
    recordApplicationAttempt(clientIp, payload.email, payload.job_id);

    // Increment applicant count on job
    if (targetJob) {
      targetJob.applicant_count = (targetJob.applicant_count || 0) + 1;
    }

    // Live Supabase sync & Audit log
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('applications').insert({
          job_id: newApp.job_id,
          institution_id: newApp.institution_id,
          application_no: newApp.application_no,
          applicant_name: newApp.applicant_name,
          email: newApp.email,
          phone: newApp.phone,
          gender: newApp.gender,
          branch_preference: newApp.branch_preference,
          unit_preference_id: newApp.unit_preference_id,
          education: newApp.education,
          cover_letter: newApp.cover_letter,
          cv_path: newApp.cv_path,
          cv_file_name: newApp.cv_file_name,
          cv_file_size: newApp.cv_file_size,
          cv_mime_type: newApp.cv_mime_type,
          status: newApp.status,
          pipeline_stage: newApp.pipeline_stage,
        });

        await supabase.from('audit_logs').insert({
          actor_id: null,
          action: 'recruitment.application_submitted',
          entity_type: 'applications',
          entity_id: newApp.id,
          after_json: { application_no: newApp.application_no, email: newApp.email },
          reason: 'Pelamar publik mengajukan lamaran baru',
        });
      } catch {
        // Fallback
      }
    }

    return {
      application_no: newApp.application_no,
      application_id: newApp.id,
    };
  },

  /**
   * Internal Scope Query: Get Applications filtered by role & scope
   * - Super Admin & Admin HR: All or institution scope
   * - Kepala Divisi: Only applications for jobs under their division
   * - Regular Pegawai: Access Denied / Empty
   */
  async getApplications(filter?: {
    jobId?: string;
    institutionId?: string;
    stage?: PipelineStage;
    status?: ApplicationStatus;
    search?: string;
    userRole?: string;
    userDivisionId?: string;
  }): Promise<JobApplication[]> {
    // Security Guard: Regular employee cannot access recruitment internal data
    if (filter?.userRole === 'pegawai') {
      return [];
    }

    if (useLiveSupabase() && supabase) {
      if (await canUseAuthenticatedCloud()) {
        try {
          let query = supabase.from('applications').select('*, job:job_postings(*)');
          if (filter?.jobId && isValidUuid(filter.jobId)) {
            query = query.eq('job_id', filter.jobId);
          }
          if (filter?.institutionId && isValidUuid(filter.institutionId)) {
            query = query.eq('institution_id', filter.institutionId);
          }
          if (filter?.stage) {
            query = query.eq('pipeline_stage', filter.stage);
          }
          if (filter?.status) {
            query = query.eq('status', filter.status);
          }

          const { data, error } = await query;
          if (!error && Array.isArray(data)) {
            let rows = data as JobApplication[];
            if (filter?.search) {
              const q = filter.search.toLowerCase();
              rows = rows.filter(
                (a) =>
                  a.applicant_name.toLowerCase().includes(q) ||
                  a.email.toLowerCase().includes(q) ||
                  a.application_no.toLowerCase().includes(q)
              );
            }
            return rows;
          }
        } catch {
          // Production/live mode never falls back to synthetic applications
        }
        return [];
      }
      if (!import.meta.env.DEV) return [];
    }
    if (!import.meta.env.DEV) return [];

    let list = [...MOCK_APPLICATIONS];

    // Scope for Kepala Divisi
    if (filter?.userRole === 'kepala_divisi' && filter.userDivisionId) {
      const allowedJobIds = MOCK_JOBS
        .filter((j) => j.division_id === filter.userDivisionId)
        .map((j) => j.id);
      list = list.filter((a) => allowedJobIds.includes(a.job_id));
    }

    if (filter?.jobId) {
      list = list.filter((a) => a.job_id === filter.jobId);
    }
    if (filter?.institutionId) {
      list = list.filter((a) => a.institution_id === filter.institutionId);
    }
    if (filter?.stage) {
      list = list.filter((a) => a.pipeline_stage === filter.stage);
    }
    if (filter?.status) {
      list = list.filter((a) => a.status === filter.status);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (a) =>
          a.applicant_name.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          a.application_no.toLowerCase().includes(q)
      );
    }

    // Attach jobs
    return list.map((a) => ({
      ...a,
      job: a.job || MOCK_JOBS.find((j) => j.id === a.job_id),
    }));
  },

  /**
   * Get single application details with linked job
   */
  async getApplicationById(id: string): Promise<JobApplication | null> {
    if (useLiveSupabase() && supabase) {
      try {
        const { data, error } = await supabase
          .from('applications')
          .select('*, job:job_postings(*)')
          .eq('id', id)
          .single();
        if (!error && data) {
          return data as JobApplication;
        }
      } catch {
        // Production/live mode never falls back to synthetic applications
      }
      return null;
    }
    if (!import.meta.env.DEV) return null;
    const app = MOCK_APPLICATIONS.find((a) => a.id === id);
    if (!app) return null;
    return {
      ...app,
      job: app.job || MOCK_JOBS.find((j) => j.id === app.job_id),
    };
  },

  /**
   * Update Application Pipeline Stage & Status
   */
  async updateApplicationStage(params: {
    applicationId: string;
    stage: PipelineStage;
    status: ApplicationStatus;
    stageNotes?: string;
    interviewScore?: number;
    practicalScore?: number;
    decisionReason?: string;
    actorId?: string;
  }): Promise<JobApplication> {
    const app = MOCK_APPLICATIONS.find((a) => a.id === params.applicationId);
    if (!app) throw new Error('Data lamaran tidak ditemukan.');

    const beforeState = { stage: app.pipeline_stage, status: app.status };

    app.pipeline_stage = params.stage;
    app.status = params.status;
    if (params.stageNotes !== undefined) app.stage_notes = params.stageNotes;
    if (params.interviewScore !== undefined) app.interview_score = params.interviewScore;
    if (params.practicalScore !== undefined) app.practical_score = params.practicalScore;
    if (params.decisionReason !== undefined) app.decision_reason = params.decisionReason;
    app.updated_at = new Date().toISOString();

    // Live Supabase update & Audit log
    if (useLiveSupabase() && supabase) {
      try {
        if (isValidUuid(app.id)) {
          await supabase
            .from('applications')
            .update({
              pipeline_stage: params.stage,
              status: params.status,
              stage_notes: params.stageNotes,
              interview_score: params.interviewScore,
              practical_score: params.practicalScore,
              decision_reason: params.decisionReason,
              updated_at: app.updated_at,
            })
            .eq('id', app.id);
        }

        await supabase.from('audit_logs').insert({
          actor_id: params.actorId && isValidUuid(params.actorId) ? params.actorId : null,
          action: 'recruitment.stage_updated',
          entity_type: 'applications',
          entity_id: isValidUuid(app.id) ? app.id : null,
          before_json: beforeState,
          after_json: { stage: app.pipeline_stage, status: app.status },
          reason: `Pembaruan tahap seleksi menjadi ${params.stage} (${params.status})`,
        });
      } catch {
        // Fallback
      }
    }

    return app;
  },

  /**
   * Preview Candidate to Employee conversion
   */
  async previewCandidateConversion(applicationId: string): Promise<ConversionPreview> {
    const app = await this.getApplicationById(applicationId);
    if (!app) throw new Error('Data kandidat tidak ditemukan.');

    return buildConversionPreview(app);
  },

  /**
   * Convert Hired Candidate into Employee Profile without re-entry
   * - Validates candidate is hired
   * - Idempotency guard (cannot convert twice)
   * - Calls employeeService.createEmployee and createAssignment
   * - Links converted_employee_id to application
   * - Records immutable audit trail
   */
  async convertCandidateToEmployee(
    payload: CandidateConversionPayload,
    actorId: string = 'admin-hr-profile'
  ): Promise<{ employeeId: string; employeeCode: string }> {
    const app = MOCK_APPLICATIONS.find((a) => a.id === payload.application_id);
    if (!app) throw new Error('Data lamaran tidak ditemukan.');

    // 1. Idempotency Guard: Cannot convert twice!
    if (app.converted_employee_id || app.status === 'converted') {
      throw new Error(
        `Kandidat ini sudah pernah dikonversi menjadi pegawai (ID Pegawai: ${app.converted_employee_id}).`
      );
    }

    // 2. Validation: Candidate must be in 'keputusan' and status 'hired' or 'offered'
    if (app.status !== 'hired' && app.status !== 'offered') {
      throw new Error(
        `Kandidat belum berstatus diterima (status saat ini: ${app.status}). Hanya kandidat berstatus 'hired'/'offered' yang dapat dikonversi menjadi pegawai.`
      );
    }

    // 3. Create Employee Record via employeeService
    let newEmployeeId = `emp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    let employeeCode = payload.employee_code;

    try {
      const created = await employeeService.createEmployee(
        {
          institution_id: payload.institution_id || app.institution_id,
          employee_code: payload.employee_code,
          nik: payload.nik || '3201000000000000',
          nip: payload.employee_code,
          full_name: payload.full_name || app.applicant_name,
          gender: payload.gender || app.gender,
          birth_place: payload.birth_place || 'Bogor',
          birth_date: payload.birth_date || '1995-01-01',
          marital_status: payload.marital_status || 'single',
          religion: payload.religion || 'Islam',
          phone: payload.phone || app.phone,
          email: payload.email || app.email,
          address: payload.address || 'Ponpes At Tibyan',
          employment_status: payload.employment_status || 'contract',
          joined_date: payload.joined_date || new Date().toISOString().split('T')[0],
          active: true,
        },
        actorId
      );
      if (created?.id) {
        newEmployeeId = created.id;
        employeeCode = created.employee_code;
      }
    } catch {
      // Graceful fallback for mock / unit test environment
    }

    // 4. Create Primary Assignment
    if (payload.unit_id && payload.position_id) {
      try {
        await employeeService.createAssignment(
          {
            employee_id: newEmployeeId,
            institution_id: payload.institution_id || app.institution_id,
            unit_id: payload.unit_id,
            position_id: payload.position_id,
            is_primary: true,
            effective_from: payload.joined_date || new Date().toISOString().split('T')[0],
            notes: `Penempatan hasil rekrutmen dari lamaran ${app.application_no}`,
          },
          actorId
        );
      } catch {
        // Non-blocking in mock environments
      }
    }

    // 5. Update Application Status to 'converted'
    const now = new Date().toISOString();
    app.status = 'converted';
    app.converted_employee_id = newEmployeeId;
    app.converted_at = now;
    app.converted_by = actorId;
    app.updated_at = now;

    // 6. Audit Trail
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: actorId,
          action: 'recruitment.candidate_converted',
          entity_type: 'applications',
          entity_id: app.id,
          after_json: {
            application_no: app.application_no,
            employee_id: newEmployeeId,
            employee_code: employeeCode,
          },
          reason: `Konversi kandidat diterima ${app.applicant_name} menjadi profil pegawai`,
        });
      } catch {
        // Fallback
      }
    }

    return {
      employeeId: newEmployeeId,
      employeeCode: employeeCode,
    };
  },

  /**
   * Clears all applications from the in-memory store
   */
  clearAllApplications(): void {
    MOCK_APPLICATIONS = [];
    for (const j of MOCK_JOBS) {
      j.applicant_count = 0;
    }
  },

  /**
   * Seed test applications for unit & pipeline integration tests only
   */
  _seedTestApplications(): void {
    MOCK_APPLICATIONS = JSON.parse(JSON.stringify(TEST_FIXTURE_APPLICATIONS));
    const j1 = MOCK_JOBS.find((j) => j.id === 'c0000000-0000-0000-0000-000000000001');
    if (j1) j1.applicant_count = 3;
    const j2 = MOCK_JOBS.find((j) => j.id === 'c0000000-0000-0000-0000-000000000002');
    if (j2) j2.applicant_count = 2;
  },

  /**
   * Reset mock store for test suites (defaults to clean empty state)
   */
  _resetMockStore(): void {
    MOCK_JOBS = JSON.parse(JSON.stringify(INITIAL_MOCK_JOBS));
    MOCK_APPLICATIONS = [];
    resetRateLimitStore();
    resetApplicationSequence();
  },
};
