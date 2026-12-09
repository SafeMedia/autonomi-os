/* eslint-disable no-bitwise */
import { basename } from "path";


export const ANT_EXTENSION = ".ant";
export const ANT_MAGIC: readonly number[] = [0xc1, 0x41, 0x4e, 0x54];
export const ANT_FORMAT_VERSION = 1;
export const ANT_HEADER_LENGTH = ANT_MAGIC.length + 1;
export const MAX_MANIFEST_BYTES = 64 * 1024 * 1024;
export const MAX_MANIFEST_ENTRIES = 100_000;
export const CHUNK_RECORD_LENGTH = 68;
export const MAX_PATH_COMPONENT_BYTES = 255;
export const MAX_PATH_BYTES = 1024;

const ADDRESS_LENGTH = 32;
const TORRENT_V1_LENGTH = 20;
const TORRENT_V2_LENGTH = 32;
const MAX_DEPTH = 16;
const ADDRESS_PATTERN = /^[\da-f]{64}$/i;
const FORBIDDEN_CHARACTERS = new Set(["<", ">", ":", '"', "|", "?", "*", "\\"]);
const RESERVED_NAMES = new Set([
  "AUX",
  "CON",
  "CONIN$",
  "CONOUT$",
  "NUL",
  "PRN",
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, "¹", "²", "³"].flatMap((port) => [
    `COM${port}`,
    `LPT${port}`,
  ]),
]);
const REPLACEMENT = "_";

export type AntSource =
  | { address: string; kind: "public" }
  | { child?: bigint | number; chunks: Uint8Array; kind: "embedded" };

export type AntDataMap = Extract<AntSource, { kind: "embedded" }>;

export type AntEntry = {
  path?: string;
  size?: bigint | number;
  source: AntSource;
};

export type AntTorrent = { infoHashV1?: Uint8Array; infoHashV2?: Uint8Array };

export type AntManifest = {
  entries: AntEntry[];
  name?: string;
  torrent?: AntTorrent;
};

export type AntManifestErrorReason =
  "header" | "invalid" | "too-large" | "too-many-entries" | "version";

export const ANT_MANIFEST_ERROR_NAME = "AntManifestError";

const manifestError = (
  reason: AntManifestErrorReason,
  message: string
): Error & { reason: AntManifestErrorReason } =>
  Object.assign(new Error(message), { name: ANT_MANIFEST_ERROR_NAME, reason });

export const isAntManifestError = (
  error: unknown
): error is Error & { reason: AntManifestErrorReason } =>
  error instanceof Error && error.name === ANT_MANIFEST_ERROR_NAME;

const invalid = (message: string): never => {
  throw manifestError("invalid", message);
};

const utf8Length = (text: string): number => Buffer.byteLength(text, "utf8");

const toHex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");


const isControl = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0;

  return code < 0x20 || code === 0x7f;
};

const isForbidden = (character: string): boolean =>
  isControl(character) ||
  character === "/" ||
  FORBIDDEN_CHARACTERS.has(character);

const asciiUpper = (text: string): string =>
  text.replace(/[a-z]/g, (letter) => letter.toUpperCase());

const isReservedName = (component: string): boolean => {
  const [stem] = component.split(".");

  return RESERVED_NAMES.has(asciiUpper(stem.replace(/ +$/, "")));
};

export const antComponentProblem = (component: string): string | undefined => {
  if (!component) return "a name cannot be empty";
  if (utf8Length(component) > MAX_PATH_COMPONENT_BYTES) {
    return `a name is longer than ${MAX_PATH_COMPONENT_BYTES} bytes`;
  }
  if (component === "." || component === "..") {
    return `"${component}" is not a name`;
  }

  const forbidden = [...component].find(isForbidden);

  if (forbidden !== undefined) {
    return isControl(forbidden)
      ? "a name cannot hold control characters"
      : `a name cannot hold ${forbidden}`;
  }
  if (component.endsWith(" ") || component.endsWith(".")) {
    return "a name cannot end with a space or a dot";
  }
  if (isReservedName(component)) {
    return `${component} is a name Windows keeps for a device`;
  }

  return undefined;
};

const SLASH = 0x2f;
const SPACE = 0x20;
const DOT = 0x2e;
const FORBIDDEN_ASCII = new Uint8Array(0x80);

FORBIDDEN_ASCII.fill(1, 0, 0x20);
FORBIDDEN_ASCII[0x7f] = 1;
FORBIDDEN_CHARACTERS.forEach((character) => {
  FORBIDDEN_ASCII[character.codePointAt(0) ?? 0] = 1;
});
const RESERVED_MIN_LENGTH = 3;
const RESERVED_MAX_LENGTH = 7;
const RESERVED_BY_LENGTH = new Map<number, string[]>();

RESERVED_NAMES.forEach((name) =>
  RESERVED_BY_LENGTH.set(name.length, [
    ...(RESERVED_BY_LENGTH.get(name.length) ?? []),
    name,
  ])
);

const asciiUpperCode = (code: number): number =>
  code >= 0x61 && code <= 0x7a ? code - 0x20 : code;

const isReservedStem = (path: string, start: number, end: number): boolean =>
  (RESERVED_BY_LENGTH.get(end - start) ?? []).some((name) => {
    for (let index = 0; index < name.length; index += 1) {
      if (
        asciiUpperCode(path.codePointAt(start + index) ?? 0) !==
        name.codePointAt(index)
      ) {
        return false;
      }
    }

    return true;
  });

const componentKeepsRules = (
  path: string,
  start: number,
  end: number,
  firstDot: number,
  bytes: number
): boolean => {
  if (end === start || bytes > MAX_PATH_COMPONENT_BYTES) return false;

  const last = path.codePointAt(end - 1);

  if (last === SPACE || last === DOT) return false;

  let stemEnd = firstDot === -1 ? end : firstDot;

  while (stemEnd > start && path.codePointAt(stemEnd - 1) === SPACE) {
    stemEnd -= 1;
  }

  return (
    stemEnd - start < RESERVED_MIN_LENGTH ||
    stemEnd - start > RESERVED_MAX_LENGTH ||
    !isReservedStem(path, start, stemEnd)
  );
};

export const keepsAntPathRules = (path: string): boolean => {
  const { length } = path;
  let extraBytes = 0;
  let start = 0;
  let componentBytes = 0;
  let firstDot = -1;

  for (let index = 0; index < length; index += 1) {
    const code = path.codePointAt(index) ?? 0;

    if (code === SLASH) {
      if (!componentKeepsRules(path, start, index, firstDot, componentBytes)) {
        return false;
      }

      start = index + 1;
      componentBytes = 0;
      firstDot = -1;
    } else if (code < 0x80) {
      if (FORBIDDEN_ASCII[code]) return false;
      if (code === DOT && firstDot === -1) firstDot = index;

      componentBytes += 1;
    } else {
      let width = code < 0x800 ? 2 : 3;

      if (code > 0xffff) {
        width = 4;
        index += 1;
      }

      componentBytes += width;
      extraBytes += width === 4 ? 2 : width - 1;
    }
  }

  return (
    length > 0 &&
    componentKeepsRules(path, start, length, firstDot, componentBytes) &&
    length + extraBytes <= MAX_PATH_BYTES
  );
};

export const antPathProblem = (path: string): string | undefined => {
  if (!path) return "a path cannot be empty";
  if (utf8Length(path) > MAX_PATH_BYTES) {
    return `a path is longer than ${MAX_PATH_BYTES} bytes`;
  }
  if (path.startsWith("/")) return "a path cannot start with /";

  for (const component of path.split("/")) {
    const problem = antComponentProblem(component);

    if (problem) return problem;
  }

  return undefined;
};

export const portableAntName = (name: string): string | undefined => {
  const kept: string[] = [];
  let bytes = 0;

  for (const character of name) {
    const repaired = isForbidden(character) ? REPLACEMENT : character;
    const width = utf8Length(repaired);

    if (bytes + width > MAX_PATH_COMPONENT_BYTES) break;

    kept.push(repaired);
    bytes += width;
  }

  const trimmed = kept.join("").replace(/[ .]+$/, "");

  if (!trimmed) return undefined;

  const candidate = isReservedName(trimmed)
    ? `${REPLACEMENT}${trimmed}`
    : trimmed;

  return antComponentProblem(candidate) ? undefined : candidate;
};

const foldName = (name: string): string =>
  name.normalize("NFC").toUpperCase().toLowerCase().normalize("NFC");

const addressOf = (address: string): string => {
  if (!ADDRESS_PATTERN.test(address)) {
    invalid("an address must be 64 hex digits");
  }

  return address.toLowerCase();
};

const effectiveName = ({ path, source }: AntEntry): string | undefined =>
  path ?? (source.kind === "public" ? addressOf(source.address) : undefined);

const { imul } = Math;

const hashStep = (hash: number, base: number, code: number): number =>
  imul(hash ^ code, base);

const checkCollisions = (names: string[]): void => {
  const keys = names.map(foldName);
  const base = Math.trunc(Math.random() * 0x3fff_ffff) * 2 + 3;
  const byHash = new Map<number, number[]>();
  const lengths = new Uint8Array(
    keys.reduce((longest, key) => Math.max(longest, key.length), 0) + 1
  );
  const order = keys
    .map((_, index) => index)
    .sort((a, b) => keys[a].length - keys[b].length);

  for (const index of order) {
    const key = keys[index];
    let hash = 0;

    for (let at = 0; at < key.length; at += 1) {
      const code = key.codePointAt(at) ?? 0;

      if (
        code === SLASH &&
        lengths[at] &&
        byHash
          .get(hash)
          ?.some(
            (other) => keys[other].length === at && key.startsWith(keys[other])
          )
      ) {
        invalid(`${key.slice(0, at)} is a file and a folder`);
      }

      hash = hashStep(hash, base, code);
    }

    const sameHash = byHash.get(hash);

    if (sameHash?.some((other) => keys[other] === key)) {
      invalid(`two entries are named ${names[index]}`);
    }

    if (sameHash) sameHash.push(index);
    else byHash.set(hash, [index]);
    lengths[key.length] = 1;
  }
};

const isCount = (value: unknown): value is bigint | number =>
  (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) ||
  (typeof value === "bigint" && value >= 0n && value < 2n ** 64n);

const checkDataMap = ({ child, chunks }: AntDataMap): void => {
  if (
    chunks.length < CHUNK_RECORD_LENGTH ||
    chunks.length % CHUNK_RECORD_LENGTH !== 0
  ) {
    invalid("a DataMap's chunks are one or more 68-byte records");
  }
  if (child !== undefined && !isCount(child)) {
    invalid("a DataMap's level is a whole number");
  }
};

const validate = (manifest: AntManifest): void => {
  const { entries, name, torrent } = manifest;

  if (entries.length > MAX_MANIFEST_ENTRIES) {
    throw manifestError(
      "too-many-entries",
      `a manifest holds at most ${MAX_MANIFEST_ENTRIES} entries`
    );
  }
  if (name !== undefined) {
    const problem = antComponentProblem(name);

    if (problem) invalid(`its name breaks the portable rules: ${problem}`);
  }
  if (torrent) {
    const { infoHashV1, infoHashV2 } = torrent;

    if (!infoHashV1 && !infoHashV2) {
      invalid("a torrent reference needs an info hash");
    }
    if (infoHashV1 && infoHashV1.length !== TORRENT_V1_LENGTH) {
      invalid("a v1 info hash is 20 bytes");
    }
    if (infoHashV2 && infoHashV2.length !== TORRENT_V2_LENGTH) {
      invalid("a v2 info hash is 32 bytes");
    }
  }

  const names: string[] = [];

  for (const entry of entries) {
    const { path, size, source } = entry;

    if (path !== undefined && !keepsAntPathRules(path)) {
      const problem = antPathProblem(path);

      if (problem) invalid(`${path} breaks the portable rules: ${problem}`);
    }
    if (size !== undefined && !isCount(size)) {
      invalid("a size is a whole number of bytes");
    }
    if (source.kind === "embedded") checkDataMap(source);

    const effective = effectiveName(entry);

    if (effective !== undefined) names.push(effective);
  }

  checkCollisions(names);
};


type Cursor = { bytes: Uint8Array; offset: number };

type Head =
  | { kind: "array" | "bin" | "map" | "str"; size: number }
  | { kind: "nil" }
  | { kind: "other"; size: number }
  | { kind: "uint"; value: bigint | number };

const remaining = (cursor: Cursor): number =>
  cursor.bytes.length - cursor.offset;

const take = (cursor: Cursor, length: number): Uint8Array => {
  if (length > remaining(cursor)) invalid("the manifest ends early");

  const start = cursor.offset;

  // eslint-disable-next-line no-param-reassign -- the cursor moves on as it reads
  cursor.offset += length;

  return cursor.bytes.subarray(start, cursor.offset);
};

const NUMBER_WIDTH = 6;

const readNumber = (cursor: Cursor, width: number): bigint | number => {
  const bytes = take(cursor, width);

  if (width <= NUMBER_WIDTH) {
    return bytes.reduce((total, byte) => total * 256 + byte, 0);
  }

  const value = [...bytes].reduce(
    (total, byte) => (total << 8n) | BigInt(byte),
    0n
  );

  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value;
};

const readLength = (cursor: Cursor, width: number): number =>
  Number(readNumber(cursor, width));

const readHead = (cursor: Cursor, depth: number): Head => {
  if (depth > MAX_DEPTH) invalid("the manifest nests too deeply");

  const [marker] = take(cursor, 1);

  if (marker <= 0x7f) return { kind: "uint", value: marker };
  if (marker <= 0x8f) return { kind: "map", size: marker & 0x0f };
  if (marker <= 0x9f) return { kind: "array", size: marker & 0x0f };
  if (marker <= 0xbf) return { kind: "str", size: marker & 0x1f };
  if (marker >= 0xe0) return { kind: "other", size: 0 };

  switch (marker) {
    case 0xc0:
      return { kind: "nil" };
    case 0xc2:
    case 0xc3:
      return { kind: "other", size: 0 };
    case 0xc4:
      return { kind: "bin", size: readLength(cursor, 1) };
    case 0xc5:
      return { kind: "bin", size: readLength(cursor, 2) };
    case 0xc6:
      return { kind: "bin", size: readLength(cursor, 4) };
    case 0xc7:
      return { kind: "other", size: readLength(cursor, 1) + 1 };
    case 0xc8:
      return { kind: "other", size: readLength(cursor, 2) + 1 };
    case 0xc9:
      return { kind: "other", size: readLength(cursor, 4) + 1 };
    case 0xca:
    case 0xd2:
      return { kind: "other", size: 4 };
    case 0xcb:
    case 0xd3:
      return { kind: "other", size: 8 };
    case 0xcc:
      return { kind: "uint", value: readNumber(cursor, 1) };
    case 0xcd:
      return { kind: "uint", value: readNumber(cursor, 2) };
    case 0xce:
      return { kind: "uint", value: readNumber(cursor, 4) };
    case 0xcf:
      return { kind: "uint", value: readNumber(cursor, 8) };
    case 0xd0:
      return { kind: "other", size: 1 };
    case 0xd1:
      return { kind: "other", size: 2 };
    case 0xd4:
    case 0xd5:
    case 0xd6:
    case 0xd7:
    case 0xd8:
      return { kind: "other", size: 1 + 2 ** (marker - 0xd4) };
    case 0xd9:
      return { kind: "str", size: readLength(cursor, 1) };
    case 0xda:
      return { kind: "str", size: readLength(cursor, 2) };
    case 0xdb:
      return { kind: "str", size: readLength(cursor, 4) };
    case 0xdc:
      return { kind: "array", size: readLength(cursor, 2) };
    case 0xdd:
      return { kind: "array", size: readLength(cursor, 4) };
    case 0xde:
      return { kind: "map", size: readLength(cursor, 2) };
    case 0xdf:
      return { kind: "map", size: readLength(cursor, 4) };
    default:
      return invalid(
        "the manifest holds the marker 0xc1, which msgpack never uses"
      );
  }
};

const skipValue = (
  cursor: Cursor,
  depth: number,
  head = readHead(cursor, depth)
): void => {
  switch (head.kind) {
    case "array":
    case "map": {
      const values = head.kind === "map" ? head.size * 2 : head.size;

      if (values > remaining(cursor)) invalid("the manifest ends early");
      for (let index = 0; index < values; index += 1) {
        skipValue(cursor, depth + 1);
      }
      break;
    }
    case "bin":
    case "other":
    case "str":
      take(cursor, head.size);
      break;
    default:
      break;
  }
};

const textOf = (bytes: Uint8Array): string => {
  const text = Buffer.from(bytes).toString("utf8");

  if (!Buffer.from(text, "utf8").equals(Buffer.from(bytes))) {
    invalid("a text is not UTF-8");
  }

  return text;
};

const readOptional = (cursor: Cursor, depth: number): Head | undefined => {
  const head = readHead(cursor, depth);

  return head.kind === "nil" ? undefined : head;
};

const readString = (
  cursor: Cursor,
  depth: number,
  field: string
): string | undefined => {
  const head = readOptional(cursor, depth);

  if (!head) return undefined;
  if (head.kind !== "str") return invalid(`${field} must be a text`);

  return textOf(take(cursor, head.size));
};

const readCount = (
  cursor: Cursor,
  depth: number,
  field: string
): bigint | number | undefined => {
  const head = readOptional(cursor, depth);

  if (!head) return undefined;
  if (head.kind !== "uint") return invalid(`${field} must be a whole number`);

  return head.value;
};

const readBytes = (
  cursor: Cursor,
  depth: number,
  field: string,
  length?: number
): Uint8Array | undefined => {
  const head = readOptional(cursor, depth);

  if (!head) return undefined;
  if (head.kind !== "bin") return invalid(`${field} must be bytes`);
  if (length !== undefined && head.size !== length) {
    return invalid(`${field} must be ${length} bytes`);
  }

  return Uint8Array.from(take(cursor, head.size));
};

const readKey = (cursor: Cursor, depth: number): string | undefined => {
  const head = readHead(cursor, depth);

  if (head.kind === "str") return textOf(take(cursor, head.size));

  skipValue(cursor, depth, head);

  return undefined;
};

type FieldReaders = Record<string, (depth: number) => void>;

const readStruct = (
  cursor: Cursor,
  depth: number,
  what: string,
  fields: FieldReaders,
  optional = false
): Set<string> | undefined => {
  const head = readHead(cursor, depth);

  if (head.kind === "nil" && optional) return undefined;
  if (head.kind === "array") {
    return invalid(`${what} is written as a list; it must be a map`);
  }
  if (head.kind !== "map") return invalid(`${what} must be a map`);

  const readers = new Map(Object.entries(fields));
  const seen = new Set<string>();

  for (let index = 0; index < head.size; index += 1) {
    const key = readKey(cursor, depth + 1);
    const read = key === undefined ? undefined : readers.get(key);

    if (key !== undefined && read) {
      if (seen.has(key)) invalid(`${what} has two ${key} fields`);
      seen.add(key);
      read(depth + 1);
    } else {
      skipValue(cursor, depth + 1);
    }
  }

  return seen;
};

const readDataMap = (
  cursor: Cursor,
  depth: number
): Extract<AntSource, { kind: "embedded" }> => {
  let chunks: Uint8Array | undefined;
  let child: bigint | number | undefined;

  readStruct(cursor, depth, "a DataMap", {
    child: (at) => {
      child = readCount(cursor, at, "a DataMap's level");
    },
    chunks: (at) => {
      chunks = readBytes(cursor, at, "a DataMap's chunks");
    },
  });

  if (!chunks) return invalid("a DataMap has no chunks");

  return { ...(child !== undefined && { child }), chunks, kind: "embedded" };
};

const readSource = (cursor: Cursor, depth: number): AntSource => {
  const head = readHead(cursor, depth);

  if (head.kind === "array") {
    return invalid("an entry's source is written as a list; it must be a map");
  }
  if (head.kind !== "map") return invalid("an entry's source must be a map");
  if (head.size !== 1) {
    return invalid("an entry's source holds exactly one kind of content");
  }

  const variant = readKey(cursor, depth + 1);
  let source: AntSource | undefined;

  if (variant === "Public") {
    readStruct(cursor, depth + 1, "a public source", {
      address: (at) => {
        const address = readBytes(cursor, at, "an address", ADDRESS_LENGTH);

        if (address) source = { address: toHex(address), kind: "public" };
      },
    });
  } else if (variant === "Embedded") {
    readStruct(cursor, depth + 1, "a private source", {
      data_map: (at) => {
        source = readDataMap(cursor, at);
      },
    });
  } else {
    return invalid(
      `an entry's content is of a kind this OS does not know (${variant ?? "unnamed"})`
    );
  }

  return source ?? invalid(`a ${variant} source says nothing of its file`);
};

const readEntry = (cursor: Cursor, depth: number): AntEntry => {
  let path: string | undefined;
  let size: bigint | number | undefined;
  let source: AntSource | undefined;

  readStruct(cursor, depth, "an entry", {
    path: (at) => {
      path = readString(cursor, at, "a path");
    },
    size: (at) => {
      size = readCount(cursor, at, "a size");
    },
    source: (at) => {
      source = readSource(cursor, at);
    },
  });

  if (!source) return invalid("an entry has no source");

  return {
    ...(path !== undefined && { path }),
    ...(size !== undefined && { size }),
    source,
  };
};

const readEntries = (cursor: Cursor, depth: number): AntEntry[] => {
  const head = readHead(cursor, depth);

  if (head.kind !== "array") return invalid("the entries must be a list");
  if (head.size > MAX_MANIFEST_ENTRIES) {
    throw manifestError(
      "too-many-entries",
      `a manifest holds at most ${MAX_MANIFEST_ENTRIES} entries`
    );
  }
  if (head.size > remaining(cursor)) invalid("the manifest ends early");

  return Array.from({ length: head.size }, () => readEntry(cursor, depth + 1));
};

const readTorrent = (cursor: Cursor, depth: number): AntTorrent | undefined => {
  const torrent: AntTorrent = {};
  const seen = readStruct(
    cursor,
    depth,
    "a torrent reference",
    {
      info_hash_v1: (at) => {
        const hash = readBytes(cursor, at, "a v1 info hash", TORRENT_V1_LENGTH);

        if (hash) torrent.infoHashV1 = hash;
      },
      info_hash_v2: (at) => {
        const hash = readBytes(cursor, at, "a v2 info hash", TORRENT_V2_LENGTH);

        if (hash) torrent.infoHashV2 = hash;
      },
    },
    true
  );

  return seen ? torrent : undefined;
};

export const decodeManifest = (bytes: Uint8Array): AntManifest => {
  if (bytes.length > MAX_MANIFEST_BYTES) {
    throw manifestError(
      "too-large",
      `a manifest is at most ${MAX_MANIFEST_BYTES} bytes`
    );
  }
  if (
    bytes.length < ANT_HEADER_LENGTH ||
    ANT_MAGIC.some((byte, index) => bytes[index] !== byte)
  ) {
    throw manifestError("header", "this is not an Autonomi file");
  }
  if (bytes[ANT_MAGIC.length] !== ANT_FORMAT_VERSION) {
    throw manifestError(
      "version",
      `this Autonomi file is of format version ${bytes[ANT_MAGIC.length]}, which this OS does not read`
    );
  }

  const cursor: Cursor = { bytes, offset: ANT_HEADER_LENGTH };
  let entries: AntEntry[] | undefined;
  let name: string | undefined;
  let torrent: AntTorrent | undefined;

  readStruct(cursor, 0, "the manifest", {
    entries: (at) => {
      entries = readEntries(cursor, at);
    },
    name: (at) => {
      name = readString(cursor, at, "the name");
    },
    torrent: (at) => {
      torrent = readTorrent(cursor, at);
    },
  });

  if (cursor.offset !== bytes.length) invalid("bytes follow the manifest");
  if (!entries) return invalid("the manifest has no list of entries");

  const manifest: AntManifest = {
    entries,
    ...(name !== undefined && { name }),
    ...(torrent && { torrent }),
  };

  validate(manifest);

  return manifest;
};


const NATIVE_DATA_MAP_FIELDS = 3;
const NATIVE_CHUNK_FIELDS = 4;
const HASH_LENGTH = 32;
const NATIVE_DATA_MAP_VERSION = 1;
const MAX_CHUNK_SIZE = 2 ** 32 - 1;

const readNativeList = (
  cursor: Cursor,
  depth: number,
  what: string
): number => {
  const head = readHead(cursor, depth);

  if (head.kind !== "array") return invalid(`${what} must be a list`);

  return head.size;
};

const readNativeNumber = (
  cursor: Cursor,
  depth: number,
  what: string
): bigint | number => {
  const head = readHead(cursor, depth);

  if (head.kind !== "uint") return invalid(`${what} must be a whole number`);

  return head.value;
};

const readNativeHash = (
  cursor: Cursor,
  depth: number,
  what: string
): Uint8Array => {
  if (readNativeList(cursor, depth, what) !== HASH_LENGTH) {
    invalid(`${what} must be ${HASH_LENGTH} bytes`);
  }

  const hash = new Uint8Array(HASH_LENGTH);

  for (let index = 0; index < HASH_LENGTH; index += 1) {
    const byte = readNativeNumber(cursor, depth + 1, `${what}'s byte`);

    if (byte > 0xff) invalid(`${what}'s bytes are at most 255`);
    hash[index] = Number(byte);
  }

  return hash;
};

export const decodeDataMap = (bytes: Uint8Array): AntDataMap => {
  if (bytes.length > MAX_MANIFEST_BYTES) {
    throw manifestError(
      "too-large",
      `a DataMap is at most ${MAX_MANIFEST_BYTES} bytes`
    );
  }

  const cursor: Cursor = { bytes, offset: 0 };

  if (readNativeList(cursor, 0, "a DataMap") !== NATIVE_DATA_MAP_FIELDS) {
    invalid("a DataMap is a list of its version, its chunks and its level");
  }

  const version = readNativeNumber(cursor, 1, "a DataMap's version");

  if (version !== NATIVE_DATA_MAP_VERSION) {
    throw manifestError(
      "version",
      `this DataMap is of version ${version}, which this OS does not read`
    );
  }

  const count = readNativeList(cursor, 1, "a DataMap's chunks");

  if (count === 0) invalid("a DataMap has no chunks");

  const chunks = new Uint8Array(count * CHUNK_RECORD_LENGTH);

  for (let index = 0; index < count; index += 1) {
    const at = index * CHUNK_RECORD_LENGTH;

    if (readNativeList(cursor, 2, "a chunk") !== NATIVE_CHUNK_FIELDS) {
      invalid("a chunk is a list of its index, its two hashes and its size");
    }
    if (readNativeNumber(cursor, 3, "a chunk's index") !== index) {
      invalid("a DataMap's chunks are in order, counted from 0");
    }
    chunks.set(readNativeHash(cursor, 3, "a chunk's hash"), at);
    chunks.set(
      readNativeHash(cursor, 3, "a chunk's source hash"),
      at + HASH_LENGTH
    );

    const size = readNativeNumber(cursor, 3, "a chunk's size");

    if (size > MAX_CHUNK_SIZE) invalid("a chunk's size fits 4 bytes");

    let left = Number(size);

    for (let byte = 3; byte >= 0; byte -= 1) {
      chunks[at + 2 * HASH_LENGTH + byte] = left % 256;
      left = Math.floor(left / 256);
    }
  }

  const level = readHead(cursor, 1);
  let child: bigint | number | undefined;

  if (level.kind === "uint") {
    child = level.value;
  } else if (level.kind !== "nil") {
    invalid("a DataMap's level is a whole number or nothing");
  }
  if (cursor.offset !== bytes.length) invalid("bytes follow the DataMap");

  return { ...(child !== undefined && { child }), chunks, kind: "embedded" };
};


const bigEndian = (value: bigint, width: number): number[] =>
  Array.from({ length: width }, (_, index) =>
    Number((value >> BigInt(8 * (width - 1 - index))) & 0xffn)
  );

const sizedHead = (
  length: number,
  fixed: number | undefined,
  fixedMax: number,
  markers: [number, number, number] | [number, number]
): number[] => {
  if (fixed !== undefined && length <= fixedMax) return [fixed | length];

  const widths = markers.length === 3 ? [1, 2, 4] : [2, 4];

  for (const [index, width] of widths.entries()) {
    if (length < 2 ** (8 * width)) {
      return [markers[index], ...bigEndian(BigInt(length), width)];
    }
  }

  return invalid("a value is too long to write");
};

const writeUint = (value: bigint | number): number[] => {
  const number = BigInt(value);

  if (number < 0x80n) return [Number(number)];

  for (const [marker, width] of [
    [0xcc, 1],
    [0xcd, 2],
    [0xce, 4],
    [0xcf, 8],
  ] as const) {
    if (number < 2n ** BigInt(8 * width)) {
      return [marker, ...bigEndian(number, width)];
    }
  }

  return invalid("a number is too large to write");
};

const writeString = (text: string): number[] => {
  const bytes = [...Buffer.from(text, "utf8")];

  return [...sizedHead(bytes.length, 0xa0, 31, [0xd9, 0xda, 0xdb]), ...bytes];
};

const writeBytes = (bytes: Uint8Array): number[] => [
  ...sizedHead(bytes.length, undefined, 0, [0xc4, 0xc5, 0xc6]),
  ...bytes,
];

const writeStruct = (fields: [string, number[] | undefined][]): number[] => {
  const present = fields.filter(
    (field): field is [string, number[]] => field[1] !== undefined
  );

  return [
    ...sizedHead(present.length, 0x80, 15, [0xde, 0xdf]),
    ...present.flatMap(([key, value]) => [...writeString(key), ...value]),
  ];
};

const writeDataMap = ({ child, chunks }: AntDataMap): number[] =>
  writeStruct([
    ["chunks", writeBytes(chunks)],
    ["child", child === undefined ? undefined : writeUint(child)],
  ]);

const writeSource = (source: AntSource): number[] =>
  source.kind === "public"
    ? writeStruct([
        [
          "Public",
          writeStruct([
            [
              "address",
              writeBytes(Buffer.from(addressOf(source.address), "hex")),
            ],
          ]),
        ],
      ])
    : writeStruct([
        ["Embedded", writeStruct([["data_map", writeDataMap(source)]])],
      ]);

const writeNativeHash = (hash: Uint8Array): number[] => [
  ...sizedHead(hash.length, 0x90, 15, [0xdc, 0xdd]),
  ...[...hash].flatMap((byte) => writeUint(byte)),
];

export const encodeDataMap = (dataMap: AntDataMap): Uint8Array => {
  checkDataMap(dataMap);

  const { child, chunks } = dataMap;
  const count = chunks.length / CHUNK_RECORD_LENGTH;
  const records = Array.from({ length: count }, (_, index) => {
    const at = index * CHUNK_RECORD_LENGTH;
    const sizeAt = at + 2 * HASH_LENGTH;
    const size = chunks
      .subarray(sizeAt, sizeAt + 4)
      .reduce((total, byte) => total * 256 + byte, 0);

    return [
      0x90 + NATIVE_CHUNK_FIELDS,
      ...writeUint(index),
      ...writeNativeHash(chunks.subarray(at, at + HASH_LENGTH)),
      ...writeNativeHash(chunks.subarray(at + HASH_LENGTH, sizeAt)),
      ...writeUint(size),
    ];
  });

  return Uint8Array.from([
    0x90 + NATIVE_DATA_MAP_FIELDS,
    ...writeUint(NATIVE_DATA_MAP_VERSION),
    ...sizedHead(count, 0x90, 15, [0xdc, 0xdd]),
    ...records.flat(),
    ...(child === undefined ? [0xc0] : writeUint(child)),
  ]);
};

const writeEntry = ({ path, size, source }: AntEntry): number[] =>
  writeStruct([
    ["path", path === undefined ? undefined : writeString(path)],
    ["size", size === undefined ? undefined : writeUint(size)],
    ["source", writeSource(source)],
  ]);

const compareNames = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

export const encodeManifest = (manifest: AntManifest): Uint8Array => {
  validate(manifest);

  const named = manifest.entries.map((entry) => {
    const name = effectiveName(entry);

    return name === undefined
      ? invalid("a private entry needs a path to be written here")
      : { entry, name };
  });
  const sorted = named
    .sort((a, b) => compareNames(a.name, b.name))
    .map(({ entry }) => entry);
  const { name, torrent } = manifest;
  const body = writeStruct([
    ["name", name === undefined ? undefined : writeString(name)],
    [
      "torrent",
      torrent
        ? writeStruct([
            [
              "info_hash_v1",
              torrent.infoHashV1 ? writeBytes(torrent.infoHashV1) : undefined,
            ],
            [
              "info_hash_v2",
              torrent.infoHashV2 ? writeBytes(torrent.infoHashV2) : undefined,
            ],
          ])
        : undefined,
    ],
    [
      "entries",
      [
        ...sizedHead(sorted.length, 0x90, 15, [0xdc, 0xdd]),
        ...sorted.flatMap(writeEntry),
      ],
    ],
  ]);
  const bytes = Uint8Array.from([...ANT_MAGIC, ANT_FORMAT_VERSION, ...body]);

  if (bytes.length > MAX_MANIFEST_BYTES) {
    throw manifestError(
      "too-large",
      `a manifest is at most ${MAX_MANIFEST_BYTES} bytes`
    );
  }

  return bytes;
};


export type AntFileReader = {
  readFile: (path: string) => Promise<Uint8Array>;
  stat: (path: string) => Promise<{ size: number }>;
};

export const readAntManifest = async (
  { readFile, stat }: AntFileReader,
  path: string
): Promise<AntManifest> => {
  const { size } = await stat(path);

  if (size > MAX_MANIFEST_BYTES) {
    throw manifestError(
      "too-large",
      `a manifest is at most ${MAX_MANIFEST_BYTES} bytes`
    );
  }

  return decodeManifest(await readFile(path));
};

export const singleFileManifest = (
  name: string,
  size: number,
  address: string
): AntManifest => {
  const path = portableAntName(name);

  return {
    entries: [
      {
        ...(path !== undefined && { path }),
        size,
        source: { address: addressOf(address), kind: "public" },
      },
    ],
  };
};

export const isAntFile = (path: string): boolean =>
  basename(path).toLowerCase().endsWith(ANT_EXTENSION);

export const antDisplayName = (path: string): string => {
  const name = basename(path);

  return isAntFile(name) && name.length > ANT_EXTENSION.length
    ? name.slice(0, -ANT_EXTENSION.length)
    : name;
};

export const antInnerExtension = (path: string): string => {
  const name = antDisplayName(path);
  const dot = name.lastIndexOf(".");

  return isAntFile(path) && dot > 0 ? name.slice(dot).toLowerCase() : "";
};

export const singleSourceOf = (
  manifest: AntManifest
): AntSource | undefined => {
  const [entry, ...others] = manifest.entries;

  return entry && others.length === 0 ? entry.source : undefined;
};

export const publicAddressOf = (manifest: AntManifest): string | undefined => {
  const source = singleSourceOf(manifest);

  return source?.kind === "public" ? source.address : undefined;
};

export const antEntryName = (entry: AntEntry): string | undefined =>
  effectiveName(entry);
