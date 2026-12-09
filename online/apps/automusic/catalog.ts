import { sha256 } from "@noble/hashes/sha256";


export const CATALOG_VERSION = 1;
export const MAX_CATALOG_BYTES = 16 * 1024 ** 2;
export const MAX_TRACKS = 50_000;
export const MAX_ALBUMS = 20_000;
export const MAX_PLAYLISTS = 2000;
export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_GENRE_LENGTH = 64;
export const MAX_COVER_LENGTH = 128 * 1024;
export const BACKUP_EXTENSION = ".bak";
export const UNKNOWN_ARTIST = "Unknown artist";
export const UNKNOWN_ALBUM = "Unknown album";

const MAX_ID_LENGTH = 100;
const MAX_PATH_LENGTH = 1024;
const MAX_DATE_LENGTH = 64;
const MAX_TYPE_LENGTH = 100;
const MAX_DURATION_SECONDS = 1e7;
const MAX_YEAR = 9999;
const MAX_NUMBER = 9999;
const ID_LENGTH = 12;
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
const ADDRESS = /^[\da-f]{64}$/i;
const CONTENT_TYPE = /^[a-z]+\/[\w.+-]+$/;
const DATA_URL_COVER =
  /^data:image\/(?:jpeg|png|webp);base64,[\d+/A-Za-z]+={0,2}$/;
const WEB_URL = /^\s*(?:https?:)?\/\//i;
const BOM = "﻿";

export type CoverRef = { address: string } | { path: string } | string;

export type TrackSource = { address: string } | { path: string };

export type CatalogTrack = {
  addedAt?: string;
  album?: string;
  albumArtist?: string;
  artist?: string;
  contentType?: string;
  cover?: CoverRef;
  discNumber?: number;
  duration?: number;
  extra?: Readonly<Record<string, unknown>>;
  genre?: string;
  id: string;
  size?: number;
  source: TrackSource;
  title: string;
  trackNumber?: number;
  year?: number;
};

export type CatalogAlbum = {
  artist: string;
  cover?: CoverRef;
  extra?: Readonly<Record<string, unknown>>;
  id: string;
  title: string;
  year?: number;
};

export type CatalogPlaylist = {
  addedAt?: string;
  cover?: CoverRef;
  description?: string;
  extra?: Readonly<Record<string, unknown>>;
  id: string;
  title: string;
  tracks: string[];
};

export type Liked = { at?: string; track: string };

export type Catalog = {
  albums: CatalogAlbum[];
  extra?: Readonly<Record<string, unknown>>;
  liked: Liked[];
  playlists: CatalogPlaylist[];
  title?: string;
  tracks: CatalogTrack[];
  version: typeof CATALOG_VERSION;
};

export type Album = {
  artist: string;
  cover?: CoverRef;
  id: string;
  key: string;
  title: string;
  tracks: CatalogTrack[];
  year?: number;
};

export type Artist = {
  albums: Album[];
  cover?: CoverRef;
  id: string;
  name: string;
  tracks: CatalogTrack[];
};

export type SortOrder = "album" | "artist" | "latest" | "oldest" | "title";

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

const TRACK_FIELDS = new Set([
  "addedAt",
  "album",
  "albumArtist",
  "artist",
  "contentType",
  "cover",
  "discNumber",
  "duration",
  "genre",
  "id",
  "size",
  "source",
  "title",
  "trackNumber",
  "year",
]);
const ALBUM_FIELDS = new Set(["artist", "cover", "id", "title", "year"]);
const PLAYLIST_FIELDS = new Set([
  "addedAt",
  "cover",
  "description",
  "id",
  "title",
  "tracks",
]);
const CATALOG_FIELDS = new Set([
  "albums",
  "liked",
  "playlists",
  "title",
  "tracks",
  "version",
]);

export const NOT_JSON_TEXT = "The catalog is not a JSON file.";
export const NOT_A_CATALOG_TEXT =
  "The catalog is not an object with a version and its tracks.";
export const WRONG_VERSION_TEXT =
  "The catalog is not of version 1, the version AutoMusic reads.";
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
): string | undefined => {
  const breaks = text.replace(/\r\n?|[\v\f]/g, "\n");
  const kept = [...(multiline ? breaks : breaks.replace(/\n/g, " "))]
    .filter((character) => !isControl(character, multiline))
    .join("")
    .trim();
  const result = cut(kept, max).trim();

  return result || undefined;
};

export const cleanDuration = (seconds?: number): number | undefined =>
  seconds !== undefined &&
  Number.isFinite(seconds) &&
  seconds >= 0 &&
  seconds <= MAX_DURATION_SECONDS
    ? seconds
    : undefined;

export const cleanNumber = (value?: number): number | undefined =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= MAX_NUMBER
    ? value
    : undefined;

export const cleanCover = (url?: string): string | undefined =>
  url !== undefined && url.length < MAX_COVER_LENGTH && DATA_URL_COVER.test(url)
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

const imageFrom = (raw: Raw, key: string, what: string): CoverRef | undefined => {
  const value = raw[key];

  if (value === undefined) return undefined;
  if (typeof value === "string") {
    if (value.length >= MAX_COVER_LENGTH) {
      throw new CatalogProblemError(
        `${what}: its ${key} is 128 KB or more; give a smaller picture.`
      );
    }
    if (DATA_URL_COVER.test(value)) return value;

    throw new CatalogProblemError(
      WEB_URL.test(value)
        ? `${what}: its ${key} is on the web; AutoMusic shows pictures from the catalog, the OS or Autonomi only.`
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

const wholeFrom = (
  raw: Raw,
  key: "discNumber" | "trackNumber" | "year",
  what: string
): number | undefined => {
  const value = raw[key];

  if (value === undefined) return undefined;

  const number =
    typeof value === "string" && /^\d{1,4}$/.test(value.trim())
      ? Number(value.trim())
      : value;

  if (
    typeof number !== "number" ||
    !Number.isInteger(number) ||
    number < 0 ||
    number > (key === "year" ? MAX_YEAR : MAX_NUMBER)
  ) {
    throw new CatalogProblemError(
      `${what}: its ${key} is not a whole number from 0 to ${key === "year" ? MAX_YEAR : MAX_NUMBER}.`
    );
  }

  return number;
};

const titleFrom = (raw: Raw, what: string): string => {
  const title = textOf(raw, "title", MAX_TITLE_LENGTH, what);

  if (!title) throw new CatalogProblemError(`${what} has no title.`);

  return title;
};

type ReadTrack = Omit<CatalogTrack, "id"> & { id?: string };

const trackFrom = (value: unknown, what: string): ReadTrack => {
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

  const track: ReadTrack = {
    addedAt: dateFrom(value, "addedAt", what),
    album: textOf(value, "album", MAX_TITLE_LENGTH, what),
    albumArtist: textOf(value, "albumArtist", MAX_TITLE_LENGTH, what),
    artist: textOf(value, "artist", MAX_TITLE_LENGTH, what),
    contentType,
    cover: imageFrom(value, "cover", what),
    discNumber: wholeFrom(value, "discNumber", what),
    duration: numberFrom(value, "duration", what),
    extra: extraOf(value, TRACK_FIELDS),
    genre: textOf(value, "genre", MAX_GENRE_LENGTH, what),
    id: idFrom(value, what),
    size: numberFrom(value, "size", what),
    source: placeFrom(value.source, `${what}, its source`),
    title: titleFrom(value, what),
    trackNumber: wholeFrom(value, "trackNumber", what),
    year: wholeFrom(value, "year", what),
  };

  return Object.fromEntries(
    Object.entries(track).filter(([, field]) => field !== undefined)
  ) as ReadTrack;
};

const nameOf = (kind: string, index: number, raw: unknown): string => {
  const title =
    isRecord(raw) && typeof raw.title === "string" && raw.title.trim()
      ? ` ${quoted(raw.title.trim())}`
      : "";

  return `${kind} ${index + 1}${title}`;
};

export const sourceKey = (source: TrackSource): string =>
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

const hashId = (prefix: string, text: string): string =>
  `${prefix}-${base32Of(
    sha256(new Uint8Array(new TextEncoder().encode(text)))
  )}`;

export const idFromText = (prefix: "a" | "p" | "t", text: string): string =>
  hashId(prefix, text);

export const newTrackId = (): string => `t-${base32Of(randomBytes(ID_LENGTH))}`;

export const newPlaylistId = (): string =>
  `p-${base32Of(randomBytes(ID_LENGTH))}`;

export const newAlbumId = (): string => `a-${base32Of(randomBytes(ID_LENGTH))}`;

const madeId = (
  prefix: "a" | "p" | "t",
  what: string,
  seen: Map<string, number>,
  taken: Set<string>
): string => {
  let count = seen.get(what) ?? 0;
  let id: string;

  do {
    id = hashId(prefix, `${prefix}\n${what}\n${count}`);
    count += 1;
  } while (taken.has(id));

  seen.set(what, count);
  taken.add(id);

  return id;
};

type ReadAlbum = Omit<CatalogAlbum, "id"> & { id?: string };

const albumFrom = (value: unknown, what: string): ReadAlbum => {
  if (!isRecord(value)) {
    throw new CatalogProblemError(`${what} is not an object.`);
  }

  const artist = textOf(value, "artist", MAX_TITLE_LENGTH, what);

  if (!artist) throw new CatalogProblemError(`${what} has no artist.`);

  const album: ReadAlbum = {
    artist,
    cover: imageFrom(value, "cover", what),
    extra: extraOf(value, ALBUM_FIELDS),
    id: idFrom(value, what),
    title: titleFrom(value, what),
    year: wholeFrom(value, "year", what),
  };

  return Object.fromEntries(
    Object.entries(album).filter(([, field]) => field !== undefined)
  ) as ReadAlbum;
};

type ReadPlaylist = Omit<CatalogPlaylist, "id" | "tracks"> & {
  entries: (ReadTrack | string)[];
  id?: string;
};

const playlistFrom = (value: unknown, what: string): ReadPlaylist => {
  if (!isRecord(value)) {
    throw new CatalogProblemError(`${what} is not an object.`);
  }

  const { tracks = [] } = value;

  if (!Array.isArray(tracks)) {
    throw new CatalogProblemError(`${what}: its tracks are not a list.`);
  }

  const entries = tracks.map((entry: unknown, index) => {
    if (typeof entry === "string") return entry;

    return trackFrom(entry, `${nameOf("Track", index, entry)} of ${what}`);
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
    title: titleFrom(value, what),
  };

  return Object.fromEntries(
    Object.entries(playlist).filter(([, field]) => field !== undefined)
  ) as ReadPlaylist;
};

const likedFrom = (value: unknown): Liked | undefined => {
  if (typeof value === "string") return value ? { track: value } : undefined;
  if (!isRecord(value) || typeof value.track !== "string" || !value.track) {
    return undefined;
  }

  const at =
    typeof value.at === "string" && !Number.isNaN(Date.parse(value.at))
      ? value.at
      : undefined;

  return at ? { at, track: value.track } : { track: value.track };
};

export const albumKey = (artist: string, title: string): string =>
  `${artist.trim().toLowerCase()}\n${title.trim().toLowerCase()}`;


const assemble = (
  root: Raw,
  readTracks: ReadTrack[],
  readAlbums: ReadAlbum[],
  readPlaylists: ReadPlaylist[],
  readLiked: Liked[]
): Catalog => {
  const tracks: CatalogTrack[] = [];
  const ids = new Set<string>();
  const seen = new Map<string, number>();
  const named = (track: ReadTrack, what: string): void => {
    if (track.id === undefined) return;
    if (ids.has(track.id)) {
      throw new CatalogProblemError(
        `${what}: its id ${quoted(track.id)} is the id of another track.`
      );
    }

    ids.add(track.id);
  };

  readTracks.forEach((track, index) =>
    named(track, nameOf("Track", index, track))
  );
  readPlaylists.forEach((playlist, playlistIndex) =>
    playlist.entries.forEach((entry, index) => {
      if (typeof entry !== "string") {
        named(
          entry,
          `${nameOf("Track", index, entry)} of ${nameOf("Playlist", playlistIndex, playlist)}`
        );
      }
    })
  );

  const listed = (track: ReadTrack): string => {
    const id = track.id ?? madeId("t", sourceKey(track.source), seen, ids);

    tracks.push({ ...track, id });

    return id;
  };

  readTracks.forEach(listed);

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
      tracks: entries.map((entry) => {
        if (typeof entry !== "string") return listed(entry);
        if (!ids.has(entry)) {
          throw new CatalogProblemError(
            `${nameOf("Playlist", playlistIndex, playlist)} lists ${quoted(entry)}, which is not the id of a track in the catalog.`
          );
        }

        return entry;
      }),
    })
  );

  const givenAlbumIds = readAlbums.flatMap(({ id }) =>
    id === undefined ? [] : [id]
  );
  const albumIds = new Set(givenAlbumIds);

  if (albumIds.size < givenAlbumIds.length) {
    throw new CatalogProblemError("Two albums have the same id.");
  }

  const albumSeen = new Map<string, number>();
  const albums = readAlbums.map(
    ({ id, ...album }): CatalogAlbum => ({
      ...album,
      id: id ?? madeId("a", albumKey(album.artist, album.title), albumSeen, albumIds),
    })
  );

  if (tracks.length > MAX_TRACKS) {
    throw new CatalogProblemError(
      `The catalog has more than ${MAX_TRACKS.toLocaleString("en-US")} tracks.`
    );
  }

  const likedSeen = new Set<string>();
  const liked = readLiked.filter(({ track }) => {
    if (!ids.has(track) || likedSeen.has(track)) return false;

    likedSeen.add(track);

    return true;
  });

  const catalog: Catalog = {
    albums,
    extra: extraOf(root, CATALOG_FIELDS),
    liked,
    playlists,
    title: textOf(root, "title", MAX_TITLE_LENGTH, "The catalog"),
    tracks,
    version: CATALOG_VERSION,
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

  const { albums = [], liked = [], playlists = [], tracks = [] } = root;

  if (
    !Array.isArray(tracks) ||
    !Array.isArray(playlists) ||
    !Array.isArray(albums) ||
    !Array.isArray(liked)
  ) {
    return { problem: NOT_A_CATALOG_TEXT };
  }
  if (tracks.length > MAX_TRACKS) {
    return {
      problem: `The catalog has more than ${MAX_TRACKS.toLocaleString("en-US")} tracks.`,
    };
  }
  if (albums.length > MAX_ALBUMS) {
    return {
      problem: `The catalog has more than ${MAX_ALBUMS.toLocaleString("en-US")} albums.`,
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
        tracks.map((track: unknown, index) =>
          trackFrom(track, nameOf("Track", index, track))
        ),
        albums.map((album: unknown, index) =>
          albumFrom(album, nameOf("Album", index, album))
        ),
        playlists.map((playlist: unknown, index) =>
          playlistFrom(playlist, nameOf("Playlist", index, playlist))
        ),
        liked.flatMap((entry: unknown) => {
          const read = likedFrom(entry);

          return read ? [read] : [];
        })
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

const trackJson = (track: CatalogTrack): Raw =>
  ordered(
    [
      ["id", track.id],
      ["title", track.title],
      ["artist", track.artist],
      ["album", track.album],
      ["albumArtist", track.albumArtist],
      ["year", track.year],
      ["trackNumber", track.trackNumber],
      ["discNumber", track.discNumber],
      ["genre", track.genre],
      ["duration", track.duration],
      ["source", track.source],
      ["contentType", track.contentType],
      ["size", track.size],
      ["cover", track.cover],
      ["addedAt", track.addedAt],
    ],
    track.extra
  );

const albumJson = (album: CatalogAlbum): Raw =>
  ordered(
    [
      ["id", album.id],
      ["title", album.title],
      ["artist", album.artist],
      ["year", album.year],
      ["cover", album.cover],
    ],
    album.extra
  );

const playlistJson = (playlist: CatalogPlaylist): Raw =>
  ordered(
    [
      ["id", playlist.id],
      ["title", playlist.title],
      ["description", playlist.description],
      ["cover", playlist.cover],
      ["addedAt", playlist.addedAt],
      ["tracks", playlist.tracks],
    ],
    playlist.extra
  );

const likedJson = (liked: Liked): Raw =>
  ordered([
    ["track", liked.track],
    ["at", liked.at],
  ]);

export const serializeCatalog = (catalog: Catalog): string =>
  `${JSON.stringify(
    ordered(
      [
        ["version", CATALOG_VERSION],
        ["title", catalog.title],
        ["tracks", catalog.tracks.map(trackJson)],
        ["albums", catalog.albums.map(albumJson)],
        ["playlists", catalog.playlists.map(playlistJson)],
        ["liked", catalog.liked.map(likedJson)],
      ],
      catalog.extra
    ),
    undefined,
    2
  )}\n`;

export const emptyCatalog = (title?: string): Catalog => ({
  albums: [],
  liked: [],
  playlists: [],
  ...(title !== undefined && { title }),
  tracks: [],
  version: CATALOG_VERSION,
});

export const trackById = (
  catalog: Catalog,
  id: string
): CatalogTrack | undefined =>
  catalog.tracks.find((track) => track.id === id);

export const playlistTracks = (
  catalog: Catalog,
  playlist: CatalogPlaylist
): CatalogTrack[] =>
  playlist.tracks.flatMap((id) => {
    const track = trackById(catalog, id);

    return track ? [track] : [];
  });

export const addTrack = (
  catalog: Catalog,
  track: CatalogTrack,
  playlistId?: string
): Catalog => {
  const id = trackById(catalog, track.id) ? newTrackId() : track.id;

  return {
    ...catalog,
    playlists: catalog.playlists.map((playlist) =>
      playlist.id === playlistId
        ? { ...playlist, tracks: [...playlist.tracks, id] }
        : playlist
    ),
    tracks: [...catalog.tracks, { ...track, id }],
  };
};

export const removeTrack = (catalog: Catalog, id: string): Catalog =>
  trackById(catalog, id)
    ? {
        ...catalog,
        liked: catalog.liked.filter(({ track }) => track !== id),
        playlists: catalog.playlists.map((playlist) =>
          playlist.tracks.includes(id)
            ? {
                ...playlist,
                tracks: playlist.tracks.filter((listed) => listed !== id),
              }
            : playlist
        ),
        tracks: catalog.tracks.filter((track) => track.id !== id),
      }
    : catalog;

export const updateTracks = (
  catalog: Catalog,
  key: string,
  change: (track: CatalogTrack) => CatalogTrack
): Catalog => {
  const tracks = catalog.tracks.map((track) =>
    sourceKey(track.source) === key ? change(track) : track
  );

  return tracks.some((track, index) => track !== catalog.tracks[index])
    ? { ...catalog, tracks }
    : catalog;
};

export const updateTrack = (
  catalog: Catalog,
  id: string,
  change: (track: CatalogTrack) => CatalogTrack
): Catalog => {
  const tracks = catalog.tracks.map((track) =>
    track.id === id ? change(track) : track
  );

  return tracks.some((track, index) => track !== catalog.tracks[index])
    ? { ...catalog, tracks }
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

export const removePlaylist = (catalog: Catalog, id: string): Catalog =>
  catalog.playlists.some((playlist) => playlist.id === id)
    ? {
        ...catalog,
        playlists: catalog.playlists.filter(
          (playlist) => playlist.id !== id
        ),
      }
    : catalog;

export const addToPlaylist = (
  catalog: Catalog,
  playlistId: string,
  trackId: string
): Catalog => {
  const playlist = catalog.playlists.find(({ id }) => id === playlistId);

  if (
    !playlist ||
    playlist.tracks.includes(trackId) ||
    !trackById(catalog, trackId)
  ) {
    return catalog;
  }

  return upsertPlaylist(catalog, {
    ...playlist,
    tracks: [...playlist.tracks, trackId],
  });
};

export const removeFromPlaylist = (
  catalog: Catalog,
  playlistId: string,
  trackId: string,
  index?: number
): Catalog => {
  const playlist = catalog.playlists.find(({ id }) => id === playlistId);

  if (!playlist) return catalog;

  const tracks =
    index === undefined
      ? playlist.tracks.filter((id) => id !== trackId)
      : playlist.tracks.filter((id, at) => !(at === index && id === trackId));

  return tracks.length === playlist.tracks.length
    ? catalog
    : upsertPlaylist(catalog, { ...playlist, tracks });
};

export const moveInPlaylist = (
  catalog: Catalog,
  playlistId: string,
  from: number,
  to: number
): Catalog => {
  const playlist = catalog.playlists.find(({ id }) => id === playlistId);

  if (
    !playlist ||
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= playlist.tracks.length ||
    to >= playlist.tracks.length
  ) {
    return catalog;
  }

  const tracks = [...playlist.tracks];
  const [moved] = tracks.splice(from, 1);

  tracks.splice(to, 0, moved);

  return upsertPlaylist(catalog, { ...playlist, tracks });
};

export const isLiked = (catalog: Catalog, trackId: string): boolean =>
  catalog.liked.some(({ track }) => track === trackId);

export const setLiked = (
  catalog: Catalog,
  trackId: string,
  liked: boolean,
  at = new Date().toISOString()
): Catalog => {
  if (liked === isLiked(catalog, trackId)) return catalog;
  if (!liked) {
    return {
      ...catalog,
      liked: catalog.liked.filter(({ track }) => track !== trackId),
    };
  }

  return trackById(catalog, trackId)
    ? { ...catalog, liked: [...catalog.liked, { at, track: trackId }] }
    : catalog;
};

export const likedTracks = (catalog: Catalog): CatalogTrack[] =>
  [...catalog.liked]
    .sort(
      (a, b) => (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0)
    )
    .flatMap(({ track }) => {
      const found = trackById(catalog, track);

      return found ? [found] : [];
    });

export const trackTime = (track: CatalogTrack): number | undefined => {
  const time = Date.parse(track.addedAt ?? "");

  return Number.isNaN(time) ? undefined : time;
};

export const albumArtistOf = (track: CatalogTrack): string =>
  track.albumArtist ?? track.artist ?? UNKNOWN_ARTIST;

export const artistOf = (track: CatalogTrack): string =>
  track.artist ?? track.albumArtist ?? UNKNOWN_ARTIST;

export const albumIdOf = (artist: string, title: string): string =>
  hashId("a", albumKey(artist, title));

export const artistIdOf = (name: string): string =>
  hashId("ar", name.trim().toLowerCase());

const TITLE_ORDER = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

const inAlbumOrder = (tracks: readonly CatalogTrack[]): CatalogTrack[] =>
  [...tracks].sort(
    (a, b) =>
      (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
      (a.trackNumber ?? Number.MAX_SAFE_INTEGER) -
        (b.trackNumber ?? Number.MAX_SAFE_INTEGER) ||
      TITLE_ORDER.compare(a.title, b.title)
  );

export const albumsOf = (catalog: Catalog): Album[] => {
  const byKey = new Map<string, CatalogTrack[]>();

  catalog.tracks.forEach((track) => {
    const key = albumKey(albumArtistOf(track), track.album ?? UNKNOWN_ALBUM);
    const tracks = byKey.get(key);

    if (tracks) {
      tracks.push(track);
    } else {
      byKey.set(key, [track]);
    }
  });

  const entries = new Map(
    catalog.albums.map((album) => [albumKey(album.artist, album.title), album])
  );

  return [...byKey.entries()]
    .map(([key, tracks]): Album => {
      const [first] = tracks;
      const entry = entries.get(key);
      const artist = entry?.artist ?? albumArtistOf(first);
      const title = entry?.title ?? first.album ?? UNKNOWN_ALBUM;
      const cover = entry?.cover ?? tracks.find(({ cover: own }) => own)?.cover;
      const year = entry?.year ?? tracks.find(({ year: own }) => own)?.year;

      return {
        artist,
        ...(cover !== undefined && { cover }),
        id: entry?.id ?? albumIdOf(artist, title),
        key,
        title,
        tracks: inAlbumOrder(tracks),
        ...(year !== undefined && { year }),
      };
    })
    .sort((a, b) => TITLE_ORDER.compare(a.title, b.title));
};

export const albumOf = (
  albums: readonly Album[],
  track: CatalogTrack
): Album | undefined => {
  const key = albumKey(albumArtistOf(track), track.album ?? UNKNOWN_ALBUM);

  return albums.find((album) => album.key === key);
};

export const artistsOf = (
  catalog: Catalog,
  albums: readonly Album[] = albumsOf(catalog)
): Artist[] => {
  const byName = new Map<string, { albums: Album[]; name: string; tracks: CatalogTrack[] }>();
  const of = (name: string): { albums: Album[]; name: string; tracks: CatalogTrack[] } => {
    const key = name.trim().toLowerCase();
    const found = byName.get(key);

    if (found) return found;

    const made = { albums: [], name: name.trim(), tracks: [] };

    byName.set(key, made);

    return made;
  };

  catalog.tracks.forEach((track) => {
    const names = new Set([artistOf(track), albumArtistOf(track)]);

    names.forEach((name) => of(name).tracks.push(track));
  });
  albums.forEach((album) => {
    const artist = of(album.artist);

    if (!artist.albums.includes(album)) artist.albums.push(album);
  });

  return [...byName.values()]
    .map(({ albums: own, name, tracks }): Artist => {
      const cover = own.find(({ cover: albumCover }) => albumCover)?.cover ?? tracks.find(({ cover: trackCover }) => trackCover)?.cover;

      return {
        albums: own,
        ...(cover !== undefined && { cover }),
        id: artistIdOf(name),
        name,
        tracks: [...tracks].sort((a, b) => TITLE_ORDER.compare(a.title, b.title)),
      };
    })
    .sort((a, b) => TITLE_ORDER.compare(a.name, b.name));
};

export const genresOf = (
  tracks: readonly CatalogTrack[]
): { count: number; genre: string }[] => {
  const counts = new Map<string, { count: number; genre: string }>();

  tracks.forEach(({ genre }) => {
    if (!genre) return;

    const key = genre.toLowerCase();
    const found = counts.get(key);

    if (found) {
      found.count += 1;
    } else {
      counts.set(key, { count: 1, genre });
    }
  });

  return [...counts.values()].sort(
    (a, b) => b.count - a.count || TITLE_ORDER.compare(a.genre, b.genre)
  );
};

export const totalDuration = (tracks: readonly CatalogTrack[]): number =>
  tracks.reduce((sum, { duration }) => sum + (duration ?? 0), 0);

const byNumber =
  (
    valueOf: (track: CatalogTrack) => number | undefined,
    descending: boolean
  ) =>
  (a: CatalogTrack, b: CatalogTrack): number => {
    const first = valueOf(a);
    const second = valueOf(b);

    if (first === undefined || second === undefined) {
      return (first === undefined ? 1 : 0) - (second === undefined ? 1 : 0);
    }

    return descending ? second - first : first - second;
  };

export const sortTracks = (
  tracks: readonly CatalogTrack[],
  order: SortOrder
): CatalogTrack[] => {
  const sorted = [...tracks];

  switch (order) {
    case "latest":
      return sorted.sort(byNumber(trackTime, true));
    case "oldest":
      return sorted.sort(byNumber(trackTime, false));
    case "artist":
      return sorted.sort(
        (a, b) =>
          TITLE_ORDER.compare(artistOf(a), artistOf(b)) ||
          TITLE_ORDER.compare(a.album ?? "", b.album ?? "") ||
          (a.trackNumber ?? 0) - (b.trackNumber ?? 0) ||
          TITLE_ORDER.compare(a.title, b.title)
      );
    case "album":
      return sorted.sort(
        (a, b) =>
          TITLE_ORDER.compare(a.album ?? UNKNOWN_ALBUM, b.album ?? UNKNOWN_ALBUM) ||
          (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
          (a.trackNumber ?? 0) - (b.trackNumber ?? 0) ||
          TITLE_ORDER.compare(a.title, b.title)
      );
    default:
      return sorted.sort((a, b) => TITLE_ORDER.compare(a.title, b.title));
  }
};

const wordsOf = (text: string): string[] =>
  text.toLowerCase().split(/\s+/).filter(Boolean);

const matches = (words: readonly string[], text: string): boolean => {
  const found = text.toLowerCase();

  return words.every((word) => found.includes(word));
};

export type SearchResults = {
  albums: Album[];
  artists: Artist[];
  playlists: CatalogPlaylist[];
  top?:
    | { album: Album; kind: "album" }
    | { artist: Artist; kind: "artist" }
    | { kind: "playlist"; playlist: CatalogPlaylist }
    | { kind: "track"; track: CatalogTrack };
  tracks: CatalogTrack[];
};

export const searchCatalog = (
  catalog: Catalog,
  text: string,
  albums: readonly Album[] = albumsOf(catalog),
  artists: readonly Artist[] = artistsOf(catalog, albums)
): SearchResults => {
  const words = wordsOf(text);

  if (words.length === 0) {
    return { albums: [], artists: [], playlists: [], tracks: [] };
  }

  const tracks = catalog.tracks.filter((track) =>
    matches(
      words,
      [track.title, track.artist ?? "", track.album ?? "", track.genre ?? ""].join(
        "\n"
      )
    )
  );
  const foundAlbums = albums.filter((album) =>
    matches(words, `${album.title}\n${album.artist}`)
  );
  const foundArtists = artists.filter((artist) => matches(words, artist.name));
  const playlists = catalog.playlists.filter((playlist) =>
    matches(words, `${playlist.title}\n${playlist.description ?? ""}`)
  );
  const top: SearchResults["top"] = foundArtists[0]
    ? { artist: foundArtists[0], kind: "artist" }
    : foundAlbums[0]
      ? { album: foundAlbums[0], kind: "album" }
      : playlists[0]
        ? { kind: "playlist", playlist: playlists[0] }
        : tracks[0]
          ? { kind: "track", track: tracks[0] }
          : undefined;

  return {
    albums: foundAlbums,
    artists: foundArtists,
    playlists,
    ...(top && { top }),
    tracks,
  };
};
