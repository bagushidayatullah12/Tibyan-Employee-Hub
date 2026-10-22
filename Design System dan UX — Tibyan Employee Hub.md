# Design System dan UX — Tibyan Employee Hub

## 1. Arah Desain

Tibyan Employee Hub menggunakan gaya **modern, profesional, dan neumorphism yang terkontrol**. Neumorphism dipakai untuk kartu, surface, dan kontrol sekunder; bukan untuk semua elemen, karena keterbacaan dan aksesibilitas lebih penting daripada efek dekoratif.

Aplikasi mendukung desktop, laptop, tablet, Android, dan iPhone. Admin memakai desktop-first dashboard; pegawai memakai mobile-first task flow.

## 2. Identitas Visual

- Nama: Tibyan Employee Hub.
- Font Latin: Plus Jakarta Sans.
- Font Arab: Cairo.
- Bahasa: Indonesia dan Arab.
- Tidak ada perbedaan warna wajib antara Ikhwan dan Akhwat.
- Logo yayasan dan logo Ponpes At Tibyan dipakai pada login, header, dokumen, paycheck, dan print A4.

Palet awal yang dapat disesuaikan setelah logo resmi tersedia:

```text
Primary:      #1F6F5B / hijau teal profesional
Primary dark: #155044
Surface:      #F3F6F5
Background:   #E9EFED
Text:         #17211E
Muted:        #66736E
Success:      #2E8B57
Warning:      #C48619
Danger:       #B64747
Info:         #3977A8
```

Warna harus memiliki kontras WCAG AA. Status tidak boleh hanya dibedakan dengan warna; gunakan label/icon.

## 3. Layout

### Desktop admin
- Sidebar kiri collapsible.
- Topbar berisi breadcrumb, pencarian global, bahasa, dark mode, notifikasi, avatar.
- Konten max-width adaptif dengan filter bar dan action utama.
- Dashboard berupa grid KPI, chart, table, alert.

### Mobile pegawai
- Header ringkas dengan halaman dan notifikasi.
- Bottom navigation: Beranda, Pengajuan, Paycheck, Pengumuman, Profil.
- Form satu kolom, sticky submit button.
- Tabel kompleks berubah menjadi card/list.
- Filter dibuka dalam bottom sheet.

### RTL Arab
- `dir="rtl"` pada root ketika bahasa Arab.
- Sidebar, breadcrumb, icon directional, tabel, dan alignment dibalik secara benar.
- Angka dan kode tetap dapat dibaca LTR bila diperlukan.

## 4. Komponen

Komponen wajib reusable:

- AppShell, AdminShell, EmployeeShell, PublicRecruitmentShell.
- ProtectedRoute dan ScopeGuard.
- StatCard, DataTable, MobileCardList.
- SearchFilterBar, DateRangePicker, HijriPeriodPicker.
- StatusBadge, ApprovalStepper, Timeline, EmptyState, ErrorState.
- FileUploader dengan ukuran 5 MB dan allowed types.
- DocumentVerificationPanel.
- ContractExpiryCard.
- PayrollImportWizard.
- PaycheckViewer dan A4PrintTemplate.
- LeaveRequestForm, LeaveBalanceCard, ApprovalInbox.
- AttendanceSyncStatus, FingerprintEventLog, MappingTable.
- PerformanceReviewForm, ScoreInput, ObjectionThread.
- JobPostingCard, ApplicationPipeline.
- AnnouncementComposer, ReadReceipt.
- NotificationCenter.

## 5. Navigasi

Menu Super Admin/Pembina: Dashboard, Organisasi, Pegawai, Dokumen, Kontrak, Cuti, Presensi, Payroll, Kinerja, Rekrutmen, Pengumuman, Laporan, Audit, Pengaturan.

Menu Admin HR: Dashboard HR, Pegawai, Struktur, Dokumen, Kontrak, Cuti, Presensi, Kinerja, Rekrutmen, Pengumuman, Laporan.

Menu Admin Payroll: Dashboard Payroll, Import, Validasi, Periode Hijriah, Paycheck, Riwayat, Laporan.

Menu Kepala Divisi/Unit: Dashboard, Pegawai Scope, Approval, Presensi, Kinerja, Pengumuman.

Menu Pegawai: Beranda, Profil, Dokumen, Kontrak, Ajukan Izin/Cuti, Riwayat, Paycheck, Kinerja, Pengumuman, Pengaturan.

## 6. Pola Interaksi Kritis

### Import payroll
1. Pilih periode Hijriah.
2. Upload file.
3. Cocokkan kolom.
4. Resolusi nama pegawai.
5. Preview valid/warning/error.
6. Dry-run.
7. Confirm import.
8. Review dan publish.
9. Lock snapshot.

### Pengajuan cuti
Form menampilkan saldo, tanggal, durasi, tipe, alasan, lampiran bersyarat, approver chain, dan status. Setelah submit, tampilkan timeline dan tombol batalkan jika masih pending.

### Dokumen
Card menampilkan kategori, status, expiry, versi, tombol upload/re-upload, dan riwayat verifikasi. Dokumen sensitif menampilkan blur/permission gate.

### Presensi gateway
Dashboard menampilkan heartbeat, last sync, events received, queue pending, failures, device mapping, dan konektivitas per cabang.

### Paycheck
Tampilkan periode Hijriah, nomor, status lock, pendapatan, potongan, bersih, rincian, QR verifikasi, tombol PDF/print.

## 7. States dan Feedback

Setiap halaman wajib memiliki loading skeleton, empty state yang menjelaskan tindakan berikutnya, error state dengan retry, success toast, confirmation modal untuk aksi irreversibel, dan unsaved changes guard.

Status approval menggunakan stepper. Status dokumen, payroll, dan fingerprint memakai label teks + icon. Jangan menggunakan toast sebagai satu-satunya feedback untuk aksi penting.

## 8. Form dan Aksesibilitas

- Label selalu terlihat.
- Error berada dekat field dan dirangkum di atas form.
- Keyboard navigation dan focus visible.
- Touch target minimum 44 px.
- Dialog dapat ditutup dengan Escape.
- Konfirmasi untuk publish, lock, cancel, delete, reissue.
- Date/time lokal Asia/Jakarta; periode payroll Hijriah ditampilkan bersama rentang Masehi bila tersedia.

## 9. Dark Mode

Gunakan semantic tokens, bukan hard-coded color. Surface neumorphic dark harus memiliki elevation halus dan kontras teks memadai. User dapat memilih light/dark/system; pilihan disimpan lokal dan profil.

## 10. Print A4

Template paycheck/report:
- A4 portrait atau landscape sesuai laporan.
- Header logo, yayasan, cabang, judul, periode.
- Footer nomor halaman, waktu cetak, confidentiality notice.
- Sembunyikan navigasi dan action saat print.
- Pastikan tabel tidak terpotong antar halaman.

## 11. Responsif

Breakpoints minimum: mobile <640, tablet 640–1024, desktop >1024. Dashboard kompleks memiliki horizontal scroll terkontrol atau card alternative. Jangan memaksa tabel payroll penuh pada layar mobile.

## 12. Prinsip Copywriting

Gunakan Bahasa Indonesia yang jelas, formal, dan ramah. Istilah Arab hanya dipakai bila memang lazim/diterjemahkan di locale Arab. Pesan error menjelaskan masalah dan tindakan. Jangan tampilkan detail keamanan atau stack trace kepada pengguna.

## 13. Artefak Visual yang Wajib Dibangun Coding Agent

- Login bilingual.
- Dashboard per role.
- Employee directory dan detail profile.
- Organization tree.
- Document center.
- Contract timeline.
- Leave request + approval inbox.
- Payroll import wizard + paycheck.
- Fingerprint sync monitor.
- Performance review.
- Public recruitment.
- Announcement/notification center.
- Report filters dan A4 preview.

## 14. Kualitas Neumorphism

Gunakan shadow/elevation ringan, border halus, dan surface hierarchy. Primary CTA tetap solid/high contrast, bukan tombol timbul yang sulit dibaca. Hindari efek berlebihan, terutama pada tabel, form input, dan status.


## 15. Hubungan dengan Dokumen Produk dan Teknis

State, status, scope, dan field yang tampil pada UI harus mengikuti `docs/Data Dictionary.md`, `docs/Matriks Hak Akses.md`, dan `docs/Kontrak API.md`. Desain monitoring fingerprint mengikuti `docs/Spesifikasi Gateway Solution P208.md`; form import mengikuti `docs/Panduan Migrasi Data.md`; komponen error, loading, dan acceptance test mengikuti `docs/Test Plan.md`.
