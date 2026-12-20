# Compile the local renderer and generate both silent 4K source films.
[CmdletBinding()]
param([switch]$Replace)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not $env:FFMPEG) {
        $local = '..\..\.work\north-media\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe'
        if (Test-Path -LiteralPath $local) {
            $env:FFMPEG = (Resolve-Path -LiteralPath $local).Path
        } else {
            $env:FFMPEG = (Get-Command ffmpeg -CommandType Application).Source
        }
    }
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (-not (Test-Path -LiteralPath $compiler)) { throw 'Install the Windows .NET Framework 4.x compiler first.' }
    $views = 'landscape','portrait'
    foreach ($view in $views) {
        if ((Test-Path -LiteralPath "work/fendi-$view.mp4") -and -not $Replace) {
            throw 'The 4K masters already exist in film/work. Use -Replace to render again.'
        }
    }
    New-Item -ItemType Directory -Force -Path work | Out-Null
    & $compiler /nologo /optimize+ /platform:x64 /out:work/Film.exe /r:System.Drawing.dll Studio.cs Camera.cs Finish.cs
    if ($LASTEXITCODE) { throw 'Could not compile the renderer.' }
    foreach ($view in $views) {
        & .\work\Film.exe $view
        if ($LASTEXITCODE) { throw "Render failed for $view." }
    }
} finally {
    Pop-Location
}
