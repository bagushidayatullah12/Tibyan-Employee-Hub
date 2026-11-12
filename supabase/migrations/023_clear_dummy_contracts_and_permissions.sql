-- Migration: 023_clear_dummy_contracts_and_permissions.sql
-- Description:
--   Hapus seluruh data sampel/dummy kontrak kerja (PKWT-IKH-2025-012, PKWT-IKH-2025-010, PKWTT-IKH-2015-001)
--   dari tabel public.employment_contracts dan biarkan tabel kosong secara default sebelum
--   diisi oleh dokumen kontrak nyata pegawai oleh HR/administrasi resmi.

DO $$
BEGIN
    -- 1. Bersihkan dummy data employment_contracts
    DELETE FROM public.employment_contracts
    WHERE id IN (
        'dddddd01-0000-0000-0000-000000000001',
        'dddddd02-0000-0000-0000-000000000002',
        'dddddd03-0000-0000-0000-000000000003'
    )
    OR contract_no IN (
        'PKWT-IKH-2025-012',
        'PKWT-IKH-2025-010',
        'PKWTT-IKH-2015-001'
    );
END $$;
