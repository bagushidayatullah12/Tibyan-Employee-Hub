# Katalog Notifikasi dan Laporan

## Kanal MVP

MVP menggunakan notifikasi dalam aplikasi dan push notification PWA. Email/WhatsApp disiapkan sebagai adapter fase berikutnya, bukan dependency wajib.

## Event notifikasi

| Event | Penerima | Prioritas |
|---|---|---|
| leave.submitted | Kepala Unit/Admin HR | Tinggi |
| leave.approved/rejected | Pegawai | Tinggi |
| document.expiring | Pemilik/Admin HR | Sedang |
| contract.expiring | Pegawai/HR/atasan | Tinggi |
| paycheck.published | Pegawai | Tinggi |
| performance.released | Pegawai | Sedang |
| fingerprint.sync_failed | Admin HR/teknisi | Tinggi |
| announcement.published | Target scope | Sedang |
| recruitment.new_application | HR/Kepala Divisi | Sedang |
| approval.delegated | Approver pengganti | Sedang |

Semua notification memiliki entity reference, deduplication key, read_at, delivery status, dan retry.

## Katalog laporan

1. Pegawai: daftar, scope, status, data/dokumen kurang, kontrak, mutasi.
2. Presensi: harian/bulanan, terlambat, pulang cepat, absent, izin, sakit, cuti, dinas, lembur, missing pair, raw device, sync failure.
3. Cuti: pending, approved, rejected, history, balance, per unit/cabang.
4. Payroll: period Hijriah, gross, deductions, net, issued/cancelled/reissued, per scope.
5. Kinerja: cycle, score/grade, completion, objection, distribusi scope.
6. Rekrutmen: posting, applications, pipeline, source, conversion.

Semua laporan mendukung PDF, Excel, CSV, dan print. Filter dan hasil report harus menerapkan scope RLS yang sama. Data sensitif pada export diberi warning dan audit.
