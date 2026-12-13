# Panduan Teknis Lokal & Build — Tibyan Employee Hub

> **Versi Terkini:** Web/PWA Production + Android Native APK **v1.17 (`versionCode 18`, Target SDK 36 / Android 16)**

Panduan ini mencakup persiapan lingkungan lokal, struktur direktori aktual, perintah verifikasi kualitas, dan prosedur resmi kompilasi **Web/PWA** serta **Android Native APK**.

---

## 1. Persyaratan Lingkungan

### Untuk Pengembangan Web / PWA
- **Node.js** `>= 20` (direkomendasikan v22 LTS)
- **npm** `>= 10`
- **Git**
- **Supabase CLI** *(opsional, untuk manajemen migrasi & Edge Functions)*

### Tambahan untuk Kompilasi Android Native APK (`npm run apk:build`)
- **JDK 21** (dikonfigurasi pada `scripts/build-android-apk.ps1`)
- **Android SDK** dengan platform **API 36** (`compileSdkVersion = 36`, `targetSdkVersion = 36`, `minSdkVersion = 24`)
- **Keystore rilis produksi** `android/app/tibyan-release.keystore` beserta konfigurasi lokal `android/keystore.properties` (diabaikan oleh Git; jangan pernah di-commit)

---

## 2. Struktur Direktori Aktual

```text
Tibyan Employee Hub/
├── src/
│   ├── components/      # 109 komponen UI (layout, common, ui, feedback, motion, notifications, leave, permission, dll.)
│   ├── data/            # Katalog taksonomi navigasi, konfigurasi referensi & data simulasi non-produksi
│   ├── hooks/           # 14 custom hooks (useNotificationsFeed, useActivePrayerTheme, useQiblaCompass, dll.)
│   ├── lib/             # Konfigurasi & klien Supabase (src/lib/supabase.ts)
│   ├── modules/         # 11 modul domain (auth, employees, organization, leave, contracts, documents, payroll, fingerprint, dashboard, audit, reports)
│   ├── pages/           # 37 halaman lazy-loaded (admin/, employee/, announcements/, audit/, auth/, notifications/, public/, reports/, shared/, common/)
│   ├── routes/          # React Router v7, ProtectedRoute, ScopeGuard, RouteScrollReset (anti-flash Suspense)
│   ├── services/        # 21 service layer (Supabase query, Web Push, Capacitor bridge, cloudSync, verification, dll.)
│   ├── stores/          # 6 Zustand stores (auth, UI/theme/locale, native modal, prayer location, dev simulator, UX flags)
│   ├── test/            # 185 suite uji Vitest + setup.ts
│   ├── types/           # Kontrak tipe TypeScript domain (tanpa `any`)
│   ├── utils/           # 38 pure utilities (motionEngine GPU, routePreloader, scrollReset, notificationSound, offlineMutationQueue, pdfGenerator, qrSvg, prayerTimes, dll.)
│   └── workers/         # Web Worker komputasi (Qibla & fuzzy search)
├── supabase/
│   ├── migrations/      # 62 SQL migrations (001 s.d. 062) dengan RLS tenant isolation
│   └── functions/       # 3 Edge Functions (push-dispatch, push-poll, push-test) + _shared
├── android/
│   ├── app/
│   │   ├── build.gradle                     # Konfigurasi versi APK & signing v1–v4
│   │   └── src/main/
│   │       ├── AndroidManifest.xml          # Permission aman Play Protect + FGS remoteMessaging|dataSync
│   │       ├── java/id/sch/attibyan/employeehub/  # 13 kelas Java native (push, job, poller, alarm sholat, kompas, biometrik, JS bridge)
│   │       └── res/raw/                     # 6 file MP3 ringtone notifikasi kustom
│   └── variables.gradle                     # minSdk 24, compileSdk 36, targetSdk 36
├── public/
│   ├── sw.js            # PWA Service Worker (Web Push + isolasi akun + auto-retract shade)
│   ├── sounds/          # 6 file MP3 ringtone untuk Web/PWA
│   ├── version.json     # Manifest versi otomatis sinkron dengan android/app/build.gradle
│   └── tibyan-employee-hub.apk  # Artefak unduhan APK dalam portal
├── scripts/             # 8 script build, manifest versi, sitemap, badge, & setup Web Push
└── docs/                # Dokumentasi teknis, panduan vibe coder (CODEBASE_GUIDE.md), runbook, dan checklist
```

---

## 3. Menjalankan & Memverifikasi Secara Lokal

### Instalasi & Server Pengembangan
```bash
npm install
npm run dev
```
Aplikasi berjalan di `http://localhost:5173`. Di mode pengembangan, Vite mem-proxy `/supabase-api` ke endpoint Supabase resmi dengan pelindung circuit-breaker agar console tetap bersih saat offline.

### Pengaturan Environment Variables
Buat file `.env.local` (diabaikan oleh Git):
```env
VITE_SUPABASE_URL=https://gclbfgszstthdsbtwsjg.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY_SUPABASE>
VITE_VAPID_PUBLIC_KEY=<VAPID_PUBLIC_KEY_OPSIONAL>
```
> **Peringatan Keamanan**: Jangan pernah menaruh `SUPABASE_SERVICE_ROLE_KEY`, private VAPID key, atau secret gateway Solution P208 di file frontend maupun `.env` yang dipublikasikan.

### Daftar Skrip `package.json`

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Menjalankan server pengembangan Vite (`localhost:5173`) |
| `npm run typecheck` | Pemeriksaan ketat TypeScript (`tsc --noEmit`) |
| `npm run lint` | Pemeriksaan ESLint pada seluruh direktori `src/` |
| `npm test` | Menjalankan seluruh 185 suite Vitest (`vitest run`) |
| `npm run test:watch` | Mode watch Vitest untuk pengembangan interaktif |
| `npm run build` | Generate `public/sitemap.xml` & `public/version.json` → `tsc --noEmit` → `vite build` |
| `npm run verify` | Menjalankan `typecheck`, `lint`, `test`, dan `build` berurutan |
| `npm run cap:sync` | `npm run build` lalu menyinkronkan aset web ke proyek Capacitor Android |
| `npm run apk:build` | Pipeline resmi rilis produksi APK (`scripts/build-android-apk.ps1`) |

---

## 4. Prosedur Kompilasi Android Native APK (`npm run apk:build`)

Perintah `npm run apk:build` menjalankan 4 tahap otomatis:
1. **Build Web Produksi**: Menjalankan `npm run build` (termasuk sinkronisasi `public/version.json` dengan `versionCode`/`versionName` pada `android/app/build.gradle`).
2. **Sinkronisasi Capacitor & Hardening Origin**: Menjalankan `npx cap sync android` lalu menerapkan kembali allowlist origin ketat pada `android/app/src/main/res/xml/config.xml` (`https://localhost`, `https://*.supabase.co`, `https://*.vercel.app`).
3. **Kompilasi Gradle Release**: Menjalankan `gradlew.bat clean assembleRelease --no-daemon` dengan tanda tangan produksi v1+v2+v3+v4 (`tibyan-release.keystore`) serta `lintVitalRelease`.
4. **Distribusi 3 Artefak Identik**: Menyalin APK hasil kompilasi ke:
   - `Tibyan-Employee-Hub.apk` (root workspace)
   - `public/tibyan-employee-hub.apk` (tautan unduh di dalam aplikasi)
   - `dist/tibyan-employee-hub.apk` (bundle deploy hosting)

---

## 5. Daftar Cek Wajib Sebelum Selesai Perubahan

Sesuai [AGENTS.md](AGENTS.md), sebelum menyelesaikan setiap unit pekerjaan:
1. Jalankan `npm run typecheck` dan `npm run lint` hingga 0 error.
2. Jalankan pengujian penuh `npm test` — pastikan seluruh suite **push notification** (`mobileWebPushPipeline.test.ts`, `pushNotificationDeepRootCauseFix.test.ts`, `notificationRingtone.test.ts`, `prayerPushNotifications.test.tsx`), **transisi & scroll** (`seamlessMenuTransitions.test.tsx`, `routeScrollReset.test.tsx`), serta **keamanan** (`securityHardeningRemediation.test.ts`) lulus 100%.
3. Bila ada perubahan kode aplikasi/UI/konfigurasi, jalankan `npm run apk:build` dan verifikasi ketiga artefak APK memiliki ukuran serta hash SHA-256 yang identik.
