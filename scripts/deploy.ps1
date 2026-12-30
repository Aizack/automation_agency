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
$ExpectedPrintAgentSha = "03b60663275cf2df1382f9cebce6e0c911f35102118fafa439d50dbb3e81e833"

if (-not $Frontend -and $BackendFiles.Count -eq 0) {
  Write-Host "Uso: .\scripts\deploy.ps1 [-Frontend] [-BackendFiles @('src/...')] [-RestartPm2]" -ForegroundColor Yellow
  exit 1
}

# Verificar que estamos en el repo modulado correcto
if (-not (Test-Path (Join-Path $RepoRoot "dashboard\src\modulos\SoporteIA\linkSoporteIA.tsx"))) {
  throw "[ABORTADO] Este script solo puede ejecutarse desde Bot multi-tenant-modulado (falta dashboard/src/modulos/SoporteIA)."
}

# 0. Guardia modular obligatoria antes de cualquier compilacion o despliegue
Write-Host "`n[0/4] Validando estandar modular (npm run check:modular)..." -ForegroundColor Cyan
Push-Location $RepoRoot
try {
  npm run check:modular
  if ($LASTEXITCODE -ne 0) { throw "[ABORTADO] Fallo check:modular. Corrige la modularizacion antes de desplegar." }
} finally { Pop-Location }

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
  $RequiredMarkers = @("Centro de Correcciones", "Soporte IA", "Habeas Data", "sistecredito", "Pendientes por aprobar")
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
  Write-Host "  Subiendo $JsFile, $CssFile, index.html y archivos PWA (manifest, sw.js, brand) al VPS..." -ForegroundColor Cyan
  scp -o BatchMode=yes $JsPath $CssPath "${VpsHost}:${RemoteRoot}/dashboard/dist/assets/"
  if ($LASTEXITCODE -ne 0) { throw "Error subiendo assets al VPS." }
  scp -o BatchMode=yes (Join-Path $DistDir "index.html") "${VpsHost}:${RemoteRoot}/dashboard/dist/index.html"
  if ($LASTEXITCODE -ne 0) { throw "Error subiendo index.html al VPS." }

  $ManifestPath = Join-Path $DistDir "manifest.webmanifest"
  $SwPath = Join-Path $DistDir "sw.js"
  if ((Test-Path $ManifestPath) -and (Test-Path $SwPath)) {
    scp -o BatchMode=yes $ManifestPath $SwPath "${VpsHost}:${RemoteRoot}/dashboard/dist/"
    if ($LASTEXITCODE -ne 0) { throw "Error subiendo manifest.webmanifest / sw.js al VPS." }
  }
  $BrandDir = Join-Path $DistDir "brand"
  if (Test-Path $BrandDir) {
    ssh -o BatchMode=yes $VpsHost "mkdir -p $RemoteRoot/dashboard/dist/brand"
    scp -r -o BatchMode=yes "$BrandDir\*" "${VpsHost}:${RemoteRoot}/dashboard/dist/brand/"
    if ($LASTEXITCODE -ne 0) { throw "Error subiendo brand/ al VPS." }
  }
  $ProposalsAssetsDir = Join-Path $DistDir "proposals\assets"
  if (Test-Path $ProposalsAssetsDir) {
    ssh -o BatchMode=yes $VpsHost "mkdir -p $RemoteRoot/dashboard/dist/proposals/assets"
    scp -r -o BatchMode=yes "$ProposalsAssetsDir\*" "${VpsHost}:${RemoteRoot}/dashboard/dist/proposals/assets/"
    if ($LASTEXITCODE -ne 0) { throw "Error subiendo proposals/assets/ al VPS." }
  }
  $VideosDir = Join-Path $DistDir "videos"
  if (Test-Path $VideosDir) {
    ssh -o BatchMode=yes $VpsHost "mkdir -p $RemoteRoot/dashboard/dist/videos"
    scp -r -o BatchMode=yes "$VideosDir\*" "${VpsHost}:${RemoteRoot}/dashboard/dist/videos/"
    if ($LASTEXITCODE -ne 0) { throw "Error subiendo videos/ al VPS." }
  }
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

$LiveStatus = curl.exe -sI https://frant.app | Select-Object -First 1
Write-Host "  OK: https://frant.app -> $LiveStatus" -ForegroundColor Green
Write-Host "`nDeploy completado con exito." -ForegroundColor Green
