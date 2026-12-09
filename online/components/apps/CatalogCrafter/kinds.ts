import { sha256 } from "@noble/hashes/sha256";
import {
  APP_CATALOG_ITEMS_KEY,
  APP_CATALOG_KIND,
  APP_FIELDS,
} from "utils/apps/appCatalog";


export type BuiltInKind =
  | "addresses"
  | "apps"
  | "documents"
  | "files"
  | "flash"
  | "games"
  | "music"
  | "programs"
  | "systems"
  | "videos";
export type CatalogKind = string;

export type ItemSource = { address: string } | { path: string };

export type ImageRef = ItemSource | string;

export type CatalogItem = {
  addedAt?: string;
  contentType?: string;
  description?: string;
  extra: Readonly<Record<string, unknown>>;
  fields: Record<string, number | string | undefined>;
  id: string;
  image?: ImageRef;
  size?: number;
  source: ItemSource;
  tags?: string[];
  title: string;
};

export type Catalog = {
  info: KindInfo;
  items: CatalogItem[];
  kind: CatalogKind;
  rest: Readonly<Record<string, unknown>>;
  title: string;
};

export type ParsedCatalog = { catalog: Catalog } | { problem: string };

export type FieldSpec = {
  key: string;
  label: string;
  options?: readonly string[];
  placeholder?: string;
  type: "number" | "text";
  unit?: "seconds";
};

export type KindInfo = {
  app?: { name: string; pid: string };
  custom?: true;
  fields: readonly FieldSpec[];
  folder: string;
  icon: string;
  imageKey: string;
  itemName: string;
  itemNamePlural: string;
  itemsKey: string;
  kind: CatalogKind;
  name: string;
  prefix: string;
};

export type KindSchema = {
  app?: { name: string; pid: string };
  fields: FieldSpec[];
  folder?: string;
  icon?: string;
  imageKey: string;
  itemName: string;
  itemNamePlural: string;
  itemsKey: string;
  name: string;
};

export const CATALOG_VERSION = 1;
export const MAX_CATALOG_BYTES = 16 * 1024 ** 2;
export const MAX_ITEMS = 20_000;
export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_TAG_LENGTH = 32;
export const MAX_TAGS = 20;
export const MAX_TEXT_FIELD_LENGTH = 200;
export const MAX_IMAGE_LENGTH = 256 * 1024;
export const PUBLIC_FOLDER = "/Users/Public";
export const CATALOGS_FOLDER = `${PUBLIC_FOLDER}/Documents/Catalogs`;

export const MAX_KIND_FIELDS = 30;
export const MAX_KIND_OPTIONS = 50;
export const MAX_KIND_ICON_LENGTH = 48 * 1024;
export const DEFAULT_KIND_ICON = "/System/Icons/catalog_crafter.webp";
export const DEFAULT_KIND_FOLDER = `${PUBLIC_FOLDER}/Documents`;

export const NOT_JSON_TEXT = "The file is not a JSON file.";
export const NOT_A_CATALOG_TEXT =
  "The file is not a catalog: it has no videos, tracks, games, apps, programs, systems, documents, movies, addresses or files, and names no kind of its own.";
export const UNKNOWN_KIND_TEXT = (kind: string): string =>
  `The catalog is of a kind this OS does not keep, "${kind}", and carries no definition of it.`;
export const NO_ITEMS_TEXT = (info: KindInfo): string =>
  `The catalog has no "${info.itemsKey}" list of its ${info.itemNamePlural}.`;
export const WRONG_VERSION_TEXT = `The catalog is not of version ${CATALOG_VERSION}.`;
export const TOO_LARGE_TEXT = `The catalog is larger than ${MAX_CATALOG_BYTES / 1024 ** 2} MB.`;
export const TOO_MANY_TEXT = `The catalog has more than ${MAX_ITEMS.toLocaleString("en-US")} items.`;

export const problemClause = (problem: string): string => {
  const clause = problem
    .replace(/^The file is not a catalog: /, "")
    .replace(/^The (?:catalog|file) /, "it ");

  return `${clause.charAt(0).toLowerCase()}${clause.slice(1)}`;
};

const MAX_ID_LENGTH = 100;
const MAX_KIND_ID_LENGTH = 40;
const MAX_NAME_LENGTH = 40;
const MAX_KEY_LENGTH = 40;
const MAX_LABEL_LENGTH = 40;
const MAX_OPTION_LENGTH = 60;
const MAX_APP_NAME_LENGTH = 60;
const MAX_PID_LENGTH = 100;
const MAX_PATH_LENGTH = 1024;
const MAX_DATE_LENGTH = 64;
const MAX_TYPE_LENGTH = 100;
const MAX_DURATION_SECONDS = 1e7;
const MAX_WHOLE = 9999;
const WHOLE_MUSIC_FIELDS: ReadonlySet<string> = new Set([
  "trackNumber",
  "year",
]);
const ID_LENGTH = 12;
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
const ADDRESS = /^[\da-f]{64}$/i;
const KIND_ID = /^[a-z][\da-z-]{1,39}$/;
const FILE_KEY = /^[a-z_]\w{0,39}$/i;
const FILE_KEYS = new Set(["kind", "schema", "title", "version"]);
const CONTENT_TYPE = /^[a-z]+\/[\w.+-]+$/;
const DATA_URL_IMAGE =
  /^data:image\/(?:jpeg|png|webp);base64,[\d+/A-Za-z]+={0,2}$/;
const BOM = "﻿";
export const GAME_SYSTEMS = Object.freeze([
  "nes",
  "snes",
  "gb",
  "gbc",
  "gba",
  "n64",
  "nds",
  "segaMD",
  "segaMS",
  "segaGG",
  "sega32x",
  "pce",
  "atari2600",
  "atari5200",
  "atari7800",
  "lynx",
  "jaguar",
  "ngp",
  "vb",
  "ws",
]);

export const PROGRAM_PLATFORMS = Object.freeze(["win32", "win16"]);

export const SYSTEM_FORMATS = Object.freeze(["iso", "img", "bin"]);

const DURATION: FieldSpec = {
  key: "duration",
  label: "Length",
  placeholder: "seconds",
  type: "number",
  unit: "seconds",
};

export const KINDS: Readonly<Record<BuiltInKind, KindInfo>> = Object.freeze({
  addresses: {
    app: { name: "Autonomi Browser", pid: "AutonomiBrowser" },
    fields: [
      {
        key: "website",
        label: "Website",
        placeholder: "Lighthouse",
        type: "text",
      },
      { key: "author", label: "Author", type: "text" },
    ],
    folder: `${PUBLIC_FOLDER}/Documents`,
    icon: "/System/Icons/autonomi_browser.webp",
    imageKey: "image",
    itemName: "address",
    itemNamePlural: "addresses",
    itemsKey: "addresses",
    kind: "addresses",
    name: "Addresses",
    prefix: "w",
  },
  apps: {
    app: { name: "App Store", pid: "AppStore" },
    fields: [
      {
        key: APP_FIELDS.appId,
        label: "App id",
        placeholder: "my-app",
        type: "text",
      },
      {
        key: APP_FIELDS.version,
        label: "Version",
        placeholder: "1.0.0",
        type: "text",
      },
      { key: APP_FIELDS.publisher, label: "Publisher", type: "text" },
      {
        key: APP_FIELDS.sha256,
        label: "SHA-256",
        placeholder: "64 hex digits",
        type: "text",
      },
      {
        key: APP_FIELDS.publicKey,
        label: "Publisher key",
        placeholder: "43 base64url characters",
        type: "text",
      },
    ],
    folder: `${PUBLIC_FOLDER}/Documents`,
    icon: "/System/Icons/wapm.webp",
    imageKey: APP_FIELDS.icon,
    itemName: "app",
    itemNamePlural: "apps",
    itemsKey: APP_CATALOG_ITEMS_KEY,
    kind: APP_CATALOG_KIND,
    name: "Apps",
    prefix: "a",
  },
  documents: {
    app: { name: "PDF", pid: "PDF" },
    fields: [
      { key: "author", label: "Author", type: "text" },
      { key: "year", label: "Year", placeholder: "2024", type: "number" },
      { key: "pages", label: "Pages", placeholder: "120", type: "number" },
      { key: "publisher", label: "Publisher", type: "text" },
      {
        key: "licence",
        label: "Licence",
        placeholder: "CC BY 4.0",
        type: "text",
      },
    ],
    folder: `${PUBLIC_FOLDER}/Documents`,
    icon: "/System/Icons/pdf.webp",
    imageKey: "cover",
    itemName: "document",
    itemNamePlural: "documents",
    itemsKey: "documents",
    kind: "documents",
    name: "Documents",
    prefix: "d",
  },
  files: {
    fields: [],
    folder: `${PUBLIC_FOLDER}/Documents`,
    icon: "/System/Icons/autonomi.webp",
    imageKey: "image",
    itemName: "file",
    itemNamePlural: "files",
    itemsKey: "files",
    kind: "files",
    name: "Files",
    prefix: "f",
  },
  flash: {
    app: { name: "Flash Player", pid: "app-ruffle" },
    fields: [
      { key: "author", label: "Author", type: "text" },
      { key: "year", label: "Year", placeholder: "2005", type: "number" },
      {
        key: "licence",
        label: "Licence",
        placeholder: "CC BY 4.0",
        type: "text",
      },
    ],
    folder: `${PUBLIC_FOLDER}/Documents/Flash`,
    icon: "/System/Icons/ruffle.webp",
    imageKey: "cover",
    itemName: "movie",
    itemNamePlural: "movies",
    itemsKey: "movies",
    kind: "flash",
    name: "Flash",
    prefix: "m",
  },
  games: {
    app: { name: "Emulator", pid: "Emulator" },
    fields: [
      { key: "system", label: "System", options: GAME_SYSTEMS, type: "text" },
      { key: "year", label: "Year", placeholder: "1990", type: "number" },
      { key: "publisher", label: "Publisher", type: "text" },
    ],
    folder: `${PUBLIC_FOLDER}/Documents`,
    icon: "/System/Icons/emulator.webp",
    imageKey: "cover",
    itemName: "game",
    itemNamePlural: "games",
    itemsKey: "games",
    kind: "games",
    name: "Games",
    prefix: "g",
  },
  music: {
    app: { name: "AutoMusic", pid: "app-automusic" },
    fields: [
      { key: "artist", label: "Artist", type: "text" },
      { key: "album", label: "Album", type: "text" },
      { key: "year", label: "Year", placeholder: "2026", type: "number" },
      { key: "trackNumber", label: "Track", placeholder: "1", type: "number" },
      { key: "genre", label: "Genre", type: "text" },
      DURATION,
    ],
    folder: `${PUBLIC_FOLDER}/Music`,
    icon: "/System/Icons/automusic.webp",
    imageKey: "cover",
    itemName: "song",
    itemNamePlural: "songs",
    itemsKey: "tracks",
    kind: "music",
    name: "Music",
    prefix: "t",
  },
  programs: {
    app: { name: "BoxedWine", pid: "BoxedWine" },
    fields: [
      {
        key: "platform",
        label: "Platform",
        options: PROGRAM_PLATFORMS,
        type: "text",
      },
      { key: "version", label: "Version", placeholder: "1.0", type: "text" },
      { key: "year", label: "Year", placeholder: "1998", type: "number" },
      { key: "publisher", label: "Publisher", type: "text" },
    ],
    folder: `${PUBLIC_FOLDER}/Documents`,
    icon: "/System/Icons/boxedwine.webp",
    imageKey: "icon",
    itemName: "program",
    itemNamePlural: "programs",
    itemsKey: "programs",
    kind: "programs",
    name: "Programs",
    prefix: "p",
  },
  systems: {
    app: { name: "Virtual x86", pid: "V86" },
    fields: [
      {
        key: "format",
        label: "Format",
        options: SYSTEM_FORMATS,
        type: "text",
      },
      { key: "version", label: "Version", placeholder: "1.0", type: "text" },
      { key: "year", label: "Year", placeholder: "1995", type: "number" },
      { key: "publisher", label: "Publisher", type: "text" },
    ],
    folder: `${PUBLIC_FOLDER}/Documents`,
    icon: "/System/Icons/v86.webp",
    imageKey: "cover",
    itemName: "system",
    itemNamePlural: "systems",
    itemsKey: "systems",
    kind: "systems",
    name: "Operating systems",
    prefix: "s",
  },
  videos: {
    app: { name: "AutoTube", pid: "app-autotube" },
    fields: [DURATION, { key: "author", label: "Author", type: "text" }],
    folder: `${PUBLIC_FOLDER}/Videos`,
    icon: "/System/Icons/autotube.webp",
    imageKey: "thumbnail",
    itemName: "video",
    itemNamePlural: "videos",
    itemsKey: "videos",
    kind: "videos",
    name: "Videos",
    prefix: "v",
  },
});

export const KIND_ORDER: readonly BuiltInKind[] = Object.freeze([
  "videos",
  "music",
  "games",
  "apps",
  "programs",
  "systems",
  "documents",
  "flash",
  "addresses",
  "files",
]);

export const isBuiltInKind = (kind: string): kind is BuiltInKind =>
  Object.hasOwn(KINDS, kind);

const BUILT_IN_ITEMS_KEYS = new Set(
  KIND_ORDER.map((kind) => KINDS[kind].itemsKey)
);

export const COMMON_KEYS: ReadonlySet<string> = new Set([
  "addedAt",
  "contentType",
  "description",
  "id",
  "size",
  "source",
  "tags",
  "title",
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown, most: number): string | undefined =>
  typeof value === "string" ? value.trim().slice(0, most) : undefined;

const base32Of = (bytes: Uint8Array): string =>
  Array.from(bytes.subarray(0, ID_LENGTH), (byte) => BASE32[byte % 32]).join(
    ""
  );

const randomBytes = (length: number): Uint8Array => {
  const bytes = new Uint8Array(length);

  if (typeof crypto === "object" && crypto?.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  return bytes;
};

export const newItemId = (info: KindInfo): string =>
  `${info.prefix}-${base32Of(randomBytes(ID_LENGTH))}`;

export const sourceKey = (source: ItemSource): string =>
  "address" in source
    ? `address:${source.address.toLowerCase()}`
    : `path:${source.path}`;

const idFromSource = (info: KindInfo, source: ItemSource): string =>
  `${info.prefix}-${base32Of(sha256(Uint8Array.from(Buffer.from(sourceKey(source), "utf8"))))}`;

const hasControl = (text: string): boolean =>
  [...text].some((character) => {
    const code = character.codePointAt(0) ?? 0;

    return (code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f;
  });

export const isOsPath = (path: string): boolean =>
  path.length <= MAX_PATH_LENGTH &&
  path.startsWith("/") &&
  !hasControl(path) &&
  (path === "/" ||
    path
      .slice(1)
      .split("/")
      .every((part) => part !== "" && part !== "." && part !== ".."));

export const isContentType = (text: string): boolean =>
  text.length <= MAX_TYPE_LENGTH && CONTENT_TYPE.test(text);

export const isSize = (size: number): boolean =>
  Number.isSafeInteger(size) && size >= 0;

export const isFieldNumber = (
  info: KindInfo,
  spec: FieldSpec,
  value: number
): boolean =>
  Number.isFinite(value) &&
  value >= 0 &&
  (spec.unit !== "seconds" || value <= MAX_DURATION_SECONDS) &&
  (info.kind !== "music" ||
    !WHOLE_MUSIC_FIELDS.has(spec.key) ||
    (Number.isInteger(value) && value <= MAX_WHOLE));

export const normalizeAddress = (text: string): string | undefined => {
  const trimmed = text.trim().replace(/^0x/i, "");

  return ADDRESS.test(trimmed) ? trimmed.toLowerCase() : undefined;
};

export const readSource = (value: unknown): ItemSource | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value.address === "string") {
    const address = normalizeAddress(value.address);

    return address ? { address } : undefined;
  }
  if (
    typeof value.path === "string" &&
    value.path.startsWith("/") &&
    value.path.length <= MAX_PATH_LENGTH
  ) {
    return { path: value.path };
  }

  return undefined;
};

const readImage = (value: unknown): ImageRef | undefined => {
  if (typeof value === "string") {
    return value.length <= MAX_IMAGE_LENGTH && DATA_URL_IMAGE.test(value)
      ? value
      : undefined;
  }

  return readSource(value);
};

export const normalizeTags = (tags: readonly string[]): string[] =>
  [
    ...new Set(
      tags
        .map((tag) => tag.trim().toLowerCase().slice(0, MAX_TAG_LENGTH))
        .filter(Boolean)
    ),
  ].slice(0, MAX_TAGS);

const readTags = (value: unknown): string[] | undefined =>
  Array.isArray(value)
    ? normalizeTags(value.filter((tag) => typeof tag === "string"))
    : undefined;

const readNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;

const readField = (
  value: unknown,
  spec: FieldSpec
): number | string | undefined =>
  spec.type === "number"
    ? readNumber(value)
    : textOf(value, MAX_TEXT_FIELD_LENGTH) || undefined;

const isKindId = (id: unknown): id is string =>
  typeof id === "string" &&
  id.length <= MAX_KIND_ID_LENGTH &&
  KIND_ID.test(id) &&
  !isBuiltInKind(id);

const isFileKey = (key: unknown): key is string =>
  typeof key === "string" && key.length <= MAX_KEY_LENGTH && FILE_KEY.test(key);

const readIcon = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  if (value.startsWith("/")) {
    return isOsPath(value) && !value.includes("\\") ? value : undefined;
  }

  return value.length <= MAX_KIND_ICON_LENGTH && DATA_URL_IMAGE.test(value)
    ? value
    : undefined;
};

const readFieldSpec = (
  value: unknown,
  index: number,
  imageKey: string,
  keys: Set<string>
): FieldSpec | string => {
  const what = `field ${index + 1}`;

  if (!isRecord(value)) return `The kind's ${what} is not an object.`;
  if (!isFileKey(value.key) || COMMON_KEYS.has(value.key)) {
    return `The kind's ${what} needs a key of letters, digits and underscores that is not one every item has (title, source, tags…).`;
  }
  if (value.key === imageKey) {
    return `The kind's ${what} has the picture's key, ${imageKey}.`;
  }
  if (keys.has(value.key)) {
    return `The kind has two fields with the key ${value.key}.`;
  }

  const label = textOf(value.label, MAX_LABEL_LENGTH);

  if (!label) return `The kind's ${what} (${value.key}) needs a label.`;
  if (value.type !== "number" && value.type !== "text") {
    return `The kind's ${what} (${value.key}) must be of type text or number.`;
  }

  const options = Array.isArray(value.options)
    ? [
        ...new Set(
          value.options
            .filter((option): option is string => typeof option === "string")
            .map((option) => option.trim().slice(0, MAX_OPTION_LENGTH))
            .filter(Boolean)
        ),
      ].slice(0, MAX_KIND_OPTIONS)
    : [];
  const placeholder = textOf(value.placeholder, MAX_OPTION_LENGTH);

  keys.add(value.key);

  return {
    key: value.key,
    label,
    ...(options.length > 0 && { options }),
    ...(placeholder && { placeholder }),
    type: value.type,
    ...(value.type === "number" &&
      value.unit === "seconds" && { unit: "seconds" }),
  };
};

export const parseKindSchema = (
  id: unknown,
  value: unknown
): KindInfo | string => {
  if (!isKindId(id)) {
    return "A kind's id is lowercase letters, digits and dashes, from a letter, 2 to 40 long, and not one of the built-in kinds.";
  }
  if (!isRecord(value)) return `The kind ${id} has no definition.`;

  const name = textOf(value.name, MAX_NAME_LENGTH);
  const itemName = textOf(value.itemName, MAX_NAME_LENGTH);
  const itemNamePlural = textOf(value.itemNamePlural, MAX_NAME_LENGTH);

  if (!name) return "The kind needs a name.";
  if (!itemName || !itemNamePlural) {
    return "The kind needs what one item is called, and what several are.";
  }
  if (
    !isFileKey(value.itemsKey) ||
    FILE_KEYS.has(value.itemsKey) ||
    BUILT_IN_ITEMS_KEYS.has(value.itemsKey)
  ) {
    return `The kind's items' field needs a name of letters, digits and underscores that is not ${[...FILE_KEYS, ...BUILT_IN_ITEMS_KEYS].join(", ")}.`;
  }
  if (!isFileKey(value.imageKey) || COMMON_KEYS.has(value.imageKey)) {
    return "The kind's picture's field needs a name of letters, digits and underscores that is not one every item has.";
  }
  if (!Array.isArray(value.fields) || value.fields.length > MAX_KIND_FIELDS) {
    return `The kind's fields must be a list of up to ${MAX_KIND_FIELDS}.`;
  }

  const fields: FieldSpec[] = [];
  const keys = new Set<string>();

  for (const [index, field] of value.fields.entries()) {
    const spec = readFieldSpec(field, index, value.imageKey, keys);

    if (typeof spec === "string") return spec;
    fields.push(spec);
  }

  if (value.icon !== undefined && readIcon(value.icon) === undefined) {
    return `The kind's icon must be a PNG, JPEG or WebP data URL of up to ${MAX_KIND_ICON_LENGTH / 1024} KB, or a path of the OS.`;
  }

  let app: KindInfo["app"];

  if (value.app !== undefined) {
    const appName = isRecord(value.app)
      ? textOf(value.app.name, MAX_APP_NAME_LENGTH)
      : undefined;
    const pid = isRecord(value.app)
      ? textOf(value.app.pid, MAX_PID_LENGTH)
      : undefined;

    if (!appName || !pid) {
      return "The kind's app needs a name and a process id.";
    }
    app = { name: appName, pid };
  }
  if (
    value.folder !== undefined &&
    (typeof value.folder !== "string" ||
      !value.folder.startsWith("/") ||
      value.folder.length > MAX_PATH_LENGTH)
  ) {
    return "The kind's folder must be a path of the OS.";
  }

  return {
    ...(app && { app }),
    custom: true,
    fields,
    folder:
      typeof value.folder === "string" ? value.folder : DEFAULT_KIND_FOLDER,
    icon: readIcon(value.icon) ?? DEFAULT_KIND_ICON,
    imageKey: value.imageKey,
    itemName,
    itemNamePlural,
    itemsKey: value.itemsKey,
    kind: id,
    name,
    prefix: id[0],
  };
};

export const kindSchemaOf = (info: KindInfo): KindSchema => ({
  ...(info.app && { app: { ...info.app } }),
  fields: info.fields.map((spec) => ({ ...spec })),
  ...(info.folder !== DEFAULT_KIND_FOLDER && { folder: info.folder }),
  ...(info.icon !== DEFAULT_KIND_ICON && { icon: info.icon }),
  imageKey: info.imageKey,
  itemName: info.itemName,
  itemNamePlural: info.itemNamePlural,
  itemsKey: info.itemsKey,
  name: info.name,
});

export const kindOf = (
  json: Record<string, unknown>,
  kinds: readonly KindInfo[] = []
): { info: KindInfo } | { problem: string } => {
  const builtIn = KIND_ORDER.find((kind) =>
    Array.isArray(json[KINDS[kind].itemsKey])
  );

  if (builtIn) return { info: KINDS[builtIn] };
  if (typeof json.kind !== "string") return { problem: NOT_A_CATALOG_TEXT };

  const kept = kinds.find(({ kind }) => kind === json.kind);
  const carried =
    json.schema === undefined
      ? undefined
      : parseKindSchema(json.kind, json.schema);
  let info: KindInfo | string;

  if (
    kept &&
    (typeof carried !== "object" ||
      (carried.itemsKey === kept.itemsKey &&
        carried.imageKey === kept.imageKey))
  ) {
    info = kept;
  } else if (carried === undefined) {
    return { problem: UNKNOWN_KIND_TEXT(json.kind) };
  } else info = carried;

  if (typeof info === "string") return { problem: info };

  return Array.isArray(json[info.itemsKey])
    ? { info }
    : { problem: NO_ITEMS_TEXT(info) };
};

const readItem = (
  info: KindInfo,
  value: unknown,
  index: number
): CatalogItem | string => {
  const what = `${info.itemName} ${index + 1}`;

  if (!isRecord(value)) return `The ${what} is not an object.`;

  const title = textOf(value.title, MAX_TITLE_LENGTH);
  const source = readSource(value.source);

  if (!title) return `The ${what} has no title.`;
  if (!source) {
    return `The ${what} has no source: an Autonomi address, or a path of the OS.`;
  }

  const fields: CatalogItem["fields"] = {};
  const known = new Set([...COMMON_KEYS, info.imageKey]);

  for (const spec of info.fields) {
    const field = readField(value[spec.key], spec);

    if (field !== undefined) fields[spec.key] = field;
    known.add(spec.key);
  }

  const extra = Object.fromEntries(
    Object.entries(value).filter(([key]) => !known.has(key))
  );
  const id = textOf(value.id, MAX_ID_LENGTH) || idFromSource(info, source);
  const contentType = textOf(value.contentType, MAX_TYPE_LENGTH);
  const addedAt = textOf(value.addedAt, MAX_DATE_LENGTH);

  return {
    ...(addedAt && { addedAt }),
    ...(contentType && CONTENT_TYPE.test(contentType) && { contentType }),
    ...(textOf(value.description, MAX_DESCRIPTION_LENGTH) && {
      description: textOf(value.description, MAX_DESCRIPTION_LENGTH),
    }),
    extra,
    fields,
    id,
    ...(readImage(value[info.imageKey]) !== undefined && {
      image: readImage(value[info.imageKey]),
    }),
    ...(readNumber(value.size) !== undefined && {
      size: readNumber(value.size),
    }),
    source,
    ...(readTags(value.tags) && { tags: readTags(value.tags) }),
    title,
  };
};

export const defaultRest = (kind: CatalogKind): Record<string, unknown> => {
  if (kind === "videos") return { playlists: [] };
  if (kind === "music") return { albums: [], liked: [], playlists: [] };

  return {};
};

export const parseCatalogText = (
  text: string,
  kinds: readonly KindInfo[] = []
): ParsedCatalog => {
  if (Buffer.byteLength(text, "utf8") > MAX_CATALOG_BYTES) {
    return { problem: TOO_LARGE_TEXT };
  }

  let json: unknown;

  try {
    json = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text);
  } catch {
    return { problem: NOT_JSON_TEXT };
  }

  if (!isRecord(json)) return { problem: NOT_A_CATALOG_TEXT };

  const resolved = kindOf(json, kinds);

  if ("problem" in resolved) return resolved;
  if (json.version !== CATALOG_VERSION) return { problem: WRONG_VERSION_TEXT };

  const { info } = resolved;
  const { kind } = info;
  const listed = json[info.itemsKey] as unknown[];

  if (listed.length > MAX_ITEMS) return { problem: TOO_MANY_TEXT };

  const items: CatalogItem[] = [];
  const ids = new Set<string>();

  for (const [index, value] of listed.entries()) {
    const item = readItem(info, value, index);

    if (typeof item === "string") return { problem: item };
    if (ids.has(item.id)) {
      return { problem: `Two ${info.itemNamePlural} have the id ${item.id}.` };
    }
    ids.add(item.id);
    items.push(item);
  }

  const rest = Object.fromEntries(
    Object.entries(json).filter(
      ([key]) =>
        ![info.itemsKey, "kind", "schema", "title", "version"].includes(key)
    )
  );

  return {
    catalog: {
      info,
      items,
      kind,
      rest: { ...defaultRest(kind), ...rest },
      title: textOf(json.title, MAX_TITLE_LENGTH) ?? "",
    },
  };
};

const writeItem = (
  info: KindInfo,
  item: CatalogItem
): Record<string, unknown> => {
  const fields: Record<string, number | string> = {};
  const known = new Set([...COMMON_KEYS, info.imageKey]);

  for (const { key } of info.fields) {
    const value = item.fields[key];

    if (value !== undefined && value !== "") fields[key] = value;
    known.add(key);
  }

  const extra = Object.fromEntries(
    Object.entries(item.extra).filter(([key]) => !known.has(key))
  );

  return {
    id: item.id,
    title: item.title,
    ...(item.description && { description: item.description }),
    ...(item.tags && item.tags.length > 0 && { tags: item.tags }),
    source:
      "address" in item.source
        ? {
            address:
              normalizeAddress(item.source.address) ?? item.source.address,
          }
        : item.source,
    ...(item.contentType && { contentType: item.contentType }),
    ...(item.size !== undefined && { size: item.size }),
    ...fields,
    ...(item.image !== undefined && { [info.imageKey]: item.image }),
    ...(item.addedAt && { addedAt: item.addedAt }),
    ...extra,
  };
};

export const withKindInfo = (catalog: Catalog, info: KindInfo): Catalog => {
  const known = new Set([
    ...COMMON_KEYS,
    info.imageKey,
    ...info.fields.map(({ key }) => key),
  ]);

  return {
    ...catalog,
    info,
    items: catalog.items.map((item) => {
      const values: Record<string, unknown> = {
        ...item.extra,
        ...Object.fromEntries(
          Object.entries(item.fields).filter(([, value]) => value !== undefined)
        ),
      };
      const fields: CatalogItem["fields"] = {};

      for (const spec of info.fields) {
        const field = readField(values[spec.key], spec);

        if (field !== undefined) fields[spec.key] = field;
      }

      const image = item.image ?? readImage(values[info.imageKey]);

      return {
        ...item,
        ...(image !== undefined && { image }),
        extra: Object.fromEntries(
          Object.entries(values).filter(([key]) => !known.has(key))
        ),
        fields,
      };
    }),
  };
};

export const serializeCatalog = (catalog: Catalog): string => {
  const { info } = catalog;
  const file: Record<string, unknown> = {
    version: CATALOG_VERSION,
    ...(catalog.kind === "videos" || catalog.kind === "music"
      ? {}
      : { kind: catalog.kind }),
    title: catalog.title,
    ...(info.custom ? { schema: kindSchemaOf(info) } : {}),
    [info.itemsKey]: catalog.items.map((item) => writeItem(info, item)),
    ...defaultRest(catalog.kind),
    ...catalog.rest,
  };

  return `${JSON.stringify(file, undefined, 2)}\n`;
};

export const emptyCatalog = (info: KindInfo, title = ""): Catalog => ({
  info,
  items: [],
  kind: info.kind,
  rest: defaultRest(info.kind),
  title,
});

export const newItem = (
  info: KindInfo,
  title: string,
  source: ItemSource
): CatalogItem => ({
  addedAt: new Date().toISOString(),
  extra: {},
  fields: {},
  id: newItemId(info),
  source,
  title,
});

export const catalogFileName = (catalog: Catalog): string => {
  const base =
    catalog.title
      .replaceAll(/[\p{Cc}"*/:<>?\\|]/gu, " ")
      .replaceAll(/\s+/g, " ")
      .trim()
      .slice(0, 80) || `${catalog.info.name} catalog`;

  return `${base}.json`;
};
