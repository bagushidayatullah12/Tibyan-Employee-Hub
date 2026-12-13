# AGENTS.md — Tibyan Employee Hub

## Identitas Project

Anda adalah coding agent untuk membangun **Tibyan Employee Hub**, PWA HRM/HRIS untuk Yayasan Ponpes At Tibyan dengan dua cabang: Ikhwan dan Akhwat. Pengguna awal sekitar 140 pegawai.

## Dokumentasi Wajib

Sebelum merencanakan atau mengubah kode, baca dokumen yang relevan:

1. `README.md`
2. `Blueprint Aplikasi — Tibyan Employee Hub.md`
3. `PRD — Tibyan Employee Hub.md`
4. `Design System dan UX — Tibyan Employee Hub.md`
5. `Prompt untuk Coding Agent — Tibyan Employee Hub.md`
6. Seluruh dokumen relevan di `docs/`, terutama Data Dictionary, Matriks Hak Akses, Kontrak API, Spesifikasi Gateway Solution P208, Panduan Migrasi Data, Security dan Privacy, Test Plan, dan ADR.

Jika nama file pada workspace berbeda, cari dokumen yang memiliki fungsi dan isi yang sama. Jangan menganggap file yang tidak ditemukan sebagai izin untuk menebak.

## Aturan Kerja Utama

1. Jangan langsung membangun seluruh sistem sekaligus. Kerjakan sesuai fase dan checkpoint.
2. Pada awal setiap tugas, inspeksi workspace, git status, source code, dan dokumentasi sebelum menulis kode.
3. Jika workspace masih berisi dokumentasi saja, buat implementation plan terlebih dahulu.
4. Jangan mengubah file atau menjalankan migration production tanpa persetujuan pengguna pada checkpoint yang relevan.
5. Setelah setiap unit kerja, jalankan typecheck, lint, test, dan build yang tersedia.
6. **Perlindungan Mutlak Push Notification (PWA & Android APK)**: Setiap ada perubahan pada **file apa pun** di dalam root project ini, agen **wajib** memastikan dan memverifikasi bahwa sistem push notification untuk **PWA (Web Desktop & Mobile)** dan **`android.apk` (Android Native — termasuk Android 14–16 saat berada di Recent Apps, dihapus dari Recent Apps, maupun saat layar terkunci/tidur)** tidak terganggu dan tetap beroperasi sebagaimana mestinya.
7. Setiap perubahan dan perbaikan kode wajib dimasukkan dan dikompilasi ulang ke dalam file Android APK (`Tibyan-Employee-Hub.apk` melalui `npm run apk:build` atau sinkronisasi Capacitor dan Gradle build), sehingga pembaruan tidak hanya dinikmati oleh pengguna aplikasi web production di browser/link produksi, melainkan pengguna yang menginstal file `android.apk` juga selalu mendapatkan pembaruan yang identik.
8. **Sinkronisasi & Push Wajib ke GitHub**: Setiap selesai melakukan perubahan, penambahan fitur, perbaikan bug, pengurangan/penghapusan, atau pembaruan APK yang telah lulus verifikasi, agen **wajib** melakukan `git commit` dengan catatan terstruktur (**Ditambahkan**, **Diubah**, **Dikurangi / Dihapus**) dan melakukan `git push origin main` ke `https://github.com/bagushidayatullah12/Tibyan-Employee-Hub`.
9. Setelah selesai satu fase, berhenti dan laporkan file yang diubah, command, hasil verifikasi, status kesehatan push notification (PWA & APK), status pembaruan APK, status push & hash commit GitHub, risiko, dan TODO.
10. Jangan menghapus file, migration, data, atau konfigurasi penting tanpa persetujuan eksplisit.
11. Jangan memakai data pegawai nyata sebagai seed, fixture, screenshot, atau test.

## Arsitektur Wajib

- React 19, TypeScript, Vite.
- Tailwind CSS dengan design system pada dokumen Design.
- React Router dengan lazy loading dan ProtectedRoute.
- Zustand hanya untuk auth/UI state; jangan menduplikasi server data secara global.
- Supabase PostgreSQL, Auth, Realtime, Storage, dan Edge Functions.
- PostgreSQL RLS sebagai security boundary utama.
- Dexie/IndexedDB dan PWA service worker untuk kebutuhan offline.
- Vitest untuk unit/integration test.
- Vercel untuk frontend.
- Gateway lokal untuk Solution P208.

## Aturan Database dan Security

- Setiap tabel wajib memiliki migration baru, type contract, index berbasis query, dan RLS policy.
- Jangan pernah mengandalkan ProtectedRoute sebagai satu-satunya otorisasi.
- Jangan menaruh Supabase service-role key atau gateway secret di frontend.
- Data tenant harus diisolasi dengan `institution_id` dan policy scope.
- Audit log harus append-only untuk perubahan sensitif.
- Dokumen sensitif harus memakai private Storage dan signed URL.
- Import harus mendukung dry-run, validasi, error report, dan idempotency.
- Payroll yang sudah locked tidak diedit langsung; koreksi melalui cancel/reissue dengan audit.

## Aturan Solution P208

Perangkat yang ditargetkan adalah Solution P208, satu mesin per cabang, pada jaringan lokal. Browser tidak boleh terhubung langsung ke mesin.

Buat adapter interface, mock adapter, local outbox, retry, heartbeat, mapping `device_user_id`, deduplication, dan failure queue. Jangan mengarang endpoint, port, protokol, SDK method, payload, atau autentikasi vendor. Implementasi adapter nyata hanya boleh dilakukan setelah dokumentasi SDK/API resmi dan pengujian perangkat tersedia.

## Aturan Perlindungan Push Notification (PWA & Android APK)

Sistem push notification adalah fitur kritikal (*mission-critical*) untuk operasional Yayasan Ponpes At Tibyan pada **dua kanal distribusi utama**: **PWA (Web Desktop & Mobile)** dan **`android.apk` (Android Native termasuk Android 14–16 / API 34–36)**.

**Aturan Wajib Mutlak untuk Setiap Perubahan di Root Project:**
1. **Pemeriksaan Regresi Wajib di Setiap Perubahan**: Setiap kali ada modifikasi pada **file apa pun** di dalam root project ini (UI/React, routing, auth/session, Supabase query/migration/Edge Function, Service Worker, Capacitor config, Gradle/dependency, manifest, maupun kode native Java/Android), agen **wajib** memastikan bahwa alur push notification pada **PWA** dan **`android.apk`** tidak terganggu dan tetap beroperasi sebagaimana mestinya.
2. **Invarian Wajib PWA Web Push**:
   - `public/sw.js`, `src/services/webPushService.ts`, `src/services/notificationService.ts`, `src/hooks/useNotificationsFeed.ts`, dan Edge Function `push-dispatch` harus tetap tersinkronisasi, mendukung isolasi akun aktif (`TIBYAN_SYNC_ACTIVE_USER` / `TIBYAN_CLEAR_ACTIVE_USER`), `requireInteraction: false`, auto-retract shade, serta ringtone notifikasi yang sesuai.
3. **Invarian Wajib Android APK Push (Android 14–16 / API 36)**:
   - `TibyanPushService` wajib tetap beroperasi sebagai **Foreground Service nyata** (`FOREGROUND_SERVICE_REMOTE_MESSAGING` / `remoteMessaging|dataSync`, `startForeground(...)`, `onTimeout(...)`, `stopWithTask="false"`) secara **idempoten** (dipromosikan sinkron dari `MainActivity.onResume()` saat di foreground dan tidak di-churn ulang saat `onPause()`/`onStop()`), dengan channel `IMPORTANCE_MIN` senyap agar tidak dibekukan oleh Cached App Freezer maupun diblokir oleh eBPF background network firewall Android 15–16 saat aplikasi berada di Recent Apps atau layar terkunci/tidur.
   - `TibyanRealtimeWakeClient` wajib tetap aktif di dalam `TibyanPushService` sebagai koneksi TLS WebSocket persisten **zero-PII** ke `realtime:tibyan-push-wake` (dengan verifikasi hostname TLS, heartbeat 40 detik, 0% CPU/wakelock saat idle, dan wakeup < 500ms saat `notificationService.ts` / `push-dispatch` mengirim sinyal `wake`), serta `TibyanPushService` wajib menggunakan **scoped `PARTIAL_WAKE_LOCK` per-poll** (selalu di-`releasePollWakeLock()` di blok `finally`, dilarang menahan wakelock permanen 24/7 yang memicu terminasi Android 16) dan interval safety-net hemat kuota (180 detik saat WSS aktif / 30 detik saat fallback; dilarang menulis telemetri polling ke `app_master_configs` yang memicu amplifikasi Realtime/Egress).
   - `TibyanPushService.onTaskRemoved()` dan `onDestroy()` wajib memanggil `TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx)` (menjadwalkan `JOB_ID_EXPEDITED` + `JOB_ID_FAST` 15s + `JOB_ID_WATCHDOG` 45s + `JOB_ID_PERSISTED` tanpa syarat meskipun `sIsForegroundRunning` masih `true`) dan Doze-piercing `AlarmManager` non-resetting secara **sinkron** sebelum kembali agar tidak gagal saat aplikasi dihapus (*swipe away*) dari Recent Apps.
   - `TibyanKeepAliveJobService` wajib mengikat koneksi HTTP ke `params.getNetwork()` (API 28+), memakai `NETWORK_TYPE_ANY` tanpa `setOverrideDeadline` yang memaksa eksekusi offline pada job jaringan, menjaga kuota JobScheduler (tanpa loop tidur berkepanjangan), serta menyembuhkan ulang Foreground Service & `TibyanRealtimeWakeClient` saat baterai tidak dibatasi.
   - `TibyanNotificationPoller`, `capacitorPushBridge.ts`, `useNotificationsFeed.ts`, dan RPC `register_native_push_device` (Migration 058+) wajib memastikan: (a) profil aktif dengan `institution_id IS NULL` (Super Admin / Pembina Yayasan) tetap dapat mendaftarkan `devicePollTokens` permanen (`IF NOT FOUND`, bukan `IF v_inst_id IS NULL`), (b) `useNotificationsFeed.ts` menyinkronkan seluruh `assignedRoles` (bukan hanya lensa peran aktif) serta melakukan resinkronisasi saat `TOKEN_REFRESHED` / `SIGNED_IN` / kembali ke layar, (c) `TibyanNotificationPoller` memprioritaskan `devicePollTokens` permanen (Tier 1/2) tanpa merusak rotasi `refresh_token` WebView dan melakukan fallback jaringan otomatis (`preferredNetwork` -> `cm.getActiveNetwork()` -> default).
   - Tetap mematuhi kepatuhan Google Play Protect (tanpa permission terlarang, tanpa `AudioTrack`/`WifiLock`) dan bebas ANR (tanpa disk I/O sinkron di main thread).
4. **Verifikasi Otomatis Wajib**: Sebelum menyelesaikan tugas apa pun, agen wajib memastikan suite pengujian push notification (`mobileWebPushPipeline.test.ts`, `pushNotificationDeepRootCauseFix.test.ts`, `notificationRingtone.test.ts`, `prayerPushNotifications.test.tsx`) tetap lulus 100% dan melakukan build ulang APK (`npm run apk:build`).

## Aturan Pembaruan dan Rilis Android (APK)

Aplikasi didistribusikan dalam dua bentuk yang harus selalu memiliki kesetaraan fitur dan perbaikan (*feature & fix parity*):
- Pengguna Web/PWA produksi (diakses via link produksi Vercel).
- Pengguna Android Native yang memasang aplikasi melalui file `android.apk` (`Tibyan-Employee-Hub.apk`).

**Aturan Wajib Agen:**
1. **Paritas Pembaruan Mutlak**: Setiap kali coding agent menyelesaikan fitur baru, perbaikan bug, penyesuaian UI/UX, atau perubahan konfigurasi, agen **wajib** menyinkronkan aset web ke Capacitor dan mengompilasi ulang file Android APK (`npm run apk:build`). Tidak boleh ada situasi di mana versi web produksi sudah diperbaiki tetapi pengguna file APK masih tertinggal pada versi lama.
2. **Prosedur Kompilasi Resmi**: Gunakan perintah `npm run apk:build` yang secara otomatis menjalankan:
   - `npm run build` (membundel web produksi Vite ke folder `dist/`).
   - `npx cap sync android` (menyalin dan menyinkronkan bundle web ke aset native Android).
   - Kompilasi release Gradle (`gradlew.bat assembleRelease`) dengan sertifikat rilis resmi.
3. **Penempatan Artefak APK**: Pastikan file APK hasil kompilasi terbaru selalu tersalin ke:
   - `Tibyan-Employee-Hub.apk` (di root workspace, untuk distribusi langsung/sideload).
   - `public/tibyan-employee-hub.apk` (untuk tombol/tautan unduh aplikasi di dalam portal pegawai).
   - `dist/tibyan-employee-hub.apk` (untuk bundle deploy hosting).
4. **Keamanan dan Integritas**: Seluruh APK yang dihasilkan wajib berupa signed production release (`tibyan-release.keystore`) dan mematuhi standar keamanan Google Play Protect (bebas permission berbahaya dan loop audio tak terkontrol).

## Aturan Sinkronisasi dan Push ke GitHub

Seluruh pembaruan kode sumber, dokumentasi, konfigurasi, dan artefak rilis resmi wajib tersinkronisasi secara transparan ke repositori GitHub pemilik proyek.

1. **Repositori & Branch Resmi**:
   - Remote `origin`: `https://github.com/bagushidayatullah12/Tibyan-Employee-Hub.git`
   - Branch utama: `main`
2. **Waktu Wajib Commit & Push**:
   - Setiap selesai satu unit/fase kerja — baik **penambahan fitur**, **perbaikan bug**, **perubahan/refactor**, **penyesuaian UI/UX**, **pengurangan atau penghapusan kode/fitur**, **pembaruan dokumentasi/konfigurasi**, maupun setelah kompilasi ulang APK (`npm run apk:build`) — agen **wajib** melakukan `git commit` dan `git push origin main` segera setelah seluruh verifikasi (`typecheck`, `lint`, `test`, dan inspeksi keamanan) dinyatakan lulus.
3. **Format Catatan Commit & Changelog Wajib**:
   - Setiap pesan commit pada Git maupun laporan checkpoint **wajib** merinci dengan jelas seluruh perubahan dalam 3 bagian terstruktur berikut:
     - **`Ditambahkan:`** daftar fitur, file, pengujian, migration, atau konfigurasi baru yang ditambahkan.
     - **`Diubah:`** daftar perubahan kode, perbaikan bug, refactor, penyesuaian UI/UX, pembaruan dokumentasi, serta pembaruan versi APK.
     - **`Dikurangi / Dihapus:`** daftar fitur, kode, perilaku, atau file yang dikurangi maupun dihapus (tuliskan `Tidak ada.` jika nihil).
4. **Guard Keamanan & Integritas Sebelum Push**:
   - Sebelum menjalankan `git commit` dan `git push`, agen wajib memeriksa `git status` serta daftar file ter-stage (`git diff --cached --name-only`) untuk memastikan **tidak ada** file rahasia/kredensial (`.env`, `.env.local`, `*.keystore`, `keystore.properties`, service-role key, token pribadi, maupun data pegawai nyata) yang ikut ter-commit.
   - Dilarang keras menjalankan `git push --force` atau mengubah riwayat commit yang sudah ada di remote tanpa persetujuan eksplisit pengguna.

## Aturan UI/UX

- Mobile-first untuk pegawai dan desktop-first untuk admin.
- Dukung Bahasa Indonesia, Bahasa Arab, RTL, light mode, dark mode, dan print A4.
- Gunakan Plus Jakarta Sans (weight 700) untuk heading, Inter (weight 400) untuk body dan elemen numerik, serta Cairo untuk huruf Arab.
- Gunakan Design System resmi PWA Tahfidz At Tibyan berbasis token batu hangat (`--nx-*`): kanvas tenang warm-stone (`--nx-canvas`), permukaan bersih (`--nx-surface`), garis batas rambut presisi (`--nx-hairline`), tipografi berbobot tegas (`--nx-text`, `nx-tabular` untuk angka/keuangan), tombol pil dengan efek sentuh (*tap shrink/mendelep* `transform: scale(0.98)`), serta tanpa efek bayangan ganda maupun cekungan neumorphic (rujukan resmi: `Design System — Nusuk Style.md`).
- Setiap halaman wajib memiliki loading, empty, error, retry, success feedback, dan confirmation untuk aksi irreversibel.

## Aturan Coding

- Domain-oriented organization.
- Semua data domain memakai TypeScript type, bukan `any`.
- Query Supabase berada di service/data layer.
- Pure function berada di `utils` tanpa side effect UI.
- Komponen reusable memakai named export.
- Page baru lazy-loaded dan dilindungi berdasarkan role/scope.
- Jangan membuat duplicate interface jika type sudah tersedia.
- Error handling harus informatif tanpa membocorkan rahasia atau stack trace.

## Format Laporan Checkpoint

Setiap selesai tugas, laporkan:

- Ringkasan implementasi.
- File dibuat/diubah/dihapus.
- Migration dan RLS yang ditambahkan.
- Command yang dijalankan.
- Hasil typecheck, lint, test, dan build.
- Status verifikasi kesehatan push notification pada PWA dan `android.apk`.
- Status pembaruan dan kompilasi file Android APK (`Tibyan-Employee-Hub.apk`).
- Status commit & push GitHub (branch, commit hash, serta ringkasan Ditambahkan / Diubah / Dikurangi).
- Risiko, asumsi, dan keputusan yang masih membutuhkan persetujuan.
- Cara menjalankan atau menguji hasilnya.

Jika ada konflik antar-dokumen, jangan memilih secara diam-diam. Tandai konflik tersebut, gunakan ADR/security baseline bila berlaku, dan minta keputusan product owner.
