# Blueprint Aplikasi — Tibyan Employee Hub

> **Status:** Blueprint produk dan arsitektur awal
> **Organisasi:** Yayasan Ponpes At Tibyan
> **Cakupan:** Cabang Ikhwan dan Akhwat
> **Pengguna awal:** ±140 pegawai
> **Bahasa:** Indonesia dan Arab
> **Fase implementasi:** MVP bertahap

## 1. Ringkasan Eksekutif

**Tibyan Employee Hub** adalah PWA HRM/HRIS untuk mengelola siklus hidup pegawai Ponpes At Tibyan: data personal, struktur organisasi, dokumen, kontrak, presensi, izin/cuti, payroll/paycheck, penilaian kinerja, rekrutmen, komunikasi internal, dan laporan pimpinan.

Aplikasi melayani dua cabang dalam satu yayasan: **Ikhwan** dan **Akhwat**. Sistem memakai arsitektur multi-tenant dalam satu database dengan isolasi data berbasis `institution_id`, tetapi Pembina Yayasan/Super Admin dapat melihat agregasi lintas cabang.

Payroll tidak melakukan transaksi keuangan. Perhitungan dilakukan di Excel, kemudian file `.xlsx`/`.csv` diimpor, divalidasi, dan diterbitkan menjadi paycheck individual berbasis periode bulan Hijriah.

## 2. Tujuan Bisnis

1. Menggantikan Excel/manual sebagai sumber data pegawai yang terstruktur.
2. Menyediakan alur izin/cuti yang dapat dilacak dan disetujui sesuai hierarki.
3. Mengintegrasikan presensi Solution P208 melalui gateway lokal cabang.
4. Mengelola dokumen, kontrak, dan riwayat perubahan pegawai.
5. Menghasilkan paycheck transparan tanpa memproses transfer uang.
6. Menyediakan dashboard dan laporan terukur untuk Pembina Yayasan, pimpinan, dan HR.
7. Menyediakan kanal rekrutmen publik dan konversi pelamar menjadi pegawai.

## 3. Prinsip Arsitektur

Prinsip mengikuti referensi `ArsitekturAplikasi.md`:

- React component-based dan reusable.
- Domain-oriented organization, bukan folder berdasarkan tipe file semata.
- TypeScript typed data boundary; hindari `any` pada data domain.
- PostgreSQL Row Level Security (RLS) adalah pertahanan otorisasi utama.
- Offline resilience untuk PWA dan gateway.
- Server data tetap canonical di Supabase; Zustand hanya untuk state UI/auth.
- Setiap perubahan skema melalui migration baru.
- Audit log append-only untuk data sensitif.
- Least privilege dan scope akses per yayasan/cabang/divisi/unit/jabatan.

## 4. Arsitektur Tingkat Tinggi

```text
Pengguna Browser/PWA
  ├─ Pembina Yayasan / Super Admin
  ├─ Admin HR / Admin Payroll
  ├─ Pimpinan / Kepala Divisi
  ├─ Pegawai
  └─ Pelamar publik
          │ HTTPS
          ▼
Vercel CDN + React PWA
  ├─ React Router + ProtectedRoute
  ├─ Zustand + Context
  ├─ Dexie IndexedDB + pending queue
  ├─ Service Worker Workbox
  └─ Domain pages/components/services
          │ HTTPS
          ▼
Supabase
  ├─ PostgreSQL + RLS + triggers + indexes
  ├─ Supabase Auth
  ├─ Realtime
  ├─ Storage private bucket
  └─ Edge Functions
          │
          ├─ Import payroll/dokumen
          ├─ Workflow approval
          ├─ Notification
          └─ Fingerprint ingestion

Cabang Ikhwan / Akhwat
  Solution P208 → Gateway lokal → HTTPS API/Edge Function
```

## 5. Modul Produk

### 5.1 Foundation
- Login, reset password, session, multi-role.
- Profil pengguna dan preferensi bahasa/dark mode.
- Role, scope akses, audit log.
- Notifikasi in-app dan push PWA.
- Master yayasan, cabang, divisi, unit/departemen, jabatan, periode Hijriah.

### 5.2 Data Pegawai
Profil wajib mencakup identitas, NIK, nomor induk, KK, nama, gelar, tempat/tanggal lahir, jenis kelamin, alamat, kontak, keluarga, kontak darurat, pendidikan, sertifikasi, riwayat kerja, foto, nomor rekening, status kepegawaian, cabang, unit, jabatan, atasan, dan ID mesin fingerprint.

Satu pegawai berada pada satu cabang dan dapat memiliki beberapa unit dalam cabang itu. Perubahan jabatan, unit, atasan, status, cabang, dan kompensasi disimpan sebagai riwayat dengan tanggal efektif, alasan, dan penyetuju.

### 5.3 Organisasi
Lima divisi awal: Administrasi, Akademik, Pendidikan, Humas, Sarana Prasarana. Divisi/unit/jabatan dapat ditambah tanpa migrasi aplikasi. Tampilkan struktur hierarki dan riwayat tanggal mulai/berakhir.

### 5.4 Presensi Fingerprint
- Sumber utama: Solution P208, satu mesin per cabang.
- Mesin berada di LAN lokal dan tetap menyimpan transaksi saat internet putus.
- Gateway lokal membaca SDK/API vendor atau mekanisme yang tersedia.
- Sinkronisasi target real-time; fallback polling sekitar satu menit.
- `device_user_id` dipetakan ke `employee_id` internal.
- Deduplicasi memakai `device_transaction_id` atau hash transaksi.
- Simpan log mentah, hasil parsing, waktu device, waktu server, cabang, status sinkronisasi, dan error.
- Aturan keterlambatan, pulang cepat, lupa check-out, lembur, shift, jadwal kantor, jadwal mengajar, piket, dan jadwal fleksibel dikonfigurasi per unit/jabatan.

> Implementasi gateway tidak boleh mengarang kontrak SDK Solution P208. Buat adapter interface dan stub; integrasi vendor final menunggu dokumentasi SDK/API resmi.

### 5.5 Izin dan Cuti
Jenis awal: tahunan, sakit, melahirkan, menikah, duka, besar, pribadi, keluarga, terlambat, pulang awal, dinas luar, tidak masuk, dan cuti khusus pesantren. Kuota cuti berbeda per jabatan/departemen dan dihitung otomatis.

Alur default:

```text
Pegawai → Kepala Unit → Admin HR → Selesai
```

Otorisasi dibuat configurable berdasarkan jabatan, status, jenis cuti, divisi, dan cabang. Pembina Yayasan terlibat untuk jabatan tertentu. Delegasi approver, pengajuan tanggal lampau, lampiran wajib bersyarat, pembatalan sebelum diproses, dan alasan penolakan didukung.

### 5.6 Payroll dan Paycheck
- Periode memakai bulan Hijriah.
- Input: `.xlsx` dan `.csv`, format seragam.
- Pencocokan awal nama; sistem wajib mendukung resolusi konflik dan merekomendasikan kode pegawai unik.
- Komponen: gaji pokok, seluruh tunjangan, insentif/bonus/lembur, seluruh potongan, bruto, total potongan, dan bersih.
- Status: draft, imported, validation_failed, ready, published, locked, cancelled, reissued.
- Admin Payroll mengunggah, memvalidasi, menerbitkan, membatalkan, dan menerbitkan ulang.
- Pegawai melihat seluruh rincian, PDF, cetak A4, riwayat, serta opsi pengiriman yang disiapkan untuk fase lanjutan.
- Paycheck memiliki logo cabang, nomor unik, periode Hijriah, tanggal terbit, penerbit, dan QR verifikasi. Tanda tangan/stempel digital dikonfigurasi setelah kebutuhan legal ditetapkan.

### 5.7 Dokumen dan Kontrak
Pegawai dapat upload; HR/Super Admin memverifikasi. Kategori: identitas, pendidikan, keluarga, kepegawaian, keuangan, kesehatan, legalitas, sertifikasi, lainnya. Format umum diizinkan, maksimum 5 MB/file, private Storage, signed URL, audit download/upload/verify/reject/delete.

Dokumen kedaluwarsa mengirim pengingat pada beberapa interval yang dapat dikonfigurasi. Kontrak mengelola nomor, jenis, mulai/akhir, jabatan/unit, status, file, perpanjangan, dan riwayat. Pengingat kontrak: 3, 2, dan 1 bulan sebelum berakhir.

### 5.8 Penilaian Kinerja
- Penilai: Kepala Divisi.
- Periode: bulanan dan tiga bulanan.
- Rubrik berbeda berdasarkan divisi dan jabatan.
- Aspek: disiplin, kehadiran, ketepatan waktu, tanggung jawab, kualitas, produktivitas, kompetensi, komunikasi, kerja sama, integritas, kepemimpinan, inisiatif, kepatuhan, mengajar/mendidik, layanan santri, dan indikator spesifik posisi.
- Nilai mendukung skor, predikat, dan catatan.
- Pegawai melihat setelah persetujuan Kepala Divisi dan dapat memberi tanggapan/keberatan.
- Dipakai untuk bonus enam bulanan, kontrak, promosi, perubahan gaji, pembinaan, pemutusan kontrak, dan laporan.

### 5.9 Rekrutmen
Halaman publik tanpa login: lowongan, formulir, pilihan cabang/unit, CV, dan nomor lamaran. Tahapan configurable: administrasi, shortlist, wawancara, tes/praktik, keputusan. Admin HR, Kepala Divisi terkait, dan Super Admin dapat melihat. Pelamar diterima dikonversi ke pegawai tanpa input ulang.

### 5.10 Pengumuman dan Komunikasi
Pengumuman dapat ditargetkan ke yayasan, cabang, divisi, unit, jabatan, atau pegawai. Mendukung judul, rich text, lampiran, gambar, periode tayang, prioritas, wajib baca, dan receipt. Komunikasi fase awal berupa announcement dan pesan terbatas berbasis otorisasi, bukan chat bebas.

## 6. Role dan Scope

Role awal: `super_admin`, `pembina_yayasan`, `admin_hr`, `admin_payroll`, `pimpinan_pesantren`, `kepala_cabang`, `kepala_divisi`, `kepala_unit`, `pegawai`, `recruiter`/`admin_rekrutmen`, dan role tambahan yang dapat dikonfigurasi. Satu user boleh memiliki banyak role.

- Super Admin: lintas sistem dan dua cabang.
- Pembina Yayasan: dashboard gabungan dan persetujuan/akses sesuai kebijakan.
- Admin HR: data, dokumen, kontrak, cuti, laporan HR.
- Admin Payroll: import, validasi, terbit, lock, cancel, reissue paycheck.
- Kepala Divisi: pegawai divisi, approval sesuai workflow, penilaian.
- Kepala Unit: approval tahap awal dan data unit.
- Pegawai: profil sendiri, upload dokumen sendiri, cuti, paycheck, kinerja setelah release, pengumuman.

RLS memfilter berdasarkan `institution_id`, cabang, unit membership, role assignment, direct manager/function manager, dan workflow assignment.

## 7. Data Utama

Entitas minimum: `institutions`, `profiles`, `employees`, `employee_roles`, `divisions`, `units`, `positions`, `employee_assignments`, `employee_history`, `fingerprint_devices`, `fingerprint_employee_mappings`, `fingerprint_raw_events`, `attendance_records`, `work_schedules`, `leave_types`, `leave_balances`, `leave_requests`, `approval_workflows`, `approval_steps`, `delegations`, `employee_documents`, `employment_contracts`, `payroll_periods`, `payroll_imports`, `payroll_rows`, `paychecks`, `paycheck_items`, `performance_templates`, `performance_cycles`, `performance_reviews`, `job_postings`, `applications`, `announcements`, `notifications`, `push_subscriptions`, `audit_logs`, `gateway_heartbeats`, dan `sync_failures`.

## 8. Offline dan Sinkronisasi

PWA menggunakan Dexie untuk cache metadata, draft cuti, draft dokumen, status notification, dan queue mutation. Gateway memiliki local outbox untuk transaksi fingerprint. Semua payload memiliki idempotency key, retry exponential backoff, dead-letter/failed state, dan monitoring.

## 9. Keamanan

- RLS pada setiap tabel.
- Service role hanya di Edge Function/gateway secret, tidak di client.
- Storage bucket private dan signed URL.
- Audit immutable untuk data personal, dokumen, payroll, approval, presensi, dan perubahan konfigurasi.
- Validasi file MIME/ukuran dan antivirus hook bila tersedia.
- Rate limiting endpoint publik rekrutmen.
- CSP, HSTS, X-Frame-Options, Referrer-Policy, CORS allowlist.
- Backup dan retensi sesuai kebijakan yayasan.

## 10. Fase Implementasi

1. **Fase 1 — MVP HR core:** auth, role, master organisasi, pegawai, dokumen, kontrak, cuti/izin, payroll/paycheck, audit, laporan dasar, seed, import.
2. **Fase 2 — Presensi:** gateway Solution P208, mapping ID, realtime/polling, jadwal dan laporan presensi.
3. **Fase 3 — People operations:** kinerja, rekrutmen publik, pengumuman, push notification, dashboard lengkap.
4. **Fase 4 — Evaluasi:** hardening, integrasi tambahan, optimasi, dan fitur berdasarkan penggunaan.

## 11. Deployment

Frontend Vercel; Supabase PostgreSQL/Auth/Realtime/Storage/Edge Functions; gateway di komputer always-on cabang. Environment production/staging terpisah. CI menjalankan typecheck, lint, test, migration check, dan build.

## 12. Migrasi 7–8 Tahun

Pipeline: upload template → mapping kolom → normalisasi → validasi → preview error → dry-run → import batch → laporan hasil → audit. Semua data pegawai, organisasi, kontrak, kuota cuti, payroll, mapping fingerprint, presensi, cuti, kinerja, dan dokumen dapat diimpor massal.


## 13. Referensi Dokumentasi Pendukung

Blueprint ini dibaca bersama `docs/README Dokumentasi.md`, `docs/Data Dictionary.md`, `docs/Matriks Hak Akses.md`, `docs/Kontrak API.md`, `docs/Spesifikasi Gateway Solution P208.md`, `docs/Panduan Migrasi Data.md`, `docs/Runbook Deployment.md`, `docs/Security dan Privacy.md`, `docs/Test Plan.md`, `docs/Katalog Notifikasi dan Laporan.md`, `docs/ADR.md`, dan `docs/Runbook Operasional HR.md`. Jika terjadi perbedaan, aturan keamanan/RLS dan keputusan ADR menjadi acuan teknis; kebutuhan bisnis terbaru dari pemilik produk menjadi acuan prioritas.
