import { basename, dirname, join } from "path";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import {
  findCatalogs,
  type ListedCatalog,
  readCatalogFile,
} from "components/apps/CatalogCrafter/catalogList";
import {
  draftOf,
  findKinds,
  infoOfDraft,
  type KindDraft,
  kindFileName,
  kindPath,
  KINDS_FOLDER,
  newKindDraft,
  serializeKind,
} from "components/apps/CatalogCrafter/customKinds";
import {
  type Catalog,
  catalogFileName,
  type CatalogItem,
  type CatalogKind,
  CATALOGS_FOLDER,
  emptyCatalog,
  isBuiltInKind,
  isContentType,
  isFieldNumber,
  isOsPath,
  isSize,
  type ItemSource,
  type KindInfo,
  MAX_CATALOG_BYTES,
  MAX_KIND_ICON_LENGTH,
  newItemId,
  normalizeAddress,
  parseCatalogText,
  problemClause,
  serializeCatalog,
  TOO_LARGE_TEXT,
  withKindInfo,
} from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import { saveCopy } from "components/system/Files/FileEntry/autonomiFileActions";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import useAutonomiUploadFlow, {
  type AutonomiUploadFlow,
} from "hooks/useAutonomiUploadFlow";
import {
  APP_CATALOG_KIND,
  APP_FIELDS,
  appIconOf,
  MAX_APP_ICON_LENGTH,
  MAX_CATALOG_APPS,
  NO_APPS_TEXT,
  parseAppCatalog,
} from "utils/apps/appCatalog";
import {
  downloadFromAutonomi,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import {
  subscribeSync,
  type SyncRecord,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import { followCatalog } from "utils/apps/followedCatalogs";
import { fitsKept, MAX_KEPT_BYTES } from "utils/apps/importedCatalogs";
import { type PointerState, readPointerState } from "utils/apps/listPointer";
import {
  APP_ID_PATTERN,
  type AppManifest,
  MANIFEST_SDK_VERSION,
  validateManifest,
} from "utils/apps/manifest";
import { type InspectedPack, inspectPack } from "utils/apps/packStore";
import { isPublisherKey } from "utils/apps/signature";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import {
  serverUploadsSnapshot,
  subscribeUploads,
  type UploadItem,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { sha256Hex, unzipPack, type UnzippedPack } from "utils/apps/zip";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";


export const SOURCE_NAME = "Catalog Crafter";
export const NOT_ADDRESS_TEXT =
  "That is not an Autonomi address: 64 hex digits, or an autonomi:// link.";
export const DOWNLOADING_TEXT = "Downloading the catalog…";
export const NOT_DOWNLOADED_TEXT = "The catalog could not be downloaded.";
export const NOT_SAVED_TEXT = "The catalog could not be saved.";
export const FOLLOWING_TEXT =
  "Saved, and followed at its lasting address: its newer versions come by themselves, and an item listed before whose file changes waits for you.";
export const NOT_READ_TEXT = "The catalog's file could not be read.";
export const SAVED_TEXT = "Saved.";
export const NEEDS_TITLE_TEXT = (what: string): string =>
  `The ${what} needs a title.`;
export const NEEDS_CATALOG_TITLE_TEXT =
  "The catalog needs a title: the App Store lists it by it.";
export const NEEDS_SOURCE_TEXT = (what: string): string =>
  `The ${what} needs a source: an Autonomi address, or a file of the OS.`;
export const BAD_PICTURE_TEXT = (what: string): string =>
  `The ${what}'s picture is not at an Autonomi address or a path of the OS.`;
export const BAD_TYPE_TEXT = (what: string): string =>
  `The ${what}'s type is not a media type, such as video/mp4.`;
export const BAD_SIZE_TEXT = (what: string): string =>
  `The ${what}'s size is not a whole number of bytes.`;
export const BAD_NUMBER_TEXT = (what: string, label: string): string =>
  `The ${what}'s ${label.toLowerCase()} is not a number its app reads.`;
export const NO_CATALOGS_TEXT =
  "No catalogs yet. Make one from a sample with New, open one, or download one from Autonomi.";
export const UNSAVED_TEXT = "Unsaved changes.";
export const UNSAVED_QUESTION_TEXT = (name: string): string =>
  `${name} has unsaved changes. Save them first, or discard them?`;
export const KIND_SAVED_TEXT = (name: string): string =>
  `The kind ${name} is kept: New offers it.`;
export const KIND_DELETED_TEXT = (name: string): string =>
  `The kind ${name} is deleted; its catalogs stay readable, each carrying its definition.`;
export const KIND_KEPT_TEXT = (name: string): string =>
  `The kind ${name} is kept from this catalog: New offers it, and Edit kind… changes it.`;
export const KIND_NOT_SAVED_TEXT = "The kind could not be saved.";
export const KIND_TAKEN_TEXT = (name: string, id: string): string =>
  `The id ${id} is the kept kind ${name}'s: give the new kind another name, or change ${name} instead (Edit kind…).`;

const APP_ICON_KB = Math.floor((MAX_APP_ICON_LENGTH * 3) / 4 / 1024);

export const NEEDS_PACK_ADDRESS_TEXT = (what: string): string =>
  `The ${what} needs its pack's Autonomi address, as the App Store installs from Autonomi only: choose its pack again once that file is on Autonomi as it is (in its menu: Autonomi › Upload File, or Upload again if it changed).`;
export const NEEDS_PACK_TEXT = (what: string): string =>
  `The ${what} needs its pack: choose it with Choose pack…, or type its pack's Autonomi address (64 hex digits).`;
export const TOO_LARGE_FOR_STORE_TEXT = `The App Store keeps at most ${MAX_KEPT_BYTES / 1024 ** 2} MB of app catalogs, all of them together, and this one is larger on its own, even without its apps' icons: make it smaller, with fewer apps or shorter descriptions and permission reasons.`;
export const BAD_APP_TITLE_TEXT = (what: string, refusal: string): string =>
  `The ${what}'s title is its name in the App Store, which a manifest would refuse: ${refusal}.`;
export const BAD_APP_ID_TEXT = (what: string): string =>
  `The ${what}'s app id must be its manifest's: 2 to 63 characters of a-z, 0-9, dot or dash, from a letter or a digit.`;
export const SAME_APP_ID_TEXT = (what: string, first: string): string =>
  `The ${what} has the app id of the ${first}: the App Store lists only the first.`;
export const NEEDS_VERSION_TEXT = (what: string): string =>
  `The ${what} needs its version, as its manifest has it.`;
export const BAD_APP_FIELD_TEXT = (
  what: string,
  field: string,
  refusal: string
): string => `The ${what}'s ${field} is not one a manifest takes: ${refusal}.`;
export const BAD_SHA256_TEXT = (what: string): string =>
  `The ${what}'s SHA-256 is not 64 hex digits.`;
export const BAD_PUBLIC_KEY_TEXT = (what: string): string =>
  `The ${what}'s publisher key is not a key a pack is signed with: 43 characters of base64url.`;
export const BAD_PERMISSIONS_TEXT = (what: string, refusal: string): string =>
  `The ${what}'s permissions are not as a manifest has them (${refusal}): choose its pack again.`;
export const BAD_APP_ICON_TEXT = (what: string): string =>
  `The ${what}'s picture is its icon in the App Store, which shows only a PNG, JPEG or WebP of up to about ${APP_ICON_KB} KB put into the catalog.`;
export const TOO_MANY_APPS_TEXT = `An app catalog lists at most ${MAX_CATALOG_APPS} apps: the App Store leaves out the rest.`;
export const LEFT_OUT_TEXT = (what: string): string =>
  `The App Store would leave out the ${what}: choose its pack again, to fill in its details as its manifest has them.`;
export const STORE_REFUSES_TEXT = (problem: string): string =>
  `The App Store would not read this catalog: ${problemClause(problem)}`;
export const NOT_A_CATALOG_AT_TEXT = (problem: string): string =>
  `The file at that address is not a catalog: ${problemClause(problem)}`;
export const APP_ICON_TEXT = `An app's icon must be a PNG, JPEG or WebP of up to about ${APP_ICON_KB} KB, put into the catalog: the App Store shows no other.`;
export const NOT_A_PACK_TEXT = (name: string, refusal: string): string =>
  `${name} is not a valid signed app pack: ${refusal}.`;
export const PACK_NOT_READ_TEXT = "The pack could not be read.";
export const PACK_NOT_UPLOADED_TEXT =
  "The app's details are filled from its pack, which is not on Autonomi yet: upload it (Upload File in its menu), then choose it again.";
export const PACK_CHANGED_TEXT =
  "The app's details are filled from its pack, which has changed since its upload: upload it again (Upload again in its menu), then choose it again.";

export type NetworkState = "changed" | "notUploaded" | "uploaded";

export type CatalogVersion = { address: string; at: number };

export type OpenCatalog = {
  catalog: Catalog;
  dirty: boolean;
  path: string;
  session: number;
};

let lastSession = 0;
const newSession = (): number => {
  lastSession += 1;

  return lastSession;
};

export type UnsavedAnswer = "cancel" | "discard" | "save";

export type CatalogCrafterState = {
  addItem: () => void;
  addressText: string;
  answerUnsaved: (answer: UnsavedAnswer) => Promise<void>;
  cancelKind: () => void;
  catalogs: ListedCatalog[];
  changeKind: (patch: Partial<KindDraft>) => void;
  closeCatalog: () => void;
  deleteKind: () => Promise<void>;
  download: () => Promise<void>;
  editKind: (kind: CatalogKind) => void;
  flow: AutonomiUploadFlow;
  keepKind: () => Promise<void>;
  kindDraft?: KindDraft;
  kindKept: boolean;
  kinds: KindInfo[];
  message?: string;
  moveItem: (id: string, by: -1 | 1) => void;
  networkStates: ReadonlyMap<string, NetworkState>;
  newCatalog: (kind: CatalogKind) => Promise<void>;
  newKind: () => void;
  open?: OpenCatalog;
  openCatalog: (path: string) => Promise<void>;
  openInApp: () => Promise<void>;
  openOther: () => Promise<void>;
  pickImage: (id: string) => Promise<void>;
  pickKindIcon: () => Promise<void>;
  pickSourceFile: (id: string) => Promise<void>;
  readingPacks: ReadonlySet<string>;
  refresh: () => Promise<void>;
  removeItem: (id: string) => void;
  save: () => Promise<boolean>;
  saveAs: () => Promise<void>;
  saveKind: () => Promise<void>;
  selectedId?: string;
  selectItem: (id?: string) => void;
  setAddressText: (text: string) => void;
  setTitle: (title: string) => void;
  unsavedQuestion?: string;
  updateItem: (id: string, change: Partial<CatalogItem>) => void;
  upload: () => Promise<void>;
  versions: CatalogVersion[];
  working: boolean;
};

const PICTURE_TYPES = [".png", ".jpg", ".jpeg", ".webp"];
const MIME_OF_PICTURE: Readonly<Record<string, string>> = {
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
const MAX_PICTURE_BYTES = 180 * 1024;
const PACK_TYPES = [".zip"];
const SHA256_HEX = /^[\da-f]{64}$/i;
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_START = [0xff, 0xd8, 0xff];
const RIFF_START = [0x52, 0x49, 0x46, 0x46];
const WEBP_FORM = [0x57, 0x45, 0x42, 0x50];
const VALID_MANIFEST: Readonly<Record<string, unknown>> = Object.freeze({
  entry: "index.html",
  id: "app",
  name: "App",
  permissions: [],
  publisher: "Publisher",
  sdk: MANIFEST_SDK_VERSION,
  version: "1.0.0",
});

const failureText = (error: unknown): string =>
  isAutonomiDownloadError(error) ? `${error.message}.` : NOT_DOWNLOADED_TEXT;

const isSource = (source: ItemSource): boolean =>
  "address" in source
    ? normalizeAddress(source.address) !== undefined
    : isOsPath(source.path);

const textField = (item: CatalogItem, key: string): string | undefined => {
  const value = item.fields[key];

  return typeof value === "string" && value !== "" ? value : undefined;
};

const manifestRefusal = (
  value: Readonly<Record<string, unknown>>
): string | undefined => {
  const validation = validateManifest({ ...VALID_MANIFEST, ...value });

  return validation.ok ? undefined : validation.errors[0];
};

const appProblem = (
  item: CatalogItem,
  what: string,
  firsts: Map<string, string>
): string | undefined => {
  if (!("address" in item.source)) return NEEDS_PACK_ADDRESS_TEXT(what);
  if (normalizeAddress(item.source.address) === undefined) {
    return NEEDS_PACK_TEXT(what);
  }

  const nameRefusal = manifestRefusal({ name: item.title.trim() });

  if (nameRefusal) return BAD_APP_TITLE_TEXT(what, nameRefusal);

  const appId = textField(item, APP_FIELDS.appId);

  if (appId === undefined || !APP_ID_PATTERN.test(appId)) {
    return BAD_APP_ID_TEXT(what);
  }

  const first = firsts.get(appId);

  if (first) return SAME_APP_ID_TEXT(what, first);
  firsts.set(appId, what);

  const version = textField(item, APP_FIELDS.version);

  if (version === undefined) return NEEDS_VERSION_TEXT(what);

  const versionRefusal = manifestRefusal({ version });

  if (versionRefusal) {
    return BAD_APP_FIELD_TEXT(what, "version", versionRefusal);
  }

  const publisher = textField(item, APP_FIELDS.publisher);
  const publisherRefusal =
    publisher === undefined
      ? undefined
      : manifestRefusal({ publisher: publisher.trim() });

  if (publisherRefusal) {
    return BAD_APP_FIELD_TEXT(what, "publisher", publisherRefusal);
  }

  const sha256 = textField(item, APP_FIELDS.sha256);
  const publicKey = textField(item, APP_FIELDS.publicKey);

  if (sha256 !== undefined && !SHA256_HEX.test(sha256)) {
    return BAD_SHA256_TEXT(what);
  }
  if (publicKey !== undefined && !isPublisherKey(publicKey)) {
    return BAD_PUBLIC_KEY_TEXT(what);
  }

  const permissionsRefusal = manifestRefusal({
    permissions: item.extra[APP_FIELDS.permissions] ?? [],
  });

  if (permissionsRefusal) return BAD_PERMISSIONS_TEXT(what, permissionsRefusal);
  if (item.image !== undefined && appIconOf(item.image) === undefined) {
    return BAD_APP_ICON_TEXT(what);
  }

  return undefined;
};

const storeProblem = (catalog: Catalog, path?: string): string | undefined => {
  const read = parseAppCatalog(serializeCatalog(catalog));

  if ("problem" in read && read.problem !== NO_APPS_TEXT) {
    return STORE_REFUSES_TEXT(read.problem);
  }
  if ("apps" in read && !fitsKept(read, path)) {
    return TOO_LARGE_FOR_STORE_TEXT;
  }

  const listed = "apps" in read ? read.apps : [];
  const left = catalog.items.findIndex(
    (item, index) => listed[index]?.id !== textField(item, APP_FIELDS.appId)
  );

  return left === -1
    ? undefined
    : LEFT_OUT_TEXT(`${catalog.info.itemName} ${left + 1}`);
};

export const catalogProblem = (
  catalog: Catalog,
  path?: string
): string | undefined => {
  const { info } = catalog;
  const apps = catalog.kind === APP_CATALOG_KIND;
  const firsts = new Map<string, string>();

  if (apps && !catalog.title.trim()) return NEEDS_CATALOG_TITLE_TEXT;
  if (apps && catalog.items.length > MAX_CATALOG_APPS) {
    return TOO_MANY_APPS_TEXT;
  }

  for (const [index, item] of catalog.items.entries()) {
    const what = `${info.itemName} ${index + 1}`;

    if (!item.title.trim()) return NEEDS_TITLE_TEXT(what);

    const appIssue = apps ? appProblem(item, what, firsts) : undefined;

    if (appIssue) return appIssue;
    if (!isSource(item.source)) return NEEDS_SOURCE_TEXT(what);
    if (
      item.image !== undefined &&
      typeof item.image !== "string" &&
      !isSource(item.image)
    ) {
      return BAD_PICTURE_TEXT(what);
    }
    if (item.contentType !== undefined && !isContentType(item.contentType)) {
      return BAD_TYPE_TEXT(what);
    }
    if (item.size !== undefined && !isSize(item.size)) {
      return BAD_SIZE_TEXT(what);
    }

    for (const spec of info.fields) {
      const value = item.fields[spec.key];

      if (
        spec.type === "number" &&
        value !== undefined &&
        (typeof value !== "number" || !isFieldNumber(info, spec, value))
      ) {
        return BAD_NUMBER_TEXT(what, spec.label);
      }
    }
  }

  return apps && catalog.items.length > 0
    ? storeProblem(catalog, path)
    : undefined;
};

const bytesOf = (data: Uint8Array): Uint8Array =>
  new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

const hasBytes = (
  bytes: Uint8Array,
  expected: readonly number[],
  at = 0
): boolean => expected.every((byte, index) => bytes[at + index] === byte);

const pictureTypeOf = (bytes: Uint8Array): string | undefined => {
  if (hasBytes(bytes, PNG_START)) return "image/png";
  if (hasBytes(bytes, JPEG_START)) return "image/jpeg";
  if (hasBytes(bytes, RIFF_START) && hasBytes(bytes, WEBP_FORM, 8)) {
    return "image/webp";
  }

  return undefined;
};

const packIconOf = (
  manifest: AppManifest,
  { files }: UnzippedPack
): string | undefined => {
  const bytes =
    manifest.icon === undefined ? undefined : files.get(manifest.icon);
  const type = bytes && pictureTypeOf(bytes);

  if (
    !bytes ||
    !type ||
    Math.ceil(bytes.length / 3) * 4 > MAX_APP_ICON_LENGTH
  ) {
    return undefined;
  }

  return appIconOf(
    `data:${type};base64,${Buffer.from(bytes).toString("base64")}`
  );
};

const refusalOf = (error: unknown): string =>
  (error instanceof Error ? error.message : "")
    .replaceAll(/[\p{Cc}\p{Cf}]/gu, "")
    .trim()
    .slice(0, 200) || "it could not be read";

type PackUpload =
  { address: string; state: "uploaded" } | { state: "changed" | "notUploaded" };

const packUploadOf = async (
  path: string,
  bytes: Uint8Array
): Promise<PackUpload> => {
  const record = syncRecordOf(path);

  if (!record || isPrivateUpload(record)) return { state: "notUploaded" };

  try {
    if (
      record.size === bytes.length &&
      (await blake3Hex(bytes)) === record.blake3
    ) {
      return { address: record.address, state: "uploaded" };
    }
  } catch {
    // empty
  }

  return { state: "changed" };
};

const uploadedPackAddress = async (
  item: CatalogItem,
  readFile: (path: string) => Promise<Buffer>
): Promise<string | undefined> => {
  if (!("path" in item.source) || !syncRecordOf(item.source.path)) {
    return undefined;
  }

  const { path } = item.source;
  const listed = textField(item, APP_FIELDS.sha256);

  try {
    const bytes = bytesOf(await readFile(path));
    const upload = await packUploadOf(path, bytes);

    return upload.state === "uploaded" &&
      (listed === undefined ||
        listed.toLowerCase() === (await sha256Hex(bytes)))
      ? upload.address
      : undefined;
  } catch {
    return undefined;
  }
};

const withPack = (
  item: CatalogItem,
  { manifest, packHash, publisherKey, size }: InspectedPack,
  source: ItemSource,
  icon?: string,
  filledId?: string
): CatalogItem => {
  const listedId = filledId ?? textField(item, APP_FIELDS.appId);
  const anotherApp = listedId !== undefined && listedId !== manifest.id;
  const { image, ...rest } = item;
  const picture = anotherApp ? icon : (icon ?? image);

  return {
    ...rest,
    extra: { ...item.extra, [APP_FIELDS.permissions]: manifest.permissions },
    fields: {
      ...item.fields,
      [APP_FIELDS.appId]: manifest.id,
      [APP_FIELDS.publicKey]: publisherKey,
      [APP_FIELDS.publisher]: manifest.publisher,
      [APP_FIELDS.sha256]: packHash,
      [APP_FIELDS.version]: manifest.version,
    },
    ...(picture !== undefined && { image: picture }),
    size,
    source,
    title: anotherApp || !item.title.trim() ? manifest.name : item.title,
  };
};

type PackRead =
  | { icon?: string; notice?: string; pack: InspectedPack; source: ItemSource }
  | { problem: string };

const readPack = async (
  path: string,
  readFile: (path: string) => Promise<Buffer>
): Promise<PackRead> => {
  let bytes: Uint8Array;

  try {
    bytes = bytesOf(await readFile(path));
  } catch {
    return { problem: PACK_NOT_READ_TEXT };
  }

  let pack: InspectedPack;
  let icon: string | undefined;

  try {
    pack = await inspectPack(bytes);
    icon = packIconOf(pack.manifest, await unzipPack(bytes));
  } catch (error) {
    return { problem: NOT_A_PACK_TEXT(basename(path), refusalOf(error)) };
  }

  const uploaded = await packUploadOf(path, bytes);

  if (uploaded.state === "uploaded") {
    return { icon, pack, source: { address: uploaded.address } };
  }

  return {
    icon,
    notice:
      uploaded.state === "changed" ? PACK_CHANGED_TEXT : PACK_NOT_UPLOADED_TEXT,
    pack,
    source: { path },
  };
};

const withItemChanged = (
  catalog: Catalog,
  itemId: string,
  update: (item: CatalogItem) => CatalogItem
): Catalog =>
  catalog.items.some((item) => item.id === itemId)
    ? {
        ...catalog,
        items: catalog.items.map((item) =>
          item.id === itemId ? update(item) : item
        ),
      }
    : catalog;

const changedOpen = (
  open: OpenCatalog,
  update: (catalog: Catalog) => Catalog
): OpenCatalog => {
  const catalog = update(open.catalog);

  return catalog === open.catalog ? open : { ...open, catalog, dirty: true };
};

const useCatalogCrafter = (id: string): CatalogCrafterState => {
  const fs = useFileSystemActions();
  const { url } = useProcess(id);
  const { open: openProcess } = useProcessesActions();
  const openAppStore = useOpenAppStore();
  const pickFile = useFilePicker();
  const flow = useAutonomiUploadFlow();
  const [catalogs, setCatalogs] = useState<ListedCatalog[]>([]);
  const [networkStates, setNetworkStates] = useState<Map<string, NetworkState>>(
    () => new Map()
  );
  const [open, setOpen] = useState<OpenCatalog>();
  const [kinds, setKinds] = useState<KindInfo[]>([]);
  const [kindDraft, setKindDraft] = useState<KindDraft>();
  const [selectedId, setSelectedId] = useState<string>();
  const [addressText, setAddressText] = useState("");
  const [message, setMessage] = useState<string>();
  const [working, setWorking] = useState(false);
  const [unsavedAction, setUnsavedAction] =
    useState<() => Promise<void> | void>();
  const [packReads, setPackReads] = useState<ReadonlyMap<string, number>>(
    () => new Map()
  );
  const filledIds = useRef(new Map<string, string>());
  const liveSession = useRef<number | undefined>(undefined);
  const openedUrl = useRef<string | undefined>(undefined);
  const shown = useRef(open);
  const fills = useRef(new Map<string, symbol>());
  const records = useSyncExternalStore(
    subscribeSync,
    () => syncSnapshot().records,
    () => syncSnapshot().records
  );
  const uploads = useSyncExternalStore(
    subscribeUploads,
    uploadsSnapshot,
    serverUploadsSnapshot
  );

  const fileSystem = useMemo(
    () => ({
      readdir: fs.readdir,
      readFile: fs.readFile,
      stat: fs.stat,
    }),
    [fs]
  );

  useEffect(() => {
    shown.current = open;
  }, [open]);

  const findStates = useCallback(
    async (
      listed: ListedCatalog[],
      known: ReadonlyMap<string, SyncRecord>
    ): Promise<Map<string, NetworkState>> => {
      const states = new Map<string, NetworkState>();

      for (const { path } of listed) {
        const record = known.get(path);

        if (record) {
          let hash = "";

          try {
            // eslint-disable-next-line no-await-in-loop
            hash = await blake3Hex(new Uint8Array(await fs.readFile(path)));
          } catch {
            // empty
          }
          states.set(path, hash === record.blake3 ? "uploaded" : "changed");
        } else {
          states.set(path, "notUploaded");
        }
      }

      return states;
    },
    [fs]
  );

  const findAll = useCallback(async (): Promise<{
    kept: KindInfo[];
    listed: ListedCatalog[];
  }> => {
    const kept = await findKinds(fileSystem);
    const listed = await findCatalogs(fileSystem, kept);

    return { kept, listed };
  }, [fileSystem]);

  const refresh = useCallback(async (): Promise<void> => {
    const { kept, listed } = await findAll();

    setKinds(kept);
    setCatalogs(listed);
    setNetworkStates(await findStates(listed, syncSnapshot().records));
  }, [findAll, findStates]);

  useEffect(() => {
    let current = true;

    findAll()
      .then(async ({ kept, listed }) => {
        if (!current) return;
        setKinds(kept);
        setCatalogs(listed);

        const states = await findStates(listed, records);

        if (current) setNetworkStates(states);
      })
      .catch(() => {
        // empty
      });

    return () => {
      current = false;
    };
  }, [findAll, findStates, records]);

  const askFirst = useCallback(
    async (action: () => Promise<void> | void): Promise<void> => {
      if (!open?.dirty) {
        await action();
        return;
      }

      setUnsavedAction(() => action);
      setMessage(undefined);
    },
    [open?.dirty]
  );

  const showCatalog = useCallback(
    async (path: string): Promise<void> => {
      const catalog = await readCatalogFile(fs, path, kinds);

      if (!catalog) {
        setMessage(`${basename(path)} is not a catalog.`);
        return;
      }

      const session = newSession();

      liveSession.current = session;
      filledIds.current = new Map(
        catalog.kind === APP_CATALOG_KIND
          ? catalog.items.flatMap((item) => {
              const appId = textField(item, APP_FIELDS.appId);

              return appId === undefined ? [] : [[item.id, appId] as const];
            })
          : []
      );
      setOpen({ catalog, dirty: false, path, session });
      setSelectedId(catalog.items[0]?.id);
      setKindDraft(undefined);
      setMessage(undefined);
      flow.reset();
    },
    [flow, fs, kinds]
  );

  const openCatalog = useCallback(
    (path: string): Promise<void> => askFirst(() => showCatalog(path)),
    [askFirst, showCatalog]
  );

  useEffect(() => {
    if (url && openedUrl.current !== url) {
      openedUrl.current = url;
      queueMicrotask(() => {
        openCatalog(url).catch(() => {
          // empty
        });
      });
    }
  }, [openCatalog, url]);

  const closeCatalog = useCallback((): void => {
    askFirst(() => {
      liveSession.current = undefined;
      filledIds.current = new Map();
      setOpen(undefined);
      setSelectedId(undefined);
    }).catch(() => {
      // empty
    });
  }, [askFirst]);

  const change = useCallback((update: (catalog: Catalog) => Catalog): void => {
    setOpen((current) => (current ? changedOpen(current, update) : current));
    setMessage(undefined);
  }, []);

  const setTitle = useCallback(
    (title: string): void => change((catalog) => ({ ...catalog, title })),
    [change]
  );

  const updateItem = useCallback(
    (itemId: string, patch: Partial<CatalogItem>): void =>
      change((catalog) =>
        withItemChanged(catalog, itemId, (item) => ({ ...item, ...patch }))
      ),
    [change]
  );

  const addItem = useCallback((): void => {
    if (!open) return;

    const item: CatalogItem = {
      addedAt: new Date().toISOString(),
      extra: {},
      fields: {},
      id: newItemId(open.catalog.info),
      source: { address: "" },
      title: "",
    };

    change((catalog) => ({ ...catalog, items: [...catalog.items, item] }));
    setSelectedId(item.id);
  }, [change, open]);

  const removeItem = useCallback(
    (itemId: string): void => {
      change((catalog) => ({
        ...catalog,
        items: catalog.items.filter((item) => item.id !== itemId),
      }));
      setSelectedId((current) => (current === itemId ? undefined : current));
    },
    [change]
  );

  const moveItem = useCallback(
    (itemId: string, by: -1 | 1): void =>
      change((catalog) => {
        const at = catalog.items.findIndex((item) => item.id === itemId);
        const to = at + by;

        if (at === -1 || to < 0 || to >= catalog.items.length) return catalog;

        const items = [...catalog.items];

        [items[at], items[to]] = [items[to], items[at]];

        return { ...catalog, items };
      }),
    [change]
  );

  const writeCatalog = useCallback(
    async (catalog: Catalog, path: string): Promise<string | undefined> => {
      const problem = catalogProblem(catalog, path);

      if (problem) return problem;

      const bytes = Buffer.from(serializeCatalog(catalog));

      if (bytes.length > MAX_CATALOG_BYTES) return TOO_LARGE_TEXT;

      try {
        await fs.mkdirRecursive(dirname(path));

        const written = await fs.writeFile(path, bytes, true);

        if (!written) return NOT_SAVED_TEXT;
        await fs.updateFolder(dirname(path), basename(path));
      } catch {
        return NOT_SAVED_TEXT;
      }

      return undefined;
    },
    [fs]
  );

  const withPackAddresses = useCallback(
    async (catalog: Catalog): Promise<Catalog> => {
      if (catalog.kind !== APP_CATALOG_KIND) return catalog;

      const items: CatalogItem[] = [];

      for (const item of catalog.items) {
        // eslint-disable-next-line no-await-in-loop
        const address = await uploadedPackAddress(item, fs.readFile);

        items.push(address ? { ...item, source: { address } } : item);
      }

      return items.some((item, index) => item !== catalog.items[index])
        ? { ...catalog, items }
        : catalog;
    },
    [fs]
  );

  const save = useCallback(async (): Promise<boolean> => {
    if (!open) return false;

    const { session } = open;
    const written = await withPackAddresses(open.catalog);

    if (liveSession.current !== session) return false;

    const problem = await writeCatalog(written, open.path);
    const stillOpen = liveSession.current === session;

    if (problem) {
      if (stillOpen) setMessage(problem);
      return false;
    }

    setOpen((current) =>
      current?.session === session && current.catalog === open.catalog
        ? { ...current, catalog: written, dirty: false }
        : current
    );
    if (stillOpen) setMessage(SAVED_TEXT);
    await refresh();

    return true;
  }, [open, refresh, withPackAddresses, writeCatalog]);

  const saveAs = useCallback(async (): Promise<void> => {
    if (!open) return;

    const [path] =
      (await pickFile({
        defaultName: basename(open.path),
        directory: dirname(open.path),
        mode: "save",
        title: "Save the catalog as",
        types: [".json"],
      })) ?? [];

    const { session } = open;

    if (!path || liveSession.current !== session) return;

    const written = await withPackAddresses(open.catalog);

    if (liveSession.current !== session) return;

    const problem = await writeCatalog(written, path);
    const stillOpen = liveSession.current === session;

    if (problem) {
      if (stillOpen) setMessage(problem);
      return;
    }

    setOpen((current) =>
      current?.session === session
        ? current.catalog === open.catalog
          ? { ...current, catalog: written, dirty: false, path }
          : { ...current, dirty: true, path }
        : current
    );
    if (stillOpen) setMessage(SAVED_TEXT);
    await refresh();
  }, [open, pickFile, refresh, withPackAddresses, writeCatalog]);

  const makeCatalog = useCallback(
    async (kind: CatalogKind): Promise<void> => {
      const info = kinds.find((kept) => kept.kind === kind);
      let catalog: Catalog;

      if (isBuiltInKind(kind)) catalog = sampleCatalog(kind);
      else if (info) {
        catalog = emptyCatalog(
          info,
          `My ${info.name[0].toLowerCase()}${info.name.slice(1)}`
        );
      } else return;

      let name = catalogFileName(catalog);
      let path = join(CATALOGS_FOLDER, name);

      // eslint-disable-next-line no-await-in-loop
      for (let copy = 2; copy < 100 && (await fs.exists(path)); copy += 1) {
        name = catalogFileName({
          ...catalog,
          title: `${catalog.title} ${copy}`,
        });
        path = join(CATALOGS_FOLDER, name);
      }

      const problem = await writeCatalog(catalog, path);

      if (problem) {
        setMessage(problem);
        return;
      }

      await refresh();
      await showCatalog(path);
    },
    [fs, kinds, refresh, showCatalog, writeCatalog]
  );

  const newCatalog = useCallback(
    (kind: CatalogKind): Promise<void> => askFirst(() => makeCatalog(kind)),
    [askFirst, makeCatalog]
  );

  const openOther = useCallback(
    (): Promise<void> =>
      askFirst(async () => {
        const [path] =
          (await pickFile({
            directory: CATALOGS_FOLDER,
            mode: "open",
            title: "Open a catalog",
            types: [".json"],
          })) ?? [];

        if (path) await showCatalog(path);
      }),
    [askFirst, pickFile, showCatalog]
  );

  const upload = useCallback(async (): Promise<void> => {
    if (!open) return;
    if (open.dirty && !(await save())) return;

    let bytes: Uint8Array<ArrayBuffer>;

    try {
      bytes = Uint8Array.from(await fs.readFile(open.path));
    } catch {
      setMessage(NOT_READ_TEXT);
      return;
    }

    await flow.start(
      new Blob([bytes], { type: "application/json" }),
      {
        contentType: "application/json",
        name: basename(open.path),
        path: open.path,
      },
      SOURCE_NAME,
      { onUploaded: () => refresh() }
    );
  }, [flow, fs, open, refresh, save]);

  const openInApp = useCallback(async (): Promise<void> => {
    if (!open) return;
    if (open.dirty && !(await save())) return;

    const { app } = open.catalog.info;

    if (open.catalog.kind === APP_CATALOG_KIND) {
      openAppStore({ catalog: open.path });
    } else if (app) openProcess(app.pid, { url: open.path });
  }, [open, openAppStore, openProcess, save]);

  const fillFromPack = useCallback(
    async (session: number, itemId: string, path: string): Promise<void> => {
      if (liveSession.current !== session) return;

      const fill = Symbol(itemId);

      fills.current.set(itemId, fill);
      setPackReads((current) => new Map(current).set(itemId, session));

      const read = await readPack(path, fs.readFile);

      if (fills.current.get(itemId) !== fill) return;
      fills.current.delete(itemId);
      setPackReads((current) => {
        const reads = new Map(current);

        reads.delete(itemId);

        return reads;
      });

      if (
        liveSession.current !== session ||
        !shown.current?.catalog.items.some((item) => item.id === itemId)
      ) {
        return;
      }
      if ("problem" in read) {
        setMessage(read.problem);
        return;
      }

      const filledId = filledIds.current.get(itemId);

      filledIds.current.set(itemId, read.pack.manifest.id);
      setOpen((current) =>
        current?.session === session
          ? changedOpen(current, (catalog) =>
              withItemChanged(catalog, itemId, (item) =>
                withPack(item, read.pack, read.source, read.icon, filledId)
              )
            )
          : current
      );
      setMessage(read.notice);
    },
    [fs]
  );

  const pickSourceFile = useCallback(
    async (itemId: string): Promise<void> => {
      if (!open) return;

      const { session } = open;
      const { info } = open.catalog;
      const pack = open.catalog.kind === APP_CATALOG_KIND;
      const [path] =
        (await pickFile({
          directory: info.folder,
          mode: "open",
          title: pack
            ? "Choose the app's pack"
            : `Choose the ${info.itemName}'s file`,
          ...(pack && { types: PACK_TYPES }),
        })) ?? [];

      if (!path) return;
      if (pack) {
        await fillFromPack(session, itemId, path);
        return;
      }

      let size: number | undefined;

      try {
        size = (await fs.stat(path)).size;
      } catch {
        // empty
      }

      if (liveSession.current !== session) return;

      updateItem(itemId, {
        size,
        source: { path },
        ...(!open.catalog.items.find((item) => item.id === itemId)?.title && {
          title: basename(path).replace(/\.[^.]+$/, ""),
        }),
      });
    },
    [fillFromPack, fs, open, pickFile, updateItem]
  );

  const pickImage = useCallback(
    async (itemId: string): Promise<void> => {
      const appIcon = open?.catalog.kind === APP_CATALOG_KIND;
      const session = open?.session;
      const [path] =
        (await pickFile({
          directory: "/Users/Public/Pictures",
          mode: "open",
          title: "Choose a picture",
          types: PICTURE_TYPES,
        })) ?? [];

      if (!path) return;

      const extension = path.slice(path.lastIndexOf(".")).toLowerCase();
      const mime = MIME_OF_PICTURE[extension];

      try {
        const bytes = await fs.readFile(path);

        if (liveSession.current !== session) return;
        if (!mime || bytes.length > MAX_PICTURE_BYTES) {
          setMessage(
            appIcon
              ? APP_ICON_TEXT
              : `A picture put into the catalog must be a PNG, JPEG or WebP of up to ${MAX_PICTURE_BYTES / 1024} KB; a larger one can be named by its path or its address instead.`
          );
          return;
        }

        const image = `data:${mime};base64,${bytes.toString("base64")}`;

        if (appIcon && appIconOf(image) === undefined) {
          setMessage(APP_ICON_TEXT);
          return;
        }

        updateItem(itemId, { image });
      } catch {
        setMessage("The picture could not be read.");
      }
    },
    [fs, open?.catalog.kind, open?.session, pickFile, updateItem]
  );

  const fetchCatalog = useCallback(
    async (address: string): Promise<void> => {
      setWorking(true);
      setMessage(DOWNLOADING_TEXT);

      try {
        let served: PointerState | undefined;

        try {
          served = await readPointerState(address);
        } catch {
          // empty
        }

        const fileAddress = served?.target ?? address;
        const bytes = await downloadFromAutonomi(fileAddress, {
          maxBytes: MAX_CATALOG_BYTES,
        });
        const parsed = parseCatalogText(
          Buffer.from(bytes).toString("utf8"),
          kinds
        );

        if ("problem" in parsed) {
          setMessage(NOT_A_CATALOG_AT_TEXT(parsed.problem));
          setWorking(false);
          return;
        }

        const [path] =
          (await pickFile({
            defaultName: catalogFileName(parsed.catalog),
            directory: CATALOGS_FOLDER,
            mode: "save",
            title: "Save the downloaded catalog as",
            types: [".json"],
          })) ?? [];

        if (!path) {
          setMessage(undefined);
          setWorking(false);
          return;
        }

        await fs.mkdirRecursive(dirname(path));

        const name = await saveCopy(
          fs,
          dirname(path),
          { address: fileAddress, name: basename(path) },
          bytes
        );

        setWorking(false);
        if (!name) {
          setMessage(NOT_SAVED_TEXT);
          return;
        }

        let saved = join(dirname(path), name);

        if (
          saved !== path &&
          (await fs.deletePath(path)) &&
          (await fs.rename(saved, path))
        ) {
          saved = path;
        }

        if (served) {
          await followCatalog({
            bytes,
            catalog: parsed.catalog,
            path: saved,
            pointer: address,
            state: served,
          });
        }

        setAddressText("");
        await refresh();
        await showCatalog(saved);
        if (served) setMessage(FOLLOWING_TEXT);
      } catch (error) {
        setWorking(false);
        setMessage(failureText(error));
      }
    },
    [fs, kinds, pickFile, refresh, showCatalog]
  );

  const download = useCallback((): Promise<void> => {
    const address = normalizeAddress(
      addressText
        .replace(/^\s*(?:autonomi|ant):\/\//i, "")
        .replace(/\/\s*$/, "")
    );

    if (!address) {
      setMessage(NOT_ADDRESS_TEXT);
      return Promise.resolve();
    }
    if (!autonomiAllowed()) {
      setMessage(AUTONOMI_OFF_TEXT);
      return Promise.resolve();
    }

    return askFirst(() => fetchCatalog(address));
  }, [addressText, askFirst, fetchCatalog]);

  const writeKind = useCallback(
    async (info: KindInfo): Promise<string | undefined> => {
      const path = kindPath(info);

      try {
        await fs.mkdirRecursive(KINDS_FOLDER);

        const written = await fs.writeFile(
          path,
          Buffer.from(serializeKind(info)),
          true
        );

        if (!written) return KIND_NOT_SAVED_TEXT;
        await fs.updateFolder(KINDS_FOLDER, basename(path));
      } catch {
        return KIND_NOT_SAVED_TEXT;
      }

      return undefined;
    },
    [fs]
  );

  const newKind = useCallback((): void => {
    setKindDraft(newKindDraft());
    setMessage(undefined);
  }, []);

  const editKind = useCallback(
    (kind: CatalogKind): void => {
      const info = kinds.find((kept) => kept.kind === kind);

      if (info) {
        setKindDraft(draftOf(info));
        setMessage(undefined);
      }
    },
    [kinds]
  );

  const changeKind = useCallback((patch: Partial<KindDraft>): void => {
    setKindDraft((current) => (current ? { ...current, ...patch } : current));
    setMessage(undefined);
  }, []);

  const cancelKind = useCallback((): void => {
    setKindDraft(undefined);
    setMessage(undefined);
  }, []);

  const saveKind = useCallback(async (): Promise<void> => {
    if (!kindDraft) return;

    const info = infoOfDraft(kindDraft);

    if (typeof info === "string") {
      setMessage(info);
      return;
    }

    const taken = kindDraft.existing
      ? undefined
      : kinds.find(({ kind }) => kind === info.kind);

    if (taken) {
      setMessage(KIND_TAKEN_TEXT(taken.name, taken.kind));
      return;
    }

    const problem = await writeKind(info);

    if (problem) {
      setMessage(problem);
      return;
    }

    setKindDraft(undefined);
    setOpen((current) =>
      current?.catalog.kind === info.kind
        ? {
            ...current,
            catalog: withKindInfo(current.catalog, info),
            dirty: true,
          }
        : current
    );
    await refresh();
    setMessage(KIND_SAVED_TEXT(info.name));
  }, [kindDraft, kinds, refresh, writeKind]);

  const deleteKind = useCallback(async (): Promise<void> => {
    const info = kinds.find((kept) => kept.kind === kindDraft?.existing);

    if (!info) return;

    try {
      await fs.deletePath(kindPath(info));
      await fs.updateFolder(KINDS_FOLDER, kindFileName(info));
    } catch {
      setMessage("The kind's file could not be deleted.");
      return;
    }

    setKindDraft(undefined);
    await refresh();
    setMessage(KIND_DELETED_TEXT(info.name));
  }, [fs, kindDraft?.existing, kinds, refresh]);

  const keepKind = useCallback(async (): Promise<void> => {
    if (!open?.catalog.info.custom) return;

    const { info } = open.catalog;
    const problem = await writeKind(info);

    if (problem) {
      setMessage(problem);
      return;
    }

    await refresh();
    setMessage(KIND_KEPT_TEXT(info.name));
  }, [open, refresh, writeKind]);

  const pickKindIcon = useCallback(async (): Promise<void> => {
    const [path] =
      (await pickFile({
        directory: "/Users/Public/Pictures",
        mode: "open",
        title: "Choose the kind's icon",
        types: PICTURE_TYPES,
      })) ?? [];

    if (!path) return;

    const extension = path.slice(path.lastIndexOf(".")).toLowerCase();
    const mime = MIME_OF_PICTURE[extension];

    try {
      const bytes = await fs.readFile(path);
      const icon = mime && `data:${mime};base64,${bytes.toString("base64")}`;

      if (!icon || icon.length > MAX_KIND_ICON_LENGTH) {
        setMessage(
          `An icon must be a PNG, JPEG or WebP of up to about ${Math.floor((MAX_KIND_ICON_LENGTH * 3) / 4 / 1024)} KB: a small square picture.`
        );
        return;
      }

      changeKind({ icon });
    } catch {
      setMessage("The picture could not be read.");
    }
  }, [changeKind, fs, pickFile]);

  const answerUnsaved = useCallback(
    async (answer: UnsavedAnswer): Promise<void> => {
      const action = unsavedAction;

      setUnsavedAction(undefined);
      if (!action || answer === "cancel") return;
      if (answer === "save" && !(await save())) return;

      await action();
    },
    [save, unsavedAction]
  );

  const unsavedQuestion = useMemo(
    (): string | undefined =>
      unsavedAction && open
        ? UNSAVED_QUESTION_TEXT(open.catalog.title || basename(open.path))
        : undefined,
    [open, unsavedAction]
  );

  const readingPacks = useMemo(
    (): ReadonlySet<string> =>
      new Set(
        [...packReads]
          .filter(([, session]) => session === open?.session)
          .map(([itemId]) => itemId)
      ),
    [open?.session, packReads]
  );

  const kindKept = useMemo(
    (): boolean =>
      !open?.catalog.info.custom ||
      kinds.some(({ kind }) => kind === open.catalog.kind),
    [kinds, open]
  );

  const versions = useMemo((): CatalogVersion[] => {
    if (!open) return [];

    const uploaded = uploads.earlier.filter(
      (item: UploadItem) =>
        item.path === open.path && item.state === "uploaded" && item.address
    );
    const record = syncRecordOf(open.path);
    const listed = uploaded.map((item) => ({
      address: item.address ?? "",
      at: item.finishedAt ?? item.startedAt,
    }));

    if (
      record &&
      !isPrivateUpload(record) &&
      !listed.some(({ address }) => address === record.address)
    ) {
      listed.push({ address: record.address, at: record.uploadedAt });
    }

    return listed.sort((one, other) => other.at - one.at);
  }, [open, uploads]);

  return {
    addItem,
    addressText,
    answerUnsaved,
    cancelKind,
    catalogs,
    changeKind,
    closeCatalog,
    deleteKind,
    download,
    editKind,
    flow,
    keepKind,
    kindDraft,
    kindKept,
    kinds,
    message,
    moveItem,
    networkStates,
    newCatalog,
    newKind,
    open,
    openCatalog,
    openInApp,
    openOther,
    pickImage,
    pickKindIcon,
    pickSourceFile,
    readingPacks,
    refresh,
    removeItem,
    save,
    saveAs,
    saveKind,
    selectedId,
    selectItem: setSelectedId,
    setAddressText,
    setTitle,
    unsavedQuestion,
    updateItem,
    upload,
    versions,
    working,
  };
};

export default useCatalogCrafter;
