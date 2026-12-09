const { createHash } = require("crypto");
const {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} = require("fs");
const { homedir } = require("os");
const { join, posix } = require("path");
const { gunzipSync } = require("zlib");

const ROOT = join(__dirname, "..");
const DEFAULT_OUT_DIR = join(ROOT, "sources");
const DEFAULT_UPSTREAM_DIR = join(DEFAULT_OUT_DIR, "upstream");
const DOWNLOAD_HOST = "codeload.github.com";
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 512 * 1024 * 1024;
const MAX_ENTRIES = 100_000;
const MAX_PATH_BYTES = 1024;
const SHA_LINE_START = "SHA-256 of the archive: ";
const ADDRESS_PLACEHOLDER =
  "Autonomi address of the source archive: (to be filled in after upload)";

/**
 * @typedef {{ commit: string, digest: string, file: string, prefix: string, repository?: string, url: string }} Upstream
 * @typedef {{ data: Buffer, mode?: number, path: string, type: "file" | "link" }} Entry
 * @typedef {{ extraFiles: { from: string, to: string }[], name: string, pack: string, readme: () => string, trees: { into: string, upstream: string }[] }} Archive
 */

/** @type {Record<string, Upstream>} */
const UPSTREAM = {
  "blip-buf": {
    commit: "330226d9b55ecbeea644e17b5e0f096a165ca07e",
    digest: "3fc732ee9d96cdedbef86933e28dfb5da5336c0c33862eea1de00b58615a9f3a",
    file: "blip-buf-330226d9b55ecbeea644e17b5e0f096a165ca07e.tar.gz",
    prefix: "blip-buf-330226d9b55ecbeea644e17b5e0f096a165ca07e/",
    repository: "https://github.com/nesbox/blip-buf",
    url: "https://codeload.github.com/nesbox/blip-buf/tar.gz/330226d9b55ecbeea644e17b5e0f096a165ca07e",
  },
  "TIC-80": {
    commit: "be42d6f146cfa520b9b1050feba10cc8c14fb3bd",
    digest: "3d492a450e660a92e88f820f1f39b5e8229da711b1a2a01f3ef18a3190a3ba0b",
    file: "TIC-80-be42d6f146cfa520b9b1050feba10cc8c14fb3bd.tar.gz",
    prefix: "TIC-80-be42d6f146cfa520b9b1050feba10cc8c14fb3bd/",
    repository: "https://github.com/nesbox/TIC-80",
    url: "https://codeload.github.com/nesbox/TIC-80/tar.gz/be42d6f146cfa520b9b1050feba10cc8c14fb3bd",
  },
  "vim.js": {
    commit: "14190cb9ce8bb61d8e67fb90b1e36eb7e779deac",
    digest: "253e8fcca2565d51af7b15f8c6a4d916cdde5ab8a196f53c8c1a556b28b54b11",
    file: "vim.js-14190cb9ce8bb61d8e67fb90b1e36eb7e779deac.tar.gz",
    prefix: "vim.js-14190cb9ce8bb61d8e67fb90b1e36eb7e779deac/",
    repository: "https://github.com/coolwanglu/vim.js",
    url: "https://codeload.github.com/coolwanglu/vim.js/tar.gz/14190cb9ce8bb61d8e67fb90b1e36eb7e779deac",
  },
};

const VIM_TREE = "vim.js-14190cb9ce8bb61d8e67fb90b1e36eb7e779deac/";
const TIC80_TREE = "TIC-80-1.1.2837/";

const vimReadme = () => `Source code of the Vim pack in Autonomi OS
==========================================

This archive is the source code of Autonomi OS's Vim pack (pack id "vim"),
as the pack's SOURCE.txt describes. It holds:

${VIM_TREE}
    vim.js by Lu Wang at commit 14190cb9ce8bb61d8e67fb90b1e36eb7e779deac
    ("suppot node-webkit", 26 January 2015), exactly as GitHub's archive of
    that commit gives it:
      https://github.com/coolwanglu/vim.js/tree/14190cb9ce8bb61d8e67fb90b1e36eb7e779deac
    It is Vim 7.4 with patches 1 to 103 (src/version.c), changed for the
    web by Lu Wang. Its licences: LICENSE (which file is under which
    licence), runtime/doc/uganda.txt (the Vim licence) and LICENSE.gplv2.
    build.sh builds it with Emscripten. The pack's program was built from
    this source with Emscripten's "emterpreter" instead of Asyncify, using
    the options vim.js committed to build.sh on 5 March 2015 (commit
    58414fb7faa8d2ad196ec8ae71f3b6660f00189a):
      -s EMTERPRETIFY=1 -s EMTERPRETIFY_ASYNC=1

autonomi-os/apps/Vim.js/vim.js
    The JavaScript the pack runs, with the compiled program inside: the
    emterpreter build vim.js published on its gh-pages branch, as daedalOS
    (https://github.com/DustinBrett/daedalOS) changed it to run in its
    windows (wrapped in window.VimWrapperModule.init, Module renamed
    VimModule, and later fixes). It is plain JavaScript, its own source
    form. The pack's other file from that build, vim.js.mem (the program's
    starting memory), is byte for byte the gh-pages branch's
    emterpreter/vim.js.mem (SHA-256
    3eaf69d82d60bc2c4e24b82b0ef40465c00ba831262ccd333e29313a974e7c1a); it is
    made by the build, so it is not repeated here.

autonomi-os/packs/vim/
    The pack's own files (manifest.json, index.html, adapter.js) and its
    licence files, as they are in the pack. SOURCE.txt is left out because
    it names this archive's checksum.

This archive was made by scripts/buildSources.js in the Autonomi OS source
code (yarn build:sources), which gives the same bytes every time.
`;

const tic80Readme = () => `Source code of the TIC-80 pack in Autonomi OS
=============================================

This archive is the source code of Autonomi OS's TIC-80 pack (pack id
"tic80"), as the pack's SOURCE.txt describes. It holds:

${TIC80_TREE}
    TIC-80 at tag v1.1.2837 (commit be42d6f146cfa520b9b1050feba10cc8c14fb3bd),
    as GitHub's archive of that commit gives it, in a folder named after the
    tag:
      https://github.com/nesbox/TIC-80/tree/v1.1.2837
    TIC-80's own code is under the MIT License (LICENSE). Its README.md and
    CMakeLists.txt explain the builds; the "html" job in
    .github/workflows/build.yml builds the web version with Emscripten.
    The libraries in vendor/ are git submodules, which GitHub's archives
    leave out; the one under the LGPL is added here (next entry). This gets
    every library:
      git clone --recursive --branch v1.1.2837 https://github.com/nesbox/TIC-80
    The commit of every library is in
    autonomi-os/packs/tic80/THIRD_PARTY_NOTICES.txt.

${TIC80_TREE}vendor/blip-buf/
    blip_buf and wave_writer by Shay Green, under the GNU Lesser General
    Public License, version 2.1 or later (license.txt), as TIC-80 uses
    them: the submodule at commit 330226d9b55ecbeea644e17b5e0f096a165ca07e,
    in the folder TIC-80's .gitmodules gives it:
      https://github.com/nesbox/blip-buf/tree/330226d9b55ecbeea644e17b5e0f096a165ca07e
    The LGPL lets you change them and build TIC-80 again with your copy.

autonomi-os/packs/tic80/
    The pack's own files (manifest.json, index.html, adapter.js) and its
    licence files, as they are in the pack. SOURCE.txt is left out because
    it names this archive's checksum.

This archive was made by scripts/buildSources.js in the Autonomi OS source
code (yarn build:sources), which gives the same bytes every time.
`;

/** @type {Archive[]} */
const ARCHIVES = [
  {
    extraFiles: [
      { from: "apps/Vim.js/vim.js", to: "autonomi-os/apps/Vim.js/vim.js" },
    ],
    name: "vim-source.zip",
    pack: "vim",
    readme: vimReadme,
    trees: [{ into: VIM_TREE, upstream: "vim.js" }],
  },
  {
    extraFiles: [],
    name: "tic80-source.zip",
    pack: "tic80",
    readme: tic80Readme,
    trees: [
      { into: TIC80_TREE, upstream: "TIC-80" },
      { into: `${TIC80_TREE}vendor/blip-buf/`, upstream: "blip-buf" },
    ],
  },
];

const fail = (message) => {
  throw new Error(message);
};

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));


const UTF8 = new TextDecoder("utf-8", { fatal: true });

const text = (bytes) => {
  const end = bytes.indexOf(0);

  return UTF8.decode(end === -1 ? bytes : bytes.subarray(0, end));
};

const octal = (bytes, what) => {
  const value = text(bytes).trim();

  if (!/^[0-7]*$/.test(value)) fail(`the tar ${what} field is not a number`);

  return value === "" ? 0 : Number.parseInt(value, 8);
};

const isZeroBlock = (block) => block.every((byte) => byte === 0);

const checkHeaderSum = (block) => {
  let sum = 0;

  for (let i = 0; i < 512; i += 1) {
    sum += i >= 148 && i < 156 ? 32 : block[i];
  }
  if (sum !== octal(block.subarray(148, 156), "checksum")) {
    fail("a tar header's checksum is wrong");
  }
};

const paxRecords = (bytes) => {
  const records = {};
  let at = 0;

  while (at < bytes.length) {
    const space = bytes.indexOf(0x20, at);
    const length = Number(text(bytes.subarray(at, space)));

    if (
      space === -1 ||
      !Number.isInteger(length) ||
      length <= space - at + 1 ||
      at + length > bytes.length ||
      bytes[at + length - 1] !== 0x0a
    ) {
      fail("a pax header is malformed");
    }

    const record = UTF8.decode(bytes.subarray(space + 1, at + length - 1));
    const equals = record.indexOf("=");

    if (equals <= 0) fail("a pax header is malformed");
    records[record.slice(0, equals)] = record.slice(equals + 1);
    at += length;
  }

  return records;
};

const checkRelativePath = (path, what) => {
  if (
    path === "" ||
    Buffer.byteLength(path) > MAX_PATH_BYTES ||
    path.startsWith("/") ||
    /[\\\u0000-\u001f\u007f]/.test(path) ||
    path.split("/").some((part) => part === "" || part === "." || part === "..")
  ) {
    fail(`${what} has a path this script does not accept`);
  }

  return path;
};

const checkLinkTarget = (path, target) => {
  if (
    target === "" ||
    Buffer.byteLength(target) > MAX_PATH_BYTES ||
    target.startsWith("/") ||
    /[\\\u0000-\u001f\u007f]/.test(target)
  ) {
    fail(`the link ${path} has a target this script does not accept`);
  }

  const resolved = posix.normalize(posix.join(posix.dirname(path), target));

  if (resolved === ".." || resolved.startsWith("../") || resolved === ".") {
    fail(`the link ${path} points outside its tree`);
  }
};

/**
 * @param {Buffer} gz
 * @param {{ commit?: string, prefix: string }} where
 * @returns {Entry[]}
 */
const readTarGz = (gz, { commit, prefix }) => {
  const tar = gunzipSync(gz, { maxOutputLength: MAX_UNPACKED_BYTES + 1 });

  if (tar.length > MAX_UNPACKED_BYTES) fail("the archive is too large");

  const entries = [];
  const seen = new Set();
  let at = 0;
  let pending = {};
  let comment;
  let total = 0;

  while (at + 512 <= tar.length) {
    const block = tar.subarray(at, at + 512);

    if (isZeroBlock(block)) break;
    checkHeaderSum(block);

    const magic = text(block.subarray(257, 263));

    if (magic !== "ustar" && magic !== "ustar ") fail("not a ustar archive");
    if (block[124] & 0x80) fail("a tar entry is too large");

    const size = octal(block.subarray(124, 136), "size");
    const type = String.fromCharCode(block[156] || 0x30);
    const dataStart = at + 512;
    const dataEnd = dataStart + (pending.size ?? size);

    if (dataEnd > tar.length) fail("the archive ends inside an entry");

    const data = tar.subarray(dataStart, dataEnd);

    at = dataStart + Math.ceil((dataEnd - dataStart) / 512) * 512;

    if (type === "g") {
      const records = paxRecords(data);

      if (records.comment !== undefined) comment = records.comment;
      continue;
    }
    if (type === "x") {
      const records = paxRecords(data);

      pending = {
        ...pending,
        ...(records.path !== undefined ? { path: records.path } : {}),
        ...(records.linkpath !== undefined
          ? { linkpath: records.linkpath }
          : {}),
        ...(records.size !== undefined
          ? {
              size: /^\d+$/.test(records.size)
                ? Number(records.size)
                : fail("a pax size is not a number"),
            }
          : {}),
      };
      continue;
    }
    if (type === "L" || type === "K") {
      pending = {
        ...pending,
        [type === "L" ? "path" : "linkpath"]: text(data),
      };
      continue;
    }

    const ustarPrefix = magic === "ustar" ? text(block.subarray(345, 500)) : "";
    const headerName = text(block.subarray(0, 100));
    const name =
      pending.path ??
      (ustarPrefix ? `${ustarPrefix}/${headerName}` : headerName);
    const linkpath = pending.linkpath ?? text(block.subarray(157, 257));

    pending = {};
    if (entries.length >= MAX_ENTRIES) fail("the archive has too many entries");
    if (name === prefix || name === prefix.slice(0, -1)) {
      if (type !== "5") fail("the archive's top folder is not a folder");
      continue;
    }
    if (!name.startsWith(prefix)) {
      fail(`an entry is outside the folder ${prefix}`);
    }

    const path = checkRelativePath(
      name.slice(prefix.length).replace(/\/$/, ""),
      "an entry"
    );

    if (type === "5") continue;
    if (seen.has(path)) fail(`${path} is in the archive twice`);
    seen.add(path);

    if (type === "0") {
      const mode = octal(block.subarray(100, 108), "mode");

      total += data.length;
      if (total > MAX_UNPACKED_BYTES) fail("the archive is too large");
      entries.push({
        data: Buffer.from(data),
        mode: mode & 0o111 ? 0o755 : 0o644,
        path,
        type: "file",
      });
    } else if (type === "2") {
      checkLinkTarget(path, linkpath);
      entries.push({ data: Buffer.from(linkpath), path, type: "link" });
    } else {
      fail(`${path} is a kind of tar entry this script does not accept`);
    }
  }

  if (commit !== undefined && comment !== commit) {
    fail(`the archive is not of commit ${commit}`);
  }

  return entries;
};

/**
 * @param {Entry[]} entries
 * @returns {string}
 */
const contentDigest = (entries) =>
  sha256(
    [...entries]
      .sort((a, b) => byBytes(a.path, b.path))
      .map(
        ({ data, mode, path, type }) =>
          `${type} ${type === "link" ? "777" : mode.toString(8)} ${sha256(data)} ${path}\n`
      )
      .join("")
  );


const MIN_MATCH = 3;
const MAX_MATCH = 258;
const WINDOW = 32_768;
const HASH_BITS = 15;
const MAX_CHAIN = 48;
const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
  83, 99, 115, 131, 163, 195, 227, 258,
];
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5,
  5, 5, 0,
];
const DISTANCE_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769,
  1025, 1537, 2049, 3073, 4097, 6145, 8193, 12_289, 16_385, 24_577,
];
const DISTANCE_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11,
  11, 12, 12, 13, 13,
];

const reverseBits = (code, length) => {
  let reversed = 0;

  for (let i = 0; i < length; i += 1) {
    reversed = (reversed << 1) | ((code >> i) & 1);
  }

  return reversed;
};

const FIXED_CODES = Array.from({ length: 288 }, (_, symbol) => {
  if (symbol < 144) return [reverseBits(0x30 + symbol, 8), 8];
  if (symbol < 256) return [reverseBits(0x190 + symbol - 144, 9), 9];
  if (symbol < 280) return [reverseBits(symbol - 256, 7), 7];

  return [reverseBits(0xc0 + symbol - 280, 8), 8];
});
const DISTANCE_CODES = Array.from({ length: 30 }, (_, code) =>
  reverseBits(code, 5)
);
const LENGTH_CODE = new Uint8Array(MAX_MATCH + 1);
const DISTANCE_CODE = new Uint8Array(WINDOW + 1);

LENGTH_BASE.forEach((base, code) => {
  for (
    let length = base;
    length < base + (1 << LENGTH_EXTRA[code]);
    length += 1
  ) {
    if (length <= MAX_MATCH) LENGTH_CODE[length] = code;
  }
});
DISTANCE_BASE.forEach((base, code) => {
  for (
    let distance = base;
    distance < base + (1 << DISTANCE_EXTRA[code]);
    distance += 1
  ) {
    if (distance <= WINDOW) DISTANCE_CODE[distance] = code;
  }
});

const deflateRaw = (input) => {
  const out = Buffer.alloc(Math.ceil((input.length * 9) / 8) + 16);
  let outAt = 0;
  let bits = 0;
  let bitCount = 0;
  const put = (value, count) => {
    bits |= value << bitCount;
    bitCount += count;
    while (bitCount >= 8) {
      out[outAt] = bits & 0xff;
      outAt += 1;
      bits >>>= 8;
      bitCount -= 8;
    }
  };
  const putSymbol = (symbol) =>
    put(FIXED_CODES[symbol][0], FIXED_CODES[symbol][1]);
  const head = new Int32Array(1 << HASH_BITS).fill(-1);
  const previous = new Int32Array(WINDOW).fill(-1);
  const hashAt = (at) =>
    Math.imul(
      (input[at] << 16) | (input[at + 1] << 8) | input[at + 2],
      0x9e37_79b1
    ) >>>
    (32 - HASH_BITS);
  const insert = (at) => {
    const hash = hashAt(at);

    previous[at & (WINDOW - 1)] = head[hash];
    head[hash] = at;
  };

  put(1, 1);
  put(1, 2);

  let at = 0;

  while (at < input.length) {
    let bestLength = 0;
    let bestDistance = 0;

    if (at + MIN_MATCH <= input.length) {
      const limit = Math.min(MAX_MATCH, input.length - at);
      let candidate = head[hashAt(at)];
      let chain = MAX_CHAIN;

      while (candidate >= 0 && at - candidate <= WINDOW && chain > 0) {
        chain -= 1;
        if (input[candidate + bestLength] === input[at + bestLength]) {
          let length = 0;

          while (
            length < limit &&
            input[candidate + length] === input[at + length]
          ) {
            length += 1;
          }
          if (length > bestLength) {
            bestLength = length;
            bestDistance = at - candidate;
            if (length === limit) break;
          }
        }

        const next = previous[candidate & (WINDOW - 1)];

        if (next >= candidate) break;
        candidate = next;
      }
      insert(at);
    }

    if (bestLength >= MIN_MATCH) {
      const lengthCode = LENGTH_CODE[bestLength];
      const distanceCode = DISTANCE_CODE[bestDistance];

      putSymbol(257 + lengthCode);
      put(bestLength - LENGTH_BASE[lengthCode], LENGTH_EXTRA[lengthCode]);
      put(DISTANCE_CODES[distanceCode], 5);
      put(
        bestDistance - DISTANCE_BASE[distanceCode],
        DISTANCE_EXTRA[distanceCode]
      );
      for (
        let next = at + 1;
        next < at + bestLength && next + MIN_MATCH <= input.length;
        next += 1
      ) {
        insert(next);
      }
      at += bestLength;
    } else {
      putSymbol(input[at]);
      at += 1;
    }
  }

  putSymbol(256);
  if (bitCount > 0) {
    out[outAt] = bits & 0xff;
    outAt += 1;
  }

  return out.subarray(0, outAt);
};


const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;

  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb8_8320 ^ (c >>> 1) : c >>> 1;

  return c >>> 0;
});

const crc32 = (bytes) => {
  let crc = 0xffff_ffff;

  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);

  return (crc ^ 0xffff_ffff) >>> 0;
};

const DOS_TIME = 0;
const DOS_DATE = (1 << 5) | 1;

/**
 * @param {Entry[]} entries
 * @returns {Buffer}
 */
const zipEntries = (entries) => {
  const sorted = [...entries].sort((a, b) => byBytes(a.path, b.path));
  const locals = [];
  const centrals = [];
  let offset = 0;

  if (sorted.length > 0xffff) fail("too many files for a zip without zip64");
  sorted.forEach(({ data, mode, path, type }, index) => {
    if (index > 0 && sorted[index - 1].path === path)
      fail(`${path} is listed twice`);

    const name = Buffer.from(checkRelativePath(path, "a zip entry"));
    const deflated = deflateRaw(data);
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const crc = crc32(data);
    const flags = name.some((byte) => byte >= 0x80) ? 0x0800 : 0;
    const method = stored ? 0 : 8;
    const version = stored ? 10 : 20;
    const unixMode = type === "link" ? 0o120_777 : 0o100_000 | mode;
    const local = Buffer.alloc(30);

    local.writeUInt32LE(0x0403_4b50, 0);
    local.writeUInt16LE(version, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);

    central.writeUInt32LE(0x0201_4b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(version, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((unixMode << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
    if (offset > 0xffff_ffff)
      fail("the archive is too large for a zip without zip64");
  });

  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);

  end.writeUInt32LE(0x0605_4b50, 0);
  end.writeUInt16LE(sorted.length, 8);
  end.writeUInt16LE(sorted.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, directory, end]);
};


const readUpstream = (definition, upstreamDir) => {
  const file = join(upstreamDir, definition.file);

  if (!existsSync(file)) fail(`${definition.file} is not in ${upstreamDir}`);

  const entries = readTarGz(readFileSync(file), definition);

  if (contentDigest(entries) !== definition.digest) {
    fail(
      `${definition.file} does not hold what this script expects (content digest differs); delete it to download it again`
    );
  }

  return entries;
};

const packFiles = (root, pack) => {
  const folder = join(root, "packs", pack);

  return readdirSync(folder)
    .filter((name) => name !== "SOURCE.txt")
    .sort(byBytes)
    .map((name) => {
      const stat = lstatSync(join(folder, name));

      if (!stat.isFile()) fail(`packs/${pack}/${name} is not a plain file`);

      return {
        data: readFileSync(join(folder, name)),
        mode: 0o644,
        path: `autonomi-os/packs/${pack}/${name}`,
        type: "file",
      };
    });
};

const MACHINE_TEXT = [homedir(), ".cargo/registry/src/"];

const machinePathIn = (entries) => {
  for (const { data, path } of entries) {
    const text = data.toString("latin1");
    const found = MACHINE_TEXT.find((marker) => text.includes(marker));

    if (found) return `${path} holds "${found}"`;
  }

  return undefined;
};

const buildArchive = (
  archive,
  { root = ROOT, upstream = UPSTREAM, upstreamDir = DEFAULT_UPSTREAM_DIR } = {}
) => {
  const entries = [
    {
      data: Buffer.from(archive.readme()),
      mode: 0o644,
      path: "README.txt",
      type: "file",
    },
    ...archive.trees.flatMap(({ into, upstream: id }) =>
      readUpstream(upstream[id], upstreamDir).map((entry) => ({
        ...entry,
        path: `${into}${entry.path}`,
      }))
    ),
    ...archive.extraFiles.map(({ from, to }) => {
      const file = join(root, from);

      if (!existsSync(file) || !lstatSync(file).isFile())
        fail(`${from} is missing`);

      return { data: readFileSync(file), mode: 0o644, path: to, type: "file" };
    }),
    ...packFiles(root, archive.pack),
  ];
  const machinePath = machinePathIn(entries);

  if (machinePath)
    fail(`${archive.name}: ${machinePath}; a path of this machine never ships`);

  const zip = zipEntries(entries);

  return {
    name: archive.name,
    paths: entries.map(({ path }) => path).sort(byBytes),
    sha256: sha256(zip),
    zip,
  };
};

const sourceTxtPath = (root, pack) => join(root, "packs", pack, "SOURCE.txt");

const readSourceTxt = (file, archiveName) => {
  const raw = readFileSync(file, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(eol);
  const archiveIndex = lines.indexOf(`Archive: ${archiveName}`);
  const shaIndex = archiveIndex + 1;

  if (archiveIndex === -1) fail(`${file} does not name ${archiveName}`);
  if (!(lines[shaIndex] || "").startsWith(SHA_LINE_START)) {
    fail(
      `${file}: the line after "Archive: ${archiveName}" must start "${SHA_LINE_START}"`
    );
  }

  const addressLine = lines[shaIndex + 1] || "";

  if (
    addressLine !== ADDRESS_PLACEHOLDER &&
    !/^Autonomi address of the source archive: [0-9a-f]{64}$/.test(addressLine)
  ) {
    fail(
      `${file}: the line after the checksum must give the archive's Autonomi address or its placeholder`
    );
  }

  return {
    eol,
    lines,
    sha: lines[shaIndex].slice(SHA_LINE_START.length),
    shaIndex,
  };
};

const writeSourceSha = (file, archiveName, sha) => {
  const {
    eol,
    lines,
    sha: current,
    shaIndex,
  } = readSourceTxt(file, archiveName);

  if (!/^[0-9a-f]{64}$/.test(sha)) fail("not a SHA-256");
  if (current === sha) return false;
  lines[shaIndex] = `${SHA_LINE_START}${sha}`;
  writeFileSync(file, lines.join(eol));

  return true;
};

const download = async (definition, upstreamDir) => {
  const url = new URL(definition.url);

  if (url.protocol !== "https:" || url.hostname !== DOWNLOAD_HOST) {
    fail(`${definition.url} is not a ${DOWNLOAD_HOST} address`);
  }

  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(300_000),
  });

  if (!response.ok) fail(`${definition.url} answered ${response.status}`);

  const chunks = [];
  let size = 0;

  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_DOWNLOAD_BYTES) fail(`${definition.url} is too large`);
    chunks.push(chunk);
  }

  const bytes = Buffer.concat(chunks);

  if (contentDigest(readTarGz(bytes, definition)) !== definition.digest) {
    fail(
      `${definition.url} does not hold what this script expects (content digest differs)`
    );
  }
  mkdirSync(upstreamDir, { recursive: true });
  writeFileSync(join(upstreamDir, `${definition.file}.part`), bytes);
  renameSync(
    join(upstreamDir, `${definition.file}.part`),
    join(upstreamDir, definition.file)
  );

  return sha256(bytes);
};

const buildSources = async ({
  archives = ARCHIVES,
  check = false,
  log = console.info,
  offline = false,
  outDir = DEFAULT_OUT_DIR,
  root = ROOT,
  upstream = UPSTREAM,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) => {
  const needed = [
    ...new Set(
      archives.flatMap(({ trees }) => trees.map((tree) => tree.upstream))
    ),
  ];

  for (const id of needed.sort(byBytes)) {
    const definition = upstream[id];

    if (!existsSync(join(upstreamDir, definition.file))) {
      if (offline || check)
        fail(
          `${definition.file} is missing from ${upstreamDir} and downloading is off`
        );
      log(`[sources] downloading ${definition.url}`);
      log(
        `[sources] ${definition.file}: sha256 ${await download(definition, upstreamDir)}`
      );
    }
  }

  const results = [];

  for (const archive of archives) {
    const {
      name,
      sha256: sum,
      zip,
    } = buildArchive(archive, { root, upstream, upstreamDir });
    const sourceTxt = sourceTxtPath(root, archive.pack);
    const { sha } = readSourceTxt(sourceTxt, name);

    if (!check) {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, `${name}.part`), zip);
      renameSync(join(outDir, `${name}.part`), join(outDir, name));
    }

    const changed = sha !== sum;

    if (!check && changed) writeSourceSha(sourceTxt, name, sum);
    results.push({ changed, name, sha256: sum, size: zip.length, sourceTxt });
  }

  return results;
};

module.exports = {
  ADDRESS_PLACEHOLDER,
  ARCHIVES,
  UPSTREAM,
  buildArchive,
  buildSources,
  contentDigest,
  crc32,
  deflateRaw,
  readSourceTxt,
  readTarGz,
  writeSourceSha,
  zipEntries,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const offline = args.includes("--offline");

  if (args.length > 1 || (args.length === 1 && !check && !offline)) {
    console.error(
      "[sources] usage: node scripts/buildSources.js [--offline | --check]"
    );
    process.exitCode = 1;
  } else {
    buildSources({ check, offline })
      .then((results) => {
        for (const { changed, name, sha256: sum, size, sourceTxt } of results) {
          const where = sourceTxt.slice(ROOT.length + 1);

          if (check) {
            console.info(
              `[sources] ${name}: sha256 ${sum}${changed ? `, but ${where} names another` : `, as ${where} says`}`
            );
          } else {
            console.info(
              `[sources] sources/${name}: ${size} bytes, sha256 ${sum}${changed ? ` (written into ${where})` : ""}`
            );
          }
        }
        if (check && results.some(({ changed }) => changed))
          process.exitCode = 1;
      })
      .catch((error) => {
        console.error(`[sources] ${error.message}`);
        process.exitCode = 1;
      });
  }
}
