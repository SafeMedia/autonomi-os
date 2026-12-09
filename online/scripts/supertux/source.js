const { execFileSync } = require("child_process");
const { createHash } = require("crypto");
const {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} = require("fs");
const { homedir } = require("os");
const { join } = require("path");
const { zipSync } = require("fflate");

const ROOT = join(__dirname, "../..");
const BUILD_SCRIPT = join(__dirname, "build.sh");
const PACK_DIR = join(ROOT, "packs/supertux");
const SOURCE_FILE = join(PACK_DIR, "SOURCE.txt");
const OUT = join(ROOT, "sources/supertux-source.zip");
const BUILD_ROOT = join(homedir(), "autonomi-build/supertux");
const MACHINE_TEXT = [homedir(), [".cargo", "registry", "src", ""].join("/")];
const WORK = process.argv[2] || join(BUILD_ROOT, "work");
const PORTS =
  process.argv[3] || join(BUILD_ROOT, "emsdk/upstream/emscripten/cache/ports");
const LIBS = ["zlib", "libpng", "freetype", "physfs", "fmt", "glm"];
const FIXED_MTIME = new Date(1980, 0, 1, 0, 0, 0);
const SHA_LINE = /^SHA-256 of the archive: .*$/m;

const fail = (message) => {
  throw new Error(`[supertux-source] ${message}`);
};

const git = (dir, ...args) =>
  execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });

const pinnedRevision = () => {
  const match = /^FORK_REV=([\da-f]{40})$/m.exec(
    readFileSync(BUILD_SCRIPT, "utf8")
  );

  if (!match) fail(`no FORK_REV in ${BUILD_SCRIPT}`);

  return match[1];
};

const trackedFiles = (dir, submodules) => {
  if (git(dir, "status", "--porcelain", "--ignore-submodules=none").trim()) {
    fail(`${dir} has changes; check it out clean first`);
  }

  return git(dir, "ls-files", ...(submodules ? ["--recurse-submodules"] : []))
    .split("\n")
    .filter(Boolean)
    .sort();
};

const committedFiles = (dir) => {
  const tar = execFileSync(
    "git",
    ["-C", dir, "archive", "--format=tar", "HEAD"],
    {
      maxBuffer: 512 * 1024 * 1024,
    }
  );
  const files = new Map();
  const text = (from, length) =>
    tar.toString("utf8", from, from + length).replace(/\0.*$/s, "");
  let at = 0;
  let longName;

  while (at + 512 <= tar.length && tar[at] !== 0) {
    const size = Number.parseInt(text(at + 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(tar[at + 156]);
    const prefix = text(at + 345, 155);
    const name =
      longName ?? (prefix ? `${prefix}/${text(at, 100)}` : text(at, 100));
    const mode = Number.parseInt(text(at + 100, 8).trim() || "644", 8);
    const body = tar.subarray(at + 512, at + 512 + size);

    longName = undefined;
    if (type === "x") {
      const path = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"));

      if (path) longName = path[1];
    } else if (type === "2") {
      files.set(name, {
        bytes: Buffer.from(text(at + 157, 100), "utf8"),
        mode: 0o120777,
      });
    } else if (type === "0" || type === "\0") {
      files.set(name, {
        bytes: Buffer.from(body),
        mode: mode & 0o111 ? 0o100755 : 0o100644,
      });
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }

  return files;
};

const readme = (
  revision,
  libs
) => `Source code of the SuperTux pack in Autonomi OS
=================================================

This archive is the source of the SuperTux pack (id "supertux"), as the
pack's SOURCE.txt describes. It holds:

supertux/
    SuperTux for the web from https://github.com/wasmga-me/supertux-wasm
    at commit ${revision}: upstream SuperTux
    (https://github.com/SuperTux/supertux) at commit
    6970d03397801427ab7ebe4740a5cdfc5da8d804, the 0.7.0 release, with the
    web build's changes on top (git log in a clone shows each one), and its
    git submodules in external/. Its data/ folder is left out: the pack
    holds it, file for file as that commit has it (in data-NN.bin, each
    file's place in data-index.json). SuperTux's code is under
    the GNU General Public License, version 3 or later (LICENSE.txt); the
    data's licences are in data/AUTHORS in the pack.

libs/
    The libraries scripts/supertux/build.sh compiles in, each at the tag
    that script names: ${libs.join(", ")}. PhysFS is as
    released; build.sh applies autonomi-os/scripts/supertux/physfs.diff to
    it before building.

emscripten-ports/
    SDL2, SDL2_image, Ogg, Vorbis and the other ports Emscripten 4.0.7
    fetched for the build, as the archives it downloaded.

autonomi-os/
    scripts/supertux/build.sh (builds all of it), packData.js (puts the
    data into the pack's chunks), physfs.diff and source.js (which made
    this archive), from the Autonomi OS source code,
    and packs/supertux/, the pack's own files (manifest.json, index.html)
    and its licence files, as they are in the pack. SOURCE.txt is left out
    because it names this archive's checksum.

To build: install emsdk 4.0.7 and CMake 3.28, put supertux/ back in a git
checkout with data/ from the pack (build.sh checks out the commit), and run
autonomi-os/scripts/supertux/build.sh.
`;

const build = () => {
  const revision = pinnedRevision();
  const src = join(WORK, "src");

  if (!existsSync(join(src, ".git"))) fail(`${src} is not a checkout`);
  if (git(src, "rev-parse", "HEAD").trim() !== revision) {
    fail(`${src} is not at ${revision}`);
  }

  const entries = new Map();
  const add = (path, bytes, mode = 0o100644) => {
    if (entries.has(path)) fail(`${path} twice`);
    entries.set(path, { bytes, mode });
  };
  const addTracked = (path, file) => {
    const stat = lstatSync(file);

    if (stat.isSymbolicLink()) {
      add(path, Buffer.from(readlinkSync(file), "utf8"), 0o120777);
    } else if (stat.isFile()) {
      add(path, readFileSync(file), stat.mode & 0o111 ? 0o100755 : 0o100644);
    }
  };

  for (const file of trackedFiles(src, true)) {
    if (!file.startsWith("data/")) {
      addTracked(`supertux/${file}`, join(src, file));
    }
  }

  const libs = LIBS.map((name) => {
    const dir = join(WORK, "libs", name);

    if (!existsSync(join(dir, ".git"))) fail(`${dir} is not a checkout`);
    for (const [file, { bytes, mode }] of [...committedFiles(dir)].sort(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)
    )) {
      add(`libs/${name}/${file}`, bytes, mode);
    }

    return `${name} ${git(dir, "describe", "--tags").trim()}`;
  });

  if (!existsSync(PORTS)) fail(`${PORTS} does not exist`);
  for (const name of readdirSync(PORTS).sort()) {
    if (/\.(zip|tar\.gz)$/.test(name)) {
      add(`emscripten-ports/${name}`, readFileSync(join(PORTS, name)));
    }
  }
  for (const name of ["build.sh", "packData.js", "physfs.diff", "source.js"]) {
    add(
      `autonomi-os/scripts/supertux/${name}`,
      readFileSync(join(__dirname, name))
    );
  }
  for (const name of readdirSync(PACK_DIR).sort()) {
    if (name !== "SOURCE.txt" && !name.startsWith(".")) {
      add(
        `autonomi-os/packs/supertux/${name}`,
        readFileSync(join(PACK_DIR, name))
      );
    }
  }

  const zipInput = {
    "README.txt": [
      Buffer.from(readme(revision, libs), "utf8"),
      { level: 9, mtime: FIXED_MTIME },
    ],
  };

  for (const path of [...entries.keys()].sort()) {
    const { bytes, mode } = entries.get(path);

    zipInput[path] = [
      new Uint8Array(bytes),
      { attrs: mode * 0x10000, level: 9, mtime: FIXED_MTIME, os: 3 },
    ];
  }

  for (const [path, [bytes]] of Object.entries(zipInput)) {
    const text = Buffer.from(bytes).toString("latin1");
    const found = MACHINE_TEXT.find((marker) => text.includes(marker));

    if (found)
      fail(`${path} holds "${found}"; a path of this machine never ships`);
  }

  const zip = zipSync(zipInput, { level: 9, mtime: FIXED_MTIME });
  const digest = createHash("sha256").update(zip).digest("hex");

  mkdirSync(join(ROOT, "sources"), { recursive: true });
  writeFileSync(OUT, zip);

  const source = readFileSync(SOURCE_FILE, "utf8");

  if (!SHA_LINE.test(source))
    fail(`no "SHA-256 of the archive" line in ${SOURCE_FILE}`);
  writeFileSync(
    SOURCE_FILE,
    source.replace(SHA_LINE, `SHA-256 of the archive: ${digest}`)
  );
  console.info(
    `[supertux-source] ${OUT}: ${entries.size + 1} files, ${(zip.length / 1024 / 1024).toFixed(1)} MB, SHA-256 ${digest}`
  );
};

build();
