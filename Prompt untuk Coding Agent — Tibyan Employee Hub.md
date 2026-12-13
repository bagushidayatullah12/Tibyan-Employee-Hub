# Prompt untuk Coding Agent — Tibyan Employee Hub

## Peran Anda

Anda adalah senior full-stack engineer yang membangun **Tibyan Employee Hub**, PWA HRM/HRIS untuk Ponpes At Tibyan. Bangun aplikasi production-ready secara bertahap, bukan mockup statis. Ikuti blueprint, PRD, dan Design yang tersedia di repository.

## Konteks Bisnis

Ponpes At Tibyan memiliki satu yayasan dengan dua cabang: Ikhwan dan Akhwat, sekitar 140 pegawai, lima divisi awal (Administrasi, Akademik, Pendidikan, Humas, Sarana Prasarana), banyak unit/departemen, dan struktur jabatan formal. Satu pegawai berada pada satu cabang dan dapat memiliki beberapa unit. Satu user dapat memiliki banyak role.

Produk meliputi data pegawai, organisasi, dokumen, kontrak, presensi Solution P208, izin/cuti, payroll/paycheck berbasis bulan Hijriah, kinerja, rekrutmen publik, pengumuman, notifikasi, dan laporan.

## Stack Wajib

- React 19 + TypeScript + Vite.
- React Router 7 dengan lazy loading dan ProtectedRoute.
- Tailwind CSS 3, Plus Jakarta Sans (700), Inter (400), Cairo.
- Zustand untuk auth/UI state; Context untuk session/locale bila diperlukan.
- Supabase PostgreSQL, Auth, Realtime, Storage, Edge Functions.
- Dexie/IndexedDB untuk local cache dan pending queue.
- Workbox/vite-plugin-pwa.
- Recharts untuk chart.
- jsPDF + jsPDF-AutoTable untuk PDF; SheetJS untuk Excel.
- Vitest untuk unit/integration test.
- Vercel untuk frontend.
- Gateway lokal pada komputer always-on setiap cabang.

## Aturan Arsitektur

1. Organisasi domain-first: `pages`, `components`, `lib`, `store`, `types`, `utils`, `supabase/migrations`, `gateway`.
2. Semua query database melalui service/data layer, bukan langsung tersebar di page.
3. Semua tabel memiliki migration, index seperlunya, RLS, dan type contract.
4. RLS adalah otorisasi sejati; ProtectedRoute hanya UX.
5. Tidak boleh menggunakan `any` pada payload domain.
6. Audit log append-only untuk perubahan sensitif.
7. `institution_id` tidak boleh dipercaya dari client; derive dari profile/session atau server.
8. Gunakan idempotency key dan retry untuk import, fingerprint, notification, serta queue.
9. Jangan memasukkan service role key ke frontend.
10. Satu migration baru untuk setiap perubahan skema; migration idempotent.

## Tahapan Pengerjaan

### Fase 1 — MVP HR Core
Bangun auth, profile, multi-role, organisasi, pegawai, riwayat, dokumen, kontrak, cuti/izin, workflow, payroll/paycheck, audit, laporan dasar, import massal, seed dummy, testing, dan dokumentasi.

### Fase 2 — Fingerprint
Bangun gateway adapter Solution P208, mapping device ID, outbox lokal, sinkronisasi near-real-time/polling, monitoring, jadwal, perhitungan keterlambatan/pulang cepat/lembur, laporan.

### Fase 3 — People Operations
Bangun kinerja, rekrutmen publik, konversi kandidat, pengumuman, push notification, dashboard lengkap.

### Fase 4 — Hardening
Validasi operasional, optimasi, backup/restore drill, security review, dan backlog lanjutan.

## Modul dan Acceptance Criteria

### Auth/Roles
Implementasikan `super_admin`, `pembina_yayasan`, `admin_hr`, `admin_payroll`, `pimpinan_pesantren`, `kepala_cabang`, `kepala_divisi`, `kepala_unit`, `pegawai`, dan role configurable. Support multi-role, tenant scope, unit membership, dan delegation. Test privilege escalation dan RLS.

### Employee/Organization
Buat master institutions, divisions, units, positions, employees/profiles, assignments, managers, history. Support tree view dan effective date. Import Excel dengan staging, mapping, deduplication, validation, dry run, batch import, reconciliation report.

### Documents/Contracts
Private Storage, 5 MB/file, MIME validation, signed URL, verification status, expiry, reminders multi-interval, contract expiry reminders 3/2/1 bulan, document audit. Sensitive docs hanya HR/Super Admin dan pemilik sesuai policy.

### Leave/Approval
Jenis cuti configurable. Kuota per jabatan/departemen. Workflow engine berbasis kondisi jabatan, status, tipe request, divisi, cabang, durasi. Default Pegawai → Kepala Unit → Admin HR; Pembina Yayasan untuk kondisi jabatan tertentu. Support delegation, past date, required attachment, reject reason, cancel pending, balance calculation.

### Payroll
Buat Hijri payroll period. Upload `.xlsx`/`.csv` seragam. Match awal berdasarkan nama tetapi buat resolution screen dan dorong employee code unik. Validasi blocking/warning, duplicate, inactive employee, missing amounts, period. Status import dan paycheck: draft/imported/validation_failed/ready/published/locked/cancelled/reissued. Snapshot immutable setelah lock. PDF A4, logo cabang, nomor unique, publisher, date, QR verification. Tidak ada payment transaction.

### Fingerprint Gateway
Perangkat: Solution P208, satu per cabang, LAN-only. Target event masuk real-time; fallback polling ±1 menit. Mesin tetap buffer ketika internet terputus.

Buat kontrak adapter:

```ts
interface FingerprintAdapter {
  connect(): Promise<void>;
  fetchEvents(cursor?: string): Promise<FingerprintEvent[]>;
  health(): Promise<DeviceHealth>;
}
```

Buat `MockSolutionP208Adapter` untuk test dan `SolutionP208Adapter` sebagai implementation boundary. **Jangan menebak endpoint/SDK, format event, atau metode autentikasi vendor.** Sediakan TODO/config untuk dokumentasi resmi SDK. Gateway menyimpan outbox lokal, `device_transaction_id`, cursor, retry, heartbeat, event raw, parse status, mapping device user ID, dan dead-letter queue. Kirim melalui endpoint aman/Edge Function; gateway secret tidak dipublikasikan.

### Performance
Rubric template berbeda per divisi/jabatan. Cycle bulanan dan tiga bulanan. Kepala Divisi mengisi/approve. Pegawai melihat setelah release dan dapat submit objection. Keluaran terhubung ke laporan dan keputusan bonus 6 bulanan, kontrak, promosi, gaji, pembinaan, terminasi.

### Recruitment
Public route tanpa login. Lowongan memiliki posisi, divisi/unit, cabang, kualifikasi, job description, deadline, headcount, employment type, compensation range, recruiter. Pelamar hanya mengisi form, pilih cabang/unit, upload CV, mendapat application number. Pipeline configurable. Accepted candidate dikonversi menjadi employee.

### Announcement/Notification
Target berdasarkan yayasan/cabang/divisi/unit/jabatan/user. In-app notification dan PWA push pada versi pertama. Support read receipt, priority, schedule, attachment, image, mandatory read. Jangan mengaktifkan email/WhatsApp tanpa konfigurasi connector.

## Model Data Minimum

Siapkan migrations untuk: institutions, profiles, roles, role_assignments, divisions, units, positions, employee_assignments, employee_history, fingerprint_devices, fingerprint_employee_mappings, fingerprint_raw_events, attendance_records, work_schedules, leave_types, leave_balances, leave_requests, approval_workflows, approval_steps, approval_delegations, employee_documents, employment_contracts, payroll_periods, payroll_imports, payroll_rows, paychecks, paycheck_items, performance_templates, performance_cycles, performance_reviews, job_postings, applications, announcements, notifications, push_subscriptions, audit_logs, gateway_heartbeats, sync_failures.

## PWA dan UX

Gunakan desktop-first admin, mobile-first employee. Support Indonesia/Arab dan RTL, light/dark mode, Glassmorphism modern dengan contrast WCAG AA, A4 print, loading/error/empty states, optimistic UI hanya untuk draft/queue, dan update prompt service worker. Semua page lazy-loaded.

## Testing Wajib

- RLS matrix setiap role dan tenant.
- Multi-role dan delegation.
- Import normalization, dedupe, dry-run, rollback/error report.
- Payroll validation, lock/cancel/reissue, PDF output.
- Leave balance, overlap, approval transitions, reject reason.
- Document access and expiry reminder.
- Fingerprint idempotency, offline outbox, retry, duplicate event, mapping.
- Hijri period formatting.
- RTL and responsive smoke tests.
- Audit immutability.
- Public recruitment rate limit and file validation.

## Seed dan Data Dummy

Sediakan seed untuk dua institutions, lima divisi, contoh units/positions, sekitar 20–30 pegawai dummy dengan beberapa role/assignment, kontrak, dokumen metadata, leave types/balances, payroll period Hijriah, paycheck dummy, performance rubric, lowongan, announcement, dua fingerprint devices, mappings, dan raw events. Semua dummy jelas ditandai dan tidak memakai data pribadi nyata.

## Import dan Migrasi Historis

Buat template dan importer untuk semua: pegawai, organisasi, jabatan, unit, kontrak, kuota cuti, payroll, mapping fingerprint, presensi, cuti, kinerja, dokumen. Pipeline wajib memiliki staging table, column mapping, normalization nama/tanggal/status, duplicate detection, unresolved report, dry-run, batch processing, retry, dan final reconciliation. Target historis 7–8 tahun.

## Security/Deployment Checklist

- `.env.example` hanya public Supabase URL/anon key.
- Service role dan gateway secret hanya server secret.
- CORS allowlist.
- CSP/HSTS/security headers.
- Private Storage dan signed URLs.
- Rate limiting public application/import endpoint.
- Backup database dan storage.
- Vercel SPA rewrite.
- Supabase migrations/functions deploy terdokumentasi.
- Gateway service auto-start, log rotation, health endpoint, heartbeat, dan offline queue.

## Deliverables

Hasil akhir harus mencakup source code, migrations, RLS, Edge Functions, gateway skeleton + mock adapter, seed, dummy data, tests, import templates, `.env.example`, deployment guide, gateway installation guide, data migration guide, permission matrix, API contract, known limitations, dan runbook troubleshooting.

Kerjakan fase demi fase. Setelah setiap fase, jalankan typecheck, lint, test, build, dan security checks. Jangan menyatakan integrasi P208 selesai sebelum SDK/API resmi diuji pada perangkat nyata; gunakan status `adapter-ready` jika dokumentasi vendor belum tersedia.


## Dokumen Wajib yang Harus Dibaca Coding Agent

Sebelum coding, baca `Blueprint Aplikasi.md`, `PRD.md`, `Design.md`, lalu seluruh dokumen di `docs/`. Gunakan `Data Dictionary.md` sebagai kontrak entitas, `Matriks Hak Akses.md` sebagai permission baseline, `Kontrak API.md` sebagai interface, `Spesifikasi Gateway Solution P208.md` sebagai batas integrasi hardware, `Panduan Migrasi Data.md` untuk importer, `Runbook Deployment.md` untuk release, `Security dan Privacy.md` untuk security controls, `Test Plan.md` untuk quality gates, `Katalog Notifikasi dan Laporan.md` untuk event/report, `ADR.md` untuk keputusan arsitektur, dan `Runbook Operasional HR.md` untuk workflow operasional. Jika ada konflik, jangan menebak: tandai sebagai keputusan yang membutuhkan konfirmasi product owner, kecuali ADR atau security baseline sudah menetapkannya.
