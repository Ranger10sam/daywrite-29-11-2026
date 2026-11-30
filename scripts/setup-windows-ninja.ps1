$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    throw 'This setup script is only needed on Windows.'
}
$longPaths = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled
if ($longPaths.LongPathsEnabled -ne 1) {
    throw 'Enable Windows long paths (LongPathsEnabled=1) and restart Windows before building Android.'
}

$version = '1.12.1'
$destination = Join-Path $PSScriptRoot "..\.bootstrap\ninja\$version"
$executable = Join-Path $destination 'ninja.exe'
if (-not (Test-Path -LiteralPath $executable)) {
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    $archive = Join-Path $destination 'ninja-win.zip'
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/ninja-build/ninja/releases/download/v$version/ninja-win.zip" -OutFile $archive
        Expand-Archive -LiteralPath $archive -DestinationPath $destination -Force
    } finally {
        if (Test-Path -LiteralPath $archive) {
            Remove-Item -LiteralPath $archive -Force
        }
    }
}
$installedVersion = & $executable --version
if ($LASTEXITCODE -ne 0 -or $installedVersion -ne $version) {
    throw "Expected Ninja $version, got '$installedVersion'. Remove $executable and run this script again."
}
Write-Output "Ninja $version is ready for this project. The shared Android SDK was not modified."
