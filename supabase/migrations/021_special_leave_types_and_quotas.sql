-- Migration: 021_special_leave_types_and_quotas.sql
-- Description: Menambahkan pilihan cuti khusus di luar jatah cuti tahunan:
--  1. Cuti Menikah (7 hari)
--  2. Cuti Menikahkan Anak (2 hari)
--  3. Cuti Haji (45 hari)
--  4. Cuti Umrah (18 hari)
--  5. Cuti Sakit Berkepanjangan (3 bulan / 90 hari, wajib lampiran)
--  6. Cuti Melahirkan (1 bulan / 30 hari, wajib lampiran)
--  7. Cuti Istri Melahirkan (2 hari)
--  8. Cuti Saudara Kandung Meninggal (3 hari)
--  9. Cuti Khitanan Anak (2 hari)

INSERT INTO public.leave_types (
    code, name, description, default_quota, requires_attachment,
    min_notice_days, allows_retroactive, max_retroactive_days, is_paid, active
) VALUES
    ('cuti_menikah', 'Cuti Menikah (7 Hari)', 'Hak cuti pernikahan pegawai selama 7 hari di luar cuti tahunan', 7, false, 14, false, 0, true, true),
    ('cuti_menikahkan_anak', 'Cuti Menikahkan Anak (2 Hari)', 'Hak cuti mendampingi pernikahan anak selama 2 hari di luar cuti tahunan', 2, false, 7, false, 0, true, true),
    ('cuti_haji', 'Cuti Haji (45 Hari)', 'Cuti ibadah haji selama 45 hari di luar cuti tahunan wajib lampiran resmi', 45, true, 30, false, 0, true, true),
    ('cuti_umrah', 'Cuti Umrah (18 Hari)', 'Cuti ibadah umrah selama 18 hari di luar cuti tahunan wajib lampiran resmi', 18, true, 14, false, 0, true, true),
    ('cuti_sakit_jangka_pendek', 'Cuti Sakit Jangka Pendek', 'Izin sakit 1-2 hari tanpa kewajiban lampiran surat dokter', 14, false, 0, true, 3, true, true),
    ('cuti_sakit_berkepanjangan', 'Cuti Sakit Berkepanjangan (3 Bulan)', 'Izin sakit berkepanjangan/rawat inap hingga 3 bulan di luar cuti tahunan wajib surat dokter (PDF / JPG)', 90, true, 0, true, 3, true, true),
    ('cuti_istri_melahirkan', 'Cuti Istri Melahirkan (2 Hari)', 'Hak cuti mendampingi istri melahirkan selama 2 hari di luar cuti tahunan', 2, false, 0, true, 2, true, true),
    ('cuti_saudara_meninggal', 'Cuti Saudara Kandung Meninggal (3 Hari)', 'Hak cuti duka cita atas wafatnya saudara kandung selama 3 hari di luar cuti tahunan', 3, false, 0, true, 3, true, true),
    ('cuti_khitanan_anak', 'Cuti Khitanan Anak (2 Hari)', 'Hak cuti mendampingi prosesi khitanan anak selama 2 hari di luar cuti tahunan', 2, false, 3, false, 0, true, true)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    default_quota = EXCLUDED.default_quota,
    requires_attachment = EXCLUDED.requires_attachment,
    updated_at = now();

-- Update Cuti Melahirkan menjadi 1 bulan (30 hari)
UPDATE public.leave_types
SET name = 'Cuti Melahirkan (1 Bulan)',
    description = 'Cuti persalinan ustadzah/pegawai wanita selama 1 bulan (30 hari) di luar cuti tahunan',
    default_quota = 30,
    requires_attachment = true,
    updated_at = now()
WHERE code = 'cuti_melahirkan';
