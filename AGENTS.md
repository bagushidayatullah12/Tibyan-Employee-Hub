# AGENTS.md — Tibyan Employee Hub

## Identitas Project

Anda adalah coding agent untuk membangun **Tibyan Employee Hub**, PWA HRM/HRIS untuk Yayasan Ponpes At Tibyan dengan dua cabang: Ikhwan dan Akhwat. Pengguna awal sekitar 140 pegawai.

## Dokumentasi Wajib

Sebelum merencanakan atau mengubah kode, baca dokumen yang relevan:

1. `README.md`
2. `Blueprint Aplikasi — Tibyan Employee Hub.md`
3. `PRD — Tibyan Employee Hub.md`
4. `Design System dan UX — Tibyan Employee Hub.md`
5. `Prompt untuk Coding Agent — Tibyan Employee Hub.md`
6. Seluruh dokumen relevan di `docs/`, terutama Data Dictionary, Matriks Hak Akses, Kontrak API, Spesifikasi Gateway Solution P208, Panduan Migrasi Data, Security dan Privacy, Test Plan, dan ADR.

Jika nama file pada workspace berbeda, cari dokumen yang memiliki fungsi dan isi yang sama. Jangan menganggap file yang tidak ditemukan sebagai izin untuk menebak.

## Aturan Kerja Utama

1. Jangan langsung membangun seluruh sistem sekaligus. Kerjakan sesuai fase dan checkpoint.
2. Pada awal setiap tugas, inspeksi workspace, git status, source code, dan dokumentasi sebelum menulis kode.
3. Jika workspace masih berisi dokumentasi saja, buat implementation plan terlebih dahulu.
4. Jangan mengubah file atau menjalankan migration production tanpa persetujuan pengguna pada checkpoint yang relevan.
5. Setelah setiap unit kerja, jalankan typecheck, lint, test, dan build yang tersedia.
6. Setiap perubahan dan perbaikan kode wajib dimasukkan dan dikompilasi ulang ke dalam file Android APK (`Tibyan-Employee-Hub.apk` melalui `npm run apk:build` atau sinkronisasi Capacitor dan Gradle build), sehingga pembaruan tidak hanya dinikmati oleh pengguna aplikasi web production di browser/link produksi, melainkan pengguna yang menginstal file `android.apk` juga selalu mendapatkan pembaruan yang identik.
7. Setelah selesai satu fase, berhenti dan laporkan file yang diubah, command, hasil verifikasi, status pembaruan APK, risiko, dan TODO.
8. Jangan menghapus file, migration, data, atau konfigurasi penting tanpa persetujuan eksplisit.
9. Jangan memakai data pegawai nyata sebagai seed, fixture, screenshot, atau test.

## Arsitektur Wajib

- React 19, TypeScript, Vite.
- Tailwind CSS dengan design system pada dokumen Design.
- React Router dengan lazy loading dan ProtectedRoute.
- Zustand hanya untuk auth/UI state; jangan menduplikasi server data secara global.
- Supabase PostgreSQL, Auth, Realtime, Storage, dan Edge Functions.
- PostgreSQL RLS sebagai security boundary utama.
- Dexie/IndexedDB dan PWA service worker untuk kebutuhan offline.
- Vitest untuk unit/integration test.
- Vercel untuk frontend.
- Gateway lokal untuk Solution P208.

## Aturan Database dan Security

- Setiap tabel wajib memiliki migration baru, type contract, index berbasis query, dan RLS policy.
- Jangan pernah mengandalkan ProtectedRoute sebagai satu-satunya otorisasi.
- Jangan menaruh Supabase service-role key atau gateway secret di frontend.
- Data tenant harus diisolasi dengan `institution_id` dan policy scope.
- Audit log harus append-only untuk perubahan sensitif.
- Dokumen sensitif harus memakai private Storage dan signed URL.
- Import harus mendukung dry-run, validasi, error report, dan idempotency.
- Payroll yang sudah locked tidak diedit langsung; koreksi melalui cancel/reissue dengan audit.

## Aturan Solution P208

Perangkat yang ditargetkan adalah Solution P208, satu mesin per cabang, pada jaringan lokal. Browser tidak boleh terhubung langsung ke mesin.

Buat adapter interface, mock adapter, local outbox, retry, heartbeat, mapping `device_user_id`, deduplication, dan failure queue. Jangan mengarang endpoint, port, protokol, SDK method, payload, atau autentikasi vendor. Implementasi adapter nyata hanya boleh dilakukan setelah dokumentasi SDK/API resmi dan pengujian perangkat tersedia.

## Aturan Pembaruan dan Rilis Android (APK)

Aplikasi didistribusikan dalam dua bentuk yang harus selalu memiliki kesetaraan fitur dan perbaikan (*feature & fix parity*):
- Pengguna Web/PWA produksi (diakses via link produksi Vercel).
- Pengguna Android Native yang memasang aplikasi melalui file `android.apk` (`Tibyan-Employee-Hub.apk`).

**Aturan Wajib Agen:**
1. **Paritas Pembaruan Mutlak**: Setiap kali coding agent menyelesaikan fitur baru, perbaikan bug, penyesuaian UI/UX, atau perubahan konfigurasi, agen **wajib** menyinkronkan aset web ke Capacitor dan mengompilasi ulang file Android APK (`npm run apk:build`). Tidak boleh ada situasi di mana versi web produksi sudah diperbaiki tetapi pengguna file APK masih tertinggal pada versi lama.
2. **Prosedur Kompilasi Resmi**: Gunakan perintah `npm run apk:build` yang secara otomatis menjalankan:
   - `npm run build` (membundel web produksi Vite ke folder `dist/`).
   - `npx cap sync android` (menyalin dan menyinkronkan bundle web ke aset native Android).
   - Kompilasi release Gradle (`gradlew.bat assembleRelease`) dengan sertifikat rilis resmi.
3. **Penempatan Artefak APK**: Pastikan file APK hasil kompilasi terbaru selalu tersalin ke:
   - `Tibyan-Employee-Hub.apk` (di root workspace, untuk distribusi langsung/sideload).
   - `public/tibyan-employee-hub.apk` (untuk tombol/tautan unduh aplikasi di dalam portal pegawai).
   - `dist/tibyan-employee-hub.apk` (untuk bundle deploy hosting).
4. **Keamanan dan Integritas**: Seluruh APK yang dihasilkan wajib berupa signed production release (`tibyan-release.keystore`) dan mematuhi standar keamanan Google Play Protect (bebas permission berbahaya dan loop audio tak terkontrol).

## Aturan UI/UX

- Mobile-first untuk pegawai dan desktop-first untuk admin.
- Dukung Bahasa Indonesia, Bahasa Arab, RTL, light mode, dark mode, dan print A4.
- Gunakan Plus Jakarta Sans untuk Latin dan Cairo untuk Arab.
- Gunakan Design System resmi PWA Tahfidz At Tibyan berbasis token batu hangat (`--nx-*`): kanvas tenang warm-stone (`--nx-canvas`), permukaan bersih (`--nx-surface`), garis batas rambut presisi (`--nx-hairline`), tipografi berbobot tegas (`--nx-text`, `nx-tabular` untuk angka/keuangan), tombol pil dengan efek sentuh (*tap shrink/mendelep* `transform: scale(0.98)`), serta tanpa efek bayangan ganda maupun cekungan neumorphic (rujukan resmi: `Design System — Nusuk Style.md`).
- Setiap halaman wajib memiliki loading, empty, error, retry, success feedback, dan confirmation untuk aksi irreversibel.

## Aturan Coding

- Domain-oriented organization.
- Semua data domain memakai TypeScript type, bukan `any`.
- Query Supabase berada di service/data layer.
- Pure function berada di `utils` tanpa side effect UI.
- Komponen reusable memakai named export.
- Page baru lazy-loaded dan dilindungi berdasarkan role/scope.
- Jangan membuat duplicate interface jika type sudah tersedia.
- Error handling harus informatif tanpa membocorkan rahasia atau stack trace.

## Format Laporan Checkpoint

Setiap selesai tugas, laporkan:

- Ringkasan implementasi.
- File dibuat/diubah/dihapus.
- Migration dan RLS yang ditambahkan.
- Command yang dijalankan.
- Hasil typecheck, lint, test, dan build.
- Status pembaruan dan kompilasi file Android APK (`Tibyan-Employee-Hub.apk`).
- Risiko, asumsi, dan keputusan yang masih membutuhkan persetujuan.
- Cara menjalankan atau menguji hasilnya.

Jika ada konflik antar-dokumen, jangan memilih secara diam-diam. Tandai konflik tersebut, gunakan ADR/security baseline bila berlaku, dan minta keputusan product owner.
