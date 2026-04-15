param(
    [string]$ProjectRoot = (Resolve-Path "$PSScriptRoot\..").Path
)

$ErrorActionPreference = 'Stop'

$wxRoot = Join-Path $ProjectRoot 'WX Game'
$miniGame = Join-Path $wxRoot 'minigame'
$webgl = Join-Path $wxRoot 'webgl'

if (-not (Test-Path $miniGame)) {
    throw "minigame directory not found: $miniGame"
}

Write-Host "ProjectRoot: $ProjectRoot"
Write-Host "MiniGame:    $miniGame"

$patternsToDelete = @(
    '*.symbols.unityweb',
    '*.symbols.unityweb.br',
    '*.symbols.json',
    '*.map'
)

$deleted = 0
foreach ($pattern in $patternsToDelete) {
    $files = Get-ChildItem -Path $miniGame -Recurse -File -Filter $pattern -ErrorAction SilentlyContinue
    foreach ($file in $files) {
        Remove-Item -LiteralPath $file.FullName -Force
        $deleted++
    }
}

if (Test-Path $webgl) {
    Remove-Item -LiteralPath $webgl -Recurse -Force
    Write-Host "Removed redundant output folder: $webgl"
}

$miniSize = (Get-ChildItem -Path $miniGame -Recurse -File | Measure-Object Length -Sum).Sum
$miniSizeMB = [math]::Round($miniSize / 1MB, 2)

Write-Host "Removed files: $deleted"
Write-Host "Current minigame size: $miniSizeMB MB"
Write-Host "Upload directory: $miniGame"