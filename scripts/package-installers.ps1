$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    pnpm tauri build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $dest = Join-Path $root "installer"
    New-Item -ItemType Directory -Force -Path $dest | Out-Null

    $nsis = Get-ChildItem (Join-Path $root "src-tauri\target\release\bundle\nsis") -Filter "*-setup.exe" | Select-Object -First 1
    $msi  = Get-ChildItem (Join-Path $root "src-tauri\target\release\bundle\msi") -Filter "*.msi" | Select-Object -First 1
    $exe  = Get-Item (Join-Path $root "src-tauri\target\release\numdeck.exe")

    $version = (Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
    $copied = @()

    if ($nsis) {
        Copy-Item -Force $nsis.FullName (Join-Path $dest $nsis.Name)
        $copied += $nsis.Name
    }
    if ($msi) {
        Copy-Item -Force $msi.FullName (Join-Path $dest $msi.Name)
        $copied += $msi.Name
    }
    if ($exe) {
        $portableName = "NumDeck_${version}_x64-portable.exe"
        Copy-Item -Force $exe.FullName (Join-Path $dest $portableName)
        $copied += $portableName
    }

    $sums = foreach ($name in $copied) {
        $h = (Get-FileHash (Join-Path $dest $name) -Algorithm SHA256).Hash
        "$h  $name"
    }
    [System.IO.File]::WriteAllText(
        (Join-Path $dest "SHA256SUMS.txt"),
        ($sums -join "`r`n") + "`r`n",
        (New-Object System.Text.UTF8Encoding($false))
    )

    Write-Host "`nPackaged installers into: $dest" -ForegroundColor Green
    Get-ChildItem $dest | Select-Object Name, @{N="SizeMB";E={[Math]::Round($_.Length / 1MB, 2)}} | Format-Table -AutoSize
} finally {
    Pop-Location
}
