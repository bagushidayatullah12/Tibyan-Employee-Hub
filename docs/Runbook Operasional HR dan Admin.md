# Runbook Operasional HR dan Admin

## Onboarding pegawai

Buat/import profil, tetapkan cabang/unit/jabatan/atasan, buat role, verifikasi dokumen, buat kontrak, daftarkan mapping fingerprint, tetapkan kuota cuti, lalu kirim instruksi login.

## Perubahan pegawai

Jangan overwrite riwayat. Buat perubahan efektif dengan tanggal, alasan, approver, dan dokumen pendukung. Pastikan assignment lama ditutup dan assignment baru aktif.

## Cuti

Periksa saldo dan lampiran. Workflow bergerak sesuai rule. Reject wajib beralasan. Jika approver berhalangan, gunakan delegation dengan periode. Jangan mengubah status langsung di database.

## Payroll

Buat periode Hijriah, upload file, selesaikan mapping/error, lakukan dry-run, review total, publish, verifikasi sample paycheck, lalu lock. Koreksi memakai cancel/reissue dan alasan.

## Dokumen/kontrak

Tinjau queue verifikasi mingguan. Pantau expiry 3/2/1 bulan untuk kontrak dan interval konfigurasi dokumen. Akses dokumen sensitif hanya untuk role berwenang.

## Fingerprint

Periksa heartbeat kedua gateway setiap hari kerja, last sync, unknown ID, pending queue, dan failed events. Bila internet cabang putus, jangan menghapus outbox; setelah pulih validasi jumlah event dan duplicate handling.

## Audit

Audit log tidak diedit/dihapus. Untuk koreksi, lakukan transaksi baru yang merujuk record sebelumnya dan mencatat alasan.
