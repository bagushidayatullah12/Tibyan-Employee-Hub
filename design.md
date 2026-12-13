# Design System Full Neumorphism — Tibyan Employee Hub

> [!WARNING]
> **STATUS: ARSIP / RIWAYAT SEJARAH**
> Dokumen ini dipertahankan hanya sebagai arsip riwayat desain lama (Full Neumorphism & Soft UI). Rujukan implementasi aktif resmi saat ini adalah **[Design System — Nusuk Style.md](file:///d:/Tibyan%20Employee%20Hub/Design%20System%20%E2%80%94%20Nusuk%20Style.md)** berbasis token batu hangat (`--nx-*`).

> **Status Asli:** Spesifikasi redesign visual dan UX (Arsip)
> **Produk:** Tibyan Employee Hub — PWA HRM/HRIS Ponpes At Tibyan
> **Arah visual lama:** Full Neumorphism (digantikan Full Minimalism)
> **Target pengguna:** Pembina Yayasan, Super Admin, Admin HR, Admin Payroll, pimpinan, kepala divisi/unit, pegawai, dan pelamar publik
> **Bahasa:** Indonesia dan Arab dengan dukungan RTL
> **Platform:** Desktop admin, mobile-first employee, PWA standalone, print A4
> **Dokumen ini tidak mengubah:** business logic, route, role, permission, RLS, API contract, database, workflow approval, payroll lifecycle, atau integrasi Solution P208

---

## 1. Tujuan dan Definisi Arah Visual

Redesign ini mengubah karakter antarmuka Tibyan Employee Hub dari fondasi Glassmorphism/Fluent menjadi **Full Neumorphism**. Neumorphism di sini bukan sekadar menambahkan `box-shadow` ke seluruh elemen, melainkan sistem kedalaman yang konsisten: canvas menjadi satu bidang lembut, komponen terlihat seolah timbul dari atau tertekan ke dalam bidang tersebut, dan hierarki ditentukan oleh kombinasi kontras, elevasi, inset shadow, bentuk, spacing, serta affordance interaksi.

Aplikasi harus terasa seperti meja kerja digital yang rapi dan tenang untuk pekerjaan HR, bukan dashboard dekoratif. Data pegawai, status approval, angka payroll, tanggal kadaluarsa dokumen, audit event, dan status gateway P208 tetap menjadi fokus utama.

### 1.1 Karakter yang harus terasa

- **Soft tactile:** permukaan lembut dengan lekukan dan tonjolan yang dapat dipahami.
- **Calm professional:** warna slate/blue-gray Tibyan dipertahankan; tidak neon, tidak glossy berlebihan.
- **Structured:** layout administratif tetap tegas walaupun permukaannya soft.
- **Purposeful depth:** setiap shadow menjelaskan posisi atau state, bukan hiasan acak.
- **Accessible:** depth tidak boleh menjadi satu-satunya pembeda state; gunakan teks, icon, border, dan focus ring.
- **Responsive:** efek kedalaman menyesuaikan viewport dan touch; tidak membuat mobile terasa berat.
- **Resilient:** tetap terbaca tanpa `backdrop-filter`, pada dark mode, reduced transparency, print, dan koneksi lambat.

### 1.2 Yang bukan Full Neumorphism

Jangan membuat desain menjadi:

- kartu putih dengan shadow besar yang tidak memiliki hirarki;
- tombol dengan bevel ekstrem seperti perangkat skeuomorphic lama;
- semua elemen memakai radius 24–32 px;
- teks abu-abu pucat dengan kontras rendah;
- dashboard yang tampak seperti kumpulan tombol mainan;
- blur/transparency sebagai efek utama;
- shadow berwarna-warni, neon, glass highlight, gradient mengilap, atau glow;
- tabel payroll/dokumen yang sulit dipindai karena permukaan terlalu dekoratif.

---

## 2. Prinsip Dasar Redesign

### 2.1 Canvas sebagai satu material

Gunakan `--nm-canvas` sebagai material dasar. Surface utama harus terlihat menyatu dengan canvas, lalu dibedakan melalui elevasi, inset, border halus, dan kontras isi. Hindari kombinasi white card + shadow gelap yang terasa terpisah dari lingkungan.

### 2.2 Satu sumber cahaya

Tentukan sumber cahaya konseptual dari **kiri atas**. Semua raised shadow berada di kanan bawah dan highlight berada di kiri atas. Semua pressed/inset shadow menggunakan pasangan arah berlawanan. Jangan mencampur sumber cahaya antar-komponen.

Konvensi:

```text
light/highlight: kiri atas  → rgba(255,255,255,...)
dark/shadow:     kanan bawah → rgba(6,20,27,...)
```

Pada dark mode, highlight tidak boleh menjadi putih terang. Gunakan highlight berbasis warna permukaan terang dengan alpha rendah dan shadow hitam yang lebih dalam.

### 2.3 Elevasi menjawab posisi

- Canvas: bidang paling dasar.
- Inset well: area input, filter, search, dan selected control yang terasa masuk ke dalam.
- Raised surface: card, navigation item, KPI, action tile.
- Elevated surface: popover, dialog, menu, sheet.
- Solid data surface: tabel, nominal payroll, log, dan print content; boleh menggunakan depth ringan tetapi tidak memakai blur.

### 2.4 Pressed state membalik kedalaman

Button dan interactive surface harus berubah dari raised menjadi pressed/inset ketika aktif. Perubahan harus halus, singkat, dan tetap mempertahankan label serta focus-visible. Jangan mengandalkan `scale()` besar.

### 2.5 Konten di atas chrome

Efek neumorphic tidak boleh mengalahkan konten. Semakin sensitif dan numerik datanya, semakin kecil dekorasi depth-nya. Payroll dan audit memakai surface lebih solid, border lebih jelas, shadow lebih pendek.

### 2.6 Business logic tetap utuh

Redesign hanya boleh menyentuh presentation layer, reusable UI primitives, layout, theme token, responsive behavior, accessibility, dan metadata/icon branding. Jangan mengubah:

- route, lazy loading, `ProtectedRoute`, `ScopeGuard`, atau role navigation;
- resolver scope dan `institution_id`;
- Supabase query, RLS, Storage private bucket, service layer, atau API contract;
- status dan transisi payroll;
- workflow cuti/approval, delegation, atau audit trail;
- adapter/gateway Solution P208;
- acceptance test yang sudah ada.

---

## 3. Arah Brand dan Visual Language

### 3.1 Palet warna

Pertahankan karakter palette yang telah ada: `#06141B`, `#11212D`, `#253745`, `#4A5C6A`, `#9BA8AB`, `#CCD0CF`. Tambahkan semantic role khusus neumorphism. Jangan menulis nilai warna langsung di JSX atau class Tailwind jika token tersedia.

#### Light mode

```css
:root {
  color-scheme: light;
  --nm-canvas: #e7eded;
  --nm-canvas-deep: #d7dfdf;
  --nm-surface: #e7eded;
  --nm-surface-raised: #edf2f2;
  --nm-surface-solid: #f7f9f9;
  --nm-surface-pressed: #dfe7e7;
  --nm-highlight: rgba(255, 255, 255, 0.88);
  --nm-highlight-soft: rgba(255, 255, 255, 0.56);
  --nm-shadow: rgba(6, 20, 27, 0.18);
  --nm-shadow-soft: rgba(6, 20, 27, 0.10);
  --nm-inset-dark: rgba(6, 20, 27, 0.14);
  --nm-border: rgba(74, 92, 106, 0.18);
  --nm-border-strong: rgba(74, 92, 106, 0.30);
  --nm-text-primary: #06141b;
  --nm-text-secondary: #4a5c6a;
  --nm-text-tertiary: #627685;
  --nm-brand: #253745;
  --nm-brand-hover: #11212d;
  --nm-brand-pressed: #06141b;
  --nm-focus: #3977a8;
  --nm-success: #287b4d;
  --nm-warning: #a86f12;
  --nm-danger: #a53e3e;
  --nm-info: #2f6e9e;
}
```

#### Dark mode

```css
:root.dark {
  color-scheme: dark;
  --nm-canvas: #0b1a22;
  --nm-canvas-deep: #06141b;
  --nm-surface: #0b1a22;
  --nm-surface-raised: #112530;
  --nm-surface-solid: #11212d;
  --nm-surface-pressed: #08151c;
  --nm-highlight: rgba(72, 102, 113, 0.36);
  --nm-highlight-soft: rgba(72, 102, 113, 0.20);
  --nm-shadow: rgba(0, 0, 0, 0.58);
  --nm-shadow-soft: rgba(0, 0, 0, 0.34);
  --nm-inset-dark: rgba(0, 0, 0, 0.42);
  --nm-border: rgba(155, 168, 171, 0.16);
  --nm-border-strong: rgba(155, 168, 171, 0.30);
  --nm-text-primary: #ccd0cf;
  --nm-text-secondary: #9ba8ab;
  --nm-text-tertiary: #7f9399;
  --nm-brand: #9ba8ab;
  --nm-brand-hover: #ccd0cf;
  --nm-brand-pressed: #4a5c6a;
  --nm-focus: #9ba8ab;
  --nm-success: #59b77d;
  --nm-warning: #e0ad4e;
  --nm-danger: #e57b7b;
  --nm-info: #6ea9d2;
}
```

### 3.2 Semantic status

Warna status wajib disertai teks dan icon:

| Status | Makna | Icon yang disarankan |
|---|---|---|
| Success | Berhasil, Terverifikasi, Published, Online | `CheckCircle2` |
| Warning | Menunggu, Perlu perhatian, Akan jatuh tempo | `Clock`, `AlertTriangle` |
| Danger | Gagal, Ditolak, Kadaluarsa, Offline | `XCircle`, `AlertOctagon` |
| Info | Draft, Informasi, Sinkronisasi | `Info`, `RefreshCw` |

Status chip boleh memakai inset well dengan garis/status accent tipis. Jangan membuat seluruh card menjadi merah/hijau.

---

## 4. Depth, Shadow, Radius, dan Spacing

### 4.1 Token kedalaman

```css
:root {
  --nm-shadow-raised-sm:
    4px 4px 10px var(--nm-shadow-soft),
    -4px -4px 10px var(--nm-highlight-soft);
  --nm-shadow-raised-md:
    8px 8px 18px var(--nm-shadow),
    -8px -8px 18px var(--nm-highlight);
  --nm-shadow-raised-lg:
    14px 14px 30px var(--nm-shadow),
    -14px -14px 30px var(--nm-highlight);
  --nm-shadow-inset-sm:
    inset 3px 3px 8px var(--nm-inset-dark),
    inset -3px -3px 8px var(--nm-highlight-soft);
  --nm-shadow-inset-md:
    inset 6px 6px 14px var(--nm-inset-dark),
    inset -6px -6px 14px var(--nm-highlight-soft);
  --nm-shadow-focus:
    0 0 0 3px color-mix(in srgb, var(--nm-focus) 32%, transparent);
}
```

Gunakan `color-mix` hanya jika browser support dan tetap sediakan fallback. Shadow tidak boleh terlalu besar pada mobile atau list row.

### 4.2 Radius

- `6px`: compact control dan table cell control.
- `8px`: input, button, small badge.
- `12px`: card, KPI, section surface.
- `16px`: dialog, sheet, elevated panel.
- `20px` maksimum: hanya hero/summary surface yang memang membutuhkan kelembutan.
- Pill/9999px: chip, status, avatar, progress indicator; jangan dipakai untuk semua komponen.

### 4.3 Spacing

Gunakan kelipatan 4 px:

- Desktop page gutter: 24–32 px.
- Tablet: 20–24 px.
- Mobile: 16 px.
- Gap antar-section: 24–32 px.
- Gap antar-card: 16–20 px.
- Padding card: 16–24 px.
- Touch target mobile: minimum 44 × 44 px.

---

## 5. Surface Taxonomy dan Class Target

Buat primitive reusable, lalu arahkan class lama secara bertahap. Class lama `.glass-*` tidak boleh menghasilkan glassmorphism aktif setelah migrasi final; class tersebut hanya boleh menjadi alias kompatibilitas menuju semantic neumorphic token.

| Surface | Class target | Efek | Pemakaian |
|---|---|---|---|
| Canvas | `.nm-canvas` | background material | body/app root |
| Raised | `.nm-raised` | raised shadow ringan | card, section |
| Raised interactive | `.nm-raised-interactive` | hover/pressed depth | clickable card, nav item |
| Inset | `.nm-inset` | inset shadow | input, search, filter, selected state |
| Solid data | `.nm-data-surface` | solid + border + shadow minimal | table, payroll, audit |
| Elevated | `.nm-elevated` | raised shadow lebih dalam | dialog, menu, popover |
| Primary action | `.nm-button-primary` | brand raised/pressed | CTA utama |
| Secondary action | `.nm-button-secondary` | canvas raised | aksi sekunder |
| Danger action | `.nm-button-danger` | danger solid dengan pressed state | delete/reject/cancel |
| Navigation pane | `.nm-navigation-pane` | raised/inset boundary | admin sidebar |
| Command bar | `.nm-command-bar` | raised horizontal band | topbar, search, scope |

### 5.1 Aturan implementasi surface

- `.nm-raised` tidak memakai `backdrop-filter` sebagai mekanisme utama.
- `.nm-data-surface` tidak memakai blur.
- Surface yang memiliki interaksi keyboard wajib memiliki `:focus-visible`.
- Hover cukup menguatkan border/shadow; jangan mengangkat card lebih dari 1–2 px.
- Pressed mengubah shadow menjadi inset; jangan membuat konten meloncat.
- Untuk `prefers-reduced-transparency: reduce`, semua surface menjadi solid.
- Untuk print, seluruh depth dihapus dan menjadi putih/abu dengan border sederhana.

---

## 6. Typography dan Iconography

- Heading: Plus Jakarta Sans (700).
- Body & Numerik: Inter (400).
- Arab: Cairo.
- Page title: 24–32 px desktop, 20–24 px mobile, weight 700.
- Section title: 16–20 px, weight 700.
- Body: 14–16 px, line-height minimal 1.45.
- Supporting text: 12–14 px.
- Metadata: minimum 11 px.
- KPI/payroll: tabular numbers dan weight 700.
- ID, nomor paycheck, transaction ID: mono hanya bila membantu scan.

Icon memakai Lucide yang sudah digunakan proyek. Icon non-directional tetap sama pada RTL; icon directional mengikuti arah. Icon-only button wajib memiliki `aria-label` dan tooltip/title yang relevan.

---

## 7. Shell dan Navigation

### 7.1 Admin desktop

Struktur target:

```text
┌────────────── Neumorphic Navigation Pane ──────────────┬──────── Command Bar ────────┐
│ Logo + Tibyan Employee Hub                              │ Breadcrumb / search / user   │
│ Scope / Cabang (inset selector)                         ├─────────────────────────────┤
│ Beranda                                                 │ Page title + primary action  │
│ Workspaces                                               │ Filters / KPI / data surface │
│  People                                                  │                             │
│  Attendance                                              │                             │
│  Payroll                                                 │                             │
│  Performance                                             │                             │
│  Recruitment                                             │                             │
│  Reports & Audit                                         │                             │
│ Settings                                                 │                             │
│ Profile / online status                                  │                             │
└──────────────────────────────────────────────────────────┴─────────────────────────────┘
```

Aturan:

- Sidebar expanded minimum 248 px; collapsed 72 px.
- Navigation pane memakai raised outer surface, tetapi item aktif memakai inset/selected well dengan indicator inline-start 3–4 px.
- Jangan membuat item aktif menjadi blok warna gelap penuh.
- Scope selector terlihat sebagai context penting, bukan badge dekoratif.
- Topbar tinggi sekitar 64 px desktop.
- Search global menggunakan shortcut hanya jika `CommandBar` benar-benar mendukungnya.
- Menu berasal dari `getNavigationForRoles`; redesign tidak boleh membocorkan route.

### 7.2 Employee mobile-first

- Header 56–64 px; tampilkan konteks halaman, notification, dan overflow yang diperlukan.
- Bottom navigation maksimum 5 item.
- Tab aktif memakai icon + label + inset/raised indicator.
- Submit cuti, upload dokumen, dan save profile memakai sticky action yang tetap memiliki touch target 44 px.
- Tabel berubah menjadi `MobileCardList` dengan label field yang eksplisit.
- Filter kompleks memakai bottom sheet `.nm-elevated`.
- Pada layar <360 px, locale/theme/logout masuk overflow menu.

### 7.3 RTL Arab

Gunakan logical properties: `margin-inline`, `padding-inline`, `border-inline`, `inset-inline`. Uji sidebar, active indicator, dialog, table, form, bottom nav, dan paycheck. Angka, nominal, kode, NIK, dan nomor paycheck dapat dibungkus `dir="ltr"` agar tetap dapat dipindai.

---

## 8. Komponen Wajib dan Perilaku Visual

### 8.1 `NeumorphicSurface`, `NeumorphicCard`, `NeumorphicElevated`

Props minimal: `variant`, `interactive`, `pressed`, `disabled`, `as`, `className`. Komponen tidak boleh mengubah semantic HTML secara diam-diam. Gunakan `button`/`a` untuk area yang dapat diklik.

### 8.2 `PageHeader` dan `CommandBar`

`PageHeader` selalu memuat title, description/context, breadcrumb bila tersedia, primary action, dan secondary action. `CommandBar` memuat search, filter, export, refresh, dan action context sesuai permission. Jangan menaruh seluruh action sebagai raised button yang sama kuat.

### 8.3 `NavigationPane`

Memiliki brand, scope, section label, nav item, collapse state, profile/status footer. Active item memakai inset well + indicator + icon/text; state aktif tidak boleh hanya dibedakan oleh warna.

### 8.4 `KpiCard`

Menampilkan label, value, context/trend, icon, dan optional action. Gunakan raised light depth. Jika KPI berupa payroll atau count penting, gunakan tabular nums dan jangan memakai blur.

### 8.5 `StatusBadge`

Status terdiri dari icon + label + optional helper text. Gunakan surface inset ringan dengan border/status accent. Jangan merender status sebagai warna polos.

### 8.6 `DataTable` dan `MobileCardList`

Data table adalah `.nm-data-surface`, tanpa blur. Header jelas, row hover subtle, row selected memiliki inset/indicator, kolom nominal rata kanan, dan density normal/compact hanya untuk desktop. Pada mobile gunakan `MobileCardList` dengan field label yang tetap visible.

### 8.7 Dialog, sheet, toast

Dialog memakai `.nm-elevated`, backdrop gelap secukupnya, focus trap, Escape, initial focus, close button, title, description, dan restore focus. Filter/action ringan pada mobile menjadi bottom sheet. Toast adalah feedback tambahan, bukan satu-satunya feedback.

### 8.8 Input, select, dropzone

Input memakai `.nm-inset`. Label selalu terlihat. Focus memakai ring kontras. Error memakai icon + text dekat field dan summary di awal form. Dropzone memakai inset well dengan state drag-over raised/brand; validasi ukuran/MIME tetap mengikuti aturan domain.

### 8.9 Loading, empty, error

- Loading: gunakan skeleton dengan inset/raised lembut dan dimensi stabil.
- Empty: gunakan raised surface kecil dengan icon, penjelasan, dan next action.
- Error: gunakan status danger yang tidak memenuhi seluruh layar; sertakan retry.
- PWA update/offline: gunakan status surface yang jelas, bukan hanya warna.

---

## 9. Pola Halaman Prioritas

### 9.1 Login

Canvas lembut dengan satu elevated login panel, bukan halaman penuh kartu. Input inset, tombol primary raised, error jelas, pilihan bahasa/theme tidak mendominasi. Tetap dukung RTL dan keyboard.

### 9.2 Dashboard role-specific

Page header menjawab siapa pengguna dan scope-nya. Baris pertama 3–5 KPI. Baris kedua operational queue. Baris ketiga chart/radar pendukung keputusan. Semua card memiliki label, value, context, dan action bila clickable.

### 9.3 Data Pegawai

Header `Data Pegawai`, scope, total aktif, tambah/import. Command bar search, cabang, divisi, unit, status, export. Desktop table solid; mobile employee card. Selection state dan bulk action harus terlihat; aksi berisiko perlu confirmation.

### 9.4 Dokumen dan Kontrak

Prioritaskan status, owner, expiry, next action. Metadata tidak memakai blur. Upload → pending verification → verified/rejected/expired harus terlihat sebagai timeline/status. Reminder 3/2/1 bulan kontrak ditampilkan sebagai queue yang actionable.

### 9.5 Cuti dan approval

Balance, konflik tanggal, lampiran, dan status stepper harus mudah dipindai. Approve/reject/cancel/delegate adalah aksi berisiko; gunakan dialog elevated dengan alasan bila diwajibkan. Timeline menampilkan actor, timestamp, status, komentar.

### 9.6 Payroll dan paycheck

Nominal memakai `.nm-data-surface` solid. Pisahkan net, earnings, deductions, metadata periode Hijriah, lock/publish/cancel/reissue. Status banner dan confirmation wajib jelas. Print/PDF selalu putih solid tanpa shadow/transparency/blur.

### 9.7 Attendance Solution P208

Dashboard operasional menampilkan heartbeat, last sync, pending queue, event received, failure, mapping. Status gateway selalu memakai label + timestamp + icon. Visual tidak boleh menyiratkan browser tersambung langsung ke mesin fingerprint.

### 9.8 Recruitment dan announcements

Halaman publik memakai neumorphic ringan dan accessible. Pipeline internal memakai data surface. Announcement card menonjolkan prioritas, periode tayang, target audience, attachment, dan mandatory read tanpa dekorasi berlebihan.

---

## 10. Responsive, PWA, Offline, dan Print

### Breakpoint behavior

- `<640px`: single column, bottom nav, sheet, card list, touch-first.
- `640–1023px`: compact sidebar/drawer, two-column bila aman.
- `≥1024px`: sidebar + command bar + multi-column content.
- `≥1280px`: dashboard dapat memakai max-width agar whitespace tetap teratur.

### PWA

Perbarui `public/manifest.webmanifest` dan `index.html`: title Tibyan, short name, theme/background color berbasis canvas, icon valid 192/512 maskable, dan tidak ada `vite.svg`. Pertahankan service worker dan update prompt.

### Offline/resilience

Visual offline, queue pending, retry, dan sync failure memakai semantic status. Jangan mengubah queue/domain logic. Loading skeleton tidak boleh menyebabkan layout shift besar.

### Print A4

`@media print` menghapus shadow, gradient, transparency, blur, navigation, action button, dan decorative chrome. Payroll/report menjadi putih solid, teks hitam/abu, border sederhana, page break aman.

---

## 11. Accessibility dan Quality Gate

- Target WCAG AA untuk text normal dan control penting.
- Focus-visible selalu tampak pada keyboard.
- Depth tidak pernah menjadi satu-satunya penanda status atau interaksi.
- `prefers-reduced-motion: reduce`: hilangkan transform/transition yang tidak perlu.
- `prefers-reduced-transparency: reduce`: surface solid, tanpa transparency/blur.
- Fallback tanpa `backdrop-filter` tetap identik secara fungsional.
- Semua icon-only control memiliki `aria-label`.
- Nama panjang, teks Arab, error API, dan nominal besar wrap/scroll aman.
- Dialog tidak keluar viewport dan tidak menjebak fokus.
- Touch target mobile minimum 44 px.
- Kontras diperiksa di light dan dark mode, termasuk status surface dan disabled state.

---

## 12. Urutan Implementasi

### Phase 1 — Token dan primitive

1. Audit direct color class dan class Glassmorphism.
2. Tambahkan token `--nm-*` light/dark.
3. Buat primitive surface, button, input, status, focus, dialog.
4. Map `.glass-*` dan `.fluent-*` lama ke behavior neumorphic tanpa dual visual system.
5. Perbarui PWA metadata/icon.

### Phase 2 — Shell

1. Refactor `AdminShell`, `AdminSidebar`, `AdminTopbar` menjadi Navigation Pane + Command Bar neumorphic.
2. Refactor `EmployeeShell` menjadi mobile-first.
3. Verifikasi role navigation, RTL, theme, locale, notification, dan profile.

### Phase 3 — High-value screens

Urutan: Dashboard → Data Pegawai → Dokumen/Kontrak → Cuti/Approval → Payroll/Paycheck → Attendance → Reports/Audit → Recruitment/Announcements.

### Phase 4 — Consistency and resilience

1. Hapus direct visual token yang tersisa.
2. Uji light/dark/RTL/mobile/desktop/print.
3. Uji keyboard, reduced motion/transparency, fallback no-backdrop-filter.
4. Jalankan regression tests dan dokumentasikan screenshot/route checkpoint.

---

## 13. Acceptance Criteria

- [ ] UI production tidak lagi bergantung pada Glassmorphism sebagai gaya utama.
- [ ] Semua surface utama mengikuti taxonomy Full Neumorphism.
- [ ] Satu sumber cahaya dan token depth konsisten di seluruh aplikasi.
- [ ] Tidak ada shadow/glow ekstrem atau radius seragam tanpa alasan.
- [ ] Semua warna utama berasal dari semantic token.
- [ ] Admin memiliki navigation pane, command bar, page header, dan action hierarchy konsisten.
- [ ] Employee memiliki header ringkas dan bottom navigation touch-friendly.
- [ ] Semua role hanya melihat navigation dan action sesuai resolver/permission lama.
- [ ] Light/dark/RTL memenuhi kontras dan tidak rusak secara geometris.
- [ ] Tabel, payroll, audit, dan report tetap mudah dipindai tanpa blur.
- [ ] Semua halaman kritis memiliki loading, empty, error/retry, success, dan confirmation state.
- [ ] Reduced motion/transparency dan browser tanpa backdrop-filter berfungsi.
- [ ] Print A4 solid putih dan terbaca.
- [ ] Manifest/icon/meta tidak lagi membawa starter Vite.
- [ ] Tidak ada perubahan database, RLS, API, auth, scope, workflow, atau business logic.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, dan `npm run build` tetap lulus.

## 14. Definition of Done

Redesign selesai jika token dan primitive telah dipakai shell serta halaman prioritas, semua acceptance criteria di atas tervalidasi, dan checkpoint mencatat file yang berubah, hasil command, route yang diuji, screenshot/reference bila tersedia, serta risiko yang tersisa.
