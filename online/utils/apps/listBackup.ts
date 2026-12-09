import {
  type AntEntry,
  type AntManifest,
  decodeManifest,
  encodeManifest,
  isAntFile,
  isAntManifestError,
  keepsAntPathRules,
  portableAntName,
} from "utils/apps/antManifest";
import {
  readSavedApps,
  readSavedCatalogs,
  type SavedApp,
  savedAppFields,
  type SavedCatalog,
  savedCatalogFields,
  withoutData,
} from "utils/apps/appSnapshot";
import {
  MAX_SYNC_RECORDS,
  syncPath,
  type SyncRecord,
  toSyncRecord,
} from "utils/apps/fileSync";
import {
  holdsPrivateKey,
  type KeptAntFile,
  MAX_ANT_FILE_BYTES,
  MAX_ANT_FILES,
  MAX_ANT_FILES_BYTES,
} from "utils/apps/privateAntFiles";
import { antSourceOf, isPrivateUpload } from "utils/apps/uploadedFile";


export const LIST_MAGIC: readonly number[] = [0x41, 0x4f, 0x53, 0x4c];
export const LIST_FORMAT_VERSION = 1;
export const LIST_NONCE_LENGTH = 12;
export const LIST_HEADER_LENGTH = LIST_MAGIC.length + 1 + LIST_NONCE_LENGTH;
export const MAX_LIST_PAYLOAD_BYTES = 16 * 1024 * 1024;

export type ListPayload = {
  apps?: SavedApp[];
  autonomiFiles?: KeptAntFile[];
  catalogs?: SavedCatalog[];
  manifest: AntManifest;
  records: SyncRecord[];
  savedAt: number;
  wallet: string;
};

export type ListPayloadErrorReason =
  "invalid" | "key" | "not-a-list" | "too-large" | "version";

export const LIST_PAYLOAD_ERROR_NAME = "ListPayloadError";

const TEXTS: Readonly<Record<ListPayloadErrorReason, string>> = {
  invalid: "The OS snapshot holds something the OS cannot read.",
  key: "The OS snapshot could not be opened with this wallet's key: it is another wallet's, or it was changed.",
  "not-a-list": "This is not an Autonomi OS snapshot.",
  "too-large": "The OS snapshot is larger than 16 MB, more than the OS keeps.",
  version:
    "This OS snapshot was made by another version of the OS, which this one cannot read.",
};

const TAG_LENGTH = 16;
const TAG_BITS = TAG_LENGTH * 8;
const SEALED_HEADER_LENGTH = LIST_MAGIC.length + 1;
const WALLET_PATTERN = /^0x[\da-f]{40}$/;
const MAX_TIME = 8.64e15;
const RECORD_FIELDS: (keyof SyncRecord)[] = [
  "path",
  "address",
  "dataMap",
  "blake3",
  "size",
  "mtimeMs",
  "uploadedAt",
  "contentType",
  "name",
];

const listPayloadError = (
  reason: ListPayloadErrorReason
): Error & { reason: ListPayloadErrorReason } =>
  Object.assign(new Error(TEXTS[reason]), {
    name: LIST_PAYLOAD_ERROR_NAME,
    reason,
  });

export const isListPayloadError = (
  error: unknown
): error is Error & { reason: ListPayloadErrorReason } =>
  error instanceof Error && error.name === LIST_PAYLOAD_ERROR_NAME;

const subtleCrypto = (): SubtleCrypto => {
  const subtle =
    typeof crypto === "object" && crypto ? crypto.subtle : undefined;

  if (!subtle) {
    throw new Error("This browser cannot encrypt the OS snapshot here.");
  }

  return subtle;
};

const sealedHeader = (): Uint8Array<ArrayBuffer> =>
  Uint8Array.from([...LIST_MAGIC, LIST_FORMAT_VERSION]);

const recordsToKeep = (records: Iterable<SyncRecord>): SyncRecord[] => {
  const byPath = new Map<string, SyncRecord>();

  for (const record of records) {
    const valid = toSyncRecord(record);
    const had = valid ? byPath.get(valid.path) : undefined;

    if (valid && (!had || had.uploadedAt <= valid.uploadedAt)) {
      byPath.set(valid.path, valid);
    }
  }

  return [...byPath.values()]
    .sort((a, b) => b.uploadedAt - a.uploadedAt)
    .slice(0, MAX_SYNC_RECORDS)
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
};

const manifestPath = (path: string): string | undefined => {
  const names = path.split("/").filter(Boolean).map(portableAntName);

  if (names.length === 0 || names.some((name) => name === undefined)) {
    return undefined;
  }

  const portable = names.join("/");

  return keepsAntPathRules(portable) ? portable : undefined;
};

const manifestBytes = (records: readonly SyncRecord[]): Uint8Array => {
  const entries = records.flatMap((record): AntEntry[] => {
    const named = manifestPath(record.path);

    if (named === undefined && isPrivateUpload(record)) return [];

    return [
      {
        ...(named !== undefined && { path: named }),
        size: record.size,
        source: antSourceOf(record),
      },
    ];
  });

  try {
    return encodeManifest({ entries });
  } catch (error) {
    if (!isAntManifestError(error) || error.reason !== "invalid") throw error;
  }

  const byAddress = new Map<string, AntEntry>();

  records.forEach((record) => {
    if (!isPrivateUpload(record)) {
      byAddress.set(record.address, {
        size: record.size,
        source: { address: record.address, kind: "public" },
      });
    }
  });

  return encodeManifest({ entries: [...byAddress.values()] });
};

const isAntFilePath = (path: unknown): path is string =>
  typeof path === "string" && syncPath(path) === path && isAntFile(path);

const antFilesToKeep = (files: readonly KeptAntFile[]): KeptAntFile[] => {
  const byPath = new Map<string, KeptAntFile>();

  for (const file of files) {
    if (
      isAntFilePath(file.path) &&
      !byPath.has(file.path) &&
      file.bytes.length <= MAX_ANT_FILE_BYTES &&
      holdsPrivateKey(file.bytes)
    ) {
      byPath.set(file.path, file);
    }
  }

  const kept: KeptAntFile[] = [];
  let total = 0;

  for (const file of [...byPath.values()].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  )) {
    if (kept.length >= MAX_ANT_FILES) break;
    if (total + file.bytes.length <= MAX_ANT_FILES_BYTES) {
      kept.push(file);
      total += file.bytes.length;
    }
  }

  return kept;
};

const recordFields = (record: SyncRecord): Record<string, unknown> =>
  Object.fromEntries(RECORD_FIELDS.map((field) => [field, record[field]]));

export type ListApps = {
  apps?: readonly SavedApp[];
  catalogs?: readonly SavedCatalog[];
};

const tooLarge = (plaintext: Uint8Array): boolean =>
  LIST_HEADER_LENGTH + plaintext.length + TAG_LENGTH > MAX_LIST_PAYLOAD_BYTES;

export const buildListPayload = async (
  records: Iterable<SyncRecord>,
  { listKey, wallet }: { listKey: CryptoKey; wallet: string },
  savedAt = Date.now(),
  autonomiFiles: readonly KeptAntFile[] = [],
  { apps = [], catalogs = [] }: ListApps = {}
): Promise<Uint8Array<ArrayBuffer>> => {
  const kept = recordsToKeep(records);
  const antFiles = antFilesToKeep(autonomiFiles);
  const owner = wallet.toLowerCase();

  if (!WALLET_PATTERN.test(owner)) {
    throw new TypeError("A file list belongs to a wallet's address");
  }

  const plaintextOf = (
    keptApps: readonly SavedApp[]
  ): Uint8Array<ArrayBuffer> => {
    const fields: [string, unknown][] = [
      ["version", LIST_FORMAT_VERSION],
      ["savedAt", savedAt],
      ["wallet", owner],
      ["records", kept.map(recordFields)],
      ["manifest", Buffer.from(manifestBytes(kept)).toString("base64")],
      ...(antFiles.length > 0
        ? [
            [
              "autonomiFiles",
              antFiles.map(({ bytes, path }) => ({
                ant: Buffer.from(bytes).toString("base64"),
                path,
              })),
            ] satisfies [string, unknown],
          ]
        : []),
      ...(keptApps.length > 0
        ? [["apps", keptApps.map(savedAppFields)] satisfies [string, unknown]]
        : []),
      ...(catalogs.length > 0
        ? [
            ["catalogs", catalogs.map(savedCatalogFields)] satisfies [
              string,
              unknown,
            ],
          ]
        : []),
    ];

    return Uint8Array.from(
      Buffer.from(JSON.stringify(Object.fromEntries(fields)), "utf8")
    );
  };
  let plaintext = plaintextOf(apps);

  if (tooLarge(plaintext) && apps.length > 0) {
    plaintext = plaintextOf(apps.map(withoutData));
  }
  if (tooLarge(plaintext)) throw listPayloadError("too-large");

  const header = sealedHeader();
  const nonce = crypto.getRandomValues(new Uint8Array(LIST_NONCE_LENGTH));
  const sealed = new Uint8Array(
    await subtleCrypto().encrypt(
      {
        additionalData: header,
        iv: nonce,
        name: "AES-GCM",
        tagLength: TAG_BITS,
      },
      listKey,
      plaintext
    )
  );
  const bytes = new Uint8Array(LIST_HEADER_LENGTH + sealed.length);

  bytes.set(header);
  bytes.set(nonce, header.length);
  bytes.set(sealed, LIST_HEADER_LENGTH);

  return bytes;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (bytes: Uint8Array): string => {
  const text = Buffer.from(bytes).toString("utf8");

  if (!Buffer.from(text, "utf8").equals(Buffer.from(bytes))) {
    throw listPayloadError("invalid");
  }

  return text;
};

const base64Bytes = (text: unknown): Uint8Array => {
  if (typeof text !== "string") throw listPayloadError("invalid");

  const bytes = Buffer.from(text, "base64");

  if (bytes.toString("base64") !== text) throw listPayloadError("invalid");

  return Uint8Array.from(bytes);
};

const antFilesOf = (value: unknown): KeptAntFile[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_ANT_FILES) {
    throw listPayloadError("invalid");
  }

  const files = value.map((file: unknown): KeptAntFile => {
    if (!isRecord(file) || !isAntFilePath(file.path)) {
      throw listPayloadError("invalid");
    }

    const bytes = base64Bytes(file.ant);

    if (bytes.length > MAX_ANT_FILE_BYTES || !holdsPrivateKey(bytes)) {
      throw listPayloadError("invalid");
    }

    return { bytes, path: file.path };
  });

  if (
    new Set(files.map(({ path }) => path)).size !== files.length ||
    files.reduce((total, { bytes }) => total + bytes.length, 0) >
      MAX_ANT_FILES_BYTES
  ) {
    throw listPayloadError("invalid");
  }

  return files;
};

const payloadOf = (plaintext: Uint8Array): ListPayload => {
  let value: unknown;

  try {
    value = JSON.parse(textOf(plaintext));
  } catch {
    throw listPayloadError("invalid");
  }

  if (!isRecord(value)) throw listPayloadError("invalid");

  const {
    apps,
    autonomiFiles,
    catalogs,
    manifest,
    records,
    savedAt,
    version,
    wallet,
  } = value;

  if (version !== LIST_FORMAT_VERSION) throw listPayloadError("version");
  if (
    typeof savedAt !== "number" ||
    !Number.isFinite(savedAt) ||
    savedAt < 0 ||
    savedAt > MAX_TIME ||
    typeof wallet !== "string" ||
    !WALLET_PATTERN.test(wallet) ||
    !Array.isArray(records) ||
    records.length > MAX_SYNC_RECORDS
  ) {
    throw listPayloadError("invalid");
  }

  const kept = records.map(toSyncRecord);
  const paths = new Set(kept.map((record) => record?.path));

  if (
    kept.some((record) => record === undefined) ||
    paths.size !== kept.length
  ) {
    throw listPayloadError("invalid");
  }

  let decoded: AntManifest;

  try {
    decoded = decodeManifest(base64Bytes(manifest));
  } catch {
    throw listPayloadError("invalid");
  }

  return {
    apps: readSavedApps(apps),
    autonomiFiles: antFilesOf(autonomiFiles),
    catalogs: readSavedCatalogs(catalogs),
    manifest: decoded,
    records: kept as SyncRecord[],
    savedAt,
    wallet,
  };
};

export const openListPayload = async (
  bytes: Uint8Array,
  listKey: CryptoKey
): Promise<ListPayload> => {
  if (bytes.length > MAX_LIST_PAYLOAD_BYTES) {
    throw listPayloadError("too-large");
  }
  if (
    bytes.length < SEALED_HEADER_LENGTH ||
    LIST_MAGIC.some((byte, index) => bytes[index] !== byte)
  ) {
    throw listPayloadError("not-a-list");
  }
  if (bytes[LIST_MAGIC.length] !== LIST_FORMAT_VERSION) {
    throw listPayloadError("version");
  }
  if (bytes.length < LIST_HEADER_LENGTH + TAG_LENGTH) {
    throw listPayloadError("invalid");
  }

  let plaintext: Uint8Array;

  try {
    plaintext = new Uint8Array(
      await subtleCrypto().decrypt(
        {
          additionalData: Uint8Array.from(
            bytes.subarray(0, SEALED_HEADER_LENGTH)
          ),
          iv: Uint8Array.from(
            bytes.subarray(SEALED_HEADER_LENGTH, LIST_HEADER_LENGTH)
          ),
          name: "AES-GCM",
          tagLength: TAG_BITS,
        },
        listKey,
        Uint8Array.from(bytes.subarray(LIST_HEADER_LENGTH))
      )
    );
  } catch {
    throw listPayloadError("key");
  }

  return payloadOf(plaintext);
};
