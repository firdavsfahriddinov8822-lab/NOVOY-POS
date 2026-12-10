# NOVOY POS — Vercel (mega root manzili) ni bir marta sozlash
# Natija: telefonlardagi ilova serverni o'zi topadi, IP/domen so'ramaydi.
# Ishlatish:  powershell -ExecutionPolicy Bypass -File scripts\setup-vercel.ps1
$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot ".."
Set-Location $root
$cfg = Get-Content "novoy.config.json" | ConvertFrom-Json
$project = ($cfg.registryUrl -replace '^https://', '' -replace '\.vercel\.app.*$', '')
Write-Host "`n=== NOVOY → Vercel sozlash ($project) ===`n" -ForegroundColor Cyan

Write-Host "1) Vercel akkauntiga kirish (brauzer ochiladi; akkaunt yo'q bo'lsa — bepul ro'yxatdan o'ting)" -ForegroundColor Yellow
npx --yes vercel@latest login

Set-Location (Join-Path $root "vercel")
Write-Host "`n2) Loyiha yaratilmoqda: $project" -ForegroundColor Yellow
npx --yes vercel@latest link --yes --project $project

$secret = -join ((48..57) + (97..122) | Get-Random -Count 40 | ForEach-Object { [char]$_ })
Write-Host "`n3) Maxfiy kalit o'rnatilmoqda (NOVOY_SECRET)" -ForegroundColor Yellow
npx --yes vercel@latest env rm NOVOY_SECRET production --yes 2>$null | Out-Null
$secret | npx --yes vercel@latest env add NOVOY_SECRET production

Write-Host "`n4) Upstash Redis ulash (bepul, 1 daqiqa):" -ForegroundColor Yellow
Write-Host "   Brauzerda: Storage → Create Database → Upstash (Redis) → Free → Create → '$project' loyihasiga Connect"
Start-Process "https://vercel.com/dashboard/stores"
Read-Host "   Tayyor bo'lgach Enter bosing"

Write-Host "`n5) Joylanmoqda (deploy)..." -ForegroundColor Yellow
$out = npx --yes vercel@latest deploy --prod --yes 2>&1
$out | Write-Host
Set-Location $root

$url = $cfg.registryUrl
try {
  $r = Invoke-RestMethod "$url/api/server" -TimeoutSec 20
  Write-Host "`n✓ Vercel ishlayapti: $url (saqlash: $($r.storage))" -ForegroundColor Green
  if ($r.storage -ne "redis") { Write-Host "  ⚠ Upstash ulanmagan ko'rinadi — 4-qadamni bajarib, skriptni qayta ishga tushiring." -ForegroundColor Red }
} catch {
  Write-Host "`n⚠ $url ochilmadi. Vercel boshqa manzil bergan bo'lishi mumkin (yuqoridagi 'Production:' qatoriga qarang)." -ForegroundColor Red
  $url = Read-Host "Haqiqiy manzilni kiriting (https://....vercel.app)"
  Write-Host "  Diqqat: ilovaga o'rnatilgan manzil boshqacha. novoy.config.json dagi registryUrl ni '$url' ga o'zgartirib, scripts\build-apk.ps1 bilan APK'ni qayta yig'ing" -ForegroundColor Yellow
  Write-Host "  (yoki har bir telefonda: kirish oynasi → ⚙ → 'Mega root manzili')." -ForegroundColor Yellow
}

@{ registryUrl = $url; registrySecret = $secret } | ConvertTo-Json | Set-Content -Encoding UTF8 "novoy.local.json"
Write-Host "`n✓ Saqlandi: novoy.local.json. Endi serverni yoqing:  powershell -ExecutionPolicy Bypass -File scripts\start.ps1`n" -ForegroundColor Green
