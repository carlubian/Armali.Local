[CmdletBinding()]
param(
  [ValidateSet('all', 'portable', 'nsis')]
  [string]$Target = 'all',

  [switch]$SkipChecks,

  [switch]$Clean,

  [switch]$Install,

  [switch]$OpenFolder
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-Step {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Title,

    [Parameter(Mandatory = $true)]
    [scriptblock]$Action
  )

  Write-Host ""
  Write-Host "==> $Title" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) {
    throw "Error en el paso '$Title' (codigo de salida: $LASTEXITCODE)."
  }
}

function Assert-Command {
  param([Parameter(Mandatory = $true)][string]$Name)
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "No se encontro '$Name' en el PATH. Instalalo antes de ejecutar este script."
  }
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$AppDir = Join-Path $RepoRoot 'apps\antea'
$AppPkgPath = Join-Path $AppDir 'package.json'
$OutDir = Join-Path $AppDir 'out'
$ReleaseDir = Join-Path $AppDir 'release'

if (-not (Test-Path $AppPkgPath)) {
  throw "No se encontro $AppPkgPath."
}

Assert-Command 'node'
Assert-Command 'pnpm'

$AppPkg = Get-Content -Path $AppPkgPath -Raw | ConvertFrom-Json
$AppName = $AppPkg.name
$AppVersion = $AppPkg.version

Write-Host "Generando ejecutable Windows para Antea ($AppName v$AppVersion)" -ForegroundColor Green
Write-Host "Repositorio: $RepoRoot" -ForegroundColor DarkGray
Write-Host "Objetivo:    $Target" -ForegroundColor DarkGray

$Stopwatch = [System.Diagnostics.Stopwatch]::StartNew()

Push-Location $RepoRoot
try {
  $NeedsInstall = $Install -or (-not (Test-Path (Join-Path $RepoRoot 'node_modules')))
  if ($NeedsInstall) {
    Invoke-Step 'Instalando dependencias del workspace (pnpm install)' {
      pnpm install
    }
  }

  if ($Clean) {
    Write-Host ""
    Write-Host "==> Limpiando compilaciones anteriores (out/ y release/)" -ForegroundColor Cyan
    foreach ($Dir in @($OutDir, $ReleaseDir)) {
      if (Test-Path $Dir) {
        Remove-Item -Path $Dir -Recurse -Force
      }
    }
  }

  if (-not $SkipChecks) {
    Invoke-Step 'Comprobando tipos TypeScript (typecheck)' {
      pnpm --filter "$AppName..." typecheck
    }

    Invoke-Step 'Ejecutando tests de Antea' {
      pnpm --filter $AppName test
    }
  }

  Invoke-Step 'Compilando aplicacion Electron (electron-vite build)' {
    pnpm --filter $AppName build
  }

  $BuilderArgs = @('--win')
  if ($Target -ne 'all') {
    $BuilderArgs += $Target
  }

  Invoke-Step "Empaquetando ejecutable Windows (electron-builder $($BuilderArgs -join ' '))" {
    pnpm --filter $AppName exec electron-builder @BuilderArgs
  }

  $Stopwatch.Stop()
  $Elapsed = $Stopwatch.Elapsed.ToString('mm\:ss')

  Write-Host ""
  Write-Host "Build completado en $Elapsed." -ForegroundColor Green

  if (Test-Path $ReleaseDir) {
    $Exes = @(Get-ChildItem -Path $ReleaseDir -Filter '*.exe' -File | Sort-Object LastWriteTime -Descending)
    if ($Exes.Count -gt 0) {
      Write-Host ""
      Write-Host "Ejecutables generados en ${ReleaseDir}:" -ForegroundColor Green
      foreach ($Exe in $Exes) {
        $SizeMb = [Math]::Round($Exe.Length / 1MB, 1)
        Write-Host "  - $($Exe.Name) ($SizeMb MB)" -ForegroundColor White
        Write-Host "    $($Exe.FullName)" -ForegroundColor DarkGray
      }
    }
  }

  if ($OpenFolder -and (Test-Path $ReleaseDir)) {
    Start-Process explorer.exe $ReleaseDir
  }
}
finally {
  Pop-Location
}
