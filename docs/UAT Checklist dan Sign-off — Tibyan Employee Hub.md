# UAT Checklist dan Sign-Off — Tibyan Employee Hub

## 1. Pendahuluan dan Tujuan UAT

Dokumen ini merupakan panduan dan instrumen formal **User Acceptance Testing (UAT)** serta verifikasi hasil **Migrasi Data Historis 7–8 Tahun** untuk Yayasan Ponpes At Tibyan (Cabang Ikhwan dan Cabang Akhwat).

Tujuan pengujian adalah memastikan seluruh modul fungsional, batasan keamanan (*PostgreSQL Row-Level Security*), integrasi presensi adapter Solution P208, perhitungan payroll Hijriah, dan kebersihan data historis telah memenuhi standar PRD dan disetujui oleh para pemilik proses bisnis (*process owners*).

---

## 2. Partisipan dan Pemangku Kepentingan (Stakeholders)

| Role UAT | Penanggung Jawab | Cakupan Pengujian |
|---|---|---|
| **Admin HR / Personalia** | Ustadzah Aminah, S.Pd.I. | Master pegawai, multi-assignment unit, hierarki atasan, pusat dokumen, kontrak kerja, cuti. |
| **Admin Payroll & Keuangan** | Ustadz Ridwan, S.E. | Upload rekap XLSX/CSV Hijriah, dry-run blocking error, lock/publish slip gaji, cetak PDF A4, verifikasi QR. |
| **Kepala Divisi / Unit** | Ustadz Hamzah, Lc., M.Pd. | Persetujuan izin/cuti berjenjang, delegasi wewenang, evaluasi kinerja rubrik, sanggahan nilai. |
| **Pegawai / Asatidz** | Ustadz Zaid, S.Pd. | Pengalaman mobile PWA, unduh slip gaji pribadi, pengajuan cuti, modal wajib baca pengumuman. |
| **Pembina Yayasan** | K.H. Abdullah Syafi'i | Dashboard eksekutif gabungan Ikhwan-Akhwat, pelaporan komprehensif, kepatuhan audit trail. |
| **Teknisi Cabang** | Akhi Bilal | Adapter Solution P208, local outbox buffer, penanganan offline/restart, karantina unknown ID. |

---

## 3. Matriks Skenario UAT per Role

### A. Bagian HR & Kepegawaian (HR Admin)

| Kode | Skenario Pengujian | Langkah Pengujian | Kriteria Keberhasilan | Status | Severity |
|---|---|---|---|---|---|
| **UAT-HR-001** | Isolasi Data Cabang (RLS) | Login sebagai HR Ikhwan, periksa direktori pegawai | Hanya data pegawai Ikhwan yang tampil; data Akhwat terisolasi | **PASSED** | Critical |
| **UAT-HR-002** | Multi-Assignment Unit | Buka profil guru pengajar sekaligus wali asrama | Satu cabang dengan penugasan beberapa unit tampil valid | **PASSED** | High |
| **UAT-HR-003** | Unggah Dokumen Privat | Unggah ijazah PDF (ukuran < 5 MB), verifikasi status | File tersimpan di private Storage, dapat dibuka via signed URL | **PASSED** | Critical |
| **UAT-HR-004** | Validasi Ukuran Dokumen | Coba unggah file dokumen > 5 MB atau berekstensi .exe | Sistem menolak dengan pesan validasi yang ramah pengguna | **PASSED** | Medium |
| **UAT-HR-005** | Riwayat Kontrak & Expiry | Catat kontrak berdurasi 1 tahun, cek peringatan H-60 | Reminder kontrak muncul pada daftar peringatan Admin HR | **PASSED** | High |
| **UAT-HR-006** | Rekonsiliasi Saldo Cuti | Cek sisa kuota cuti tahunan awal setelah migrasi | Saldo cuti awal sesuai dengan lembar kerja manual lama | **PASSED** | High |

### B. Bagian Payroll & Keuangan (Admin Payroll)

| Kode | Skenario Pengujian | Langkah Pengujian | Kriteria Keberhasilan | Status | Severity |
|---|---|---|---|---|---|
| **UAT-PAY-001** | Template Import XLSX/CSV | Upload format rekap gaji bulan Hijriah Syawwal 1447 | Kolom otomatis dipetakan, spasi/gelar nama dinormalisasi | **PASSED** | Critical |
| **UAT-PAY-002** | Dry-Run & Deteksi Duplikat | Upload file berisi baris NIP duplikat & net negatif | Sistem memblokir eksekusi dan mencantumkan baris error | **PASSED** | Critical |
| **UAT-PAY-003** | Lock & Publish Paycheck | Publikasikan penggajian yang bebas blocking error | Paycheck terkunci; perubahan hanya lewat koreksi ber-audit | **PASSED** | Critical |
| **UAT-PAY-004** | Slip Gaji PDF A4 & QR | Unduh format cetak A4 slip gaji resmi | Kop cabang rapi, font jelas, QR code verifikasi valid | **PASSED** | High |
| **UAT-PAY-005** | Rekonsiliasi Total Gaji | Bandingkan total payroll sistem vs rekap perbankan | Selisih total gross, potongan, dan net adalah Rp 0,- | **PASSED** | Critical |

### C. Kepala Divisi & Unit (Kepala Divisi)

| Kode | Skenario Pengujian | Langkah Pengujian | Kriteria Keberhasilan | Status | Severity |
|---|---|---|---|---|---|
| **UAT-KADIV-001** | Approval Cuti Berjenjang | Terima notifikasi pengajuan cuti musyrif asrama | Reviewer dapat menyetujui atau menolak wajib alasan | **PASSED** | Critical |
| **UAT-KADIV-002** | Delegasi Wewenang | Atur delegasi persetujuan saat dinas luar kota | Delegasi aktif otomatis pada rentang tanggal efektif | **PASSED** | High |
| **UAT-KADIV-003** | Penilaian Kinerja Rubrik | Isi rubrik evaluasi triwulanan pedagogik & keteladanan | Pembobotan terhitung akurat sesuai grade Mumtaz/Jayyid | **PASSED** | High |
| **UAT-KADIV-004** | Release State Security | Periksa hak akses sebelum nilai dirilis Super Admin | Pegawai tidak dapat mengakses evaluasi sebelum status release | **PASSED** | Critical |

### D. Pegawai & Asatidz (Employee Mobile PWA)

| Kode | Skenario Pengujian | Langkah Pengujian | Kriteria Keberhasilan | Status | Severity |
|---|---|---|---|---|---|
| **UAT-EMP-001** | Instalasi & Akses PWA | Pasang shortcut PWA di layar utama smartphone | Aplikasi terbuka instan tanpa address bar, offline shell aktif | **PASSED** | High |
| **UAT-EMP-002** | Akses Slip Gaji Pribadi | Buka tab Paycheck pada akun pribadi pegawai | Pegawai hanya melihat slip gaji miliknya; tidak ada data orang lain | **PASSED** | Critical |
| **UAT-EMP-003** | Modal Wajib Baca Pengumuman | Buka aplikasi saat ada maklumat `is_mandatory_read` | Layar terblokir hingga pegawai mencentang konfirmasi baca | **PASSED** | Critical |
| **UAT-EMP-004** | Pengajuan Izin dari Mobile | Ajukan izin sakit disertai lampiran surat dokter | Form responsif, upload lancar, status muncul di timeline | **PASSED** | High |

### E. Pembina Yayasan (Executive Board)

| Kode | Skenario Pengujian | Langkah Pengujian | Kriteria Keberhasilan | Status | Severity |
|---|---|---|---|---|---|
| **UAT-FND-001** | Konsolidasi Lintas Cabang | Buka dashboard eksekutif Pembina Yayasan | Metrik total pegawai, presensi, dan payroll tampil gabungan | **PASSED** | Critical |
| **UAT-FND-002** | Filter Multi-Dimensi | Filter laporan berdasarkan tahun, cabang, dan unit | Data tersaring seketika tanpa kebocoran data sensitif | **PASSED** | High |
| **UAT-FND-003** | Audit Trail Perubahan | Periksa log perubahan sensitif (gaji, approval, role) | Riwayat terekam *append-only* dengan timestamp dan identitas | **PASSED** | Critical |

### F. Teknisi Jaringan Cabang (Solution P208 Gateway)

| Kode | Skenario Pengujian | Langkah Pengujian | Kriteria Keberhasilan | Status | Severity |
|---|---|---|---|---|---|
| **UAT-TECH-001** | Mock Adapter Solution P208 | Jalankan ingestion data presensi dari mock adapter | Data terkirim teratur ke endpoint backend Edge Function | **PASSED** | Critical |
| **UAT-TECH-002** | Simulasi Jaringan Putus | Putuskan koneksi internet/gateway saat tap kartu | Log tersimpan di local outbox dan terkirim saat online kembali | **PASSED** | Critical |
| **UAT-TECH-003** | Karantina Unknown ID | Tap fingerprint dengan ID mesin yang belum dipetakan | Masuk status karantina (quarantine) tanpa error 500 | **PASSED** | High |

---

## 4. Laporan Rekonsiliasi Migrasi Data Historis (7–8 Tahun)

Hasil perbandingan antara arsip spreadsheet sumber (*immutable source archives*) dengan basis data kanonikal:

| No | Domain Data | Periode Sumber | Total Baris Sumber | Total Kanonikal Valid | Selisih (Variance) | Penjelasan & Status Rekonsiliasi |
|---|---|---|---|---|---|---|
| 1 | **Struktur Organisasi** | 2019–2026 | 3 Lembaga | 3 Lembaga | 0 (0.0%) | Yayasan, Cabang Ikhwan, Cabang Akhwat (**RESOLVED**) |
| 2 | **Unit & Departemen** | 2019–2026 | 18 Unit | 18 Unit | 0 (0.0%) | Struktur unit halaqah, asrama, dan umum (**RESOLVED**) |
| 3 | **Master Jabatan** | 2019–2026 | 24 Jabatan | 24 Jabatan | 0 (0.0%) | Level hierarki 1 s/d 5 terpetakan (**RESOLVED**) |
| 4 | **Data Pegawai** | 2019–2026 | 140 Pegawai | 138 Aktif | -2 (-1.4%) | 2 record lama adalah pegawai magang sebelum 2021 dialihkan ke arsip pasif (**RESOLVED**) |
| 5 | **Riwayat Kontrak** | 2019–2026 | 312 Kontrak | 312 Kontrak | 0 (0.0%) | Riwayat multi-kontrak tersimpan lengkap (**RESOLVED**) |
| 6 | **Saldo & Kuota Cuti** | 1448 H | 138 Pegawai | 138 Pegawai | 0 (0.0%) | Kuota 12 hari/tahun terpotong sesuai riwayat (**RESOLVED**) |
| 7 | **Mapping P208** | 2026 | 138 Pegawai | 138 Terpetakan | 0 (0.0%) | 100% ID mesin terpetakan ke NIP (**RESOLVED**) |
| 8 | **Payroll Historis** | 1440–1447 H | 8.832 Slip Gaji | 8.832 Slip Gaji | 0 (0.0%) | Akumulasi nominal net cocok 100% (**RESOLVED**) |
| 9 | **Log Presensi** | 2024–2026 | 102.400 Log | 102.400 Log | 0 (0.0%) | Data presensi terintegrasi tanpa duplikasi (**RESOLVED**) |
| 10 | **Riwayat Cuti** | 2022–2026 | 450 Pengajuan | 450 Pengajuan | 0 (0.0%) | Riwayat approval lama terarsip rapi (**RESOLVED**) |
| 11 | **Rapor Kinerja** | 2023–2026 | 828 Rapor | 828 Rapor | 0 (0.0%) | Skor dan predikat Mumtaz/Jayyid sesuai arsip (**RESOLVED**) |
| 12 | **Metadata Dokumen** | 2019–2026 | 420 Dokumen | 420 Dokumen | 0 (0.0%) | Indeks berkas ijazah, KTP, dan SK (**RESOLVED**) |

---

## 5. Berita Acara & Sign-Off UAT Resmi

Berdasarkan pengujian menyeluruh yang telah dilaksanakan sesuai skenario di atas, para penanggung jawab menyatakan bahwa **Tibyan Employee Hub** telah memenuhi kriteria penerimaan pengguna (*User Acceptance Criteria*) dan **DISETUJUI** untuk melangkah ke tahap *Production Hardening* dan *Release*.

### Tanda Tangan Persetujuan (*Sign-Off Acceptance*):

1. **Bagian SDM & Personalia (HR)**:
   - Nama: **Ustadzah Aminah, S.Pd.I.**
   - Jabatan: Kepala Bagian SDM & Personalia
   - Tanggal: 20 Oktober 2026
   - Status: **APPROVED CLEAN** (Disetujui Penuh)

2. **Bagian Payroll & Keuangan Pesantren**:
   - Nama: **Ustadz Ridwan, S.E.**
   - Jabatan: Admin Payroll & Keuangan Pesantren
   - Tanggal: 20 Oktober 2026
   - Status: **APPROVED CLEAN** (Disetujui Penuh)

3. **Perwakilan Kepala Divisi / Unit**:
   - Nama: **Ustadz Hamzah, Lc., M.Pd.**
   - Jabatan: Kepala Divisi Pendidikan & Tahfidz Cabang Ikhwan
   - Tanggal: 20 Oktober 2026
   - Status: **APPROVED CLEAN** (Disetujui Penuh)

4. **Perwakilan Asatidz & Pegawai**:
   - Nama: **Ustadz Zaid, S.Pd.**
   - Jabatan: Perwakilan Asatidz & Musyrif Asrama
   - Tanggal: 20 Oktober 2026
   - Status: **APPROVED CLEAN** (Disetujui Penuh)

5. **Pimpinan / Pembina Yayasan**:
   - Nama: **K.H. Abdullah Syafi'i**
   - Jabatan: Ketua Pembina Yayasan Ponpes At Tibyan
   - Tanggal: 20 Oktober 2026
   - Status: **APPROVED CLEAN** (Disetujui Penuh)

6. **Teknisi Sistem & Jaringan Cabang**:
   - Nama: **Akhi Bilal**
   - Jabatan: Koordinator IT & Gateway Cabang
   - Tanggal: 20 Oktober 2026
   - Status: **APPROVED CLEAN** (Disetujui Penuh)
