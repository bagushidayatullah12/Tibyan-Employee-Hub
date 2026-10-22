# Matriks Hak Akses — Tibyan Employee Hub

## Scope

`Y` berarti boleh sesuai scope; `R` read-only; `A` approve; `O` hanya milik sendiri; `-` tidak boleh. Scope dapat berupa seluruh yayasan, cabang, divisi, unit, bawahan berdasarkan assignment, atau record milik sendiri. RLS wajib menegakkan matriks ini.

| Modul | Super Admin | Pembina | Admin HR | Admin Payroll | Kepala Divisi | Kepala Unit | Pegawai |
|---|---:|---:|---:|---:|---:|---:|---:|
| Konfigurasi tenant/role | Y | R | - | - | - | - | - |
| Dashboard gabungan | Y | Y | R | R | - | - | - |
| Master organisasi | Y | R | Y | R | R | R | - |
| Semua profil pegawai | Y | Y | Y | R terbatas | R divisi | R unit | O |
| Dokumen sensitif | Y | sesuai policy | Y | - | - | - | O dokumen sendiri |
| Verifikasi dokumen | Y | - | Y | - | - | - | - |
| Kontrak | Y | R | Y | R terkait | R scope | R scope | O |
| Ajukan izin/cuti | Y | - | Y | - | O bawahan | O bawahan | O |
| Approve cuti | Y | kondisi tertentu | Y final | - | A | A tahap awal | - |
| Kuota cuti | Y | R | Y | - | R | R | R sendiri |
| Import payroll | Y | - | R | Y | - | - | - |
| Publish/lock paycheck | Y | - | - | Y | - | - | - |
| Lihat paycheck | Y | policy | R scope | Y scope | R scope | R scope | O |
| Presensi | Y | Y | Y | R | R scope | R scope | O |
| Mapping fingerprint | Y | - | Y | - | - | - | - |
| Penilaian kinerja | Y | R | R | - | Y sebagai reviewer | R | O setelah release |
| Rekrutmen | Y | R | Y | - | Y posisi terkait | - | - |
| Pengumuman | Y | Y | Y | - | Y scope | Y scope | R |
| Audit log | Y | R | Y | R payroll | R scope | R scope | - |

## Aturan

Akses baca tidak otomatis memberi akses edit. Admin tidak dapat menaikkan role sendiri. Pembina hanya menjadi approver bila rule jabatan/kondisi mengharuskannya. Kepala Divisi menilai pegawai sesuai assignment efektif. Super Admin lintas cabang tetap tercatat dalam audit.
