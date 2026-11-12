# Panduan Teknis Lokal — Tibyan Employee Hub

> **Fase 1A:** Fondasi Project, App Shell, Theme, dan Bilingual RTL

## Persyaratan Lingkungan
- Node.js >= 20 (Direkomendasikan v22 atau v24)
- npm >= 10
- Git
- Supabase CLI (untuk tahap migrasi lokal database)

## Struktur Direktori Utama
```text
src/
├── components/          # Komponen UI global (feedback, forms, layout)
│   ├── feedback/        # ErrorBoundary, LoadingSkeleton, EmptyState
│   └── layout/          # AdminShell, EmployeeShell, AppShell, Topbar, Sidebar
├── data/                # Data simulasi / mock untuk UI testing
├── lib/                 # Third-party wrappers (Supabase client)
├── pages/               # Halaman aplikasi (admin, employee, common)
├── routes/              # Konfigurasi React Router 7 dengan lazy loading
├── stores/              # Zustand state management (UI store)
├── test/                # Setup dan unit tests Vitest
├── types/               # TypeScript type contracts
└── utils/               # Pure utility functions (cn, date, etc.)
```

## Menjalankan Aplikasi di Lingkungan Lokal
1. **Instalasi Dependency:**
   ```bash
   npm install
   ```

2. **Pengaturan Environment Variables:**
   Salin `.env.example` ke `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   *Catatan: Jangan pernah menaruh service role key atau secret gateway di file frontend!*

3. **Menjalankan Development Server:**
   ```bash
   npm run dev
   ```
   Aplikasi akan berjalan pada `http://localhost:5173`.

4. **Menjalankan Quality Gates:**
   - **Typecheck:** `npm run typecheck`
   - **Unit & Integration Test:** `npm run test`
   - **Production Build:** `npm run build`

## Fitur Fase 1A yang Siap Diuji
- **Dual-Shell Navigation:**
  - `AdminShell`: Tampilan desktop-first dengan sidebar collapsible, topbar breadcrumb, pencarian global, dan status gateway.
  - `EmployeeShell`: Tampilan mobile-first dengan task flow ringkas dan bottom navigation bar (Beranda, Izin/Cuti, Paycheck, Dokumen, Profil).
  - *Switcher Mode Demo:* Tombol beralih di footer sidebar / topbar untuk menguji kedua antarmuka secara instan.
- **Dark Mode:** Mendukung Light, Dark, dan System Preference dengan semantic design tokens dan Glassmorphism yang elegan, mewah, dan profesional.
- **Bilingual & RTL:** Mengubah bahasa ke Bahasa Arab (`ar`) secara otomatis mengubah atribut DOM `dir="rtl"`, membalik sidebar/tabel, dan menggunakan font *Cairo*.
- **Error Boundary & Fallback:** Menangani runtime error dengan feedback ramah dan aksi reload.
