# NOVOY POS — serverni yoqish (Windows PowerShell)
# Ishlatish:  powershell -ExecutionPolicy Bypass -File scripts\start.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$v = (node -v) 2>$null
if (-not $v) { Write-Host "Node.js o'rnatilmagan: https://nodejs.org (22.18 yoki yangisi)" -ForegroundColor Red; exit 1 }
$parts = $v.TrimStart('v').Split('.')
if ([int]$parts[0] -lt 22 -or ([int]$parts[0] -eq 22 -and [int]$parts[1] -lt 18)) { Write-Host "Node.js $v eski. 22.18+ kerak: https://nodejs.org" -ForegroundColor Red; exit 1 }

if (-not (Test-Path "node_modules")) { Write-Host "Paketlar o'rnatilmoqda (bir marta)..." -ForegroundColor Cyan; npm install }
if (-not (Test-Path "dist\index.html")) { Write-Host "Ilova yig'ilmoqda (bir marta)..." -ForegroundColor Cyan; npm run build }

if (-not (Test-Path "data\db.json") -and -not $env:MEGAROOT_PASSWORD) {
  Write-Host "`nBirinchi ishga tushirish — Mega root akkaunti" -ForegroundColor Yellow
  $env:MEGAROOT_LOGIN = Read-Host "Login (masalan: firdavs)"
  $sec = Read-Host "Parol" -AsSecureString
  $env:MEGAROOT_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

# Windows tarmoq ruxsati (bir marta, administrator bo'lsa)
try { if (-not (Get-NetFirewallRule -DisplayName "NOVOY POS 8787" -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName "NOVOY POS 8787" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow | Out-Null } } catch { }

Write-Host "`nServer yoqilmoqda. To'xtatish: Ctrl+C`n" -ForegroundColor Green
npm start
