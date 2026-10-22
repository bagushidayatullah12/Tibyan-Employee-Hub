# Rollback dan Forward-Fix Plan — Tibyan Employee Hub

Dokumen ini memuat prosedur kontinjensi dan rencana penanganan insiden produksi untuk menjamin kelangsungan operasional Yayasan Ponpes At Tibyan tanpa risiko kehilangan data (*zero data loss*).

---

## 1. Prinsip Utama Penanganan Masalah

1. **Prioritaskan Forward-Fix untuk Database**: Jangan melakukan rollback destruktif (*blind rollback*) pada skema database yang telah menampung transaksi pengguna aktif. Gunakan skrip kompensasi *forward-fix*.
2. **Atomic Rollback untuk Frontend**: Frontend di Vercel menggunakan deployment *immutable*. Rollback dapat dilakukan secara instan ke deployment sebelumnya melalui satu klik.
3. **Pertahankan Antrean Outbox Gateway**: Jika gateway Solution P208 mengalami kendala, buffer SQLite lokal pada komputer cabang tidak boleh dihapus agar data tap kartu presensi tidak hilang.
4. **Audit Immutability**: Jangan pernah menghapus riwayat audit untuk "membersihkan" jejak kegagalan atau insiden.

---

## 2. Matriks Penanganan Insiden & Prosedur Rollback

### Skenario A: Kegagalan Frontend / Bug UI Kritis Pasca Rilis
- **Gejala**: Tampilan blank (*white screen*), error JavaScript tak tertangani pada rute kritis (misal slip gaji atau cuti).
- **Tindakan**:
  1. Buka dashboard Vercel Project `tibyan-employee-hub`.
  2. Masuk ke tab **Deployments**.
  3. Pilih deployment stabil terakhir (versi v1.0.0-rc atau commit sebelumnya yang terverifikasi).
  4. Klik menu opsi (`...`) lalu pilih **Instant Rollback**.
  5. Verifikasi fungsionalitas melalui incognito browser dalam < 2 menit.
  6. Lakukan investigasi bug pada branch perbaikan (*hotfix*) lokal.

### Skenario B: Kendala Skema Database / Migrasi PostgreSQL
- **Gejala**: Query error 500 karena kolom/tipe data tidak sesuai atau RLS policy memblokir akses sah.
- **Tindakan**:
  1. Jangan jalankan perintah `DROP TABLE` atau `ROLLBACK` yang menghapus data operasional.
  2. Identifikasi file migrasi penyebab masalah.
  3. Siapkan file migrasi kompensasi baru dengan nomor urut berikutnya, contoh: `20261022000013_fix_rls_policy.sql`.
  4. Uji migrasi kompensasi pada environment staging terlebih dahulu.
  5. Terapkan migrasi kompensasi ke database produksi.
  6. Catat tindakan perbaikan pada log insiden.

### Skenario C: Gangguan Sinkronisasi Gateway Solution P208
- **Gejala**: Presensi tidak masuk ke server, status gateway menunjukkan offline atau failed.
- **Tindakan**:
  1. Periksa status fisik mesin Solution P208 di LAN cabang Ikhwan/Akhwat (pastikan IP statis dan kabel LAN terhubung).
  2. Periksa log gateway lokal pada `C:\ProgramData\TibyanGateway\logs\gateway.log`.
  3. Konfirmasikan bahwa SQLite outbox lokal menampung event tap presensi secara aman (`quarantine_events.db`).
  4. Jika diperlukan restart service gateway:
     ```powershell
     Restart-Service -Name "TibyanP208Gateway"
     ```
  5. Gateway akan secara otomatis melakukan *drain* antrean outbox dengan *exponential backoff* dan idempotency key tanpa duplikasi data.

### Skenario D: Kesalahan Nominal pada Paycheck yang Telah Terbit (*Locked*)
- **Gejala**: Komponen tunjangan atau potongan pada rekap gaji salah hitung setelah status *locked*.
- **Tindakan**:
  1. DILARANG melakukan manipulasi langsung (`UPDATE/DELETE`) via SQL editor ke tabel `public.paychecks`.
  2. Buka modul **Payroll Hijriah** dengan akun Admin Payroll / Super Admin.
  3. Klik tombol **Batalkan Slip Gaji (Cancel Paycheck)** pada slip yang bermasalah.
  4. Masukkan alasan pembatalan resmi (alasan wajib diisi dan dicatat pada audit log).
  5. Terbitkan slip gaji koreksi (*reissue paycheck*) dengan nomor batch baru.

---

## 3. Rencana Pemulihan Bencana (*Disaster Recovery Plan*)

- **Frekuensi Backup**:
  - Backup otomatis harian oleh Supabase pada pukul 02:00 WIB (disimpan terenkripsi di multi-zone).
  - Snapshot mingguan mandiri disimpan pada penyimpanan arsip dingin (*cold storage*) terenkripsi AES-256.
- **Target RPO & RTO**:
  - **RPO (Recovery Point Objective)**: Maksimal 24 jam untuk transaksi historis; presensi harian dilindungi buffer outbox lokal cabang hingga 7 hari offline.
  - **RTO (Recovery Time Objective)**: Maksimal 30 menit untuk pemulihan point-in-time database Supabase.
- **Uji Coba Pemulihan (Drill Test)**:
  - Dilakukan secara berkala setiap 3 bulan pada environment staging untuk memvalidasi integritas berkas backup.
