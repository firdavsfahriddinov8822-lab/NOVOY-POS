# NOVOY POS — Android APK yig'ish (Android Studio o'rnatilgan bo'lishi kerak)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
if (-not $env:JAVA_HOME -and (Test-Path "C:\Program Files\Android\Android Studio\jbr")) { $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr" }
npm run build
npx cap sync android
Set-Location android
.\gradlew.bat assembleRelease
Set-Location ..
New-Item -ItemType Directory -Force "data\app" | Out-Null
Copy-Item "android\app\build\outputs\apk\release\app-release.apk" "data\app\novoy-pos.apk" -Force
Copy-Item "android\app\build\outputs\apk\release\app-release.apk" "NOVOY-POS.apk" -Force
Write-Host "✓ NOVOY-POS.apk tayyor (data\app\novoy-pos.apk ga ham nusxa olindi)" -ForegroundColor Green
