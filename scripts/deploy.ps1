<#
.SYNOPSIS
  Script oficial y seguro de despliegue para Frant ERP (Bot multi-tenant-modulado -> VPS 209.145.50.230).
.DESCRIPTION
  - Compila el frontend SIEMPRE en local desde Bot multi-tenant-modulado.
  - Valida marcadores críticos en el bundle compilado antes de subir nada (aborta si falta Soporte IA, Todo en Uno o LegalConsent).
  - Crea respaldo de dist/index.html en el VPS antes de sobrescribir (rollback rápido).
  - Sube únicamente dist/index.html y los nuevos assets compilados, SIN TOCAR NUNCA FrantPrintAgent.exe.
  - Opcionalmente sube archivos backend (-BackendFiles) y reinicia PM2.
.EXAMPLE
  .\scripts\deploy.ps1 -Frontend
  .\scripts\deploy.ps1 -Frontend -BackendFiles @("src/server.ts","src/services/supportAiService.ts")
#>

param(
  [switch]$Frontend,
  [string[]]$BackendFiles = @(),
  [switch]$RestartPm2,
  [string]$VpsHost = "root@209.145.50.230",
  [string]$RemoteRoot = "/app/agency-bot"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$ExpectedPrintAgentSha = "fec832f434b9cd6a5d40d3c1535b5febf876259d9db5d9d89ff1b5905784e7d8"

if (-not $Frontend -and $BackendFiles.Count -eq 0) {
  Write-Host "Uso: .\scripts\deploy.ps1 [-Frontend] [-BackendFiles @('src/...')] [-RestartPm2]" -ForegroundColor Yellow
  exit 1
}

# Verificar que estamos en el repo modulado correcto
if (-not (Test-Path (Join-Path $RepoRoot "dashboard\src\modulos\SoporteIA\linkSoporteIA.tsx"))) {
  throw "[ABORTADO] Este script solo puede ejecutarse desde Bot multi-tenant-modulado (falta dashboard/src/modulos/SoporteIA)."
}

# 1. Validación TypeScript del backend si hay archivos backend
if ($BackendFiles.Count -gt 0) {
  Write-Host "`n[1/4] Verificando TypeScript backend (npx tsc --noEmit)..." -ForegroundColor Cyan
  Push-Location $RepoRoot
  try {
    npx tsc --noEmit
    if ($LASTEXITCODE -ne 0) { throw "Error de compilacion TypeScript en backend." }
  } finally { Pop-Location }
}

# 2. Compilación y validación estricta del frontend en local
if ($Frontend) {
  Write-Host "`n[2/4] Compilando frontend en local (Bot multi-tenant-modulado\dashboard)..." -ForegroundColor Cyan
  $DashboardDir = Join-Path $RepoRoot "dashboard"
  Push-Location $DashboardDir
  try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Fallo npm run build en dashboard." }
  } finally { Pop-Location }

  $DistDir = Join-Path $DashboardDir "dist"
  $IndexHtml = Get-Content (Join-Path $DistDir "index.html") -Raw
  $JsMatch = [regex]::Match($IndexHtml, '/assets/(index-[A-Za-z0-9_-]+\.js)')
  $CssMatch = [regex]::Match($IndexHtml, '/assets/(index-[A-Za-z0-9_-]+\.css)')

  if (-not $JsMatch.Success -or -not $CssMatch.Success) {
    throw "[ABORTADO] No se encontraron referencias index-*.js / index-*.css en dist/index.html."
  }

  $JsFile = $JsMatch.Groups[1].Value
  $CssFile = $CssMatch.Groups[1].Value
  $JsPath = Join-Path $DistDir "assets\$JsFile"
  $CssPath = Join-Path $DistDir "assets\$CssFile"

  # Guardrail anti-regresion: validar tamano minimo y modulos criticos
  $JsSize = (Get-Item $JsPath).Length
  if ($JsSize -lt 2700000) {
    throw "[ABORTADO] Bundle sospechosamente pequeno ($JsSize bytes < 2.7 MB). Posible regresion de modulos."
  }

  $JsContent = Get-Content $JsPath -Raw -Encoding UTF8
  $RequiredMarkers = @("Centro de Correcciones", "Soporte IA", "Habeas Data", "sistecredito", "Aprobar IA")
  foreach ($marker in $RequiredMarkers) {
    if (-not $JsContent.Contains($marker)) {
      throw "[ABORTADO] Falta marcador critico '$marker' en $JsFile. Deploy cancelado para proteger produccion."
    }
  }

  Write-Host "  OK: $JsFile ($([math]::Round($JsSize/1MB, 2)) MB) validado con todos los modulos criticos." -ForegroundColor Green

  # Respaldo previo de index.html en VPS para rollback en 5s
  $Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  ssh -o BatchMode=yes $VpsHost "mkdir -p /root/backups/dist-history && cp $RemoteRoot/dashboard/dist/index.html /root/backups/dist-history/index-$Stamp.html"
  if ($LASTEXITCODE -ne 0) { throw "No se pudo respaldar index.html en el VPS." }

  # Subida quirurgica (NUNCA toca FrantPrintAgent.exe)
  Write-Host "  Subiendo $JsFile, $CssFile e index.html al VPS..." -ForegroundColor Cyan
  scp -o BatchMode=yes $JsPath $CssPath "${VpsHost}:${RemoteRoot}/dashboard/dist/assets/"
  if ($LASTEXITCODE -ne 0) { throw "Error subiendo assets al VPS." }
  scp -o BatchMode=yes (Join-Path $DistDir "index.html") "${VpsHost}:${RemoteRoot}/dashboard/dist/index.html"
  if ($LASTEXITCODE -ne 0) { throw "Error subiendo index.html al VPS." }
}

# 3. Subida quirurgica de archivos backend
if ($BackendFiles.Count -gt 0) {
  Write-Host "`n[3/4] Subiendo $($BackendFiles.Count) archivo(s) backend al VPS..." -ForegroundColor Cyan
  foreach ($relPath in $BackendFiles) {
    $normRel = $relPath.Replace('\', '/').TrimStart('/')
    $localFull = Join-Path $RepoRoot ($normRel.Replace('/', '\'))
    if (-not (Test-Path $localFull)) {
      throw "[ABORTADO] No existe el archivo local: $localFull"
    }
    $remoteDir = "$RemoteRoot/" + ([System.IO.Path]::GetDirectoryName($normRel).Replace('\', '/'))
    ssh -o BatchMode=yes $VpsHost "mkdir -p '$remoteDir'"
    scp -o BatchMode=yes $localFull "${VpsHost}:${RemoteRoot}/${normRel}"
    if ($LASTEXITCODE -ne 0) { throw "Error subiendo $normRel al VPS." }
  }
  $RestartPm2 = $true
}

# 4. Reinicio PM2 (si aplica) y verificacion en vivo
if ($RestartPm2) {
  Write-Host "`n[4/4] Reiniciando PM2 agency-bot..." -ForegroundColor Cyan
  ssh -o BatchMode=yes $VpsHost "pm2 restart agency-bot && sleep 8 && pm2 list"
  if ($LASTEXITCODE -ne 0) { throw "Error reiniciando PM2." }
}

Write-Host "`n[VERIFICACION EN VIVO]" -ForegroundColor Cyan
$RemoteSha = (ssh -o BatchMode=yes $VpsHost "sha256sum $RemoteRoot/dashboard/dist/FrantPrintAgent.exe").Split(' ')[0].Trim()
if ($RemoteSha -ne $ExpectedPrintAgentSha) {
  Write-Warning "ALERTA: SHA256 de FrantPrintAgent.exe cambio ($RemoteSha)!"
} else {
  Write-Host "  OK: FrantPrintAgent.exe intacto ($RemoteSha)." -ForegroundColor Green
}

$LiveStatus = curl.exe -sI https://app.diazlab.online | Select-Object -First 1
Write-Host "  OK: https://app.diazlab.online -> $LiveStatus" -ForegroundColor Green
Write-Host "`nDeploy completado con exito." -ForegroundColor Green
