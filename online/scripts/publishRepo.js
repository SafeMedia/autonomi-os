const { execFileSync } = require("child_process");
const {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} = require("fs");
const { homedir } = require("os");
const { basename, dirname, join, relative, resolve, sep } = require("path");
const {
  stripCssComments,
  stripHashComments,
  stripHtmlComments,
  stripJsonComments,
  stripRustComments,
  stripTsComments,
  tsComments,
} = require("./comments");
const { forbiddenTexts } = require("./stripBuildPaths");

const ROOT = resolve(__dirname, "..");
const PROJECT = dirname(ROOT);

const ROOT_FILES = [
  "README.md",
  ".gitignore",
  ".github/workflows/release.yml",
  ".github/workflows/tests.yml",
];

const VENDORED = [
  /^apps\/(?!autotube\/|automusic\/|dbviewer\/)/,
  /^public\/(?!System\/sandbox\/)/,
  /^icons\//,
  /^textures\//,
];

const PARTS = [
  {
    exclude: [/^\.vscode\//, /^\.github\//],
    files: (dir) => gitFiles(dir),
    name: "online",
    vendored: VENDORED,
  },
  {
    exclude: [/^target\//, /^PLAN\.md$/, /^\.github\//],
    files: (dir) => walk(dir),
    name: "helper",
    vendored: [],
  },
  {
    exclude: [
      /^node_modules\//,
      /^out\//,
      /^\.next\//,
      /^\.shots\//,
      /^\.screens\//,
      /^downloads\/(?!\.gitkeep$)/,
      /^(?:PLAN|DESIGN|CONTENT)\.md$/,
      /^tsconfig\.tsbuildinfo$/,
      /^\.env$/,
      /(?:^|\/)\.DS_Store$/,
    ],
    files: (dir) => walk(dir),
    name: "website",
    vendored: [],
  },
];

const SCRIPT_FILE = /\.(?:[cm]?[jt]sx?)$/i;
const HASH_FILE =
  /\.(?:sh|ps1|ya?ml|toml|editorconfig|gitignore|gitattributes|prettierignore|dockerignore)$|(?:^|\/)(?:Dockerfile|Caddyfile|\.env\.example|\.husky\/pre-commit)$/i;

const fail = (message) => {
  throw new Error(message);
};

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const gitFiles = (dir) =>
  [
    ...new Set(
      execFileSync(
        "git",
        ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        { cwd: dir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
      )
        .split("\0")
        .filter(Boolean)
    ),
  ]
    .filter((path) => {
      try {
        return statSync(join(dir, path)).isFile();
      } catch {
        return false;
      }
    })
    .sort(byCodeUnit);

const walk = (dir) => {
  const files = [];
  const visit = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);

      if (entry.isDirectory()) visit(path);
      else if (entry.isFile())
        files.push(relative(dir, path).split(sep).join("/"));
    }
  };

  visit(dir);

  return files.sort(byCodeUnit);
};

const forbidden = () => {
  const latin1 = (text) =>
    Buffer.from(text, "utf8").toString("latin1").toLowerCase();

  return [
    ...new Set([
      ...forbiddenTexts(),
      latin1(homedir()),
      latin1(PROJECT),
      latin1(`${homedir().replace(/^\/Users\//, "/users/")}`),
    ]),
  ].filter((text) => text.length > 3);
};

const stripperFor = (path) => {
  const name = basename(path);

  if (SCRIPT_FILE.test(name)) {
    return (text, shown) => stripTsComments(text, name, shown);
  }
  if (/\.css$/i.test(name)) return stripCssComments;
  if (/\.html?$/i.test(name)) {
    return (text, shown) =>
      stripHtmlComments(text, shown, { directives: true });
  }
  if (/\.rs$/i.test(name)) return stripRustComments;
  if (/\.json$/i.test(name)) return stripJsonComments;
  if (HASH_FILE.test(path)) return (text) => stripHashComments(text);

  return undefined;
};

const keptComments = (text, name) => {
  try {
    return tsComments(text, name).length;
  } catch {
    return 0;
  }
};

const publish = ({ check = false, out }) => {
  const banned = forbidden();
  const report = {
    bytesAfter: 0,
    bytesBefore: 0,
    files: 0,
    kept: 0,
    stripped: [],
  };
  const problems = [];

  if (!check) {
    if (existsSync(out)) {
      for (const entry of readdirSync(out)) {
        if (entry !== ".git")
          rmSync(join(out, entry), { force: true, recursive: true });
      }
    }
    mkdirSync(out, { recursive: true });
  }

  const emit = (target, data, mode) => {
    const lower = data.toString("latin1").toLowerCase();
    const hit = banned.find((text) => lower.includes(text));

    if (hit) problems.push(`${target} holds "${hit}"`);
    if (check) return;
    mkdirSync(dirname(join(out, target)), { recursive: true });
    writeFileSync(join(out, target), data, { mode });
  };

  for (const path of ROOT_FILES) {
    const source = join(PROJECT, path);

    if (!existsSync(source)) fail(`the project root has no ${path}`);
    const data = readFileSync(source);
    const strip = path === "README.md" ? undefined : stripperFor(path);
    const text = strip ? strip(data.toString("utf8"), path) : undefined;

    report.files += 1;
    emit(
      path,
      text === undefined ? data : Buffer.from(text, "utf8"),
      statSync(source).mode
    );
  }

  for (const part of PARTS) {
    const dir = join(PROJECT, part.name);

    if (!existsSync(dir)) fail(`${dir} does not exist`);
    for (const path of part.files(dir)) {
      if (part.exclude.some((pattern) => pattern.test(path))) continue;

      const source = join(dir, path);
      const target = `${part.name}/${path}`;
      const data = readFileSync(source);
      const mode = statSync(source).mode;
      const ours = !part.vendored.some((pattern) => pattern.test(path));
      const strip = ours ? stripperFor(path) : undefined;

      report.files += 1;
      if (!strip) {
        emit(target, data, mode);
        continue;
      }

      const text = data.toString("utf8");

      if (!Buffer.from(text, "utf8").equals(data)) {
        fail(`${target} is not UTF-8 text`);
      }

      const stripped = strip(text, target);

      if (stripped !== text) {
        report.stripped.push(target);
        report.bytesBefore += data.length;
        report.bytesAfter += Buffer.byteLength(stripped, "utf8");
      }
      if (SCRIPT_FILE.test(path))
        report.kept += keptComments(stripped, basename(path));
      emit(target, Buffer.from(stripped, "utf8"), mode);
    }
  }

  return { ...report, problems };
};

module.exports = { PARTS, ROOT_FILES, VENDORED, publish, stripperFor };

if (require.main === module) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const outIndex = args.indexOf("--out");
  const out = outIndex === -1 ? undefined : resolve(args[outIndex + 1] || "");

  if (!out) {
    console.error(
      "Usage: node scripts/publishRepo.js --out <folder> [--check]"
    );
    process.exit(2);
  }

  const { bytesAfter, bytesBefore, files, kept, problems, stripped } = publish({
    check,
    out,
  });
  const byFolder = new Map();

  for (const path of stripped) {
    const key = path.split("/").slice(0, 2).join("/");

    byFolder.set(key, (byFolder.get(key) || 0) + 1);
  }
  console.log(
    `${check ? "would write" : "wrote"} ${files} files${check ? "" : ` to ${out}`}; ${stripped.length} of ours lost their comments (${((bytesBefore - bytesAfter) / 1024).toFixed(0)} KB), ${kept} comments tools read were kept`
  );
  for (const [folder, count] of [...byFolder].sort()) {
    console.log(`  ${String(count).padStart(4)}  ${folder}`);
  }
  if (problems.length > 0) {
    console.error(
      `a text that never ships is in the copy:\n${problems.map((line) => `  ${line}`).join("\n")}`
    );
    process.exit(1);
  }
}
