-- Seed Data: 2 Institutions (Ikhwan & Akhwat) & Master Roles

-- 1. Insert 2 Institutions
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
SET name = EXCLUDED.name, address = EXCLUDED.address;

-- 2. Insert Master Roles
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

-- 3. Insert 5 Divisi Awal untuk Cabang Ikhwan & Akhwat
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
ON CONFLICT (institution_id, slug) DO NOTHING;

-- 4. Insert Master Jabatan / Positions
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
ON CONFLICT (code) DO NOTHING;
