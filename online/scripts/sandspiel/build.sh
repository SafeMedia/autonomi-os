#!/bin/sh
set -eu

SANDSPIEL_REV=9936e06b07a583aedfba9589c0cead2917f405fb
SANDSPIEL_URL=https://github.com/MaxBittker/sandspiel.git

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
work=${1:-$HOME/autonomi-build/sandspiel}
out=$root/apps/Sandspiel
wasm_pack=${WASM_PACK:-$(command -v wasm-pack || echo "$HOME/autonomi-build/sandspiel/tools/bin/wasm-pack")}

if [ ! -d "$work/src/.git" ]; then
  git clone -q "$SANDSPIEL_URL" "$work/src"
fi
git -C "$work/src" fetch -q origin "$SANDSPIEL_REV" 2>/dev/null || true

rm -rf "$work/build"
mkdir -p "$work/build"
git -C "$work/src" archive --format=tar "$SANDSPIEL_REV" | tar -x -C "$work/build"
cp -R "$here/overlay/." "$work/build/"

cd "$work/build"
cat > package.json <<'JSON'
{
  "name": "sandspiel-autonomi-os",
  "private": true,
  "devDependencies": {
    "dat.gui": "0.7.9",
    "glsl-hsv2rgb": "1.0.0",
    "glsl-noise": "0.0.0",
    "glsl-random": "0.0.5",
    "glslify": "6.4.1",
    "glslify-loader": "1.0.2",
    "raw-loader": "1.0.0",
    "webpack": "5.104.1",
    "webpack-cli": "5.1.4"
  }
}
JSON
rm -f pnpm-lock.yaml yarn.lock
npm install --no-audit --no-fund --loglevel=error --legacy-peer-deps

export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=/home/builder --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$work=/sandspiel"
"$wasm_pack" build crate --release --target bundler
npx webpack --config webpack.config.js

rm -rf "$out"
mkdir -p "$out"
cp dist/sandspiel.js dist/sandspiel.wasm index.html os.css js/styles.css LICENSE "$out/"
echo "Sandspiel: $(du -sh "$out" | cut -f1) in $out"
