# Data Dictionary — Tibyan Employee Hub

Dokumen ini adalah kontrak konseptual. Nama kolom final harus disinkronkan dengan migration dan generated TypeScript types.

## Konvensi

Semua tabel utama memakai UUID kecuali kode bisnis yang membutuhkan string. Waktu disimpan UTC dan ditampilkan Asia/Jakarta. Data tenant memiliki `institution_id`. Record penting memiliki `created_at`, `updated_at`, dan actor fields. Penghapusan data sensitif menggunakan soft delete atau status, bukan hard delete tanpa prosedur.

## Entitas utama

| Entitas | Field inti | Catatan |
|---|---|---|
| institutions | id, name, slug, branch_type, address, active | Ikhwan dan Akhwat |
| profiles | id, auth_user_id, employee_id, full_name, email, phone, status | Identitas login dan profil |
| employees | id, employee_code, NIK, NIP, full_name, birth_data, gender, marital_status, status | Canonical employee record |
| divisions | id, institution_id, name, parent_id, active | Hierarki extensible |
| units | id, division_id, name, parent_id, active | Unit/departemen |
| positions | id, name, level, approval_scope, active | Master jabatan |
| employee_assignments | employee_id, institution_id, unit_id, position_id, manager_id, effective_from, effective_to, is_primary | Satu cabang, beberapa unit |
| employee_history | employee_id, change_type, before_json, after_json, effective_date, reason, approved_by | Append-only history |
| employee_documents | employee_id, category, file_path, file_name, mime_type, size_bytes, expires_at, verification_status | Private Storage |
| employment_contracts | employee_id, contract_no, type, start_date, end_date, status, file_id | Multi-contract history |
| leave_types | code, name, quota_rule, requires_attachment | Konfigurasi cuti |
| leave_balances | employee_id, leave_type_id, period_id, entitlement, used, remaining | Dihitung server-side |
| leave_requests | employee_id, leave_type_id, start_date, end_date, reason, status, attachment_id | Workflow approval |
| approval_instances | entity_type, entity_id, current_step, status | Snapshot workflow |
| payroll_periods | hijri_month, hijri_year, gregorian_start, gregorian_end, status | Periode Hijriah |
| payroll_imports | period_id, file_path, row_count, valid_count, error_count, status | Staging/import |
| payroll_rows | import_id, employee_id, source_name, earnings_json, deductions_json, gross, net, error_json | Hasil parsing |
| paychecks | employee_id, period_id, paycheck_no, gross, deductions, net, status, published_at, locked_at | Snapshot diterbitkan |
| paycheck_items | paycheck_id, category, code, label, amount, direction | Pendapatan/potongan |
| fingerprint_devices | institution_id, name, vendor, model, local_identifier, status, last_heartbeat | Solution P208 |
| fingerprint_employee_mappings | device_id, device_user_id, employee_id, verified_at | Mapping wajib |
| fingerprint_raw_events | device_id, transaction_id, device_user_id, occurred_at, raw_payload, processing_status | Idempotency source |
| attendance_records | employee_id, device_event_id, check_type, occurred_at, source, status | Hasil normalisasi |
| performance_reviews | cycle_id, employee_id, reviewer_id, score, grade, notes, status, released_at | Kinerja |
| job_postings | title, institution_id, unit_id, deadline, headcount, status | Public recruitment |
| applications | job_id, application_no, applicant_name, email, cv_path, status | Tanpa akun pelamar |
| announcements | title, body, target_scope, starts_at, ends_at, mandatory_read | Komunikasi |
| notifications | recipient_id, type, title, body, read_at, entity_ref | In-app/push |
| audit_logs | actor_id, action, entity_type, entity_id, before_json, after_json, reason, created_at | Immutable |

## Aturan sensitif

NIK, KK, rekening, dokumen kesehatan, dan file kontrak tidak boleh muncul di log biasa. Gunakan masking pada list, signed URL berumur pendek, dan RLS. Field payroll yang telah dikunci diperlakukan sebagai snapshot; koreksi memakai reissue.
