import {
  downloadFromAutonomi,
  isAutonomiDownloadError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import { type SyncRecord } from "utils/apps/fileSync";
import { LIST_MAGIC, MAX_LIST_PAYLOAD_BYTES } from "utils/apps/listBackup";
import { readListAddress } from "utils/apps/listPointer";
import { type RestoreList, showRestoreList } from "utils/apps/restoreList";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";


export const SNAPSHOT_FORMAT = 1;
export const SNAPSHOT_FILE_NAME = "OS snapshot.json";
export const SNAPSHOT_FOLDER = "/Users/Public/Documents";
export const MAX_SNAPSHOT_FILES = 100_000;

export const NOT_ADDRESS_TEXT =
  "That is not an Autonomi address: 64 hex digits, or an autonomi:// link.";
export const LOADING_TEXT = "Loading the OS snapshot from Autonomi…";
export const NOT_FOUND_TEXT =
  "Nothing is on the Autonomi network at that address, as a file or as a pointer.";
export const PRIVATE_TEXT =
  "That is a private OS snapshot: it is encrypted for the wallet that saved it, and opens only with that wallet connected.";
export const NOT_A_SNAPSHOT_TEXT =
  "The file at that address is not an OS snapshot.";
export const POINTER_ELSEWHERE_TEXT =
  "That pointer leads to a file that is not an OS snapshot.";
export const NOTHING_UPLOADED_TEXT =
  "This OS has no files on Autonomi yet: upload some, and a snapshot of them can be shared.";
export const NO_PUBLIC_FILES_TEXT =
  "The files this OS has on Autonomi are all private, and a public snapshot leaves private files out (their DataMaps are keys): there is nothing to share yet.";
export const loadedText = (files: number): string =>
  `Loaded an OS snapshot of ${files} ${files === 1 ? "file" : "files"}.`;

const HEX64 = /^[\da-f]{64}$/;

export type PublicSyncRecord = Extract<SyncRecord, { address: string }>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const publicRecordsOf = (
  records: Iterable<SyncRecord>
): PublicSyncRecord[] =>
  [...records].filter(
    (record): record is PublicSyncRecord => !isPrivateUpload(record)
  );

const fileOf = (value: unknown): SyncRecord | undefined => {
  if (!isRecord(value)) return undefined;

  const {
    address,
    blake3,
    contentType,
    mtimeMs,
    name,
    path,
    size,
    uploadedAt,
  } = value;

  if (
    typeof address !== "string" ||
    !HEX64.test(address.toLowerCase()) ||
    typeof blake3 !== "string" ||
    !HEX64.test(blake3.toLowerCase()) ||
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.length > 4096 ||
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size < 0
  ) {
    return undefined;
  }

  return {
    address: address.toLowerCase(),
    blake3: blake3.toLowerCase(),
    contentType:
      typeof contentType === "string" && contentType.length <= 200
        ? contentType
        : "application/octet-stream",
    mtimeMs: typeof mtimeMs === "number" && mtimeMs >= 0 ? mtimeMs : 0,
    name:
      typeof name === "string" && name && name.length <= 255
        ? name
        : (path.split("/").pop() ?? path),
    path,
    size,
    uploadedAt:
      typeof uploadedAt === "number" && uploadedAt >= 0 ? uploadedAt : 0,
  };
};

export const publicSnapshotText = (
  records: readonly SyncRecord[],
  title: string,
  savedAt = Date.now()
): string =>
  `${JSON.stringify(
    {
      autonomiOsSnapshot: SNAPSHOT_FORMAT,
      files: publicRecordsOf(records).sort((one, other) =>
        one.path.localeCompare(other.path)
      ),
      savedAt,
      title,
    },
    undefined,
    2
  )}\n`;

export const parsePublicSnapshot = (
  text: string,
  address: string
): RestoreList | string => {
  let json: unknown;

  try {
    json = JSON.parse(text.startsWith("﻿") ? text.slice(1) : text);
  } catch {
    return NOT_A_SNAPSHOT_TEXT;
  }
  if (!isRecord(json) || json.autonomiOsSnapshot !== SNAPSHOT_FORMAT) {
    return NOT_A_SNAPSHOT_TEXT;
  }
  if (!Array.isArray(json.files) || json.files.length > MAX_SNAPSHOT_FILES) {
    return NOT_A_SNAPSHOT_TEXT;
  }

  const byPath = new Map<string, SyncRecord>();

  for (const entry of json.files) {
    const file = fileOf(entry);

    if (!file) {
      return `${NOT_A_SNAPSHOT_TEXT} One of its files is not one the OS can read.`;
    }
    byPath.set(file.path, file);
  }

  return {
    listAddress: address,
    records: [...byPath.values()],
    savedAt: typeof json.savedAt === "number" ? json.savedAt : 0,
    title:
      typeof json.title === "string" && json.title.trim()
        ? json.title.trim().slice(0, 200)
        : "OS snapshot",
    wallet: "",
  };
};

const isMissing = (error: unknown): boolean =>
  isAutonomiDownloadError(error) && error.reason === "not-found";

const startsWithListMagic = (bytes: Uint8Array): boolean =>
  LIST_MAGIC.every((byte, index) => bytes[index] === byte);

export const snapshotAddressOf = (text: string): string | undefined =>
  normalizeAutonomiAddress(
    text.replace(/^\s*(?:autonomi|ant):\/\//i, "").replace(/\/\s*$/, "")
  );

export type SnapshotLoadEnd =
  | { address: string; bytes: Uint8Array; status: "private"; text: string }
  | { list: RestoreList; status: "loaded"; text: string }
  | { status: "failed"; text: string };

export const loadPublicSnapshot = async (
  text: string,
  { signal }: { signal?: AbortSignal } = {}
): Promise<SnapshotLoadEnd> => {
  const address = snapshotAddressOf(text);

  if (!address) return { status: "failed", text: NOT_ADDRESS_TEXT };
  if (!autonomiAllowed()) return { status: "failed", text: AUTONOMI_OFF_TEXT };

  const read = (at: string): Promise<Uint8Array> =>
    downloadFromAutonomi(at, { maxBytes: MAX_LIST_PAYLOAD_BYTES, signal });

  try {
    let bytes: Uint8Array;
    let viaPointer = false;
    let at = address;

    try {
      bytes = await read(address);
    } catch (error) {
      if (!isMissing(error)) throw error;

      const target = await readListAddress(address, { signal }).catch(
        (): undefined => undefined
      );

      if (!target) return { status: "failed", text: NOT_FOUND_TEXT };
      bytes = await read(target);
      at = target;
      viaPointer = true;
    }

    if (startsWithListMagic(bytes)) {
      return { address: at, bytes, status: "private", text: PRIVATE_TEXT };
    }

    const list = parsePublicSnapshot(
      Buffer.from(bytes).toString("utf8"),
      address
    );

    if (typeof list === "string") {
      return {
        status: "failed",
        text: viaPointer ? POINTER_ELSEWHERE_TEXT : list,
      };
    }

    const loaded = loadedText(list.records.length);

    showRestoreList(list, loaded);

    return { list, status: "loaded", text: loaded };
  } catch (error) {
    return {
      status: "failed",
      text: isAutonomiDownloadError(error)
        ? `The OS snapshot could not be loaded: ${error.message}.`
        : "The OS snapshot could not be loaded.",
    };
  }
};
