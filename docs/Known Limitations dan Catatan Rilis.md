# Batasan Teknis (Known Limitations) dan Catatan Rilis — Tibyan Employee Hub

Dokumen ini mendokumentasikan batasan teknis yang disengaja (*by design*), asumsi arsitektur, dan item yang ditunda untuk rilis versi v1.0.0 sesuai kesepakatan tata kelola project (*AGENTS.md*).

---

## 1. Integrasi Perangkat Solution P208 (Adapter Hardware)

- **Status Saat Ini**: Modul gateway telah mengimplementasikan arsitektur *adapter-first* lengkap: interface `FingerprintAdapter`, `MockSolutionP208Adapter`, *local outbox buffer*, *dead-letter quarantine*, dan *heartbeat monitor*.
- **Batasan**: Sesuai mandat wajib **AGENTS.md**, coding agent DILARANG mengarang endpoint, port, protokol biner, atau SDK payload Solution P208. Implementasi adapter vendor nyata secara resmi ditandai sebagai **BLOCKED** hingga unit fisik Solution P208 dan dokumentasi SDK resmi vendor tersedia untuk diuji langsung di LAN cabang Ikhwan dan Akhwat.
- **Dampak Operasional**: Seluruh alur data, normalisasi masuk/pulang, dan pelaporan presensi telah siap 100% dan teruji menggunakan mock adapter.

---

## 2. Saluran Notifikasi (In-App & PWA Push vs WhatsApp/Email)

- **Status Saat Ini**: Notifikasi mencakup *In-App Notification Center* dengan ikon lonceng, badge unread, dan *PWA Web Push* berizin aman (*permission-safe*).
- **Batasan**: Saluran notifikasi eksternal seperti WhatsApp Gateway atau email SMTP sengaja tidak diaktifkan pada rilis v1.0.0 untuk mencegah biaya API pihak ketiga yang tidak terduga dan risiko spam nomor pengurus.
- **Rencana Mendatang**: Konektor WhatsApp Gateway yayasan akan dievaluasi setelah 3 bulan operasional pertama jika dibutuhkan pimpinan.

---

## 3. Batasan Ukuran dan Tipe Berkas Dokumen

- **Batas Ukuran**: Maksimal **5 MB** per dokumen kepegawaian.
- **Format Didukung**: PDF (`application/pdf`), JPEG (`image/jpeg`), PNG (`image/png`), dan Word (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`).
- **Penyimpanan**: Disimpan pada bucket privat Supabase Storage dengan akses wajib menggunakan *signed URL* yang memiliki masa berlaku terbatas (maksimal 15 menit).

---

## 4. Penentuan Awal Bulan Hijriah pada Penggajian

- **Mekanisme**: Modul penggajian mengadopsi kalender Hijriah sebagai periode utama (misal: *Rabiul Awal 1448 H*).
- **Catatan**: Penentuan tanggal 1 bulan Hijriah mengikuti kalender hisab hisab/rukyah resmi yang ditetapkan oleh Yayasan Ponpes At Tibyan. Admin Payroll dapat menyesuaikan tanggal rentang hari penggajian jika terdapat selisih satu hari penetapan hilal.

---

## 5. Kapabilitas Offline Progressive Web App (PWA)

- **Fungsi Offline**: PWA menyimpan *application shell*, ikon, font, dan riwayat terakhir yang dibuka secara lokal melalui Service Worker dan IndexedDB/Dexie.
- **Batasan**: Transaksi yang memerlukan verifikasi server atau otorisasi RLS (seperti penerbitan paycheck, approval cuti, atau upload berkas baru) memerlukan koneksi internet aktif.
