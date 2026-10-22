# Spesifikasi Gateway Lokal — Solution P208

## Tujuan

Gateway adalah service yang berjalan pada komputer always-on di cabang Ikhwan dan Akhwat. Gateway membaca transaksi mesin Solution P208 melalui SDK/API vendor yang resmi, menyimpan outbox lokal, dan mengirimkan event ke backend. Browser tidak berkomunikasi langsung dengan mesin.

## Batasan penting

Model perangkat diketahui: Solution P208. Dokumentasi SDK/API belum tersedia. Karena itu endpoint, protokol, port, format event, autentikasi, dan metode polling tidak boleh ditebak. Implementasikan adapter interface, mock adapter, diagnostic tool, dan konfigurasi yang dapat diganti setelah dokumentasi vendor diterima.

## Komponen

```text
P208 (LAN) → Adapter Vendor → Normalizer → Local SQLite Outbox
        → Retry Worker → HTTPS Edge Function → PostgreSQL
```

Gateway menyimpan device ID, cabang, cursor/last event, transaction ID, device user ID, waktu lokal, raw payload terenkripsi/terproteksi, parse status, attempt count, last error, dan sent_at.

## Operasional

- Poll target sekitar satu menit, atau gunakan push SDK jika tersedia.
- Saat internet putus, outbox terus menerima event.
- Retry exponential backoff dengan dead-letter queue.
- Heartbeat minimal setiap satu menit ketika online.
- Auto-start saat komputer boot.
- Log rotation dan health endpoint lokal.
- Tidak menyimpan service-role key di source code.
- TLS outbound dan allowlist endpoint.

## Mapping

Admin HR memetakan `device_user_id` ke employee code. Event tanpa mapping masuk quarantine dan tidak membuat pegawai otomatis. Perubahan mapping diaudit dan memiliki effective date.

## Acceptance test

1. Event baru terbaca.
2. Event duplikat tidak menghasilkan presensi ganda.
3. Event offline terkirim setelah internet kembali.
4. Unknown ID terlihat di dashboard.
5. Gateway restart tanpa kehilangan outbox.
6. Device health dan last sync tampil per cabang.
7. SDK vendor nyata diuji sebelum status production-ready.
