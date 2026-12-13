# scripts/run-supabase-migration.ps1
# Wizard Interaktif Opsi A (Lokal & Aman — Tanpa Docker, Tanpa Menyimpan Rahasia ke Disk)
# Memindahkan 100% Skema, Akun Auth (termasuk hash password), Data Pegawai & Transaksi,
# dan File Storage dari Supabase LAMA (bijibaewmhlbnzgnyuoe) ke Supabase BARU (gclbfgszstthdsbtwsjg).

param(
    [switch]$DryRun,
    [switch]$VerifyOnly,
    [switch]$SkipMigrations,
    [switch]$SkipStorage,
    [switch]$Force
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function ConvertFrom-SecureInput {
    param([System.Security.SecureString]$SecureValue)
    if ($null -eq $SecureValue) { return "" }
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim()
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

Write-Host ""
Write-Host "=====================================================================" -ForegroundColor Cyan
Write-Host "  TIBYAN EMPLOYEE HUB — WIZARD MIGRASI SUPABASE PENUH (OPSI A)       " -ForegroundColor Yellow
Write-Host "  Sumber : bijibaewmhlbnzgnyuoe -> Target : gclbfgszstthdsbtwsjg     " -ForegroundColor Cyan
Write-Host "=====================================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Keamanan Terjamin:" -ForegroundColor Green
Write-Host "  - Berjalan 100% di komputer Anda (tanpa Docker & tanpa pg_dump)." -ForegroundColor White
Write-Host "  - Semua kredensial hanya disimpan sementara di RAM & langsung dihapus selesai proses." -ForegroundColor White
Write-Host "  - Database LAMA hanya dibaca (READ-ONLY) dan tidak pernah diubah." -ForegroundColor White
Write-Host ""

Write-Host "Cara menyalin Connection String (Session Pooler — Port 5432, IPv4-compatible):" -ForegroundColor Yellow
Write-Host "  1. Buka Supabase Dashboard proyek -> klik tombol 'Connect' di bagian atas." -ForegroundColor Gray
Write-Host "  2. Pilih tab 'Connection String' -> Method: 'Session pooler' -> Type: 'URI'." -ForegroundColor Gray
Write-Host "  3. Salin URI mentahnya apa adanya (biarkan [YOUR-PASSWORD] tetap ada —" -ForegroundColor Gray
Write-Host "     wizard akan meminta password secara terpisah & meng-encode karakter khusus otomatis!)." -ForegroundColor Gray
Write-Host ""

$oldDbUriRaw = (Read-Host -Prompt "1a. Tempel Session Pooler URI proyek LAMA (bijibaewmhlbnzgnyuoe)").Trim()
$oldDbPwdSec = Read-Host -Prompt "1b. Masukkan Database Password proyek LAMA (kosongkan jika sudah terisi di URI)" -AsSecureString

Write-Host ""
$newDbUriRaw = (Read-Host -Prompt "2a. Tempel Session Pooler URI proyek BARU (gclbfgszstthdsbtwsjg)").Trim()
$newDbPwdSec = Read-Host -Prompt "2b. Masukkan Database Password proyek BARU (kosongkan jika sudah terisi di URI)" -AsSecureString

$oldServiceKey = ""
$newSecretKey = ""
if (-not $DryRun -and -not $VerifyOnly -and -not $SkipStorage) {
    Write-Host ""
    Write-Host "Kunci Admin untuk menyalin file Storage (dokumen/avatar/lampiran cuti):" -ForegroundColor Yellow
    Write-Host "  - Proyek LAMA : Dashboard -> Settings -> API Keys -> Legacy 'service_role' (atau Secret key)" -ForegroundColor Gray
    Write-Host "  - Proyek BARU : Dashboard -> Settings -> API Keys -> Secret keys ('sb_secret_...')" -ForegroundColor Gray
    Write-Host "  (Tekan Enter kosong jika Anda yakin Storage proyek lama belum berisi file apa pun)" -ForegroundColor Gray
    Write-Host ""
    $oldKeySec = Read-Host -Prompt "3. Tempel OLD_SUPABASE_SERVICE_KEY (proyek LAMA)" -AsSecureString
    $newKeySec = Read-Host -Prompt "4. Tempel NEW_SUPABASE_SECRET_KEY  (proyek BARU sb_secret_...)" -AsSecureString
    $oldServiceKey = ConvertFrom-SecureInput $oldKeySec
    $newSecretKey = ConvertFrom-SecureInput $newKeySec
}

$oldDbPwd = ConvertFrom-SecureInput $oldDbPwdSec
$newDbPwd = ConvertFrom-SecureInput $newDbPwdSec

$nodeArgs = @("scripts/migrate-supabase-project.mjs")
if ($DryRun) { $nodeArgs += "--dry-run" }
if ($VerifyOnly) { $nodeArgs += "--verify-only" }
if ($SkipMigrations) { $nodeArgs += "--skip-migrations" }
if ($SkipStorage) { $nodeArgs += "--skip-storage" }
if ($Force) { $nodeArgs += "--force" }

try {
    $env:OLD_DATABASE_URL = $oldDbUriRaw
    $env:NEW_DATABASE_URL = $newDbUriRaw
    if ($oldDbPwd) { $env:OLD_DATABASE_PASSWORD = $oldDbPwd }
    if ($newDbPwd) { $env:NEW_DATABASE_PASSWORD = $newDbPwd }
    $env:OLD_SUPABASE_URL = "https://bijibaewmhlbnzgnyuoe.supabase.co"
    $env:NEW_SUPABASE_URL = "https://gclbfgszstthdsbtwsjg.supabase.co"
    if ($oldServiceKey) { $env:OLD_SUPABASE_SERVICE_KEY = $oldServiceKey }
    if ($newSecretKey) { $env:NEW_SUPABASE_SECRET_KEY = $newSecretKey }

    Write-Host ""
    Write-Host "Menjalankan mesin migrasi Node.js..." -ForegroundColor Cyan
    & node @nodeArgs
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        throw "Mesin migrasi berakhir dengan kode keluar $exitCode"
    }
} finally {
    # Zero out all transient secrets from process memory immediately
    Remove-Item Env:OLD_DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:NEW_DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:OLD_DATABASE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:NEW_DATABASE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:OLD_SUPABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:NEW_SUPABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:OLD_SUPABASE_SERVICE_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:NEW_SUPABASE_SECRET_KEY -ErrorAction SilentlyContinue
    $oldDbUriRaw = $null
    $newDbUriRaw = $null
    $oldDbPwd = $null
    $newDbPwd = $null
    $oldServiceKey = $null
    $newSecretKey = $null
}

if (-not $DryRun -and -not $VerifyOnly) {
    Write-Host ""
    Write-Host "=====================================================================" -ForegroundColor Green
    Write-Host "  LANGKAH BERIKUTNYA: DEPLOY EDGE FUNCTIONS & PUSH SECRETS           " -ForegroundColor Yellow
    Write-Host "=====================================================================" -ForegroundColor Green
    $deployNow = Read-Host -Prompt "Apakah Anda ingin langsung login & deploy 3 Edge Functions + VAPID Secrets ke gclbfgszstthdsbtwsjg sekarang? (y/N)"
    if ($deployNow -match '^(y|yes|ya)$') {
        Write-Host "`n[1/4] Login ke akun Supabase BARU (taqniyatul2@attibyan.sch.id)..." -ForegroundColor Cyan
        npx supabase login
        if ($LASTEXITCODE -ne 0) { throw "npx supabase login gagal." }

        Write-Host "`n[2/4] Menghubungkan workspace lokal ke proyek baru gclbfgszstthdsbtwsjg..." -ForegroundColor Cyan
        npx supabase link --project-ref gclbfgszstthdsbtwsjg
        if ($LASTEXITCODE -ne 0) { throw "npx supabase link gagal." }

        if (Test-Path ".web-push-secrets.json") {
            Write-Host "`n[3/4] Menyetel VAPID & PUSH_WEBHOOK_SECRET dari .web-push-secrets.json..." -ForegroundColor Cyan
            $sec = Get-Content ".web-push-secrets.json" -Raw | ConvertFrom-Json
            npx supabase secrets set `
                "VAPID_PUBLIC_KEY=$($sec.VAPID_PUBLIC_KEY)" `
                "VAPID_PRIVATE_KEY=$($sec.VAPID_PRIVATE_KEY)" `
                "VAPID_SUBJECT=$($sec.VAPID_SUBJECT)" `
                "PUSH_WEBHOOK_SECRET=$($sec.PUSH_WEBHOOK_SECRET)"
            if ($LASTEXITCODE -ne 0) { throw "npx supabase secrets set gagal." }
        } else {
            Write-Host "[WARN] .web-push-secrets.json tidak ditemukan; jalankan .\scripts\setup-web-push.ps1 bila diperlukan." -ForegroundColor Yellow
        }

        Write-Host "`n[4/4] Deploy Edge Functions (push-dispatch, push-poll, push-test)..." -ForegroundColor Cyan
        npx supabase functions deploy push-dispatch push-poll push-test
        if ($LASTEXITCODE -ne 0) { throw "Deploy Edge Functions gagal." }

        Write-Host ""
        Write-Host "SEMUA SELESAI! Jalankan uji verifikasi live:" -ForegroundColor Green
        Write-Host "  npx vitest run src/test/e2eSupabaseAndShippingReadiness.test.ts" -ForegroundColor White
    }
}
