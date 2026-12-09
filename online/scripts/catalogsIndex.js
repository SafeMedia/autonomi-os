const { createHash } = require("crypto");
const { existsSync, readdirSync, readFileSync, writeFileSync } = require("fs");
const { join, relative } = require("path");

const FOLDER = join(__dirname, "..", "public", "catalogs");
const UPLOADS_FILE = join(__dirname, "..", "packs", "catalog-addresses.json");
const ADDRESS = /^[\da-f]{64}$/;
const LIST_FILE = "catalogs.json";
const INDEX_FILE = "index.json";
const VERSION = 1;
const MAX_BYTES = 16 * 1024 ** 2;
const ID = /^[\da-z-]{1,64}$/;
const KIND = /^[a-z][\da-z-]{1,39}$/;
const APP = /^[\da-z][\w.-]{0,63}$/i;
const TITLE_MAX_LENGTH = 80;
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const catalogFiles = (folder, at = "") =>
  readdirSync(join(folder, at), { withFileTypes: true }).flatMap((entry) => {
    const path = at ? `${at}/${entry.name}` : entry.name;

    if (entry.isDirectory()) return catalogFiles(folder, path);

    return entry.name.toLowerCase().endsWith(".json") ? [path] : [];
  });

const entryOf = (folder, listed, at, ids, warn) => {
  const where = `${LIST_FILE} catalogs[${at}]`;

  if (!isRecord(listed)) throw new Error(`${where} is not an object`);

  const { app, id, kind, title } = listed;

  if (typeof id !== "string" || !ID.test(id)) {
    throw new Error(`${where}: id must be 1 to 64 of a-z, 0-9 or dash`);
  }
  if (ids.has(id)) throw new Error(`${where}: the id "${id}" is listed twice`);
  if (typeof app !== "string" || !APP.test(app)) {
    throw new Error(`${where}: app must be a pack's id or an OS app's`);
  }
  if (typeof kind !== "string" || !KIND.test(kind)) {
    throw new Error(`${where}: kind must be a catalog kind, such as "music"`);
  }
  if (
    typeof title !== "string" ||
    title.trim() !== title ||
    title.length === 0 ||
    title.length > TITLE_MAX_LENGTH ||
    HIDDEN_CHARACTERS.test(title)
  ) {
    throw new Error(
      `${where}: title must be one line of at most ${TITLE_MAX_LENGTH} characters`
    );
  }

  const path = `${app}/${id}.json`;
  const file = join(folder, ...path.split("/"));

  if (!existsSync(file)) throw new Error(`${where}: ${path} is missing`);

  const bytes = readFileSync(file);

  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    throw new Error(`${path} is empty or larger than ${MAX_BYTES} bytes`);
  }

  let json;

  try {
    json = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error(`${path} is not JSON`);
  }

  if (isRecord(json) && json.kind !== undefined && json.kind !== kind) {
    throw new Error(`${path} is of kind "${json.kind}", listed as "${kind}"`);
  }
  if (isRecord(json) && json.title !== title) {
    warn(`${path} is titled "${json.title}", listed as "${title}"`);
  }

  ids.add(id);

  return {
    id,
    app,
    kind,
    title,
    path,
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
};

const readUploads = (file = UPLOADS_FILE) => {
  if (!existsSync(file)) return {};

  const uploads = JSON.parse(readFileSync(file, "utf8"));

  if (!isRecord(uploads)) throw new Error(`${file} must be an object`);

  return uploads;
};

const withUpload = (entry, uploads, warn) => {
  const upload = uploads[entry.id];

  if (!isRecord(upload)) return entry;
  if (typeof upload.pointer === "string" && ADDRESS.test(upload.pointer)) {
    if (upload.sha256 !== entry.sha256) {
      warn(
        `${entry.path} is not the version its lasting address ${upload.pointer} leads to: upload it again and move the pointer`
      );
    }

    return { ...entry, autonomi: upload.pointer };
  }
  if (
    typeof upload.address === "string" &&
    ADDRESS.test(upload.address) &&
    upload.sha256 === entry.sha256
  ) {
    return { ...entry, autonomi: upload.address };
  }

  warn(
    `${entry.path} is not the file uploaded at ${upload.address}: listed without its address (no Share) until it is uploaded again`
  );

  return entry;
};

const catalogsIndex = (
  folder = FOLDER,
  warn = console.warn,
  uploads = folder === FOLDER ? readUploads() : {}
) => {
  const list = JSON.parse(readFileSync(join(folder, LIST_FILE), "utf8"));

  if (
    !isRecord(list) ||
    list.version !== VERSION ||
    !Array.isArray(list.catalogs)
  ) {
    throw new Error(`${LIST_FILE} must be { "version": 1, "catalogs": [...] }`);
  }

  const ids = new Set();
  const catalogs = list.catalogs.map((listed, at) =>
    withUpload(entryOf(folder, listed, at, ids, warn), uploads, warn)
  );
  const named = new Set(catalogs.map(({ path }) => path));

  catalogFiles(folder)
    .filter(
      (path) => path !== LIST_FILE && path !== INDEX_FILE && !named.has(path)
    )
    .forEach((path) => warn(`${path} is not in ${LIST_FILE}: not listed`));

  return { version: VERSION, catalogs };
};

const indexText = (index) =>
  `${JSON.stringify(index, undefined, 2)}\n`.replaceAll("\n", "\r\n");

const writeCatalogsIndex = (folder = FOLDER) => {
  const index = catalogsIndex(folder);
  const to = join(folder, INDEX_FILE);

  writeFileSync(to, indexText(index));

  return { index, to };
};

module.exports = {
  catalogsIndex,
  indexText,
  INDEX_FILE,
  LIST_FILE,
  writeCatalogsIndex,
};

if (require.main === module) {
  const { index, to } = writeCatalogsIndex();

  console.info(
    `Listed ${index.catalogs.length} default catalogs in ${relative(process.cwd(), to)}`
  );
}
