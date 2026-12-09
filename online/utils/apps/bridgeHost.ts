import { basename, dirname, join } from "path";
import {
  type FilePickerOptions,
  type PickFile,
} from "components/system/Dialogs/FilePicker/types";
import { autonomiAddressOf, isAutonomiScheme } from "utils/apps/autonomiLinks";
import {
  type AutonomiLimits,
  type BridgeAutonomiServices,
  createAutonomiBridge,
} from "utils/apps/bridgeAutonomi";
import {
  cleanText,
  FILE_MAX_BYTES,
  formatSize,
  hasHiddenCharacter,
  isNotThere,
  readNothing,
  sanitizeFileName,
  toArrayBuffer,
  toBytes,
} from "utils/apps/bridgeData";
import {
  createDownloadsBridge,
  DOWNLOAD_LABEL,
} from "utils/apps/bridgeDownloads";
import {
  createFolderBridge,
  type FolderServices,
} from "utils/apps/bridgeFolders";
import {
  createMediaBridge,
  type MediaLimits,
  type MediaSurface,
} from "utils/apps/bridgeMedia";
import {
  appDataFolder,
  type FileHandleEntry,
  type FileHandleTable,
  isProtectedPath,
  isUnderFolder,
} from "utils/apps/fileHandles";
import { type FolderHandleTable } from "utils/apps/folderGrants";
import {
  type AppManifest,
  type AutoAcceptKey,
  type Grants,
  isGranted,
  isPackPath,
  normalizeHost,
  type PermissionKey,
  storageQuota,
} from "utils/apps/manifest";
import {
  type AppDefaultCatalog,
  type AppNoticeEnd,
  BRIDGE_LIMITS,
  BRIDGE_VERSION,
  type BridgeError,
  bridgeError,
  type BridgeEvent,
  type BridgeMethod,
  type BridgeRequest,
  type BridgeResponse,
  type CatalogsDefaultsResult,
  type CatalogsEditResult,
  type FolderPlace,
  type FsStatResult,
  isBridgeError,
  isBridgeRequest,
  type LaunchFile,
  type LaunchInfo,
  type LaunchLink,
  NOTICE_ACTION_MAX_LENGTH,
  NOTICE_TEXT_MAX_LENGTH,
  type NoticeShowResult,
  type PickedFile,
  type PickSaveResult,
  type ShareLinkResult,
  type StorageEstimateResult,
  type StorageFullResult,
} from "utils/apps/protocol";
import { checkedLink, shareBaseFor, shareUrlFor } from "utils/apps/shareLinks";
import {
  confirmsStorageFull,
  formatStorageSize,
} from "utils/apps/storageLimit";
import { INTERNET_OFF_TEXT, internetAllowed } from "utils/connections";


export type BridgeApp = {
  grants: Grants;
  identity: string;
  manifest: AppManifest;
};

export type BridgeFileStats = {
  isDirectory: boolean;
  modified: number;
  size: number;
};

export type BridgeFileSystem = {
  deletePath: (path: string) => Promise<boolean>;
  exists: (path: string) => Promise<boolean>;
  mkdirRecursive: (path: string) => Promise<void>;
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Uint8Array>;
  stat: (path: string) => Promise<BridgeFileStats>;
  updateFolder?: (
    folder: string,
    newFile?: string,
    oldFile?: string
  ) => unknown;
  writeFile: (
    path: string,
    data: Uint8Array,
    overwrite: boolean
  ) => Promise<boolean>;
};

export type BridgeStorage = {
  get: (key: string) => Promise<string | undefined>;
  keys: () => Promise<string[]>;
  remove: (key: string) => Promise<number | undefined>;
  set: (key: string, value: string, otherBytes: number) => Promise<number>;
  size: () => Promise<number>;
};

export type BridgeCatalogServices = {
  defaults: (app: string) => Promise<
    (Pick<AppDefaultCatalog, "id" | "kind" | "text" | "title"> & {
      autonomi?: string;
    })[]
  >;
  hidden: (app: string) => ReadonlySet<string>;
  hide: (app: string, id: string) => void;
  show: (app: string, id: string) => void;
  subscribe: (listener: () => void) => () => void;
};

export type BridgeServices = {
  autoAccepted?: (key: AutoAcceptKey) => boolean;
  autonomi?: BridgeAutonomiServices;
  catalogs?: BridgeCatalogServices;
  fileHandles?: FileHandleTable;
  files?: BridgeFileSystem;
  folderHandles?: FolderHandleTable;
  folders?: FolderServices;
  getGrants?: () => Grants;
  media?: MediaSurface;
  readPackFile: (path: string) => Promise<Blob | undefined>;
  recordWrite?: (path: string) => Promise<void>;
  storage: BridgeStorage;
  storageLimit?: () => Promise<number>;
};

export type StorageFullUsage = { limit: number; used: number };

export type BridgeHostCallbacks = {
  close: () => void;
  hello?: () => void;
  resize?: (size: {
    height: number;
    width: number;
  }) => { height: number; width: number } | undefined;
  setFullscreen?: (on: boolean) => boolean | Promise<boolean>;
  setPeekImage: (dataUrl: string) => void;
  setTitle: (title: string) => void;
  storageFull?: (usage: StorageFullUsage) => void;
  terminate: (reason: string) => void;
};

export type OsQuestion = {
  onYes?: () => void;
  yes: string;
};

export type BridgeUi = {
  alert: (message: string) => Promise<void> | void;
  confirm: (
    message: string,
    question?: OsQuestion
  ) => boolean | Promise<boolean>;
  endNotice?: (id: string, end: "closed" | "replaced") => void;
  hasUserActivation: () => boolean;
  openAutonomi?: (address: string) => void;
  openCatalogEditor?: (path: string) => void;
  openFolder?: (folder: string) => void;
  openUrl: (url: string) => void;
  pickFile?: PickFile;
  prompt: (
    message: string,
    defaultValue: string
  ) => null | Promise<null | string> | string;
  saveFile: (name: string, blob: Blob) => void;
  setUnsaved?: (unsaved: { what?: string } | undefined) => void;
  share?: (link: LaunchLink) => void;
  showNotice?: (notice: AppNotice) => void;
  updateNotice?: (
    id: string,
    patch: Partial<Pick<AppNotice, "progress" | "text">>
  ) => void;
  writeClipboard: (text: string) => Promise<void>;
};

export type AppNotice = {
  action?: string;
  id: string;
  onAction?: () => void;
  onEnd: (end: AppNoticeEnd) => void;
  persistent?: true;
  progress?: number;
  text: string;
};

export type BridgeLimits = AutonomiLimits &
  MediaLimits & {
    activationWaitMs: number;
    autonomiDownloadFiles: number;
    burstMessages: number;
    closingDeadlineMs: number;
    maxMessageBytes: number;
    messagesPerSecond: number;
    noticesPerMinute: number;
  };

export type BridgeHostOptions = {
  app: BridgeApp;
  callbacks: BridgeHostCallbacks;
  limits?: Partial<BridgeLimits>;
  now?: () => number;
  osOrigin: string;
  port: MessagePort;
  services: BridgeServices;
  ui?: BridgeUi;
};

export type BridgeHost = {
  dispose: () => void;
  requestClose: (deadlineMs?: number) => Promise<void>;
  send: (event: BridgeEvent) => void;
  sendInit: (info: LaunchInfo) => void;
};

export const TITLE_MAX_LENGTH = 200;
export const UNSAVED_WHAT_MAX_LENGTH = 120;
export const DIALOG_TEXT_MAX_LENGTH = 2000;
export const LINK_MAX_LENGTH = 2048;
export const CLIPBOARD_MAX_LENGTH = 1024 * 1024;
export const PEEK_IMAGE_MAX_LENGTH = 2 * 1024 * 1024;
export const STORAGE_KEY_MAX_LENGTH = 1024;
export const WINDOW_SIZE_MIN = 100;
export const WINDOW_SIZE_MAX = 4096;
export const PICK_MAX_FILES = 32;
export const APP_DATA_PATH_MAX_LENGTH = 256;
export const PACK_CATALOG_MAX_BYTES = 16 * 1024 ** 2;
const CATALOG_FILE_NAME = /\.json$/i;
export const APP_DATA_PATH_MAX_SEGMENTS = 8;
export const APP_DATA_MAX_ENTRIES = 10_000;

const MAX_QUEUE_LENGTH = 2048;
const MAX_MESSAGE_NODES = 100_000;
const ACTIVATION_POLL_MS = 10;
const LINK_DATA_WARNING_LENGTH = 64;
const LINK_SHOWN_LENGTH = 300;
const DOWNLOAD_URL_LIFETIME_MS = 30_000;

const LARGE_FILE_METHODS: Partial<
  Record<
    BridgeMethod,
    {
      blob?: true;
      files?: true;
      limit: (limits: BridgeLimits) => number;
      permissions: PermissionKey[];
    }
  >
> = {
  "autonomi.pointer.create": {
    limit: ({ autonomiUploadBytes }) => autonomiUploadBytes,
    permissions: ["autonomi.upload"],
  },
  "autonomi.pointer.update": {
    limit: ({ autonomiUploadBytes }) => autonomiUploadBytes,
    permissions: ["autonomi.upload"],
  },
  "autonomi.upload": {
    blob: true,
    limit: ({ autonomiUploadBytes }) => autonomiUploadBytes,
    permissions: ["autonomi.upload"],
  },
  "autonomi.uploadFiles": {
    blob: true,
    files: true,
    limit: ({ autonomiUploadBytes }) => autonomiUploadBytes,
    permissions: ["autonomi.upload"],
  },
  "download.save": { limit: () => FILE_MAX_BYTES, permissions: ["downloads"] },
  "folder.write": {
    limit: () => FILE_MAX_BYTES,
    permissions: ["files.folder"],
  },
  "fs.create": { limit: () => FILE_MAX_BYTES, permissions: ["storage"] },
  "fs.write": {
    limit: () => FILE_MAX_BYTES,
    permissions: ["files", "files.folder", "storage"],
  },
  "pick.save": { limit: () => FILE_MAX_BYTES, permissions: ["files"] },
};

const DIALOG_METHODS = new Set<BridgeMethod>([
  "dialog.alert",
  "dialog.confirm",
  "dialog.prompt",
  "pick.folder",
  "pick.open",
  "pick.save",
]);
const NETWORK_METHODS = new Set<BridgeMethod>([
  "autonomi.download",
  "autonomi.downloadFiles",
  "autonomi.frame",
  "autonomi.head",
  "autonomi.pointer.create",
  "autonomi.pointer.resolve",
  "autonomi.pointer.update",
  "autonomi.upload",
  "autonomi.uploadFiles",
  "media.open",
  "media.play",
]);

const GRANT_FOR_METHOD: Partial<Record<BridgeMethod, PermissionKey>> = {
  "autonomi.ack": "autonomi.upload",
  "autonomi.antFile": "autonomi.read",
  "autonomi.download": "autonomi.read",
  "autonomi.downloadFiles": "autonomi.read",
  "autonomi.frame": "autonomi.read",
  "autonomi.head": "autonomi.read",
  "autonomi.outcomes": "autonomi.upload",
  "autonomi.pointer.create": "autonomi.upload",
  "autonomi.pointer.resolve": "autonomi.read",
  "autonomi.pointer.update": "autonomi.upload",
  "autonomi.upload": "autonomi.upload",
  "autonomi.uploadFiles": "autonomi.upload",
  "clipboard.write": "clipboard.write",
  "dialog.alert": "dialogs",
  "dialog.confirm": "dialogs",
  "dialog.prompt": "dialogs",
  "download.save": "downloads",
  "folder.create": "files.folder",
  "folder.delete": "files.folder",
  "folder.fileHandle": "files.folder",
  "folder.granted": "files.folder",
  "folder.list": "files.folder",
  "folder.read": "files.folder",
  "folder.stat": "files.folder",
  "folder.write": "files.folder",
  "fs.create": "storage",
  "media.close": "autonomi.read",
  "media.frame": "autonomi.read",
  "media.fullscreen": "fullscreen",
  "media.open": "autonomi.read",
  "media.pause": "autonomi.read",
  "media.place": "autonomi.read",
  "media.play": "autonomi.read",
  "media.seek": "autonomi.read",
  "media.set": "autonomi.read",
  "media.state": "autonomi.read",
  "notice.close": "dialogs",
  "notice.show": "dialogs",
  "pick.folder": "files.folder",
  "pick.open": "files",
  "pick.save": "files",
  "shell.open": "links",
  "storage.estimate": "storage",
  "storage.full": "storage",
  "storage.get": "storage",
  "storage.keys": "storage",
  "storage.remove": "storage",
  "storage.set": "storage",
  "window.setFullscreen": "fullscreen",
};

export {
  FILE_MAX_BYTES,
  FILE_NAME_MAX_LENGTH,
  formatSize,
  sanitizeFileName,
  toArrayBuffer,
  toBytes,
} from "utils/apps/bridgeData";
export { bridgeError } from "utils/apps/protocol";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const valueParam = (params: unknown, key: string): unknown =>
  isRecord(params) ? params[key] : params;

const truncate = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

export const sanitizeTitle = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;

  return truncate(
    cleanText(value).replace(/\s+/g, " ").trim(),
    TITLE_MAX_LENGTH
  );
};

export const sanitizeUnsavedWhat = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;

  return truncate(
    cleanText(value).replace(/\s+/g, " ").trim(),
    UNSAVED_WHAT_MAX_LENGTH
  );
};

export const sanitizeDialogText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;

  return truncate(
    cleanText(value).replace(/\r\n?/g, "\n").trim(),
    DIALOG_TEXT_MAX_LENGTH
  );
};

const PRIVATE_IPV4 =
  /^(?:0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];
const IPV6_GROUP = /^[\da-f]{1,4}$/;

const ipv6Groups = (literal: string): number[] | undefined => {
  const halves = literal.split("::");

  if (halves.length > 2) return undefined;

  const [head, tail] = halves.map((half) => (half ? half.split(":") : []));
  const missing = 8 - head.length - (tail?.length ?? 0);
  const groups =
    tail === undefined
      ? head
      : [...head, ...Array.from({ length: missing }, () => "0"), ...tail];

  return missing >= 0 &&
    groups.length === 8 &&
    groups.every((group) => IPV6_GROUP.test(group))
    ? groups.map((group) => Number.parseInt(group, 16))
    : undefined;
};

const isLocalIpv6 = (literal: string): boolean => {
  const groups = ipv6Groups(literal);

  if (!groups) return true;

  const [first, second] = groups;
  const zeroFrom = (start: number, end: number): boolean =>
    groups.slice(start, end).every((group) => group === 0);
  const carriedIpv4 = groups
    .slice(6)
    .flatMap((group) => [Math.floor(group / 256), group % 256])
    .join(".");
  const carriesIpv4 =
    zeroFrom(0, 6) ||
    (zeroFrom(0, 5) && groups[5] === 0xffff) ||
    (zeroFrom(0, 4) && groups[4] === 0xffff && groups[5] === 0) ||
    (first === 0x64 && second === 0xff9b && zeroFrom(2, 6));

  return (
    (first >= 0xfe80 && first <= 0xfeff) ||
    (first >= 0xfc00 && first <= 0xfdff) ||
    (carriesIpv4 && PRIVATE_IPV4.test(carriedIpv4))
  );
};

const comparableHost = (hostname: string): string =>
  hostname.toLowerCase().replace(/\.$/, "");

export const isLocalHostName = (hostname: string): boolean => {
  const host = comparableHost(hostname);

  if (host === "localhost" || host === "0.0.0.0") return true;
  if (LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (PRIVATE_IPV4.test(host)) return true;
  if (host.startsWith("[")) return isLocalIpv6(host.slice(1, -1));

  return false;
};

export type LinkCheck = { ok: false; reason: string } | { ok: true; url: URL };

export const checkExternalUrl = (
  value: unknown,
  osOrigin: string
): LinkCheck => {
  if (typeof value !== "string") return { ok: false, reason: "not text" };
  if (value.length > LINK_MAX_LENGTH) return { ok: false, reason: "too long" };
  if (/\s/.test(value) || hasHiddenCharacter(value)) {
    return { ok: false, reason: "contains whitespace or hidden characters" };
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "not an absolute URL" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "only http and https links can be opened" };
  }
  if (url.username !== "" || url.password !== "") {
    return { ok: false, reason: "links may not carry credentials" };
  }
  if (url.href.length > LINK_MAX_LENGTH) {
    return { ok: false, reason: "too long" };
  }
  if (isLocalHostName(url.hostname)) {
    return { ok: false, reason: "local addresses cannot be opened" };
  }

  let osHostName = "";

  try {
    osHostName = comparableHost(new URL(osOrigin).hostname);
  } catch {
    // empty
  }

  if (osHostName && comparableHost(url.hostname) === osHostName) {
    return { ok: false, reason: "links to the OS itself cannot be opened" };
  }

  return { ok: true, url };
};

export const describeLink = (appName: string, url: URL): string => {
  const carriesData =
    url.search.length + url.hash.length > LINK_DATA_WARNING_LENGTH;

  return [
    `${appName} wants to open a link to:`,
    url.host,
    truncate(url.href, LINK_SHOWN_LENGTH),
    ...(carriesData ? ["This link may carry data from the app."] : []),
    "Open it in a new tab?",
  ].join("\n\n");
};

const PEEK_IMAGE_PATTERN =
  /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

export const isPeekImage = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= PEEK_IMAGE_MAX_LENGTH &&
  PEEK_IMAGE_PATTERN.test(value);

const clampSize = (size: number): number =>
  Math.min(WINDOW_SIZE_MAX, Math.max(WINDOW_SIZE_MIN, Math.round(size)));

export const clampWindowSize = (
  value: unknown
): { height: number; width: number } | undefined => {
  if (!isRecord(value)) return undefined;

  const { height, width } = value;

  if (
    typeof height !== "number" ||
    typeof width !== "number" ||
    !Number.isFinite(height) ||
    !Number.isFinite(width)
  ) {
    return undefined;
  }

  return { height: clampSize(height), width: clampSize(width) };
};

const isStorageKey = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= STORAGE_KEY_MAX_LENGTH;

const isQuotaError = (error: unknown): boolean =>
  (error instanceof Error &&
    (error.name === "QuotaExceededError" || /quota/i.test(error.message))) ||
  (isRecord(error) && error.code === "quota");

export const UNSUPPORTED_MESSAGE_BYTES = -1;

const isPlainObject = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value) as unknown;

  return prototype === Object.prototype || prototype === null;
};

export const estimateMessageBytes = (
  value: unknown,
  limit = Number.POSITIVE_INFINITY,
  walked?: { nodes: number }
): number => {
  const seen = new Set<object>();
  const stack: unknown[] = [value];
  const counted = walked ?? { nodes: 0 };
  let total = 0;

  counted.nodes = 1;

  while (stack.length > 0 && total <= limit) {
    const item = stack.pop();

    if (typeof item === "string") {
      total += item.length * 2;
    } else if (typeof item === "number" || typeof item === "boolean") {
      total += 8;
    } else if (typeof item === "object" && item !== null) {
      if (!seen.has(item)) {
        seen.add(item);

        if (item instanceof ArrayBuffer || ArrayBuffer.isView(item)) {
          total += item.byteLength;
        } else if (typeof Blob !== "undefined" && item instanceof Blob) {
          total += item.size;
        } else if (Array.isArray(item)) {
          counted.nodes += item.length;
          if (counted.nodes > MAX_MESSAGE_NODES) {
            return Number.POSITIVE_INFINITY;
          }
          total += item.length * 8;
          for (let index = 0; index < item.length; index += 1) {
            stack.push((item as unknown[])[index]);
          }
        } else if (isPlainObject(item)) {
          for (const key in item) {
            if (Object.hasOwn(item, key)) {
              counted.nodes += 1;
              if (counted.nodes > MAX_MESSAGE_NODES) {
                return Number.POSITIVE_INFINITY;
              }
              total += key.length * 2;
              stack.push((item as Record<string, unknown>)[key]);
            }
          }
        } else {
          return UNSUPPORTED_MESSAGE_BYTES;
        }
      }
    } else if (item !== undefined && item !== null) {
      return UNSUPPORTED_MESSAGE_BYTES;
    }
  }

  return total;
};

export type TokenBucket = { take: () => boolean };

export const createTokenBucket = (
  capacity: number,
  perSecond: number,
  now: () => number = () => performance.now()
): TokenBucket => {
  let tokens = capacity;
  let last = now();

  return {
    take: (): boolean => {
      const time = now();

      tokens = Math.min(
        capacity,
        tokens + (Math.max(0, time - last) / 1000) * perSecond
      );
      last = time;

      if (tokens < 1) return false;

      tokens -= 1;

      return true;
    },
  };
};

const toBlob = (bytes: unknown): Blob | undefined => {
  if (typeof Blob !== "undefined" && bytes instanceof Blob) {
    return new Blob([bytes], { type: "application/octet-stream" });
  }
  if (bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes)) {
    return new Blob([bytes as BlobPart], { type: "application/octet-stream" });
  }

  return undefined;
};

export const appDataPathFor = (
  identity: string,
  relativePath: unknown
): string | undefined => {
  const folder = appDataFolder(identity);

  if (
    !folder ||
    typeof relativePath !== "string" ||
    relativePath.length === 0 ||
    relativePath.length > APP_DATA_PATH_MAX_LENGTH
  ) {
    return undefined;
  }

  const segments = relativePath.split("/");

  if (
    segments.length > APP_DATA_PATH_MAX_SEGMENTS ||
    !segments.every((segment) => sanitizeFileName(segment) === segment)
  ) {
    return undefined;
  }

  const path = join(folder, ...segments);

  return isUnderFolder(path, folder) ? path : undefined;
};

export type AppDataFolderUsage = {
  bytes: number;
  complete: boolean;
  entries: number;
};

const isByteCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

const storageFull = (limit: number): BridgeError =>
  bridgeError(
    "quota",
    `the app's storage is full (its settings and files may take ${formatStorageSize(limit)})`
  );

export const measureAppDataFolder = async (
  files: Pick<BridgeFileSystem, "exists" | "readdir" | "stat">,
  folder: string
): Promise<AppDataFolderUsage> => {
  const usage: AppDataFolderUsage = { bytes: 0, complete: true, entries: 0 };

  if (!(await files.exists(folder))) return usage;

  const pending = [folder];

  while (pending.length > 0) {
    const directory = pending.pop() as string;
    // eslint-disable-next-line no-await-in-loop
    const names = await files.readdir(directory);

    for (const name of names) {
      const path = join(directory, name);

      if (dirname(path) === directory && basename(path) === name) {
        usage.entries += 1;
        if (usage.entries > APP_DATA_MAX_ENTRIES) {
          return { ...usage, complete: false };
        }

        // eslint-disable-next-line no-await-in-loop
        const stats = await files.stat(path);

        if (stats.isDirectory) pending.push(path);
        else if (isByteCount(stats.size)) usage.bytes += stats.size;
      }
    }
  }

  return usage;
};

type AppDataUsage = {
  folder?: AppDataFolderUsage;
  settings?: number;
};

const appDataUsage = new Map<string, AppDataUsage>();
const appDataQueues = new Map<string, Promise<void>>();

const settled = (): void => undefined;

const startAppDataSession = (identity: string): AppDataUsage => {
  const usage = appDataUsage.get(identity) ?? {};

  usage.folder = undefined;
  usage.settings = undefined;
  appDataUsage.set(identity, usage);

  return usage;
};

const queueAppDataChange = <T>(
  identity: string,
  change: () => Promise<T>
): Promise<T> => {
  const run = (appDataQueues.get(identity) ?? Promise.resolve()).then(change);

  appDataQueues.set(identity, run.then(settled, settled));

  return run;
};

const existingFileSize = async (
  files: BridgeFileSystem,
  path: string
): Promise<number | undefined> => {
  if (!(await files.exists(path))) return undefined;

  let stats: BridgeFileStats;

  try {
    stats = await files.stat(path);
  } catch {
    throw bridgeError("not-found", `${basename(path)} does not exist`);
  }

  if (stats.isDirectory) {
    throw bridgeError("bad-request", `${basename(path)} is a folder`);
  }

  return isByteCount(stats.size) ? stats.size : 0;
};

export const typesForName = (name: string): string[] => {
  const extension = /\.[a-z0-9]{1,10}$/i.exec(name)?.[0].toLowerCase();

  return extension ? [extension] : [];
};

export const pickTypes = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .filter(
          (type): type is string =>
            typeof type === "string" && /^\.[a-z0-9]{1,10}$/i.test(type)
        )
        .map((type) => type.toLowerCase())
        .slice(0, 64)
    : [];

export const browserBridgeUi = (): BridgeUi => ({
  // eslint-disable-next-line no-alert
  alert: (message) => window.alert(message),
  // eslint-disable-next-line no-alert
  confirm: (message) => window.confirm(message),
  hasUserActivation: () => {
    const { userActivation } = navigator as { userActivation?: UserActivation };

    return userActivation?.isActive ?? false;
  },
  openUrl: (url) => {
    window.open(url, "_blank", "noopener,noreferrer");
  },
  // eslint-disable-next-line no-alert
  prompt: (message, defaultValue) => window.prompt(message, defaultValue),
  saveFile: (name, blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = name;
    link.rel = "noopener";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
  },
  writeClipboard: (text) => navigator.clipboard.writeText(text),
});

type Outcome = { result?: unknown; transfer?: Transferable[] };

const sharedLink = (params: unknown): LaunchLink => {
  const given = isRecord(params) ? params : {};

  if (given.address === undefined && given.playlist === undefined) {
    throw bridgeError("bad-request", "a link names an address or a playlist");
  }

  const link = checkedLink(given);

  if (
    !link ||
    (given.address !== undefined && !link.address) ||
    (given.playlist !== undefined && !link.playlist)
  ) {
    throw bridgeError("bad-request", "an address is 64 hex digits");
  }

  return link;
};

const text = (params: unknown, key: string): string => {
  const value = valueParam(params, key);

  if (typeof value !== "string") {
    throw bridgeError("bad-request", `${key} must be text`);
  }

  return value;
};

const dialogText = (params: unknown): string =>
  sanitizeDialogText(text(params, "message")) ?? "";

const noticeText = (value: unknown, name: string, max: number): string => {
  const line =
    typeof value === "string"
      ? cleanText(value).replace(/\s+/g, " ").trim()
      : "";

  if (line.length === 0 || line.length > max) {
    throw bridgeError(
      "bad-request",
      `${name} must be text of 1 to ${max} characters`
    );
  }

  return line;
};

const noticeOf = (params: unknown): { action?: string; text: string } => {
  const { action, text: words } = isRecord(params) ? params : { text: params };

  return {
    ...(action !== undefined && {
      action: noticeText(action, "action", NOTICE_ACTION_MAX_LENGTH),
    }),
    text: noticeText(words, "text", NOTICE_TEXT_MAX_LENGTH),
  };
};

const MINUTE_MS = 60_000;
let noticesShown = 0;
const noticeTimes = new Map<string, number[]>();

const takeNoticeTurn = (identity: string, at: number, limit: number): void => {
  const recent = (noticeTimes.get(identity) ?? []).filter(
    (time) => at - time < MINUTE_MS
  );

  if (recent.length >= limit) {
    noticeTimes.set(identity, recent);
    throw bridgeError(
      "rate-limited",
      `an app may show at most ${limit} notices a minute`
    );
  }

  noticeTimes.set(identity, [...recent, at]);
};

const storageKey = (params: unknown): string => {
  const key = valueParam(params, "key");

  if (!isStorageKey(key)) {
    throw bridgeError(
      "bad-request",
      `key must be text of 1 to ${STORAGE_KEY_MAX_LENGTH} characters`
    );
  }

  return key;
};

// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;
export const MAX_WAITING_DIALOGS = 8;
export const OPEN_LABEL = "Open";
export const SAVE_LABEL = "Save";

const handleOf = (
  params: unknown,
  handles: FileHandleTable
): [string, FileHandleEntry] => {
  const handle = valueParam(params, "handle");
  const entry = handles.resolve(handle);

  if (!entry) throw bridgeError("not-found", "that file handle is not known");

  return [handle as string, entry];
};

const bytesOf = async (params: unknown): Promise<Uint8Array> => {
  const data = isRecord(params) ? await toBytes(params.bytes) : undefined;

  if (!data) throw bridgeError("bad-request", "bytes must be binary data");
  if (data.byteLength > FILE_MAX_BYTES) {
    throw bridgeError(
      "quota",
      `files over ${formatSize(FILE_MAX_BYTES)} cannot be written`
    );
  }

  return data;
};

export const statForApp = async (
  files: Pick<BridgeFileSystem, "stat">,
  path: string
): Promise<BridgeFileStats> => {
  let stats: BridgeFileStats | undefined;

  try {
    stats = await files.stat(path);
  } catch {
    stats = undefined;
  }

  if (!stats || isNotThere(stats)) {
    throw bridgeError("not-found", `${basename(path)} does not exist`);
  }

  return stats;
};

export const readForApp = async (
  files: Pick<BridgeFileSystem, "readFile" | "stat">,
  path: string
): Promise<Uint8Array> => {
  const stats = await statForApp(files, path);

  if (stats.isDirectory) {
    throw bridgeError("bad-request", `${basename(path)} is a folder`);
  }
  if (stats.size > FILE_MAX_BYTES) {
    throw bridgeError(
      "quota",
      `files over ${formatSize(FILE_MAX_BYTES)} cannot be read`
    );
  }

  let bytes: Uint8Array;

  try {
    bytes = await files.readFile(path);
  } catch {
    throw bridgeError("not-found", `${basename(path)} could not be read`);
  }

  if (readNothing(bytes, stats)) {
    throw bridgeError("not-found", `${basename(path)} could not be read`);
  }

  return bytes;
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

type Yielder = { close: () => void; next: () => Promise<void> };

const createYielder = (): Yielder => {
  const waiting: (() => void)[] = [];
  const wake = (): void => waiting.shift()?.();
  const channel =
    typeof MessageChannel === "undefined" ? undefined : new MessageChannel();

  if (channel) {
    channel.port1.addEventListener("message", wake);
    channel.port1.start();
    (channel.port1 as { unref?: () => void }).unref?.();
  }

  return {
    close: () => {
      if (channel) {
        channel.port1.removeEventListener("message", wake);
        channel.port1.close();
        channel.port2.close();
      }
      while (waiting.length > 0) wake();
    },
    next: () =>
      new Promise((resolve) => {
        waiting.push(resolve);
        if (channel) channel.port2.postMessage(undefined);
        else setTimeout(wake, 0);
      }),
  };
};

export const createBridgeHost = ({
  app,
  callbacks,
  limits: limitOverrides,
  now,
  osOrigin,
  port,
  services,
  ui = browserBridgeUi(),
}: BridgeHostOptions): BridgeHost => {
  const limits: BridgeLimits = { ...BRIDGE_LIMITS, ...limitOverrides };
  const { manifest } = app;
  const bucket = createTokenBucket(
    limits.burstMessages,
    limits.messagesPerSecond,
    now
  );
  const yielder = createYielder();
  const queue: unknown[] = [];
  const listening = new AbortController();
  const running = new AbortController();
  let draining = false;
  let disposed = false;
  const largeMessages = new Map<BridgeMethod, unknown>();
  let closePromise: Promise<void> | undefined;
  let resolveClosed: (() => void) | undefined;
  let stopCatalogChanges: (() => void) | undefined;
  let shownNotice: string | undefined;

  const dispose = (): void => {
    if (disposed) return;

    disposed = true;
    queue.length = 0;
    listening.abort();
    running.abort();
    stopCatalogChanges?.();
    if (shownNotice !== undefined) ui.endNotice?.(shownNotice, "closed");
    port.close();
    yielder.close();
    resolveClosed?.();
  };

  const fail = (reason: string): void => {
    if (disposed) return;

    dispose();
    callbacks.terminate(reason);
  };

  const post = (message: unknown, transfer: Transferable[] = []): void => {
    if (disposed) return;

    try {
      port.postMessage(message, transfer);
    } catch (error) {
      console.error(`[${manifest.name}] bridge message not sent`, error);
    }
  };

  const grantsNow = (): Grants => services.getGrants?.() ?? app.grants;

  const autoAccepted = (key: AutoAcceptKey): boolean =>
    services.autoAccepted?.(key) === true;

  const reachesItself = (url: URL): boolean => {
    const granted = grantsNow();

    if (isGranted(manifest, granted, "internet.any")) return true;
    if (!isGranted(manifest, granted, "internet.hosts")) return false;

    const host = normalizeHost(url.host);
    const hosts =
      manifest.permissions.find(({ key }) => key === "internet.hosts")?.hosts ??
      [];

    return Boolean(host) && hosts.map(normalizeHost).includes(host);
  };

  const requirePermission = (
    key: PermissionKey,
    method: BridgeMethod
  ): void => {
    if (!isGranted(manifest, grantsNow(), key)) {
      throw bridgeError("denied", `${method} needs the "${key}" permission`);
    }
  };

  const requireGrant = (method: BridgeMethod): void => {
    const key = GRANT_FOR_METHOD[method];

    if (key) requirePermission(key, method);
  };

  const requireActivation = async (method: BridgeMethod): Promise<void> => {
    const deadline = Date.now() + limits.activationWaitMs;

    while (!ui.hasUserActivation()) {
      if (disposed || Date.now() >= deadline) {
        throw bridgeError("denied", `${method} needs a recent user gesture`);
      }

      // eslint-disable-next-line no-await-in-loop
      await wait(ACTIVATION_POLL_MS);
    }
  };

  const says = (message: string): string =>
    `${manifest.name} says:\n\n${message}`;

  let lastDialog: Promise<unknown> = Promise.resolve();
  let dialogsWaiting = 0;

  const inTurn = <T>(show: () => Promise<T> | T, unanswered: T): Promise<T> => {
    if (dialogsWaiting >= MAX_WAITING_DIALOGS) {
      throw bridgeError(
        "busy",
        `at most ${MAX_WAITING_DIALOGS} dialogs may wait for an app`
      );
    }

    dialogsWaiting += 1;

    const shown = lastDialog.then(() => (disposed ? unanswered : show()));

    lastDialog = shown.catch(() => {
      // empty
    });

    return shown.finally(() => {
      dialogsWaiting -= 1;
    });
  };

  const shareUrl = (link: LaunchLink): string =>
    shareUrlFor(link, app.identity, shareBaseFor(window.location));

  const ownFolder = appDataFolder(app.identity);
  const isOwnData = (path: string): boolean =>
    Boolean(ownFolder && isUnderFolder(path, ownFolder));

  const fileSystem = (): {
    files: BridgeFileSystem;
    handles: FileHandleTable;
  } => {
    if (!services.files || !services.fileHandles) {
      throw bridgeError("unsupported", "files are not available to this app");
    }

    return { files: services.files, handles: services.fileHandles };
  };

  const picker = (): PickFile => {
    if (!ui.pickFile) {
      throw bridgeError("unsupported", "the file picker is not available");
    }

    return ui.pickFile;
  };

  let dialogOpen = false;

  const askPicker = async (
    options: FilePickerOptions
  ): Promise<null | string[]> => {
    const pickFile = picker();

    if (dialogOpen) {
      throw bridgeError("denied", "a file dialog is already open for this app");
    }

    dialogOpen = true;
    try {
      const paths = await pickFile(options);

      return disposed ? CANCELLED : paths;
    } finally {
      dialogOpen = false;
    }
  };

  const folderBridge = createFolderBridge({
    appName: manifest.name,
    fileSystem,
    folderHandles: services.folderHandles,
    pickFolder: (options) => askPicker(options),
    recordWrite: services.recordWrite,
    requireActivation,
    services: services.folders,
    suggested: manifest.permissions.find(({ key }) => key === "files.folder")
      ?.suggested,
  });

  const requireHandleAccess = async (
    method: BridgeMethod,
    entry: FileHandleEntry
  ): Promise<void> => {
    if (entry.folder !== undefined) {
      requirePermission("files.folder", method);
      await folderBridge.requireGranted(entry.folder);
      if (services.folders?.isMounted(entry.path)) {
        throw bridgeError(
          "denied",
          "that path is outside the folder, or not one an app may use"
        );
      }
      return;
    }

    requirePermission(isOwnData(entry.path) ? "storage" : "files", method);
  };

  const folderPlaceOf = async (
    path: string
  ): Promise<FolderPlace | undefined> => {
    if (!isGranted(manifest, grantsNow(), "files.folder")) return undefined;

    try {
      return await folderBridge.placeOf(path);
    } catch {
      return undefined;
    }
  };

  const writeBytes = async (
    files: BridgeFileSystem,
    path: string,
    data: Uint8Array
  ): Promise<void> => {
    let written = false;

    try {
      written = await files.writeFile(path, data, true);
    } catch (error) {
      console.error(`[${manifest.name}] write failed`, error);
    }

    if (!written) {
      throw bridgeError("internal", `${basename(path)} could not be written`);
    }

    files.updateFolder?.(dirname(path), basename(path));
  };

  const usage = startAppDataSession(app.identity);

  const storageLimitNow = async (): Promise<number> => {
    if (services.storageLimit) {
      try {
        const limit = await services.storageLimit();

        if (isByteCount(limit) && limit > 0) return limit;
      } catch (error) {
        console.error(`[${manifest.name}] storage limit not read`, error);
      }
    }

    return storageQuota(manifest);
  };

  const folderUsage = async (): Promise<AppDataFolderUsage> => {
    if (!usage.folder) {
      if (!services.files || !ownFolder) {
        usage.folder = { bytes: 0, complete: true, entries: 0 };
      } else {
        try {
          usage.folder = await measureAppDataFolder(services.files, ownFolder);
        } catch (error) {
          console.error(`[${manifest.name}] app data not measured`, error);
          throw bridgeError(
            "internal",
            "the app's data folder could not be measured"
          );
        }
      }
    }

    return usage.folder;
  };

  const settingsBytes = async (): Promise<number> => {
    if (usage.settings === undefined) {
      const size = await services.storage.size();

      if (!isByteCount(size)) {
        throw bridgeError(
          "internal",
          "the app's settings could not be measured"
        );
      }

      usage.settings = size;
    }

    return usage.settings;
  };

  const tellFull = (limit: number, used: number): void => {
    try {
      callbacks.storageFull?.({ limit, used });
    } catch (error) {
      console.error(`[${manifest.name}] storage full not shown`, error);
    }
  };

  const newEntriesFor = async (
    files: BridgeFileSystem,
    path: string
  ): Promise<number> => {
    const folder = ownFolder ?? "";
    let entries = 1;

    for (
      let parent = dirname(path);
      isUnderFolder(parent, folder);
      parent = dirname(parent)
    ) {
      // eslint-disable-next-line no-await-in-loop
      if (await files.exists(parent)) break;
      entries += 1;
    }

    return entries;
  };

  const writeAppData = (
    files: BridgeFileSystem,
    path: string,
    data: Uint8Array,
    createFolders: boolean
  ): Promise<void> =>
    queueAppDataChange(app.identity, async () => {
      const folder = await folderUsage();
      const existing = await existingFileSize(files, path);
      const added =
        existing === undefined ? await newEntriesFor(files, path) : 0;
      const grows = data.byteLength - (existing ?? 0);

      if (
        added > 0 &&
        (!folder.complete || folder.entries + added > APP_DATA_MAX_ENTRIES)
      ) {
        throw bridgeError(
          "quota",
          `the app's data folder is full (at most ${APP_DATA_MAX_ENTRIES} files and folders)`
        );
      }
      if (grows > 0) {
        if (!folder.complete) throw storageFull(await storageLimitNow());

        const limit = await storageLimitNow();
        const used = (await settingsBytes()) + folder.bytes;

        if (used + grows > limit) {
          tellFull(limit, used);
          throw storageFull(limit);
        }
      }

      try {
        if (createFolders) await files.mkdirRecursive(dirname(path));
        await writeBytes(files, path, data);
      } catch (error) {
        usage.folder = undefined;
        throw error;
      }

      if (usage.folder === folder) {
        folder.bytes += grows;
        folder.entries += added;
      }
    });

  const writeTo = async (
    files: BridgeFileSystem,
    path: string,
    data: Uint8Array,
    createFolders = false
  ): Promise<void> => {
    if (isOwnData(path)) {
      await writeAppData(files, path, data, createFolders);
    } else {
      if (createFolders) await files.mkdirRecursive(dirname(path));
      await writeBytes(files, path, data);
    }
  };

  const deleteAppData = (
    files: BridgeFileSystem,
    path: string
  ): Promise<void> =>
    queueAppDataChange(app.identity, async () => {
      const { folder } = usage;
      let size: number | undefined;

      if (folder?.complete) {
        try {
          const stats = await files.stat(path);

          size =
            stats.isDirectory || !isByteCount(stats.size)
              ? undefined
              : stats.size;
        } catch {
          size = undefined;
        }
      }

      let deleted = false;

      try {
        deleted = await files.deletePath(path);
      } catch {
        deleted = false;
      }

      if (!deleted) {
        throw bridgeError("internal", `${basename(path)} could not be deleted`);
      }

      if (folder && usage.folder === folder) {
        if (size === undefined) {
          usage.folder = undefined;
        } else {
          folder.bytes = Math.max(0, folder.bytes - size);
          folder.entries = Math.max(0, folder.entries - 1);
        }
      }
    });

  const readAsLaunchFile = async (
    files: BridgeFileSystem,
    handles: FileHandleTable,
    path: string
  ): Promise<LaunchFile> => {
    if (
      typeof path !== "string" ||
      !path.startsWith("/") ||
      (isProtectedPath(path) && !isOwnData(path))
    ) {
      throw bridgeError("denied", "that file cannot be opened by an app");
    }

    const bytes = await readForApp(files, path);

    return {
      bytes: toArrayBuffer(bytes),
      handle: handles.create(path, { writable: false }),
      name: basename(path),
    };
  };

  const openForUpload = async (
    handle: unknown
  ): Promise<{ files: BridgeFileSystem; path: string }> => {
    const { files, handles } = fileSystem();
    const [, entry] = handleOf({ handle }, handles);

    await requireHandleAccess("autonomi.upload", entry);

    return { files, path: entry.path };
  };

  const autonomi = createAutonomiBridge({
    identity: app.identity,
    limits,
    send: (event) => post(event),
    signal: running.signal,
    uploads: services.autonomi && {
      appName: manifest.name,
      fileName: sanitizeFileName,
      openHandle: openForUpload,
      services: services.autonomi,
    },
  });
  const downloads = createDownloadsBridge({
    appName: manifest.name,
    ...(services.files && { files: services.files }),
    identity: app.identity,
    limits,
    locateFolder: (params) => folderBridge.locate(params),
    ...(services.recordWrite && { recordWrite: services.recordWrite }),
    requirePermission,
    send: (event) => post(event),
    track: autonomi.track,
    ui: {
      ask: (message) =>
        autoAccepted("downloads")
          ? Promise.resolve(true)
          : inTurn(() => ui.confirm(message, { yes: DOWNLOAD_LABEL }), false),
      ...(ui.endNotice && { endNotice: ui.endNotice }),
      ...(ui.openFolder && { openFolder: ui.openFolder }),
      saveFile: (name, blob) => ui.saveFile(name, blob),
      ...(ui.showNotice && { showNotice: ui.showNotice }),
      ...(ui.updateNotice && { updateNotice: ui.updateNotice }),
    },
    windowGone: running.signal,
  });
  const media = createMediaBridge({
    identity: app.identity,
    limits,
    send: (event) => post(event),
    signal: running.signal,
    surface: services.media,
    track: autonomi.track,
  });

  const catalogServices = (): BridgeCatalogServices => {
    if (!services.catalogs) {
      throw bridgeError("unsupported", "default catalogs are not available");
    }

    return services.catalogs;
  };

  const packCatalogText = async (path: string): Promise<string | undefined> => {
    const blob = await services.readPackFile(path);

    if (!blob || blob.size > PACK_CATALOG_MAX_BYTES) return undefined;

    const catalogText = Buffer.from(await blob.arrayBuffer()).toString("utf8");

    try {
      JSON.parse(catalogText);
    } catch {
      return undefined;
    }

    return catalogText;
  };

  const appCatalogs = async (): Promise<AppDefaultCatalog[]> => {
    const catalogs = catalogServices();
    const hidden = catalogs.hidden(app.identity);
    const listed: AppDefaultCatalog[] = (
      await catalogs.defaults(app.identity)
    ).map(({ autonomi: uploaded, id, kind, text: catalogText, title }) => ({
      ...(uploaded && { address: uploaded }),
      from: "os",
      hidden: hidden.has(id),
      id,
      kind,
      text: catalogText,
      title,
    }));

    for (const { id, kind, path, title } of manifest.catalogs ?? []) {
      if (!listed.some((catalog) => catalog.id === id)) {
        // eslint-disable-next-line no-await-in-loop
        const catalogText = await packCatalogText(path);

        if (catalogText !== undefined) {
          listed.push({
            from: "pack",
            hidden: hidden.has(id),
            id,
            kind,
            text: catalogText,
            title,
          });
        }
      }
    }

    return listed;
  };

  const appCatalogId = async (params: unknown): Promise<string> => {
    const id = text(params, "id");

    if (!(await appCatalogs()).some((catalog) => catalog.id === id)) {
      throw bridgeError("not-found", "that is not one of the app's catalogs");
    }

    return id;
  };

  if (services.catalogs) {
    const { catalogs } = services;
    const hiddenNow = (): string[] => [...catalogs.hidden(app.identity)].sort();
    let told = hiddenNow().join("\n");

    stopCatalogChanges = catalogs.subscribe(() => {
      const hidden = hiddenNow();

      if (hidden.join("\n") !== told) {
        told = hidden.join("\n");
        post({ hidden, type: "catalogs.change" });
      }
    });
  }

  const handlers: Partial<
    Record<BridgeMethod, (params: unknown) => Outcome | Promise<Outcome>>
  > = {
    ...autonomi.handlers,
    ...downloads.handlers,
    ...media.handlers,
    "media.fullscreen": async (params) => {
      await requireActivation("media.fullscreen");

      const toFullscreen = media.handlers["media.fullscreen"];

      if (!toFullscreen) {
        throw bridgeError("unsupported", "the OS plays no files for this app");
      }

      return toFullscreen(params);
    },
    ...folderBridge.handlers,
    "catalogs.defaults": async () => {
      const result: CatalogsDefaultsResult = { catalogs: await appCatalogs() };

      return { result };
    },
    "catalogs.edit": async (params) => {
      await requireActivation("catalogs.edit");

      const { files, handles } = fileSystem();
      const [, entry] = handleOf(params, handles);

      await requireHandleAccess("catalogs.edit", entry);

      if (!CATALOG_FILE_NAME.test(basename(entry.path))) {
        throw bridgeError(
          "denied",
          "only a catalog, a .json file, can be edited"
        );
      }
      if (!ui.openCatalogEditor) {
        throw bridgeError("unsupported", "catalogs cannot be edited here");
      }

      await statForApp(files, entry.path);
      ui.openCatalogEditor(entry.path);

      const result: CatalogsEditResult = { ok: true };

      return { result };
    },
    "catalogs.hide": async (params) => {
      catalogServices().hide(app.identity, await appCatalogId(params));

      return { result: { ok: true } };
    },
    "catalogs.show": async (params) => {
      catalogServices().show(app.identity, await appCatalogId(params));

      return { result: { ok: true } };
    },
    "clipboard.write": async (params) => {
      await requireActivation("clipboard.write");

      const value = text(params, "text");

      if (value.length > CLIPBOARD_MAX_LENGTH) {
        throw bridgeError("bad-request", "text is too long for the clipboard");
      }

      try {
        await ui.writeClipboard(value);
      } catch {
        throw bridgeError("denied", "the clipboard is not available");
      }

      return {};
    },
    "dialog.alert": async (params) => {
      const message = says(dialogText(params));

      await inTurn(() => ui.alert(message), undefined);

      return {};
    },
    "dialog.confirm": async (params) => {
      const message = says(dialogText(params));

      return { result: await inTurn(() => ui.confirm(message), false) };
    },
    "dialog.prompt": async (params) => {
      const message = says(dialogText(params));
      const defaultValue = isRecord(params)
        ? (params.default ?? params.defaultValue)
        : undefined;

      return {
        result: await inTurn(
          () => ui.prompt(message, sanitizeDialogText(defaultValue) ?? ""),
          CANCELLED
        ),
      };
    },
    "download.save": async (params) => {
      if (!isRecord(params)) {
        throw bridgeError("bad-request", "download.save needs { name, bytes }");
      }

      const name = sanitizeFileName(params.name);
      const blob = toBlob(params.bytes);

      if (!name) {
        throw bridgeError("bad-request", "name is not a usable file name");
      }
      if (!blob) throw bridgeError("bad-request", "bytes must be binary data");

      const saved =
        autoAccepted("downloads") ||
        (await inTurn(
          () =>
            ui.confirm(
              `${manifest.name} wants to save a file:\n\n${name}\n${formatSize(blob.size)}\n\nSave it?`,
              { yes: SAVE_LABEL }
            ),
          false
        ));

      if (saved) ui.saveFile(name, blob);

      return { result: saved };
    },
    "fs.create": async (params) => {
      const { files, handles } = fileSystem();
      const path = appDataPathFor(
        app.identity,
        isRecord(params) ? params.path : undefined
      );

      if (!path) {
        throw bridgeError(
          "bad-request",
          "path must be a plain relative path inside the app's data folder"
        );
      }

      const data = await bytesOf(params);

      await services.recordWrite?.(path);
      await writeTo(files, path, data, true);

      return { result: { handle: handles.create(path, { writable: true }) } };
    },
    "fs.delete": async (params) => {
      const { files, handles } = fileSystem();
      const [handle, entry] = handleOf(params, handles);

      if (!isOwnData(entry.path)) {
        throw bridgeError(
          "denied",
          "only files in the app's data folder can be deleted"
        );
      }

      requirePermission("storage", "fs.delete");

      await deleteAppData(files, entry.path);

      handles.revoke(handle);
      files.updateFolder?.(dirname(entry.path), "", basename(entry.path));

      return { result: { ok: true } };
    },
    "fs.read": async (params) => {
      const { files, handles } = fileSystem();
      const [, entry] = handleOf(params, handles);

      await requireHandleAccess("fs.read", entry);

      const buffer = toArrayBuffer(await readForApp(files, entry.path));

      return { result: buffer, transfer: [buffer] };
    },
    "fs.stat": async (params) => {
      const { files, handles } = fileSystem();
      const [, entry] = handleOf(params, handles);

      await requireHandleAccess("fs.stat", entry);

      const stats = await statForApp(files, entry.path);
      const result: FsStatResult = {
        modified: stats.modified,
        name: basename(entry.path),
        size: stats.size,
      };

      return { result };
    },
    "fs.write": async (params) => {
      const { files, handles } = fileSystem();
      const [handle, entry] = handleOf(params, handles);

      await requireHandleAccess("fs.write", entry);

      const data = await bytesOf(params);

      await services.recordWrite?.(entry.path);
      await writeTo(files, entry.path, data);
      handles.grantWrite(handle);

      return { result: { ok: true } };
    },
    hello: () => {
      callbacks.hello?.();

      return { result: { version: BRIDGE_VERSION } };
    },
    "notice.close": (params) => {
      const id = text(params, "id");
      const shown = id === shownNotice;

      if (shown) ui.endNotice?.(id, "closed");

      return { result: shown };
    },
    "notice.show": (params) => {
      const { endNotice, showNotice } = ui;

      if (!showNotice || !endNotice) {
        throw bridgeError("unsupported", "notices are not available");
      }

      const notice = noticeOf(params);

      takeNoticeTurn(
        app.identity,
        now?.() ?? Date.now(),
        limits.noticesPerMinute
      );
      if (shownNotice !== undefined) endNotice(shownNotice, "replaced");
      noticesShown += 1;

      const id = `notice-${noticesShown}`;

      shownNotice = id;
      showNotice({
        ...notice,
        id,
        onEnd: (end) => {
          if (shownNotice === id) shownNotice = undefined;
          post({ end, id, type: "notice" });
        },
      });

      const result: NoticeShowResult = { id };

      return { result };
    },
    "pack.read": async (params) => {
      const path = text(params, "path");

      if (!isPackPath(path)) {
        throw bridgeError("bad-request", "path must be a pack-relative path");
      }

      const blob = await services.readPackFile(path);

      if (!blob) throw bridgeError("not-found", `${path} is not in the pack`);

      const buffer = await blob.arrayBuffer();

      return { result: buffer, transfer: [buffer] };
    },
    "pick.open": async (params) => {
      await requireActivation("pick.open");

      const { files, handles } = fileSystem();
      const multiple = isRecord(params) && params.multiple === true;
      const paths = await askPicker({
        mode: "open",
        multiple,
        title: `${manifest.name} wants to open a file`,
        types: pickTypes(isRecord(params) ? params.types : undefined),
      });

      if (!paths || paths.length === 0) return { result: CANCELLED };

      const launchFiles = await Promise.all(
        paths
          .slice(0, PICK_MAX_FILES)
          .map(async (path): Promise<PickedFile> => {
            const file = await readAsLaunchFile(files, handles, path);
            const inFolder = await folderPlaceOf(path);

            return inFolder ? { ...file, inFolder } : file;
          })
      );

      return {
        result: multiple ? launchFiles : launchFiles[0],
        transfer: launchFiles.map(({ bytes }) => bytes),
      };
    },
    "pick.save": async (params) => {
      await requireActivation("pick.save");

      const { files, handles } = fileSystem();

      if (!isRecord(params)) {
        throw bridgeError("bad-request", "pick.save needs { name, bytes }");
      }

      const name = sanitizeFileName(params.name);

      if (!name) {
        throw bridgeError("bad-request", "name is not a usable file name");
      }

      const data = await bytesOf(params);
      const known =
        params.handle === undefined
          ? undefined
          : handles.resolve(params.handle);

      if (known) {
        const handle = params.handle as string;

        await requireHandleAccess("pick.save", known);
        await services.recordWrite?.(known.path);
        await writeTo(files, known.path, data);
        handles.grantWrite(handle);

        const result: PickSaveResult = { handle, name: basename(known.path) };

        return { result };
      }

      const paths = await askPicker({
        defaultName: name,
        mode: "save",
        title: `${manifest.name} wants to save a file`,
        types: typesForName(name),
      });
      const [path] = paths ?? [];

      if (!path) return { result: CANCELLED };
      if (!path.startsWith("/") || isProtectedPath(path)) {
        throw bridgeError("denied", "that file cannot be written by an app");
      }

      await services.recordWrite?.(path);
      await writeTo(files, path, data);

      const result: PickSaveResult = {
        handle: handles.create(path, { writable: true }),
        name: basename(path),
      };

      return { result };
    },
    "share.link": (params) => {
      const result: ShareLinkResult = { url: shareUrl(sharedLink(params)) };

      return { result };
    },
    "share.open": async (params) => {
      await requireActivation("share.open");

      const link = sharedLink(params);

      if (!ui.share) throw bridgeError("unsupported", "links cannot be shared");

      ui.share(link);

      const result: ShareLinkResult = {
        url: shareUrl({ ...link, start: undefined }),
      };

      return { result };
    },
    "shell.open": async (params) => {
      await requireActivation("shell.open");

      const link = text(params, "url");

      if (isAutonomiScheme(link)) {
        const address = autonomiAddressOf(link);

        if (!address) {
          throw bridgeError(
            "bad-request",
            "an Autonomi link is autonomi://<address> (64 hex digits)"
          );
        }
        if (!ui.openAutonomi) {
          throw bridgeError("unsupported", "Autonomi links cannot be opened");
        }

        ui.openAutonomi(address);

        return { result: true };
      }

      const check = checkExternalUrl(link, osOrigin);

      if (!check.ok) throw bridgeError("bad-request", check.reason);
      if (!internetAllowed()) throw bridgeError("denied", INTERNET_OFF_TEXT);

      if (reachesItself(check.url) || autoAccepted("links")) {
        ui.openUrl(check.url.href);

        return { result: true };
      }

      let openedInClick = false;
      const opened = await inTurn(
        () =>
          ui.confirm(describeLink(manifest.name, check.url), {
            onYes: () => {
              openedInClick = true;
              ui.openUrl(check.url.href);
            },
            yes: OPEN_LABEL,
          }),
        false
      );

      if (opened && !openedInClick) ui.openUrl(check.url.href);

      return { result: opened };
    },
    "storage.estimate": async () => {
      const result: StorageEstimateResult = await queueAppDataChange(
        app.identity,
        async () => {
          const folder = await folderUsage();

          return {
            quota: await storageLimitNow(),
            usage: (await settingsBytes()) + folder.bytes,
          };
        }
      );

      return { result };
    },
    "storage.full": async (params) => {
      const bytes = valueParam(params, "bytes");

      if (!isByteCount(bytes)) {
        throw bridgeError(
          "bad-request",
          "bytes must be a whole number of bytes"
        );
      }

      const result: StorageFullResult = await queueAppDataChange(
        app.identity,
        async () => {
          const folder = await folderUsage();

          if (!folder.complete) return false;

          const limit = await storageLimitNow();
          const settings = await settingsBytes();
          const used = settings + folder.bytes;

          if (
            !confirmsStorageFull({
              claimed: bytes,
              files: folder.bytes,
              limit,
              settings,
            })
          ) {
            console.info(
              `[${app.identity}] storage.full ignored: the OS counts ${used} of ${limit} bytes (the app said ${bytes} for its settings)`
            );

            return false;
          }

          tellFull(limit, used);

          return true;
        }
      );

      return { result };
    },
    "storage.get": async (params) => ({
      result: await services.storage.get(storageKey(params)),
    }),
    "storage.keys": async () => ({ result: await services.storage.keys() }),
    "storage.remove": async (params) => {
      const key = storageKey(params);

      await queueAppDataChange(app.identity, async () => {
        const size = await services.storage.remove(key);

        usage.settings = isByteCount(size) ? size : undefined;
      });

      return {};
    },
    "storage.set": async (params) => {
      const key = storageKey(params);
      const value = isRecord(params) ? params.value : undefined;

      if (typeof value !== "string") {
        throw bridgeError("bad-request", "value must be text");
      }

      await queueAppDataChange(app.identity, async () => {
        const folder = await folderUsage();
        let size: number;

        try {
          size = await services.storage.set(
            key,
            value,
            folder.complete ? folder.bytes : Number.POSITIVE_INFINITY
          );
        } catch (error) {
          if (!isQuotaError(error)) {
            usage.settings = undefined;
            throw error;
          }

          const limit = await storageLimitNow();

          try {
            const used = (await settingsBytes()) + folder.bytes;

            if (
              folder.complete &&
              used + 2 * (key.length + value.length) > limit
            ) {
              tellFull(limit, used);
            }
          } catch {
            // empty
          }

          throw storageFull(limit);
        }

        usage.settings = isByteCount(size) ? size : undefined;
      });

      return {};
    },
    "window.close": () => {
      callbacks.close();

      return {};
    },
    "window.resize": (params) => {
      const size = clampWindowSize(params);

      if (!size) {
        throw bridgeError(
          "bad-request",
          "resize needs numeric width and height"
        );
      }
      if (!callbacks.resize) {
        throw bridgeError("unsupported", "this OS cannot resize the window");
      }

      const applied = callbacks.resize(size);

      return {
        result: applied ? { applied: true, ...applied } : { applied: false },
      };
    },
    "window.setFullscreen": async (params) => {
      const on = isRecord(params) ? (params.on ?? params.fullscreen) : params;

      if (typeof on !== "boolean") {
        throw bridgeError("bad-request", "on must be true or false");
      }
      if (!callbacks.setFullscreen) {
        throw bridgeError("unsupported", "full screen is not available");
      }
      if (on) await requireActivation("window.setFullscreen");

      try {
        return { result: await callbacks.setFullscreen(on) };
      } catch {
        return { result: false };
      }
    },
    "window.setMedia": (params) => {
      if (!isRecord(params)) {
        throw bridgeError("bad-request", "setMedia needs an object");
      }

      return {};
    },
    "window.setPeekImage": (params) => {
      const url = isRecord(params) ? (params.image ?? params.url) : params;

      if (url !== "" && !isPeekImage(url)) {
        throw bridgeError(
          "bad-request",
          "peek image must be a base64 data: URL of a png, jpeg, webp or gif under 2 MB"
        );
      }

      callbacks.setPeekImage(url);

      return {};
    },
    "window.setTitle": (params) => {
      const title = sanitizeTitle(valueParam(params, "title"));

      if (title === undefined) {
        throw bridgeError("bad-request", "title must be text");
      }

      callbacks.setTitle(title);

      return {};
    },
    "window.setUnsaved": (params) => {
      if (
        !isRecord(params) ||
        typeof params.unsaved !== "boolean" ||
        (params.what !== undefined && typeof params.what !== "string") ||
        Object.keys(params).some((key) => key !== "unsaved" && key !== "what")
      ) {
        throw bridgeError(
          "bad-request",
          "setUnsaved needs { unsaved, what? }: unsaved true or false, what its name as text"
        );
      }
      if (!ui.setUnsaved) {
        throw bridgeError("unsupported", "unsaved work cannot be told here");
      }

      const what = params.unsaved
        ? sanitizeUnsavedWhat(params.what)
        : undefined;

      ui.setUnsaved(params.unsaved ? { ...(what && { what }) } : undefined);

      return { result: { ok: true } };
    },
  };

  const answer = async (request: BridgeRequest): Promise<void> => {
    const { id, method, params } = request;
    let response: BridgeResponse;
    let transfer: Transferable[] = [];

    try {
      const handler = Object.hasOwn(handlers, method)
        ? handlers[method]
        : undefined;

      if (!handler) {
        throw bridgeError("unsupported", `${method} is not available`);
      }

      requireGrant(method);

      const outcome = await handler(params);

      response = { id, result: outcome.result, type: "response" };
      transfer = outcome.transfer ?? [];
    } catch (error) {
      if (isBridgeError(error)) {
        response = {
          error: {
            code: error.bridgeCode,
            message: error.message,
            ...(error.bridgeSize !== undefined && { size: error.bridgeSize }),
          },
          id,
          type: "response",
        };
      } else {
        console.error(`[${manifest.name}] ${method} failed`, error);
        response = {
          error: { code: "internal", message: "the request failed" },
          id,
          type: "response",
        };
      }
    }

    post(response, transfer);
    if (largeMessages.get(method) === request) largeMessages.delete(method);
  };

  const handle = async (message: unknown): Promise<void> => {
    if (isBridgeRequest(message)) {
      if (!Number.isSafeInteger(message.id)) return;

      if (
        DIALOG_METHODS.has(message.method) ||
        NETWORK_METHODS.has(message.method)
      ) {
        answer(message);
      } else {
        await answer(message);
      }
    } else if (isRecord(message) && message.type === "closed") {
      resolveClosed?.();
    }
  };

  const drain = (): void => {
    if (draining || disposed || queue.length === 0) return;

    draining = true;
    handle(queue.shift())
      .catch((error: unknown) => {
        console.error(`[${manifest.name}] bridge message failed`, error);
      })
      .then(() => yielder.next())
      .then(() => {
        draining = false;
        drain();
      });
  };

  const largeFileSizeOf = (data: unknown): number | undefined => {
    if (!isBridgeRequest(data) || largeMessages.has(data.method)) {
      return undefined;
    }

    const { method, params } = data;
    const allowance = Object.hasOwn(LARGE_FILE_METHODS, method)
      ? LARGE_FILE_METHODS[method]
      : undefined;

    if (
      !allowance ||
      !isRecord(params) ||
      !allowance.permissions.some((key) =>
        isGranted(manifest, grantsNow(), key)
      )
    ) {
      return undefined;
    }

    const limit = allowance.limit(limits);
    const carried = (
      value: unknown
    ): { buffer: boolean; size: number } | undefined => {
      if (!isRecord(value)) return undefined;

      const { bytes, file } = value;

      if (bytes instanceof ArrayBuffer) {
        return { buffer: true, size: bytes.byteLength };
      }
      if (
        allowance.blob &&
        typeof Blob !== "undefined" &&
        file instanceof Blob
      ) {
        return { buffer: false, size: file.size };
      }

      return undefined;
    };

    if (allowance.files) {
      const { files } = params;

      if (!Array.isArray(files) || files.length > limits.autonomiUploadFiles) {
        return undefined;
      }

      let buffers = 0;
      let size = 0;

      for (const file of files) {
        const one = carried(file);

        if (one) {
          if (one.size > limit) return undefined;
          if (one.buffer) buffers += one.size;
          size += one.size;
        }
      }

      return size > 0 && buffers <= limit ? size : undefined;
    }

    const one = carried(params);

    return one !== undefined && one.size <= limit ? one.size : undefined;
  };

  const onMessage = ({ data }: MessageEvent<unknown>): void => {
    if (disposed) return;

    if (!bucket.take()) {
      fail("rate-limited: too many messages");
      return;
    }

    const allowed = limits.maxMessageBytes + (largeFileSizeOf(data) ?? 0);
    const bytes = estimateMessageBytes(data, allowed);

    if (bytes === UNSUPPORTED_MESSAGE_BYTES) {
      fail("unsupported value in message");
      return;
    }
    if (bytes > allowed) {
      fail("message too large");
      return;
    }
    if (
      bytes > limits.maxMessageBytes &&
      isBridgeRequest(data) &&
      Number.isSafeInteger(data.id)
    ) {
      largeMessages.set(data.method, data);
    }
    if (queue.length >= MAX_QUEUE_LENGTH) {
      fail("too many pending requests");
      return;
    }

    queue.push(data);
    drain();
  };

  port.addEventListener("message", onMessage, { signal: listening.signal });
  port.start();

  const requestClose = (
    deadlineMs = limits.closingDeadlineMs
  ): Promise<void> => {
    if (!closePromise) {
      closePromise = new Promise((resolve) => {
        if (disposed) {
          resolve();
          return;
        }

        const timer = setTimeout(resolve, deadlineMs);

        resolveClosed = () => {
          clearTimeout(timer);
          resolve();
        };
        post({ deadlineMs, type: "closing" });
      });
    }

    return closePromise;
  };

  return {
    dispose,
    requestClose,
    send: (event) => post(event),
    sendInit: (info) => post(info),
  };
};
