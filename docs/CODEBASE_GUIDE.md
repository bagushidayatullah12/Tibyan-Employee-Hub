# Panduan Codebase — Tibyan Employee Hub (Vibe-Coder Guide)

Panduan praktis dan mudah dipahami untuk menavigasi seluruh codebase **Tibyan Employee Hub** (Web PWA + Android Native APK **v1.10 / `versionCode 11`**) milik **Yayasan Ponpes At Tibyan** (cabang **Ikhwan** dan **Akhwat**). Dokumen ini dirancang agar Anda dapat langsung mengetahui letak setiap fitur, alur kerja sistem, dan file mana yang perlu dirujuk saat menulis prompt ke coding agent.

---

## 1. Gambaran Besar Arsitektur

```mermaid
flowchart LR
  WEB["Web / PWA (React 19 + Vite + Tailwind --nx-*)"] --> ROUTER["React Router v7 + GPU Route Stage + Preloader"]
  ROUTER --> PAGES["37 Halaman (Admin, Pegawai, Publik, Bersama)"]
  PAGES --> LOGIC["11 Modul Domain · 21 Services · 14 Hooks · 6 Zustand Stores · 38 Utils"]
  LOGIC --> SUPA["Supabase Cloud\nPostgreSQL + RLS (57 Migrations)\nAuth · Realtime · Storage · 3 Edge Functions"]
  WEB --> SW["PWA Service Worker (public/sw.js)\nWeb Push + Auto-Retract + Offline Cache"]
  WEB --> CAP["Capacitor 8 Android Wrapper (v1.10)\n13 Kelas Java Native (SDK 36 / Android 16)"]
  CAP --> SUPA
  P208["Mesin Fingerprint Solution P208 (LAN Cabang)"] --> GW["Gateway Lokal Cabang"]
  GW --> SUPA
```

### Inventaris Codebase Saat Ini

| Lapisan | Lokasi | Jumlah Aktual | Peran Utama |
|---|---|---|---|
| **Halaman (Pages)** | `src/pages/` | **37 file `.tsx`** | 16 halaman Admin, 10 Pegawai, 11 Bersama/Publik (Login, Pengumuman, Notifikasi, Laporan, Audit, SOP, Pengaturan, Karier, Verifikasi QR) |
| **Komponen UI** | `src/components/` | **109 file `.tsx`** | Shell navigasi, Hero & Tema Sholat, Modal, Tabel, Form, Diagnostik Push, Primitif Motion |
| **Modul Domain** | `src/modules/` | **11 folder** | `auth`, `employees`, `organization`, `leave`, `contracts`, `documents`, `payroll`, `fingerprint`, `dashboard`, `audit`, `reports` |
| **Service Layer** | `src/services/` | **21 file `.ts`** | Komunikasi Supabase, sinkronisasi cloud, Web Push, jembatan Android APK, pengumuman, izin, KPI, kinerja, SOP, verifikasi QR |
| **React Hooks** | `src/hooks/` | **14 file `.ts`** | Feed notifikasi real-time, tema waktu sholat, kompas kiblat, autosave form, aksesibilitas dialog, horizontal table scroll |
| **State Global** | `src/stores/` | **6 Zustand stores** | Auth & role lens, UI/tema/bahasa, modal native, lokasi sholat, simulator tema dev, feature flags UX |
| **Utilitas Murni** | `src/utils/` | **38 file `.ts`** | Mesin alur cuti, ringtone notifikasi, transisi GPU, preloader rute, reset scroll, generator PDF & QR, antrean offline, astronomi sholat |
| **Backend Database** | `supabase/migrations/` | **57 file `.sql`** | Skema PostgreSQL, fungsi `SECURITY DEFINER`, kebijakan RLS per cabang (`institution_id`), RPC push & workflow |
| **Edge Functions** | `supabase/functions/` | **3 fungsi + `_shared`** | `push-dispatch` (kirim Web Push), `push-poll` (polling Android APK), `push-test` (uji push server) |
| **Android Native** | `android/app/src/main/java/.../` | **13 kelas `.java`** | Foreground Service Android 16 (`remoteMessaging`), JobScheduler eBPF-aware, 6 channel MP3 ringtone, alarm sholat, kompas, biometrik |
| **Automasi & Build** | `scripts/` | **8 script** | Build APK rilis bertanda tangan, manifest versi (`public/version.json`), sitemap, generator audio & badge |
| **Pengujian Otomatis** | `src/test/` | **171 suite tes** (`1.691` kasus uji) | Regresi workflow, RLS/keamanan, push PWA & Android 16, transisi menu, scroll reset, UI/UX, dan audit APK |

---

## 2. Tabel Cepat: "Mau Ubah Apa? Cek File Ini!"

Gunakan tabel ini untuk langsung menyebut file target yang tepat saat memberi instruksi ke coding agent:

| Jika Ingin Mengubah / Memperbaiki... | File & Folder Utama yang Terkait |
|---|---|
| **Login, peran, multi-role, hak akses menu** | `src/stores/useAuthStore.ts`, `src/modules/auth/scopeResolver.ts`, `src/routes/ProtectedRoute.tsx`, `src/routes/ScopeGuard.tsx`, `src/pages/auth/LoginPage.tsx` |
| **Sidebar desktop, bottom navbar mobile, topbar, label menu** | `src/components/layout/AdminShell.tsx`, `src/components/layout/AdminSidebar.tsx`, `src/components/layout/AdminTopbar.tsx`, `src/components/layout/EmployeeShell.tsx`, `src/components/layout/FloatingBottomNav.tsx`, `src/pages/employee/EmployeeMenuPage.tsx` |
| **Transisi antar-menu, kecepatan muat rute, scroll otomatis ke atas** | `src/components/motion/TibyanMotionPrimitives.tsx`, `src/utils/motionEngine.ts`, `src/utils/routePreloader.ts`, `src/utils/scrollReset.ts`, `src/routes/RouteScrollReset.tsx`, `src/components/common/TablePaginationFooter.tsx` |
| **Tampilan warna, tipografi, dark mode, token Nusuk (`--nx-*`)** | `src/index.css`, `Design System — Nusuk Style.md`, `src/hooks/useActivePrayerTheme.ts`, `src/components/layout/HeroHeader.tsx`, `src/components/layout/SidebarOrnamentLayer.tsx` |
| **Dashboard tiap peran (Super Admin, HR, Pimpinan, Kadiv, Kaunit, Payroll, Pegawai)** | `src/pages/admin/AdminDashboardPage.tsx`, `src/components/dashboard/*.tsx`, `src/pages/employee/EmployeeHomePage.tsx` |
| **Data Pegawai & Manajemen Pengguna** | `src/pages/admin/AdminEmployeesPage.tsx`, `src/modules/employees/employeeService.ts`, `src/pages/admin/AdminUsersPage.tsx`, `src/services/userManagementService.ts` |
| **Cuti bertahap (Tahap 1–4), kuota cuti, override & pengembalian kuota** | `src/pages/admin/AdminLeaveApprovalsPage.tsx`, `src/pages/employee/EmployeeLeavePage.tsx`, `src/modules/leave/leaveService.ts`, `src/modules/leave/unitLeaveQuotaService.ts`, `src/utils/leaveWorkflowEngine.ts`, `src/components/leave/EmployeeLeaveOverrideModal.tsx` |
| **Izin pegawai (sekuensial Kadiv → Admin HR untuk izin keluar komplek)** | `src/pages/admin/AdminPermissionsPage.tsx`, `src/pages/employee/EmployeePermissionPage.tsx`, `src/services/permissionService.ts`, `src/components/permission/PermissionApprovalModal.tsx` |
| **Payroll, Slip Gaji, PDF, Verifikasi QR, Biometrik** | `src/pages/admin/AdminPayrollPage.tsx`, `src/pages/employee/EmployeePaycheckPage.tsx`, `src/modules/payroll/payrollService.ts`, `src/pages/public/VerifyDocumentPage.tsx`, `src/services/verificationService.ts`, `src/utils/pdfGenerator.ts` |
| **Presensi & Gateway Solution P208** | `src/pages/admin/AttendancePage.tsx`, `src/modules/fingerprint/`, `src/services/fingerprintService.ts`, `src/utils/workScheduleEngine.ts` |
| **Pengumuman, Notifikasi In-App, & 6 Ringtone MP3 Kustom** | `src/pages/announcements/AnnouncementsPage.tsx`, `src/pages/notifications/NotificationsPage.tsx`, `src/services/notificationService.ts`, `src/hooks/useNotificationsFeed.ts`, `src/utils/notificationSound.ts`, `public/sounds/` |
| **Push Notification Web/PWA** | `public/sw.js`, `src/services/webPushService.ts`, `supabase/functions/push-dispatch/index.ts`, `supabase/functions/push-test/index.ts`, `src/components/notifications/PushDiagnosticsPanel.tsx` |
| **Push Notification Android APK (Android 14–16 / Recent Apps / Swipe Away / Doze)** | `android/app/src/main/AndroidManifest.xml`, `TibyanPushService.java`, `TibyanKeepAliveJobService.java`, `TibyanNotificationPoller.java`, `TibyanNotificationHelper.java`, `TibyanBootReceiver.java`, `TibyanJsBridge.java`, `src/services/capacitorPushBridge.ts`, `supabase/functions/push-poll/index.ts` |
| **Jadwal Sholat 5 Waktu & Kompas Kiblat** | `src/utils/prayerTimes.ts`, `src/utils/prayerAstronomy.ts`, `src/services/prayerNotificationService.ts`, `src/components/layout/PrayerScheduleModal.tsx`, `src/components/layout/QiblaCompassWidget.tsx`, `TibyanPrayerScheduler.java`, `TibyanCompassManager.java` |
| **Sinkronisasi Offline & Cloud Realtime** | `src/utils/offlineMutationQueue.ts`, `src/utils/offlineMutationExecutors.ts`, `src/services/cloudSyncService.ts` |

---

## 3. Cara Kerja 5 Alur Paling Penting

### A. Autentikasi, Multi-Role, & Isolasi Cabang
1. Pengguna masuk melalui `LoginPage.tsx` (mendukung email resmi atau NIP/username melalui `src/utils/loginIdentifier.ts`).
2. `useAuthStore.ts` memuat profil aktif dan daftar `role_assignments`, lalu menentukan `shellKind` (`admin` atau `employee`) serta `primaryDashboard` melalui `scopeResolver.ts`.
3. Untuk akun multi-role (misalnya Admin HR sekaligus Pegawai), pengguna bisa mengganti lensa peran lewat `RoleSwitcher.tsx`.
4. **Batas keamanan sejati ada di PostgreSQL RLS** (bukan hanya `ProtectedRoute`), yang mengisolasi data cabang **Ikhwan** dan **Akhwat** menggunakan `institution_id`.

### B. Navigasi Dual-Shell & Transisi Menu Mulus (60–120fps)
1. `AppShell.tsx` memuat `AdminShell` (desktop-first dengan sidebar) atau `EmployeeShell` (mobile-first dengan floating bottom dock) secara lazy.
2. Begitu shell aktif, `scheduleIdlePortalRoutesWarmup()` di `src/utils/routePreloader.ts` menghangatkan chunk menu utama saat browser idle, dan `preloadRouteByPath()` mengunduh chunk begitu kursor/jari menyentuh tombol menu.
3. Saat pindah menu, `AnimatedRouteStage` mereset posisi scroll ke paling atas (`scrollReset.ts`) sebelum paint dan menjalankan transisi **Web Animations API GPU (`opacity` + `translate3d`)** tanpa membongkar ulang DOM dan tanpa kedipan skeleton singkat (`DeferredRouteFallback` 130ms).

### C. Push Notification Ganda (PWA + Android 16 Native APK)
- **Web / PWA**: `notificationService.ts` memanggil Edge Function `push-dispatch` → Web Push diterima `public/sw.js` → diverifikasi agar hanya tampil untuk akun aktif (`TIBYAN_SYNC_ACTIVE_USER`), berbunyi sesuai 6 varian ringtone (`Tahap 1–4 Cuti`, `Pengumuman`, `Notifikasi Umum`), lalu otomatis masuk ke laci notifikasi (*auto-retract*).
- **Android Native APK (`v1.10`)**:
  - `TibyanPushService` berjalan sebagai **Foreground Service nyata** (`FOREGROUND_SERVICE_REMOTE_MESSAGING` / `remoteMessaging|dataSync`, channel `IMPORTANCE_MIN` senyap `tibyan_bg_realtime_v2`, `onTimeout` aman Android 15–16) agar tidak dibekukan *Cached App Freezer* dan tidak diblokir firewall jaringan eBPF Android 16 saat di *Recent Apps* maupun layar terkunci.
  - Saat aplikasi dihapus (*swipe away*), `onTaskRemoved()` secara **sinkron** menjadwalkan `TibyanKeepAliveJobService` (`NETWORK_TYPE_ANY`, ikatan soket `params.getNetwork()`, tanpa `setOverrideDeadline`) dan Doze-piercing `AlarmManager` (`TibyanBootReceiver`).
  - `TibyanNotificationPoller` memakai `devicePollTokens` permanen (Tier 1 `push-poll` → Tier 2 RPC `poll_native_push_notifications` → Tier 3 fallback JWT hanya bila Tier 1–2 gagal) agar tidak merusak rotasi `refresh_token` WebView, dan `useNotificationsFeed.ts` selalu menyinkronkan token segar saat `TOKEN_REFRESHED` / kembali ke layar.

### D. Alur Persetujuan Cuti & Izin
- **Cuti**: Mendukung alur berjenjang dinamis hingga 4 tahap (`leaveWorkflowEngine.ts`), auto-skip bila pemohon merangkap role approver (Migration 050), pemotongan kuota atomik (Migration 049), serta **Override & Pengembalian Jatah Cuti** penuh maupun ½ hari oleh Admin HR (Migration 055).
- **Izin**: Khusus **Izin Meninggalkan Komplek Pesantren** (`leave_campus`), persetujuan bersifat **sekuensial ketat** (Migration 056): **Kepala Divisi** wajib menyetujui lebih dulu sebelum **Admin HR** dapat memberikan persetujuan final.

### E. Build, Paritas APK, & Verifikasi
Setiap perubahan kode aplikasi selalu dibundel ke **dua kanal identik**:
1. **Web/PWA produksi** (`dist/` → deploy ke Vercel).
2. **Android Native APK** (`npm run apk:build` → menjalankan `npm run build`, `npx cap sync android`, menerapkan `config.xml` aman, mengompilasi `gradlew.bat clean assembleRelease` dengan keystore rilis resmi `tibyan-release.keystore`, lalu menyalin hasil yang identik ke `Tibyan-Employee-Hub.apk`, `public/tibyan-employee-hub.apk`, dan `dist/tibyan-employee-hub.apk`).

---

## 4. Cheat-Sheet Prompting untuk Vibe Coder

### 5 Aturan Emas Proyek (`AGENTS.md`)
1. **Perlindungan Push Notification Mutlak**: Setiap perubahan kode wajib memastikan push notification **PWA** dan **`android.apk`** tidak terganggu dan semua suite tes push lulus.
2. **Paritas Web & APK**: Setelah mengubah kode fitur/bug/UI, wajib jalankan `npm run apk:build` agar pengguna Android APK menerima pembaruan identik.
3. **Keamanan Database**: Jangan pernah menaruh `service_role` key atau secret di frontend; perubahan tabel/hak akses harus melalui migration SQL + RLS baru (dan dijalankan di production hanya setelah persetujuan).
4. **Privasi Data**: Jangan memakai data pegawai nyata sebagai seed, fixture, contoh dokumentasi, atau test.
5. **Kepatuhan Google Play Protect & Anti-ANR**: Jangan menambah permission terlarang (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, `USE_EXACT_ALARM`, `SCHEDULE_EXACT_ALARM`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, dll.) atau disk I/O sinkron di main thread Android.

### Template Prompt Efektif
- **Mengubah UI/Perilaku Halaman**: *"Di `[nama halaman/menu]`, ubah `[perilaku spesifik]`. Cek file terkait terlebih dahulu, tambahkan test regresi, lalu verifikasi `typecheck`, `lint`, `vitest`, dan build ulang APK."*
- **Menambah Fitur Baru**: *"Rencanakan dulu sebelum mengubah kode untuk fitur `[deskripsi]`. Tandai apakah butuh migration Supabase baru, apa dampaknya ke role Ikhwan/Akhwat, dan pastikan push notification PWA & APK tetap aman."*
- **Audit Tanpa Mengubah Kode**: *"Analisis saja (jangan ubah kode apa pun) kenapa `[gejala]` terjadi dan tunjukkan file sumber penyebabnya."*

---

## 5. Daftar Perintah Harian

```bash
npm run dev          # Jalankan server lokal di http://localhost:5173
npm run typecheck    # Cek TypeScript (tsc --noEmit)
npm run lint         # Cek kualitas kode (ESLint)
npm test             # Jalankan seluruh 171 suite pengujian Vitest
npm run build        # Generate sitemap + version.json + typecheck + Vite build
npm run apk:build    # Build Web + Capacitor sync + compile signed release APK (v1.10)
```
