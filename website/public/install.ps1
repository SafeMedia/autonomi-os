$ErrorActionPreference = "Stop"
$Version = "0.1.3"
$Base = if ($env:AUTONOMI_OS_BASE) { $env:AUTONOMI_OS_BASE } else { "https://safemedia.com/downloads" }
$Hashes = @{ "windows-x64" = "91b7bcca1d814e5a35ea6bfc1080d2c894d9d426b9866a36f24261251881647f"; "windows-arm64" = "b2df1bada6d538b3497d05acdd2632aa7c8142caee2af8fe156abc664845995e" }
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
