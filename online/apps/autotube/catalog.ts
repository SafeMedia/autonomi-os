import { sha256 } from "@noble/hashes/sha256";
import { type AutoTubeSort } from "apps/autotube/settings";


export const CATALOG_VERSION = 1;
export const MAX_CATALOG_BYTES = 16 * 1024 ** 2;
export const MAX_VIDEOS = 20_000;
export const MAX_PLAYLISTS = 2000;
export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_TAG_LENGTH = 32;
export const MAX_TAGS = 20;
export const MAX_THUMBNAIL_LENGTH = 256 * 1024;
export const BACKUP_EXTENSION = ".bak";

const MAX_ID_LENGTH = 100;
const MAX_PATH_LENGTH = 1024;
const MAX_DATE_LENGTH = 64;
const MAX_TYPE_LENGTH = 100;
const MAX_DURATION_SECONDS = 1e7;
const ID_LENGTH = 12;
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
const ADDRESS = /^[\da-f]{64}$/i;
const CONTENT_TYPE = /^[a-z]+\/[\w.+-]+$/;
const DATA_URL_THUMBNAIL =
  /^data:image\/(?:jpeg|png|webp);base64,[\d+/A-Za-z]+={0,2}$/;
const WEB_URL = /^\s*(?:https?:)?\/\//i;
const BOM = "\uFEFF";

export type ImageRef = { address: string } | { path: string } | string;

export type VideoSource = { address: string } | { path: string };

export type CatalogVideo = {
  addedAt?: string;
  author?: string;
  contentType?: string;
  description?: string;
  duration?: number;
  extra?: Readonly<Record<string, unknown>>;
  id: string;
  publishedAt?: string;
  size?: number;
  source: VideoSource;
  tags: string[];
  thumbnail?: ImageRef;
  title: string;
};

export type CatalogPlaylist = {
  addedAt?: string;
  cover?: ImageRef;
  description?: string;
  extra?: Readonly<Record<string, unknown>>;
  id: string;
  tags: string[];
  title: string;
  videos: string[];
};

export type Catalog = {
  extra?: Readonly<Record<string, unknown>>;
  playlists: CatalogPlaylist[];
  title?: string;
  version: typeof CATALOG_VERSION;
  videos: CatalogVideo[];
};

export type SortOrder = AutoTubeSort;

export type ParsedCatalog = { catalog: Catalog } | { problem: string };

export type SavedCatalog =
  | { catalog: Catalog; state: "saved" | "unchanged" }
  | { problem: string; state: "failed" | "refused" };

type Raw = Record<string, unknown>;

class CatalogProblemError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "CatalogProblemError";
  }
}

const VIDEO_FIELDS = new Set([
  "addedAt",
  "author",
  "contentType",
  "description",
  "duration",
  "id",
  "publishedAt",
  "size",
  "source",
  "tags",
  "thumbnail",
  "title",
]);
const PLAYLIST_FIELDS = new Set([
  "addedAt",
  "cover",
  "description",
  "id",
  "tags",
  "title",
  "videos",
]);
const CATALOG_FIELDS = new Set(["playlists", "title", "version", "videos"]);

export const NOT_JSON_TEXT = "The catalog is not a JSON file.";
export const NOT_A_CATALOG_TEXT =
  "The catalog is not an object with a version, its videos and its playlists.";
export const WRONG_VERSION_TEXT =
  "The catalog is not of version 1, the version AutoTube reads.";
export const TOO_LARGE_TEXT = `The catalog is larger than ${MAX_CATALOG_BYTES / 1024 ** 2} MB.`;
export const UNREADABLE_TEXT = "The catalog could not be read.";
export const NOT_WRITTEN_TEXT = "The catalog could not be saved.";
export const BACKUP_NOT_WRITTEN_TEXT =
  "The catalog was not saved: the copy of the version before could not be kept.";

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasControl = (text: string): boolean => {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.codePointAt(index) ?? 0;

    if ((code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f) {
      return true;
    }
  }

  return false;
};

const quoted = (text: string): string =>
  `“${text.length > 40 ? `${text.slice(0, 39)}…` : text}”`;

const extraOf = (
  raw: Raw,
  known: ReadonlySet<string>
): Readonly<Record<string, unknown>> | undefined => {
  const extra = Object.fromEntries(
    Object.entries(raw).filter(([key]) => !known.has(key))
  );

  return Object.keys(extra).length > 0 ? extra : undefined;
};

const textOf = (
  raw: Raw,
  key: string,
  max: number,
  what: string,
  multiline = false
): string | undefined => {
  const value = raw[key];

  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new CatalogProblemError(`${what}: its ${key} is not text.`);
  }

  const text = multiline ? value.replace(/\r\n?/g, "\n").trim() : value.trim();

  if (text.length > max) {
    throw new CatalogProblemError(
      `${what}: its ${key} is longer than ${max.toLocaleString("en-US")} characters.`
    );
  }
  if (hasControl(text) || (!multiline && text.includes("\n"))) {
    throw new CatalogProblemError(
      `${what}: its ${key} holds characters that are not text.`
    );
  }

  return text;
};

const tagsFrom = (value: unknown, what: string): string[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((tag) => typeof tag !== "string")) {
    throw new CatalogProblemError(`${what}: its tags are not a list of text.`);
  }

  const tags = [
    ...new Set(
      (value as string[]).map((tag) => tag.trim().toLowerCase()).filter(Boolean)
    ),
  ];
  const long = tags.find(
    (tag) => tag.length > MAX_TAG_LENGTH || hasControl(tag)
  );

  if (long !== undefined) {
    throw new CatalogProblemError(
      `${what}: the tag ${quoted(long)} is longer than ${MAX_TAG_LENGTH} characters, or not text.`
    );
  }
  if (tags.length > MAX_TAGS) {
    throw new CatalogProblemError(
      `${what}: it has more than ${MAX_TAGS} tags.`
    );
  }

  return tags;
};

const isControl = (character: string, multiline: boolean): boolean => {
  const code = character.codePointAt(0) ?? 0;

  return (
    (code < 0x20 && code !== 0x09 && (code !== 0x0a || !multiline)) ||
    code === 0x7f
  );
};

const cut = (text: string, max: number): string => {
  if (text.length <= max) return text;

  return text.slice(
    0,
    (text.codePointAt(max - 1) ?? 0) > 0xffff ? max - 1 : max
  );
};

export const cleanText = (
  text: string,
  max: number,
  multiline = false
): string => {
  const breaks = text.replace(/\r\n?|[\v\f]/g, "\n");
  const kept = [...(multiline ? breaks : breaks.replace(/\n/g, " "))]
    .filter((character) => !isControl(character, multiline))
    .join("")
    .trim();

  return cut(kept, max).trim();
};

export const normalizeTags = (tags: readonly string[]): string[] =>
  [
    ...new Set(
      tags
        .map((tag) => cleanText(tag.toLowerCase(), MAX_TAG_LENGTH))
        .filter(Boolean)
    ),
  ].slice(0, MAX_TAGS);

export const cleanDuration = (seconds?: number): number | undefined =>
  seconds !== undefined &&
  Number.isFinite(seconds) &&
  seconds >= 0 &&
  seconds <= MAX_DURATION_SECONDS
    ? seconds
    : undefined;

export const cleanThumbnail = (url?: string): string | undefined =>
  url !== undefined &&
  url.length < MAX_THUMBNAIL_LENGTH &&
  DATA_URL_THUMBNAIL.test(url)
    ? url
    : undefined;

const isOsPath = (path: string): boolean =>
  path.length <= MAX_PATH_LENGTH &&
  path.startsWith("/") &&
  !hasControl(path) &&
  (path === "/" ||
    path
      .slice(1)
      .split("/")
      .every((part) => part !== "" && part !== "." && part !== ".."));

const addressFrom = (value: unknown): string | undefined =>
  typeof value === "string" && ADDRESS.test(value)
    ? value.toLowerCase()
    : undefined;

const placeFrom = (
  value: Raw,
  what: string
): { address: string } | { path: string } => {
  const hasAddress = value.address !== undefined;
  const hasPath = value.path !== undefined;

  if (hasAddress === hasPath) {
    throw new CatalogProblemError(
      `${what}: give an Autonomi address or a path in the OS, one of the two.`
    );
  }
  if (hasAddress) {
    const address = addressFrom(value.address);

    if (!address) {
      throw new CatalogProblemError(
        `${what}: the address is not an Autonomi address (64 characters, each 0-9 or a-f).`
      );
    }

    return { ...value, address };
  }
  if (typeof value.path !== "string" || !isOsPath(value.path)) {
    throw new CatalogProblemError(
      `${what}: the path is not a path in the OS (it starts with /, with no . or .. parts).`
    );
  }

  return { ...value, path: value.path };
};

const imageFrom = (
  raw: Raw,
  key: string,
  what: string
): ImageRef | undefined => {
  const value = raw[key];

  if (value === undefined) return undefined;
  if (typeof value === "string") {
    if (value.length >= MAX_THUMBNAIL_LENGTH) {
      throw new CatalogProblemError(
        `${what}: its ${key} is 256 KB or more; give a smaller picture.`
      );
    }
    if (DATA_URL_THUMBNAIL.test(value)) return value;

    throw new CatalogProblemError(
      WEB_URL.test(value)
        ? `${what}: its ${key} is on the web; AutoTube shows pictures from the catalog, the OS or Autonomi only.`
        : `${what}: its ${key} is not a JPEG, PNG or WebP picture's data URL, nor { "address" } or { "path" }.`
    );
  }
  if (!isRecord(value)) {
    throw new CatalogProblemError(
      `${what}: its ${key} is not a picture's data URL, an address or a path.`
    );
  }

  return placeFrom(value, `${what}, its ${key}`);
};

const dateFrom = (raw: Raw, key: string, what: string): string | undefined => {
  const value = textOf(raw, key, MAX_DATE_LENGTH, what);

  if (value === undefined) return undefined;
  if (Number.isNaN(Date.parse(value))) {
    throw new CatalogProblemError(`${what}: its ${key} is not a date.`);
  }

  return value;
};

const idFrom = (raw: Raw, what: string): string | undefined => {
  const value = raw.id;

  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > MAX_ID_LENGTH ||
    hasControl(value)
  ) {
    throw new CatalogProblemError(
      `${what}: its id is not text of 1 to ${MAX_ID_LENGTH} characters.`
    );
  }

  return value;
};

const numberFrom = (
  raw: Raw,
  key: "duration" | "size",
  what: string
): number | undefined => {
  const value = raw[key];

  if (value === undefined) return undefined;

  const valid =
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    (key === "size"
      ? Number.isSafeInteger(value)
      : value <= MAX_DURATION_SECONDS);

  if (!valid) {
    throw new CatalogProblemError(
      key === "size"
        ? `${what}: its size is not a number of bytes.`
        : `${what}: its duration is not a number of seconds.`
    );
  }

  return value;
};

const titleFrom = (raw: Raw, what: string): string => {
  const title = textOf(raw, "title", MAX_TITLE_LENGTH, what);

  if (!title) throw new CatalogProblemError(`${what} has no title.`);

  return title;
};

type ReadVideo = Omit<CatalogVideo, "id"> & { id?: string };

const videoFrom = (value: unknown, what: string): ReadVideo => {
  if (!isRecord(value)) {
    throw new CatalogProblemError(`${what} is not an object.`);
  }
  if (!isRecord(value.source)) {
    throw new CatalogProblemError(
      `${what} has no source: give { "address": … } or { "path": … }.`
    );
  }

  const contentType = textOf(value, "contentType", MAX_TYPE_LENGTH, what);

  if (contentType !== undefined && !CONTENT_TYPE.test(contentType)) {
    throw new CatalogProblemError(`${what}: its contentType is not a type.`);
  }

  const video: ReadVideo = {
    addedAt: dateFrom(value, "addedAt", what),
    author: textOf(value, "author", MAX_TITLE_LENGTH, what),
    contentType,
    description: textOf(
      value,
      "description",
      MAX_DESCRIPTION_LENGTH,
      what,
      true
    ),
    duration: numberFrom(value, "duration", what),
    extra: extraOf(value, VIDEO_FIELDS),
    id: idFrom(value, what),
    publishedAt: dateFrom(value, "publishedAt", what),
    size: numberFrom(value, "size", what),
    source: placeFrom(value.source, `${what}, its source`),
    tags: tagsFrom(value.tags, what),
    thumbnail: imageFrom(value, "thumbnail", what),
    title: titleFrom(value, what),
  };

  return Object.fromEntries(
    Object.entries(video).filter(([, field]) => field !== undefined)
  ) as ReadVideo;
};

const nameOf = (kind: string, index: number, raw: unknown): string => {
  const title =
    isRecord(raw) && typeof raw.title === "string" && raw.title.trim()
      ? ` ${quoted(raw.title.trim())}`
      : "";

  return `${kind} ${index + 1}${title}`;
};

export const sourceKey = (source: VideoSource): string =>
  "address" in source ? `address:${source.address}` : `path:${source.path}`;

const base32Of = (bytes: Uint8Array, count = ID_LENGTH): string =>
  [...bytes.subarray(0, count)].map((byte) => BASE32[byte % 32]).join("");

const randomBytes = (count: number): Uint8Array => {
  const bytes = new Uint8Array(count);

  if (
    typeof crypto === "object" &&
    typeof crypto.getRandomValues === "function"
  ) {
    crypto.getRandomValues(bytes);
  } else {
    bytes.forEach((_byte, index) => {
      bytes[index] = Math.floor(Math.random() * 256);
    });
  }

  return bytes;
};

export const newVideoId = (): string => `v-${base32Of(randomBytes(ID_LENGTH))}`;

export const newPlaylistId = (): string =>
  `p-${base32Of(randomBytes(ID_LENGTH))}`;

export const madeId = (
  prefix: "p" | "v",
  what: string,
  seen: Map<string, number>,
  taken: Set<string>
): string => {
  let count = seen.get(what) ?? 0;
  let id: string;

  do {
    id = `${prefix}-${base32Of(
      sha256(
        new Uint8Array(new TextEncoder().encode(`${prefix}\n${what}\n${count}`))
      )
    )}`;
    count += 1;
  } while (taken.has(id));

  seen.set(what, count);
  taken.add(id);

  return id;
};

type ReadPlaylist = Omit<CatalogPlaylist, "id" | "videos"> & {
  entries: (ReadVideo | string)[];
  id?: string;
};

const playlistFrom = (value: unknown, what: string): ReadPlaylist => {
  if (!isRecord(value)) {
    throw new CatalogProblemError(`${what} is not an object.`);
  }

  const { videos = [] } = value;

  if (!Array.isArray(videos)) {
    throw new CatalogProblemError(`${what}: its videos are not a list.`);
  }

  const entries = videos.map((entry: unknown, index) => {
    if (typeof entry === "string") return entry;

    return videoFrom(entry, `${nameOf("Video", index, entry)} of ${what}`);
  });
  const playlist: ReadPlaylist = {
    addedAt: dateFrom(value, "addedAt", what),
    cover: imageFrom(value, "cover", what),
    description: textOf(
      value,
      "description",
      MAX_DESCRIPTION_LENGTH,
      what,
      true
    ),
    entries,
    extra: extraOf(value, PLAYLIST_FIELDS),
    id: idFrom(value, what),
    tags: tagsFrom(value.tags, what),
    title: titleFrom(value, what),
  };

  return Object.fromEntries(
    Object.entries(playlist).filter(([, field]) => field !== undefined)
  ) as ReadPlaylist;
};

const assemble = (
  root: Raw,
  readVideos: ReadVideo[],
  readPlaylists: ReadPlaylist[]
): Catalog => {
  const videos: CatalogVideo[] = [];
  const ids = new Set<string>();
  const seen = new Map<string, number>();
  const named = (video: ReadVideo, what: string): void => {
    if (video.id === undefined) return;
    if (ids.has(video.id)) {
      throw new CatalogProblemError(
        `${what}: its id ${quoted(video.id)} is the id of another video.`
      );
    }

    ids.add(video.id);
  };

  readVideos.forEach((video, index) =>
    named(video, nameOf("Video", index, video))
  );
  readPlaylists.forEach((playlist, playlistIndex) =>
    playlist.entries.forEach((entry, index) => {
      if (typeof entry !== "string") {
        named(
          entry,
          `${nameOf("Video", index, entry)} of ${nameOf("Playlist", playlistIndex, playlist)}`
        );
      }
    })
  );

  const listed = (video: ReadVideo): string => {
    const id = video.id ?? madeId("v", sourceKey(video.source), seen, ids);

    videos.push({ ...video, id });

    return id;
  };

  readVideos.forEach(listed);

  const givenPlaylistIds = readPlaylists.flatMap(({ id }) =>
    id === undefined ? [] : [id]
  );
  const playlistIds = new Set(givenPlaylistIds);

  if (playlistIds.size < givenPlaylistIds.length) {
    throw new CatalogProblemError("Two playlists have the same id.");
  }

  const playlistSeen = new Map<string, number>();
  const playlists = readPlaylists.map(
    ({ entries, id, ...playlist }, playlistIndex): CatalogPlaylist => ({
      ...playlist,
      id: id ?? madeId("p", playlist.title, playlistSeen, playlistIds),
      videos: entries.map((entry) => {
        if (typeof entry !== "string") return listed(entry);
        if (!ids.has(entry)) {
          throw new CatalogProblemError(
            `${nameOf("Playlist", playlistIndex, playlist)} lists ${quoted(entry)}, which is not the id of a video in the catalog.`
          );
        }

        return entry;
      }),
    })
  );

  if (videos.length > MAX_VIDEOS) {
    throw new CatalogProblemError(
      `The catalog has more than ${MAX_VIDEOS.toLocaleString("en-US")} videos.`
    );
  }

  const catalog: Catalog = {
    extra: extraOf(root, CATALOG_FIELDS),
    playlists,
    title: textOf(root, "title", MAX_TITLE_LENGTH, "The catalog"),
    version: CATALOG_VERSION,
    videos,
  };

  return Object.fromEntries(
    Object.entries(catalog).filter(([, field]) => field !== undefined)
  ) as Catalog;
};

export const parseCatalog = (text: string): ParsedCatalog => {
  let root: unknown;

  try {
    root = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text);
  } catch {
    return { problem: NOT_JSON_TEXT };
  }

  if (!isRecord(root)) return { problem: NOT_A_CATALOG_TEXT };
  if (root.version !== CATALOG_VERSION) {
    return { problem: WRONG_VERSION_TEXT };
  }

  const { playlists = [], videos = [] } = root;

  if (!Array.isArray(videos) || !Array.isArray(playlists)) {
    return { problem: NOT_A_CATALOG_TEXT };
  }
  if (videos.length > MAX_VIDEOS) {
    return {
      problem: `The catalog has more than ${MAX_VIDEOS.toLocaleString("en-US")} videos.`,
    };
  }
  if (playlists.length > MAX_PLAYLISTS) {
    return {
      problem: `The catalog has more than ${MAX_PLAYLISTS.toLocaleString("en-US")} playlists.`,
    };
  }

  try {
    return {
      catalog: assemble(
        root,
        videos.map((video: unknown, index) =>
          videoFrom(video, nameOf("Video", index, video))
        ),
        playlists.map((playlist: unknown, index) =>
          playlistFrom(playlist, nameOf("Playlist", index, playlist))
        )
      ),
    };
  } catch (error) {
    if (error instanceof CatalogProblemError) {
      return { problem: error.message };
    }

    throw error;
  }
};

const ordered = (
  fields: [string, unknown][],
  extra: Readonly<Record<string, unknown>> = {}
): Raw =>
  Object.fromEntries([
    ...fields.filter(([, value]) => value !== undefined),
    ...Object.entries(extra).filter(
      ([key]) => !fields.some(([field]) => field === key)
    ),
  ]);

const nonEmpty = (tags: string[]): string[] | undefined =>
  tags.length > 0 ? tags : undefined;

const videoJson = (video: CatalogVideo): Raw =>
  ordered(
    [
      ["id", video.id],
      ["title", video.title],
      ["description", video.description],
      ["tags", nonEmpty(video.tags)],
      ["source", video.source],
      ["contentType", video.contentType],
      ["size", video.size],
      ["duration", video.duration],
      ["thumbnail", video.thumbnail],
      ["addedAt", video.addedAt],
      ["publishedAt", video.publishedAt],
      ["author", video.author],
    ],
    video.extra
  );

const playlistJson = (playlist: CatalogPlaylist): Raw =>
  ordered(
    [
      ["id", playlist.id],
      ["title", playlist.title],
      ["description", playlist.description],
      ["tags", nonEmpty(playlist.tags)],
      ["cover", playlist.cover],
      ["addedAt", playlist.addedAt],
      ["videos", playlist.videos],
    ],
    playlist.extra
  );

export const serializeCatalog = (catalog: Catalog): string =>
  `${JSON.stringify(
    ordered(
      [
        ["version", CATALOG_VERSION],
        ["title", catalog.title],
        ["videos", catalog.videos.map(videoJson)],
        ["playlists", catalog.playlists.map(playlistJson)],
      ],
      catalog.extra
    ),
    undefined,
    2
  )}\n`;

export const emptyCatalog = (): Catalog => ({
  playlists: [],
  version: CATALOG_VERSION,
  videos: [],
});

export const allVideos = (catalog: Catalog): CatalogVideo[] => catalog.videos;

export const videoById = (
  catalog: Catalog,
  id: string
): CatalogVideo | undefined => catalog.videos.find((video) => video.id === id);

export const playlistVideos = (
  catalog: Catalog,
  playlist: CatalogPlaylist
): CatalogVideo[] =>
  playlist.videos.flatMap((id) => {
    const video = videoById(catalog, id);

    return video ? [video] : [];
  });

export const addVideo = (
  catalog: Catalog,
  video: CatalogVideo,
  playlistId?: string
): Catalog => {
  const id = videoById(catalog, video.id) ? newVideoId() : video.id;

  return {
    ...catalog,
    playlists: catalog.playlists.map((playlist) =>
      playlist.id === playlistId
        ? { ...playlist, videos: [...playlist.videos, id] }
        : playlist
    ),
    videos: [...catalog.videos, { ...video, id }],
  };
};

export const removeVideo = (catalog: Catalog, id: string): Catalog =>
  videoById(catalog, id)
    ? {
        ...catalog,
        playlists: catalog.playlists.map((playlist) =>
          playlist.videos.includes(id)
            ? {
                ...playlist,
                videos: playlist.videos.filter((listed) => listed !== id),
              }
            : playlist
        ),
        videos: catalog.videos.filter((video) => video.id !== id),
      }
    : catalog;

export const updateVideos = (
  catalog: Catalog,
  key: string,
  change: (video: CatalogVideo) => CatalogVideo
): Catalog => {
  const videos = catalog.videos.map((video) =>
    sourceKey(video.source) === key ? change(video) : video
  );

  return videos.some((video, index) => video !== catalog.videos[index])
    ? { ...catalog, videos }
    : catalog;
};

export const upsertPlaylist = (
  catalog: Catalog,
  playlist: CatalogPlaylist
): Catalog => ({
  ...catalog,
  playlists: catalog.playlists.some(({ id }) => id === playlist.id)
    ? catalog.playlists.map((listed) =>
        listed.id === playlist.id ? playlist : listed
      )
    : [...catalog.playlists, playlist],
});

export const addToPlaylist = (
  catalog: Catalog,
  playlistId: string,
  videoId: string
): Catalog => {
  const playlist = catalog.playlists.find(({ id }) => id === playlistId);

  if (
    !playlist ||
    playlist.videos.includes(videoId) ||
    !videoById(catalog, videoId)
  ) {
    return catalog;
  }

  return upsertPlaylist(catalog, {
    ...playlist,
    videos: [...playlist.videos, videoId],
  });
};

export const videoTime = (video: CatalogVideo): number | undefined => {
  const time = Date.parse(video.addedAt ?? video.publishedAt ?? "");

  return Number.isNaN(time) ? undefined : time;
};

const byNumber =
  (valueOf: (video: CatalogVideo) => number | undefined, descending: boolean) =>
  (a: CatalogVideo, b: CatalogVideo): number => {
    const first = valueOf(a);
    const second = valueOf(b);

    if (first === undefined || second === undefined) {
      return (first === undefined ? 1 : 0) - (second === undefined ? 1 : 0);
    }

    return descending ? second - first : first - second;
  };

const TITLE_ORDER = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

export const sortVideos = (
  videos: readonly CatalogVideo[],
  order: SortOrder
): CatalogVideo[] => {
  const sorted = [...videos];

  switch (order) {
    case "latest":
      return sorted.sort(byNumber(videoTime, true));
    case "oldest":
      return sorted.sort(byNumber(videoTime, false));
    case "shortest":
      return sorted.sort(byNumber(({ duration }) => duration, false));
    case "longest":
      return sorted.sort(byNumber(({ duration }) => duration, true));
    default:
      return sorted.sort((a, b) => TITLE_ORDER.compare(a.title, b.title));
  }
};

export const searchVideos = (
  videos: readonly CatalogVideo[],
  text: string
): CatalogVideo[] => {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);

  if (words.length === 0) return [...videos];

  return videos.filter((video) => {
    const found = [
      video.title,
      video.description ?? "",
      video.tags.join(" "),
      video.author ?? "",
    ]
      .join("\n")
      .toLowerCase();

    return words.every((word) => found.includes(word));
  });
};

export const tagsOf = (
  videos: readonly CatalogVideo[]
): { count: number; tag: string }[] => {
  const counts = new Map<string, number>();

  videos.forEach(({ tags }) =>
    tags.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1))
  );

  return [...counts]
    .map(([tag, count]) => ({ count, tag }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "en"));
};
