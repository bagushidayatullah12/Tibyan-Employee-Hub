# Security dan Privacy Baseline

## Data sensitif

NIK, KK, rekening, dokumen keluarga/kesehatan, kontrak, paycheck, dan data kinerja dikategorikan sensitif. Akses dibatasi role dan scope. Data pelamar juga diperlakukan sebagai data personal.

## Kontrol wajib

- Supabase Auth + session expiry.
- RLS setiap tabel.
- Privilege escalation defense pada profile/role.
- Private Storage + signed URL berumur pendek.
- Masking pada list dan log.
- TLS, CSP, HSTS, CORS allowlist, X-Frame-Options.
- Rate limiting pada rekrutmen publik dan upload.
- Validasi MIME, extension, ukuran 5 MB, dan nama file.
- Audit immutable untuk read/download dokumen sensitif, perubahan payroll, approval, role, dan mapping fingerprint.
- Backup terenkripsi dan uji restore.

## Privacy lifecycle

Kumpulkan hanya data yang dibutuhkan. Beri alasan penggunaan dan scope akses. Simpan riwayat sesuai kebijakan yayasan. Nonaktifkan akun saat pegawai resign/nonaktif, tetapi pertahankan record legal/audit yang diperlukan. Retensi dan penghapusan final harus disetujui pemilik data dan kebijakan yayasan.

## Threat model singkat

Ancaman utama: privilege escalation, tenant leakage, URL dokumen bocor, import payroll salah, duplicate fingerprint, gateway dicuri, spam rekrutmen, XSS dari pengumuman, dan perubahan audit. Mitigasi: RLS, signed URL, validation/dry-run, idempotency, secret isolation, sanitization, rate limit, immutable log, dan review akses berkala.

## Respons insiden

Bekukan akun/token yang terdampak, simpan bukti, batasi akses, periksa audit, pulihkan service, lakukan root-cause analysis, dan dokumentasikan keputusan. Jangan mengubah atau menghapus audit log.
