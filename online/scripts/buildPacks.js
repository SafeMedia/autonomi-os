const { createHash } = require("crypto");
const {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} = require("fs");
const { homedir } = require("os");
const { dirname, join, posix, relative, resolve } = require("path");
const { zipSync } = require("fflate");
const {
  stripCssComments,
  stripHtmlComments,
  stripJsComments,
} = require("./comments");
const { forbiddenTexts } = require("./stripBuildPaths");
const {
  KEY_ALGORITHM,
  SIGNING_KEY_ENV,
  keyFingerprint,
  readKeyFile,
  writeKeyFile,
} = require("./generateSigningKey");

const ROOT = join(__dirname, "..");

const PACKS = {
  "autonomi-demo": { icon: "autonomi.webp" },
  automusic: { icon: "automusic.webp" },
  autotube: { icon: "autotube.webp" },
  dbviewer: { icon: "dbviewer.webp" },
  classicube: { folder: "ClassiCube", icon: "classicube.webp" },
  "cube-racer": { icon: "cuberacer.webp" },
  "dx-ball": { folder: "DX-Ball", icon: "dxball.webp" },
  "kiwi-irc": {
    folder: "kiwiirc",
    icon: "kiwiirc.webp",
    rewriteRootPaths: true,
  },
  monaco: { folder: "MonacoEditor", icon: "monaco.webp" },
  paint: { folder: "jspaint", icon: "paint.webp", rewriteRootPaths: true },
  quake3: { folder: "Quake3", icon: "quake3.webp" },
  ruffle: { folder: "Ruffle", icon: "ruffle.webp", upstreamBuild: true },
  "penguin-glide": { icon: "penguinglide.webp" },
  sandspiel: { folder: "Sandspiel", icon: "sandspiel.webp" },
  snake: { icon: "snake.webp" },
  pinball: { icon: "pinball.webp" },
  supertux: {
    builtBy: "scripts/supertux/build.sh",
    folder: "SuperTux",
    icon: "supertux.webp",
  },
  tic80: { folder: "Tic80", icon: "tic80.webp" },
  tinymce: { folder: "TinyMCE", icon: "tinymce.webp" },
  vim: { folder: "Vim.js", icon: "vim.webp" },
};

const DEFAULT_PATHS = {
  appsDir: join(ROOT, "apps"),
  devDir: join(ROOT, "dev-packs"),
  optionalDir: join(ROOT, "optional-packs"),
  iconsDir: join(ROOT, "public/System/Icons/144x144"),
  outDir: join(ROOT, "public/packs"),
  packsDir: join(ROOT, "packs"),
  programFilesDir: join(ROOT, "public/Program Files"),
};

const OS_ICON_PATH = "/System/Icons";
const MANIFEST_FILE_NAME = "manifest.json";
const SOURCES_FILE_NAME = "sources.json";
const SIGNATURE_FILE_NAME = "signature.json";
const OPTIONAL_RELEASES_FILE_NAME = "optional-releases.json";
const PUBLISHING_FILE_NAME = "publishing.json";
const PUBLISHED_BY = new Set(["self", "owner"]);
const BLOCKED_REASON_MAX_LENGTH = 300;
const ADDRESSES_FILE_NAME = "autonomi-addresses.json";
const AUTONOMI_ADDRESS_PATTERN = /^[\da-f]{64}$/;
const OWNER_LISTING_FIELDS = ["address", "publicKey", "publisher"];
const PUBLIC_KEY_TEXT_PATTERN = /^[\w-]{43}$/;
const PUBLIC_KEY_BYTES = 32;
const PUBLISHER_NAME_MAX_LENGTH = 48;
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const DEV_KEY_FILE = join(ROOT, ".keys", "dev-pack-signing-key.json");
const SDK_VERSION = 1;
const COMPRESSION_LEVEL = 6;
const FIXED_MTIME = new Date(2000, 0, 1, 0, 0, 0);
const SKIPPED_FILES = new Set([".DS_Store", "Thumbs.db"]);
const TEXT_FILE = /\.(?:html?|js|css)$/i;
const OWN_CODE_FILE = /\.(?:html?|m?js|cjs|css)$/i;
const BUILT_BUNDLE = /^dist\//;
const FORBIDDEN_TEXTS = forbiddenTexts();

const withoutOurComments = (data, path, id) => {
  if (BUILT_BUNDLE.test(path)) return data;

  const text = data.toString("utf8");

  if (!Buffer.from(text, "utf8").equals(data)) {
    return fail(`${id}: ${path} is not UTF-8 text`);
  }

  const shown = `${id}: ${path}`;
  let stripped;

  if (/\.html?$/i.test(path)) stripped = stripHtmlComments(text, shown);
  else if (/\.css$/i.test(path)) stripped = stripCssComments(text, shown);
  else stripped = stripJsComments(text, shown);

  return stripped === text ? data : Buffer.from(stripped, "utf8");
};
const MAX_ENTRY_PATH_LENGTH = 256;
const MAX_ENTRIES = 20_000;
const APP_ID_PATTERN = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const PACK_PATH_SEGMENT = /^[^\0/\\:*?"<>|]+$/;
const PERMISSION_KEYS = new Set([
  "internet.hosts",
  "internet.any",
  "files",
  "files.folder",
  "files.types",
  "storage",
  "fullscreen",
  "pointerLock",
  "gamepad",
  "audio",
  "clipboard.write",
  "downloads",
  "links",
  "dialogs",
  "wallpaper",
  "openApps",
  "background",
  "threads",
  "autonomi.read",
  "autonomi.upload",
  "wallet.read",
  "wallet.address",
  "wallet.sign",
  "wallet.transact",
]);

const fail = (message) => {
  throw new Error(message);
};

const isPackEntryPath = (path) =>
  typeof path === "string" &&
  path.length > 0 &&
  path.length <= MAX_ENTRY_PATH_LENGTH &&
  path !== "__proto__" &&
  !path.startsWith("/") &&
  // eslint-disable-next-line no-control-regex
  !/[\u0000-\u001F\u007F]/.test(path) &&
  path
    .split("/")
    .every(
      (segment) =>
        segment !== "." && segment !== ".." && PACK_PATH_SEGMENT.test(segment)
    );

const listFiles = (dir, prefix = "") => {
  if (!dir || !existsSync(dir)) return [];

  const files = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;

    if (SKIPPED_FILES.has(entry.name)) continue;
    if (entry.isSymbolicLink()) fail(`${path} is a symbolic link`);
    if (entry.isDirectory()) {
      files.push(...listFiles(join(dir, entry.name), `${path}/`));
    } else if (entry.isFile()) {
      files.push(path);
    } else {
      fail(`${path} is not a regular file`);
    }
  }

  return files.sort(byCodeUnit);
};

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const relativePrefix = (filePath) => {
  const depth = filePath.split("/").length - 1;

  return depth === 0 ? "./" : "../".repeat(depth);
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const rewriteRootPaths = (text, folder, filePath) => {
  const folderPattern = [folder, encodeURIComponent(folder)]
    .map(escapeRegExp)
    .join("|");
  const rootPath = new RegExp(
    `(["'\`(=])/(?:Program Files|Program%20Files)/(?:${folderPattern})/`,
    "g"
  );
  const prefix = relativePrefix(filePath);
  let count = 0;
  const updated = text.replace(rootPath, (_, before) => {
    count += 1;

    return `${before}${prefix}`;
  });

  return { count, text: updated };
};

const ROOT_PATH_LEFTOVER = /\/(?:Program Files|Program%20Files)\//;

const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const checkManifest = (manifest, id) => {
  if (!isRecord(manifest)) fail(`${id}: manifest.json is not an object`);
  if (manifest.sdk !== SDK_VERSION)
    fail(`${id}: manifest sdk must be ${SDK_VERSION}`);
  if (manifest.id !== id || !APP_ID_PATTERN.test(id)) {
    fail(
      `${id}: manifest id "${String(manifest.id)}" does not match the pack folder`
    );
  }
  for (const field of ["name", "version", "publisher"]) {
    if (typeof manifest[field] !== "string" || manifest[field].trim() === "") {
      fail(`${id}: manifest ${field} must be text`);
    }
  }
  for (const [field, pattern] of [
    ["entry", /\.html?$/i],
    ["icon", /\.webp$/i],
    ["adapter", /\.js$/i],
  ]) {
    const value = manifest[field];

    if (value === undefined && field === "adapter") continue;
    if (
      typeof value !== "string" ||
      !isPackEntryPath(value) ||
      !pattern.test(value)
    ) {
      fail(
        `${id}: manifest ${field} must be a pack-relative ${pattern.source} path`
      );
    }
  }
  if (!Array.isArray(manifest.permissions)) {
    fail(`${id}: manifest permissions must be an array`);
  }

  const seen = new Set();

  for (const permission of manifest.permissions) {
    if (!isRecord(permission) || !PERMISSION_KEYS.has(permission.key)) {
      fail(
        `${id}: unknown permission ${JSON.stringify(permission && permission.key)}`
      );
    }
    if (seen.has(permission.key))
      fail(`${id}: permission ${permission.key} is listed twice`);
    seen.add(permission.key);
  }
};

const appFolderFor = (config, paths) =>
  config.folder === undefined
    ? undefined
    : [paths.appsDir, paths.programFilesDir]
        .filter((dir) => typeof dir === "string" && dir !== "")
        .map((dir) => join(dir, config.folder))
        .find((dir) => existsSync(dir));

const collectEntries = (id, config, paths) => {
  const packDir = join(paths.packsDir, id);
  const appDir = appFolderFor(config, paths);
  const entries = new Map();
  const origins = new Map();

  if (!existsSync(packDir)) fail(`${id}: ${packDir} does not exist`);
  if (!appDir && config.folder !== undefined) {
    fail(
      `${id}: the app folder "${config.folder}" does not exist in ${[
        paths.appsDir,
        paths.programFilesDir,
      ]
        .filter(Boolean)
        .join(" or ")}`
    );
  }

  const packFiles = listFiles(packDir);
  const appFiles = listFiles(appDir);
  const own = new Set(packFiles);

  for (const path of [...packFiles, ...appFiles]) {
    if (!isPackEntryPath(path)) fail(`${id}: "${path}" is not a pack path`);
    if (entries.has(path)) {
      console.info(
        `[packs] ${id}: ${path} from the pack folder replaces the app's`
      );
      continue;
    }

    const dir = own.has(path) ? packDir : appDir;
    let data = readFileSync(join(dir, ...path.split("/")));

    if (config.rewriteRootPaths && TEXT_FILE.test(path) && dir === appDir) {
      const { count, text } = rewriteRootPaths(
        data.toString("latin1"),
        config.folder,
        path
      );

      if (count > 0) data = Buffer.from(text, "latin1");
      if (ROOT_PATH_LEFTOVER.test(text)) {
        fail(`${id}: ${path} still refers to /Program Files/ after rewriting`);
      }
    }

    if (dir === packDir && OWN_CODE_FILE.test(path)) {
      data = withoutOurComments(data, path, id);
    }

    entries.set(path, data);
    origins.set(path, dir === packDir ? "pack" : "app");
  }

  if (entries.size > MAX_ENTRIES) fail(`${id}: more than ${MAX_ENTRIES} files`);

  for (const [path, data] of entries) {
    const lower =
      FORBIDDEN_TEXTS.length > 0 ? data.toString("latin1").toLowerCase() : "";
    const found = FORBIDDEN_TEXTS.find((text) => lower.includes(text));

    if (found) fail(`${id}: ${path} holds "${found}", a text that never ships`);
  }

  return { entries, origins };
};

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const canonicalJson = (value) => {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${Array.from(value, (item) => canonicalJson(item)).join(",")}]`;
  }
  if (Object.prototype.toString.call(value) === "[object Object]") {
    return `{${Object.keys(value)
      .sort(byCodeUnit)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }

  return fail(
    "canonical JSON holds only null, booleans, finite numbers, strings, arrays and plain objects"
  );
};

const signatureFor = (entries, signingKey) => {
  const files = {};

  for (const path of [...entries.keys()].sort(byCodeUnit)) {
    files[path] = sha256(entries.get(path));
  }

  const signed = { files, manifest: sha256(entries.get(MANIFEST_FILE_NAME)) };
  const signature = signingKey.sign(Buffer.from(canonicalJson(signed), "utf8"));
  const contents = {
    algorithm: KEY_ALGORITHM,
    publicKey: signingKey.publicKey,
    signature: Buffer.from(signature).toString("base64url"),
    signed,
  };

  return Buffer.from(`${JSON.stringify(contents, undefined, 2)}\n`, "utf8");
};

const loadDevKey = ({ devKeyFile = DEV_KEY_FILE } = {}) => {
  if (!existsSync(devKeyFile)) {
    mkdirSync(dirname(devKeyFile), { mode: 0o700, recursive: true });
    writeKeyFile(devKeyFile);
  }

  return { ...readKeyFile(devKeyFile), development: true };
};

const loadSigningKey = ({
  devKeyFile = DEV_KEY_FILE,
  env = process.env,
  info = console.info,
  warn = console.warn,
} = {}) => {
  const keyFile = env[SIGNING_KEY_ENV];

  if (keyFile) {
    const path = resolve(keyFile);
    const key = readKeyFile(path);

    if (process.platform !== "win32" && (statSync(path).mode & 0o077) !== 0) {
      warn(`[packs] warning: ${path} can be read by other users (chmod 600)`);
    }
    info(`[packs] signing with key ${key.fingerprint} from ${SIGNING_KEY_ENV}`);

    return key;
  }

  const key = loadDevKey({ devKeyFile });

  warn(
    `[packs] warning: ${SIGNING_KEY_ENV} is not set, so the packs are development-signed (key ${key.fingerprint} in ${relative(ROOT, devKeyFile) || devKeyFile})`
  );

  return key;
};

const shownPath = (file) => {
  const inRepository = relative(ROOT, file);

  return inRepository && !inRepository.startsWith("..") ? inRepository : file;
};

const repeatedKey = (text) => {
  const levels = [];
  let index = 0;

  while (index < text.length) {
    const character = text[index];

    if (character === '"') {
      let end = index + 1;

      while (end < text.length && text[end] !== '"') {
        end += text[end] === "\\" ? 2 : 1;
      }

      let next = end + 1;

      while (/[\t\n\r ]/.test(text[next] || "")) next += 1;

      const keys = levels[levels.length - 1];

      if (keys && text[next] === ":") {
        const key = JSON.parse(text.slice(index, end + 1));

        if (keys.has(key)) return key;
        keys.add(key);
      }
      index = end + 1;
    } else {
      if (character === "{") levels.push(new Set());
      else if (character === "[") levels.push(undefined);
      else if (character === "}" || character === "]") levels.pop();
      index += 1;
    }
  }

  return undefined;
};

const readJsonList = (file, example) => {
  const shown = shownPath(file);
  let text;
  let value;

  try {
    text = readFileSync(file, "utf8");
    value = JSON.parse(text);
  } catch (error) {
    fail(`${shown} is not valid JSON (${error.message})`);
  }

  if (!isRecord(value)) {
    fail(`${shown} must be one JSON object, like ${example}`);
  }

  const repeated = repeatedKey(text);

  if (repeated !== undefined) {
    fail(
      `${shown} lists ${JSON.stringify(repeated.slice(0, 80))} more than once`
    );
  }

  return value;
};

const isOneLine = (value, maxLength) =>
  typeof value === "string" &&
  value.trim() !== "" &&
  value.length <= maxLength &&
  !HIDDEN_CHARACTERS.test(value);

const readPublishing = (file, packIds) => {
  const shown = shownPath(file);
  const example = '{ "vim": { "publishedBy": "self" } }';

  if (!existsSync(file)) {
    fail(
      `${shown} is missing; it says who publishes each pack, like ${example}`
    );
  }

  const listed = readJsonList(file, example);
  const publishing = new Map();

  for (const id of Object.keys(listed).sort(byCodeUnit)) {
    const rule = listed[id];
    const name = JSON.stringify(id.slice(0, 80));

    if (!APP_ID_PATTERN.test(id)) fail(`${shown}: ${name} is not a pack id`);
    if (!isRecord(rule) || !PUBLISHED_BY.has(rule.publishedBy)) {
      fail(
        `${shown}: ${name} needs "publishedBy": "self" (the owner of this OS publishes it) or "owner" (its copyright holder does)`
      );
    }

    const extra = Object.keys(rule).find(
      (key) =>
        key !== "publishedBy" &&
        key !== "blocked" &&
        key !== "dev" &&
        key !== "listed" &&
        key !== "shipped"
    );

    if (extra !== undefined) {
      fail(
        `${shown}: ${name} has the unknown field ${JSON.stringify(extra.slice(0, 40))}`
      );
    }
    if (rule.dev !== undefined && rule.dev !== true) {
      fail(`${shown}: "dev" of ${name} may only be true`);
    }
    if (rule.dev === true && rule.publishedBy !== "self") {
      fail(
        `${shown}: ${name} is published by its owner, so it cannot be a development pack ("dev")`
      );
    }
    if (rule.dev === true && rule.blocked !== undefined) {
      fail(
        `${shown}: ${name} is a development pack, which is never uploaded, so it cannot be "blocked"`
      );
    }
    if (rule.listed !== undefined && rule.listed !== false) {
      fail(`${shown}: "listed" of ${name} may only be false`);
    }
    if (rule.listed === false && rule.publishedBy !== "owner") {
      fail(
        `${shown}: ${name} is published by the owner of this OS, so it is always listed ("listed" is for an owner's pack)`
      );
    }
    if (rule.shipped !== undefined && rule.shipped !== false) {
      fail(`${shown}: "shipped" of ${name} may only be false`);
    }
    if (rule.shipped === false && rule.publishedBy !== "self") {
      fail(
        `${shown}: ${name} is published by its owner, which the OS never comes with anyway ("shipped" is for a pack of ours)`
      );
    }
    if (rule.shipped === false && rule.dev === true) {
      fail(
        `${shown}: ${name} is a development pack, which is never listed, so it cannot be "shipped": false`
      );
    }
    if (rule.blocked !== undefined && rule.publishedBy !== "self") {
      fail(
        `${shown}: ${name} is published by its owner, so it cannot be "blocked" (that is the owner's decision)`
      );
    }
    if (rule.dev === true) {
      publishing.set(id, { dev: true, publishedBy: "self" });
    } else if (rule.listed === false) {
      publishing.set(id, { listed: false, publishedBy: "owner" });
    } else if (rule.blocked === undefined) {
      publishing.set(id, {
        publishedBy: rule.publishedBy,
        ...(rule.shipped === false && { shipped: false }),
      });
    } else if (isOneLine(rule.blocked, BLOCKED_REASON_MAX_LENGTH)) {
      publishing.set(id, {
        blocked: rule.blocked.trim(),
        publishedBy: "self",
        ...(rule.shipped === false && { shipped: false }),
      });
    } else {
      fail(
        `${shown}: "blocked" of ${name} must say why, in one line of at most ${BLOCKED_REASON_MAX_LENGTH} characters`
      );
    }
  }

  const missing = packIds.filter((id) => !publishing.has(id));

  if (missing.length > 0) {
    fail(
      `${shown} does not say who publishes ${missing.join(", ")}; add each with "publishedBy": "self" or "owner"`
    );
  }

  return publishing;
};

const addressProblem = (value) => {
  if (value === undefined) return "is missing";
  if (typeof value !== "string") return "is not text";
  if (/^0x/i.test(value)) return 'starts with "0x" (leave it out)';
  if (value.length !== 64) return `has ${value.length} characters`;
  if (/[A-F]/.test(value)) return "has upper-case letters";

  return "has characters other than 0-9 and a-f";
};

const isPublisherKeyText = (value) => {
  if (typeof value !== "string" || !PUBLIC_KEY_TEXT_PATTERN.test(value)) {
    return false;
  }

  const raw = Buffer.from(value, "base64url");

  return raw.length === PUBLIC_KEY_BYTES && raw.toString("base64url") === value;
};

const publisherNameProblem = (value) => {
  if (typeof value !== "string" || value.trim() === "") return "is missing";
  if (value.length > PUBLISHER_NAME_MAX_LENGTH) {
    return `is longer than ${PUBLISHER_NAME_MAX_LENGTH} characters`;
  }
  if (HIDDEN_CHARACTERS.test(value)) {
    return "holds a line break or another invisible character";
  }

  return undefined;
};

const ownerListingProblem = (listing) => {
  const extra = Object.keys(listing).find(
    (key) => !OWNER_LISTING_FIELDS.includes(key)
  );

  if (extra !== undefined) {
    return `has the unknown field ${JSON.stringify(extra.slice(0, 40))} (an owner's entry has ${OWNER_LISTING_FIELDS.join(", ")})`;
  }
  if (
    typeof listing.address !== "string" ||
    !AUTONOMI_ADDRESS_PATTERN.test(listing.address)
  ) {
    return `has an address that ${addressProblem(listing.address)}; an address is 64 lower-case hex characters (0-9, a-f)`;
  }
  if (!isPublisherKeyText(listing.publicKey)) {
    return "has a publicKey that is not an Ed25519 public key (43 characters of base64url, as sign-pack.mjs prints it)";
  }

  const nameProblem = publisherNameProblem(listing.publisher);

  return nameProblem ? `has a publisher name that ${nameProblem}` : undefined;
};

const readAutonomiAddresses = (file, packIds) => {
  const shown = shownPath(file);
  const known = new Set(packIds);
  const listings = new Map();

  if (!existsSync(file)) return listings;

  const listed = readJsonList(file, '{ "vim": "<64 hex characters>" }');

  for (const id of Object.keys(listed).sort(byCodeUnit)) {
    const listing = listed[id];
    const name = JSON.stringify(id.slice(0, 80));

    if (!known.has(id)) {
      fail(
        `${shown}: ${name} is not a pack this build makes (${[...known]
          .sort(byCodeUnit)
          .join(", ")})`
      );
    }
    if (isRecord(listing)) {
      const problem = ownerListingProblem(listing);

      if (problem) fail(`${shown}: the owner's entry of ${name} ${problem}`);
      listings.set(id, {
        address: listing.address,
        publicKey: listing.publicKey,
        publisher: listing.publisher.trim(),
      });
    } else if (
      typeof listing === "string" &&
      AUTONOMI_ADDRESS_PATTERN.test(listing)
    ) {
      listings.set(id, listing);
    } else {
      fail(
        `${shown}: the address of ${name} ${addressProblem(listing)}; an address is 64 lower-case hex characters (0-9, a-f)`
      );
    }
  }

  return listings;
};

const checkListings = (listings, publishing, shown = ADDRESSES_FILE_NAME) => {
  for (const [id, listing] of listings) {
    const { blocked, dev, publishedBy } = publishing.get(id) || {};
    const name = JSON.stringify(id);

    if (dev === true) {
      fail(
        `${shown}: ${name} is a development pack (${PUBLISHING_FILE_NAME}), so it is never uploaded and cannot have an Autonomi address`
      );
    }
    if (isRecord(listing)) {
      if (publishedBy !== "owner") {
        fail(
          `${shown}: ${name} is published by the owner of this OS ("self" in ${PUBLISHING_FILE_NAME}), so it takes a plain address, not an owner's entry`
        );
      }
    } else if (publishedBy !== "self") {
      fail(
        `${shown}: ${name} is published by its owner (${PUBLISHING_FILE_NAME}), so it takes an owner's entry { "address", "publicKey", "publisher" }, not a plain address`
      );
    } else if (blocked !== undefined) {
      fail(
        `${shown}: ${name} is blocked (${blocked}), so it cannot have an Autonomi address`
      );
    }
  }
};

const preparePack = (id, config, paths = DEFAULT_PATHS) => {
  const manifestPath = join(paths.packsDir, id, MANIFEST_FILE_NAME);

  if (!existsSync(manifestPath)) fail(`${id}: ${manifestPath} is missing`);

  let manifest;

  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    fail(`${id}: manifest.json is not valid JSON (${error.message})`);
  }

  checkManifest(manifest, id);

  const { entries, origins } = collectEntries(id, config, paths);
  const iconPath = join(paths.iconsDir, config.icon);
  const usesOsIcon = !entries.has(manifest.icon);

  if (usesOsIcon) {
    if (!existsSync(iconPath)) fail(`${id}: icon ${iconPath} is missing`);
    entries.set(manifest.icon, readFileSync(iconPath));
    origins.set(manifest.icon, "icon");
  }
  for (const field of ["entry", "icon", "adapter"]) {
    if (manifest[field] !== undefined && !entries.has(manifest[field])) {
      fail(`${id}: manifest ${field} "${manifest[field]}" is not in the pack`);
    }
  }
  if (entries.has(SIGNATURE_FILE_NAME)) {
    fail(`${id}: ${SIGNATURE_FILE_NAME} is reserved for the pack's signature`);
  }

  return { entries, manifest, origins, usesOsIcon };
};

const MACHINE_TEXT = [homedir(), ".cargo/registry/src/"];

const machinePathIn = (entries, upstreamBuild = false) => {
  const markers = upstreamBuild ? [homedir()] : MACHINE_TEXT;

  for (const [path, bytes] of entries) {
    const text = Buffer.from(bytes).toString("latin1");
    const found = markers.find((marker) => text.includes(marker));

    if (found) return `${path} holds "${found}"`;
  }

  return undefined;
};

const zipEntries = (entries) => {
  const zipInput = {};

  for (const path of [...entries.keys()].sort(byCodeUnit)) {
    zipInput[path] = [
      new Uint8Array(entries.get(path)),
      { level: COMPRESSION_LEVEL, mtime: FIXED_MTIME },
    ];
  }

  return zipSync(zipInput, { level: COMPRESSION_LEVEL, mtime: FIXED_MTIME });
};

const buildPack = (
  id,
  config,
  paths = DEFAULT_PATHS,
  signingKey = loadSigningKey(),
  listing = undefined
) => {
  const owner = isRecord(listing) ? listing : undefined;

  if (owner) {
    const problem = ownerListingProblem(owner);

    if (problem) fail(`${id}: the owner's entry ${problem}`);
  } else if (
    listing !== undefined &&
    (typeof listing !== "string" || !AUTONOMI_ADDRESS_PATTERN.test(listing))
  ) {
    fail(`${id}: the Autonomi address must be 64 lower-case hex characters`);
  }

  const { entries, manifest, usesOsIcon } = preparePack(id, config, paths);
  const icon = usesOsIcon
    ? `${OS_ICON_PATH}/${config.icon}`
    : `/packs/${id}.webp`;
  const window = isRecord(manifest.window) ? { window: manifest.window } : {};

  mkdirSync(paths.outDir, { recursive: true });
  writeFileSync(join(paths.outDir, `${id}.webp`), entries.get(manifest.icon));

  if (owner) {
    rmSync(join(paths.outDir, `${id}.zip`), { force: true });

    return {
      id,
      name: manifest.name,
      version: manifest.version,
      owner: true,
      autonomi: owner.address,
      icon,
      permissions: manifest.permissions,
      publisher: owner.publisher.trim(),
      publicKey: owner.publicKey,
      fingerprint: keyFingerprint(owner.publicKey),
      ...window,
    };
  }

  const machinePath = machinePathIn(entries, config.upstreamBuild === true);

  if (machinePath) {
    throw new Error(
      `[packs] ${id}: ${machinePath}; a path of this machine never ships`
    );
  }

  entries.set(SIGNATURE_FILE_NAME, signatureFor(entries, signingKey));

  const zip = zipEntries(entries);

  writeFileSync(join(paths.outDir, `${id}.zip`), zip);

  return {
    id,
    name: manifest.name,
    version: manifest.version,
    size: zip.length,
    sha256: sha256(zip),
    file: `/packs/${id}.zip`,
    ...(listing !== undefined && { autonomi: listing }),
    icon,
    permissions: manifest.permissions,
    publisher: manifest.publisher,
    publicKey: signingKey.publicKey,
    fingerprint: signingKey.fingerprint,
    ...window,
  };
};

const listedPack = (id, config, paths, owner) => {
  if (owner) {
    const problem = ownerListingProblem(owner);

    if (problem) fail(`${id}: the owner's entry ${problem}`);
  }

  const { manifest, usesOsIcon } = preparePack(id, config, paths);
  const window = isRecord(manifest.window) ? { window: manifest.window } : {};

  rmSync(join(paths.outDir, `${id}.zip`), { force: true });
  rmSync(join(paths.outDir, `${id}.webp`), { force: true });

  return {
    id,
    name: manifest.name,
    version: manifest.version,
    shipped: false,
    ...(usesOsIcon && { icon: `${OS_ICON_PATH}/${config.icon}` }),
    permissions: manifest.permissions,
    ...(owner && {
      publisher: owner.publisher.trim(),
      owner: true,
      autonomi: owner.address,
      publicKey: owner.publicKey,
      fingerprint: keyFingerprint(owner.publicKey),
    }),
    ...window,
  };
};

const OPTIONAL_RELEASE_EXAMPLE =
  '{ "supertux": { "version": "1.0.0", "sha256": "<64 hex>", "size": 123, "publicKey": "<key>" } }';

const optionalReleaseProblem = (release) => {
  if (!isRecord(release)) return "is not an object";
  if (typeof release.version !== "string") return "has no version";
  if (
    typeof release.sha256 !== "string" ||
    !AUTONOMI_ADDRESS_PATTERN.test(release.sha256)
  ) {
    return "has no sha256 of 64 lower-case hex characters";
  }
  if (!Number.isSafeInteger(release.size) || release.size <= 0) {
    return "has no size";
  }
  if (!isPublisherKeyText(release.publicKey)) return "has no publicKey";

  return undefined;
};

const optionalPack = (id, config, paths, signingKey, listing, warn) => {
  const releasesFile = join(paths.packsDir, OPTIONAL_RELEASES_FILE_NAME);
  const releases = existsSync(releasesFile)
    ? readJsonList(releasesFile, OPTIONAL_RELEASE_EXAMPLE)
    : {};
  const icon = `${OS_ICON_PATH}/${config.icon}`;

  rmSync(join(paths.outDir, `${id}.zip`), { force: true });
  rmSync(join(paths.outDir, `${id}.webp`), { force: true });

  if (config.folder === undefined || appFolderFor(config, paths)) {
    const {
      file,
      icon: _packIcon,
      ...entry
    } = buildPack(
      id,
      config,
      { ...paths, outDir: paths.optionalDir },
      signingKey,
      listing
    );

    if (signingKey.development !== true) {
      const recorded = {
        ...releases,
        [id]: {
          version: entry.version,
          sha256: entry.sha256,
          size: entry.size,
          publicKey: entry.publicKey,
        },
      };
      const sorted = Object.fromEntries(
        Object.keys(recorded)
          .sort(byCodeUnit)
          .map((key) => [key, recorded[key]])
      );

      const text = `${JSON.stringify(sorted, undefined, 2)}\n`;
      const before = existsSync(releasesFile)
        ? readFileSync(releasesFile, "utf8")
        : undefined;

      if (before === undefined || before.replaceAll("\r\n", "\n") !== text) {
        writeFileSync(
          releasesFile,
          before?.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text
        );
      }
    }

    return { ...entry, icon, shipped: false };
  }

  const release = releases[id];

  if (release === undefined) {
    warn(
      `[packs] warning: ${id} is listed without the OS coming with it, but its app folder "${config.folder}" is not here${
        config.builtBy ? ` (${config.builtBy} makes it)` : ""
      } and ${OPTIONAL_RELEASES_FILE_NAME} has no release of it, so index.json leaves it out`
    );

    return undefined;
  }

  const problem = optionalReleaseProblem(release);

  if (problem) {
    fail(
      `${shownPath(releasesFile)}: ${JSON.stringify(id)} ${problem}, like ${OPTIONAL_RELEASE_EXAMPLE}`
    );
  }

  const manifestPath = join(paths.packsDir, id, MANIFEST_FILE_NAME);
  let manifest;

  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    fail(`${id}: ${manifestPath} could not be read (${error.message})`);
  }

  checkManifest(manifest, id);
  if (manifest.version !== release.version) {
    warn(
      `[packs] warning: ${id}'s manifest is at version ${manifest.version}, but its recorded release is ${release.version}; build it where its app folder is, so index.json lists the zip that is uploaded`
    );

    return undefined;
  }

  return {
    id,
    name: manifest.name,
    version: release.version,
    size: release.size,
    sha256: release.sha256,
    ...(typeof listing === "string" && { autonomi: listing }),
    icon,
    permissions: manifest.permissions,
    publisher: manifest.publisher,
    publicKey: release.publicKey,
    fingerprint: keyFingerprint(release.publicKey),
    ...(isRecord(manifest.window) && { window: manifest.window }),
    shipped: false,
  };
};

const SOURCE_ADDRESS_PLACEHOLDER = "(to be filled in after upload)";

const sourceAddressMissing = (packDir) => {
  const file = join(packDir, "SOURCE.txt");

  return (
    existsSync(file) &&
    readFileSync(file, "utf8").includes(SOURCE_ADDRESS_PLACEHOLDER)
  );
};

const buildPacks = (
  packs = PACKS,
  paths = DEFAULT_PATHS,
  signingKey = loadSigningKey(),
  {
    dev = process.env.PACKS_DEV === "1",
    devKey = loadDevKey,
    warn = console.warn,
  } = {}
) => {
  const ids = Object.keys(packs).sort(byCodeUnit);
  const publishing = readPublishing(
    join(paths.packsDir, PUBLISHING_FILE_NAME),
    ids
  );
  const addressesFile = join(paths.packsDir, ADDRESSES_FILE_NAME);
  const listings = readAutonomiAddresses(addressesFile, ids);

  checkListings(listings, publishing, shownPath(addressesFile));

  const ours = [...listings].filter(([, listing]) => !isRecord(listing));

  if (signingKey.development === true && ours.length > 0) {
    warn(
      `[packs] warning: ${ADDRESSES_FILE_NAME} lists ${ours.length} uploaded pack(s) of ours, but development-signed packs cannot match them, so index.json gets no Autonomi addresses for them (set ${SIGNING_KEY_ENV} to the key the packs were uploaded with)`
    );
    ours.forEach(([id]) => listings.delete(id));
  }

  let localKey;
  const keyFor = (id) => {
    const { blocked, publishedBy } = publishing.get(id);
    let reason;

    if (signingKey.development !== true) {
      if (publishedBy === "owner") reason = "is published by its owner";
      else if (blocked !== undefined) reason = `is blocked (${blocked})`;
      else if (sourceAddressMissing(join(paths.packsDir, id))) {
        reason = `has no source archive address in its SOURCE.txt yet (run yarn build:sources, upload the archive and write its address there)`;
      }
    }
    if (reason === undefined) return signingKey;
    if (!localKey) localKey = devKey();
    warn(
      `[packs] warning: ${id} ${reason}, so this build signs it with the development key (${localKey.fingerprint}), for local use only`
    );

    return localKey;
  };
  const shipped = ids.filter((id) => {
    const { dev, listed } = publishing.get(id);

    return dev !== true && listed !== false;
  });

  if (dev) {
    for (const id of ids.filter((pack) => publishing.get(pack).dev === true)) {
      if (!localKey) localKey = devKey();
      buildPack(id, packs[id], { ...paths, outDir: paths.devDir }, localKey);
    }
  }

  const index = shipped.map((id) => {
    const listing = listings.get(id);

    if (publishing.get(id).publishedBy === "owner") {
      return listedPack(
        id,
        packs[id],
        paths,
        isRecord(listing) ? listing : undefined
      );
    }

    if (publishing.get(id).shipped === false) {
      return optionalPack(id, packs[id], paths, keyFor(id), listing, warn);
    }

    return buildPack(id, packs[id], paths, keyFor(id), listing);
  });

  mkdirSync(paths.outDir, { recursive: true });
  const listed = index.filter((entry) => entry !== undefined);

  writeFileSync(
    join(paths.outDir, "index.json"),
    `${JSON.stringify(listed, undefined, 2)}\n`
  );

  const sources = join(paths.packsDir, SOURCES_FILE_NAME);

  if (existsSync(sources)) {
    copyFileSync(sources, join(paths.outDir, SOURCES_FILE_NAME));
  }

  return listed;
};

module.exports = {
  ADDRESSES_FILE_NAME,
  DEFAULT_PATHS,
  OPTIONAL_RELEASES_FILE_NAME,
  PACKS,
  PERMISSION_KEYS,
  PUBLISHING_FILE_NAME,
  SIGNATURE_FILE_NAME,
  SOURCE_ADDRESS_PLACEHOLDER,
  appFolderFor,
  buildPack,
  buildPacks,
  canonicalJson,
  checkListings,
  checkManifest,
  isPackEntryPath,
  isPublisherKeyText,
  listFiles,
  loadDevKey,
  loadSigningKey,
  preparePack,
  publisherNameProblem,
  readAutonomiAddresses,
  readPublishing,
  relativePrefix,
  repeatedKey,
  rewriteRootPaths,
  sha256,
  signatureFor,
  stripCssComments,
  stripHtmlComments,
  stripJsComments,
  withoutOurComments,
  zipEntries,
};

if (require.main === module) {
  if (process.env.PACKS_DEV === "1") {
    console.info(
      `[packs] development packs (publishing.json "dev") go to ${relative(ROOT, DEFAULT_PATHS.devDir)}/, not into the OS`
    );
  }
  for (const entry of buildPacks()) {
    const { autonomi, file, fingerprint, id, publisher, size } = entry;

    console.info(
      entry.owner
        ? `[packs] ${id}: published by its owner (${publisher}, key ${fingerprint}) at Autonomi ${autonomi}; no local copy`
        : entry.shipped === false
          ? `[packs] ${id}: listed, not shipped (${(size / 1024 / 1024).toFixed(1)} MB${
              autonomi ? `, Autonomi ${autonomi}` : ", not uploaded yet"
            })`
          : `[packs] ${id}: ${file} (${(size / 1024 / 1024).toFixed(1)} MB)${
              autonomi ? `, Autonomi ${autonomi}` : ""
            }`
    );
  }
}
