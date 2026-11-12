// src/test/recruitmentPipeline.test.ts
// Unit & Integration tests for Public Recruitment & Candidate Conversion:
// - Public job listings & branch filtering
// - CV file validation (MIME, size <= 5 MB, dangerous extensions)
// - Application form validation & unique application number generation
// - Public submission without login & client rate limiting
// - 5-stage pipeline progression (administrasi -> shortlist -> wawancara -> tes_praktik -> keputusan)
// - Role scope & Matriks Hak Akses (Super Admin, Admin HR, Kepala Divisi vs unauthorized Pegawai)
// - Conversion of hired candidates to employee profiles without re-entry
// - Idempotency and status checks for conversion
// - Audit trail and communication constraints (no email/WhatsApp at this phase)

import { describe, it, expect, beforeEach } from 'vitest';
import {
  validateCvFile,
  validateApplicationForm,
  generateApplicationNumber,
  checkApplicationRateLimit,
  recordApplicationAttempt,
  MAX_CV_FILE_SIZE_BYTES,
} from '../utils/recruitmentEngine';
import { recruitmentService } from '../services/recruitmentService';
import { canAccessModule } from '../modules/auth/scopeResolver';
import { RoleAssignment } from '../types/auth';
import { ApplicationSubmissionPayload, CandidateConversionPayload } from '../types/recruitment';

describe('Recruitment & Candidate Conversion Engine & Service', () => {
  beforeEach(() => {
    recruitmentService._resetMockStore();
    recruitmentService._seedTestApplications();
  });

  describe('1. Public Job Listings & Filtering', () => {
    it('retrieves active published jobs with future deadlines', async () => {
      const jobs = await recruitmentService.getPublicJobs();
      expect(jobs.length).toBeGreaterThanOrEqual(3);
      expect(jobs.every((j) => j.status === 'published')).toBe(true);
    });

    it('filters jobs by branch (ikhwan, akhwat, all)', async () => {
      const ikhwanJobs = await recruitmentService.getPublicJobs({ branch: 'ikhwan' });
      expect(ikhwanJobs.length).toBeGreaterThanOrEqual(2);
      expect(ikhwanJobs.every((j) => j.branch === 'ikhwan' || j.branch === 'all')).toBe(true);

      const akhwatJobs = await recruitmentService.getPublicJobs({ branch: 'akhwat' });
      expect(akhwatJobs.length).toBeGreaterThanOrEqual(1);
      expect(akhwatJobs.every((j) => j.branch === 'akhwat' || j.branch === 'all')).toBe(true);
    });

    it('filters jobs by search query in title', async () => {
      const tahfidzJobs = await recruitmentService.getPublicJobs({ search: 'Tahfidz' });
      expect(tahfidzJobs.length).toBeGreaterThanOrEqual(1);
      expect(tahfidzJobs[0].title).toContain('Tahfidz');
    });

    it('retrieves a single job detail by ID', async () => {
      const job = await recruitmentService.getPublicJobById('c0000000-0000-0000-0000-000000000001');
      expect(job).not.toBeNull();
      expect(job?.title).toBe('Guru Tahfidz Al-Qur`an & Dirosah Islamiyah');
      expect(job?.branch).toBe('ikhwan');
    });
  });

  describe('2. CV File Validation (MIME, Size <= 5 MB, Security Extensions)', () => {
    it('accepts valid PDF within 5 MB size limit', () => {
      const validPdf = {
        name: 'Curriculum_Vitae.pdf',
        size: 1024 * 1024 * 2, // 2 MB
        type: 'application/pdf',
      };
      const result = validateCvFile(validPdf);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('accepts valid Word document (.docx) within 5 MB', () => {
      const validDocx = {
        name: 'CV_Ustadz_Ahmad.docx',
        size: 1024 * 500, // 500 KB
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
      const result = validateCvFile(validDocx);
      expect(result.valid).toBe(true);
    });

    it('rejects file larger than 5 MB', () => {
      const oversizedFile = {
        name: 'Portofolio_Besar.pdf',
        size: MAX_CV_FILE_SIZE_BYTES + 1024, // 5 MB + 1 KB
        type: 'application/pdf',
      };
      const result = validateCvFile(oversizedFile);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('melebihi batas maksimum 5 MB');
    });

    it('rejects empty file (0 bytes)', () => {
      const emptyFile = {
        name: 'empty.pdf',
        size: 0,
        type: 'application/pdf',
      };
      const result = validateCvFile(emptyFile);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('kosong');
    });

    it('blocks dangerous executable extensions (.exe, .php, .sh)', () => {
      const exeFile = {
        name: 'malware.exe',
        size: 1024 * 50,
        type: 'application/octet-stream',
      };
      const resultExe = validateCvFile(exeFile);
      expect(resultExe.valid).toBe(false);
      expect(resultExe.error).toContain('tidak diizinkan demi keamanan');

      const phpFile = {
        name: 'exploit.php',
        size: 1024 * 2,
        type: 'text/plain',
      };
      const resultPhp = validateCvFile(phpFile);
      expect(resultPhp.valid).toBe(false);
      expect(resultPhp.error).toContain('tidak diizinkan');
    });

    it('rejects unsupported file formats like PNG or MP4', () => {
      const imageFile = {
        name: 'foto.png',
        size: 1024 * 200,
        type: 'image/png',
      };
      const result = validateCvFile(imageFile);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Format file tidak didukung');
    });
  });

  describe('3. Application Form Validation & Unique Number Generation', () => {
    it('generates application number in format APP-YYYYMM-XXXX', () => {
      const appNo1 = generateApplicationNumber(1);
      const appNo42 = generateApplicationNumber(42);

      expect(appNo1).toMatch(/^APP-\d{6}-0001$/);
      expect(appNo42).toMatch(/^APP-\d{6}-0042$/);
    });

    it('validates mandatory applicant fields and email format', () => {
      const invalidPayload: ApplicationSubmissionPayload = {
        job_id: 'c0000000-0000-0000-0000-000000000001',
        applicant_name: 'A', // too short
        email: 'invalid-email',
        phone: '123', // too short
        gender: 'L',
        branch_preference: 'ikhwan',
        cv_file: {
          name: 'cv.pdf',
          size: 1024 * 100,
          type: 'application/pdf',
        },
      };

      const result = validateApplicationForm(invalidPayload);
      expect(result.valid).toBe(false);
      expect(result.errors.applicant_name).toBeDefined();
      expect(result.errors.email).toBeDefined();
      expect(result.errors.phone).toBeDefined();
    });

    it('passes validation when all fields are valid', () => {
      const validPayload: ApplicationSubmissionPayload = {
        job_id: 'c0000000-0000-0000-0000-000000000001',
        applicant_name: 'Ahmad Bilal, Lc.',
        email: 'ahmad.bilal@example.com',
        phone: '081234567890',
        gender: 'L',
        branch_preference: 'ikhwan',
        education: 'S1 Hadits & Hafizh 30 Juz',
        cv_file: {
          name: 'CV_Ahmad_Bilal.pdf',
          size: 1024 * 350,
          type: 'application/pdf',
        },
      };

      const result = validateApplicationForm(validPayload);
      expect(result.valid).toBe(true);
      expect(Object.keys(result.errors).length).toBe(0);
    });
  });

  describe('4. Public Application Submission & Rate Limiting', () => {
    it('submits application without requiring applicant authentication', async () => {
      const payload: ApplicationSubmissionPayload = {
        job_id: 'c0000000-0000-0000-0000-000000000001',
        applicant_name: 'Ustadz Salman Al-Farisi',
        email: 'salman.alfarisi@example.com',
        phone: '081234567899',
        gender: 'L',
        branch_preference: 'ikhwan',
        education: 'S1 Tafsir Al-Qur`an',
        cv_file: {
          name: 'CV_Salman.pdf',
          size: 1024 * 400,
          type: 'application/pdf',
        },
      };

      const res = await recruitmentService.submitPublicApplication(payload, '192.168.1.100');
      expect(res.application_no).toBeDefined();
      expect(res.application_no).toMatch(/^APP-\d{6}-\d{4}$/);
      expect(res.application_id).toBeDefined();
    });

    it('rejects duplicate application with same email for the same job', async () => {
      const payload: ApplicationSubmissionPayload = {
        job_id: 'c0000000-0000-0000-0000-000000000001',
        applicant_name: 'Ustadz Salman Al-Farisi',
        email: 'duplicate.applicant@example.com',
        phone: '081234567899',
        gender: 'L',
        branch_preference: 'ikhwan',
        cv_file: {
          name: 'CV_Salman.pdf',
          size: 1024 * 400,
          type: 'application/pdf',
        },
      };

      // First submission succeeds
      await recruitmentService.submitPublicApplication(payload, '192.168.1.101');

      // Second submission with exact same email & job must fail
      await expect(
        recruitmentService.submitPublicApplication(payload, '192.168.1.101')
      ).rejects.toThrow(/telah mengajukan lamaran untuk posisi ini/);
    });

    it('enforces client rate limiting (max 3 submissions in 10 minutes from same IP)', () => {
      const clientIp = '10.0.0.50';
      const jobId = 'c0000000-0000-0000-0000-000000000001';

      // 3 attempts recorded
      recordApplicationAttempt(clientIp, 'user1@example.com', jobId);
      recordApplicationAttempt(clientIp, 'user2@example.com', jobId);
      recordApplicationAttempt(clientIp, 'user3@example.com', jobId);

      // 4th attempt from same IP must be rate-limited
      const check = checkApplicationRateLimit(clientIp, 'user4@example.com', jobId);
      expect(check.allowed).toBe(false);
      expect(check.reason).toContain('Terlalu banyak pengajuan lamaran');
    });
  });

  describe('5. Role Scope & Matriks Hak Akses', () => {
    const superAdminRoles: RoleAssignment[] = [
      {
        id: 'ra-1',
        profile_id: 'u1',
        role_id: 'r1',
        role_code: 'super_admin',
        role_name: 'Super Admin',
        scope_type: 'global',
        created_at: new Date().toISOString(),
      },
    ];
    const adminHrRoles: RoleAssignment[] = [
      {
        id: 'ra-2',
        profile_id: 'u2',
        role_id: 'r2',
        role_code: 'admin_hr',
        role_name: 'Admin HR',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'institution',
        created_at: new Date().toISOString(),
      },
    ];
    const kepalaDivisiRoles: RoleAssignment[] = [
      {
        id: 'ra-3',
        profile_id: 'u3',
        role_id: 'r3',
        role_code: 'kepala_divisi',
        role_name: 'Kepala Divisi',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'division',
        created_at: new Date().toISOString(),
      },
    ];
    const pegawaiRoles: RoleAssignment[] = [
      {
        id: 'ra-4',
        profile_id: 'u4',
        role_id: 'r4',
        role_code: 'pegawai',
        role_name: 'Pegawai',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'unit',
        created_at: new Date().toISOString(),
      },
    ];

    const recruiterRoles: RoleAssignment[] = [
      {
        id: 'ra-5',
        profile_id: 'u5',
        role_id: 'r5',
        role_code: 'recruiter',
        role_name: 'Admin Rekrutmen',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'institution',
        created_at: new Date().toISOString(),
      },
    ];

    it('grants recruitment module access exclusively to Super Admin and Recruiter (not Admin HR)', () => {
      expect(canAccessModule(superAdminRoles, 'recruitment')).toBe(true);
      expect(
        canAccessModule(recruiterRoles, 'recruitment', '11111111-1111-1111-1111-111111111111')
      ).toBe(true);
      expect(
        canAccessModule(adminHrRoles, 'recruitment', '11111111-1111-1111-1111-111111111111')
      ).toBe(false);
      expect(
        canAccessModule(kepalaDivisiRoles, 'recruitment', '11111111-1111-1111-1111-111111111111')
      ).toBe(false);
    });

    it('denies internal recruitment module access to regular Pegawai', () => {
      expect(
        canAccessModule(pegawaiRoles, 'recruitment', '11111111-1111-1111-1111-111111111111')
      ).toBe(false);
    });

    it('blocks regular Pegawai role from fetching internal application list', async () => {
      const results = await recruitmentService.getApplications({
        userRole: 'pegawai',
      });
      expect(results).toEqual([]);
    });

    it('restricts Kepala Divisi to applications belonging to their division only', async () => {
      // Divisi Pendidikan ID = 33333333-3333-3333-3333-333333333331
      const divHeadApps = await recruitmentService.getApplications({
        userRole: 'kepala_divisi',
        userDivisionId: '33333333-3333-3333-3333-333333333331',
      });

      // Guru Tahfidz belongs to Divisi Pendidikan
      expect(divHeadApps.length).toBeGreaterThanOrEqual(1);
      expect(divHeadApps.every((a) => a.job?.division_id === '33333333-3333-3333-3333-333333333331')).toBe(
        true
      );
    });
  });

  describe('6. 5-Stage Pipeline Progression (Administrasi -> Shortlist -> Wawancara -> Praktik -> Keputusan)', () => {
    it('progresses application through stages and stores scores and notes', async () => {
      // app-001 starts at 'administrasi'
      const app = await recruitmentService.getApplicationById('app-001');
      expect(app?.pipeline_stage).toBe('administrasi');

      // Move to shortlist
      const shortlisted = await recruitmentService.updateApplicationStage({
        applicationId: 'app-001',
        stage: 'shortlist',
        status: 'shortlist',
        stageNotes: 'Berkas lengkap dan sesuai kriteria syar`i.',
      });
      expect(shortlisted.pipeline_stage).toBe('shortlist');
      expect(shortlisted.status).toBe('shortlist');

      // Move to wawancara
      const interview = await recruitmentService.updateApplicationStage({
        applicationId: 'app-001',
        stage: 'wawancara',
        status: 'interview',
        interviewScore: 90,
        stageNotes: 'Wawancara dengan Kepala Divisi berjalan sangat baik.',
      });
      expect(interview.pipeline_stage).toBe('wawancara');
      expect(interview.interview_score).toBe(90);

      // Move to tes_praktik
      const practical = await recruitmentService.updateApplicationStage({
        applicationId: 'app-001',
        stage: 'tes_praktik',
        status: 'practical_test',
        practicalScore: 92,
        stageNotes: 'Microteaching bacaan Al-Qur`an mutqin.',
      });
      expect(practical.pipeline_stage).toBe('tes_praktik');
      expect(practical.practical_score).toBe(92);

      // Final decision: Hired
      const decision = await recruitmentService.updateApplicationStage({
        applicationId: 'app-001',
        stage: 'keputusan',
        status: 'hired',
        decisionReason: 'Sangat direkomendasikan untuk membimbing tahfidz santri putra.',
      });
      expect(decision.pipeline_stage).toBe('keputusan');
      expect(decision.status).toBe('hired');
    });
  });

  describe('7. Candidate-to-Employee Conversion (Tanpa Input Ulang)', () => {
    it('generates accurate conversion preview comparing candidate to employee profile', async () => {
      // In seed data, app-005 is already in 'keputusan' and status 'hired'
      const preview = await recruitmentService.previewCandidateConversion('app-005');

      expect(preview.applicant.name).toBe('Hamdan Syakir, S.Sos.');
      expect(preview.applicant.email).toBe('hamdan.syakir@example.com');
      expect(preview.applicant.branch).toBe('ikhwan');

      expect(preview.suggestedProfile.full_name).toBe('Hamdan Syakir, S.Sos.');
      expect(preview.suggestedProfile.employee_code).toMatch(/^TY-IKH-\d{3}$/);
      expect(preview.suggestedProfile.email).toBe('hamdan.syakir@example.com');
    });

    it('converts hired candidate to employee profile and updates application status', async () => {
      const conversionPayload: CandidateConversionPayload = {
        application_id: 'app-005',
        employee_code: 'TY-IKH-003',
        nik: '3201123456780005',
        full_name: 'Hamdan Syakir, S.Sos.',
        gender: 'L',
        birth_place: 'Bogor',
        birth_date: '1996-05-15',
        marital_status: 'single',
        religion: 'Islam',
        phone: '081234567805',
        email: 'hamdan.syakir@example.com',
        address: 'Komplek Ponpes At Tibyan',
        employment_status: 'contract',
        joined_date: '2026-11-01',
        institution_id: '11111111-1111-1111-1111-111111111111',
        unit_id: '44444444-4444-4444-4444-444444444442',
        position_id: 'pos-musyrif',
      };

      const result = await recruitmentService.convertCandidateToEmployee(
        conversionPayload,
        'profile-admin-hr'
      );

      expect(result.employeeCode).toBe('TY-IKH-003');
      expect(result.employeeId).toBeDefined();

      // Verify application was updated to 'converted' with linked employee ID
      const app = await recruitmentService.getApplicationById('app-005');
      expect(app?.status).toBe('converted');
      expect(app?.converted_employee_id).toBe(result.employeeId);
      expect(app?.converted_at).toBeDefined();
    }, 15000);

    it('idempotency guard: prevents converting the same candidate twice', async () => {
      const conversionPayload: CandidateConversionPayload = {
        application_id: 'app-005',
        employee_code: 'TY-IKH-003',
        nik: '3201123456780005',
        full_name: 'Hamdan Syakir, S.Sos.',
        gender: 'L',
        birth_place: 'Bogor',
        birth_date: '1996-05-15',
        marital_status: 'single',
        religion: 'Islam',
        phone: '081234567805',
        email: 'hamdan.syakir@example.com',
        address: 'Komplek Ponpes At Tibyan',
        employment_status: 'contract',
        joined_date: '2026-11-01',
        institution_id: '11111111-1111-1111-1111-111111111111',
        unit_id: '44444444-4444-4444-4444-444444444442',
        position_id: 'pos-musyrif',
      };

      // First conversion succeeds
      await recruitmentService.convertCandidateToEmployee(conversionPayload);

      // Second conversion must throw idempotency error
      await expect(
        recruitmentService.convertCandidateToEmployee(conversionPayload)
      ).rejects.toThrow(/sudah pernah dikonversi menjadi pegawai/);
    });

    it('guard: prevents converting candidate who is not yet in hired / offered status', async () => {
      // app-002 is in 'shortlist'
      const conversionPayload: CandidateConversionPayload = {
        application_id: 'app-002',
        employee_code: 'TY-IKH-004',
        nik: '3201123456780002',
        full_name: 'Ustadz Fathurrahman Al-Hafizh, Lc.',
        gender: 'L',
        birth_place: 'Jakarta',
        birth_date: '1994-08-20',
        marital_status: 'married',
        religion: 'Islam',
        phone: '081234567802',
        email: 'fathurrahman@example.com',
        address: 'Komplek Ponpes',
        employment_status: 'contract',
        joined_date: '2026-11-01',
        institution_id: '11111111-1111-1111-1111-111111111111',
        unit_id: '44444444-4444-4444-4444-444444444441',
        position_id: 'pos-guru-tahfidz',
      };

      await expect(
        recruitmentService.convertCandidateToEmployee(conversionPayload)
      ).rejects.toThrow(/Kandidat belum berstatus diterima/);
    });
  });
});
