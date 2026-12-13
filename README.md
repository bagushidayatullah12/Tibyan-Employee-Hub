# Tibyan Employee Hub

PWA & Android Native HRM/HRIS untuk mengelola sumber daya manusia di **Yayasan Ponpes At Tibyan**, yang terdiri dari dua cabang dalam satu yayasan:

- **Ponpes At Tibyan Ikhwan**
- **Ponpes At Tibyan Akhwat**

Aplikasi ini dirancang untuk sekitar 140 pegawai yang terdiri dari guru, ustadz/ustadzah, tenaga kependidikan, tenaga administrasi, pengurus, pimpinan, dan pegawai pendukung lainnya, serta didistribusikan secara setara dalam bentuk **Web/PWA produksi** dan **Android Native APK (`Tibyan-Employee-Hub.apk`)**.

---

## Tujuan & Fitur Utama

Tibyan Employee Hub menggantikan pengelolaan kepegawaian berbasis Excel/manual dengan sistem terintegrasi:

- **Dual-Shell Multi-Role & Bilingual RTL**: Portal Admin (desktop-first) & Portal Pegawai (mobile-first) dengan dukungan Bahasa Indonesia, Bahasa Arab (RTL), Light/Dark mode, serta **Design System Nusuk (`--nx-*`)** dengan tema dinamis waktu sholat dan transisi menu GPU-composited yang mulus.
- **Data Pegawai, Struktur Organisasi, Kontrak, & Pusat Dokumen**: Profil lengkap pegawai, hierarki divisi/unit/jabatan, manajemen kontrak kerja, dokumen pribadi berbasis private Storage + signed URL, serta verifikasi keaslian dokumen & slip gaji melalui **QR Code** (`/verify`).
- **Cuti Berjenjang & Izin Sekuensial**: Persetujuan cuti hingga 4 tahap otomatis sesuai struktur organisasi, fitur **Override & Pengembalian Jatah Cuti** (penuh maupun ½ hari) khusus Admin HR/Super Admin, serta persetujuan izin sekuensial (Kepala Divisi → Admin HR untuk izin keluar komplek pesantren).
- **Payroll & Paycheck**: Penggajian berbasis periode, penguncian payroll (immutable, koreksi via cancel/reissue), ekspor PDF asli, dan perlindungan biometrik perangkat pada slip gaji.
- **Presensi Solution P208**: Arsitektur adapter + mock adapter + gateway lokal cabang (browser tidak terhubung langsung ke mesin fingerprint), jadwal kerja, serta laporan presensi.
- **People Operations & Tata Kelola**: Penilaian kinerja, KPI pegawai, SOP kerja, data pelanggaran & pemutihan SP, rekrutmen publik (`/careers`), pengumuman resmi, laporan cabang, dan audit log append-only.
- **Push Notification Real-Time (PWA & Android 16 APK) + 6 Ringtone MP3 Kustom**:
  - Notifikasi real-time pada Web/PWA (`public/sw.js` + Supabase Edge Function `push-dispatch`) dan Android Native APK (`TibyanPushService` `remoteMessaging` Foreground Service + `TibyanKeepAliveJobService` `params.getNetwork()` + `TibyanNotificationPoller` multi-tier) untuk kondisi *Recent Apps*, *swipe-away*, maupun layar terkunci/Doze.
  - 6 ringtone kustom (`Tahap 1–4 Cuti`, `Pengumuman`, `Notifikasi Umum`), pengingat 5 waktu sholat otomatis, dan kompas arah kiblat.
- **Ketahanan Offline**: Antrean mutasi offline (`offlineMutationQueue`) dan sinkronisasi otomatis ke Supabase Cloud saat koneksi kembali pulih.

---

## Struktur Dokumentasi

```text
Tibyan Employee Hub/
├── README.md                                          # Ringkasan proyek & panduan cepat
├── README_TEKNIS.md                                   # Panduan teknis setup lokal, build Web & APK
├── AGENTS.md                                          # Aturan wajib coding agent (termasuk proteksi Push & APK)
├── Blueprint Aplikasi — Tibyan Employee Hub.md        # Arsitektur dan peta modul
├── PRD — Tibyan Employee Hub.md                       # Kebutuhan produk & acceptance criteria
├── Design System dan UX — Tibyan Employee Hub.md      # Spesifikasi UX dan standar aksesibilitas
├── Design System — Nusuk Style.md                     # Token visual resmi (--nx-*)
├── design.md                                          # Referensi desain menyeluruh
├── Prompt untuk Coding Agent — Tibyan Employee Hub.md # Panduan instruksi pengembangan
└── docs/
    ├── CODEBASE_GUIDE.md                              # Peta codebase & cheat-sheet ramah vibe coder
    ├── Dokumentasi Tibyan Employee Hub.md             # Indeks dokumen operasional & teknis
    ├── Data Dictionary — Tibyan Employee Hub.md       # Kamus tabel & kolom database
    ├── Matriks Hak Akses — Tibyan Employee Hub.md     # Otorisasi per role & cabang
    ├── Kontrak API — Tibyan Employee Hub.md           # Kontrak RPC, REST, dan Edge Functions
    ├── Spesifikasi Gateway Lokal — Solution P208.md   # Spesifikasi integrasi fingerprint
    ├── Panduan Migrasi Data — Tibyan Employee Hub.md  # Strategi migrasi data historis
    ├── Security dan Privacy Baseline.md               # Standar RLS, privasi, dan enkripsi
    ├── Runbook Deployment dan Operasi.md              # Prosedur rilis & operasi produksi
    ├── Runbook Operasional HR dan Admin.md            # SOP operasional harian HR/Admin
    ├── Rollback dan Forward-Fix Plan.md               # Rencana pemulihan insiden
    ├── Katalog Notifikasi dan Laporan.md              # Daftar event notifikasi & laporan
    ├── Test Plan — Tibyan Employee Hub.md             # Strategi pengujian
    ├── UAT Checklist dan Sign-off — Tibyan Employee Hub.md
    ├── Go-Live Checklist.md
    ├── Known Limitations dan Catatan Rilis.md
    ├── Release Notes — v1.0.0.md
    ├── PANDUAN_BOOTSTRAP_AUTH_DAN_SEED.md
    └── Architecture Decision Records.md
```

### Urutan Membaca yang Disarankan

1. [README.md](README.md) — Gambaran produk dan cara menjalankan.
2. [docs/CODEBASE_GUIDE.md](docs/CODEBASE_GUIDE.md) — Peta cepat folder, fitur ke file, alur kerja, dan cheat-sheet vibe coder.
3. [AGENTS.md](AGENTS.md) — Aturan kerja wajib, perlindungan push notification (PWA & APK), dan aturan paritas rilis APK.
4. [README_TEKNIS.md](README_TEKNIS.md) — Detail teknis lingkungan pengembangan, skrip, dan build Android APK.
5. Dokumen spesifikasi di root & `docs/` sesuai modul yang sedang dikerjakan.

---

## Arsitektur Teknologi

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS (`--nx-*` design tokens), React Router v7 (lazy-loaded + predictive preloader), Zustand (auth/UI state), `motion` + `animejs` + Web Animations API GPU, Lucide & Remix Icons, SheetJS (`xlsx`), Web Worker komputasi.
- **Backend**: Supabase PostgreSQL (**62 SQL migrations**), Supabase Auth, PostgreSQL RLS, Supabase Realtime, Supabase Storage, dan **3 Supabase Edge Functions** (`push-dispatch`, `push-poll`, `push-test`).
- **PWA & Offline**: Service Worker (`public/sw.js`), Web Push (VAPID), Web Manifest, serta antrean sinkronisasi offline.
- **Android Native**: Capacitor 8 (`compileSdk 36` / `targetSdk 36`, `minSdk 24`), **13 kelas Java native**, signed production release (`tibyan-release.keystore`), Google Play Protect compliant.
- **Pengujian & Hosting**: Vitest + React Testing Library (`jsdom`), Vercel (Web/PWA), dan gateway lokal cabang untuk Solution P208.

---

## Prinsip Keamanan Utama

- **PostgreSQL RLS** adalah batas otorisasi utama; `ProtectedRoute` dan `ScopeGuard` hanya membantu pengalaman antarmuka.
- Data **Ikhwan** dan **Akhwat** diisolasi ketat melalui `institution_id` dan policy berbasis peran.
- `service_role` key dan secret gateway dilarang berada di frontend maupun bundle APK.
- Dokumen sensitif menggunakan private Storage + signed URL, audit log bersifat append-only, dan payroll yang sudah dikunci hanya dikoreksi via cancel/reissue.
- Build Android APK bebas permission berbahaya dan bebas cleartext traffic (`usesCleartextTraffic="false"`).

---

## Catatan Integrasi Solution P208

Mesin **Solution P208** (satu mesin per cabang) berada di jaringan lokal (LAN) cabang dan **tidak pernah diakses langsung dari browser**:

```text
Mesin Solution P208
        ↓ LAN
Gateway lokal cabang
        ↓ HTTPS
Supabase Edge Function / API
        ↓
Database Presensi HRIS (PostgreSQL + RLS)
        ↓
PWA & Android APK Tibyan Employee Hub
```

Selama dokumentasi SDK/API vendor resmi dan uji perangkat langsung belum diselesaikan, sistem menggunakan adapter interface dan mock adapter terverifikasi.

---

## Status Project Terkini — Web Production & Android APK v1.17 (`versionCode 18`)

- **Test Suite**: **185 file pengujian lulus 100%** (`npm test`).
- **Typecheck & Lint**: 0 TypeScript error (`npm run typecheck`), 0 ESLint error/warning (`npm run lint`).
- **Production Web Build**: Lulus (`npm run build`).
- **Android Native Release APK**: Terkompilasi & ditandatangani (`v1.17`, `versionCode 18`) pada `Tibyan-Employee-Hub.apk`, `public/tibyan-employee-hub.apk`, dan `dist/tibyan-employee-hub.apk`.
- **Kesehatan Push Notification**: Terverifikasi penuh untuk PWA (Desktop & Mobile) maupun Android 14–16 APK.

---

## Menjalankan Proyek Secara Lokal

```bash
# 1. Install dependensi
npm install

# 2. Jalankan server pengembangan (http://localhost:5173)
npm run dev

# 3. Verifikasi tipe data & linting
npm run typecheck
npm run lint

# 4. Jalankan seluruh 185 suite pengujian
npm test

# 5. Bangun bundle produksi Web/PWA
npm run build
npm run preview

# 6. Bangun & sinkronkan rilis produksi Android Native APK (v1.17)
npm run apk:build
```

### Menghubungkan Localhost ke Supabase Cloud

1. Buat file `.env.local` di root proyek (file ini diabaikan oleh Git):
   ```env
   VITE_SUPABASE_URL=https://gclbfgszstthdsbtwsjg.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY_DARI_SUPABASE_DASHBOARD>
   ```
   *(Jangan pernah menaruh `SUPABASE_SERVICE_ROLE_KEY` di `.env.local` atau kode frontend.)*
2. Pastikan migrasi SQL terbaru di `supabase/migrations/` (hingga `062_push_notification_deep_sleep_and_pwa_reliability.sql`) telah diterapkan pada proyek Supabase target melalui persetujuan rilis.
3. Masuk menggunakan akun resmi Anda (misalnya `<email-pegawai>@attibyan.sch.id`) untuk memverifikasi sinkronisasi data langsung.

---

## Pemeliharaan Dokumentasi

Setiap perubahan skema database wajib memperbarui migration, Data Dictionary, RLS, dan test. Perubahan peran wajib memperbarui Matriks Hak Akses dan RLS. Perubahan besar pada modul, navigasi, atau integrasi Android APK wajib disinkronkan di [docs/CODEBASE_GUIDE.md](docs/CODEBASE_GUIDE.md), [README.md](README.md), dan [README_TEKNIS.md](README_TEKNIS.md).
