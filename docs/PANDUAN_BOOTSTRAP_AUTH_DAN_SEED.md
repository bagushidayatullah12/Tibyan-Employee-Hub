# Panduan Bootstrap Auth User, Seed Data, dan Environment Hygiene

Dokumen ini menjelaskan prosedur inisialisasi (*bootstrap*) pengguna autentikasi, pengisian data pengujian (*seed data*), serta pemisahan batas keamanan antara lingkungan Development dan Production pada **Tibyan Employee Hub**.

---

## 1. Pemisahan Data Development vs Production

| Aspek | Development / Test Sandbox | Production |
|---|---|---|
| **Sumber Data** | Fixture dummy pada `supabase/seed.sql` & `DEMO_USERS` | Data riil pegawai melalui migrasi historis tervalidasi |
| **Identitas Pegawai** | Nama samaran dan NIK fiktif (awalan `3201...`) | NIK, rekening, dan kontak resmi pegawai yayasan |
| **Sesi Login** | Dukungan Quick Demo Switcher (`setMockSession`) | Autentikasi resmi Supabase Auth (Email + Password / Magic Link) |
| **Boundary Akses** | `import.meta.env.DEV === true` | `import.meta.env.PROD === true` (Dev Switcher dinonaktifkan) |
| **Reset Database** | `supabase db reset` (idempoten & meregenerasi seed) | DILARANG me-reset database production |

> [!WARNING]
> **Larangan Mutlak**: Jangan pernah menggunakan data pegawai riil atau nomor rekening nyata sebagai seed, fixture pengujian, unit test, atau screenshot dokumentasi.

---

## 2. Prosedur Idempotent Seed Data

Skrip `supabase/seed.sql` dirancang agar **100% idempoten** (*idempotent*). Menjalankannya berulang kali tidak akan menimbulkan duplikasi atau merusak relasi foreign key:

```bash
# Menjalankan reset database lokal Supabase (migrasi + seed otomatis):
npx supabase db reset

# Atau menerapkan seed secara manual melalui psql:
psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -f supabase/seed.sql
```

### Entitas yang Diisi oleh Seed:
1. **Dua Institusi**: Ponpes At Tibyan Ikhwan (`1111...`) dan Akhwat (`2222...`).
2. **10 Master Roles**: Super Admin, Pembina, Admin HR, Admin Payroll, Pimpinan, Kepala Cabang, Kepala Divisi, Kepala Unit, Recruiter, Pegawai.
3. **Divisi & Unit**: 5 divisi Ikhwan, 5 divisi Akhwat, serta unit kerja operasional di bawahnya.
4. **Master Positions & Approval Scope**: Pimpinan (Global), Kepala Cabang (Institution), Kepala Divisi (Division), Kepala Unit (Unit), Guru & Staf (Unit).
5. **Kategori Dokumen & Jenis Cuti**: 10 kategori berkas dan 6 aturan kuota cuti.
6. **12 Pengguna Contoh (Profiles & Canonical Employees)**: Terdistribusi pada seluruh hierarki peran.
7. **Role Assignments dengan Scope Valid**: Menegakkan scope `global`, `institution`, `division`, dan `unit`.
8. **Sample Operasional**: Kontrak kerja (termasuk sampel jatuh tempo 1 & 2 bulan), dokumen berstatus *verified* & *pending*, saldo cuti, periode payroll Syawwal 1447 H, perangkat absensi Solution P208, kuesioner kinerja, dan pengumuman wajib baca.

---

## 3. Prosedur Bootstrap Supabase Auth User (Aman)

Di lingkungan produksi atau staging, akun pengguna dibuat melalui Supabase Auth tanpa menyertakan password di dalam repositori source code.

### Metode A: Melalui Supabase CLI (Local / Staging)
```bash
# Membuat user auth tanpa menyimpan password di file git
npx supabase auth users create --email superadmin@tibyan.sch.id --password "GantiDenganPasswordKuat123!"
```

Setelah auth user terbentuk, catat UUID yang dihasilkan oleh Supabase Auth, lalu tautkan dengan `public.profiles`:
```sql
-- Menautkan auth_user_id Supabase ke profil pengguna:
UPDATE public.profiles
SET auth_user_id = '<UUID_AUTH_USER_DARI_SUPABASE>'
WHERE email = 'superadmin@tibyan.sch.id';
```

### Metode B: Melalui Supabase Dashboard (Production)
1. Buka **Supabase Dashboard** -> **Authentication** -> **Users**.
2. Klik tombol **Add User** -> **Create User**.
3. Masukkan email resmi pegawai dan kata sandi sementara atau kirimkan email undangan (*invite link*).
4. Profil di tabel `public.profiles` akan otomatis tersinkronisasi via database trigger `on_auth_user_created` atau dipetakan manual oleh Admin HR.

---

## 4. Kebijakan Keamanan & Environment Hygiene

1. **Prinsip Least-Privilege Frontend**:
   - Frontend hanya boleh mengakses `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
   - `SUPABASE_SERVICE_ROLE_KEY` dan kata sandi database **TIDAK BOLEH** ditaruh di `.env` frontend atau diakses dari browser.
2. **Gateway Solution P208**:
   - Browser client tidak pernah terhubung langsung ke mesin fingerprint Solution P208.
   - Rahasia gateway hardware (`GATEWAY_SECRET`) hanya disimpan di runtime service gateway lokal di jaringan LAN masing-masing kampus pondok.
3. **Penyimpanan Variabel Lingkungan**:
   - File `.env`, `.env.*` (kecuali `.env.example`), `node_modules`, `dist`, dan file sertifikat pribadi (`*.pem`, `*.key`) wajib di-ignore oleh git (`.gitignore`).
   - Variabel lingkungan produksi dikonfigurasi melalui portal hosting (misal: Vercel Project Settings) tanpa file statis di repositori.
