const { mkdirSync, readFileSync, writeFileSync } = require("fs");
const { basename, join, relative } = require("path");
const {
  DEFAULT_PATHS,
  PACKS,
  PUBLISHING_FILE_NAME,
  preparePack,
  readPublishing,
  sha256,
  zipEntries,
} = require("./buildPacks");

const ROOT = join(__dirname, "..");
const KIT_SOURCES = join(__dirname, "kit");
const DEFAULT_KITS_DIR = join(ROOT, "kits");
const SIGN_PACK_FILE = "sign-pack.mjs";
const README_FILE = "README-for-publishers.md";
const LICENCE_FILE = "LICENSE-kit.txt";
const PIECE_BYTES = 4_190_208;
const MINIMUM_PIECES = 3;

const PERMISSION_WORDING = {
  audio: "Sound: can play sound without you clicking first",
  "autonomi.read":
    "Autonomi network: reads files you ask it to from the Autonomi network",
  "autonomi.upload":
    "Autonomi uploads: uploads files to the Autonomi network; you confirm each payment in the OS",
  background: "Keeps running when its window is closed",
  "clipboard.write": "Clipboard: can put text on it",
  dialogs: "Shows messages and notices, and asks questions",
  downloads: "Downloads: can save files to your Downloads folder",
  files: "Local files: files you open with it or save from it",
  "files.folder": "Local files: a folder you choose, read and write",
  "files.types": "Opens files",
  fullscreen: "Full screen",
  gamepad: "Game controllers",
  "internet.any": "Internet: any server",
  "internet.hosts": "Internet",
  links: "Can open web links (you see the address first)",
  openApps: "Can open files in other apps",
  pointerLock: "Captures the mouse (games)",
  storage: "App data: keeps its settings and files on this computer",
  threads: "Uses several processor threads",
  "wallet.address": "Wallet: can see your wallet address",
  "wallet.read": "Wallet: can look up public blockchain data",
  "wallet.sign": "Wallet: can ask you to sign messages",
  "wallet.transact": "Wallet: can ask you to approve transactions",
  wallpaper: "Can change the wallpaper",
};

const ADDED_FILE_PURPOSES = {
  "LICENSE.txt": "the app's licence",
  "SOURCE.txt": "where the source code is",
  "THIRD_PARTY_NOTICES.txt": "the licences of the parts the app bundles",
  "adapter.js":
    "connects the app to the desktop: opening and saving files, the window title",
  "index.html": "the page the app starts from inside Autonomi OS",
  "manifest.json": "the app's name, version, icon and permissions",
};

const fail = (message) => {
  throw new Error(message);
};

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const unixLines = (text) => text.replace(/\r\n/g, "\n");

const formatSize = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const DEFAULT_STORAGE_QUOTA = 50 * 1024 * 1024;
const MAX_STORAGE_QUOTA = 1024 * 1024 * 1024;

const storageLimitText = (quota) => {
  const bytes =
    Number.isInteger(quota) && quota > 0 && quota <= MAX_STORAGE_QUOTA
      ? quota
      : DEFAULT_STORAGE_QUOTA;
  const [unit, unitSize] = [
    ["GB", 1024 * 1024 * 1024],
    ["MB", 1024 * 1024],
    ["KB", 1024],
  ].find(([, size]) => bytes >= size) || ["bytes", 1];
  const value = bytes / unitSize;

  return `${value >= 100 ? Math.round(value) : Math.round(value * 10) / 10} ${unit}`;
};

const markdownText = (text) => String(text).replace(/[\\`*_[\]|<>~]/g, "\\$&");

const codeText = (text) => `\`${String(text).replace(/`/g, "'")}\``;

const render = (template, values) =>
  template.replace(/\{\{(\w+)\}\}/g, (_, key) =>
    Object.hasOwn(values, key)
      ? values[key]
      : fail(
          `the kit README template has {{${key}}}, which buildKits.js does not fill in`
        )
  );

const permissionLines = (manifest) => {
  const lines = manifest.permissions.map((permission) => {
    const { hosts, key, quota, reason, types } = permission;
    let wording = PERMISSION_WORDING[key] || key;

    if (key === "internet.hosts" && Array.isArray(hosts)) {
      wording = `Internet: ${hosts.join(", ")}`;
    } else if (key === "files.types" && Array.isArray(types)) {
      wording = `Opens ${types.join(", ")} files`;
    } else if (key === "storage") {
      wording = `${wording} (up to ${storageLimitText(quota)})`;
    }

    return typeof reason === "string" && reason.trim() !== ""
      ? `- ${markdownText(wording)}. The app says: "${markdownText(reason.trim())}"`
      : `- ${markdownText(wording)}.`;
  });

  return lines.length > 0 ? lines.join("\n") : "- None.";
};

const internetLine = (manifest) => {
  const permission = (key) =>
    manifest.permissions.find((requested) => requested.key === key);
  const hosts = permission("internet.hosts")?.hosts;

  if (permission("internet.any")) {
    return "It may connect to any server, over HTTPS and WSS only.";
  }
  if (Array.isArray(hosts) && hosts.length > 0) {
    return `It may connect to ${markdownText(hosts.join(", "))} over HTTPS and WSS, and nowhere else.`;
  }

  return "It cannot connect to the internet: Autonomi OS blocks every connection a pack does not ask for.";
};

const fileLines = (paths, entries, describe = () => undefined) =>
  paths.length > 0
    ? paths
        .map((path) => {
          const purpose = describe(path);

          return `- ${codeText(path)} (${formatSize(entries.get(path).length)})${
            purpose ? `: ${purpose}` : ""
          }`;
        })
        .join("\n")
    : "- None.";

const buildKit = (
  id,
  { kitsDir = DEFAULT_KITS_DIR, packs = PACKS, paths = DEFAULT_PATHS } = {}
) => {
  if (!Object.hasOwn(packs, id)) fail(`${id} is not a pack`);

  const { entries, manifest, origins } = preparePack(id, packs[id], paths);
  const zip = zipEntries(entries);
  const zipName = `${id}.unsigned.zip`;
  const signPack = Buffer.from(
    unixLines(readFileSync(join(KIT_SOURCES, SIGN_PACK_FILE), "utf8")),
    "utf8"
  );
  const sorted = [...entries.keys()].sort(byCodeUnit);
  const unpacked = sorted.reduce(
    (sum, path) => sum + entries.get(path).length,
    0
  );
  const pieces =
    Math.max(MINIMUM_PIECES, Math.ceil(zip.length / PIECE_BYTES)) + 1;
  const readme = render(
    unixLines(readFileSync(join(KIT_SOURCES, README_FILE), "utf8")),
    {
      appFiles: fileLines(
        sorted.filter((path) => origins.get(path) === "app"),
        entries
      ),
      fileCount: String(sorted.length),
      id,
      internet: internetLine(manifest),
      name: markdownText(manifest.name),
      packFiles: fileLines(
        sorted.filter((path) => origins.get(path) !== "app"),
        entries,
        (path) =>
          origins.get(path) === "icon"
            ? "the app's icon, from Autonomi OS's icon set"
            : ADDED_FILE_PURPOSES[path] ||
              (path === manifest.icon ? "the app's icon" : undefined)
      ),
      permissions: permissionLines(manifest),
      pieces: String(pieces),
      signPackSha256: sha256(signPack),
      signedName: `${id}.zip`,
      unpackedSize: formatSize(unpacked),
      version: markdownText(manifest.version),
      zipName,
      zipSha256: sha256(zip),
      zipSize: formatSize(zip.length),
    }
  );
  const folder = join(kitsDir, id);

  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, zipName), zip);
  writeFileSync(join(folder, SIGN_PACK_FILE), signPack);
  writeFileSync(join(folder, README_FILE), readme);
  writeFileSync(
    join(folder, LICENCE_FILE),
    unixLines(readFileSync(join(KIT_SOURCES, LICENCE_FILE), "utf8"))
  );

  return {
    folder,
    id,
    sha256: sha256(zip),
    size: zip.length,
    zip: join(folder, zipName),
  };
};

const buildKits = (
  requested = [],
  {
    kitsDir = DEFAULT_KITS_DIR,
    packs = PACKS,
    paths = DEFAULT_PATHS,
    warn = console.warn,
  } = {}
) => {
  const ids = Object.keys(packs).sort(byCodeUnit);
  const unknown = requested.find((id) => !Object.hasOwn(packs, id));

  if (unknown !== undefined) {
    fail(
      `${JSON.stringify(String(unknown).slice(0, 80))} is not a pack (${ids.join(", ")})`
    );
  }

  const publishing = readPublishing(
    join(paths.packsDir, PUBLISHING_FILE_NAME),
    ids
  );
  const owners = ids.filter((id) => publishing.get(id).publishedBy === "owner");

  requested.forEach((id) => {
    const { blocked } = publishing.get(id);

    if (blocked !== undefined) {
      warn(`[kits] warning: ${id} is blocked (${blocked})`);
    }
  });

  return [...new Set([...owners, ...requested])]
    .sort(byCodeUnit)
    .map((id) => buildKit(id, { kitsDir, packs, paths }));
};

module.exports = {
  DEFAULT_KITS_DIR,
  PERMISSION_WORDING,
  buildKit,
  buildKits,
  render,
};

if (require.main === module) {
  try {
    const kits = buildKits(process.argv.slice(2));

    if (kits.length === 0) {
      console.info(
        `[kits] no pack is published by its owner (packs/${PUBLISHING_FILE_NAME}); name a pack to make a kit for it`
      );
    }
    for (const { folder, id, size, zip, ...kit } of kits) {
      console.info(
        `[kits] ${id}: ${relative(ROOT, folder) || folder}/ (${basename(zip)}, ${formatSize(size)}, sha256 ${kit.sha256})`
      );
    }
  } catch (error) {
    console.error(`[kits] ${error.message}`);
    process.exitCode = 1;
  }
}
