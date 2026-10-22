# Test Plan — Tibyan Employee Hub

## Level pengujian

Unit test untuk utility, normalizer, saldo cuti, payroll calculation display, Hijri period, dan idempotency. Integration test untuk Supabase service, RLS, storage, workflow, import, notification, dan gateway API. E2E test untuk alur per role. UAT melibatkan HR, Payroll, Kepala Divisi, pegawai, dan teknisi cabang.

## Skenario kritis

| Area | Skenario |
|---|---|
| RLS | User cabang A tidak membaca cabang B; pegawai hanya data sendiri |
| Role | Multi-role, role inactive, escalation attempt |
| Cuti | Kuota, overlap, past date, attachment, reject reason, delegation |
| Payroll | XLSX/CSV, duplicate, unknown name, invalid amount, lock, cancel/reissue |
| Dokumen | 5 MB, MIME, signed URL, expired, unauthorized download |
| Fingerprint | event baru, duplikat, offline queue, retry, unknown mapping |
| Kinerja | rubric per jabatan, release approval, objection |
| Rekrutmen | public form, rate limit, CV validation, conversion |
| PWA | install, offline draft, update prompt, push permission |
| UI | mobile, desktop, dark mode, RTL Arab, A4 print |

## Security test

Jalankan RLS matrix, IDOR test, XSS sanitization pada announcement, upload abuse, JWT expiry, CORS, rate limiting, privilege escalation, dan audit immutability.

## Exit criteria

Tidak ada blocker/critical defect. Semua P0 acceptance criteria lulus. Build production sukses. Migration dan rollback/forward-fix plan direview. UAT ditandatangani pemilik proses. Integrasi P208 hanya lulus production setelah device nyata dan SDK resmi diuji.
