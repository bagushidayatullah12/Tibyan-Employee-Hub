# Design System dan UX — Tibyan Employee Hub

> [!WARNING]
> **STATUS: ARSIP / RIWAYAT SEJARAH**
> Dokumen ini dipertahankan hanya sebagai arsip riwayat desain lama (Glassmorphism & Neumorphism). Rujukan implementasi aktif resmi saat ini adalah **[Design System — Nusuk Style.md](file:///d:/Tibyan%20Employee%20Hub/Design%20System%20%E2%80%94%20Nusuk%20Style.md)** berbasis token batu hangat (`--nx-*`).

## 1. Arah Desain (Arsip)

Tibyan Employee Hub menggunakan gaya **modern, profesional, elegan, dan mewah dengan Glassmorphism yang terkontrol**. Glassmorphism dipakai untuk surface utama, card, sidebar, topbar, modal, filter panel, dan bottom navigation; bukan untuk semua elemen.

Prinsip utama:

- Premium tetapi tetap tenang dan profesional.
- Transparansi dan blur digunakan secara terkontrol.
- Data HR, payroll, audit, dan dokumen tetap menjadi prioritas keterbacaan.
- CTA utama tetap solid dan memiliki kontras tinggi.
- Tidak menggunakan efek neon, cyberpunk, atau dekorasi yang mengganggu pekerjaan administratif.
- Business logic, permission, role, RLS, API, dan workflow tidak berubah karena migrasi visual.

Aplikasi mendukung desktop, laptop, tablet, Android, dan iPhone. Admin memakai desktop-first dashboard; pegawai memakai mobile-first task flow.

## 2. Identitas Visual

- Nama: Tibyan Employee Hub.
- Font Heading: Plus Jakarta Sans (700).
- Font Body & Numerik: Inter (400).
- Font Arab: Cairo.
- Bahasa: Indonesia dan Arab.
- Tidak ada perbedaan warna wajib antara Ikhwan dan Akhwat.
- Logo yayasan dan logo Ponpes At Tibyan dipakai pada login, header, dokumen, paycheck, dan print A4.

### 2.1 Palet brand

```text
Primary:      #1F6F5B / hijau teal profesional
Primary dark: #155044
Primary light:#2D8B73
Success:      #2E8B57
Warning:      #C48619
Danger:       #B64747
Info:         #3977A8
Text light:   #14231F
Text muted:   #5F726B
```

Warna status harus dipakai bersama label teks dan icon. Warna tidak boleh menjadi satu-satunya penanda status.

### 2.2 Glass token light mode

```css
:root {
  --app-bg: #EEF5F3;
  --app-bg-deep: #DCEBE7;
  --glass-fill: rgba(255, 255, 255, 0.62);
  --glass-fill-strong: rgba(255, 255, 255, 0.78);
  --glass-fill-soft: rgba(255, 255, 255, 0.42);
  --glass-border: rgba(255, 255, 255, 0.72);
  --glass-border-subtle: rgba(31, 111, 91, 0.14);
  --glass-shadow: 0 18px 50px rgba(31, 70, 61, 0.12);
  --glass-shadow-soft: 0 8px 28px rgba(31, 70, 61, 0.08);
  --glass-blur: 18px;
  --glass-blur-strong: 28px;
  --app-text: #14231F;
  --app-text-muted: #5F726B;
}
```

### 2.3 Glass token dark mode

```css
.dark {
  --app-bg: #0B1513;
  --app-bg-deep: #10231F;
  --glass-fill: rgba(21, 39, 35, 0.68);
  --glass-fill-strong: rgba(25, 49, 43, 0.82);
  --glass-fill-soft: rgba(21, 39, 35, 0.48);
  --glass-border: rgba(192, 231, 216, 0.14);
  --glass-border-subtle: rgba(192, 231, 216, 0.10);
  --glass-shadow: 0 20px 60px rgba(0, 0, 0, 0.32);
  --glass-shadow-soft: 0 8px 28px rgba(0, 0, 0, 0.24);
  --app-text: #E7F2ED;
  --app-text-muted: #9BB2A9;
}
```

Nilai token boleh disesuaikan setelah uji visual dan kontras, tetapi penggunaan harus tetap melalui semantic token, bukan warna hard-coded di setiap halaman.

## 3. Glass Layer dan Elevation

Gunakan hierarchy berikut:

| Layer | Pemakaian | Karakter |
|---|---|---|
| App background | Body dan area utama | Gradient lembut, bukan blur berat |
| Glass soft | Section dan panel sekunder | Transparansi lebih tinggi, shadow tipis |
| Glass card | KPI, card, list, summary | Border putih/transparan dan blur sedang |
| Glass elevated | Dropdown, popover, modal | Fill lebih solid, blur kuat, shadow lebih jelas |
| Solid action | CTA utama, tombol bahaya, status penting | Opaque, kontras tinggi |
| Print surface | Paycheck dan laporan | Putih solid, tanpa blur dan transparansi |

Class reusable yang menjadi target implementasi:

- `.glass-surface`
- `.glass-card`
- `.glass-card-elevated`
- `.glass-panel`
- `.glass-sidebar`
- `.glass-topbar`
- `.glass-modal`
- `.glass-input`
- `.glass-input-invalid`
- `.glass-chip`
- `.glass-divider`
- `.glass-overlay`

Glass card boleh memiliki hover elevation ringan, tetapi tidak boleh bergeser secara berlebihan atau mengganggu navigasi keyboard.

## 4. Layout

### 4.1 Desktop admin

- Sidebar kiri collapsible menggunakan `.glass-sidebar`.
- Topbar berisi breadcrumb, pencarian global, bahasa, dark mode, notifikasi, dan avatar menggunakan `.glass-topbar`.
- Konten max-width adaptif dengan filter bar dan action utama.
- Dashboard berupa grid KPI, chart, table, dan alert.
- Tabel padat menggunakan surface translucent ringan atau opaque agar data jelas.
- Jangan menerapkan blur pada setiap baris tabel.

### 4.2 Mobile pegawai

- Header ringkas dengan nama halaman dan notifikasi.
- Bottom navigation memakai glass layer dengan safe-area inset.
- Form satu kolom dengan sticky submit button.
- Tabel kompleks berubah menjadi card/list.
- Filter dibuka dalam bottom sheet atau modal elevated.
- Touch target minimum 44 px.

### 4.3 Background

Gunakan gradient yang sangat halus, misalnya kombinasi app background, app background deep, teal dengan opacity rendah, atau radial highlight. Jangan membuat background terlalu kontras sehingga glass card kehilangan hierarchy.

## 5. RTL Arab

- `dir="rtl"` pada root ketika bahasa Arab.
- Sidebar, breadcrumb, alignment, padding, dan icon directional dibalik secara benar.
- Icon non-directional tetap konsisten.
- Angka, NIK/NIP, nomor paycheck, kode pegawai, dan nomor dokumen tetap dapat dibaca LTR bila diperlukan.
- Glass border, modal alignment, dan bottom navigation harus diuji dalam RTL.

## 6. Komponen Reusable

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

Setiap komponen visual harus menggunakan semantic token dan reusable glass class. Hindari pengulangan kombinasi `bg-white`, `border-gray`, `shadow-sm`, dan `dark:bg-slate` jika dapat digantikan oleh token.

## 7. Navigasi Berdasarkan Role

Style glass tidak boleh mengubah permission. Menu tetap mengikuti role dan scope:

- Super Admin: Dashboard, Organisasi, Pegawai, Dokumen, Kontrak, Cuti, Presensi, Payroll, Kinerja, Rekrutmen, Pengumuman, Laporan, Audit, Pengaturan.
- Pembina Yayasan: Dashboard agregat, Organisasi, Pegawai sesuai policy, Cuti/approval, Laporan, Pengumuman.
- Admin HR: Dashboard HR, Pegawai, Struktur, Dokumen, Kontrak, Cuti, Presensi, Kinerja, Rekrutmen, Pengumuman, Laporan.
- Admin Payroll: Dashboard Payroll, Import, Validasi, Periode Hijriah, Paycheck, Riwayat, Laporan.
- Kepala Divisi/Unit: Dashboard scope, Pegawai scope, Approval, Presensi, Kinerja, Pengumuman.
- Pegawai: Beranda, Profil, Dokumen, Kontrak, Ajukan Izin/Cuti, Riwayat, Paycheck, Kinerja, Pengumuman, Pengaturan.

## 8. Pola Interaksi Kritis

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

Glass modal/wizard tidak boleh mengurangi kejelasan angka dan status validasi.

### Pengajuan cuti

Form menampilkan saldo, tanggal, durasi, tipe, alasan, lampiran bersyarat, approver chain, dan status. Setelah submit, tampilkan timeline dan tombol batalkan jika masih pending.

### Dokumen

Card menampilkan kategori, status, expiry, versi, tombol upload/re-upload, dan riwayat verifikasi. Dokumen sensitif menampilkan blur/permission gate pada isi dokumen, bukan blur dekoratif yang menghalangi metadata penting.

### Presensi gateway

Dashboard menampilkan heartbeat, last sync, events received, queue pending, failures, device mapping, dan konektivitas per cabang.

### Paycheck

Tampilkan periode Hijriah, nomor, status lock, pendapatan, potongan, bersih, rincian, QR verifikasi, tombol PDF/print. Gunakan surface opaque/translucent ringan agar angka finansial sangat terbaca.

## 9. States dan Feedback

Setiap halaman wajib memiliki:

- Loading skeleton.
- Empty state yang menjelaskan tindakan berikutnya.
- Error state dengan retry.
- Success toast.
- Confirmation modal untuk aksi irreversibel.
- Unsaved changes guard.
- Focus state yang terlihat.

Status approval menggunakan stepper. Status dokumen, payroll, dan fingerprint memakai label teks + icon. Jangan menggunakan toast sebagai satu-satunya feedback untuk aksi penting.

## 10. Form dan Aksesibilitas

- Label selalu terlihat.
- Error berada dekat field dan dirangkum di atas form.
- Keyboard navigation dan focus visible.
- Touch target minimum 44 px.
- Dialog dapat ditutup dengan Escape.
- Konfirmasi untuk publish, lock, cancel, delete, dan reissue.
- Date/time lokal Asia/Jakarta.
- Periode payroll Hijriah ditampilkan bersama rentang Masehi bila tersedia.
- Kontras teks normal minimal WCAG AA.
- Border/transparansi bukan satu-satunya pembeda komponen.
- Hormati `prefers-reduced-motion`.
- Sediakan fallback saat `backdrop-filter` tidak didukung.

## 11. Dark Mode dan Reduced Transparency

Gunakan semantic tokens, bukan hard-coded color. Dark glass harus memiliki fill yang cukup solid agar tidak menyatu dengan background. Hindari teks putih dengan opacity terlalu rendah.

Sediakan fallback untuk browser yang tidak mendukung `backdrop-filter`:

```css
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .glass-surface,
  .glass-card,
  .glass-modal,
  .glass-sidebar,
  .glass-topbar {
    background: var(--glass-fill-strong);
  }
}
```

Untuk user yang mengurangi motion/transparency, gunakan surface lebih opaque, transition minimum, dan tanpa transform hover yang tidak perlu.

## 12. Print A4

Glassmorphism tidak boleh tampil pada output print.

Template paycheck/report:

- A4 portrait atau landscape sesuai laporan.
- Header logo, yayasan, cabang, judul, periode.
- Footer nomor halaman, waktu cetak, confidentiality notice.
- Sembunyikan navigasi dan action saat print.
- Hapus `backdrop-filter`.
- Hapus transparansi dan shadow.
- Gunakan background putih solid dan border abu tipis.
- Pastikan tabel tidak terpotong antar halaman.

## 13. Responsif dan Performa

Breakpoints minimum: mobile <640, tablet 640–1024, desktop >1024.

- Dashboard kompleks memiliki horizontal scroll terkontrol atau card alternative.
- Jangan memaksa tabel payroll penuh pada layar mobile.
- Hindari terlalu banyak layer `backdrop-filter` bertumpuk.
- Terapkan blur pada container utama, bukan setiap child.
- Pastikan sticky topbar dan bottom navigation tidak patah karena overflow.
- Uji pada perangkat mobile kelas menengah.

## 14. Prinsip Copywriting

Gunakan Bahasa Indonesia yang jelas, formal, dan ramah. Istilah Arab hanya dipakai bila lazim atau diterjemahkan pada locale Arab. Pesan error menjelaskan masalah dan tindakan. Jangan tampilkan detail keamanan atau stack trace kepada pengguna.

## 15. Artefak Visual yang Wajib Dibangun Coding Agent

- Login bilingual dengan glass hero/form yang ringan.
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

## 16. Definition of Done Visual

Migrasi Glassmorphism dianggap selesai jika:

1. Tidak ada penggunaan aktif `neu-surface`, `neu-card`, atau `shadow-neu`.
2. Semua surface utama memakai semantic glass class atau opaque semantic surface yang tepat.
3. Light mode dan dark mode memiliki hierarchy yang jelas.
4. Glass tidak mengurangi keterbacaan data HR, payroll, audit, dan dokumen.
5. RTL Arab tidak rusak.
6. Mobile tidak mengalami overflow atau clipping.
7. Browser tanpa `backdrop-filter` tetap menampilkan UI layak.
8. Print A4 menggunakan surface putih solid.
9. Reduced motion/transparency dihormati.
10. Tidak ada perubahan terhadap auth, role, permission, RLS, business logic, atau API.
11. Typecheck, lint, test, dan build lulus.
12. PWA tidak menampilkan CSS lama setelah cache/service worker diperbarui.

## 17. Hubungan dengan Dokumen Produk dan Teknis

State, status, scope, dan field yang tampil pada UI harus mengikuti `docs/Data Dictionary — Tibyan Employee Hub.md`, `docs/Matriks Hak Akses — Tibyan Employee Hub.md`, dan `docs/Kontrak API — Tibyan Employee Hub.md`. Desain monitoring fingerprint mengikuti `docs/Spesifikasi Gateway Lokal — Solution P208.md`; form import mengikuti `docs/Panduan Migrasi Data — Tibyan Employee Hub.md`; komponen error, loading, dan acceptance test mengikuti `docs/Test Plan — Tibyan Employee Hub.md`.

Eksekusi perubahan visual dilakukan menggunakan [Prompt Glassmorphism.md](Prompt%20Glassmorphism.md). Dokumen ini adalah sumber kebenaran visual; prompt adalah instruksi pelaksanaan untuk coding agent.
