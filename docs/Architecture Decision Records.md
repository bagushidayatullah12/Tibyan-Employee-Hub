# Architecture Decision Records

## ADR-001 — React PWA + Supabase

**Keputusan:** React/TypeScript/Vite sebagai frontend, Supabase sebagai backend.

**Alasan:** Konsisten dengan arsitektur referensi, cepat untuk SPA/PWA, PostgreSQL/RLS kuat, Realtime dan Edge Functions tersedia.

## ADR-002 — Satu database multi-tenant

**Keputusan:** Ikhwan dan Akhwat berada pada satu database dengan `institution_id` dan RLS.

**Alasan:** Dashboard yayasan dan laporan gabungan lebih sederhana; isolasi tetap enforced di database.

## ADR-003 — Gateway lokal fingerprint

**Keputusan:** Browser tidak terhubung langsung ke Solution P208; gunakan gateway per cabang.

**Alasan:** Mesin hanya LAN-local, internet dapat putus, browser tidak cocok untuk koneksi device service. SDK vendor belum diverifikasi, sehingga adapter harus modular.

## ADR-004 — Payroll bukan transaksi

**Keputusan:** Excel menghitung; PWA validasi dan menerbitkan paycheck.

**Alasan:** Scope yang disetujui tidak mencakup transfer dana dan mengurangi risiko finansial.

## ADR-005 — RLS sebagai authorization boundary

**Keputusan:** ProtectedRoute hanya UX; RLS adalah kontrol wajib.

**Alasan:** Client dapat dimodifikasi dan tidak boleh menjadi security boundary.

## ADR-006 — Fase pembangunan

**Keputusan:** MVP bertahap: HR core, fingerprint, people operations, hardening.

**Alasan:** Memungkinkan value lebih cepat dan memberi waktu validasi SDK P208 serta data migrasi.
