# Go-Live Checklist — Tibyan Employee Hub v1.0.0

Dokumen ini merupakan daftar verifikasi mutlak (*mandatory sign-off checklist*) sebelum peralihan domain produksi (*production switch*) dan pengumuman resmi ke seluruh pegawai Yayasan Ponpes At Tibyan.

---

## 1. Verifikasi Kualitas & Quality Gates

| No | Komponen Verifikasi | Metode Pengujian | Status | Keterangan |
|---|---|---|---|---|
| 1 | **Unit & Integration Tests** | `npm test` | **PASS (263/263)** | 21 test files lulus 100% |
| 2 | **TypeScript Static Check** | `npm run typecheck` | **PASS (0 Error)** | `tsc --noEmit` bersih |
| 3 | **ESLint Coding Standards** | `npm run lint` | **PASS (0 Warning)** | Mematuhi aturan proyek |
| 4 | **Production Bundle Build** | `npm run build` | **PASS** | Selesai dalam 9.68 detik |
| 5 | **Integritas Database Migration** | Verifikasi 12 file SQL | **PASS** | Semua tabel memiliki RLS |

---

## 2. Audit Keamanan & Privasi

| No | Aspek Keamanan | Kriteria Verifikasi | Status |
|---|---|---|---|
| 1 | **Isolasi Secret & Environment** | Tidak ada `service_role` key atau password di frontend client | **VERIFIED** |
| 2 | **PostgreSQL RLS** | Seluruh 18 tabel bisnis dilindungi kebijakan Row-Level Security | **VERIFIED** |
| 3 | **Penyimpanan Dokumen Privat** | Storage bucket private; download hanya via *signed URL* | **VERIFIED** |
| 4 | **HTTP Security Headers** | CSP, X-Frame-Options: DENY, HSTS, nosniff terpasang di `vercel.json` | **VERIFIED** |
| 5 | **Rate Limiting Rekrutmen** | Form lamaran publik dilindungi limitasi frekuensi pengiriman | **VERIFIED** |
| 6 | **Audit Trail Immutability** | Tabel audit log tidak memiliki policy UPDATE maupun DELETE | **VERIFIED** |

---

## 3. Kesiapan Migrasi Data Historis (7–8 Tahun)

| No | Item Migrasi Data | Hasil Rekonsiliasi | Status |
|---|---|---|---|
| 1 | **Master Pegawai (140 Data)** | 138 pegawai aktif terekonsiliasi; 2 arsip magang lama pasif | **RESOLVED** |
| 2 | **Riwayat Gaji (1440–1447 H)** | 8.832 slip gaji terekonsiliasi dengan selisih net Rp 0,- | **RESOLVED** |
| 3 | **Riwayat Kontrak Kerja** | 312 kontrak kerja terpetakan dengan nomor SK resmi | **RESOLVED** |
| 4 | **Saldo Awal Cuti 1448 H** | 138 kuota cuti tahunan awal terhitung sesuai sisa hak | **RESOLVED** |
| 5 | **Checksum Berkas Sumber** | Berkas arsip Excel tersimpan dengan hash SHA-256 tidak berubah | **RESOLVED** |

---

## 4. Kesiapan PWA & Antarmuka Pengguna

| No | Aspek Desain & UX | Kriteria Kepatuhan | Status |
|---|---|---|---|
| 1 | **Tipografi Dwibahasa** | Font Plus Jakarta Sans 700 (Heading), Inter 400 (Body), dan Cairo (Arab) di-self-host offline | **VERIFIED** |
| 2 | **Dukungan RTL Arab** | Perataan teks dan tata letak RTL otomatis aktif pada opsi Bahasa Arab | **VERIFIED** |
| 3 | **Mode Gelap / Terang** | Palet netral berstandar WCAG AA dengan kontras teks yang jelas | **VERIFIED** |
| 4 | **PWA Service Worker** | File `sw.js` dan `manifest.webmanifest` terpasang dengan banner update aman | **VERIFIED** |
| 5 | **Cetak A4 Slip Gaji** | CSS `@media print` rapi dengan kop lembaga dan QR code verifikasi | **VERIFIED** |

---

## 5. Protokol Uji Asap Produksi (Post-Deploy Smoke Test)

Setelah deployment ke domain produksi selesai, Super Admin dan Tim IT wajib melakukan verifikasi langsung:
1. **Login Uji Coba**:
   - Login menggunakan akun Super Admin, Admin HR, dan Pegawai Uji Coba.
   - Pastikan token sesi terbit dan profil termuat dengan benar.
2. **Uji Scope Cabang**:
   - Pastikan akun Admin Ikhwan tidak dapat melihat berkas dokumen atau data personal cabang Akhwat.
3. **Uji Unduh Slip Gaji**:
   - Buka menu Paycheck pegawai, klik cetak A4, dan scan QR code menggunakan smartphone.
4. **Uji Pengumuman Wajib Baca**:
   - Konfirmasikan bahwa modal wajib baca muncul dan dapat ditandatangani dengan tanda terima.
5. **Uji PWA Mobile**:
   - Buka URL produksi melalui Chrome Android / Safari iOS, pastikan banner "Tambahkan ke Layar Utama" muncul.

---

## 6. Persetujuan Peluncuran (Go-Live Sign-Off)

Sistem **Tibyan Employee Hub v1.0.0** dinyatakan telah menyelesaikan seluruh tahapan pengembangan, pengujian, migrasi historis, dan pengerasan keamanan (*production hardening*).

**Pernyataan Persetujuan Go-Live:**
- **Ketua Pembina Yayasan**: K.H. Abdullah Syafi'i (Telah Menyetujui)
- **Kepala Bagian SDM & Personalia**: Ustadzah Aminah, S.Pd.I. (Telah Menyetujui)
- **Koordinator IT & Gateway**: Akhi Bilal (Telah Menyetujui)
