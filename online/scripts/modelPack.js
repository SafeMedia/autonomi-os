const { createHash, createPublicKey, verify } = require("crypto");
const {
  closeSync,
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} = require("fs");
const zlib = require("zlib");
const { basename, dirname, join, relative, resolve } = require("path");
const { canonicalJson, loadSigningKey } = require("./buildPacks");
const { keyFingerprint } = require("./generateSigningKey");

const ROOT = join(__dirname, "..");
const DEFAULT_PATHS = {
  manifestsDir: join(ROOT, "packs/models"),
  publicDir: join(ROOT, "public/packs/models"),
  webLlmDir: join(ROOT, "node_modules/@mlc-ai/web-llm"),
};

const MODEL_PACK_KIND = "model";
const MODEL_LIB_ROLE = "model_lib";
const MODEL_CONFIG_FILE = "mlc-chat-config.json";
const MAX_MODEL_FILE_BYTES = 1_000_000_000;
const MAX_MODEL_PATH_LENGTH = 200;
const MAX_MODEL_FILES = 1000;
const MAX_LICENCE_FILE_BYTES = 64 * 1024;
const MODEL_ARCHIVE_KIND = "archive";
const MAX_MODEL_PART_BYTES = 900_000_000;
const PARTS_FOLDER = "parts";
const ZIP_LOCAL_HEADER = 30;
const ZIP_CENTRAL_HEADER = 46;
const ZIP_END = 22;
const ZIP_DOS_TIME = 0;
const ZIP_DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
const ZIP_UTF8_FLAG = 0x08_00;
const COPY_CHUNK_BYTES = 8 * 1024 * 1024;
const APP_ID_PATTERN = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const VERSION_PATTERN = /^[0-9a-z][0-9a-z.-]{0,31}$/i;
const PATH_SEGMENT = /^\w[\w.-]*$/;
const HEX_64 = /^[\da-f]{64}$/;
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const NAME_MAX_LENGTH = 64;
const PUBLISHER_MAX_LENGTH = 48;
const LICENCE_MAX_LENGTH = 64;
const DESCRIPTION_MAX_LENGTH = 300;

const FILES_LIST_KIND = "model-files";
const FILES_LIST_NAME = "model.files.json";
const UPLOAD_FOLDER = "upload";
const LICENCE_NAMES = ["LICENSE", "LICENSE.txt", "LICENSE.md"];
const NOTICE_NAMES = ["NOTICE", "NOTICE.txt"];
const DEFAULT_PUBLISHER = "Autonomi OS";
const DEFAULT_VERSION = "1";
const DEFAULT_DESCRIPTION =
  "A language model for Ant, the OS's helper. It runs in this browser: nothing you ask leaves this device.";
const QUANTIZATION_SUFFIX = /-q\d+f\d+(?:_\d+)?-mlc$/i;
const PATH_KEYS = [
  "path",
  "relativePath",
  "relative_path",
  "filePath",
  "file_path",
  "localPath",
  "local_path",
  "file",
  "fileName",
  "file_name",
  "filename",
  "name",
];
const ADDRESS_KEYS = [
  "address",
  "dataAddress",
  "data_address",
  "dataMapAddress",
  "datamap_address",
  "data_map_address",
  "publicAddress",
  "public_address",
];
const SHA256_KEYS = ["sha256", "sha256Hex", "sha256_hex"];
const FIELD_KEYS = new Set([
  ...PATH_KEYS,
  ...ADDRESS_KEYS,
  ...SHA256_KEYS,
  "blake3",
  "contentType",
  "mtimeMs",
  "size",
  "uploadedAt",
]);
const USAGE = `Usage:
  node scripts/modelPack.js list --model <web-llm model id> --dir <MLC model folder> [--out <folder>] [--no-parts] [--licence-apart]
  node scripts/modelPack.js build --files <model.files.json> --addresses <file> [--id <id>] [--name <name>] [--version <v>] [--publisher <name>] [--licence <text>] [--description <text>] [--out <manifest.json>]
  node scripts/modelPack.js catalog [--dir <manifests folder>] [--out <folder>]
  node scripts/modelPack.js sign --manifest <manifest.json>`;

const fail = (message) => {
  throw new Error(message);
};

const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const shown = (path) => {
  const inside = relative(ROOT, path);

  return inside && !inside.startsWith("..") ? inside : path;
};

const STORAGE_UNITS = [
  ["GB", 1024 * 1024 * 1024],
  ["MB", 1024 * 1024],
  ["KB", 1024],
];

const groupDigits = (count) =>
  String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const formatSize = (bytes) => {
  const size = Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes) : 0;
  const unit = STORAGE_UNITS.find(([, unitSize]) => size >= unitSize);

  if (!unit) return size === 1 ? "1 byte" : `${size} bytes`;

  const value = size / unit[1];
  const shownValue =
    value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;

  return `${shownValue} ${unit[0]} (${groupDigits(size)} bytes)`;
};

const isModelPath = (path) =>
  typeof path === "string" &&
  path.length > 0 &&
  path.length <= MAX_MODEL_PATH_LENGTH &&
  path.split("/").every((segment) => PATH_SEGMENT.test(segment));

const isLine = (value, maxLength) =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= maxLength &&
  value.trim() === value &&
  !HIDDEN_CHARACTERS.test(value);

const CRC_TABLE = Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;

  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? 0xed_b8_83_20 ^ (crc >>> 1) : crc >>> 1;
  }

  return crc >>> 0;
});

const crc32 = (bytes, crc = 0) => {
  if (typeof zlib.crc32 === "function") return zlib.crc32(bytes, crc);

  let value = ~crc >>> 0;

  for (const byte of bytes) {
    value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }

  return ~value >>> 0;
};

const hashFile = (file) =>
  new Promise((done, failed) => {
    const hash = createHash("sha256");
    let crc = 0;

    createReadStream(file)
      .on("data", (chunk) => {
        hash.update(chunk);
        crc = crc32(chunk, crc);
      })
      .on("error", failed)
      .on("end", () => done({ crc, sha256: hash.digest("hex") }));
  });

const blake3File = async (file) => {
  const { blake3 } = require("@noble/hashes/blake3");
  const hash = blake3.create();

  await new Promise((done, failed) => {
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", failed)
      .on("end", done);
  });

  return Buffer.from(hash.digest()).toString("hex");
};

const readJson = (file, what) => {
  let text;

  try {
    text = readFileSync(file, "utf8");
  } catch {
    fail(`${what} ${shown(file)} cannot be read`);
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    return fail(`${what} ${shown(file)} is not valid JSON (${error.message})`);
  }
};

const readWebLlm = async ({
  dir = DEFAULT_PATHS.webLlmDir,
  load = () => import("@mlc-ai/web-llm"),
} = {}) => {
  const { version } = readJson(join(dir, "package.json"), "web-llm's");
  const code = readFileSync(join(dir, "lib/index.js"), "utf8");
  const [, tensorCacheFile] =
    /new URL\("((?:tensor|ndarray)-cache\.json)", tensorCacheUrl\)/.exec(
      code
    ) || [];

  if (!tensorCacheFile) {
    fail(`web-llm ${version}: the name of its tensor cache list was not found`);
  }

  const { prebuiltAppConfig } = await load();

  return {
    modelList: prebuiltAppConfig.model_list,
    tensorCacheFile,
    version,
  };
};

const packIdFor = (modelId) =>
  modelId.replace(QUANTIZATION_SUFFIX, "").toLowerCase().replace(/_/g, "-");

const packNameFor = (modelId) =>
  modelId.replace(QUANTIZATION_SUFFIX, "").replace(/[-_]+/g, " ").trim();

const detectLicence = (text) => {
  if (/Qwen RESEARCH LICENSE AGREEMENT/i.test(text)) {
    return "Qwen Research License (non-commercial)";
  }
  if (/Qwen LICENSE AGREEMENT/i.test(text)) return "Qwen License";
  if (/Apache License\s+Version 2\.0/i.test(text)) return "Apache-2.0";
  if (/^\s*MIT License/i.test(text)) return "MIT";

  return undefined;
};

const firstFile = (dir, names) =>
  names.find((name) => {
    const file = join(dir, name);

    return existsSync(file) && statSync(file).isFile();
  });

const isTensorCacheList = (value) =>
  isRecord(value) &&
  Array.isArray(value.records) &&
  value.records.length > 0 &&
  value.records.every(
    (shard) =>
      isRecord(shard) &&
      typeof shard.dataPath === "string" &&
      Number.isSafeInteger(shard.nbytes) &&
      Array.isArray(shard.records) &&
      shard.records.every(
        (record) =>
          isRecord(record) &&
          typeof record.name === "string" &&
          Array.isArray(record.shape) &&
          typeof record.dtype === "string" &&
          Number.isSafeInteger(record.nbytes) &&
          Number.isSafeInteger(record.byteOffset)
      )
  );

const zipEntryBytes = ({ path, size }) =>
  ZIP_LOCAL_HEADER +
  ZIP_CENTRAL_HEADER +
  2 * Buffer.byteLength(path, "utf8") +
  size;

const packParts = (files, maxPartBytes) => {
  const parts = [];

  for (const file of files) {
    const bytes = zipEntryBytes(file);

    if (ZIP_END + bytes > maxPartBytes) {
      fail(
        `${file.path} is ${formatSize(file.size)}, which does not fit in a part of at most ${formatSize(maxPartBytes)}: run list with --no-parts`
      );
    }

    const last = parts[parts.length - 1];

    if (last && last.bytes + bytes <= maxPartBytes) {
      last.files.push(file);
      last.bytes += bytes;
    } else {
      parts.push({ bytes: ZIP_END + bytes, files: [file] });
    }
  }

  return parts;
};

const writeStoredZip = (target, files) => {
  const out = openSync(target, "w");
  const hash = createHash("sha256");
  const chunk = Buffer.alloc(COPY_CHUNK_BYTES);
  const central = [];
  let offset = 0;
  const write = (bytes) => {
    writeSync(out, bytes);
    hash.update(bytes);
    offset += bytes.length;
  };

  try {
    for (const { crc, file, path, size } of files) {
      const name = Buffer.from(path, "utf8");
      const header = Buffer.alloc(ZIP_LOCAL_HEADER);

      header.writeUInt32LE(0x04_03_4b_50, 0);
      header.writeUInt16LE(10, 4);
      header.writeUInt16LE(ZIP_UTF8_FLAG, 6);
      header.writeUInt16LE(0, 8);
      header.writeUInt16LE(ZIP_DOS_TIME, 10);
      header.writeUInt16LE(ZIP_DOS_DATE, 12);
      header.writeUInt32LE(crc, 14);
      header.writeUInt32LE(size, 18);
      header.writeUInt32LE(size, 22);
      header.writeUInt16LE(name.length, 26);
      header.writeUInt16LE(0, 28);
      central.push({ crc, name, offset, size });
      write(header);
      write(name);

      const input = openSync(file, "r");
      let copied = 0;

      try {
        for (;;) {
          const read = readSync(input, chunk, 0, chunk.length, null);

          if (read === 0) break;
          write(chunk.subarray(0, read));
          copied += read;
        }
      } finally {
        closeSync(input);
      }

      if (copied !== size) fail(`${shown(file)} changed while it was packed`);
    }

    const centralStart = offset;

    for (const entry of central) {
      const header = Buffer.alloc(ZIP_CENTRAL_HEADER);

      header.writeUInt32LE(0x02_01_4b_50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(10, 6);
      header.writeUInt16LE(ZIP_UTF8_FLAG, 8);
      header.writeUInt16LE(0, 10);
      header.writeUInt16LE(ZIP_DOS_TIME, 12);
      header.writeUInt16LE(ZIP_DOS_DATE, 14);
      header.writeUInt32LE(entry.crc, 16);
      header.writeUInt32LE(entry.size, 20);
      header.writeUInt32LE(entry.size, 24);
      header.writeUInt16LE(entry.name.length, 28);
      header.writeUInt32LE(entry.offset, 42);
      write(header);
      write(entry.name);
    }

    const end = Buffer.alloc(ZIP_END);

    end.writeUInt32LE(0x06_05_4b_50, 0);
    end.writeUInt16LE(central.length, 8);
    end.writeUInt16LE(central.length, 10);
    end.writeUInt32LE(offset - centralStart, 12);
    end.writeUInt32LE(centralStart, 16);
    write(end);
  } finally {
    closeSync(out);
  }

  return { sha256: hash.digest("hex"), size: offset };
};

const listModel = async ({
  dir,
  info = console.info,
  licenceApart = false,
  maxFileBytes = MAX_MODEL_FILE_BYTES,
  maxPartBytes = MAX_MODEL_PART_BYTES,
  modelId,
  out,
  parts: inParts = true,
  webLlm,
}) => {
  if (typeof modelId !== "string" || modelId === "") {
    fail(`--model <web-llm model id> is required\n${USAGE}`);
  }
  if (typeof dir !== "string" || dir === "") {
    fail(`--dir <MLC model folder> is required\n${USAGE}`);
  }

  const folder = resolve(dir);

  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    fail(`${folder} is not a folder`);
  }

  const record = webLlm.modelList.find(({ model_id: id }) => id === modelId);

  if (!record) {
    const near = webLlm.modelList
      .map(({ model_id: id }) => id)
      .filter((id) =>
        id.toLowerCase().includes(packIdFor(modelId).split("-")[0])
      )
      .slice(0, 8);

    fail(
      `web-llm ${webLlm.version} has no prebuilt model "${modelId}"${
        near.length > 0 ? `; it has ${near.join(", ")}` : ""
      }`
    );
  }

  const unsupported = [
    "required_features",
    "buffer_size_required_bytes",
    "model_type",
  ].filter((key) => record[key] !== undefined);

  if (unsupported.length > 0) {
    fail(
      `${modelId} needs ${unsupported.join(", ")}, which a model pack cannot carry yet`
    );
  }

  const config = readJson(
    join(folder, MODEL_CONFIG_FILE),
    "The chat configuration"
  );
  const tokenizerFiles = Array.isArray(config.tokenizer_files)
    ? config.tokenizer_files
    : [];
  const { tensorCacheFile } = webLlm;

  if (!existsSync(join(folder, tensorCacheFile))) {
    const other =
      tensorCacheFile === "tensor-cache.json"
        ? "ndarray-cache.json"
        : "tensor-cache.json";

    if (!existsSync(join(folder, other))) {
      fail(`${folder} has no ${tensorCacheFile}: is it an MLC model folder?`);
    }
    if (
      !isTensorCacheList(readJson(join(folder, other), "The tensor cache list"))
    ) {
      fail(
        `${folder} has ${other}, but not in the form web-llm ${webLlm.version} reads as ${tensorCacheFile}: download the current version of the model folder (it has ${tensorCacheFile})`
      );
    }

    copyFileSync(join(folder, other), join(folder, tensorCacheFile));
    info(
      `Copied ${other} to ${tensorCacheFile}: web-llm ${webLlm.version} reads that name, and the list is in the form it reads`
    );
  }

  const tensorCache = readJson(
    join(folder, tensorCacheFile),
    "The tensor cache list"
  );
  const shards = [
    ...new Set(
      (Array.isArray(tensorCache.records) ? tensorCache.records : []).map(
        ({ dataPath }) => dataPath
      )
    ),
  ];

  if (shards.length === 0) fail(`${tensorCacheFile} lists no weights`);

  const licence = firstFile(folder, LICENCE_NAMES);

  if (!licence) {
    fail(
      `${folder} has no LICENSE: MLC's folders do not carry one; save the original model's licence as ${join(folder, "LICENSE")} (for Qwen3 1.7B: curl -L -o '${join(folder, "LICENSE")}' https://huggingface.co/Qwen/Qwen3-1.7B/resolve/main/LICENSE)`
    );
  }

  const notice = firstFile(folder, NOTICE_NAMES);
  const libraryUrl = record.model_lib;
  const libraryName = basename(new URL(libraryUrl).pathname);
  const libraryPath = `lib/${libraryName}`;
  const libraryFile = [
    join(folder, "lib", libraryName),
    join(folder, libraryName),
  ].find((file) => existsSync(file));

  if (!libraryFile) {
    fail(
      [
        `The model's library is not in the folder yet. web-llm ${webLlm.version} expects this one:`,
        `  ${libraryUrl}`,
        "Download it there, then run list again:",
        `  mkdir -p '${join(folder, "lib")}' && curl -L -o '${join(folder, "lib", libraryName)}' '${libraryUrl}'`,
      ].join("\n")
    );
  }

  const wanted = [
    [MODEL_CONFIG_FILE, join(folder, MODEL_CONFIG_FILE)],
    ...tokenizerFiles.map((name) => [name, join(folder, name)]),
    [tensorCacheFile, join(folder, tensorCacheFile)],
    ...shards.map((name) => [name, join(folder, name)]),
    [libraryPath, libraryFile, MODEL_LIB_ROLE],
    [licence, join(folder, licence)],
    ...(notice ? [[notice, join(folder, notice)]] : []),
  ];
  const files = [];

  for (const [path, file, role] of wanted) {
    if (!isModelPath(path)) fail(`${path} is not a path a model pack may name`);
    if (!existsSync(file)) fail(`${shown(file)} is missing`);

    const { size } = statSync(file);

    if (size < 1 || size > maxFileBytes) {
      fail(
        `${path} is ${formatSize(size)}: a file of a model pack is 1 byte to ${formatSize(maxFileBytes)}`
      );
    }
    if (files.some((listed) => listed.path === path)) continue;

    // eslint-disable-next-line no-await-in-loop
    const { crc, sha256 } = await hashFile(file);

    files.push({ crc, file, path, ...(role && { role }), sha256, size });
  }

  if (files.length > MAX_MODEL_FILES) {
    fail(`${files.length} files: a model pack has at most ${MAX_MODEL_FILES}`);
  }

  const licenceText = readFileSync(join(folder, licence), "utf8");
  const licenceFile = files.find(({ path }) => path === licence);

  if (licenceFile.size > MAX_LICENCE_FILE_BYTES) {
    fail(`${licence} is larger than ${MAX_LICENCE_FILE_BYTES} bytes`);
  }

  const outDir = resolve(out || `${folder}-pack`);
  const totalBytes = files.reduce((total, { size }) => total + size, 0);
  const contextWindow =
    record.overrides?.context_window_size ?? config.context_window_size;

  if (!Number.isSafeInteger(contextWindow) || contextWindow < 1) {
    fail(`${modelId}: web-llm gives no context window for it`);
  }
  if (!(record.vram_required_MB > 0)) {
    fail(`${modelId}: web-llm gives no graphics memory for it`);
  }
  const detected = detectLicence(licenceText);
  const upload = join(outDir, UPLOAD_FOLDER);
  const ownFile = (path) =>
    !inParts || (licenceApart && (path === licence || path === notice));
  const kept = (entry) => ({
    path: entry.path,
    ...(entry.role && { role: entry.role }),
    sha256: entry.sha256,
    size: entry.size,
  });
  const packed = inParts
    ? packParts(
        files.filter(({ path }) => !ownFile(path)),
        maxPartBytes
      )
    : [];

  rmSync(upload, { force: true, recursive: true });
  mkdirSync(upload, { recursive: true });

  const entries = [
    ...packed.map(({ files: members }, at) => {
      const path = `${PARTS_FOLDER}/part-${at + 1}.zip`;
      const target = join(upload, ...path.split("/"));

      mkdirSync(dirname(target), { recursive: true });

      const { sha256, size } = writeStoredZip(target, members);

      return {
        path,
        kind: MODEL_ARCHIVE_KIND,
        size,
        sha256,
        members: members.map(kept),
      };
    }),
    ...files.filter(({ path }) => ownFile(path)).map(kept),
  ];
  const list = {
    kind: FILES_LIST_KIND,
    dir: folder,
    uploadDir: upload,
    modelId,
    modelLibUrl: libraryUrl,
    webLlm: webLlm.version,
    engine: {
      contextWindow,
      lowResource: record.low_resource_required === true,
      modelId,
      type: "web-llm",
      vramMB: Math.ceil(record.vram_required_MB),
      webLlm: webLlm.version,
    },
    ...(detected && { licence: detected }),
    licenceFile: licence,
    files: entries,
    totalBytes,
  };

  for (const { file, path } of files.filter((listed) => ownFile(listed.path))) {
    const target = join(upload, ...path.split("/"));

    mkdirSync(dirname(target), { recursive: true });
    try {
      linkSync(file, target);
    } catch {
      copyFileSync(file, target, constants.COPYFILE_FICLONE);
    }
  }

  writeFileSync(
    join(outDir, FILES_LIST_NAME),
    `${JSON.stringify(list, undefined, 2)}\n`
  );

  info(
    `${modelId} for web-llm ${webLlm.version}: ${files.length} files, ${formatSize(totalBytes)}`
  );
  for (const { path, sha256, size } of files) {
    info(`  ${path.padEnd(48)} ${formatSize(size).padStart(30)}  ${sha256}`);
  }
  info(`The model's library (from web-llm's prebuilt list): ${libraryUrl}`);
  info(
    `Licence: ${detected ?? "not recognised: give --licence to build"} (${licence})`
  );
  info(`To upload (${entries.length}), in ${upload}:`);
  for (const entry of entries) {
    info(
      `  ${entry.path.padEnd(48)} ${formatSize(entry.size).padStart(30)}${
        entry.members ? `  (${entry.members.length} files)` : ""
      }`
    );
  }
  info(`Wrote ${join(outDir, FILES_LIST_NAME)}`);
  info(
    `Upload every file of ${upload} publicly, then: node scripts/modelPack.js build --files ${join(outDir, FILES_LIST_NAME)} --addresses <the upload's output>`
  );

  return list;
};

const addressOf = (value) => {
  if (typeof value !== "string") return undefined;

  const hex = value.trim().replace(/^0x/i, "").toLowerCase();

  return HEX_64.test(hex) ? hex : undefined;
};

const firstOf = (record, keys) =>
  keys.map((key) => record[key]).find((value) => value !== undefined);

const entryOf = (record) => {
  const path = firstOf(record, PATH_KEYS);
  const address = addressOf(firstOf(record, ADDRESS_KEYS));
  const sha256 = firstOf(record, SHA256_KEYS);

  if (!address) return undefined;
  if (typeof path !== "string" || path === "") {
    const hash = addressOf(sha256);

    return hash ? { address, sha256: hash } : undefined;
  }

  return {
    address,
    ...(typeof record.blake3 === "string" && {
      blake3: record.blake3.toLowerCase(),
    }),
    path,
    ...(typeof sha256 === "string" && { sha256: sha256.toLowerCase() }),
    ...(Number.isSafeInteger(record.size) && { size: record.size }),
  };
};

const entriesOfJson = (value, key = undefined) => {
  if (Array.isArray(value)) return value.flatMap((item) => entriesOfJson(item));

  if (!isRecord(value)) {
    const address = addressOf(value);

    return address && key !== undefined && !FIELD_KEYS.has(key)
      ? [{ address, path: key }]
      : [];
  }

  const own = entryOf(value);
  const keyed =
    firstOf(value, PATH_KEYS) === undefined &&
    key !== undefined &&
    !FIELD_KEYS.has(key)
      ? entryOf({ ...value, path: key })
      : undefined;
  const nested = Object.entries(value).flatMap(([childKey, child]) =>
    entriesOfJson(child, childKey)
  );

  return [...(own ? [own] : []), ...(keyed ? [keyed] : []), ...nested];
};

const jsonValuesOf = (text) => {
  const values = [];
  let depth = 0;
  let start = 0;
  let inString = false;
  let escaped = false;

  for (let at = 0; at < text.length; at += 1) {
    const character = text[at];

    if (depth === 0) {
      if (character === "{" || character === "[") {
        start = at;
        depth = 1;
      } else if (!/\s/.test(character)) {
        throw new SyntaxError(`unexpected ${character} between values`);
      }
    } else if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
    } else if (character === '"') {
      inString = true;
    } else if (character === "{" || character === "[") {
      depth += 1;
    } else if (character === "}" || character === "]") {
      depth -= 1;

      if (depth === 0) values.push(JSON.parse(text.slice(start, at + 1)));
    }
  }

  if (depth !== 0) throw new SyntaxError("a value is cut short");

  return values;
};

const parseAddressFile = (text) => {
  const trimmed = text.replace(/^\uFEFF/, "").trim();

  if (trimmed === "") fail("the addresses file is empty");

  if (/^[[{]/.test(trimmed)) {
    let values;

    try {
      values = jsonValuesOf(trimmed);
    } catch {
      fail("the addresses file is neither JSON nor JSON lines");
    }

    return values.flatMap((value) => entriesOfJson(value));
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .flatMap((line) => {
      const [path, address, sha256] = line
        .split(/[,;\t]/)
        .map((cell) => cell.trim().replace(/^"(.*)"$/, "$1"));
      const hex = addressOf(address);

      if (!path || !hex) return [];

      return [
        {
          address: hex,
          path,
          ...(addressOf(sha256) && { sha256: addressOf(sha256) }),
        },
      ];
    });
};

const normalizedPath = (path) =>
  path
    .replace(/\\/g, "/")
    .replace(/^(?:\.\/)+/, "")
    .replace(/^\/+/, "");

const sameFile = (entryPath, filePath) => {
  const entry = normalizedPath(entryPath);

  return (
    entry === filePath ||
    entry.endsWith(`/${filePath}`) ||
    filePath.endsWith(`/${entry}`)
  );
};

const matchAddresses = async (files, entries, { blake3Of } = {}) => {
  const problems = [];
  const addresses = new Map();

  for (const file of files) {
    const named = entries.filter(({ path, sha256 }) =>
      path === undefined ? sha256 === file.sha256 : sameFile(path, file.path)
    );
    const distinct = [...new Set(named.map(({ address }) => address))];

    if (distinct.length === 0) {
      problems.push(`${file.path}: no address`);
      continue;
    }
    if (distinct.length > 1) {
      problems.push(`${file.path}: ${distinct.length} different addresses`);
      continue;
    }

    for (const entry of named) {
      if (entry.sha256 !== undefined && entry.sha256 !== file.sha256) {
        problems.push(`${file.path}: its sha256 is not the local file's`);
      }
      if (entry.size !== undefined && entry.size !== file.size) {
        problems.push(`${file.path}: its size is not the local file's`);
      }
      if (entry.blake3 !== undefined) {
        if (!blake3Of) {
          problems.push(
            `${file.path}: its BLAKE3 cannot be checked without the local folder`
          );
        } else if ((await blake3Of(file)) !== entry.blake3) {
          problems.push(`${file.path}: its BLAKE3 is not the local file's`);
        }
      }
    }

    addresses.set(file.path, distinct[0]);
  }

  if (problems.length > 0) {
    fail(
      `the addresses file does not fit the model's files:\n  ${[
        ...new Set(problems),
      ].join("\n  ")}`
    );
  }

  return addresses;
};

const checkModelManifest = (manifest) => {
  if (!isRecord(manifest)) fail("a model manifest is a JSON object");

  const allowed = new Set([
    "description",
    "engine",
    "files",
    "id",
    "kind",
    "licence",
    "licenceFile",
    "name",
    "publisher",
    "signature",
    "totalBytes",
    "version",
  ]);
  const extra = Object.keys(manifest).find((key) => !allowed.has(key));

  if (extra !== undefined)
    fail(`the manifest has the unknown field "${extra}"`);
  if (manifest.kind !== MODEL_PACK_KIND)
    fail(`kind must be "${MODEL_PACK_KIND}"`);
  if (!APP_ID_PATTERN.test(String(manifest.id))) {
    fail(`id "${manifest.id}" must be 2 to 63 of a-z, 0-9, "." and "-"`);
  }
  if (!isLine(manifest.name, NAME_MAX_LENGTH))
    fail("name must be one line of at most 64 characters");
  if (
    typeof manifest.version !== "string" ||
    !VERSION_PATTERN.test(manifest.version)
  ) {
    fail("version must be 1 to 32 letters, digits, '.' or '-'");
  }
  if (!isLine(manifest.publisher, PUBLISHER_MAX_LENGTH)) {
    fail("publisher must be one line of at most 48 characters");
  }
  if (!isLine(manifest.licence, LICENCE_MAX_LENGTH)) {
    fail("licence must be one line of at most 64 characters");
  }
  if (
    manifest.description !== undefined &&
    !isLine(manifest.description, DESCRIPTION_MAX_LENGTH)
  ) {
    fail("description must be one line of at most 300 characters");
  }

  const { engine, files } = manifest;

  if (
    !isRecord(engine) ||
    engine.type !== "web-llm" ||
    typeof engine.modelId !== "string" ||
    !(engine.vramMB > 0) ||
    !Number.isSafeInteger(engine.contextWindow) ||
    engine.contextWindow < 1 ||
    typeof engine.lowResource !== "boolean" ||
    !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(engine.webLlm)) ||
    Object.keys(engine).length !== 6
  ) {
    fail(
      "engine must give type, modelId, vramMB, contextWindow, lowResource and webLlm"
    );
  }
  if (
    !Array.isArray(files) ||
    files.length === 0 ||
    files.length > MAX_MODEL_FILES
  ) {
    fail(`files must list 1 to ${MAX_MODEL_FILES} files`);
  }

  const paths = new Set();
  const kept = [];
  const isKeptFile = (file, fields) =>
    isRecord(file) &&
    isModelPath(file.path) &&
    !paths.has(file.path) &&
    HEX_64.test(String(file.sha256)) &&
    Number.isSafeInteger(file.size) &&
    file.size >= 1 &&
    file.size <= MAX_MODEL_FILE_BYTES &&
    (file.role === undefined || file.role === MODEL_LIB_ROLE) &&
    Object.keys(file).every((key) => fields.includes(key));
  const keep = (file, fields, what) => {
    if (!isKeptFile(file, fields)) {
      fail(
        `${what} ${JSON.stringify(file && file.path)} is not one a model pack may list`
      );
    }

    paths.add(file.path);
    kept.push(file);
  };

  for (const entry of files) {
    if (isRecord(entry) && entry.kind !== undefined) {
      if (
        entry.kind !== MODEL_ARCHIVE_KIND ||
        !isModelPath(entry.path) ||
        !entry.path.endsWith(".zip") ||
        paths.has(entry.path) ||
        !HEX_64.test(String(entry.address)) ||
        !HEX_64.test(String(entry.sha256)) ||
        !Number.isSafeInteger(entry.size) ||
        entry.size < 1 ||
        entry.size > MAX_MODEL_PART_BYTES ||
        !Array.isArray(entry.members) ||
        entry.members.length === 0 ||
        Object.keys(entry).some(
          (key) =>
            !["address", "kind", "members", "path", "sha256", "size"].includes(
              key
            )
        )
      ) {
        fail(
          `the part ${JSON.stringify(entry.path)} is not one a model pack may list`
        );
      }

      paths.add(entry.path);
      entry.members.forEach((member) =>
        keep(member, ["path", "role", "sha256", "size"], `${entry.path}'s file`)
      );
    } else {
      if (!isRecord(entry) || !HEX_64.test(String(entry.address))) {
        fail(
          `the file ${JSON.stringify(entry && entry.path)} is not one a model pack may list`
        );
      }

      keep(entry, ["address", "path", "role", "sha256", "size"], "the file");
    }
  }

  if (kept.length > MAX_MODEL_FILES) {
    fail(`a model pack keeps at most ${MAX_MODEL_FILES} files`);
  }

  const total = kept.reduce((sum, { size }) => sum + size, 0);
  const libraries = kept.filter(({ role }) => role === MODEL_LIB_ROLE);

  if (libraries.length !== 1 || !libraries[0].path.endsWith(".wasm")) {
    fail("exactly one file, a .wasm, must be the model's library");
  }
  if (!paths.has(MODEL_CONFIG_FILE) || !paths.has("tensor-cache.json")) {
    fail(`${MODEL_CONFIG_FILE} and tensor-cache.json must be among the files`);
  }
  if (manifest.totalBytes !== total) fail(`totalBytes must be ${total}`);
  if (manifest.licenceFile !== undefined) {
    const licence = kept.find(({ path }) => path === manifest.licenceFile);

    if (
      !licence ||
      licence.role !== undefined ||
      licence.size > MAX_LICENCE_FILE_BYTES
    ) {
      fail(
        "licenceFile must name a file of at most 64 KB that is not the library"
      );
    }
  }

  return manifest;
};

const signatureVerifies = (manifest) => {
  const { signature } = manifest;

  if (
    !isRecord(signature) ||
    signature.algorithm !== "ed25519" ||
    typeof signature.publicKey !== "string" ||
    typeof signature.signature !== "string"
  ) {
    return false;
  }

  const { signature: _signature, ...unsigned } = manifest;

  try {
    return verify(
      null,
      Buffer.from(canonicalJson(unsigned), "utf8"),
      createPublicKey({
        format: "jwk",
        key: { crv: "Ed25519", kty: "OKP", x: signature.publicKey },
      }),
      Buffer.from(signature.signature, "base64url")
    );
  } catch {
    return false;
  }
};

const signed = (manifest, signingKey) => {
  const { signature: _old, ...unsigned } = manifest;

  return {
    ...unsigned,
    signature: {
      algorithm: "ed25519",
      publicKey: signingKey.publicKey,
      signature: Buffer.from(
        signingKey.sign(Buffer.from(canonicalJson(unsigned), "utf8"))
      ).toString("base64url"),
    },
  };
};

const writeManifest = (file, manifest) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(manifest, undefined, 2)}\n`);
};

const publishCatalog = ({
  dir = DEFAULT_PATHS.manifestsDir,
  info = console.info,
  out = DEFAULT_PATHS.publicDir,
} = {}) => {
  const names = existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => name.endsWith(".json"))
        .sort(byCodeUnit)
    : [];
  const index = [];
  const published = [];

  for (const name of names) {
    const manifest = checkModelManifest(
      readJson(join(dir, name), "The model manifest")
    );

    if (name !== `${manifest.id}.json`) {
      fail(
        `${shown(join(dir, name))} holds "${manifest.id}": name it ${manifest.id}.json`
      );
    }
    if (!signatureVerifies(manifest)) {
      fail(`${shown(join(dir, name))}: its signature does not verify`);
    }

    published.push([name, readFileSync(join(dir, name))]);
    index.push({ id: manifest.id, publicKey: manifest.signature.publicKey });
  }

  mkdirSync(out, { recursive: true });

  const before = join(out, "index.json");

  if (existsSync(before)) {
    let listed = [];

    try {
      listed = JSON.parse(readFileSync(before, "utf8"));
    } catch {
      // empty
    }

    (Array.isArray(listed) ? listed : [])
      .map((entry) => (isRecord(entry) ? entry.id : undefined))
      .filter(
        (listedId) =>
          typeof listedId === "string" && APP_ID_PATTERN.test(listedId)
      )
      .forEach((listedId) =>
        rmSync(join(out, `${listedId}.json`), { force: true })
      );
  }

  published.forEach(([name, bytes]) => writeFileSync(join(out, name), bytes));
  writeFileSync(
    join(out, "index.json"),
    `${JSON.stringify(index, undefined, 2)}\n`
  );
  info(
    `[models] ${index.length === 0 ? "no model packs" : index.map(({ id }) => id).join(", ")} in ${shown(join(out, "index.json"))}`
  );

  return index;
};

const isOwnManifest = (file) =>
  resolve(dirname(file)) === resolve(DEFAULT_PATHS.manifestsDir);

const buildModelManifest = async ({
  addresses,
  description = DEFAULT_DESCRIPTION,
  files: filesList,
  id,
  info = console.info,
  licence,
  name,
  out,
  publish = publishCatalog,
  publisher = DEFAULT_PUBLISHER,
  signingKey = loadSigningKey(),
  version = DEFAULT_VERSION,
}) => {
  if (!filesList) fail(`--files <model.files.json> is required\n${USAGE}`);
  if (!addresses) fail(`--addresses <file> is required\n${USAGE}`);

  const list = readJson(resolve(filesList), "The files list");

  if (list.kind !== FILES_LIST_KIND || !Array.isArray(list.files)) {
    fail(`${filesList} is not a model.files.json (run list first)`);
  }

  const entries = parseAddressFile(readFileSync(resolve(addresses), "utf8"));

  if (entries.length === 0) {
    fail(`${addresses} pairs no path or name with an Autonomi address`);
  }

  const local = typeof list.uploadDir === "string" ? list.uploadDir : list.dir;
  const blake3Of =
    typeof local === "string" && existsSync(local)
      ? (file) => blake3File(join(local, ...file.path.split("/")))
      : undefined;
  const found = await matchAddresses(list.files, entries, { blake3Of });
  const packId = id ?? packIdFor(list.modelId);
  const manifest = checkModelManifest({
    kind: MODEL_PACK_KIND,
    id: packId,
    name: name ?? packNameFor(list.modelId),
    version,
    publisher,
    licence:
      licence ??
      list.licence ??
      fail(
        `the licence was not recognised in ${list.licenceFile}: give --licence`
      ),
    licenceFile: list.licenceFile,
    description,
    engine: list.engine,
    files: list.files.map(({ kind, members, path, role, sha256, size }) =>
      kind === MODEL_ARCHIVE_KIND
        ? { path, kind, address: found.get(path), size, sha256, members }
        : {
            path,
            address: found.get(path),
            size,
            sha256,
            ...(role && { role }),
          }
    ),
    totalBytes: list.totalBytes,
  });
  const file = resolve(
    out ?? join(DEFAULT_PATHS.manifestsDir, `${packId}.json`)
  );
  const manifestSigned = signed(manifest, signingKey);

  writeManifest(file, manifestSigned);
  info(
    `Wrote ${shown(file)}: ${manifest.files.length} to download (${list.files.reduce((count, entry) => count + (entry.members ? entry.members.length : 1), 0)} files kept), ${formatSize(manifest.totalBytes)}, signed with key ${keyFingerprint(signingKey.publicKey)}${signingKey.development ? " (the development key)" : ""}`
  );
  if (isOwnManifest(file)) publish({ info });

  return manifestSigned;
};

const signManifest = ({
  info = console.info,
  manifest: file,
  publish = publishCatalog,
  signingKey = loadSigningKey(),
}) => {
  if (!file) fail(`--manifest <manifest.json> is required\n${USAGE}`);

  const path = resolve(file);
  const manifest = checkModelManifest(readJson(path, "The model manifest"));

  writeManifest(path, signed(manifest, signingKey));
  info(
    `Signed ${shown(path)} with key ${keyFingerprint(signingKey.publicKey)}`
  );
  if (isOwnManifest(path)) publish({ info });
};

const OPTIONS = {
  build: [
    "addresses",
    "description",
    "files",
    "id",
    "licence",
    "name",
    "out",
    "publisher",
    "version",
  ],
  catalog: ["dir", "out"],
  list: ["dir", "model", "out"],
  sign: ["manifest"],
};
const FLAGS = {
  list: ["licence-apart", "no-parts", "parts"],
};

const parseArguments = (argv) => {
  const [command, ...rest] = argv;

  if (!Object.hasOwn(OPTIONS, command ?? "")) {
    fail(`unknown command ${JSON.stringify(command ?? "")}\n${USAGE}`);
  }

  const options = {};

  for (let index = 0; index < rest.length; index += 1) {
    const [flag, inline] = rest[index].split(/=(.*)/s);
    const key = flag.replace(/^--/, "");

    if (flag.startsWith("--") && (FLAGS[command] ?? []).includes(key)) {
      if (inline !== undefined) fail(`${flag} takes no value`);
      options[key] = true;
      continue;
    }
    if (!flag.startsWith("--") || !OPTIONS[command].includes(key)) {
      fail(`${command} does not take ${flag}\n${USAGE}`);
    }

    const value = inline ?? rest[(index += 1)];

    if (value === undefined) fail(`${flag} needs a value`);
    options[key] = value;
  }

  return { command, options };
};

const main = async (argv = process.argv.slice(2)) => {
  const { command, options } = parseArguments(argv);

  switch (command) {
    case "list":
      await listModel({
        dir: options.dir,
        licenceApart: options["licence-apart"] === true,
        modelId: options.model,
        out: options.out,
        parts: options["no-parts"] !== true,
        webLlm: await readWebLlm(),
      });
      break;
    case "build":
      await buildModelManifest(options);
      break;
    case "catalog":
      publishCatalog(options);
      break;
    default:
      signManifest(options);
  }
};

module.exports = {
  DEFAULT_PATHS,
  FILES_LIST_NAME,
  buildModelManifest,
  checkModelManifest,
  detectLicence,
  formatSize,
  listModel,
  matchAddresses,
  packIdFor,
  packNameFor,
  parseAddressFile,
  parseArguments,
  publishCatalog,
  readWebLlm,
  signManifest,
  signatureVerifies,
};

if (require.main === module) {
  main().catch((error) => {
    console.error(`model:pack: ${error.message}`);
    process.exitCode = 1;
  });
}
