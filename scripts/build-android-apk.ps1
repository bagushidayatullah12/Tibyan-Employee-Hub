# scripts/build-android-apk.ps1
# Membangun aplikasi Android Native (.APK) untuk Tibyan Employee Hub dengan High-Importance Notification Channel

$ErrorActionPreference = "Stop"

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "   TIBYAN EMPLOYEE HUB - BUILD ANDROID NATIVE APK (CAPACITOR)    " -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

$env:JAVA_HOME = "C:\Users\ASUS\.jdks\jdk-21.0.13.0.2+1"
$env:ANDROID_HOME = "C:\Users\ASUS\AppData\Local\Android\Sdk"
$env:ANDROID_SDK_ROOT = "C:\Users\ASUS\AppData\Local\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

Write-Host "`n[1/4] Membangun bundle web produksi (Vite)..." -ForegroundColor Yellow
Remove-Item -Path "public\tibyan-employee-hub.apk" -Force -ErrorAction SilentlyContinue
Remove-Item -Path "dist\tibyan-employee-hub.apk" -Force -ErrorAction SilentlyContinue
Remove-Item -Path "android\app\src\main\assets\public\tibyan-employee-hub.apk" -Force -ErrorAction SilentlyContinue
npm run build
if ($LASTEXITCODE -ne 0) {
    throw "npm run build gagal dengan kode keluar $LASTEXITCODE"
}

Write-Host "`n[2/4] Menyinkronkan aset web ke proyek Android Capacitor..." -ForegroundColor Yellow
npx cap sync android
if ($LASTEXITCODE -ne 0) {
    throw "npx cap sync android gagal dengan kode keluar $LASTEXITCODE"
}

# Re-apply hardened pinned origin allowlist in Capacitor config.xml because `cap sync` regenerates <access origin="*" />
$hardenedConfigXml = @'
<?xml version='1.0' encoding='utf-8'?>
<widget version="1.0.0" xmlns="http://www.w3.org/ns/widgets" xmlns:cdv="http://cordova.apache.org/ns/1.0">
  <access origin="https://localhost" />
  <access origin="https://gclbfgszstthdsbtwsjg.supabase.co" />
  <access origin="https://tibyan-employee-hub.vercel.app" />
  <access origin="https://*.attibyan.sch.id" />
</widget>
'@
$configXmlFullPath = Join-Path (Get-Location).Path "android\app\src\main\res\xml\config.xml"
[System.IO.File]::WriteAllText($configXmlFullPath, $hardenedConfigXml, [System.Text.UTF8Encoding]::new($false))

Write-Host "`n[3/4] Mengompilasi file instalasi Android Production Release (.APK) via Gradle..." -ForegroundColor Yellow
Push-Location android
try {
    .\gradlew.bat clean assembleRelease --no-daemon
    if ($LASTEXITCODE -ne 0) {
        throw "Gradle assembleRelease gagal dengan kode keluar $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$apkSource = "android\app\build\outputs\apk\release\app-release.apk"
if (Test-Path $apkSource) {
    New-Item -ItemType Directory -Path "public", "dist" -Force | Out-Null
    Copy-Item -Path $apkSource -Destination "Tibyan-Employee-Hub.apk" -Force
    Copy-Item -Path $apkSource -Destination "public\tibyan-employee-hub.apk" -Force
    Copy-Item -Path $apkSource -Destination "dist\tibyan-employee-hub.apk" -Force
    Write-Host "`n[4/4] APK Berhasil Dibuat!" -ForegroundColor Green
    Write-Host "  -> Lokasi 1 (Root):   D:\Tibyan Employee Hub\Tibyan-Employee-Hub.apk" -ForegroundColor Green
    Write-Host "  -> Lokasi 2 (Public): D:\Tibyan Employee Hub\public\tibyan-employee-hub.apk" -ForegroundColor Green
    Write-Host "  -> Lokasi 3 (Dist):   D:\Tibyan Employee Hub\dist\tibyan-employee-hub.apk" -ForegroundColor Green
} else {
    Write-Error "File APK tidak ditemukan di $apkSource"
}
