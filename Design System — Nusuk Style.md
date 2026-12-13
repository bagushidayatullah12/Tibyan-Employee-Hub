# Design System & Panduan UI/UX — Tibyan Employee Hub (Nusuk Style)

> **Status:** Rujukan Desain Aktif Resmi (Production Baseline)  
> **Aplikasi:** Tibyan Employee Hub — PWA HRM/HRIS Ponpes At Tibyan  
> **Tema Desain:** Islamic Contemporary Warm-Stone (`--nx-*`)  
> **Pembaruan:** Fase 6 — Komprehensif Redesign 2026

---

## 1. Filosofi & Karakter Visual

Antarmuka **Tibyan Employee Hub** dirancang dengan pendekatan **Islamic Contemporary Elegance & Calm Productivity**:
- **Batu Hangat (Warm Stone):** Kanvas lembut bernuansa batu alam hangat yang tenang, bersih, dan tidak menyilaukan mata pengguna selama berjam-jam bekerja.
- **Datar, Bersih, dan Presisi:** Mengeliminasi seluruh bayangan berat, efek timbul-tenggelam (*dual shadow* dan *inset shadow* neumorphism), serta efek buram kaca (*backdrop-blur*). Seluruh pemisah kedalaman menggunakan garis batas rambut (*hairline*) ultra-halus dan kontras bidang warna.
- **Tipografi sebagai Struktur:** Hierarki visual dipandu oleh bobot tipografi yang proporsional (*Plus Jakarta Sans* bobot `700` untuk Heading, *Inter* bobot `400` untuk Body dan data numerik, serta *Cairo* untuk Arab). Seluruh data numerik, nominal rupiah, metrik, dan tanggal wajib menggunakan `nx-tabular` (*tabular-nums*) berbobot $\ge 500$.
- **Responsif & Multi-Platform:** Pengalaman *mobile-first* intuitif untuk pegawai lapangan/guru/musyrif, dan *desktop-first* informatif untuk pimpinan dan admin yayasan.

---

## 2. Arsitektur Token Desain (`--nx-*`)

Sistem token didefinisikan dalam [src/index.css](file:///d:/Tibyan%20Employee%20Hub/src/index.css) dan dipetakan secara harmonis ke Tailwind CSS:

### 2.1 Palet Warna Utama (Light Mode & Dark Mode)
| Token CSS | Nilai Light Mode | Nilai Dark Mode | Fungsi Penggunaan |
|---|---|---|---|
| `--nx-canvas` | `#F8F7F4` | `#121413` | Kanvas latar belakang utama aplikasi (Warm Alabaster) |
| `--nx-surface` | `#FFFFFF` | `#1A1D1B` | Permukaan kartu utama, modal, dan sidebar |
| `--nx-surface-soft` | `#F3F1EC` | `#222624` | Permukaan kartu interaktif sekunder / bertingkat |
| `--nx-surface-pressed` | `#EAE6DE` | `#161817` | Permukaan tekan lembut / track slider / area netral |
| `--nx-field` | `#F3F1EC` | `#1C1F1D` | Bidang isian formulir, input pencarian, dropdown, blok info profil |
| `--nx-brand` | `#064E3B` | `#059669` | Identitas brand utama (Deep Emerald) |
| `--nx-gold` | `#C5A265` | `#D4AF37` | Aksen kehormatan / kilau kartu identitas & loading arc |
| `--nx-gold-2` | `#E0C07A` | `#E5C568` | Titik ujung busur kemajuan (*ProgressArc dot*) |
| `--nx-ink` | `#0A0A0A` | `#F4F4F4` | Teks monokrom pekat & tombol primer berbobot tegas |
| `--nx-on-ink` | `#FFFFFF` | `#0A0A0A` | Teks kontras di atas elemen ink |
| `--nx-text` | `#181A17` | `#F1F3F1` | Teks utama body dan label data |
| `--nx-text-2` | `#55534E` | `#9DA39E` | Teks sekunder, deskripsi, subtitle |
| `--nx-text-3` | `#65625B` | `#6E736F` | Teks tersier, placeholder, caption |
| `--nx-hairline` | `rgba(18,16,12,0.065)` | `rgba(255,255,255,0.08)` | Garis batas pemisah halus hangat antar komponen |
| `--nx-hairline-strong`| `rgba(18,16,12,0.14)` | `rgba(255,255,255,0.16)` | Garis batas tegas untuk kartu finansial, audit, modal |
| `--nx-wash-gold` | Champagne-sand soft top glow | Dark bronze soft wash | Sapuan atmosferik lembut bagian atas halaman & profil |
| `--nx-id-card-sheen` | Radial pearl-champagne sheen | Dark warm gold sheen | Efek kilau kartu identitas digital `.nx-id-card` (tanpa QR) |

### 2.2 Warna Status & Feedback
- **Sukses / Aktif:** `--nx-success` (`#15803D` / `#22C55E`)
- **Peringatan / Menunggu:** `--nx-warning` (`#B45309` / `#F59E0B`)
- **Bahaya / Ditolak:** `--nx-danger` (`#B91C1C` / `#EF4444`)
- **Informasi / Netral:** `--nx-info` (`#0369A1` / `#0EA5E9`)

### 2.3 Skala Radius Sudut (*Corner Radius*)
- `--nx-r-sm`: `8px` — Tag kecil, badge ringkas
- `--nx-r-md`: `12px` — Item daftar, tombol filter kecil
- `--nx-r-lg`: `16px` — Input form, kartu ringkasan KPI
- `--nx-r-xl`: `20px` — Kartu standar, grup modul
- `--nx-r-2xl`: `24px` — Panel modal desktop, sheet sudut atas
- `--nx-r-3xl`: `28px` — Sudut atas modal mobile / bottom sheet
- `--nx-r-pill`: `9999px` — Tombol utama, filter tab, search bar pil

### 2.4 Ambience & Bayangan
- **Menu & Floating Dialog:** `[box-shadow:var(--nx-shadow-menu)]` (`0 12px 36px -4px rgba(0,0,0,0.12)`)
- **Bottom Navigation Bar:** `[box-shadow:var(--nx-shadow-float)]` (`0 -4px 20px rgba(0,0,0,0.04)`)
- **Seluruh Elemen Lain:** `box-shadow: none !important;`

---

## 3. Komponen Inti & Pola Interaksi

### 3.1 Tombol (Button)
- Menggunakan bentuk kapsul/pil (`rounded-full`) dengan padding proporsional.
- **Efek Sentuh Mendelep (*Spring Tap*):** Setiap tombol memiliki feedback taktil lembut saat ditekan:
  ```css
  active:scale-[0.98] transition-transform duration-100 ease-out
  ```
- **Hierarki:**
  1. *Primary Button:* Latar `--nx-brand` atau `--nx-ink` solid, teks putih/on-ink, tanpa bayangan ganda.
  2. *Secondary Button:* Latar `--nx-surface-raised`, border `--nx-hairline-strong`, hover ke `--nx-surface-sunken`.
  3. *Ghost Button:* Latar transparan, hover ke `bg-black/5 dark:bg-white/5`.

### 3.2 Bidang Formulir & Pencarian (Input & Select)
- Input menggunakan latar `--nx-field`, sudut `rounded-full` (atau `rounded-xl` untuk textarea).
- Garis batas halus `--nx-hairline-strong`, fokus tegas dengan outline `--nx-focus` 2px tanpa efek cahaya (*glow*).
- **Tracked Search Box:** Menggunakan kelas `.neuo-search-input` yang secara otomatis terhubung ke token flat-pill batu hangat, memenuhi kompatibilitas pengujian regression `fullNeumorphicSearchBoxes.test.tsx`.

### 3.3 Dialog, Modal & Empty State (`ModalPortal`, `NativeModal`, `EmptyState`)
- **Overlay:** Latar belakang solid hitam transparan `bg-black/45` dengan animasi fadeIn lembut (tanpa `backdrop-blur`).
- **Panel Mobile:** Bottom sheet menyembul dari bawah (`items-end sm:items-center`), sudut atas `rounded-t-[28px]` / `rounded-t-[32px]`, scroll mandiri `overflow-y-auto`.
- **Medali Ikon Modal (`.nx-sheet-icon-medallion`):** Ikon status modal ditampilkan di tengah dalam medali lingkaran warm-stone (`64×64px`, `bg-[var(--nx-field)]`, border `--nx-hairline`) dengan ikon berketebalan garis halus (`stroke-[1.6]`).
- **Empty State Tenang (`EmptyState` & `DashboardEmptyState`):** Lingkaran warm-stone dengan garis putus-putus halus (`border-dashed border-[var(--nx-hairline-strong)]`), judul tegas, dan subjudul lembut.
- **Panel Desktop:** Dialog di tengah layar, sudut `rounded-[24px]`, border `--nx-hairline-strong`, dan elevasi `[box-shadow:var(--nx-shadow-menu)]`.
- **Kebersihan Timer:** Setiap modal yang memiliki animasi/tunda penutupan wajib membersihkan timer dengan `useRef` saat unmount untuk mencegah kebocoran memori.

### 3.4 Navigasi Bawah Pegawai (Employee Mobile Bottom Nav)
- Latar putih penuh / `--nx-surface` dengan border atas `--nx-hairline`.
- 5 item navigasi simetris: **Home**, **Izin/Cuti**, **Gaji**, **Profil**, dan **Menu**.
- **Indikator Aktif Heksagon Emas:** Item aktif dilingkupi bentuk heksagon geometris emas 40×40 (`--nx-gold`) dengan ikon berwarna ink pekat untuk kontras aksesibilitas tinggi $\ge 9:1$.

### 3.5 Dashboard Hero Banner Terpadu & Widget Jadwal Sholat / Hijriyah (`HeroHeader` & `PrayerScheduleModal`)
- **Seragam di Seluruh 8 Portal Peran:** Digunakan secara konsisten pada Portal **Pegawai (`employee`)**, **Super Admin (`super_admin`)**, **Pembina Yayasan (`pembina`)**, **Admin HR (`hr`)**, **Admin Payroll (`payroll`)**, **Pimpinan & Kepala Divisi (`leader`)**, **Kepala Unit (`unit`)**, dan **Rekruter (`recruiter`)**.
- **Estetika `.nx-hero`:** Banner zamrud gelap dengan pola geometris bintang halus dan sudut melengkung (`rounded-[32px]` pada desktop, `rounded-b-[32px]` pada mobile beranda pegawai, serta `rounded-[28px]` pada mobile portal admin).
- **Dynamic Island / Safe-Area Clearance:** Menyediakan `padding-top: calc(var(--safe-top) + 12px)` dan menggunakan `IntersectionObserver` untuk memunculkan *compact sticky header bar* saat halaman digulir ke bawah tanpa animasi tinggi (*zero layout thrashing*).
- **Penanda Tanggal Hijriyah & Waktu Sholat Berjalan:**
  - Menampilkan tanggal Hijriyah (`hero-hijri-badge`) di samping nama cabang berdasarkan konversi kalender Islam tabular deterministik (`src/utils/prayerTimes.ts`).
  - Menampilkan waktu sholat berikutnya beserta hitung mundur (`hero-prayer-widget`) untuk koordinat Pondok Pesantren At Tibyan (Deli Serdang / Medan, WIB).
- **Busur Setengah Lingkaran Ganda (`ProgressArc`):**
  - Mendukung mode **Indikator Portal / Kelengkapan Profil** (`%`) dan mode **Busur Waktu Sholat** (menampilkan lencana Ka'bah di puncak atas, jam sholat berikutnya di tengah busur, dan sisa waktu hitung mundur di atasnya).
- **Modal Jadwal Sholat 5 Waktu + Syuruq & Kompas Kiblat (`PrayerScheduleModal`):**
  - Bagian atas berlatar pendar emas hangat (`nx-wash-gold-strong`) dengan **Gauge Kompas Kiblat Radial** (`293° BBL`, `6.666 km ke Ka'bah`, `27 m di atas permukaan laut`) dan penanggalan ganda Masehi + Hijriyah.
  - Waktu sholat berikutnya dibungkus dalam **kapsul pil putih bersih melayang lembut** (`bg-[var(--nx-surface)] rounded-full border border-[var(--nx-hairline)] shadow-[0_6px_20px_rgba(18,16,12,0.06)]`) dengan tombol pengingat suara (`Volume2`/`VolumeX`, `stroke-[1.6]`), disertai akordeon **Waktu Sunnah Pondok** (`Qiyamul Lail`, `Imsak`, `Dhuha`).

---

## 4. Standar Dukungan Multibahasa & RTL

- **Arah Pembacaan Logis:** Seluruh komponen wajib menggunakan utilitas logis Tailwind:
  - `start-*` / `end-*` (menggantikan `left-*` / `right-*`).
  - `ps-*` / `pe-*` (menggantikan `pl-*` / `pr-*`).
  - `ms-*` / `me-*` (menggantikan `ml-*` / `mr-*`).
  - `text-start` / `text-end` (menggantikan `text-left` / `text-right`).
- **Pembalikan Ikon:** Ikon penunjuk arah seperti tanda panah navigasi wajib menyertakan kelas `rtl:rotate-180`.

---

## 5. Standar Modul Keuangan & Audit

Halaman **Penggajian (Payroll)**, **Audit Trail**, dan **Laporan Resmi (Reports)** mematuhi aturan integritas data:
1. Permukaan solid murni `bg-[var(--nx-surface)]` dan border `border-[var(--nx-hairline-strong)]` tanpa dekorasi gradient atau wash.
2. Seluruh nominal angka mata uang dan kuota absensi/cuti diformat menggunakan `nx-tabular` agar kolom tetap lurus dan mudah diaudit.
3. Mendukung pencetakan resmi format A4 (`print:hidden`, `print:block`, `print:text-black`, `print:border-none`).

---

## 6. Aturan Larangan Keras (Zero Tolerance)

Dalam pengembangan berkelanjutan, dilarang keras menambahkan:
1. Efek timbul atau cekung Neumorphism (`box-shadow: inset ...`, dual shadow top-left terang dan bottom-right gelap).
2. Kode warna kanvas lama `#E6EBE6`.
3. Filter pengaburan latar belakang `backdrop-blur-*`.
4. Bobot font ekstrem `font-black` (900).
5. Nama brand inspirasi visual ("Nusuk") di dalam teks antarmuka atau kode UI produksi (hanya digunakan sebagai nama dokumen spesifikasi).
6. Perbedaan atau kesenjangan fitur antara versi Web PWA dan file instalasi Android APK (`Tibyan-Employee-Hub.apk`).
