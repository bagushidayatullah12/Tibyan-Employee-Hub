-- Migration: 022_clear_dummy_employee_documents.sql
-- Description:
--   Hapus seluruh data sampel/dummy dokumen pegawai (ktp_abdullah.pdf, ijazah_s1.pdf, syahadah_30juz.pdf)
--   dari tabel public.employee_documents dan biarkan tabel kosong secara default sebelum
--   diisi oleh dokumen nyata pegawai.

DO $$
BEGIN
    -- 1. Lepaskan relasi pada employment_contracts jika ada file_id yang mengarah ke dokumen dummy
    UPDATE public.employment_contracts
    SET file_id = NULL
    WHERE file_id IN (
        SELECT id FROM public.employee_documents
        WHERE file_name IN ('ktp_abdullah.pdf', 'ijazah_s1.pdf', 'syahadah_30juz.pdf')
           OR id IN (
               'eeeeee01-0000-0000-0000-000000000001',
               'eeeeee02-0000-0000-0000-000000000002',
               'eeeeee03-0000-0000-0000-000000000003'
           )
           OR title IN (
               'KTP Abdullah Halim',
               'Ijazah S1 UIN Syarif Hidayatullah',
               'Syahadah Tahfizh 30 Juz'
           )
    );

    -- 2. Lepaskan relasi pada leave_requests jika ada attachment_id yang mengarah ke dokumen dummy
    UPDATE public.leave_requests
    SET attachment_id = NULL
    WHERE attachment_id IN (
        SELECT id FROM public.employee_documents
        WHERE file_name IN ('ktp_abdullah.pdf', 'ijazah_s1.pdf', 'syahadah_30juz.pdf')
           OR id IN (
               'eeeeee01-0000-0000-0000-000000000001',
               'eeeeee02-0000-0000-0000-000000000002',
               'eeeeee03-0000-0000-0000-000000000003'
           )
           OR title IN (
               'KTP Abdullah Halim',
               'Ijazah S1 UIN Syarif Hidayatullah',
               'Syahadah Tahfizh 30 Juz'
           )
    );

    -- 3. Hapus seluruh data dummy employee_documents
    DELETE FROM public.employee_documents
    WHERE file_name IN ('ktp_abdullah.pdf', 'ijazah_s1.pdf', 'syahadah_30juz.pdf')
       OR id IN (
           'eeeeee01-0000-0000-0000-000000000001',
           'eeeeee02-0000-0000-0000-000000000002',
           'eeeeee03-0000-0000-0000-000000000003'
       )
       OR title IN (
           'KTP Abdullah Halim',
           'Ijazah S1 UIN Syarif Hidayatullah',
           'Syahadah Tahfizh 30 Juz'
       );
END $$;
