# Runbook Deployment dan Operasi

## Komponen

Frontend di Vercel; Supabase untuk PostgreSQL, Auth, Realtime, Storage, Edge Functions; gateway pada komputer always-on tiap cabang. Gunakan staging dan production terpisah.

## Pre-deploy

Jalankan `typecheck`, lint, unit/integration test, RLS test, migration check, build, dan smoke test. Pastikan environment variable client hanya URL dan anon key. Service role/gateway secret berada di secret manager.

## Database

Migration baru tidak mengedit migration lama. Backup sebelum migration production. Jalankan migration staging, verifikasi schema/types/RLS, lalu production dalam maintenance window. RLS failure harus menghentikan release.

## Frontend

Build Vite, deploy ke Vercel, aktifkan SPA rewrite, security headers, immutable asset cache, dan no-cache service worker. Update PWA memakai prompt, bukan force reload saat user aktif.

## Gateway

Install sebagai service auto-start. Set device config, institution, endpoint, secret reference, poll interval, local outbox path, dan log path. Uji LAN ke P208, test event, heartbeat, offline/reconnect, dan duplicate handling.

## Rollback

Frontend rollback ke deployment Vercel sebelumnya. Migration memakai forward-fix; jangan menghapus data dengan rollback buta. Gateway dapat kembali ke adapter versi sebelumnya, tetapi outbox tetap dipertahankan. Paycheck yang sudah lock hanya dibatalkan melalui workflow, bukan direct database edit.

## Monitoring

Pantau Supabase errors, auth failures, RLS violations, storage errors, Edge Function latency, gateway heartbeat, pending queue, unknown fingerprint IDs, import failures, push delivery, dan backup status.

## Insiden

Catat waktu, scope, request ID, gejala, dampak, tindakan containment, root cause, dan follow-up. Jangan menghapus audit/log untuk membersihkan insiden.
