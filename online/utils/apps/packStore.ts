import {
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from "idb";
import {
  type AutonomiDownloadOptions,
  downloadFromAutonomi,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import {
  FOLDER_GRANT_LIMIT_ERROR_NAME,
  type FolderGrant,
  isGrantableFolder,
  MAX_FOLDER_GRANTS,
  toFolderGrants,
} from "utils/apps/folderGrants";
import {
  type AppManifest,
  AUTO_ACCEPT_KEYS,
  type AutoAcceptKey,
  carryOverGrants,
  defaultGrants,
  type Grants,
  isAutoAcceptKey,
  isNewerVersion,
  isPackPath,
  MANIFEST_FILE_NAME,
  type PermissionKey,
  validateManifest,
} from "utils/apps/manifest";
import {
  type BridgeErrorCode,
  REQUEST_ID_PATTERN,
  type UploadOutcome,
} from "utils/apps/protocol";
import {
  getBuiltInApp,
  getCatalogOwnerKey,
  isShippedAppId,
} from "utils/apps/registryState";
import {
  isPublisherKey,
  packSignatureError,
  PUBLISHER_MISMATCH_ERROR_NAME,
  SIGNATURE_FILE_NAME,
  verifyPackSignature,
} from "utils/apps/signature";
import {
  isSettableStorageLimit,
  isStorageLimit,
  MAX_STORAGE_LIMIT,
  MIN_STORAGE_LIMIT,
  type StorageLimitBounds,
} from "utils/apps/storageLimit";
import {
  packError,
  sha256Hex,
  unzipPack,
  type UnzippedPack,
} from "utils/apps/zip";
import { withBasePath } from "utils/basePath";


export const APPS_DB_NAME = "autonomi-apps";
const APPS_DB_VERSION = 2;
export const APPS_CHANGED_EVENT = "autonomi-apps-change";
export const PACKS_STORE = "packs";
export const INSTALLED_STORE = "installed";
export const STORAGE_STORE = "storage";
export const MODELS_STORE = "models";
const PACK_HASH_INDEX = "byPackHash";
export const NOT_FOUND_ERROR_NAME = "NotFoundError";
export const NOT_INSTALLED_ERROR_NAME = "NotInstalledError";
export const ALREADY_INSTALLED_ERROR_NAME = "AlreadyInstalledError";
export const PACK_DEFAULT_MIME_TYPE = "application/octet-stream";

export const PACK_SOURCES = ["autonomi", "bundled", "file", "url"] as const;
const PACK_HASH_PATTERN = /^[0-9a-f]{64}$/;
const MAX_IDENTITY_LENGTH = 256;
const MAX_SOURCE_REF_LENGTH = 2048;
const MAX_URL_LENGTH = 2048;

export type PackSource = (typeof PACK_SOURCES)[number];
export type AppsChange =
  | "folders"
  | "grants"
  | "installed"
  | "storage"
  | "uninstalled"
  | "updated"
  | "uploads";
export type AppsChangeDetail = { change: AppsChange; identity: string };

export type InstalledApp = {
  autoAccept?: AutoAcceptKey[];
  folders?: FolderGrant[];
  grants: Grants;
  identity: string;
  installedAt: number;
  manifest: AppManifest;
  packHash: string;
  publisherKey?: string;
  source: PackSource;
  sourceRef?: string;
  storageLimitBytes?: number;
  updatedAt: number;
  uploads?: UploadOutcome[];
  version: string;
};

export type PackRecord = {
  files: Record<string, Blob>;
  manifest: AppManifest;
  packHash: string;
  size: number;
  storedAt: number;
};

export type InstallOptions = {
  catalogOwner?: boolean;
  expectedIdentity?: string;
  expectedPublisherKey?: string;
  grants?: Grants;
  ifNotInstalled?: boolean;
  newerThanInstalled?: boolean;
  source: PackSource;
  sourceRef?: string;
};

export type InstallFromUrlOptions = Omit<
  InstallOptions,
  "catalogOwner" | "expectedIdentity" | "source"
> & {
  source?: "bundled" | "url";
};

interface AppsDb extends DBSchema {
  [INSTALLED_STORE]: {
    indexes: { [PACK_HASH_INDEX]: string };
    key: string;
    value: InstalledApp;
  };
  [MODELS_STORE]: { key: string; value: Record<string, unknown> };
  [PACKS_STORE]: { key: string; value: PackRecord };
  [STORAGE_STORE]: { key: string; value: Record<string, string> };
}

export type AppsDatabase = IDBPDatabase<AppsDb>;
export type AppsTransaction = IDBPTransaction<
  AppsDb,
  StoreNames<AppsDb>[],
  "readwrite"
>;

let database: Promise<AppsDatabase> | undefined;

export const openAppsDb = (): Promise<AppsDatabase> => {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available"));
  }

  if (!database) {
    const opening = import("idb").then(async ({ openDB }) => {
      const db = await openDB<AppsDb>(APPS_DB_NAME, APPS_DB_VERSION, {
        blocking: () => {
          db.close();
          if (database === opening) database = undefined;
        },
        terminated: () => {
          if (database === opening) database = undefined;
        },
        upgrade: (upgrading, oldVersion) => {
          if (oldVersion < 1) {
            upgrading.createObjectStore(PACKS_STORE, { keyPath: "packHash" });
            upgrading.createObjectStore(STORAGE_STORE);
            upgrading
              .createObjectStore(INSTALLED_STORE, { keyPath: "identity" })
              .createIndex(PACK_HASH_INDEX, "packHash");
          }
          if (oldVersion < 2) {
            upgrading.createObjectStore(MODELS_STORE, { keyPath: "id" });
          }
        },
      });

      return db;
    });

    database = opening;
    opening.catch(() => {
      if (database === opening) database = undefined;
    });
  }

  return database;
};

export const abortTransaction = (
  transaction: Pick<AppsTransaction, "abort" | "done">
): void => {
  transaction.done.catch(() => {
    // empty
  });

  try {
    transaction.abort();
  } catch {
    // empty
  }
};

export const isRecordObject = (
  value: unknown
): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isIdentity = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= MAX_IDENTITY_LENGTH;

export const isPackHash = (value: unknown): value is string =>
  typeof value === "string" && PACK_HASH_PATTERN.test(value);

const notInstalledError = (identity: string): Error =>
  Object.assign(new Error(`${JSON.stringify(identity)} is not installed`), {
    name: NOT_INSTALLED_ERROR_NAME,
  });

const alreadyInstalledError = (installed: InstalledApp): Error =>
  Object.assign(
    new Error(
      `${installed.manifest.name} was installed meanwhile, so this pack was not stored`
    ),
    { installed, name: ALREADY_INSTALLED_ERROR_NAME }
  );

export const publisherMismatchError = (name: string): Error =>
  Object.assign(
    new Error(`${name} is already installed from a different publisher`),
    { name: PUBLISHER_MISMATCH_ERROR_NAME }
  );

export const catalogOwnerKey = (identity: string): string | undefined => {
  const entry = getBuiltInApp(identity)?.entry;

  if (entry?.owner === true && isPublisherKey(entry.publicKey)) {
    return entry.publicKey;
  }

  const key = getCatalogOwnerKey(identity);

  return isPublisherKey(key) ? key : undefined;
};

export const pinPublisherKey = (
  packKey: string,
  source: PackSource,
  previous?: Pick<InstalledApp, "manifest" | "publisherKey">,
  ownerKey?: string
): string => {
  if (
    !previous?.publisherKey ||
    previous.publisherKey === packKey ||
    source === "bundled" ||
    (source === "autonomi" && ownerKey !== undefined && packKey === ownerKey)
  ) {
    return packKey;
  }

  throw publisherMismatchError(previous.manifest.name);
};

export const checkShippedIdentity = (
  identity: string,
  packKey: string,
  source: PackSource
): void => {
  if (source === "bundled" || !isShippedAppId(identity)) return;

  const shipped = getBuiltInApp(identity)?.entry;

  if (shipped?.publicKey !== undefined && shipped.publicKey === packKey) {
    return;
  }

  throw Object.assign(
    new Error(
      `${shipped?.name || identity} comes with the OS, and this pack is signed by another publisher`
    ),
    { name: PUBLISHER_MISMATCH_ERROR_NAME }
  );
};

const dispatchChange = (identity: string, change: AppsChange): void => {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent<AppsChangeDetail>(APPS_CHANGED_EVENT, {
      detail: { change, identity },
    })
  );
};

let persistenceRequested = false;

const requestPersistence = (): void => {
  if (persistenceRequested || typeof navigator === "undefined") return;

  persistenceRequested = true;

  try {
    const { storage } = navigator as {
      storage?: { persist?: () => Promise<boolean> };
    };

    storage?.persist?.().catch(() => {
      // empty
    });
  } catch {
    // empty
  }
};

const MIME_TYPES: Record<string, string> = {
  aac: "audio/aac",
  avif: "image/avif",
  bmp: "image/bmp",
  css: "text/css",
  csv: "text/csv",
  cur: "image/vnd.microsoft.icon",
  eot: "application/vnd.ms-fontobject",
  flac: "audio/flac",
  gif: "image/gif",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  htm: "text/html",
  html: "text/html",
  ico: "image/vnd.microsoft.icon",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  js: "text/javascript",
  json: "application/json",
  m4a: "audio/mp4",
  m4v: "video/mp4",
  map: "application/json",
  md: "text/markdown",
  mid: "audio/midi",
  midi: "audio/midi",
  mjs: "text/javascript",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  oga: "audio/ogg",
  ogg: "audio/ogg",
  ogv: "video/ogg",
  opus: "audio/ogg",
  otf: "font/otf",
  pdf: "application/pdf",
  png: "image/png",
  svg: "image/svg+xml",
  ttf: "font/ttf",
  txt: "text/plain",
  vtt: "text/vtt",
  wasm: "application/wasm",
  wav: "audio/wav",
  webm: "video/webm",
  webmanifest: "application/manifest+json",
  webp: "image/webp",
  woff: "font/woff",
  woff2: "font/woff2",
  xml: "application/xml",
  zip: "application/zip",
};

export const packMimeType = (path: string): string => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";

  return Object.hasOwn(MIME_TYPES, extension)
    ? MIME_TYPES[extension]
    : PACK_DEFAULT_MIME_TYPE;
};

export const filesToBlobs = (
  files: Map<string, Uint8Array>
): { files: Record<string, Blob>; size: number } => {
  let size = 0;
  const blobs = Object.fromEntries(
    [...files].map(([path, bytes]) => {
      size += bytes.length;

      return [
        path,
        new Blob([bytes as BlobPart], { type: packMimeType(path) }),
      ];
    })
  );

  return { files: blobs, size };
};

export const readPackManifest = ({
  files,
  manifestText,
}: UnzippedPack): AppManifest => {
  if (manifestText === undefined) {
    throw packError(`${MANIFEST_FILE_NAME} is missing`);
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(manifestText);
  } catch {
    throw packError(`${MANIFEST_FILE_NAME} is not valid JSON`);
  }

  const validation = validateManifest(parsed);

  if (!validation.ok) {
    throw packError(`${MANIFEST_FILE_NAME}: ${validation.errors.join("; ")}`);
  }

  const { manifest } = validation;
  const missing = [
    manifest.entry,
    manifest.icon,
    manifest.adapter,
    ...(manifest.catalogs ?? []).map(({ path }) => path),
  ].filter(
    (path): path is string => typeof path === "string" && !files.has(path)
  );

  if (missing.length > 0) {
    throw packError(
      `${MANIFEST_FILE_NAME} names files that are not in the pack: ${missing
        .map((path) => JSON.stringify(path))
        .join(", ")}`
    );
  }

  return manifest;
};

export const mergeGrantsForUpdate = (
  manifest: AppManifest,
  previous: Grants
): Grants => ({
  ...defaultGrants(manifest),
  ...carryOverGrants(manifest, previous),
});

export const missingRequiredGrants = (
  manifest: AppManifest,
  grants: Grants
): PermissionKey[] =>
  manifest.permissions
    .filter(({ key, required }) => required && grants[key] !== true)
    .map(({ key }) => key);

export const resolveGrants = (
  manifest: AppManifest,
  requested?: Grants,
  previous?: Grants
): Grants => {
  let grants: Grants;

  if (requested) grants = carryOverGrants(manifest, requested);
  else if (previous) grants = mergeGrantsForUpdate(manifest, previous);
  else grants = defaultGrants(manifest);

  const missing = missingRequiredGrants(manifest, grants);

  if (missing.length > 0) {
    throw packError(
      `required permission(s) not granted: ${missing.join(", ")}`
    );
  }

  return grants;
};

export const UPLOAD_OUTCOME_DAYS = 7;
const UPLOAD_OUTCOME_MAX_AGE_MS = UPLOAD_OUTCOME_DAYS * 24 * 60 * 60 * 1000;
export const MAX_UPLOAD_OUTCOMES = 100;
const MAX_OUTCOME_TEXT = 2048;
const ADDRESS_PATTERN = /^[\da-f]{64}$/;
const ERROR_CODE_PATTERN = /^[a-z][a-z-]{1,31}$/;

const isOutcomeText = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_OUTCOME_TEXT;

const toUploadOutcome = (value: unknown): undefined | UploadOutcome => {
  if (!isRecordObject(value)) return undefined;

  const { address, at, failure, name, requestId, size } = value;
  const failed =
    isRecordObject(failure) &&
    typeof failure.code === "string" &&
    ERROR_CODE_PATTERN.test(failure.code) &&
    isOutcomeText(failure.message)
      ? {
          code: failure.code as BridgeErrorCode,
          message: failure.message,
        }
      : undefined;
  const uploaded =
    typeof address === "string" && ADDRESS_PATTERN.test(address)
      ? address
      : undefined;

  if (
    typeof requestId !== "string" ||
    !REQUEST_ID_PATTERN.test(requestId) ||
    !isOutcomeText(name) ||
    !Number.isSafeInteger(size) ||
    (size as number) < 0 ||
    typeof at !== "number" ||
    !Number.isFinite(at) ||
    at < 0 ||
    (uploaded === undefined) === (failed === undefined)
  ) {
    return undefined;
  }

  return {
    ...(uploaded && { address: uploaded }),
    at,
    ...(failed && { failure: failed }),
    name,
    requestId,
    size: size as number,
  };
};

export const toUploadOutcomes = (
  value: unknown,
  now = Date.now()
): UploadOutcome[] => {
  if (!Array.isArray(value)) return [];

  const byRequest = new Map<string, UploadOutcome>();

  for (const item of value) {
    const outcome = toUploadOutcome(item);

    if (outcome && now - outcome.at < UPLOAD_OUTCOME_MAX_AGE_MS) {
      byRequest.delete(outcome.requestId);
      byRequest.set(outcome.requestId, outcome);
    }
  }

  return [...byRequest.values()].slice(-MAX_UPLOAD_OUTCOMES);
};

export const toInstalledApp = (value: unknown): InstalledApp | undefined => {
  if (!isRecordObject(value)) return undefined;

  const {
    autoAccept,
    folders,
    grants,
    identity,
    installedAt,
    manifest,
    packHash,
    publisherKey,
    source,
    sourceRef,
    storageLimitBytes,
    updatedAt,
    uploads,
    version,
  } = value;
  const validation = validateManifest(manifest);
  const folderGrants = toFolderGrants(folders);
  const outcomes = toUploadOutcomes(uploads);
  const accepted = Array.isArray(autoAccept)
    ? AUTO_ACCEPT_KEYS.filter((key) => autoAccept.includes(key))
    : [];

  if (
    !validation.ok ||
    !isIdentity(identity) ||
    !isPackHash(packHash) ||
    !(PACK_SOURCES as readonly unknown[]).includes(source) ||
    !isRecordObject(grants) ||
    typeof installedAt !== "number" ||
    typeof updatedAt !== "number" ||
    typeof version !== "string" ||
    (publisherKey !== undefined && !isPublisherKey(publisherKey))
  ) {
    return undefined;
  }

  return {
    ...(accepted.length > 0 && { autoAccept: accepted }),
    ...(folderGrants.length > 0 && { folders: folderGrants }),
    grants: carryOverGrants(validation.manifest, grants),
    identity,
    installedAt,
    manifest: validation.manifest,
    packHash,
    ...(isPublisherKey(publisherKey) && { publisherKey }),
    source: source as PackSource,
    ...(typeof sourceRef === "string" && { sourceRef }),
    ...(isStorageLimit(storageLimitBytes) && { storageLimitBytes }),
    updatedAt,
    ...(outcomes.length > 0 && { uploads: outcomes }),
    version,
  };
};

export const alreadyInstalledApp = (
  error: unknown
): InstalledApp | undefined =>
  error instanceof Error && error.name === ALREADY_INSTALLED_ERROR_NAME
    ? toInstalledApp((error as { installed?: unknown }).installed)
    : undefined;

const otherUsersOfPack = async (
  transaction: AppsTransaction,
  packHash: string,
  identity: string
): Promise<string[]> =>
  (
    await transaction
      .objectStore(INSTALLED_STORE)
      .index(PACK_HASH_INDEX)
      .getAllKeys(packHash)
  ).filter((user) => user !== identity);

export const installPackFromBytes = async (
  bytes: Uint8Array,
  options: InstallOptions
): Promise<InstalledApp> => {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw packError("pack is empty");
  }
  if (!(PACK_SOURCES as readonly unknown[]).includes(options.source)) {
    throw packError("unknown pack source");
  }
  if (
    options.sourceRef !== undefined &&
    (typeof options.sourceRef !== "string" ||
      options.sourceRef.length > MAX_SOURCE_REF_LENGTH)
  ) {
    throw packError("invalid source reference");
  }
  if (options.grants !== undefined && !isRecordObject(options.grants)) {
    throw packError("grants must be an object");
  }
  if (
    options.expectedIdentity !== undefined &&
    typeof options.expectedIdentity !== "string"
  ) {
    throw packError("invalid expected app id");
  }
  if (
    options.expectedPublisherKey !== undefined &&
    !isPublisherKey(options.expectedPublisherKey)
  ) {
    throw packError("invalid expected publisher key");
  }
  if (
    options.catalogOwner !== undefined &&
    typeof options.catalogOwner !== "boolean"
  ) {
    throw packError("catalogOwner must be true or false");
  }
  if (
    options.ifNotInstalled !== undefined &&
    typeof options.ifNotInstalled !== "boolean"
  ) {
    throw packError("ifNotInstalled must be true or false");
  }
  if (
    options.newerThanInstalled !== undefined &&
    typeof options.newerThanInstalled !== "boolean"
  ) {
    throw packError("newerThanInstalled must be true or false");
  }

  const packHash = await sha256Hex(bytes);
  const unpacked = await unzipPack(bytes);
  const signature = unpacked.files.get(SIGNATURE_FILE_NAME);

  if (!signature) throw packSignatureError("the pack is not signed");

  const { publicKey } = await verifyPackSignature(unpacked.files, signature);

  if (
    options.expectedPublisherKey !== undefined &&
    options.expectedPublisherKey !== publicKey
  ) {
    throw packSignatureError(
      "the pack is signed with a different publisher key than the one shown"
    );
  }

  const contents = new Map(
    [...unpacked.files].filter(([path]) => path !== SIGNATURE_FILE_NAME)
  );
  const manifest = readPackManifest({
    files: contents,
    manifestText: unpacked.manifestText,
  });
  const { files, size } = filesToBlobs(contents);
  const identity = manifest.id;

  if (
    options.expectedIdentity !== undefined &&
    identity !== options.expectedIdentity
  ) {
    throw packError("it holds a different app than the one listed");
  }

  checkShippedIdentity(identity, publicKey, options.source);

  const requestedGrants = options.grants
    ? resolveGrants(manifest, options.grants)
    : undefined;
  const ownerKey =
    options.catalogOwner === true ? catalogOwnerKey(identity) : undefined;
  const db = await openAppsDb();
  const transaction = db.transaction(
    [INSTALLED_STORE, PACKS_STORE],
    "readwrite"
  );
  let record: InstalledApp;
  let previous: InstalledApp | undefined;

  try {
    const installedStore = transaction.objectStore(INSTALLED_STORE);
    const now = Date.now();

    previous = toInstalledApp(await installedStore.get(identity));
    if (options.ifNotInstalled === true && previous) {
      throw alreadyInstalledError(previous);
    }
    if (
      options.newerThanInstalled === true &&
      previous &&
      !isNewerVersion(manifest.version, previous.version)
    ) {
      throw packError(
        `the app is installed at version ${previous.version} now, which version ${manifest.version} does not update`
      );
    }
    record = {
      ...(previous?.autoAccept && { autoAccept: previous.autoAccept }),
      ...(previous?.folders && { folders: previous.folders }),
      grants:
        requestedGrants ?? resolveGrants(manifest, undefined, previous?.grants),
      identity,
      installedAt: previous?.installedAt ?? now,
      manifest,
      packHash,
      publisherKey: pinPublisherKey(
        publicKey,
        options.source,
        previous,
        ownerKey
      ),
      source: options.source,
      ...(options.sourceRef !== undefined && { sourceRef: options.sourceRef }),
      ...(previous?.storageLimitBytes !== undefined && {
        storageLimitBytes: previous.storageLimitBytes,
      }),
      updatedAt: now,
      ...(previous?.uploads && { uploads: previous.uploads }),
      version: manifest.version,
    };

    const writes: Promise<unknown>[] = [
      transaction
        .objectStore(PACKS_STORE)
        .put({ files, manifest, packHash, size, storedAt: now }),
      installedStore.put(record),
    ];

    if (
      previous &&
      previous.packHash !== packHash &&
      (await otherUsersOfPack(transaction, previous.packHash, identity))
        .length === 0
    ) {
      writes.push(
        transaction.objectStore(PACKS_STORE).delete(previous.packHash)
      );
    }

    await Promise.all([...writes, transaction.done]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }

  requestPersistence();
  dispatchChange(identity, previous ? "updated" : "installed");

  return record;
};

const resolvePackUrl = (url: string): URL => {
  if (
    typeof window === "undefined" ||
    typeof url !== "string" ||
    url.length === 0 ||
    url.length > MAX_URL_LENGTH
  ) {
    throw packError("invalid pack URL");
  }

  let resolved: URL;

  try {
    resolved = new URL(withBasePath(url), window.location.href);
  } catch {
    throw packError("invalid pack URL");
  }

  if (
    resolved.origin !== window.location.origin ||
    !/^https?:$/.test(resolved.protocol)
  ) {
    throw packError("packs are only fetched from the OS origin");
  }

  return resolved;
};

export const installPackFromUrl = async (
  url: string,
  {
    expectedPublisherKey,
    grants,
    source = "url",
    sourceRef,
  }: InstallFromUrlOptions = {}
): Promise<InstalledApp> => {
  const resolved = resolvePackUrl(url);
  const response = await fetch(resolved.href);

  if (!response.ok) {
    throw packError(
      `downloading ${resolved.pathname} failed (${response.status})`
    );
  }

  return installPackFromBytes(new Uint8Array(await response.arrayBuffer()), {
    ...(expectedPublisherKey !== undefined && { expectedPublisherKey }),
    grants,
    source,
    sourceRef: sourceRef ?? url,
  });
};

export type InspectedPack = {
  fingerprint: string;
  manifest: AppManifest;
  packHash: string;
  publisherKey: string;
  size: number;
};

export const inspectPack = async (
  bytes: Uint8Array
): Promise<InspectedPack> => {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw packError("pack is empty");
  }

  const packHash = await sha256Hex(bytes);
  const unpacked = await unzipPack(bytes);
  const signature = unpacked.files.get(SIGNATURE_FILE_NAME);

  if (!signature) throw packSignatureError("the pack is not signed");

  const { fingerprint, publicKey } = await verifyPackSignature(
    unpacked.files,
    signature
  );
  const manifest = readPackManifest({
    files: new Map(
      [...unpacked.files].filter(([path]) => path !== SIGNATURE_FILE_NAME)
    ),
    manifestText: unpacked.manifestText,
  });

  checkShippedIdentity(manifest.id, publicKey, "autonomi");

  return {
    fingerprint,
    manifest,
    packHash,
    publisherKey: publicKey,
    size: bytes.length,
  };
};

export type InstallFromAutonomiOptions = Omit<
  InstallOptions,
  "catalogOwner" | "source" | "sourceRef"
> &
  Pick<AutonomiDownloadOptions, "onProgress" | "signal" | "timeoutMs">;

export const installPackFromAutonomi = async (
  address: string,
  {
    expectedIdentity,
    expectedPublisherKey,
    grants,
    onProgress,
    signal,
    timeoutMs,
  }: InstallFromAutonomiOptions = {}
): Promise<InstalledApp> => {
  const bytes = await downloadFromAutonomi(address, {
    onProgress,
    signal,
    timeoutMs,
  });

  if (signal?.aborted) {
    throw Object.assign(new Error("The download was cancelled"), {
      name: "AbortError",
    });
  }

  return installPackFromBytes(bytes, {
    ...(expectedIdentity !== undefined && { expectedIdentity }),
    ...(expectedPublisherKey !== undefined && { expectedPublisherKey }),
    grants,
    source: "autonomi",
    sourceRef: normalizeAutonomiAddress(address),
  });
};

export const installedPacksSize = async (): Promise<number> => {
  const db = await openAppsDb();
  const packs: unknown[] = await db.getAll(PACKS_STORE);

  return packs.reduce<number>((total, pack) => {
    const size = isRecordObject(pack) ? pack.size : undefined;

    return Number.isSafeInteger(size) && (size as number) >= 0
      ? total + (size as number)
      : total;
  }, 0);
};

export const listInstalledApps = async (): Promise<InstalledApp[]> => {
  const db = await openAppsDb();
  const records: unknown[] = await db.getAll(INSTALLED_STORE);

  return records
    .map(toInstalledApp)
    .filter((app): app is InstalledApp => app !== undefined);
};

export const getInstalledApp = async (
  identity: string
): Promise<InstalledApp | undefined> => {
  if (!isIdentity(identity)) return undefined;

  const db = await openAppsDb();

  return toInstalledApp(await db.get(INSTALLED_STORE, identity));
};

export const setGrants = async (
  identity: string,
  grants: Grants
): Promise<InstalledApp> => {
  if (!isIdentity(identity)) throw notInstalledError(String(identity));
  if (!isRecordObject(grants)) throw packError("grants must be an object");

  const db = await openAppsDb();
  const transaction = db.transaction(INSTALLED_STORE, "readwrite");
  let record: InstalledApp;

  try {
    const app = toInstalledApp(await transaction.store.get(identity));

    if (!app) throw notInstalledError(identity);

    record = { ...app, grants: resolveGrants(app.manifest, grants) };

    await Promise.all([transaction.store.put(record), transaction.done]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }

  dispatchChange(identity, "grants");

  return record;
};

export const setAutoAccept = async (
  identity: string,
  key: AutoAcceptKey,
  on: boolean
): Promise<InstalledApp> => {
  if (!isIdentity(identity)) throw notInstalledError(String(identity));
  if (!isAutoAcceptKey(key)) {
    throw packError("not a question the user may turn off");
  }

  const db = await openAppsDb();
  const transaction = db.transaction(INSTALLED_STORE, "readwrite");
  let record: InstalledApp;

  try {
    const app = toInstalledApp(await transaction.store.get(identity));

    if (!app) throw notInstalledError(identity);

    const { autoAccept: previous = [], ...rest } = app;
    const accepted = AUTO_ACCEPT_KEYS.filter((each) =>
      each === key ? on : previous.includes(each)
    );

    record = accepted.length > 0 ? { ...rest, autoAccept: accepted } : rest;

    await Promise.all([transaction.store.put(record), transaction.done]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }

  dispatchChange(identity, "grants");

  return record;
};

const folderLimitError = (): Error =>
  Object.assign(
    new Error(
      `an app may keep ${MAX_FOLDER_GRANTS} folders at most: forget one first`
    ),
    { name: FOLDER_GRANT_LIMIT_ERROR_NAME }
  );

const changeFolderGrants = async (
  identity: string,
  change: (folders: FolderGrant[]) => FolderGrant[]
): Promise<InstalledApp> => {
  if (!isIdentity(identity)) throw notInstalledError(String(identity));

  const db = await openAppsDb();
  const transaction = db.transaction(INSTALLED_STORE, "readwrite");
  let record: InstalledApp;
  let changed = false;

  try {
    const app = toInstalledApp(await transaction.store.get(identity));

    if (!app) throw notInstalledError(identity);

    const current = app.folders ?? [];
    const next = change(current);

    if (next.some(({ folder }) => !isGrantableFolder(folder))) {
      throw new TypeError("that folder cannot be given to an app");
    }
    if (next.length > MAX_FOLDER_GRANTS) throw folderLimitError();

    const { folders: _previous, ...rest } = app;

    changed = next !== current;
    record = next.length > 0 ? { ...rest, folders: next } : rest;

    await Promise.all([
      ...(changed ? [transaction.store.put(record)] : []),
      transaction.done,
    ]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }

  if (changed) dispatchChange(identity, "folders");

  return record;
};

export const UPLOADS_CHANGE_DELAY_MS = 250;
const uploadsChanges = new Map<string, ReturnType<typeof setTimeout>>();

const dispatchUploadsChange = (identity: string): void => {
  if (uploadsChanges.has(identity)) return;

  uploadsChanges.set(
    identity,
    setTimeout(() => {
      uploadsChanges.delete(identity);
      dispatchChange(identity, "uploads");
    }, UPLOADS_CHANGE_DELAY_MS)
  );
};

const changeUploadOutcomes = async (
  identity: string,
  change: (outcomes: UploadOutcome[]) => UploadOutcome[]
): Promise<boolean> => {
  if (!isIdentity(identity)) return false;

  const db = await openAppsDb();
  const transaction = db.transaction(INSTALLED_STORE, "readwrite");
  let changed = false;

  try {
    const app = toInstalledApp(await transaction.store.get(identity));

    if (!app) {
      await transaction.done;

      return false;
    }

    const current = app.uploads ?? [];
    const next = change(current);
    const { uploads: _previous, ...rest } = app;

    changed = next !== current;

    await Promise.all([
      ...(changed
        ? [
            transaction.store.put(
              next.length > 0 ? { ...rest, uploads: next } : rest
            ),
          ]
        : []),
      transaction.done,
    ]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }

  if (changed) dispatchUploadsChange(identity);

  return changed;
};

export const recordUploadOutcome = (
  identity: string,
  outcome: UploadOutcome
): Promise<boolean> => {
  const valid = toUploadOutcome(outcome);

  return valid
    ? changeUploadOutcomes(identity, (outcomes) =>
        toUploadOutcomes([...outcomes, valid])
      )
    : Promise.resolve(false);
};

export const ackUploadOutcome = (
  identity: string,
  requestId: string
): Promise<boolean> =>
  changeUploadOutcomes(identity, (outcomes) =>
    outcomes.some((outcome) => outcome.requestId === requestId)
      ? outcomes.filter((outcome) => outcome.requestId !== requestId)
      : outcomes
  );

export const uploadOutcomesOf = async (
  identity: string
): Promise<UploadOutcome[]> => (await getInstalledApp(identity))?.uploads ?? [];

export const grantFolder = (
  identity: string,
  folder: string,
  at = Date.now()
): Promise<InstalledApp> =>
  changeFolderGrants(identity, (folders) =>
    folders.some((grant) => grant.folder === folder)
      ? folders
      : [...folders, { at, folder }]
  );

export const forgetFolder = (
  identity: string,
  folder: string
): Promise<InstalledApp> =>
  changeFolderGrants(identity, (folders) =>
    folders.some((grant) => grant.folder === folder)
      ? folders.filter((grant) => grant.folder !== folder)
      : folders
  );

export const replaceFolder = (
  identity: string,
  from: string,
  to: string,
  at = Date.now()
): Promise<InstalledApp> =>
  changeFolderGrants(identity, (folders) => {
    if (from === to) return folders;

    const others = folders.filter((grant) => grant.folder !== to);
    const place = others.findIndex((grant) => grant.folder === from);

    return place === -1
      ? [...others, { at, folder: to }]
      : others.map((grant, index) =>
          index === place ? { at, folder: to } : grant
        );
  });

const MEGABYTE = 1024 * 1024;

const inMegabytes = (bytes: number): string =>
  `${Math.round((bytes / MEGABYTE) * 10) / 10} MB`;

export const setStorageLimit = async (
  identity: string,
  limit: number | undefined,
  bounds?: Pick<StorageLimitBounds, "max" | "min">
): Promise<InstalledApp> => {
  if (!isIdentity(identity)) throw notInstalledError(String(identity));
  if (
    limit !== undefined &&
    !isSettableStorageLimit(limit, {
      max: bounds?.max ?? MAX_STORAGE_LIMIT,
      min: bounds?.min ?? MIN_STORAGE_LIMIT,
    })
  ) {
    const lowest = Math.max(MIN_STORAGE_LIMIT, bounds?.min ?? 0);
    const highest = Math.min(MAX_STORAGE_LIMIT, bounds?.max ?? Infinity);

    throw new RangeError(
      `the limit must be a whole number of bytes from ${inMegabytes(lowest)} to ${inMegabytes(highest)}`
    );
  }

  const db = await openAppsDb();
  const transaction = db.transaction(INSTALLED_STORE, "readwrite");
  let record: InstalledApp;

  try {
    const app = toInstalledApp(await transaction.store.get(identity));

    if (!app) throw notInstalledError(identity);

    const { storageLimitBytes: _previous, ...rest } = app;

    record = limit === undefined ? rest : { ...rest, storageLimitBytes: limit };

    await Promise.all([transaction.store.put(record), transaction.done]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }

  dispatchChange(identity, "storage");

  return record;
};

export const uninstallApp = async (identity: string): Promise<boolean> => {
  if (!isIdentity(identity)) return false;

  const db = await openAppsDb();
  const transaction = db.transaction(
    [INSTALLED_STORE, PACKS_STORE, STORAGE_STORE],
    "readwrite"
  );

  try {
    const installedStore = transaction.objectStore(INSTALLED_STORE);
    const stored: unknown = await installedStore.get(identity);

    if (!isRecordObject(stored)) {
      await transaction.done;

      return false;
    }

    const { packHash } = stored;
    const writes: Promise<unknown>[] = [
      installedStore.delete(identity),
      transaction.objectStore(STORAGE_STORE).delete(identity),
    ];

    if (
      isPackHash(packHash) &&
      (await otherUsersOfPack(transaction, packHash, identity)).length === 0
    ) {
      writes.push(transaction.objectStore(PACKS_STORE).delete(packHash));
    }

    await Promise.all([...writes, transaction.done]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }

  dispatchChange(identity, "uninstalled");

  return true;
};

const cleanFiles = (files: unknown): Record<string, Blob> =>
  Object.fromEntries(
    isRecordObject(files)
      ? Object.entries(files).filter(
          (entry): entry is [string, Blob] =>
            isPackPath(entry[0]) && entry[1] instanceof Blob
        )
      : []
  );

export const getPackFiles = async (
  packHash: string
): Promise<Record<string, Blob>> => {
  const pack = isPackHash(packHash)
    ? await (await openAppsDb()).get(PACKS_STORE, packHash)
    : undefined;

  if (!pack) {
    throw Object.assign(new Error("pack is not stored"), {
      name: NOT_FOUND_ERROR_NAME,
    });
  }

  return cleanFiles(pack.files);
};

export const getPackFile = async (
  packHash: string,
  path: string
): Promise<Blob | undefined> => {
  if (!isPackHash(packHash) || typeof path !== "string" || !isPackPath(path)) {
    return undefined;
  }

  const pack = await (await openAppsDb()).get(PACKS_STORE, packHash);
  const files: unknown = pack?.files;
  const blob =
    isRecordObject(files) && Object.hasOwn(files, path)
      ? files[path]
      : undefined;

  return blob instanceof Blob ? blob : undefined;
};

export const clearAppData = async (identity: string): Promise<void> => {
  if (!isIdentity(identity)) return;

  const db = await openAppsDb();

  await db.delete(STORAGE_STORE, identity);
};
