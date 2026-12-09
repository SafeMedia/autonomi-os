#!/bin/sh
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
crate=$here/crate

export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=/home/builder --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$crate=/snake"

cargo test --quiet --manifest-path "$crate/Cargo.toml"
cargo build --quiet --release --target wasm32-unknown-unknown --manifest-path "$crate/Cargo.toml"
cp "$crate/target/wasm32-unknown-unknown/release/snake.wasm" "$root/packs/snake/snake.wasm"
echo "Snake: $(wc -c < "$root/packs/snake/snake.wasm" | tr -d ' ') B in packs/snake/snake.wasm"
