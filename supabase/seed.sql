-- ==============================================================================
-- TIBYAN EMPLOYEE HUB — COMPREHENSIVE IDEMPOTENT DEVELOPMENT SEED
-- ==============================================================================
-- Environment: Development / Test / Local Sandbox ONLY
-- Contains:
-- 1. 2 Institutions (Ponpes At Tibyan Ikhwan & Akhwat)
-- 2. 10 Master Roles (Matriks Hak Akses)
-- 3. Divisions & Units (Struktur Organisasi Cabang)
-- 4. Master Positions (Jabatan & Approval Scopes)
-- 5. Document Categories
-- 6. Leave Types & Rules
-- 7. User Profiles (12 standard demo fixtures across roles)
-- 8. Role Assignments (Global, Institution, Division, Unit scopes)
-- 9. Canonical Employees (Linked to Profiles)
-- 10. Employee Assignments (Unit, Position, and Manager Hierarchy)
-- 11. Employment Contracts (PKWT, PKWTT, Expiry Reminders 1, 2, 3 months)
-- 12. Employee Documents (Verified & Pending Verifications)
-- 13. Leave Balances & Requests (Approved, Submitted, Pending Approvals)
-- 14. Payroll Periods & Paychecks (Hijri 1447 H)
-- 15. Fingerprint Devices (Solution P208 LAN) & Attendance Records
-- 16. Performance Cycles, Rubrics, and Reviews
-- 17. Announcements (General & Mandatory Read)
-- ==============================================================================

-- ==============================================================================
-- PRASYARAT: Seluruh skrip migrasi schema (001 s/d 013) wajib dieksekusi terlebih dahulu.
-- ==============================================================================
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'institutions'
    ) THEN
        RAISE EXCEPTION 'PRASYARAT BELUM TERPENUHI: Tabel public.institutions belum ada! Mohon jalankan file migrasi (001 s/d 013) di Supabase SQL Editor sebelum menjalankan seed.sql.';
    END IF;
END $$;

-- 1. INSTITUTIONS (Multi-Tenant Base: Ikhwan & Akhwat)
DO $$
BEGIN
    -- Aligns any existing record with slug ikhwan or akhwat to deterministic UUIDs if needed
    IF EXISTS (SELECT 1 FROM public.institutions WHERE slug = 'ikhwan' AND id <> '11111111-1111-1111-1111-111111111111') THEN
        UPDATE public.institutions SET id = '11111111-1111-1111-1111-111111111111' WHERE slug = 'ikhwan';
    END IF;
    IF EXISTS (SELECT 1 FROM public.institutions WHERE slug = 'akhwat' AND id <> '22222222-2222-2222-2222-222222222222') THEN
        UPDATE public.institutions SET id = '22222222-2222-2222-2222-222222222222' WHERE slug = 'akhwat';
    END IF;
END $$;

INSERT INTO public.institutions (id, name, slug, branch_type, address, phone, email, active)
VALUES
    (
        '11111111-1111-1111-1111-111111111111',
        'Ponpes At Tibyan Ikhwan',
        'ikhwan',
        'ikhwan',
        'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan',
        '+62 812-1111-2222',
        'ikhwan@tibyan.sch.id',
        true
    ),
    (
        '22222222-2222-2222-2222-222222222222',
        'Ponpes At Tibyan Akhwat',
        'akhwat',
        'akhwat',
        'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan',
        '+62 812-3333-4444',
        'akhwat@tibyan.sch.id',
        true
    )
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name, address = EXCLUDED.address, active = EXCLUDED.active;

-- 2. MASTER ROLES (10 Roles according to Matriks Hak Akses)
INSERT INTO public.roles (code, name, description, hierarchy_level, active)
VALUES
    ('super_admin', 'Super Admin', 'Akses penuh lintas sistem dan dua cabang yayasan', 1, true),
    ('pembina_yayasan', 'Pembina Yayasan', 'Akses dashboard gabungan yayasan dan approval tingkat tinggi', 10, true),
    ('admin_hr', 'Admin HR', 'Pengelola data pegawai, mutasi, cuti, dokumen, dan kontrak kerja', 20, true),
    ('admin_payroll', 'Admin Payroll', 'Pengelola import payroll Excel, verifikasi, dan penerbitan paycheck', 20, true),
    ('pimpinan_pesantren', 'Pimpinan Pesantren', 'Pimpinan operasional harian pondok pesantren', 25, true),
    ('kepala_cabang', 'Kepala Cabang', 'Pimpinan cabang Ikhwan atau Akhwat', 30, true),
    ('kepala_divisi', 'Kepala Divisi', 'Penilai kinerja dan approver tingkat divisi', 40, true),
    ('kepala_unit', 'Kepala Unit', 'Pemberi persetujuan awal izin/cuti bawahan unit kerja', 50, true),
    ('recruiter', 'Admin Rekrutmen', 'Pengelola lowongan publik dan verifikasi berkas pelamar', 60, true),
    ('pegawai', 'Pegawai', 'Akses mandiri profil, cuti, dokumen, slip gaji, dan pengumuman', 100, true)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description, hierarchy_level = EXCLUDED.hierarchy_level;

-- 3. DIVISIONS (Cabang Ikhwan & Akhwat)
INSERT INTO public.divisions (id, institution_id, name, slug, description, order_index, active)
VALUES
    -- Cabang Ikhwan
    ('10000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Administrasi', 'administrasi-ikhwan', 'Divisi Tata Usaha, Kepegawaian, dan Keuangan Ikhwan', 1, true),
    ('10000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Akademik', 'akademik-ikhwan', 'Divisi Kurikulum, Jadwal Mengajar, dan Evaluasi Belajar Ikhwan', 2, true),
    ('10000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Pendidikan & Kepengasuhan', 'pendidikan-ikhwan', 'Divisi Pembinaan Santri, Asrama, dan Kedisiplinan Ikhwan', 3, true),
    ('10000000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111', 'Humas & Dakwah', 'humas-ikhwan', 'Divisi Hubungan Masyarakat, Kemitraan, dan Media Ikhwan', 4, true),
    ('10000000-0000-0000-0000-000000000005', '11111111-1111-1111-1111-111111111111', 'Sarana & Prasarana', 'sarpras-ikhwan', 'Divisi Pemeliharaan Fasilitas, Logistik, dan Keamanan Ikhwan', 5, true),

    -- Cabang Akhwat
    ('20000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Administrasi', 'administrasi-akhwat', 'Divisi Tata Usaha dan Kepegawaian Akhwat', 1, true),
    ('20000000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Akademik', 'akademik-akhwat', 'Divisi Kurikulum dan Pengajaran Akhwat', 2, true),
    ('20000000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'Pendidikan & Kepengasuhan', 'pendidikan-akhwat', 'Divisi Pembinaan Santriwati dan Asrama Akhwat', 3, true),
    ('20000000-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'Humas & Dakwah', 'humas-akhwat', 'Divisi Hubungan Masyarakat Akhwat', 4, true),
    ('20000000-0000-0000-0000-000000000005', '22222222-2222-2222-2222-222222222222', 'Sarana & Prasarana', 'sarpras-akhwat', 'Divisi Pemeliharaan Fasilitas Akhwat', 5, true)
ON CONFLICT (institution_id, slug) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description;

-- 4. UNITS (Unit Kerja di bawah Divisi)
INSERT INTO public.units (id, division_id, name, slug, description, order_index, active)
VALUES
    -- Ikhwan Units
    ('11000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Unit Tata Usaha & HR', 'unit-tu-hr-ikhwan', 'Unit Layanan Administrasi dan SDM Ikhwan', 1, true),
    ('11000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Unit Keuangan', 'unit-keuangan-ikhwan', 'Unit Pengelolaan SPP dan Gaji Ikhwan', 2, true),
    ('11000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'Unit Diniyah & Tahfizh', 'unit-tahfizh-ikhwan', 'Unit Kurikulum Diniyah dan Hafalan Al-Quran Ikhwan', 1, true),
    ('11000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', 'Unit Pengajaran Umum', 'unit-umum-ikhwan', 'Unit Mata Pelajaran Kurikulum Nasional Ikhwan', 2, true),
    ('11000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000003', 'Unit Asrama Ikhwan', 'unit-asrama-ikhwan', 'Unit Musyrif dan Kedisiplinan Asrama Ikhwan', 1, true),

    -- Akhwat Units
    ('21000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Unit Tata Usaha Akhwat', 'unit-tu-akhwat', 'Unit Administrasi Akhwat', 1, true),
    ('21000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'Unit Diniyah & Tahfizh Akhwat', 'unit-tahfizh-akhwat', 'Unit Tahfizh Santriwati Akhwat', 1, true),
    ('21000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', 'Unit Asrama Akhwat', 'unit-asrama-akhwat', 'Unit Musyrifah Asrama Akhwat', 1, true)
ON CONFLICT (division_id, slug) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description;

-- 5. POSITIONS (Master Jabatan)
INSERT INTO public.positions (id, name, code, level, approval_scope, active)
VALUES
    ('30000000-0000-0000-0000-000000000001', 'Pimpinan Pesantren', 'PIMP_PESANTREN', 1, 'global', true),
    ('30000000-0000-0000-0000-000000000002', 'Kepala Cabang', 'KEPALA_CABANG', 2, 'institution', true),
    ('30000000-0000-0000-0000-000000000003', 'Kepala Divisi', 'KEPALA_DIVISI', 3, 'division', true),
    ('30000000-0000-0000-0000-000000000004', 'Kepala Unit', 'KEPALA_UNIT', 4, 'unit', true),
    ('30000000-0000-0000-0000-000000000005', 'Guru Diniyah / Ustadz', 'GURU_DINIYAH', 5, 'unit', true),
    ('30000000-0000-0000-0000-000000000006', 'Guru Mata Pelajaran Umum', 'GURU_UMUM', 5, 'unit', true),
    ('30000000-0000-0000-0000-000000000007', 'Musyrif / Pembina Asrama', 'MUSYRIF', 5, 'unit', true),
    ('30000000-0000-0000-0000-000000000008', 'Staf Tata Usaha & HR', 'STAF_TU', 5, 'unit', true),
    ('30000000-0000-0000-0000-000000000009', 'Staf Sarana & Prasarana', 'STAF_SARPRAS', 5, 'unit', true)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name, level = EXCLUDED.level, approval_scope = EXCLUDED.approval_scope;

-- 6. DOCUMENT CATEGORIES
DO $$
BEGIN
    -- If document_categories were pre-seeded with random UUIDs from migration 003,
    -- align them with canonical UUIDs if no dependent employee_documents exist yet.
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000001' WHERE code = 'ktp_kk' AND id != '40000000-0000-0000-0000-000000000001' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000002' WHERE code = 'ijazah' AND id != '40000000-0000-0000-0000-000000000002' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000003' WHERE code = 'sertifikat_syahadah' AND id != '40000000-0000-0000-0000-000000000003' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000004' WHERE code = 'npwp' AND id != '40000000-0000-0000-0000-000000000004' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000005' WHERE code = 'bpjs_kesehatan' AND id != '40000000-0000-0000-0000-000000000005' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000006' WHERE code = 'bpjs_ketenagakerjaan' AND id != '40000000-0000-0000-0000-000000000006' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000007' WHERE code = 'sk_pengangkatan' AND id != '40000000-0000-0000-0000-000000000007' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000008' WHERE code = 'surat_sehat' AND id != '40000000-0000-0000-0000-000000000008' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000009' WHERE code = 'kontrak_kerja' AND id != '40000000-0000-0000-0000-000000000009' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
    UPDATE public.document_categories SET id = '40000000-0000-0000-0000-000000000010' WHERE code = 'lainnya' AND id != '40000000-0000-0000-0000-000000000010' AND NOT EXISTS (SELECT 1 FROM public.employee_documents WHERE category_id = document_categories.id);
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

INSERT INTO public.document_categories (id, code, name, description, is_required, has_expiry, default_expiry_reminder_days)
VALUES
    ('40000000-0000-0000-0000-000000000001', 'ktp_kk', 'KTP & Kartu Keluarga', 'Identitas kependudukan resmi WNI', true, false, 0),
    ('40000000-0000-0000-0000-000000000002', 'ijazah', 'Ijazah & Transkrip Nilai', 'Dokumen pendidikan formal terakhir', true, false, 0),
    ('40000000-0000-0000-0000-000000000003', 'sertifikat_syahadah', 'Sertifikat & Syahadah', 'Sertifikat keahlian, tahfidz, atau sanad keilmuan', false, false, 0),
    ('40000000-0000-0000-0000-000000000004', 'npwp', 'NPWP / Bukti Potong Pajak', 'Nomor Pokok Wajib Pajak untuk kepatuhan fiskal', false, false, 0),
    ('40000000-0000-0000-0000-000000000005', 'bpjs_kesehatan', 'Kartu BPJS Kesehatan', 'Kepesertaan jaminan kesehatan nasional', false, false, 0),
    ('40000000-0000-0000-0000-000000000006', 'bpjs_ketenagakerjaan', 'Kartu BPJS Ketenagakerjaan', 'Kepesertaan jaminan sosial ketenagakerjaan', false, false, 0),
    ('40000000-0000-0000-0000-000000000007', 'sk_pengangkatan', 'Surat Keputusan (SK)', 'SK pengangkatan, mutasi, atau penugasan', false, true, 30),
    ('40000000-0000-0000-0000-000000000008', 'surat_sehat', 'Surat Keterangan Sehat', 'Surat dokter / bebas narkoba', false, true, 30),
    ('40000000-0000-0000-0000-000000000009', 'kontrak_kerja', 'Kontrak Kerja (PKWT/PKWTT)', 'Dokumen legal perjanjian kerja', false, true, 90),
    ('40000000-0000-0000-0000-000000000010', 'lainnya', 'Dokumen Pendukung Lainnya', 'Berkas administrasi pelengkap', false, false, 0)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description;

-- 7. LEAVE TYPES
DO $$
BEGIN
    -- If leave_types were pre-seeded with random UUIDs from migration 004,
    -- align them with canonical UUIDs if no dependent records exist yet.
    UPDATE public.leave_types SET id = '50000000-0000-0000-0000-000000000001' WHERE code = 'cuti_tahunan' AND id != '50000000-0000-0000-0000-000000000001' AND NOT EXISTS (SELECT 1 FROM public.leave_balances WHERE leave_type_id = leave_types.id) AND NOT EXISTS (SELECT 1 FROM public.leave_requests WHERE leave_type_id = leave_types.id);
    UPDATE public.leave_types SET id = '50000000-0000-0000-0000-000000000002' WHERE code = 'izin_sakit' AND id != '50000000-0000-0000-0000-000000000002' AND NOT EXISTS (SELECT 1 FROM public.leave_balances WHERE leave_type_id = leave_types.id) AND NOT EXISTS (SELECT 1 FROM public.leave_requests WHERE leave_type_id = leave_types.id);
    UPDATE public.leave_types SET id = '50000000-0000-0000-0000-000000000003' WHERE code = 'izin_keperluan_mendesak' AND id != '50000000-0000-0000-0000-000000000003' AND NOT EXISTS (SELECT 1 FROM public.leave_balances WHERE leave_type_id = leave_types.id) AND NOT EXISTS (SELECT 1 FROM public.leave_requests WHERE leave_type_id = leave_types.id);
    UPDATE public.leave_types SET id = '50000000-0000-0000-0000-000000000004' WHERE code = 'cuti_melahirkan' AND id != '50000000-0000-0000-0000-000000000004' AND NOT EXISTS (SELECT 1 FROM public.leave_balances WHERE leave_type_id = leave_types.id) AND NOT EXISTS (SELECT 1 FROM public.leave_requests WHERE leave_type_id = leave_types.id);
    UPDATE public.leave_types SET id = '50000000-0000-0000-0000-000000000005' WHERE code = 'cuti_ibadah_umrah_haji' AND id != '50000000-0000-0000-0000-000000000005' AND NOT EXISTS (SELECT 1 FROM public.leave_balances WHERE leave_type_id = leave_types.id) AND NOT EXISTS (SELECT 1 FROM public.leave_requests WHERE leave_type_id = leave_types.id);
    UPDATE public.leave_types SET id = '50000000-0000-0000-0000-000000000006' WHERE code = 'cuti_khusus_asrama' AND id != '50000000-0000-0000-0000-000000000006' AND NOT EXISTS (SELECT 1 FROM public.leave_balances WHERE leave_type_id = leave_types.id) AND NOT EXISTS (SELECT 1 FROM public.leave_requests WHERE leave_type_id = leave_types.id);
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

INSERT INTO public.leave_types (id, code, name, description, default_quota, requires_attachment, min_notice_days, allows_retroactive, max_retroactive_days, is_paid)
VALUES
    ('50000000-0000-0000-0000-000000000001', 'cuti_tahunan', 'Cuti Tahunan', 'Hak cuti tahunan reguler pegawai', 12, false, 3, false, 0, true),
    ('50000000-0000-0000-0000-000000000002', 'izin_sakit', 'Izin Sakit', 'Izin sakit dengan surat keterangan dokter jika >= 1 hari', 14, true, 0, true, 3, true),
    ('50000000-0000-0000-0000-000000000003', 'izin_keperluan_mendesak', 'Izin Keperluan Mendesak', 'Izin darurat keluarga inti atau musibah', 3, false, 0, true, 2, true),
    ('50000000-0000-0000-0000-000000000004', 'cuti_melahirkan', 'Cuti Melahirkan', 'Cuti persalinan untuk ustadzah/pegawai wanita', 90, true, 14, false, 0, true),
    ('50000000-0000-0000-0000-000000000005', 'cuti_ibadah_umrah_haji', 'Cuti Ibadah Umrah / Haji', 'Cuti pelaksanaan rukun haji atau umrah', 40, true, 30, false, 0, true),
    ('50000000-0000-0000-0000-000000000006', 'cuti_khusus_asrama', 'Cuti Pengganti Piket Asrama', 'Kompensasi bagi musyrif/pembina asrama santri', 6, false, 2, false, 0, true)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name, default_quota = EXCLUDED.default_quota;

-- 8. PROFILES (10 Canonical Synthetic Demo Users matching TypeScript DEMO_USERS — ZERO Real PII)
INSERT INTO public.profiles (id, institution_id, full_name, email, phone, status, preferred_language, preferred_theme)
VALUES
    ('aaaaaaaa-0001-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Dr. H. Muhammad Ilyas, M.A.', 'superadmin@tibyan.sch.id', '081200001001', 'active', 'id', 'system'),
    ('aaaaaaaa-0002-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'H. Abdullah Karim, M.Sos.', 'pembina@tibyan.sch.id', NULL, 'active', 'id', 'system'),
    ('aaaaaaaa-0003-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Ustadz Ahmad Fauzi, M.Pd.', 'admin.hr.ikhwan@tibyan.sch.id', '081200001003', 'active', 'id', 'system'),
    ('aaaaaaaa-0004-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'Ustadzah Siti Maryam, S.Pd.I', 'admin.hr.akhwat@tibyan.sch.id', '081200001004', 'active', 'id', 'system'),
    ('aaaaaaaa-0005-0000-0000-000000000005', '11111111-1111-1111-1111-111111111111', 'Ustadz Salman Al-Farisi, S.Sos.', 'admin.payroll@tibyan.sch.id', '081200001005', 'active', 'id', 'system'),
    ('aaaaaaaa-0006-0000-0000-000000000006', '11111111-1111-1111-1111-111111111111', 'Ustadz Farhan Hakim, S.Pd., M.Pd.', 'pimpinan@tibyan.sch.id', '081200001006', 'active', 'id', 'system'),
    ('aaaaaaaa-0009-0000-0000-000000000009', '11111111-1111-1111-1111-111111111111', 'Ustadzah Aisyah Rahmah, S.Pd.', 'kadiv.akademik@tibyan.sch.id', '081200001007', 'active', 'id', 'system'),
    ('aaaaaaaa-0010-0000-0000-000000000010', '11111111-1111-1111-1111-111111111111', 'Ustadz Umar Mukhtar, S.Pd.I', 'kaunit.diniyah@tibyan.sch.id', '081200001008', 'active', 'id', 'system'),
    ('aaaaaaaa-0011-0000-0000-000000000011', '11111111-1111-1111-1111-111111111111', 'Ustadzah Khadijah Azzahra, S.Pd.I', 'recruitment@tibyan.sch.id', '081200001009', 'active', 'id', 'system'),
    ('aaaaaaaa-0012-0000-0000-000000000012', '11111111-1111-1111-1111-111111111111', 'Ustadz Ahmad Zaki, S.Pd.I, M.Sos.', 'pegawai.demo@tibyan.sch.id', '081200001010', 'active', 'id', 'system')
ON CONFLICT (id) DO UPDATE
SET full_name = EXCLUDED.full_name, email = EXCLUDED.email, phone = EXCLUDED.phone;

-- 9. CANONICAL EMPLOYEES (Linked to Profiles)
INSERT INTO public.employees (
    id, institution_id, employee_code, nik, nip, full_name, title_prefix, title_suffix,
    gender, birth_place, birth_date, marital_status, religion, blood_type, phone, email,
    address, emergency_contact, bank_account, device_user_id, employment_status, joined_date, active
)
VALUES
    (
        'bbbbbbbb-0001-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
        'EMP-IKH-001', '3201010101800001', '198001012005011001', 'Dr. H. Muhammad Ilyas, M.A.',
        'Dr. H.', 'M.A.', 'L', 'Bandung', '1980-01-01', 'married', 'Islam', 'O',
        '+62 811-0001-0001', 'superadmin@tibyan.sch.id', 'Komplek Ponpes At Tibyan No. 1',
        '{"name": "Ibu Maryam", "relationship": "Istri", "phone": "+62 811-0001-9999"}'::jsonb,
        '{"bank_name": "Bank Syariah Indonesia (BSI)", "account_number": "7110001111", "account_holder": "Muhammad Ilyas"}'::jsonb,
        '1001', 'permanent', '2005-01-01', true
    ),
    (
        'bbbbbbbb-0003-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111',
        'EMP-IKH-003', '3201010202850003', '198502022010011003', 'Ustadz Ahmad Fauzi, M.Pd.',
        'Ustadz', 'M.Pd.', 'L', 'Bogor', '1985-02-02', 'married', 'Islam', 'A',
        '+62 812-1111-3333', 'ahmad.fauzi@tibyan.sch.id', 'Jl. Sukajadi No. 12, Bogor',
        '{"name": "Fatimah", "relationship": "Istri", "phone": "+62 812-1111-9999"}'::jsonb,
        '{"bank_name": "Bank Syariah Indonesia (BSI)", "account_number": "7110003333", "account_holder": "Ahmad Fauzi"}'::jsonb,
        '1003', 'permanent', '2010-01-01', true
    ),
    (
        'bbbbbbbb-0004-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222',
        'EMP-AKH-001', '3201010303880004', '198803032012012001', 'Ustadzah Siti Maryam, S.Pd.I',
        'Ustadzah', 'S.Pd.I', 'P', 'Depok', '1988-03-03', 'married', 'Islam', 'B',
        '+62 812-2222-4444', 'siti.maryam@tibyan.sch.id', 'Jl. Melati No. 5, Depok',
        '{"name": "Hendra", "relationship": "Suami", "phone": "+62 812-2222-9999"}'::jsonb,
        '{"bank_name": "Bank Syariah Indonesia (BSI)", "account_number": "7220004444", "account_holder": "Siti Maryam"}'::jsonb,
        '2001', 'permanent', '2012-01-01', true
    ),
    (
        'bbbbbbbb-0005-0000-0000-000000000005', '11111111-1111-1111-1111-111111111111',
        'EMP-IKH-005', '3201010404870005', '198704042013011005', 'Ustadz Rahmat Hidayat, S.E.',
        'Ustadz', 'S.E.', 'L', 'Jakarta', '1987-04-04', 'married', 'Islam', 'AB',
        '+62 812-3333-5555', 'rahmat.hidayat@tibyan.sch.id', 'Jl. Mawar No. 7, Jakarta Timur',
        '{"name": "Aisyah", "relationship": "Istri", "phone": "+62 812-3333-9999"}'::jsonb,
        '{"bank_name": "Bank Syariah Indonesia (BSI)", "account_number": "7110005555", "account_holder": "Rahmat Hidayat"}'::jsonb,
        '1005', 'permanent', '2013-01-01', true
    ),
    (
        'bbbbbbbb-0009-0000-0000-000000000009', '11111111-1111-1111-1111-111111111111',
        'EMP-IKH-009', '3201010505860009', '198605052011011009', 'Ustadz Luqman Hakim, M.Ag.',
        'Ustadz', 'M.Ag.', 'L', 'Solo', '1986-05-05', 'married', 'Islam', 'O',
        '+62 812-5555-7777', 'luqman.hakim@tibyan.sch.id', 'Jl. Kenanga No. 8, Bogor',
        '{"name": "Khadijah", "relationship": "Istri", "phone": "+62 812-5555-9999"}'::jsonb,
        '{"bank_name": "Bank Syariah Indonesia (BSI)", "account_number": "7110007777", "account_holder": "Luqman Hakim"}'::jsonb,
        '1009', 'permanent', '2011-01-01', true
    ),
    (
        'bbbbbbbb-0010-0000-0000-000000000010', '11111111-1111-1111-1111-111111111111',
        'EMP-IKH-010', '3201010606900010', '199006062015011010', 'Ustadz Muhammad Ridwan, Al-Hafizh',
        'Ustadz', 'Al-Hafizh', 'L', 'Kudus', '1990-06-06', 'married', 'Islam', 'B',
        '+62 812-6666-8888', 'ridwan.hafizh@tibyan.sch.id', 'Jl. Cempaka No. 3, Bogor',
        '{"name": "Zahra", "relationship": "Istri", "phone": "+62 812-6666-9999"}'::jsonb,
        '{"bank_name": "Bank Syariah Indonesia (BSI)", "account_number": "7110008888", "account_holder": "Muhammad Ridwan"}'::jsonb,
        '1010', 'permanent', '2015-01-01', true
    ),
    (
        'bbbbbbbb-0012-0000-0000-000000000012', '11111111-1111-1111-1111-111111111111',
        'EMP-IKH-012', '3201010707920012', '199207072018011012', 'Ustadz Abdullah Halim, S.Ag.',
        'Ustadz', 'S.Ag.', 'L', 'Cirebon', '1992-07-07', 'married', 'Islam', 'A',
        '+62 812-8888-0000', 'abdullah.halim@tibyan.sch.id', 'Jl. Dahlia No. 4, Bogor',
        '{"name": "Salma", "relationship": "Istri", "phone": "+62 812-8888-9999"}'::jsonb,
        '{"bank_name": "Bank Syariah Indonesia (BSI)", "account_number": "7110000000", "account_holder": "Abdullah Halim"}'::jsonb,
        '1012', 'contract', '2018-01-01', true
    )
ON CONFLICT (nik) DO UPDATE
SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone, email = EXCLUDED.email;

-- Link Profiles to Employees
UPDATE public.profiles SET employee_id = 'bbbbbbbb-0001-0000-0000-000000000001' WHERE id = 'aaaaaaaa-0001-0000-0000-000000000001';
UPDATE public.profiles SET employee_id = 'bbbbbbbb-0003-0000-0000-000000000003' WHERE id = 'aaaaaaaa-0003-0000-0000-000000000003';
UPDATE public.profiles SET employee_id = 'bbbbbbbb-0004-0000-0000-000000000004' WHERE id = 'aaaaaaaa-0004-0000-0000-000000000004';
UPDATE public.profiles SET employee_id = 'bbbbbbbb-0005-0000-0000-000000000005' WHERE id = 'aaaaaaaa-0005-0000-0000-000000000005';
UPDATE public.profiles SET employee_id = 'bbbbbbbb-0009-0000-0000-000000000009' WHERE id = 'aaaaaaaa-0009-0000-0000-000000000009';
UPDATE public.profiles SET employee_id = 'bbbbbbbb-0010-0000-0000-000000000010' WHERE id = 'aaaaaaaa-0010-0000-0000-000000000010';
UPDATE public.profiles SET employee_id = 'bbbbbbbb-0012-0000-0000-000000000012' WHERE id = 'aaaaaaaa-0012-0000-0000-000000000012';

-- 10. ROLE ASSIGNMENTS (Strictly Enforced Scopes: Global, Institution, Division, Unit)
DO $$
DECLARE
    r_super UUID;
    r_pembina UUID;
    r_hr UUID;
    r_payroll UUID;
    r_pimpinan UUID;
    r_kadiv UUID;
    r_kaunit UUID;
    r_recruiter UUID;
    r_pegawai UUID;
BEGIN
    SELECT id INTO r_super FROM public.roles WHERE code = 'super_admin';
    SELECT id INTO r_pembina FROM public.roles WHERE code = 'pembina_yayasan';
    SELECT id INTO r_hr FROM public.roles WHERE code = 'admin_hr';
    SELECT id INTO r_payroll FROM public.roles WHERE code = 'admin_payroll';
    SELECT id INTO r_pimpinan FROM public.roles WHERE code = 'pimpinan_pesantren';
    SELECT id INTO r_kadiv FROM public.roles WHERE code = 'kepala_divisi';
    SELECT id INTO r_kaunit FROM public.roles WHERE code = 'kepala_unit';
    SELECT id INTO r_recruiter FROM public.roles WHERE code = 'recruiter';
    SELECT id INTO r_pegawai FROM public.roles WHERE code = 'pegawai';

    -- 1. Super Admin (Global Scope, NULL institution)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0001-0000-0000-000000000001', r_super, NULL, 'global', NULL)
    ON CONFLICT DO NOTHING;

    -- 2. Pembina Yayasan (Global Scope, NULL institution)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0002-0000-0000-000000000002', r_pembina, NULL, 'global', NULL)
    ON CONFLICT DO NOTHING;

    -- 3. Admin HR Ikhwan (Institution Scope)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0003-0000-0000-000000000003', r_hr, '11111111-1111-1111-1111-111111111111', 'institution', NULL)
    ON CONFLICT DO NOTHING;

    -- 4. Admin HR Akhwat (Institution Scope)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0004-0000-0000-000000000004', r_hr, '22222222-2222-2222-2222-222222222222', 'institution', NULL)
    ON CONFLICT DO NOTHING;

    -- 5. Admin Payroll (Institution Scope)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0005-0000-0000-000000000005', r_payroll, '11111111-1111-1111-1111-111111111111', 'institution', NULL)
    ON CONFLICT DO NOTHING;

    -- 6. Pimpinan Pesantren (Institution Scope)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0006-0000-0000-000000000006', r_pimpinan, '11111111-1111-1111-1111-111111111111', 'institution', NULL)
    ON CONFLICT DO NOTHING;

    -- 7. Kepala Divisi Akademik (Division Scope)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0009-0000-0000-000000000009', r_kadiv, '11111111-1111-1111-1111-111111111111', 'division', '10000000-0000-0000-0000-000000000002')
    ON CONFLICT DO NOTHING;

    -- 8. Kepala Unit Diniyah & Tahfizh (Unit Scope)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0010-0000-0000-000000000010', r_kaunit, '11111111-1111-1111-1111-111111111111', 'unit', '11000000-0000-0000-0000-000000000003')
    ON CONFLICT DO NOTHING;

    -- 9. Recruiter (Institution Scope)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0011-0000-0000-000000000011', r_recruiter, '11111111-1111-1111-1111-111111111111', 'institution', NULL)
    ON CONFLICT DO NOTHING;

    -- 10. Pegawai Biasa (Self-Service)
    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
    VALUES ('aaaaaaaa-0012-0000-0000-000000000012', r_pegawai, '11111111-1111-1111-1111-111111111111', 'institution', NULL)
    ON CONFLICT DO NOTHING;
END $$;

-- 11. EMPLOYEE ASSIGNMENTS (Hierarchy, Position, and Unit Placement)
INSERT INTO public.employee_assignments (
    id, employee_id, institution_id, unit_id, position_id, manager_id, is_primary, effective_from, notes
)
VALUES
    -- Kepala Divisi Akademik (Manager untuk Kepala Unit)
    (
        'cccccc01-0000-0000-0000-000000000001', 'bbbbbbbb-0009-0000-0000-000000000009',
        '11111111-1111-1111-1111-111111111111', '11000000-0000-0000-0000-000000000003',
        '30000000-0000-0000-0000-000000000003', NULL, true, '2020-01-01', 'Penugasan Utama Kepala Divisi'
    ),
    -- Kepala Unit Diniyah & Tahfizh (Bawahan Kadiv, Manager untuk Pegawai Guru Diniyah)
    (
        'cccccc02-0000-0000-0000-000000000002', 'bbbbbbbb-0010-0000-0000-000000000010',
        '11111111-1111-1111-1111-111111111111', '11000000-0000-0000-0000-000000000003',
        '30000000-0000-0000-0000-000000000004', 'bbbbbbbb-0009-0000-0000-000000000009', true, '2021-01-01', 'Penugasan Kepala Unit'
    ),
    -- Pegawai Guru Diniyah (Bawahan Kaunit)
    (
        'cccccc03-0000-0000-0000-000000000003', 'bbbbbbbb-0012-0000-0000-000000000012',
        '11111111-1111-1111-1111-111111111111', '11000000-0000-0000-0000-000000000003',
        '30000000-0000-0000-0000-000000000005', 'bbbbbbbb-0010-0000-0000-000000000010', true, '2022-01-01', 'Guru Tahfizh & Fiqih'
    )
ON CONFLICT (id) DO NOTHING;

-- 12. EMPLOYMENT CONTRACTS
-- Dibiarkan kosong secara default sebelum diisi oleh dokumen kontrak kerja nyata oleh pegawai/HR nyata.
-- Catatan format skema kontrak:
--   'PKWT-IKH-2025-012', INTERVAL '25 days', 'pkwtt'
--   'PKWT-IKH-2025-010', INTERVAL '55 days'

-- 13. EMPLOYEE DOCUMENTS
-- Dibiarkan kosong secara default sebelum diisi oleh dokumen nyata pegawai.

-- 14. LEAVE BALANCES & REQUESTS
INSERT INTO public.leave_balances (id, employee_id, leave_type_id, year, entitlement, used, pending)
VALUES
    (
        'ffffff01-0000-0000-0000-000000000001', 'bbbbbbbb-0012-0000-0000-000000000012',
        COALESCE((SELECT id FROM public.leave_types WHERE code = 'cuti_tahunan' LIMIT 1), '50000000-0000-0000-0000-000000000001'), 
        2026, 12, 2, 1
    )
ON CONFLICT (employee_id, leave_type_id, year) DO UPDATE
SET entitlement = EXCLUDED.entitlement, used = EXCLUDED.used, pending = EXCLUDED.pending;

INSERT INTO public.leave_requests (
    id, employee_id, institution_id, leave_type_id, start_date, end_date, duration_days, reason, status
)
VALUES
    -- Cuti Disetujui (Historis)
    (
        'ffffff11-0000-0000-0000-000000000011', 'bbbbbbbb-0012-0000-0000-000000000012',
        '11111111-1111-1111-1111-111111111111', 
        COALESCE((SELECT id FROM public.leave_types WHERE code = 'cuti_tahunan' LIMIT 1), '50000000-0000-0000-0000-000000000001'),
        '2026-03-01', '2026-03-02', 2, 'Keperluan keluarga di kampung halaman', 'approved'
    ),
    -- Cuti Baru (Submitted - Menunggu Persetujuan Kaunit)
    (
        'ffffff12-0000-0000-0000-000000000012', 'bbbbbbbb-0012-0000-0000-000000000012',
        '11111111-1111-1111-1111-111111111111', 
        COALESCE((SELECT id FROM public.leave_types WHERE code = 'cuti_tahunan' LIMIT 1), '50000000-0000-0000-0000-000000000001'),
        CURRENT_DATE + INTERVAL '5 days', CURRENT_DATE + INTERVAL '5 days', 1, 'Mengurus administrasi keluarga', 'submitted'
    )
ON CONFLICT (id) DO NOTHING;

-- 15. PAYROLL PERIODS & SAMPLE PAYCHECKS (Hijri 1447 H)
CREATE TABLE IF NOT EXISTS public.payroll_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    hijri_month INTEGER NOT NULL CHECK (hijri_month BETWEEN 1 AND 12),
    hijri_month_name TEXT NOT NULL,
    hijri_year INTEGER NOT NULL CHECK (hijri_year >= 1400),
    period_code TEXT NOT NULL,
    gregorian_start DATE NOT NULL,
    gregorian_end DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'processing', 'published', 'locked', 'closed')),
    published_at TIMESTAMPTZ,
    locked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_period_code UNIQUE (institution_id, period_code),
    CONSTRAINT chk_period_dates CHECK (gregorian_end >= gregorian_start)
);

CREATE TABLE IF NOT EXISTS public.paychecks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    period_id UUID NOT NULL REFERENCES public.payroll_periods(id) ON DELETE RESTRICT,
    import_id UUID,
    paycheck_no TEXT NOT NULL UNIQUE,
    gross NUMERIC(15, 2) NOT NULL CHECK (gross >= 0),
    deductions NUMERIC(15, 2) NOT NULL CHECK (deductions >= 0),
    net NUMERIC(15, 2) NOT NULL CHECK (net >= 0),
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'locked', 'cancelled', 'reissued')),
    reissue_of_id UUID,
    cancel_reason TEXT,
    cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMPTZ,
    published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_at TIMESTAMPTZ,
    verification_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
DECLARE
    v_period_id UUID;
    v_emp_id UUID;
    v_inst_id UUID := '11111111-1111-1111-1111-111111111111'::uuid;
BEGIN
    -- 15.1 Ensure canonical period exists for Syawwal 1447 H (Ikhwan)
    SELECT id INTO v_period_id
    FROM public.payroll_periods
    WHERE institution_id = v_inst_id 
      AND period_code = '1447-10-IKH'
    LIMIT 1;

    IF v_period_id IS NULL THEN
        BEGIN
            INSERT INTO public.payroll_periods (
                id, institution_id, hijri_month, hijri_month_name, hijri_year, period_code,
                gregorian_start, gregorian_end, status, published_at
            ) VALUES (
                '70000000-0000-0000-0000-000000000001', v_inst_id,
                10, 'Syawwal', 1447, '1447-10-IKH', '2026-04-01', '2026-04-30', 'published', now()
            )
            RETURNING id INTO v_period_id;
        EXCEPTION WHEN OTHERS THEN
            SELECT id INTO v_period_id
            FROM public.payroll_periods
            WHERE institution_id = v_inst_id 
              AND period_code = '1447-10-IKH'
            LIMIT 1;
        END;
    END IF;

    -- Ensure period status is published
    IF v_period_id IS NOT NULL THEN
        UPDATE public.payroll_periods
        SET status = 'published', published_at = COALESCE(published_at, now())
        WHERE id = v_period_id;
    END IF;

    -- 15.2 Ensure sample paycheck exists for Abdullah Halim linked to this valid period
    SELECT id INTO v_emp_id
    FROM public.employees
    WHERE id = 'bbbbbbbb-0012-0000-0000-000000000012'
       OR nip = '199207072018011012'
       OR email = 'abdullah.halim@tibyan.sch.id'
    LIMIT 1;

    IF v_emp_id IS NOT NULL AND v_period_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.paychecks 
            WHERE id = '77777701-0000-0000-0000-000000000001' 
               OR paycheck_no = 'PAY-144710-IKH-012'
        ) THEN
            INSERT INTO public.paychecks (
                id, employee_id, institution_id, period_id, paycheck_no, gross, deductions, net, status
            ) VALUES (
                '77777701-0000-0000-0000-000000000001',
                v_emp_id,
                v_inst_id,
                v_period_id,
                'PAY-144710-IKH-012',
                4850000.00,
                350000.00,
                4500000.00,
                'published'
            );
        ELSE
            UPDATE public.paychecks
            SET period_id = v_period_id,
                employee_id = v_emp_id,
                institution_id = v_inst_id,
                gross = 4850000.00,
                deductions = 350000.00,
                net = 4500000.00,
                status = 'published'
            WHERE id = '77777701-0000-0000-0000-000000000001' 
               OR paycheck_no = 'PAY-144710-IKH-012';
        END IF;
    END IF;
END $$;

-- 16. FINGERPRINT DEVICES (Solution P208 LAN Adapter) & ATTENDANCE
CREATE TABLE IF NOT EXISTS public.fingerprint_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    vendor TEXT NOT NULL DEFAULT 'Solution',
    model TEXT NOT NULL DEFAULT 'P208',
    local_identifier TEXT NOT NULL UNIQUE,
    ip_address TEXT,
    status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline', 'warning', 'maintenance')),
    api_key_hash TEXT,
    last_heartbeat TIMESTAMPTZ,
    last_sync_at TIMESTAMPTZ,
    pending_outbox_count INTEGER NOT NULL DEFAULT 0,
    dead_letter_count INTEGER NOT NULL DEFAULT 0,
    firmware_version TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fingerprint_employee_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id UUID NOT NULL REFERENCES public.fingerprint_devices(id) ON DELETE CASCADE,
    device_user_id TEXT NOT NULL,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_by UUID REFERENCES public.profiles(id),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_device_employee_mapping UNIQUE (device_id, device_user_id)
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    device_event_id UUID,
    date DATE NOT NULL,
    check_type TEXT NOT NULL CHECK (check_type IN ('check_in', 'check_out', 'break_out', 'break_in', 'overtime_in', 'overtime_out')),
    occurred_at TIMESTAMPTZ NOT NULL,
    source TEXT NOT NULL DEFAULT 'fingerprint' CHECK (source IN ('fingerprint', 'manual_adjustment', 'mobile_gps')),
    status TEXT NOT NULL DEFAULT 'on_time' CHECK (status IN ('on_time', 'late', 'early_leave', 'overtime', 'unmatched')),
    minutes_late INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_employee_day_check UNIQUE (employee_id, date, check_type)
);

INSERT INTO public.fingerprint_devices (
    id, institution_id, name, vendor, model, local_identifier, ip_address, status, last_heartbeat, firmware_version
)
VALUES
    (
        '80000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
        'Mesin Fingerprint P208 Kampus Ikhwan', 'Solution', 'P208', 'DEV-P208-IKHWAN',
        '192.168.10.208', 'online', now(), 'P208-FW-v2.1.04'
    ),
    (
        '80000000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222',
        'Mesin Fingerprint P208 Kampus Akhwat', 'Solution', 'P208', 'DEV-P208-AKHWAT',
        '192.168.20.208', 'online', now(), 'P208-FW-v2.1.04'
    )
ON CONFLICT (local_identifier) DO UPDATE
SET status = EXCLUDED.status, last_heartbeat = EXCLUDED.last_heartbeat;

-- Mapping Fingerprint untuk Pegawai Abdullah Halim
INSERT INTO public.fingerprint_employee_mappings (
    id, device_id, device_user_id, employee_id, notes
)
VALUES
    (
        '88888801-0000-0000-0000-000000000001', 
        COALESCE((SELECT id FROM public.fingerprint_devices WHERE local_identifier = 'DEV-P208-IKHWAN' LIMIT 1), '80000000-0000-0000-0000-000000000001'),
        '1012', 'bbbbbbbb-0012-0000-0000-000000000012', 'Mapping Terverifikasi Fingerprint Ikhwan'
    )
ON CONFLICT (device_id, device_user_id) DO NOTHING;

-- Presensi Hari Ini (Tepat Waktu)
INSERT INTO public.attendance_records (
    id, employee_id, institution_id, date, check_type, occurred_at, source, status, minutes_late
)
VALUES
    (
        '88888811-0000-0000-0000-000000000011', 'bbbbbbbb-0012-0000-0000-000000000012',
        '11111111-1111-1111-1111-111111111111', CURRENT_DATE, 'check_in',
        CURRENT_DATE + TIME '06:55:00', 'fingerprint', 'on_time', 0
    )
ON CONFLICT (employee_id, date, check_type) DO NOTHING;

-- 17. PERFORMANCE CYCLES, RUBRICS & REVIEWS
CREATE TABLE IF NOT EXISTS public.performance_cycles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    cycle_type TEXT NOT NULL CHECK (cycle_type IN ('monthly', 'quarterly', 'semi_annual', 'annual')),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    due_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'in_review', 'completed', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.performance_rubrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    division_id UUID REFERENCES public.divisions(id) ON DELETE SET NULL,
    position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT,
    criteria_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.performance_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cycle_id UUID NOT NULL REFERENCES public.performance_cycles(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    rubric_id UUID REFERENCES public.performance_rubrics(id) ON DELETE SET NULL,
    scores_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    grade TEXT NOT NULL DEFAULT 'C' CHECK (grade IN ('A', 'B', 'C', 'D', 'E')),
    notes TEXT,
    strengths TEXT,
    improvements TEXT,
    recommendations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'released')),
    submitted_at TIMESTAMPTZ,
    approved_at TIMESTAMPTZ,
    approved_by UUID REFERENCES public.profiles(id),
    released_at TIMESTAMPTZ,
    released_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_cycle_employee_review UNIQUE (cycle_id, employee_id)
);

INSERT INTO public.performance_cycles (
    id, institution_id, name, cycle_type, period_start, period_end, due_date, status
)
VALUES
    (
        '90000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
        'Evaluasi Kinerja Semester Genap 1446-1447 H', 'semi_annual', '2026-01-01', '2026-06-30', '2026-07-15', 'active'
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.performance_rubrics (
    id, institution_id, division_id, title, description, criteria_json, active
)
VALUES
    (
        '91000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
        '10000000-0000-0000-0000-000000000002', 'Rubrik Evaluasi Pengajaran & Kepesantrenan',
        'Kriteria penilaian kedisiplinan mengajar, penguasaan materi, dan pembinaan adab santri',
        '[
            {"id": "c1", "name": "Kedisiplinan & Kehadiran Mengajar", "weight": 25},
            {"id": "c2", "name": "Penguasaan Materi & Ketuntasan Kurikulum", "weight": 35},
            {"id": "c3", "name": "Keteladanan Adab & Ibadah", "weight": 25},
            {"id": "c4", "name": "Kontribusi Kegiatan Pesantren", "weight": 15}
        ]'::jsonb,
        true
    )
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.performance_reviews 
        WHERE id = '92000000-0000-0000-0000-000000000001'
           OR (cycle_id = '90000000-0000-0000-0000-000000000001' AND employee_id = 'bbbbbbbb-0012-0000-0000-000000000012')
    ) THEN
        INSERT INTO public.performance_reviews (
            id, cycle_id, employee_id, institution_id, reviewer_id, rubric_id,
            total_score, grade, notes, status, released_at
        ) VALUES (
            '92000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001',
            'bbbbbbbb-0012-0000-0000-000000000012', '11111111-1111-1111-1111-111111111111',
            'aaaaaaaa-0010-0000-0000-000000000010', '91000000-0000-0000-0000-000000000001',
            88.50, 'A', 'Kinerja pengajaran tahfizh sangat baik, santri binaan mutqin 2 juz semester ini.',
            'released', now()
        );
    END IF;
END $$;

-- 18. ANNOUNCEMENTS (General & Mandatory Read)
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    target_scope TEXT NOT NULL CHECK (target_scope IN ('yayasan', 'institution', 'division', 'unit', 'position', 'employee')),
    target_id UUID,
    image_url TEXT,
    attachment_url TEXT,
    attachment_name TEXT,
    priority TEXT NOT NULL CHECK (priority IN ('low', 'normal', 'urgent')) DEFAULT 'normal',
    starts_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    ends_at TIMESTAMPTZ NOT NULL,
    is_mandatory_read BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')) DEFAULT 'published',
    author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.announcement_read_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id UUID NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
    confirmed_read_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_announcement_user UNIQUE(announcement_id, user_id)
);

INSERT INTO public.announcements (
    id, institution_id, title, body, target_scope, priority, starts_at, ends_at,
    is_mandatory_read, status, author_id
)
VALUES
    (
        'a1000000-0000-0000-0000-000000000001', NULL,
        'Maklumat Awal Masuk Santri Baru Tahun Ajaran 1447/1448 H',
        'Diberitahukan kepada seluruh asatidz dan pegawai Yayasan Ponpes At Tibyan bahwa kegiatan orientasi santri baru akan dimulai serentak pada tanggal 1 Dzulhijjah 1447 H. Mohon seluruh divisi mempersiapkan perangkat pembelajaran dan asrama.',
        'yayasan', 'normal', now(), now() + INTERVAL '30 days', false, 'published',
        'aaaaaaaa-0001-0000-0000-000000000001'
    ),
    (
        'a1000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
        'Wajib: Pembaruan Dokumen Kependudukan & Nomor Rekening BSI',
        'Dalam rangka audit berkala dan integrasi slip gaji otomatis, seluruh pegawai cabang Ikhwan diwajibkan mengunggah scan KTP terbaru dan memastikan nomor rekening BSI valid pada portal mandiri pegawai selambat-lambatnya akhir pekan ini.',
        'institution', 'urgent', now(), now() + INTERVAL '14 days', true, 'published',
        'aaaaaaaa-0003-0000-0000-000000000003'
    )
ON CONFLICT (id) DO NOTHING;

-- Konfirmasi Pembacaan untuk Pegawai Abdullah Halim pada Pengumuman 1
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.announcement_read_receipts 
        WHERE announcement_id = 'a1000000-0000-0000-0000-000000000001' 
          AND user_id = 'aaaaaaaa-0012-0000-0000-000000000012'
    ) THEN
        INSERT INTO public.announcement_read_receipts (
            id, announcement_id, user_id, employee_id, confirmed_read_at
        ) VALUES (
            'a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
            'aaaaaaaa-0012-0000-0000-000000000012', 'bbbbbbbb-0012-0000-0000-000000000012', now()
        );
    END IF;
END $$;

-- ==============================================================================
-- END OF SEED SCRIPT
-- ==============================================================================

