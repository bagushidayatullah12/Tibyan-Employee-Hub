# Kontrak API — Tibyan Employee Hub

> Status: kontrak konseptual; sesuaikan dengan generated Supabase types dan Edge Function implementation.

## Konvensi

Base URL Edge Functions: `/functions/v1`. Semua request memakai JWT kecuali endpoint rekrutmen publik. Response sukses memakai `{ data, meta }`; error memakai `{ error: { code, message, details? }, request_id }`. Mutation sensitif membawa `idempotency_key`.

## Endpoint inti

| Method | Path | Tujuan |
|---|---|---|
| GET | `/me` | Profil, role, scope |
| GET/POST/PATCH | `/employees` | Directory dan profile |
| POST | `/imports/employees/validate` | Dry-run import |
| POST | `/documents/upload-session` | Signed upload session |
| POST | `/documents/:id/verify` | Verifikasi/reject |
| POST | `/leave-requests` | Ajukan cuti/izin |
| POST | `/approval-instances/:id/action` | Approve/reject/delegate |
| POST | `/payroll/imports/validate` | Parse dan validasi xlsx/csv |
| POST | `/payroll/imports/:id/publish` | Terbitkan paycheck |
| POST | `/paychecks/:id/cancel` | Batalkan dengan alasan |
| POST | `/paychecks/:id/reissue` | Terbitkan ulang |
| GET | `/fingerprint/devices` | Device health |
| POST | `/fingerprint/events/ingest` | Ingest event gateway |
| POST | `/gateway/heartbeat` | Heartbeat gateway |
| GET | `/reports/:report_type` | Report scoped |
| GET | `/public/jobs` | Lowongan publik |
| POST | `/public/jobs/:id/applications` | Lamaran tanpa login |
| POST | `/push-subscriptions` | Register browser push |

## Contoh ingest fingerprint

```json
{
  "device_id": "device-ikhwan-01",
  "events": [
    {
      "transaction_id": "p208-2026-000001",
      "device_user_id": "017",
      "occurred_at_local": "2026-10-22T07:01:22+07:00",
      "verification": "fingerprint",
      "raw_hash": "sha256..."
    }
  ],
  "cursor": "opaque-cursor",
  "idempotency_key": "gateway-batch-uuid"
}
```

Server memverifikasi gateway, device scope, timestamp, duplicate transaction, dan mapping `device_user_id`. Event unknown masuk quarantine, bukan dipaksa menjadi pegawai.

## Contoh import payroll

```json
{
  "period_id": "hijri-1448-03",
  "file_hash": "sha256...",
  "match_strategy": "employee_name_then_manual_resolution",
  "dry_run": true
}
```

Publish hanya tersedia bila blocking errors = 0. Semua action mengembalikan `request_id` untuk audit/troubleshooting.

## Error codes

`AUTH_REQUIRED`, `FORBIDDEN_SCOPE`, `VALIDATION_ERROR`, `DUPLICATE_IDEMPOTENCY`, `UNKNOWN_DEVICE_USER`, `IMPORT_BLOCKED`, `PAYCHECK_LOCKED`, `WORKFLOW_INVALID_TRANSITION`, `FILE_TOO_LARGE`, `DEVICE_UNHEALTHY`, `RATE_LIMITED`, `INTERNAL_ERROR`.
