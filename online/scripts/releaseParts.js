const { createHash } = require("crypto");
const {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} = require("fs");
const { basename, join, relative, sep } = require("path");
const { zipSync } = require("fflate");
const { forbiddenTexts } = require("./stripBuildPaths");
const { readKeyFile, SIGNING_KEY_ENV } = require("./generateSigningKey");

const FORMAT = "autonomi-os-release/1";
const COMPRESSION_LEVEL = 6;
const FIXED_MTIME = new Date(2000, 0, 1, 0, 0, 0);
const SKIPPED_FILES = new Set([".DS_Store", "Thumbs.db"]);
const PLACEHOLDER_ADDRESS = "0".repeat(64);
const DEFAULT_EXPIRES_DAYS = 120;
const PACKS_INDEX = "packs/index.json";
const PLATFORMS = [
  "macos-arm64",
  "macos-x64",
  "windows-x64",
  "windows-arm64",
  "linux-x64",
  "linux-arm64",
];

const PART_RULES = [
  ["System/sandbox/", "core", true, 1],
  ["System/Ant/", "ant", true, 2],
  ["System/", "system", true, 2],
  ["catalogs/", "catalogs", true, 3],
  ["packs/", "packs", true, 4],
  ["Program Files/BoxedWine/", "boxedwine", false, 15],
  ["Program Files/Pyodide/", "pyodide", false, 14],
  ["Program Files/StableDiffusion/", "stablediffusion", false, 13],
  ["Program Files/EmulatorJs/", "emulatorjs", false, 12],
  ["Program Files/Video.js/", "videojs", false, 11],
  ["Program Files/Virtual x86/", "v86", false, 10],
  ["Program Files/PDF.js/", "pdfjs", false, 9],
  ["Program Files/js-dos/", "jsdos", false, 8],
  ["Program Files/DesktopFly/", "desktopfly", false, 7],
  ["Program Files/Webamp/", "webamp", false, 6],
  ["Program Files/", "programs-small", false, 5],
];
const CORE = ["core", true, 1];

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isHex64 = (text) => /^[\da-f]{64}$/.test(text);

const parseArgs = (argv) => {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) fail(`unexpected argument ${arg}`);
    const name = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) options[name] = true;
    else {
      options[name] = next;
      i += 1;
    }
  }
  return options;
};

const required = (options, name) => {
  if (typeof options[name] !== "string" || options[name] === "")
    fail(`--${name} is needed`);
  return options[name];
};

const canonicalJson = (value) => {
  switch (typeof value) {
    case "boolean":
    case "string":
      return JSON.stringify(value);
    case "number":
      if (Number.isInteger(value)) return JSON.stringify(value);
      break;
    case "object":
      if (value === null) return "null";
      if (Array.isArray(value))
        return `[${value.map(canonicalJson).join(",")}]`;
      return `{${Object.keys(value)
        .sort(byCodeUnit)
        .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
        .join(",")}}`;
    default:
      break;
  }
  throw new TypeError(
    "a manifest holds only null, booleans, whole numbers, strings, arrays and objects"
  );
};

const listFiles = (root) => {
  const files = [];
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (SKIPPED_FILES.has(entry.name)) continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile())
        files.push(relative(root, path).split(sep).join("/"));
    }
  };
  walk(root);
  return files.sort(byCodeUnit);
};

/**
 * @param {string} path
 * @param {{ prefix?: unknown }} part
 * @returns {string}
 */
const corePathOf = (path, { prefix }) => {
  if (typeof prefix === "string" && prefix) return prefix;

  return path.includes("/") ? `${path.split("/")[0]}/` : path;
};

const partOf = (path) => {
  if (path.startsWith("packs/") && path.endsWith(".zip")) return undefined;
  for (const [prefix, name, essential, order] of PART_RULES) {
    if (path.startsWith(prefix)) return { name, essential, order, prefix };
  }
  const [name, essential, order] = CORE;
  return { name, essential, order, prefix: "" };
};

const zipFiles = (root, paths) => {
  const input = {};
  for (const path of [...paths].sort(byCodeUnit)) {
    input[path] = [
      new Uint8Array(readFileSync(join(root, path))),
      { level: COMPRESSION_LEVEL, mtime: FIXED_MTIME },
    ];
  }
  return zipSync(input, { level: COMPRESSION_LEVEL, mtime: FIXED_MTIME });
};

const writeJson = (path, value) =>
  writeFileSync(path, `${JSON.stringify(value, undefined, 2)}\n`);

const pack = (options) => {
  const build = required(options, "build");
  const out = required(options, "out");
  const version = required(options, "version");
  const serial = Number(required(options, "serial"));
  if (!Number.isInteger(serial) || serial < 1)
    fail("--serial is a whole number from 1");
  if (!/^[\w.-]{1,64}$/.test(version) || version.startsWith("."))
    fail("--version is letters, digits, dots and dashes");
  if (
    !existsSync(join(build, "index.html")) ||
    !existsSync(join(build, PACKS_INDEX))
  ) {
    fail(
      `${build} is not a build of the OS (no index.html and ${PACKS_INDEX})`
    );
  }
  if (
    readFileSync(join(build, "index.html"), "utf8").includes(
      '"/autonomi-os/_next'
    )
  ) {
    fail(
      `${build} is the hosted build (under /autonomi-os): the helper needs the root build (yarn build)`
    );
  }
  mkdirSync(join(out, "parts"), { recursive: true });
  mkdirSync(join(out, "packs"), { recursive: true });

  const files = listFiles(build);
  const forbidden = forbiddenTexts();
  for (const path of forbidden.length > 0 ? files : []) {
    const lower = readFileSync(join(build, path), "latin1").toLowerCase();
    const found = forbidden.find((text) => lower.includes(text));
    if (found) fail(`${path} holds "${found}", a text that never ships`);
  }
  const members = new Map();
  const topLevelOfCore = new Set();
  const programsSmall = new Set();
  for (const path of files) {
    const part = partOf(path);
    if (!part) continue;
    if (!members.has(part.name)) members.set(part.name, { ...part, files: [] });
    members.get(part.name).files.push(path);
    if (part.name === "core") topLevelOfCore.add(corePathOf(path, part));
    if (part.name === "programs-small")
      programsSmall.add(`${path.split("/").slice(0, 2).join("/")}/`);
  }

  const parts = [];
  for (const [name, part] of [...members].sort(
    (a, b) => a[1].order - b[1].order
  )) {
    const started = Date.now();
    const zip = zipFiles(build, part.files);
    const file = join(out, "parts", `${name}.zip`);
    writeFileSync(file, zip);
    const paths =
      name === "core"
        ? [...topLevelOfCore].sort(byCodeUnit)
        : name === "programs-small"
          ? [...programsSmall].sort(byCodeUnit)
          : [part.prefix];
    parts.push({
      name,
      address: "",
      size: zip.length,
      sha256: sha256(zip),
      files: part.files.length,
      paths,
      essential: part.essential,
      order: part.order,
    });
    console.log(
      `${name.padEnd(16)} ${String(part.files.length).padStart(5)} files ${(zip.length / 1048576).toFixed(1).padStart(7)} MB  ${((Date.now() - started) / 1000).toFixed(1)} s`
    );
  }

  let copied = 0;
  for (const entry of readdirSync(join(build, "packs"))) {
    if (entry.endsWith(".zip")) {
      copyFileSync(join(build, "packs", entry), join(out, "packs", entry));
      copied += 1;
    }
  }

  const draft = {
    format: FORMAT,
    kind: "os",
    version,
    serial,
    built: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    expires: 0,
    ...(typeof options["min-helper"] === "string" && {
      minHelper: options["min-helper"],
    }),
    parts,
    packs: { index: PACKS_INDEX },
  };
  writeJson(join(out, "release.draft.json"), draft);
  const total = parts.reduce((sum, p) => sum + p.size, 0);
  const essential = parts
    .filter((p) => p.essential)
    .reduce((sum, p) => sum + p.size, 0);
  console.log(
    `\n${parts.length} parts, ${(total / 1048576).toFixed(1)} MB (${(essential / 1048576).toFixed(1)} MB before the OS opens); ${copied} pack zips copied; draft in ${join(out, "release.draft.json")}`
  );
};

const signed = (payload) => {
  const keyFile = process.env[SIGNING_KEY_ENV];
  if (!keyFile) fail(`set ${SIGNING_KEY_ENV} to the signing key file`);
  const key = readKeyFile(keyFile);
  const signature = key.sign(Buffer.from(canonicalJson(payload), "utf8"));
  return {
    manifest: {
      ...payload,
      signature: {
        algorithm: "ed25519",
        publicKey: key.publicKey,
        signature: Buffer.from(signature).toString("base64url"),
      },
    },
    fingerprint: key.fingerprint,
  };
};

const expiresAt = (options) => {
  const days =
    options["expires-days"] === undefined
      ? DEFAULT_EXPIRES_DAYS
      : Number(options["expires-days"]);
  if (!Number.isInteger(days) || days < 1)
    fail("--expires-days is a whole number of days");
  return Math.floor(Date.now() / 1000) + days * 86400;
};

const report = (path, manifest, fingerprint) => {
  const bytes = readFileSync(path);
  console.log(`${path}: ${bytes.length} bytes, SHA-256 ${sha256(bytes)}`);
  console.log(
    `${manifest.kind} release ${manifest.version} (serial ${manifest.serial}), ${manifest.parts.length} parts, signed with ${fingerprint}, expires ${new Date(manifest.expires * 1000).toISOString()}`
  );
};

const sign = (options) => {
  const dir = required(options, "release");
  const draftPath = join(dir, "release.draft.json");
  if (!existsSync(draftPath)) fail(`no ${draftPath}: run pack first`);
  const draft = JSON.parse(readFileSync(draftPath, "utf8"));
  const addresses =
    typeof options.addresses === "string"
      ? JSON.parse(readFileSync(options.addresses, "utf8"))
      : {};
  const parts = draft.parts.map((part) => {
    const address =
      addresses[part.name] ?? (options.local ? PLACEHOLDER_ADDRESS : "");
    if (!isHex64(address))
      fail(
        `no address for the part ${part.name} (give --addresses, or --local for placeholders)`
      );
    const zip = join(dir, "parts", `${part.name}.zip`);
    if (!existsSync(zip)) fail(`${zip} is missing`);
    const bytes = readFileSync(zip);
    if (bytes.length !== part.size || sha256(bytes) !== part.sha256)
      fail(`${zip} is not the file the draft describes`);
    return { ...part, address };
  });
  const payload = { ...draft, parts, expires: expiresAt(options) };
  const { manifest, fingerprint } = signed(payload);
  const out = join(dir, "release.json");
  writeJson(out, manifest);
  report(out, manifest, fingerprint);
};

const helper = (options) => {
  const out = required(options, "out");
  const version = required(options, "version");
  const serial = Number(required(options, "serial"));
  if (!Number.isInteger(serial) || serial < 1)
    fail("--serial is a whole number from 1");
  const builds = JSON.parse(readFileSync(required(options, "builds"), "utf8"));
  const parts = [];
  for (const platform of PLATFORMS) {
    const build = builds[platform];
    if (!build) {
      console.log(`${platform}: no build`);
      continue;
    }
    const bytes = readFileSync(build.file);
    const address = build.address ?? (options.local ? PLACEHOLDER_ADDRESS : "");
    if (!isHex64(address)) fail(`no address for the ${platform} build`);
    parts.push({
      name: platform,
      platform,
      file: basename(build.file),
      address,
      size: bytes.length,
      sha256: sha256(bytes),
      essential: true,
      order: parts.length + 1,
    });
    console.log(
      `${platform.padEnd(14)} ${basename(build.file)} ${(bytes.length / 1048576).toFixed(1)} MB`
    );
  }
  if (parts.length === 0) fail("no builds");
  mkdirSync(out, { recursive: true });
  const payload = {
    format: FORMAT,
    kind: "helper",
    version,
    serial,
    built: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    expires: expiresAt(options),
    parts,
  };
  const { manifest, fingerprint } = signed(payload);
  const path = join(out, "helper-release.json");
  writeJson(path, manifest);
  report(path, manifest, fingerprint);
};

const main = (argv) => {
  const [command, ...rest] = argv;
  const options = parseArgs(rest);
  if (command === "pack") pack(options);
  else if (command === "sign") sign(options);
  else if (command === "helper") helper(options);
  else
    fail(
      "Usage: node scripts/releaseParts.js pack|sign|helper --help in the file's head"
    );
};

if (require.main === module) main(process.argv.slice(2));

module.exports = { canonicalJson, corePathOf, partOf, PART_RULES, FORMAT };
