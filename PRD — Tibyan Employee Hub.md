# PRD — Tibyan Employee Hub

## 1. Ringkasan Produk

Tibyan Employee Hub adalah PWA HRM/HRIS untuk Ponpes At Tibyan, satu yayasan dengan cabang Ikhwan dan Akhwat, sekitar 140 pegawai. Produk menggantikan proses Excel/manual dan menyatukan data pegawai, organisasi, presensi, cuti, dokumen, kontrak, payroll/paycheck, kinerja, rekrutmen, komunikasi, dan laporan.

## 2. Sasaran

- 100% data pegawai memiliki profil canonical.
- HR dapat menemukan data, dokumen, kontrak, dan riwayat tanpa workbook manual.
- Pengajuan cuti memiliki status dan jejak persetujuan.
- Payroll hasil Excel dapat divalidasi dan menjadi paycheck yang dapat diaudit.
- Presensi P208 masuk otomatis setelah gateway tersedia.
- Pimpinan melihat metrik gabungan atau per scope.

## 3. Non-Goals

- Tidak melakukan transfer bank atau pembayaran finansial.
- Tidak menggantikan mesin fingerprint.
- Tidak mengarang API Solution P208 sebelum SDK/vendor diverifikasi.
- Tidak menjadikan WhatsApp/email sebagai kanal wajib MVP.
- Tidak membuka data sensitif lintas scope tanpa RLS dan izin eksplisit.

## 4. Persona dan User Story

### Super Admin
Sebagai Super Admin, saya ingin mengelola tenant, role, konfigurasi, dan audit lintas cabang agar sistem aman dan terkendali.

### Pembina Yayasan
Sebagai Pembina, saya ingin melihat dashboard gabungan Ikhwan-Akhwat dan menyetujui hal yang menjadi kewenangan saya.

### Admin HR
Sebagai Admin HR, saya ingin mengelola profil, dokumen, kontrak, kuota cuti, workflow, dan laporan pegawai.

### Admin Payroll
Sebagai Admin Payroll, saya ingin upload Excel/CSV, melihat error validasi, menerbitkan dan mengunci paycheck.

### Kepala Divisi
Sebagai Kepala Divisi, saya ingin melihat pegawai di bawah scope saya, menyetujui cuti, dan melakukan penilaian bulanan/triwulanan.

### Kepala Unit
Sebagai Kepala Unit, saya ingin memproses persetujuan awal izin/cuti bawahan.

### Pegawai
Sebagai pegawai, saya ingin memperbarui profil, mengunggah dokumen, mengajukan cuti, melihat paycheck, pengumuman, dan hasil kinerja yang telah dirilis.

### Pelamar
Sebagai pelamar, saya ingin melihat lowongan, mengirim formulir/CV tanpa akun, dan memperoleh nomor lamaran.

## 5. Prioritas Fitur

### P0 — Wajib MVP
- Auth, multi-role, reset password, bilingual.
- Master yayasan/cabang/divisi/unit/jabatan.
- Profil pegawai dan riwayat.
- Dokumen private, verifikasi, expiry reminder.
- Kontrak dan reminder 3/2/1 bulan.
- Cuti/izin, kuota configurable, workflow dan delegasi.
- Import payroll Excel/CSV, validasi, paycheck PDF/A4, lock/cancel/reissue.
- Audit log dan laporan dasar.
- Import massal dan migrasi historis.

### P1 — Fase 2
- Gateway Solution P208.
- Mapping ID mesin.
- Presensi near-real-time, outbox, retry, monitoring.
- Jadwal tetap/shift/mengajar/piket/fleksibel.
- Laporan keterlambatan, pulang cepat, lembur, missing pair.

### P1 — Fase 3
- Kinerja berbasis rubrik jabatan/divisi.
- Rekrutmen publik dan konversi pelamar.
- Pengumuman dan pesan terbatas.
- Push notification.
- Dashboard pimpinan lengkap.

## 6. Acceptance Criteria Utama

### Data pegawai
- Admin dapat membuat/edit/import pegawai.
- Pegawai hanya dapat mengubah field yang diizinkan pada profilnya.
- Satu pegawai memiliki satu cabang dan banyak assignment unit.
- Semua perubahan sensitif tercatat before/after.

### Cuti
- Kuota dihitung berdasarkan tipe, periode, jabatan/departemen.
- Jenis tertentu dapat mengharuskan lampiran.
- Workflow dapat berbeda menurut jabatan, status, jenis, divisi, cabang.
- Approver dapat didelegasikan dengan tanggal berlaku.
- Penolakan wajib menyertakan alasan.
- Pegawai dapat membatalkan pengajuan sebelum diproses.
- Sisa kuota dan konflik tanggal ditampilkan.

### Payroll
- Sistem menerima `.xlsx`/`.csv` dengan template resmi.
- Import menghasilkan preview, mapping nama, error, warning, dan unresolved rows.
- Tidak boleh publish jika error blocking tersisa.
- Paycheck memiliki nomor unik dan period Hijriah.
- Publish mengunci snapshot; perubahan hanya lewat cancel/reissue dengan audit.
- Pegawai hanya melihat paycheck miliknya; Admin Payroll sesuai scope.

### Dokumen
- Maksimum 5 MB/file.
- File disimpan private.
- Status upload → pending verification → verified/rejected/expired.
- Reminder multi-interval configurable.
- Semua download dan perubahan tercatat.

### Fingerprint
- Gateway mengenali device/cabang.
- Event diproses idempotent.
- Event offline dikirim setelah koneksi kembali.
- Mapping ID device ke pegawai dapat dikelola admin.
- Event gagal masuk failure queue dan terlihat di dashboard.
- Adapter tidak boleh bergantung pada asumsi SDK yang belum diverifikasi.

### Kinerja
- Template berbeda per divisi/jabatan.
- Periode bulanan dan tiga bulanan.
- Kepala Divisi submit dan approve.
- Pegawai melihat setelah release dan dapat menanggapi.
- Keluaran dapat dipakai untuk bonus 6 bulan, kontrak, promosi, gaji, pembinaan, terminasi, laporan.

### Rekrutmen
- Halaman publik tanpa login.
- Lowongan berisi semua metadata wajib.
- Pelamar upload CV, memilih cabang/unit, memperoleh application number.
- Status pipeline dapat dikelola internal.
- Kandidat accepted dapat dikonversi menjadi employee profile.

## 7. Persyaratan Non-Fungsional

- Responsive mobile-first untuk pegawai; desktop-first untuk admin.
- Dark mode.
- Indonesia/Arab dengan RTL untuk tampilan Arab.
- Tipografi: Plus Jakarta Sans 700 (heading), Inter 400 (body/numerik), dan Cairo (Arab).
- Glassmorphism elegan tetap menjaga kontras dan aksesibilitas (WCAG AA).
- A4 print layout.
- Target query umum <2 detik pada koneksi normal.
- RLS diuji per role/scope.
- Error tidak boleh membocorkan data sensitif.
- Audit dan log operasional dapat diekspor.

## 8. Workflow Approval

Engine approval menyimpan definisi rule dan instance. Rule mempertimbangkan role/jabatan, status pegawai, jenis request, divisi, unit, cabang, durasi, dan delegasi. Default pegawai → kepala unit → admin HR; Pembina Yayasan hanya menjadi approver untuk jabatan/kondisi yang dikonfigurasi.

## 9. Dashboard

Dashboard Pembina: total pegawai, distribusi cabang/divisi/unit, kehadiran, cuti, kontrak, dokumen, payroll, kinerja, rekrutmen.
Dashboard HR: data incomplete, dokumen pending/expired, kontrak, approval queue, import status.
Dashboard Kepala Divisi: pegawai scope, kehadiran, request, kinerja.
Dashboard Pegawai: profile completeness, request status, document status, paycheck, announcement.

## 10. Laporan dan Export

Pegawai, presensi, cuti, payroll, dokumen, kontrak, kinerja, rekrutmen, log gateway. Format PDF, Excel, CSV, dan print. Semua report menerapkan scope yang sama dengan RLS.

## 11. Migrasi

Import massal mencakup pegawai, organisasi, jabatan, unit, kontrak, kuota cuti, payroll, mapping fingerprint, presensi, cuti, kinerja, dokumen. Riwayat 7–8 tahun diproses melalui staging, normalisasi, deduplikasi, dry-run, validasi, import batch, dan reconciliation report.

## 12. Definition of Done

Fitur dianggap selesai jika memiliki migration/RLS, TypeScript types, service, page responsive, loading/error/empty state, permission test, audit bila relevan, unit/integration test, seed/dummy data, dokumentasi, dan lolos build.


## 13. Traceability Dokumentasi

Acceptance criteria dalam PRD ini ditelusurkan ke `docs/Test Plan.md`. Entitas dan field dirujuk ke `docs/Data Dictionary.md`, akses ke `docs/Matriks Hak Akses.md`, endpoint ke `docs/Kontrak API.md`, integrasi fingerprint ke `docs/Spesifikasi Gateway Solution P208.md`, migrasi ke `docs/Panduan Migrasi Data.md`, dan event/laporan ke `docs/Katalog Notifikasi dan Laporan.md`. Deployment dan security mengacu pada runbook serta baseline keamanan di folder `docs`.
