# Release Notes — Tibyan Employee Hub v1.0.0

**Versi:** 1.0.0 (Production General Availability)  
**Tanggal Rilis:** 22 Oktober 2026  
**Lembaga:** Yayasan Ponpes At Tibyan (Cabang Ikhwan & Cabang Akhwat)  
**Pengguna Awal:** ~140 Asatidz, Musyrif, dan Tenaga Kependidikan  

---

## 1. Ringkasan Eksekutif

Tibyan Employee Hub v1.0.0 adalah rilis perdana sistem informasi sumber daya manusia (HRIS/HRM) berbasis Progressive Web App (PWA) untuk Yayasan Ponpes At Tibyan. Aplikasi ini menyatukan pengelolaan kepegawaian, dokumen, kontrak kerja, perizinan & cuti berjenjang, penggajian berbasis bulan Hijriah, integrasi gateway fingerprint Solution P208, evaluasi kinerja rubrik, pengumuman terarah, serta portal rekrutmen publik tanpa membebani server lokal.

---

## 2. Cakupan Modul & Fitur yang Dirilis

### A. Fondasi, Autentikasi, & Multi-Cabang (Fase 1)
- Isolasi tenant berbasis cabang (`Cabang Ikhwan` & `Cabang Akhwat`) dengan pembatas keamanan utama pada **PostgreSQL Row-Level Security (RLS)**.
- Autentikasi aman melalui Supabase Auth dengan penegakan peran hierarkis (*Super Admin, Admin HR, Admin Payroll, Kepala Divisi, Kepala Unit, Pegawai, Pembina Yayasan, Teknisi Cabang*).
- Desain *Glassmorphism* modern, mewah, dan ramah mata dengan dukungan mode terang, mode gelap, dwibahasa (Bahasa Indonesia & Bahasa Arab), perataan teks RTL (*Right-to-Left*), dan format cetak A4.

### B. Organisasi, Direktori Pegawai, & Dokumen (Prompt 3 & 4)
- Struktur hierarki organisasi lengkap: Divisi, Unit/Departemen, dan Jabatan (Level 1–5).
- Direktori pegawai dengan dukungan penugasan satu cabang ke beberapa unit kerja (*multi-assignment*).
- Pusat dokumen kepegawaian dengan Supabase Storage privat, validasi MIME/ekstensi, batas berkas 5 MB, dan tautan unduh aman (*signed URL* berumur pendek).
- Pengingat kadaluarsa dokumen otomatis dan siklus multi-kontrak kerja dengan peringatan dini (H-90, H-60, H-30).

### C. Alur Persetujuan Izin, Cuti, & Delegasi (Prompt 5)
- Pengaturan kuota cuti tahunan dan perhitungan sisa hari otomatis.
- Alur persetujuan konfigurabel: `Pegawai → Kepala Unit → Admin HR`.
- Mekanisme delegasi wewenang peninjau cuti dengan batas tanggal efektif.
- Riwayat permohonan dengan linimasa transparan, alasan penolakan wajib, dan jejak audit *append-only*.

### D. Penggajian Hijriah & Paycheck Digital (Prompt 6)
- Impor data penggajian bulanan berbasis kalender Hijriah dari berkas Excel/CSV.
- Deteksi duplikasi NIP, validasi baris, dan penegakan *blocking error* pada tahap *dry-run*.
- Penguncian (*lock*) slip gaji yang diterbitkan dan pembatalan resmi hanya melalui alur koreksi ber-audit.
- Format cetak slip gaji presisi A4 dengan kop resmi lembaga dan QR code verifikasi keaslian unik.

### E. Dashboard Eksekutif & Laporan Multi-Dimensi (Prompt 7)
- Dashboard terisolasi sesuai wewenang: Pembina Yayasan (gabungan cabang), HR, Payroll, Kepala Divisi/Unit, dan Pegawai.
- Ekspor laporan multi-format (Excel XLSX, CSV, dan PDF) dengan masking data personal/NIK.

### F. Integrasi Presensi Solution P208 (Prompt 8 & 9)
- Arsitektur *adapter-first* untuk mesin presensi Solution P208 via jaringan lokal (LAN).
- Gateway service dengan buffer *local outbox*, idempotensi, pelacakan *heartbeat*, dan karantina ID yang belum dipetakan (*quarantine unknown device ID*).
- Aturan kerja komprehensif: jadwal kantor tetap, jam mengajar halaqah, shift asrama, toleransi keterlambatan, dan rekapitulasi keterlambatan bulanan.

### G. Penilaian Kinerja & Evaluasi Rubrik (Prompt 10)
- Rubrik penilaian dengan kriteria berbobot per divisi dan jabatan.
- Siklus bulanan dan triwulanan dengan pembatasan status rilis (*release state security*).
- Fitur sanggahan (*objection*) resmi bagi pegawai yang telah menerima rapor penilaian.

### H. Portal Rekrutmen Publik (Prompt 11)
- Laman karir publik tanpa login pelamar dengan pembatasan laju (*rate limiting*).
- Konversi kandidat yang diterima menjadi profil pegawai baru secara instan tanpa input ulang.

### I. Papan Pengumuman & PWA Web Push (Prompt 12)
- Penargetan siaran berita berjenjang (Yayasan, Cabang, Divisi, Unit, Jabatan, atau Pegawai tertentu).
- Penegakan wajib baca (*mandatory read modal*) dengan pencatatan tanda terima (*read receipts*).
- Notifikasi in-app terpusat dan langganan PWA Web Push tanpa izin paksa (*permission-safe*).

### J. Migrasi Data Historis 7–8 Tahun & UAT (Prompt 13)
- Pemindahan dan rekonsiliasi data historis dari berkas spreadsheet lama ke skema kanonikal.
- Berita Acara UAT ditandatangani 100% (*Approved Clean*) oleh 6 pemilik proses bisnis.

---

## 3. Metrik & Hasil Rekonsiliasi Migrasi

| Domain Data | Volume Rekord Sumber | Volume Kanonikal Terverifikasi | Variansi |
|---|---|---|---|
| Master Pegawai | 140 Pegawai | 138 Pegawai Aktif (+ 2 arsip magang) | 0.0% (Terekonsiliasi) |
| Riwayat Kontrak Kerja | 312 Kontrak | 312 Kontrak | 0.0% (Tepat) |
| Payroll Historis (1440–1447 H) | 8.832 Slip Gaji | 8.832 Slip Gaji | 0.0% (Rp 0,- selisih net) |
| Log Presensi Historis | 102.400 Log | 102.400 Log | 0.0% (Tepat) |
| Dokumen Pegawai | 420 Berkas | 420 Berkas | 0.0% (Tepat) |

---

## 4. Kesiapan Produksi (Quality Gates)

- **Unit & Integration Tests**: 21 berkas tes, **263 tes lulus 100%** (`npm test`).
- **Static Analysis & Typecheck**: **0 error TypeScript** (`tsc --noEmit`).
- **Linter**: **0 error & 0 warning ESLint** (`eslint src`).
- **Production Bundle**: Bundling Vite selesai dalam **9.68 detik** tanpa peringatan ukuran *chunk*.
- **Keamanan & RLS**: 12 berkas migrasi SQL dengan kebijakan RLS pada setiap tabel operasional.
