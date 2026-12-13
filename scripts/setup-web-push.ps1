# scripts/setup-web-push.ps1
# Panduan Interaktif Setup Web Push Production untuk Tibyan Employee Hub
# Menghasilkan VAPID Keys, menyimpan ke .web-push-secrets.json, dan mencetak instruksi

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "    TIBYAN EMPLOYEE HUB - PANDUAN DEPLOYMENT WEB PUSH MOBILE     " -ForegroundColor Yellow
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Generate or load existing VAPID key pair
$secretsFile = ".web-push-secrets.json"
$pubKey = ""
$privKey = ""
$webhookSecret = ""

if (Test-Path $secretsFile) {
    try {
        $existing = Get-Content $secretsFile | ConvertFrom-Json
        $pubKey = $existing.VAPID_PUBLIC_KEY
        $privKey = $existing.VAPID_PRIVATE_KEY
        $webhookSecret = $existing.PUSH_WEBHOOK_SECRET
        Write-Host "[1/4] Menggunakan VAPID Keys yang sudah ada dari $secretsFile..." -ForegroundColor Green
    } catch {
        # continue to regenerate
    }
}

if (-not $pubKey -or -not $privKey) {
    Write-Host "[1/4] Membuat Kunci VAPID Otentik (Web Push RFC 8292)..." -ForegroundColor Green
    $vapidOutput = npx -y web-push generate-vapid-keys --json 2>&1
    try {
        $keys = $vapidOutput | ConvertFrom-Json
        $pubKey = $keys.publicKey
        $privKey = $keys.privateKey
    } catch {
        Write-Host "  -> Gagal menjalankan npx web-push otomatis. Silakan jalankan manual: npx web-push generate-vapid-keys" -ForegroundColor Red
        exit 1
    }

    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $webhookSecret = [Convert]::ToBase64String($bytes) -replace '[^a-zA-Z0-9]',''

    $secretsObj = [PSCustomObject]@{
        VAPID_PUBLIC_KEY    = $pubKey
        VAPID_PRIVATE_KEY   = $privKey
        VAPID_SUBJECT       = "mailto:admin@attibyan.sch.id"
        PUSH_WEBHOOK_SECRET = $webhookSecret
        PROJECT_REF         = "gclbfgszstthdsbtwsjg"
        GENERATED_AT        = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssZ")
    }

    $secretsObj | ConvertTo-Json -Depth 4 | Set-Content $secretsFile
    Write-Host "  -> Berhasil! Kunci rahasia telah disimpan ke: $secretsFile" -ForegroundColor Green
}

Write-Host ""
Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host " LANGKAH 1: SIMPAN DI VERCEL ENVIRONMENT VARIABLES (Frontend)   " -ForegroundColor Yellow
Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host "Buka: Vercel Dashboard -> Settings -> Environment Variables"
Write-Host "Nama Variabel: VITE_VAPID_PUBLIC_KEY" -ForegroundColor White
Write-Host "Nilai (Value): $pubKey" -ForegroundColor Green
Write-Host ""

Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host " LANGKAH 2: SIMPAN SECRET & LINK SUPABASE CLI DENGAN NPX        " -ForegroundColor Yellow
Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host "Karena Supabase CLI dijalankan via npx, gunakan perintah 'npx supabase':" -ForegroundColor White
Write-Host ""
Write-Host "# A. Login ke akun Supabase Anda (hanya jika belum pernah login):" -ForegroundColor White
Write-Host "npx supabase login" -ForegroundColor Yellow
Write-Host ""
Write-Host "# B. Hubungkan direktori lokal ke proyek Supabase:" -ForegroundColor White
Write-Host "npx supabase link --project-ref gclbfgszstthdsbtwsjg" -ForegroundColor Yellow
Write-Host ""
Write-Host "# C. Set rahasia Edge Function:" -ForegroundColor White
Write-Host "npx supabase secrets set VAPID_PUBLIC_KEY=""$pubKey"" VAPID_PRIVATE_KEY=""$privKey"" VAPID_SUBJECT=""mailto:admin@attibyan.sch.id"" PUSH_WEBHOOK_SECRET=""$webhookSecret""" -ForegroundColor Yellow
Write-Host ""

Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host " LANGKAH 3: SIMPAN DI SUPABASE VAULT & JALANKAN MIGRATION 034   " -ForegroundColor Yellow
Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host "Buka: Supabase Dashboard -> SQL Editor, lalu jalankan query ini:" -ForegroundColor White
Write-Host "DELETE FROM vault.secrets WHERE name IN ('project_url', 'push_webhook_secret');" -ForegroundColor Green
Write-Host "SELECT vault.create_secret('https://gclbfgszstthdsbtwsjg.supabase.co', 'project_url');" -ForegroundColor Green
Write-Host "SELECT vault.create_secret('$webhookSecret', 'push_webhook_secret');" -ForegroundColor Green
Write-Host ""
Write-Host "Kemudian salin & jalankan seluruh isi file migration:" -ForegroundColor White
Write-Host "supabase/migrations/034_web_push_delivery_pipeline.sql" -ForegroundColor Green
Write-Host ""

Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host " LANGKAH 4: DEPLOY EDGE FUNCTIONS KE SUPABASE CLOUD (via npx)    " -ForegroundColor Yellow
Write-Host "-----------------------------------------------------------------" -ForegroundColor Gray
Write-Host "Jalankan kedua perintah ini di terminal PowerShell:" -ForegroundColor White
Write-Host "npx supabase functions deploy push-dispatch --no-verify-jwt" -ForegroundColor Yellow
Write-Host "npx supabase functions deploy push-test" -ForegroundColor Yellow
Write-Host ""
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "Setelah langkah di atas selesai dan Vercel di-redeploy,           " -ForegroundColor Green
Write-Host "fitur push pop-up mobile siap digunakan sepenuhnya!             " -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Cyan
