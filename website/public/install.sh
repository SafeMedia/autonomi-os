#!/bin/sh
set -eu
VERSION="0.1.1"
BASE="${AUTONOMI_OS_BASE:-https://safemedia.com/downloads}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/.local/bin}"
os=$(uname -s); arch=$(uname -m)
case "$os-$arch" in
  Darwin-arm64) platform=macos-arm64; sha="30837b2cf71c6c677dab879f72d145c4262164340986e5ce5f54b1db7d1dde23" ;;
  Darwin-x86_64) platform=macos-x64; sha="e330ca0b65ecd4d5f0a91bf2b1394206c3e49f1b26a154b3938b152f1da67c12" ;;
  Linux-x86_64) platform=linux-x64; sha="52c9f5fde8aabe48e561db5629b75bc4f80f9c49fee3313786ffc7eb4b3327c9" ;;
  Linux-aarch64|Linux-arm64) platform=linux-arm64; sha="4fedfba176b0190646bcdd1836ba1c338e6a383e19ac7c1512b6659558325ac1" ;;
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
