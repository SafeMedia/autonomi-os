#!/bin/sh
set -eu
VERSION="0.1.3"
BASE="${AUTONOMI_OS_BASE:-https://safemedia.com/downloads}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/.local/bin}"
os=$(uname -s); arch=$(uname -m)
case "$os-$arch" in
  Darwin-arm64) platform=macos-arm64; sha="0e23f9e4e2a04343c2d29f3f2d0dbed65ac824eba15507fa5ea169a8794cd988" ;;
  Darwin-x86_64) platform=macos-x64; sha="f3a4cb7afab769db0289555a0009e14a03326fb10b1997660f1be5f3d784e853" ;;
  Linux-x86_64) platform=linux-x64; sha="a4175fe074c72ce7b464f54aa8ea1b3b1b86a57d53282c760b9846ab1a1954a8" ;;
  Linux-aarch64|Linux-arm64) platform=linux-arm64; sha="f2161f9df4136b5f9364b0a6e81dd175625fc05d491efce12a7a15211b2cbc23" ;;
  *) echo "There is no build of Autonomi OS for $os on $arch." >&2; exit 1 ;;
esac
if [ -z "$VERSION" ] || [ -z "$sha" ]; then
  echo "There is no build for $platform yet. The online version is at https://safemedia.com/autonomi-os/" >&2; exit 1
fi
file="autonomi-os-$VERSION-$platform.tar.gz"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
echo "Downloading $file"
curl -fsSL "$BASE/$file" -o "$tmp/$file"
if command -v shasum >/dev/null 2>&1; then got=$(shasum -a 256 "$tmp/$file" | cut -c1-64); else got=$(sha256sum "$tmp/$file" | cut -c1-64); fi
if [ "$got" != "$sha" ]; then echo "The download does not match its checksum; nothing installed." >&2; exit 1; fi
tar -xzf "$tmp/$file" -C "$tmp"
mkdir -p "$INSTALL_DIR"
mv -f "$tmp/autonomi-os" "$INSTALL_DIR/autonomi-os"
chmod 755 "$INSTALL_DIR/autonomi-os"
case "$os" in
  Darwin) home="${AUTONOMI_OS_HOME:-$HOME/Library/Application Support/Autonomi OS}" ;;
  *) home="${AUTONOMI_OS_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/autonomi-os}" ;;
esac
mkdir -p "$home" && printf '{"method":"script","version":"%s"}\n' "$VERSION" > "$home/install.json"
echo "Installed autonomi-os $VERSION in $INSTALL_DIR"
case ":$PATH:" in
  *":$INSTALL_DIR:"*) echo "Run: autonomi-os" ;;
  *) echo "Run: $INSTALL_DIR/autonomi-os   (add $INSTALL_DIR to your PATH to run it as autonomi-os)" ;;
esac
