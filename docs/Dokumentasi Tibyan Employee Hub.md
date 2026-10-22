# Dokumentasi Tibyan Employee Hub

Folder ini berisi dokumen pendukung untuk membangun, menguji, deploy, dan mengoperasikan Tibyan Employee Hub.

## Dokumen utama

- `../Blueprint Aplikasi.md`: visi, modul, dan arsitektur.
- `../PRD.md`: kebutuhan produk dan acceptance criteria.
- `../Design.md`: UX/UI dan design system.
- `../Prompt.md`: instruksi untuk coding agent.

## Dokumen pendukung

| Dokumen | Pengguna utama | Tujuan |
|---|---|---|
| Data Dictionary | Developer, DBA, HR | Kontrak entitas dan field |
| Matriks Hak Akses | Product owner, developer, auditor | Akses per role dan scope |
| Kontrak API | Developer frontend/backend/gateway | Endpoint dan payload |
| Spesifikasi Gateway P208 | Developer infra/teknisi cabang | Integrasi fingerprint |
| Panduan Migrasi Data | HR, data steward, developer | Import historis 7–8 tahun |
| Runbook Deployment | DevOps/admin | Deploy, rollback, recovery |
| Security & Privacy | Admin, developer, auditor | Kontrol keamanan dan privasi |
| Test Plan | QA, developer, product owner | Strategi dan bukti pengujian |
| Notifikasi dan Laporan | Product owner, developer | Event, kanal, report |
| ADR | Tim teknis | Catatan keputusan arsitektur |

Setiap perubahan skema harus memperbarui migration, RLS, Data Dictionary, API Contract bila terdampak, dan test. Perubahan role wajib memperbarui Matriks Hak Akses. Integrasi P208 tidak boleh dinyatakan production-ready sebelum SDK/API resmi diuji pada perangkat nyata.
