# Runbook Deployment dan Operasi — Tibyan Employee Hub

## 1. Komponen Arsitektur

- **Frontend**: Single Page Application (PWA) berbasis React 19, TypeScript, Vite, Tailwind CSS yang di-deploy ke Vercel.
- **Backend & Database**: Supabase PostgreSQL dengan Row Level Security (RLS), Supabase Auth, Realtime, Storage, dan Edge Functions.
- **Gateway Presensi Solution P208**: Layanan daemon auto-start pada jaringan LAN lokal kampus (Ikhwan & Akhwat) yang membaca log sidik jari dan melakukan ingest batch via HTTPS.

---

## 2. Pre-Deployment Quality Gates

Sebelum melakukan deployment, seluruh gate kualitas wajib dijalankan dari clean state melalui:

```bash
npm run verify
```

Perintah di atas mengeksekusi secara sekuensial:
1. `npm run typecheck` (`tsc --noEmit`): Memastikan 0 kesalahan tipe TypeScript.
2. `npm run lint` (`eslint src`): Memastikan 0 peringatan/pelanggaran lint.
3. `npm test` (`vitest run`): Menjalankan 29 file pengujian (399 unit/integration/E2E smoke tests).
4. `npm run build` (`vite build`): Memvalidasi pembentukan bundle produksi tanpa error.

---

## 3. Deployment Database (Supabase)

1. **Aturan Migrasi**:
   - Seluruh perubahan skema wajib menggunakan migration baru (misal: `013_rls_and_scope_hardening.sql`). Jangan pernah mengedit migration lama yang telah berjalan.
   - Backup database production sebelum menerapkan migrasi:
     ```bash
     npx supabase db dump -f backup_pre_release.sql
     ```
2. **Penerapan Migrasi**:
   ```bash
   npx supabase link --project-ref <PROJECT_ID>
   npx supabase db push
   ```
3. **Penyemaian Data (*Seed*)**:
   - Skrip `supabase/seed.sql` dirancang idempotent dan hanya ditujukan untuk environment `development` atau `test`.
   - **JANGAN** menjalankan `seed.sql` pada database production.

---

## 4. Deployment Frontend (Vercel)

1. **Konfigurasi Environment Variable di Vercel Dashboard**:
   - `VITE_SUPABASE_URL`: URL resmi instance Supabase yayasan.
   - `VITE_SUPABASE_ANON_KEY`: Public Anon Key (Bukan Service Role!).
   - `VITE_APP_ENV`: `production` (otomatis mendisable modal fixture switcher developer).
2. **Konfigurasi Build**:
   - Build Command: `npm run build`
   - Output Directory: `dist`
3. **Security Headers & Caching**:
   - SPA rewrite rule ke `/index.html`.
   - Header `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`.
   - Aset JS/CSS immutable dengan caching panjang; file `index.html` dan `sw.js` memakai `no-cache`.

---

## 5. Prosedur Rollback Cepat

1. **Frontend Rollback**:
   - Buka Dashboard Vercel → Deployments → Pilih deployment stabil sebelumnya → Klik **Instant Rollback**.
   - Melalui Git: `git revert HEAD -m "revert release" && git push origin main`.
2. **Database Rollback**:
   - Gunakan pendekatan *forward-fix* untuk skema data.
   - Jangan menjalankan perintah `DROP TABLE` destruktif. Pulihkan policy RLS menggunakan skrip migrasi perbaikan yang diaudit.

---

## 6. Sinkronisasi Peran (Multi-Role) Antara Localhost dan Production

1. **Single Source of Truth**:
   - Pada sesi **Database Live** (`isDemoSession === false`), otorisasi peran bersumber tunggal dari tabel `public.role_assignments` di PostgreSQL.
   - Mutasi peran dilakukan secara atomik melalui RPC `public.set_profile_roles(p_profile_id, p_role_codes, p_institution_id, p_reason)` yang memverifikasi `auth.uid() IS NOT NULL AND public.is_super_admin()`, mencegah pencabutan Super Admin terakhir, dan mencatat perubahan ke `public.audit_logs`.
2. **Langkah Operasional Sinkronisasi Localhost ↔ Production**:
   - Pastikan migrasi `supabase/migrations/019_role_sync_hardening.sql` hingga `059_comprehensive_security_audit_hardening.sql` telah dijalankan di SQL Editor Supabase (`gclbfgszstthdsbtwsjg`).
   - Konfigurasikan `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`) atau `VITE_SUPABASE_ANON_KEY` (format JWT `eyJ...`) pada `.env.local` di mesin pengembang atau melalui modal **Koneksi & Publishable/Anon Key** di halaman `/users`.
   - Pastikan sesi login aktif menampilkan indikator **Database Live** (bukan **Demo Fixture (Dev)**) sebelum menyimpan perubahan peran.
   - Setiap perubahan peran pada `public.role_assignments` akan langsung dipancarkan melalui **Supabase Realtime** dan saat tab browser kembali fokus (`focus` / `visibilitychange`).

---

## 7. Monitoring dan Penanganan Insiden

- Pantau error Supabase Auth, pelanggaran RLS (`42501 permission denied`), dan latensi Edge Function.
- Pantau heartbeat gateway Solution P208 di kedua kampus.
- Catat setiap insiden keamanan ke dalam audit log dan jangan menghapus log audit untuk membersihkan jejak investigasi.
