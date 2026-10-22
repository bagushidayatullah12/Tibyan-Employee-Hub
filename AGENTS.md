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
6. Setelah selesai satu fase, berhenti dan laporkan file yang diubah, command, hasil verifikasi, risiko, dan TODO.
7. Jangan menghapus file, migration, data, atau konfigurasi penting tanpa persetujuan eksplisit.
8. Jangan memakai data pegawai nyata sebagai seed, fixture, screenshot, atau test.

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

## Aturan UI/UX

- Mobile-first untuk pegawai dan desktop-first untuk admin.
- Dukung Bahasa Indonesia, Bahasa Arab, RTL, light mode, dark mode, dan print A4.
- Gunakan Plus Jakarta Sans untuk Latin dan Cairo untuk Arab.
- Gunakan neumorphism secara terkontrol; CTA, status, dan teks harus tetap memiliki kontras aksesibel.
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
- Risiko, asumsi, dan keputusan yang masih membutuhkan persetujuan.
- Cara menjalankan atau menguji hasilnya.

Jika ada konflik antar-dokumen, jangan memilih secara diam-diam. Tandai konflik tersebut, gunakan ADR/security baseline bila berlaku, dan minta keputusan product owner.
