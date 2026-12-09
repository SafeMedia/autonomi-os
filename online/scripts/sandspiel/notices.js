const { execFileSync } = require("child_process");
const { existsSync, readdirSync, readFileSync, writeFileSync } = require("fs");
const { homedir } = require("os");
const { join } = require("path");

const ROOT = join(__dirname, "../..");
const WORK = process.argv[2] || join(homedir(), "autonomi-build/sandspiel");
const BUILD = join(WORK, "build");
const OUT = join(ROOT, "packs/sandspiel/THIRD_PARTY_NOTICES.txt");
const RULE = "=".repeat(78);
const LINE = "-".repeat(78);

const NPM = [
  ["dat.gui", "LICENSE"],
  ["glsl-noise", "LICENSE"],
  ["glsl-random", "LICENSE.md"],
];
const BUILD_TIME = new Set([
  "bumpalo",
  "proc-macro2",
  "quote",
  "syn",
  "unicode-ident",
  "wasm-bindgen-macro",
  "wasm-bindgen-macro-support",
]);

const read = (path) =>
  readFileSync(path, "utf8").replace(/\r\n/g, "\n").trimEnd();

const registryDir = (crate) => {
  const base = join(
    process.env.CARGO_HOME || join(homedir(), ".cargo"),
    "registry/src"
  );

  for (const index of readdirSync(base)) {
    if (existsSync(join(base, index, crate))) return join(base, index, crate);
  }
  throw new Error(`${crate} is not in cargo's registry: build first`);
};

const crates = () =>
  [
    ...new Set(
      execFileSync(
        "cargo",
        [
          "tree",
          "-e",
          "normal",
          "--target",
          "wasm32-unknown-unknown",
          "--prefix",
          "none",
        ],
        { cwd: join(BUILD, "crate"), encoding: "utf8" }
      )
        .split("\n")
        .map((line) => /^(\S+) v(\S+)/.exec(line))
        .filter(Boolean)
        .map(([, name, version]) => `${name} ${version}`)
    ),
  ]
    .filter((entry) => {
      const [name] = entry.split(" ");

      return name !== "sandtable" && !BUILD_TIME.has(name);
    })
    .sort();

const section = (title) => `\n${RULE}\n${title}\n${RULE}\n`;
const entry = (name, source, licence, text) =>
  `\n${LINE}\n${name}\nSource: ${source}\nLicence: ${licence}\n${LINE}\n\n${text}\n`;

const fluidHeader = () => {
  const lines = [];

  for (const line of read(join(BUILD, "js/fluid.js")).split("\n")) {
    if (!line.startsWith("//")) break;
    lines.push(line.replace(/^\/\/ ?/, ""));
  }

  return lines.join("\n").trim();
};

const write = () => {
  const crateList = crates();
  const parts = [
    `Sandspiel: third-party notices
==============================

sandspiel.js and sandspiel.wasm are Sandspiel, Max Bittker's falling sand
game (https://github.com/MaxBittker/sandspiel, MIT; LICENSE.txt), built by
scripts/sandspiel/build.sh in the Autonomi OS source code: its Rust crate
compiled to WebAssembly with wasm-pack, and its JavaScript bundled with
webpack, with the libraries below. This file is made by
scripts/sandspiel/notices.js from those libraries' own licence files.

Part 1 is the JavaScript in sandspiel.js, part 2 the Rust crates in
sandspiel.wasm (each offered under MIT or Apache-2.0, used here under MIT),
part 3 Rust's standard library. The pack's own files (index.html, os.css,
the controls and entry module that replace upstream's online parts) were
written for Autonomi OS and are under its MIT licence.
`,
    section("1. JavaScript and shaders in sandspiel.js"),
    entry(
      "WebGL Fluid Simulation (js/fluid.js, adapted by Max Bittker)",
      "https://github.com/PavelDoGreat/WebGL-Fluid-Simulation, as js/fluid.js carries it",
      "MIT",
      fluidHeader()
    ),
  ];

  for (const [name, file] of NPM) {
    const dir = join(BUILD, "node_modules", name);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

    parts.push(
      entry(
        `${name} ${pkg.version}`,
        `https://www.npmjs.com/package/${name}/v/${pkg.version}`,
        String(pkg.license),
        read(join(dir, file))
      )
    );
  }
  parts.push(
    entry(
      `glsl-hsv2rgb ${JSON.parse(readFileSync(join(BUILD, "node_modules/glsl-hsv2rgb/package.json"), "utf8")).version}`,
      "https://github.com/hughsk/glsl-hsv2rgb",
      "none stated",
      `The package (four lines of GLSL, which the sand shader includes) names no
licence, and its repository has no licence file. Its code is the HSV to
RGB conversion Sam Hocevar published in 2013
(http://lolengine.net/blog/2013/07/27/rgb-to-hsv-in-glsl, and in his Stack
Overflow answer https://stackoverflow.com/a/17897228), which the projects
that copy it credit to him under the WTFPL.`
    )
  );

  parts.push(section(`2. Rust crates in sandspiel.wasm (${crateList.length})`));
  for (const item of crateList) {
    const [name, version] = item.split(" ");
    const dir = registryDir(`${name}-${version}`);
    const toml = readFileSync(join(dir, "Cargo.toml"), "utf8");
    const licence =
      (/^license\s*=\s*"([^"]*)"/m.exec(toml) || [])[1] || "see the crate";
    const file = ["LICENSE-MIT", "LICENSE"].find((candidate) =>
      existsSync(join(dir, candidate))
    );
    const copyright = existsSync(join(dir, "COPYRIGHT"))
      ? `${read(join(dir, "COPYRIGHT"))}\n\n`
      : "";

    parts.push(
      entry(
        `${name} ${version}`,
        `https://crates.io/crates/${name}/${version}`,
        /\bOR\b|\//.test(licence) ? `${licence} (used under MIT)` : licence,
        `${copyright}${read(join(dir, file))}`
      )
    );
  }

  const sysroot = execFileSync("rustc", ["--print", "sysroot"], {
    encoding: "utf8",
  }).trim();
  const rustc = execFileSync("rustc", ["--version"], {
    encoding: "utf8",
  }).trim();

  parts.push(
    section("3. Rust's standard library"),
    entry(
      `The Rust standard library (core, alloc, std), from ${rustc}`,
      "https://github.com/rust-lang/rust",
      "MIT OR Apache-2.0 (used under MIT)",
      `Copyrights in the Rust project are retained by their contributors (its
COPYRIGHT file); the MIT licence it offers, as the toolchain ships it:

${read(join(sysroot, "share/doc/rust/licenses/MIT.txt"))}`
    )
  );

  parts.push(
    section("The pack's own files"),
    `\nindex.html, os.css and the controls and entry module that replace
upstream's online parts (scripts/sandspiel/overlay) were written for
Autonomi OS. They come from the Autonomi OS repository, whose licence covers
them; here it is, word for word:

${read(join(ROOT, "LICENSE"))}\n`
  );

  writeFileSync(OUT, `${parts.join("").trimEnd()}\n`);
  console.info(
    `[sandspiel-notices] ${OUT}: ${crateList.length} crates, ${NPM.length + 2} JavaScript parts`
  );
};

write();
