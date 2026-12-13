# Matriks Hak Akses — Tibyan Employee Hub

## 1. Definisi Scope dan Otorisasi

Sistem mengadopsi prinsip **Default-Deny** (akses ditolak kecuali secara eksplisit diizinkan):
- `Y`: Izin penuh (CRUD) sesuai scope institusi/penugasan.
- `R`: Izin baca (*Read-only*) sesuai scope institusi/divisi/unit.
- `A`: Hak persetujuan (*Approval*) sesuai tingkatan hierarki alur kerja.
- `O`: Hak akses mandiri (*Self-service / Own record only*).
- `-`: Ditolak mutlak (*Forbidden*).

Scope dapat berupa:
1. **Global**: Lintas institusi (Kampus Ikhwan dan Kampus Akhwat). Catatan: **`Admin HR`** memiliki akses operasional **Lintas Cabang Yayasan** (Ikhwan & Akhwat) khusus untuk Data Master Pegawai, Organisasi, Kontrak, Dokumen, Presensi, serta Manajemen & Provisioning Akun Non-Privileged, namun tetap tidak dapat mengubah Konfigurasi Tenant, tidak dapat melakukan mutasi langsung `role_assignments`, dan tidak dapat mengubah akun `Super Admin` maupun `Pembina Yayasan`.
2. **Institution**: Terisolasi pada cabang penugasan (Ikhwan atau Akhwat).
3. **Division**: Terisolasi pada divisi struktural (misal: Divisi Akademik).
4. **Unit**: Terisolasi pada unit kerja (misal: Unit Tahfizh & Diniyah).
5. **Self**: Terisolasi pada data pribadi pegawai yang bersangkutan.

---

## 2. Matriks Hak Akses 10 Peran (Final Implemented)

| Modul Aplikasi | Super Admin | Pembina Yayasan | Admin HR | Admin Payroll | Pimpinan Pesantren | Kepala Cabang | Kepala Divisi | Kepala Unit | Recruiter | Pegawai |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Konfigurasi Tenant & Sistem** | Y | R | - | - | - | - | - | - | - | - |
| **Dashboard** | Sistem | Agregat | HR Yayasan | Payroll | Pimpinan | Cabang | Divisi | Unit | Rekrutmen | Mandiri |
| **Master Organisasi** | Y | R | Y Lintas | - | R Cabang | Y Cabang | - | - | - | - |
| **Profil Pegawai (Master)** | Y | R Lintas | Y Lintas | R Terbatas | R Cabang | R Cabang | R Divisi | R Unit | - | O Pribadi |
| **Dokumen Pegawai** | Y | R Lintas | Y Lintas | - | R Cabang | R Cabang | - | - | - | O / Upload |
| **Verifikasi Dokumen** | Y | - | Y Lintas | - | - | - | - | - | - | - |
| **Kontrak Kerja (PKWT/PKWTT)** | Y | R Lintas | Y Lintas | - | R Cabang | R Cabang | - | - | - | O Pribadi |
| **Ajukan Izin/Cuti** | Y | - | Y Lintas | - | Y Cabang | Y Cabang | Y Divisi | Y Unit | - | O Pribadi |
| **Persetujuan Cuti** | Y | Tingkat 3 | Final Yayasan | - | Tingkat 2 | Final Cabang | Tahap 2 | Tahap 1 | - | - |
| **Kuota Cuti** | Y | R Lintas | Y Lintas | - | R Cabang | R Cabang | R Divisi | R Unit | - | R Pribadi |
| **Impor & Validasi Payroll** | Y | - | - | Y Cabang | - | - | - | - | - | - |
| **Publish & Kunci Paycheck** | Y | - | - | Y Cabang | - | - | - | - | - | - |
| **Lihat & Cetak Paycheck** | Y | R Agregat | - | R Cabang | - | - | - | - | - | O Pribadi |
| **Presensi & Mesin Solution P208**| Y | R Lintas | Y Lintas | - | R Cabang | R Cabang | R Divisi | R Unit | - | O Pribadi |
| **Penilaian Kinerja** | Y | R Lintas | Y Lintas | - | R Cabang | R Cabang | Penilai Divisi| - | - | O Pribadi |
| **Rekrutmen & Pelamar** | Y | R Lintas | Y Cabang | - | R Cabang | R Cabang | Reviewer Div | - | Y Pengelola | - |
| **Pengumuman Resmi** | Y | Y Maklumat | Y Lintas | - | Y Cabang | Y Cabang | - | - | - | R Pribadi |
| **Laporan Terpadu** | Y | Y Lintas | Y Lintas | Y Gaji | Y Cabang | Y Cabang | Y Divisi | Y Unit | - | - |
| **Audit Log Trail** | Y | R Lintas | R Lintas | - | - | - | - | - | - | - |
| **Migrasi Data & UAT** | Y | Signoff | Review Lintas| - | - | - | - | - | - | - |

---

## 3. Penegakan Otorisasi (Enforcement Boundaries)

1. **PostgreSQL Row Level Security (RLS)**:
   - Menjadi *security boundary* utama dan mutlak.
   - Query client-side tidak dapat memintas pembatasan RLS meskipun token JWT valid.
   - Fungsi security-definer (`auth_profile_id()`, `is_super_admin()`, `has_role_code()`, `get_active_institution_id()`) menghindari *circular recursion*.
2. **Client-Side Scope Resolver (`canAccessModule`)**:
   - Menolak akses secara default (*returns false*) jika modul tidak terdaftar pada izin peran pengguna.
   - Mengendalikan pembentukan menu sidebar sehingga 0 tautan terlarang/dead links yang tampil pada antarmuka.
3. **Route Guards & Direct URL Defense (`ScopeGuard` & `ProtectedRoute`)**:
   - Direct URL injection ke rute administratif oleh Pegawai biasa langsung dialihkan ke fallback atau layar *Akses Dibatasi*.
4. **Immutability Policy**:
   - `audit_logs` bersifat append-only; update dan delete diblokir di tingkat RLS dan trigger database.
