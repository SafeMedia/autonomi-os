$ErrorActionPreference = "Stop"
$Version = "0.1.1"
$Base = if ($env:AUTONOMI_OS_BASE) { $env:AUTONOMI_OS_BASE } else { "https://safemedia.com/downloads" }
$Hashes = @{ "windows-x64" = "c5297729f83f9cfa1dbfe802b8281ecb67ae8fc7f8919deeabec57341eaf10a2"; "windows-arm64" = "7123de89e27bf3ab8ea7fb55003d37786a5de9eeba1cc1874db8e6e4de232b53" }
$Platform = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "windows-arm64" } else { "windows-x64" }
$Sha = $Hashes[$Platform]
if (-not $Version -or -not $Sha) { throw "There is no build for $Platform yet. The online version is at https://safemedia.com/autonomi-os/" }
$File = "autonomi-os-$Version-$Platform.zip"
$Home_ = Join-Path $env:LOCALAPPDATA "Autonomi OS"
$Dir = Join-Path $Home_ "bin"
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$Tmp = Join-Path ([System.IO.Path]::GetTempPath()) $File
Write-Host "Downloading $File"
Invoke-WebRequest -Uri "$Base/$File" -OutFile $Tmp -UseBasicParsing
$Got = (Get-FileHash -Path $Tmp -Algorithm SHA256).Hash.ToLower()
if ($Got -ne $Sha) { Remove-Item $Tmp; throw "The download does not match its checksum; nothing installed." }
Expand-Archive -Path $Tmp -DestinationPath $Dir -Force
Remove-Item $Tmp
Set-Content -Path (Join-Path $Home_ "install.json") -Value ('{"method":"script","version":"' + $Version + '"}')
$UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (($UserPath -split ";") -notcontains $Dir) {
  [Environment]::SetEnvironmentVariable("Path", (($UserPath.TrimEnd(";")) + ";" + $Dir), "User")
  Write-Host "Added $Dir to your PATH."
}
Write-Host "Installed autonomi-os $Version in $Dir. Open a new terminal and run: autonomi-os"
