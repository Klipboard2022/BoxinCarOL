param(
    [ValidateSet('local', 'git')]
    [string]$Source = 'local',
    [string]$GitUrl = 'https://gitee.com/wechat-minigame/minigame-tuanjie-transform-sdk.git#v0.1.29',
    [string]$ProjectRoot = (Resolve-Path "$PSScriptRoot\..").Path
)

$ErrorActionPreference = 'Stop'

function Set-WeChatDependency {
    param(
        [string]$ManifestPath,
        [string]$Value
    )

    $json = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
    if (-not $json.dependencies.PSObject.Properties.Name.Contains('com.qq.weixin.minigame')) {
        $json.dependencies | Add-Member -NotePropertyName 'com.qq.weixin.minigame' -NotePropertyValue $Value
    }
    else {
        $json.dependencies.'com.qq.weixin.minigame' = $Value
    }

    $out = $json | ConvertTo-Json -Depth 20
    Set-Content -LiteralPath $ManifestPath -Value $out -Encoding UTF8
}

Write-Host "ProjectRoot: $ProjectRoot"
Write-Host "Source:      $Source"

$manifestPath = Join-Path $ProjectRoot 'Packages/manifest.json'
$lockPath = Join-Path $ProjectRoot 'Packages/packages-lock.json'
$embeddedPath = Join-Path $ProjectRoot 'Packages/com.qq.weixin.minigame'
$cacheRoot = Join-Path $ProjectRoot 'Library/PackageCache'
$assetEditorPath = Join-Path $ProjectRoot 'Assets/WX-WASM-SDK-V2/Editor'
$assetCfg = Join-Path $assetEditorPath 'MiniGameConfig.asset'
$assetCfgMeta = "$assetCfg.meta"

if (-not (Test-Path $manifestPath)) {
    throw "manifest.json not found: $manifestPath"
}

if ($Source -eq 'local') {
    if (-not (Test-Path $embeddedPath)) {
        $cached = Get-ChildItem -Path $cacheRoot -Directory -Filter 'com.qq.weixin.minigame@*' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (-not $cached) {
            throw "No cached com.qq.weixin.minigame package found. Please run once with -Source git."
        }

        New-Item -ItemType Directory -Path $embeddedPath -Force | Out-Null
        Copy-Item -Path (Join-Path $cached.FullName '*') -Destination $embeddedPath -Recurse -Force
        Write-Host "Embedded package restored from cache: $($cached.FullName)"
    }

    Set-WeChatDependency -ManifestPath $manifestPath -Value 'file:com.qq.weixin.minigame'
}
else {
    Set-WeChatDependency -ManifestPath $manifestPath -Value $GitUrl
    if (Test-Path $embeddedPath) {
        Remove-Item -LiteralPath $embeddedPath -Recurse -Force
        Write-Host "Removed embedded package for git reinstall: $embeddedPath"
    }
}

if (Test-Path $cacheRoot) {
    Get-ChildItem -Path $cacheRoot -Directory -Filter '.tmp-*' -ErrorAction SilentlyContinue | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
    }

    Get-ChildItem -Path $cacheRoot -Directory -Filter 'com.qq.weixin.minigame@*' -ErrorAction SilentlyContinue | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
    }
}

if (Test-Path $lockPath) {
    Remove-Item -LiteralPath $lockPath -Force
    Write-Host "Deleted lock file: $lockPath"
}

if (-not (Test-Path $assetEditorPath)) {
    New-Item -ItemType Directory -Path $assetEditorPath -Force | Out-Null
}

$sourcePackageEditor = Join-Path $embeddedPath 'Editor'
if ((Test-Path $sourcePackageEditor) -and (Test-Path (Join-Path $sourcePackageEditor 'MiniGameConfig.asset'))) {
    Copy-Item -LiteralPath (Join-Path $sourcePackageEditor 'MiniGameConfig.asset') -Destination $assetCfg -Force
    if (Test-Path (Join-Path $sourcePackageEditor 'MiniGameConfig.asset.meta')) {
        Copy-Item -LiteralPath (Join-Path $sourcePackageEditor 'MiniGameConfig.asset.meta') -Destination $assetCfgMeta -Force
    }
    Write-Host "Refreshed MiniGameConfig asset from embedded package."
}

Write-Host "Reinstall steps applied."
Write-Host "Next: close Unity completely, reopen project, wait for package resolve, then build again."