import { APP_ID_PATTERN } from "utils/apps/manifest";
import { cachedModelFiles } from "utils/apps/modelConfig";
import {
  base64UrlDecode,
  canonicalJson,
  isPublisherKey,
  keyFingerprint,
  SIGNATURE_ALGORITHM,
  SIGNATURE_BYTES,
  utf8Encode,
} from "utils/apps/signature";


export const MODEL_PACK_KIND = "model";
export const MODEL_LIB_ROLE = "model_lib";
export const MODEL_ARCHIVE_KIND = "archive";
export const MAX_MODEL_PART_BYTES = 900_000_000;
export const MODEL_ENGINE_TYPE = "web-llm";
export const WEB_LLM_VERSION = "0.2.85";
export const MAX_MODEL_FILE_BYTES = 1_000_000_000;
export const MAX_MODEL_PATH_LENGTH = 200;
export const MAX_MODEL_FILES = 1000;
export const MAX_LICENCE_FILE_BYTES = 64 * 1024;
export const MODEL_CONFIG_FILE = "mlc-chat-config.json";
export const MODEL_TENSOR_CACHE_FILE = "tensor-cache.json";
export const MODEL_PACK_ERROR_NAME = "ModelPackError";

const NAME_MAX_LENGTH = 64;
const PUBLISHER_MAX_LENGTH = 48;
const LICENCE_MAX_LENGTH = 64;
const DESCRIPTION_MAX_LENGTH = 300;
const MAX_VRAM_MB = 1024 * 1024;
const MAX_CONTEXT_WINDOW = 1024 * 1024;
const VERSION_PATTERN = /^[\da-z][\d.a-z-]{0,31}$/i;
const ENGINE_MODEL_ID_PATTERN = /^[\w.-]{1,128}$/;
const WEB_LLM_VERSION_PATTERN = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const HEX_64 = /^[\da-f]{64}$/;
const PATH_SEGMENT = /^\w[\w.-]*$/;
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

const MANIFEST_FIELDS = new Set([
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
const ENGINE_FIELDS = [
  "contextWindow",
  "lowResource",
  "modelId",
  "type",
  "vramMB",
  "webLlm",
];
const FILE_FIELDS = new Set(["address", "path", "role", "sha256", "size"]);
const ARCHIVE_FIELDS = new Set([
  "address",
  "kind",
  "members",
  "path",
  "sha256",
  "size",
]);
const MEMBER_FIELDS = new Set(["path", "role", "sha256", "size"]);
const SIGNATURE_FIELDS = ["algorithm", "publicKey", "signature"];

export type ModelFile = {
  path: string;
  role?: typeof MODEL_LIB_ROLE;
  sha256: string;
  size: number;
};

export type ModelPlainEntry = ModelFile & {
  address: string;
};

export type ModelArchiveEntry = {
  address: string;
  kind: typeof MODEL_ARCHIVE_KIND;
  members: ModelFile[];
  path: string;
  sha256: string;
  size: number;
};

export type ModelEntry = ModelArchiveEntry | ModelPlainEntry;

export type ModelEngine = {
  contextWindow: number;
  lowResource: boolean;
  modelId: string;
  type: typeof MODEL_ENGINE_TYPE;
  vramMB: number;
  webLlm: string;
};

export type ModelSignature = {
  algorithm: typeof SIGNATURE_ALGORITHM;
  publicKey: string;
  signature: string;
};

export type ModelManifest = {
  description?: string;
  engine: ModelEngine;
  files: ModelEntry[];
  id: string;
  kind: typeof MODEL_PACK_KIND;
  licence: string;
  licenceFile?: string;
  name: string;
  publisher: string;
  signature: ModelSignature;
  totalBytes: number;
  version: string;
};

export type VerifiedModelPack = {
  fingerprint: string;
  manifest: ModelManifest;
  publisherKey: string;
};

export type VerifyModelOptions = {
  expectedPublisherKey?: string;
  subtle?: SubtleCrypto;
};

export const modelPackError = (message: string): Error =>
  Object.assign(new Error(message), { name: MODEL_PACK_ERROR_NAME });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Object.prototype.toString.call(value) === "[object Object]";

const show = (value: unknown): string =>
  typeof value === "string" ? JSON.stringify(value.slice(0, 80)) : typeof value;

const isLine = (value: unknown, maxLength: number): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= maxLength &&
  value.trim() === value &&
  !HIDDEN_CHARACTERS.test(value);

const isByteCount = (value: unknown, max: number): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= 1 &&
  (value as number) <= max;

export const isModelPath = (path: unknown): path is string =>
  typeof path === "string" &&
  path.length > 0 &&
  path.length <= MAX_MODEL_PATH_LENGTH &&
  path.split("/").every((segment) => PATH_SEGMENT.test(segment));

const unknownField = (
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>
): string | undefined => Object.keys(record).find((key) => !allowed.has(key));

const checkSignatureField = (value: unknown): ModelSignature => {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== SIGNATURE_FIELDS.length ||
    !SIGNATURE_FIELDS.every((key) => Object.hasOwn(value, key))
  ) {
    throw modelPackError(
      `signature must hold exactly ${SIGNATURE_FIELDS.join(", ")}`
    );
  }

  const { algorithm, publicKey, signature } = value;

  if (algorithm !== SIGNATURE_ALGORITHM) {
    throw modelPackError(
      `signature.algorithm must be "${SIGNATURE_ALGORITHM}"`
    );
  }
  if (!isPublisherKey(publicKey)) {
    throw modelPackError(
      "signature.publicKey must be an Ed25519 key: 32 bytes in base64url"
    );
  }

  let bytes: Uint8Array | undefined;

  try {
    bytes =
      typeof signature === "string" ? base64UrlDecode(signature) : undefined;
  } catch {
    bytes = undefined;
  }

  if (bytes?.length !== SIGNATURE_BYTES) {
    throw modelPackError(
      `signature.signature must be ${SIGNATURE_BYTES} bytes in base64url`
    );
  }

  return {
    algorithm: SIGNATURE_ALGORITHM,
    publicKey,
    signature: signature as string,
  };
};

const checkEngine = (value: unknown): ModelEngine => {
  if (!isRecord(value)) throw modelPackError("engine must be an object");

  const extra = unknownField(value, new Set(ENGINE_FIELDS));

  if (extra !== undefined) {
    throw modelPackError(`engine has the unknown field ${show(extra)}`);
  }

  const { contextWindow, lowResource, modelId, type, vramMB, webLlm } = value;

  if (type !== MODEL_ENGINE_TYPE) {
    throw modelPackError(`engine.type must be "${MODEL_ENGINE_TYPE}"`);
  }
  if (typeof modelId !== "string" || !ENGINE_MODEL_ID_PATTERN.test(modelId)) {
    throw modelPackError(
      "engine.modelId must be 1 to 128 letters, digits, '_', '.' or '-'"
    );
  }
  if (
    typeof vramMB !== "number" ||
    !Number.isFinite(vramMB) ||
    vramMB <= 0 ||
    vramMB > MAX_VRAM_MB
  ) {
    throw modelPackError("engine.vramMB must be a positive number of MB");
  }
  if (!isByteCount(contextWindow, MAX_CONTEXT_WINDOW)) {
    throw modelPackError(
      "engine.contextWindow must be a whole number of tokens"
    );
  }
  if (typeof lowResource !== "boolean") {
    throw modelPackError("engine.lowResource must be true or false");
  }
  if (typeof webLlm !== "string" || !WEB_LLM_VERSION_PATTERN.test(webLlm)) {
    throw modelPackError("engine.webLlm must be a version such as 0.2.85");
  }

  return {
    contextWindow,
    lowResource,
    modelId,
    type: MODEL_ENGINE_TYPE,
    vramMB,
    webLlm,
  };
};

const checkKept = (
  record: Record<string, unknown>,
  where: string
): ModelFile => {
  const { path, role, sha256, size } = record;

  if (!isModelPath(path)) {
    throw modelPackError(
      `${where}.path ${show(path)} is not a plain path (letters, digits, '_', '.' and '-' between slashes, at most ${MAX_MODEL_PATH_LENGTH} characters)`
    );
  }
  if (!isByteCount(size, MAX_MODEL_FILE_BYTES)) {
    throw modelPackError(
      `the size of ${path} must be a whole number of bytes from 1 to ${MAX_MODEL_FILE_BYTES}`
    );
  }
  if (typeof sha256 !== "string" || !HEX_64.test(sha256)) {
    throw modelPackError(
      `the sha256 of ${path} must be 64 lower-case hex digits`
    );
  }
  if (role !== undefined && role !== MODEL_LIB_ROLE) {
    throw modelPackError(`the role of ${path} may only be "${MODEL_LIB_ROLE}"`);
  }

  return {
    path,
    ...(role === MODEL_LIB_ROLE && { role }),
    sha256,
    size,
  };
};

const checkAddress = (address: unknown, path: string): string => {
  if (typeof address !== "string" || !HEX_64.test(address)) {
    throw modelPackError(
      `the address of ${path} must be 64 lower-case hex digits`
    );
  }

  return address;
};

const checkArchive = (
  value: Record<string, unknown>,
  where: string
): ModelArchiveEntry => {
  const extra = unknownField(value, ARCHIVE_FIELDS);

  if (extra !== undefined) {
    throw modelPackError(`${where} has the unknown field ${show(extra)}`);
  }

  const { address, kind, members, path, sha256, size } = value;

  if (kind !== MODEL_ARCHIVE_KIND) {
    throw modelPackError(
      `${where}.kind may only be "${MODEL_ARCHIVE_KIND}" (an archive part)`
    );
  }
  if (!isModelPath(path) || !path.endsWith(".zip")) {
    throw modelPackError(
      `${where}.path ${show(path)} must be a plain path to a .zip (an archive part)`
    );
  }
  if (!isByteCount(size, MAX_MODEL_PART_BYTES)) {
    throw modelPackError(
      `the size of ${path} must be a whole number of bytes from 1 to ${MAX_MODEL_PART_BYTES} (an archive part)`
    );
  }
  if (typeof sha256 !== "string" || !HEX_64.test(sha256)) {
    throw modelPackError(
      `the sha256 of ${path} must be 64 lower-case hex digits`
    );
  }
  if (!Array.isArray(members) || members.length === 0) {
    throw modelPackError(`${path} must list the files it holds (members)`);
  }

  return {
    address: checkAddress(address, path),
    kind: MODEL_ARCHIVE_KIND,
    members: (members as unknown[]).map((member, at) => {
      const memberWhere = `${where}.members[${at}]`;

      if (!isRecord(member)) {
        throw modelPackError(`${memberWhere} must be an object`);
      }

      const memberExtra = unknownField(member, MEMBER_FIELDS);

      if (memberExtra !== undefined) {
        throw modelPackError(
          `${memberWhere} has the unknown field ${show(memberExtra)}`
        );
      }

      return checkKept(member, memberWhere);
    }),
    path,
    sha256,
    size,
  };
};

const checkEntry = (value: unknown, index: number): ModelEntry => {
  const where = `files[${index}]`;

  if (!isRecord(value)) throw modelPackError(`${where} must be an object`);
  if (value.kind !== undefined) return checkArchive(value, where);

  const extra = unknownField(value, FILE_FIELDS);

  if (extra !== undefined) {
    throw modelPackError(`${where} has the unknown field ${show(extra)}`);
  }

  const kept = checkKept(value, where);

  return { address: checkAddress(value.address, kept.path), ...kept };
};

const checkFiles = (value: unknown): ModelEntry[] => {
  if (!Array.isArray(value) || value.length === 0) {
    throw modelPackError("files must be a list of at least one file");
  }
  if (value.length > MAX_MODEL_FILES) {
    throw modelPackError(`files may list at most ${MAX_MODEL_FILES} files`);
  }

  const entries = (value as unknown[]).map(checkEntry);
  const kept = cachedModelFiles({ files: entries });
  const paths = new Set<string>();

  if (kept.length > MAX_MODEL_FILES) {
    throw modelPackError(`a model pack keeps at most ${MAX_MODEL_FILES} files`);
  }

  [
    ...kept.map(({ path }) => path),
    ...entries.flatMap((entry) => ("kind" in entry ? [entry.path] : [])),
  ].forEach((path) => {
    if (paths.has(path)) throw modelPackError(`${path} is listed twice`);

    paths.add(path);
  });

  const libraries = kept.filter(({ role }) => role === MODEL_LIB_ROLE);

  if (libraries.length !== 1) {
    throw modelPackError(
      `exactly one file must have the role "${MODEL_LIB_ROLE}" (the model's library); ${libraries.length} do`
    );
  }
  if (!libraries[0].path.endsWith(".wasm")) {
    throw modelPackError("the model's library must be a .wasm file");
  }

  const keptPaths = new Set(kept.map(({ path }) => path));

  [MODEL_CONFIG_FILE, MODEL_TENSOR_CACHE_FILE].forEach((needed) => {
    if (!keptPaths.has(needed)) {
      throw modelPackError(`${needed} is missing: web-llm reads it first`);
    }
  });

  return entries;
};

export const parseModelManifest = (value: unknown): ModelManifest => {
  if (!isRecord(value)) {
    throw modelPackError("a model pack's manifest must be a JSON object");
  }

  const extra = unknownField(value, MANIFEST_FIELDS);

  if (extra !== undefined) {
    throw modelPackError(`the manifest has the unknown field ${show(extra)}`);
  }

  const {
    description,
    engine,
    files,
    id,
    kind,
    licence,
    licenceFile,
    name,
    publisher,
    signature,
    totalBytes,
    version,
  } = value;

  if (kind !== MODEL_PACK_KIND) {
    throw modelPackError(`kind must be "${MODEL_PACK_KIND}"`);
  }
  if (typeof id !== "string" || !APP_ID_PATTERN.test(id)) {
    throw modelPackError(
      "id must be 2 to 63 characters of a-z, 0-9, '.' or '-', starting with a letter or digit"
    );
  }
  if (!isLine(name, NAME_MAX_LENGTH)) {
    throw modelPackError(
      `name must be one line of at most ${NAME_MAX_LENGTH} characters`
    );
  }
  if (typeof version !== "string" || !VERSION_PATTERN.test(version)) {
    throw modelPackError(
      "version must be 1 to 32 letters, digits, '.' or '-', starting with a letter or digit"
    );
  }
  if (!isLine(publisher, PUBLISHER_MAX_LENGTH)) {
    throw modelPackError(
      `publisher must be one line of at most ${PUBLISHER_MAX_LENGTH} characters`
    );
  }
  if (!isLine(licence, LICENCE_MAX_LENGTH)) {
    throw modelPackError(
      `licence must be one line of at most ${LICENCE_MAX_LENGTH} characters`
    );
  }
  if (
    description !== undefined &&
    !isLine(description, DESCRIPTION_MAX_LENGTH)
  ) {
    throw modelPackError(
      `description must be one line of at most ${DESCRIPTION_MAX_LENGTH} characters`
    );
  }

  const checkedEngine = checkEngine(engine);
  const checkedFiles = checkFiles(files);
  const keptFiles = cachedModelFiles({ files: checkedFiles });
  const sum = keptFiles.reduce((total, { size }) => total + size, 0);

  if (!Number.isSafeInteger(totalBytes) || totalBytes !== sum) {
    throw modelPackError(
      `totalBytes must be the sum of the sizes of the files kept (${sum})`
    );
  }
  if (licenceFile !== undefined) {
    const file = keptFiles.find(({ path }) => path === licenceFile);

    if (!file || file.role === MODEL_LIB_ROLE) {
      throw modelPackError(
        `licenceFile ${show(licenceFile)} must name one of the files`
      );
    }
    if (file.size > MAX_LICENCE_FILE_BYTES) {
      throw modelPackError(
        `the licence file may be at most ${MAX_LICENCE_FILE_BYTES} bytes`
      );
    }
  }

  return {
    ...(description !== undefined && { description }),
    engine: checkedEngine,
    files: checkedFiles,
    id,
    kind: MODEL_PACK_KIND,
    licence,
    ...(licenceFile !== undefined && { licenceFile: licenceFile as string }),
    name,
    publisher,
    signature: checkSignatureField(signature),
    totalBytes: sum,
    version,
  };
};

export const unsignedModelManifest = ({
  signature: _signature,
  ...unsigned
}: ModelManifest): Omit<ModelManifest, "signature"> => unsigned;

export const modelSignedBytes = (
  manifest: ModelManifest
): Uint8Array<ArrayBuffer> =>
  utf8Encode(canonicalJson(unsignedModelManifest(manifest)));

const defaultSubtle = (): SubtleCrypto | undefined =>
  typeof crypto === "object" && crypto ? crypto.subtle : undefined;

export const verifyModelManifest = async (
  value: unknown,
  { expectedPublisherKey, subtle = defaultSubtle() }: VerifyModelOptions = {}
): Promise<VerifiedModelPack> => {
  const manifest = parseModelManifest(value);
  const { publicKey, signature } = manifest.signature;

  if (!subtle) {
    throw modelPackError(
      "signatures cannot be checked on this page: browsers offer Web Crypto only to pages opened over HTTPS or from localhost"
    );
  }

  let key: CryptoKey;

  try {
    key = await subtle.importKey(
      "raw",
      base64UrlDecode(publicKey),
      { name: "Ed25519" },
      false,
      ["verify"]
    );
  } catch {
    throw modelPackError(
      "this browser cannot check Ed25519 signatures, so the model pack cannot be verified"
    );
  }

  let valid: boolean;

  try {
    valid = await subtle.verify(
      { name: "Ed25519" },
      key,
      base64UrlDecode(signature),
      modelSignedBytes(manifest)
    );
  } catch {
    valid = false;
  }

  if (!valid) {
    throw modelPackError("the model pack's signature does not verify");
  }
  if (
    expectedPublisherKey !== undefined &&
    expectedPublisherKey !== publicKey
  ) {
    throw modelPackError(
      "the model pack is signed with a different key than the one the catalog lists"
    );
  }

  return {
    fingerprint: keyFingerprint(publicKey),
    manifest,
    publisherKey: publicKey,
  };
};

export const modelLibraryFile = (
  manifest: Pick<ModelManifest, "files">
): ModelFile | undefined =>
  cachedModelFiles(manifest).find(({ role }) => role === MODEL_LIB_ROLE);

export const isArchiveEntry = (entry: ModelEntry): entry is ModelArchiveEntry =>
  "kind" in entry;

export const modelLicenceFile = (
  manifest: Pick<ModelManifest, "files" | "licenceFile">
): { entry: ModelEntry; file: ModelFile } | undefined => {
  const { licenceFile } = manifest;

  if (licenceFile === undefined) return undefined;

  for (const entry of manifest.files) {
    const file = isArchiveEntry(entry)
      ? entry.members.find(({ path }) => path === licenceFile)
      : entry.path === licenceFile
        ? entry
        : undefined;

    if (file) return { entry, file };
  }

  return undefined;
};

export const downloadBytes = (manifest: Pick<ModelManifest, "files">): number =>
  manifest.files.reduce((total, { size }) => total + size, 0);
