
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOWNLOADS = join(SITE, "downloads");
const PLATFORMS = ["macos-arm64", "macos-x64", "windows-x64", "windows-arm64", "linux-x64", "linux-arm64"];
const SITE_URL = (readFileSync(join(SITE, "site.config.ts"), "utf8").match(/SITE_URL = "([^"]+)"/) ?? [])[1] ?? "https://safemedia.com";
const NAME = /^autonomi-os-(\d+\.\d+\.\d+)-([a-z0-9-]+)\.(tar\.gz|zip)$/;

const versionArg = (() => {
  const i = process.argv.indexOf("--version");
  return i === -1 ? undefined : process.argv[i + 1];
})();

const files = readdirSync(DOWNLOADS).filter((f) => NAME.test(f));
const versions = [...new Set(files.map((f) => f.match(NAME)[1]))].sort((a, b) =>
  a.localeCompare(b, "en", { numeric: true })
);
const version = versionArg ?? versions.at(-1) ?? "";
const builds = {};
for (const file of files) {
  const [, v, platform, ext] = file.match(NAME);
  if (v !== version || !PLATFORMS.includes(platform)) continue;
  if ((platform.startsWith("windows") && ext !== "zip") || (!platform.startsWith("windows") && ext !== "tar.gz")) continue;
  const bytes = readFileSync(join(DOWNLOADS, file));
  builds[platform] = { file, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length };
}

mkdirSync(join(SITE, "content"), { recursive: true });
writeFileSync(join(SITE, "content", "downloads.json"), `${JSON.stringify({ version, files: builds }, null, 2)}\n`);

const hash = (platform) => builds[platform]?.sha256 ?? "";

const sh = `#!/bin/sh
# Installs the Autonomi OS local version (the autonomi-os helper) for this
# user: no administrator rights, nothing outside your home folder. Then run
# \`autonomi-os\`. Set INSTALL_DIR to put the program elsewhere than
# ~/.local/bin. Made by scripts/downloads.mjs of the website.
set -eu
VERSION="${version}"
BASE="\${AUTONOMI_OS_BASE:-${SITE_URL}/downloads}"
INSTALL_DIR="\${INSTALL_DIR:-\$HOME/.local/bin}"
os=\$(uname -s); arch=\$(uname -m)
case "\$os-\$arch" in
  Darwin-arm64) platform=macos-arm64; sha="${hash("macos-arm64")}" ;;
  Darwin-x86_64) platform=macos-x64; sha="${hash("macos-x64")}" ;;
  Linux-x86_64) platform=linux-x64; sha="${hash("linux-x64")}" ;;
  Linux-aarch64|Linux-arm64) platform=linux-arm64; sha="${hash("linux-arm64")}" ;;
  *) echo "There is no build of Autonomi OS for \$os on \$arch." >&2; exit 1 ;;
esac
if [ -z "\$VERSION" ] || [ -z "\$sha" ]; then
  echo "There is no build for \$platform yet. The online version is at ${SITE_URL}/autonomi-os/" >&2; exit 1
fi
file="autonomi-os-\$VERSION-\$platform.tar.gz"
tmp=\$(mktemp -d); trap 'rm -rf "\$tmp"' EXIT
echo "Downloading \$file"
curl -fsSL "\$BASE/\$file" -o "\$tmp/\$file"
if command -v shasum >/dev/null 2>&1; then got=\$(shasum -a 256 "\$tmp/\$file" | cut -c1-64); else got=\$(sha256sum "\$tmp/\$file" | cut -c1-64); fi
if [ "\$got" != "\$sha" ]; then echo "The download does not match its checksum; nothing installed." >&2; exit 1; fi
tar -xzf "\$tmp/\$file" -C "\$tmp"
mkdir -p "\$INSTALL_DIR"
mv -f "\$tmp/autonomi-os" "\$INSTALL_DIR/autonomi-os"
chmod 755 "\$INSTALL_DIR/autonomi-os"
case "\$os" in
  Darwin) home="\${AUTONOMI_OS_HOME:-\$HOME/Library/Application Support/Autonomi OS}" ;;
  *) home="\${AUTONOMI_OS_HOME:-\${XDG_DATA_HOME:-\$HOME/.local/share}/autonomi-os}" ;;
esac
mkdir -p "\$home" && printf '{"method":"script","version":"%s"}\\n' "\$VERSION" > "\$home/install.json"
echo "Installed autonomi-os \$VERSION in \$INSTALL_DIR"
case ":\$PATH:" in
  *":\$INSTALL_DIR:"*) echo "Run: autonomi-os" ;;
  *) echo "Run: \$INSTALL_DIR/autonomi-os   (add \$INSTALL_DIR to your PATH to run it as autonomi-os)" ;;
esac
`;

const ps1 = `# Installs the Autonomi OS local version (the autonomi-os helper) for this
# user, into %LOCALAPPDATA%\\Autonomi OS\\bin, and adds that folder to your
# PATH. No administrator rights. Then open a new terminal and run
# autonomi-os. Made by scripts/downloads.mjs of the website.
$ErrorActionPreference = "Stop"
$Version = "${version}"
$Base = if ($env:AUTONOMI_OS_BASE) { $env:AUTONOMI_OS_BASE } else { "${SITE_URL}/downloads" }
$Hashes = @{ "windows-x64" = "${hash("windows-x64")}"; "windows-arm64" = "${hash("windows-arm64")}" }
$Platform = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "windows-arm64" } else { "windows-x64" }
$Sha = $Hashes[$Platform]
if (-not $Version -or -not $Sha) { throw "There is no build for $Platform yet. The online version is at ${SITE_URL}/autonomi-os/" }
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
`;

writeFileSync(join(SITE, "public", "install.sh"), sh);
writeFileSync(join(SITE, "public", "install.ps1"), ps1);
console.log(
  version
    ? `version ${version}: ${Object.keys(builds).join(", ") || "no builds"}; content/downloads.json, public/install.sh and public/install.ps1 written`
    : "no builds in downloads/: empty content/downloads.json and installers that say so written"
);
