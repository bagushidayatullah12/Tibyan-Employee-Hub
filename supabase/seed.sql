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
