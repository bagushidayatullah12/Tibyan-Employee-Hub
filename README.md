# Tibyan Employee Hub

PWA HRM/HRIS untuk mengelola sumber daya manusia di **Ponpes At Tibyan**, yang terdiri dari dua cabang dalam satu yayasan:

- Ponpes At Tibyan Ikhwan
- Ponpes At Tibyan Akhwat

Aplikasi ini dirancang untuk sekitar 140 pegawai yang terdiri dari guru, ustadz/ustadzah, tenaga kependidikan, tenaga administrasi, pengurus, dan pegawai pendukung lainnya.

## Tujuan Project

Tibyan Employee Hub bertujuan menggantikan proses pengelolaan kepegawaian berbasis Excel/manual dengan sistem terintegrasi untuk data dan profil pegawai, struktur organisasi, dokumen, kontrak kerja, presensi Solution P208, izin/cuti, payroll/paycheck berbasis periode Hijriah, penilaian kinerja, rekrutmen, komunikasi, dan laporan.

## Struktur Dokumentasi

```text
Tibyan Employee Hub/
├── README.md
├── AGENTS.md
├── Prompt untuk Coding Agent — Tibyan Employee Hub.md
├── Design System dan UX — Tibyan Employee Hub.md
├── PRD — Tibyan Employee Hub.md
├── Blueprint Aplikasi — Tibyan Employee Hub.md
└── docs/
    ├── README Dokumentasi.md
    ├── Prompt Tahapan Fase.md
    ├── Data Dictionary.md
    ├── Matriks Hak Akses.md
    ├── Kontrak API.md
    ├── Spesifikasi Gateway Solution P208.md
    ├── Panduan Migrasi Data.md
    ├── Runbook Deployment.md
    ├── Runbook Operasional HR.md
    ├── Security dan Privacy.md
    ├── Test Plan.md
    ├── Katalog Notifikasi dan Laporan.md
    └── ADR.md
```

## Urutan Membaca Dokumentasi

1. `README.md`
2. `AGENTS.md`
3. `Blueprint Aplikasi — Tibyan Employee Hub.md`
4. `PRD — Tibyan Employee Hub.md`
5. `Design System dan UX — Tibyan Employee Hub.md`
6. `Prompt untuk Coding Agent — Tibyan Employee Hub.md`
7. Seluruh dokumen relevan di folder `docs/`

## Penggunaan dengan Antigravity

Buka folder utama project ini sebagai Project di Antigravity. Letakkan `AGENTS.md` di root agar menjadi aturan project yang selalu dibaca agent. Prompt siap-tempel untuk inspeksi awal, Fase 1–4, integrasi Solution P208, migrasi, testing, dan release tersedia di [docs/Prompt Tahapan Fase.md](docs/Prompt%20Tahapan%20Fase.md).

Jangan menjalankan semua prompt sekaligus. Jalankan satu prompt, review checkpoint, periksa perubahan Git, lalu lanjutkan setelah hasilnya disetujui. Untuk pekerjaan besar atau berisiko, gunakan New Worktree Mode agar folder utama tetap aman.

## Arsitektur Teknologi

Arsitektur mengikuti pola referensi: React 19, TypeScript, Vite, Tailwind CSS, Supabase PostgreSQL, Supabase Auth, PostgreSQL RLS, Supabase Realtime, Supabase Edge Functions, Supabase Storage, Zustand, Dexie/IndexedDB, Workbox/PWA Service Worker, Recharts, jsPDF, jsPDF-AutoTable, SheetJS, Vitest, Vercel, dan gateway lokal untuk Solution P208.

## Prinsip Keamanan Utama

RLS PostgreSQL adalah lapisan otorisasi utama. `ProtectedRoute` hanya membantu pengalaman pengguna. Data Ikhwan dan Akhwat diisolasi dengan `institution_id`. Dokumen sensitif memakai private Storage dan signed URL. Paycheck yang sudah dikunci tidak diedit langsung; koreksi dilakukan melalui cancel/reissue dengan audit log. Service role key tidak boleh berada di frontend.

## Fase Pembangunan

### Fase 1 — MVP HR Core

Auth, role, organisasi, data pegawai, dokumen, kontrak, cuti/izin, workflow, payroll/paycheck, audit log, laporan dasar, import massal, dan migrasi data historis.

### Fase 2 — Presensi Fingerprint

Gateway Solution P208, mapping ID mesin, sinkronisasi near-real-time, offline outbox, jadwal kerja, aturan keterlambatan, pulang cepat, lembur, dan laporan presensi.

### Fase 3 — People Operations

Penilaian kinerja, rekrutmen publik, konversi pelamar menjadi pegawai, pengumuman, push notification, dan dashboard pimpinan lengkap.

### Fase 4 — Penyempurnaan

Evaluasi penggunaan, optimasi performa, hardening keamanan, backup/restore drill, dan pengembangan fitur lanjutan.

## Catatan Integrasi Solution P208

Mesin Solution P208 berada pada jaringan lokal masing-masing cabang. PWA tidak terhubung langsung ke mesin. Integrasi dilakukan melalui gateway lokal yang berjalan pada komputer yang selalu aktif di cabang.

```text
Mesin Solution P208
        ↓ LAN
Gateway lokal cabang
        ↓ HTTPS
Supabase Edge Function/API
        ↓
Database presensi HRIS
        ↓
PWA Tibyan Employee Hub
```

Dokumentasi SDK/API resmi Solution P208 harus diverifikasi sebelum integrasi dinyatakan production-ready. Selama dokumentasi vendor belum tersedia, gunakan adapter interface dan mock adapter untuk pengembangan serta testing.

## Status Project — Version 1.0.0 (Production Ready)

Seluruh 14 Prompt implementasi telah selesai dibangun dan diverifikasi secara menyeluruh:
- **Test Suite**: 22 file pengujian, 276 skenario lulus 100% (`npm test`).
- **Typecheck & Lint**: 0 TypeScript error, 0 ESLint warning.
- **Production Build**: Lulus (`npm run build`).
- **Keamanan**: CSP, HSTS, PWA Service Worker, Immutabilitas Audit Log, RLS Tenant Scoping, dan Proteksi Kredensial.
- **Rilis & Operasional**: Release Notes, Rollback Plan, Known Limitations, dan Go-Live Checklist tersedia di folder `docs/`.

### Menjalankan Proyek Secara Lokal

```bash
# 1. Install dependensi
npm install

# 2. Menjalankan server pengembangan
npm run dev

# 3. Menjalankan seluruh test suite
npm test

# 4. Melakukan verifikasi tipe data dan linting
npm run typecheck
npm run lint

# 5. Membangun bundle produksi
npm run build
npm run preview
```

### Menghubungkan Localhost ke Database Production (Supabase Cloud)

Secara default, file `.env` menggunakan placeholder Anon Key sehingga aplikasi berjalan pada **Mode Demo/Lokal** (`localStorage`). Agar perubahan data dan peran (*multi-role*) di `localhost:5173` langsung tersinkron ke aplikasi production (`https://tibyan-employee-hub.vercel.app`):

1. Buat file `.env.local` di root proyek (file ini diabaikan oleh Git):
   ```env
   VITE_SUPABASE_URL=https://bijibaewmhlbnzgnyuoe.supabase.co
   VITE_SUPABASE_ANON_KEY=<JWT_ANON_KEY_DARI_SUPABASE_DASHBOARD>
   ```
   *(Atau masukkan Anon Key JWT langsung melalui tombol **Koneksi & Anon Key** pada halaman **Manajemen Pengguna**).*
2. Jalankan migrasi `supabase/migrations/019_role_sync_hardening.sql` di **Supabase SQL Editor** untuk mengaktifkan RPC atomik `public.set_profile_roles`, mengonsolidasi profil kanonik (`bagus.hidayatullah.040@attibyan.sch.id`), dan mengaktifkan Supabase Realtime pada `public.role_assignments`.
3. Masuk menggunakan akun **Super Admin** dan pastikan indikator di pojok atas menampilkan badge hijau **Database Live**.

## Pemeliharaan Dokumentasi

Setiap perubahan database wajib memperbarui migration, Data Dictionary, RLS, dan test. Perubahan role wajib memperbarui Matriks Hak Akses dan RLS. Perubahan API wajib memperbarui Kontrak API. Perubahan deployment wajib memperbarui Runbook Deployment dan ADR. Perubahan proses HR wajib memperbarui PRD, Blueprint, dan Runbook Operasional HR.

Untuk daftar lengkap dokumen pendukung rilis, buka [docs/Release Notes — v1.0.0.md](docs/Release%20Notes%20%E2%80%94%20v1.0.0.md) dan [docs/Go-Live Checklist.md](docs/Go-Live%20Checklist.md).

