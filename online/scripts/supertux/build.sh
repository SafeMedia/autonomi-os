#!/bin/sh
set -eu

FORK_REV=03137ea9c5a7386889126847b3a37b537e393f05
FORK_URL=https://github.com/wasmga-me/supertux-wasm.git
EMSDK_VERSION=4.0.7

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
work=${1:-$HOME/autonomi-build/supertux/work}
out=$root/apps/SuperTux
jobs=$(sysctl -n hw.ncpu 2>/dev/null || nproc)

if [ -n "${CMAKE_BIN:-}" ]; then PATH=$CMAKE_BIN:$PATH; fi
if ! command -v emcc >/dev/null 2>&1; then
  # shellcheck disable=SC1090
  . "${EMSDK_ENV:-$HOME/autonomi-build/supertux/emsdk/emsdk_env.sh}" >/dev/null
fi
case "$(cmake --version | head -1)" in
  *" 3."[3-9][0-9]*) echo "cmake 3.30 or newer cannot configure simplesquirrel here: use 3.28" >&2; exit 1 ;;
esac
case "$(emcc --version | head -1)" in
  *" $EMSDK_VERSION "*) ;;
  *) echo "warning: built and tested with emsdk $EMSDK_VERSION" >&2 ;;
esac

prefix=$work/deps
mkdir -p "$work/libs"
prefix_map="-ffile-prefix-map=$work=/supertux -ffile-prefix-map=$HOME=/home/builder"
dep() {
  name=$1 repo=$2 tag=$3
  shift 3
  [ -f "$work/libs/$name.done" ] && return
  rm -rf "$work/libs/$name"
  git -c advice.detachedHead=false clone -q --depth 1 -b "$tag" "https://github.com/$repo.git" "$work/libs/$name"
  if [ "$name" = physfs ]; then git -C "$work/libs/physfs" apply "$here/physfs.diff"; fi
  emcmake cmake -S "$work/libs/$name" -B "$work/libs/$name/build" -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_PREFIX_PATH="$prefix" -DCMAKE_FIND_ROOT_PATH="$prefix" \
    -DCMAKE_C_FLAGS="$prefix_map" -DCMAKE_CXX_FLAGS="$prefix_map" \
    -DBUILD_SHARED_LIBS=OFF -DCMAKE_POLICY_VERSION_MINIMUM=3.5 "$@"
  make -j"${JOBS:-$jobs}" -C "$work/libs/$name/build" install
  touch "$work/libs/$name.done"
}
JOBS=1 dep zlib madler/zlib v1.3.1 -DZLIB_BUILD_EXAMPLES=OFF
dep libpng pnggroup/libpng v1.6.47 -DPNG_SHARED=OFF -DPNG_TESTS=OFF -DPNG_TOOLS=OFF
dep freetype freetype/freetype VER-2-13-3 -DFT_DISABLE_HARFBUZZ=ON -DFT_DISABLE_BROTLI=ON -DFT_DISABLE_BZIP2=ON -DFT_REQUIRE_PNG=ON -DFT_REQUIRE_ZLIB=ON
dep physfs icculus/physfs release-3.2.0 -DPHYSFS_BUILD_SHARED=OFF -DPHYSFS_BUILD_TEST=OFF -DPHYSFS_BUILD_DOCS=OFF
dep fmt fmtlib/fmt 11.1.4 -DFMT_TEST=OFF -DFMT_DOC=OFF
dep glm g-truc/glm 1.0.1 -DGLM_BUILD_TESTS=OFF
grep -q "PhysFS::PhysFS ALIAS" "$prefix/lib/cmake/PhysFS/PhysFSConfig.cmake" ||
  printf '\nif(NOT TARGET PhysFS::PhysFS)\n  add_library(PhysFS::PhysFS ALIAS PhysFS::PhysFS-static)\nendif()\n' >> "$prefix/lib/cmake/PhysFS/PhysFSConfig.cmake"

if [ ! -d "$work/src/.git" ]; then
  git clone -q "$FORK_URL" "$work/src"
fi
git -C "$work/src" fetch -q origin "$FORK_REV" 2>/dev/null || true
git -C "$work/src" checkout -q -f "$FORK_REV"
git -C "$work/src" submodule update -q --init --recursive
git -C "$work/src" rev-parse -q --verify refs/tags/v0.7.0 >/dev/null ||
  git -C "$work/src" fetch -q https://github.com/SuperTux/supertux.git refs/tags/v0.7.0:refs/tags/v0.7.0
sed -i.orig "s/-sEXPORTED_RUNTIME_METHODS=\['ccall','cwrap'\]/-sEXPORTED_RUNTIME_METHODS=['ccall','cwrap','callMain','FS']/" "$work/src/CMakeLists.txt"
grep -q "'callMain','FS'" "$work/src/CMakeLists.txt" || { echo "the export list in CMakeLists.txt was not found" >&2; exit 1; }

emcmake cmake -S "$work/src" -B "$work/build" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_PREFIX_PATH="$prefix" -DCMAKE_FIND_ROOT_PATH="$prefix" -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
  -DCMAKE_C_FLAGS="$prefix_map" -DCMAKE_CXX_FLAGS="$prefix_map" \
  -DENABLE_NETWORKING=OFF -DPhysFS_PREFER_FIND_PACKAGE=ON -DIS_SUPERTUX_RELEASE=ON
make -j"$jobs" -C "$work/build" supertux2
mv "$work/src/CMakeLists.txt.orig" "$work/src/CMakeLists.txt"

rm -rf "$out"
mkdir -p "$out"
cp "$work/build/supertux2.js" "$work/build/supertux2.wasm" "$out/"
git -C "$work/src" archive --format=tar "$FORK_REV" data | tar -x -C "$out"
node "$here/packData.js" "$out"
echo "SuperTux: $(du -sh "$out" | cut -f1) in $out"
