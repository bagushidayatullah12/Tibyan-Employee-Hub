# Panduan Migrasi Data — Tibyan Employee Hub

## Tujuan

Memindahkan data Excel konsisten selama 7–8 tahun menjadi data canonical yang bersih, dapat ditelusuri, dan tidak menghapus file sumber.

## Tahapan

1. Kumpulkan file dan buat checksum.
2. Simpan file asli sebagai immutable source.
3. Petakan kolom ke template resmi.
4. Normalisasi nama, NIK/NIP, tanggal, status, jabatan, divisi, unit, dan periode Hijriah.
5. Deduplikasi berdasarkan employee code/NIK; nama hanya fallback.
6. Buat employee ID baru dan mapping legacy ID.
7. Dry-run ke staging.
8. Tinjau error, warning, unresolved mapping, dan duplikasi.
9. Import batch dengan audit.
10. Reconcile jumlah baris dan nominal.
11. Freeze hasil import dan buat laporan.

## Urutan import

Institutions → divisions/units/positions → employees → assignments/managers → contracts → leave types/balances → fingerprint mappings → payroll periods/rows → attendance → leave history → performance → document metadata/files.

## Aturan kualitas

Nama disimpan dalam bentuk canonical tanpa menghilangkan nama asli sumber. Tanggal disimpan ISO. Status memakai enum yang disepakati. Nama pegawai yang sama wajib dikonfirmasi manual. Data sensitif tidak boleh dicetak di log error. File dokumen diperiksa ukuran maksimal 5 MB dan MIME.

## Template minimum

Setiap template memiliki `source_file`, `source_row`, `legacy_id`, `employee_code`, `full_name`, `institution`, dan `import_batch_id`. Import harus memiliki mode `dry_run=true` dan tidak boleh publish sebagian tanpa laporan.

## Rekonsiliasi

Bandingkan jumlah pegawai aktif, total record per tahun, total gross/deduction/net payroll, saldo cuti, dan jumlah dokumen dengan workbook sumber. Semua selisih diberi owner dan status penyelesaian.
