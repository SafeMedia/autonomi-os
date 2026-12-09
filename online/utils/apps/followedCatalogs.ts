import { basename, dirname, join } from "path";
import {
  type Catalog,
  type ItemSource,
  MAX_CATALOG_BYTES,
  parseCatalogText,
  serializeCatalog,
} from "components/apps/CatalogCrafter/kinds";
import { subscribeFileChanges } from "contexts/fileSystem/fileChanges";
import { downloadFromAutonomi } from "utils/apps/autonomiSource";
import {
  type ChangeKind,
  compareCatalogVersions,
  type ItemChange,
  lastingOf,
  mergeCatalogVersion,
} from "utils/apps/catalogLasting";
import {
  recordUploaded,
  refreshSyncRecord,
  removeSyncRecord,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import { type PointerState, readPointerState } from "utils/apps/listPointer";
import { type UploadsStorage } from "utils/apps/uploads";
import { sha256Hex } from "utils/apps/zip";
import { autonomiAllowed } from "utils/connections";


export const FOLLOWED_CATALOGS_KEY = "autonomi-os-followed-catalogs";
export const FOLLOWED_CATALOGS_EVENT = "autonomi-os-followed-catalogs-changed";
export const MAX_FOLLOWED = 50;
export const MAX_VERSIONS_KEPT = 50;
export const MAX_OLDER_VERSIONS = 20;
export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
export const RECHECK_ON_OPEN_MS = 10 * 60 * 1000;

export const NOT_FOLLOWED_TEXT = "That catalog is not followed.";
export const GONE_TEXT =
  "No catalog is at its lasting address any more: the version you have stays as it is.";
export const NOT_A_CATALOG_TEXT = (problem: string): string =>
  `The newest version is not a catalog the OS can read (${problem}): the version you have stays as it is.`;
export const OTHER_KIND_TEXT =
  "The newest version is another kind of catalog: the version you have stays as it is.";
export const FILE_GONE_TEXT =
  "The catalog's file is not there any more: follow it again from its lasting address.";
export const CHANGED_SINCE_TEXT =
  "The file was changed here since the OS wrote it: the change waits for you to choose.";
export const FULL_TEXT = `${MAX_FOLLOWED} catalogs are followed already: stop following one first.`;
export const UNKNOWN_VERSION = "0".repeat(64);

export type FollowedVersion = {
  address: string;
  counter?: string;
  items: number;
  published?: string;
  seenAt: number;
  title: string;
};

export type WaitingChange = {
  after: { id: string; source: ItemSource; title: string };
  before: { id: string; source: ItemSource; title: string };
  kind: ChangeKind;
};

export type VersionAt = { address: string; counter: string };

export type FollowedCatalog = {
  address: string;
  changedHere?: VersionAt;
  changes: WaitingChange[];
  checkedAt?: number;
  counter: string;
  mode: "follow" | "stay";
  newer?: VersionAt;
  newIds: string[];
  path: string;
  pointer: string;
  problem?: string;
  versions: FollowedVersion[];
  written: string;
};

export type FollowedStorage = UploadsStorage & {
  stat?: (path: string) => Promise<{ mtimeMs: number; size: number }>;
};

export type FollowerIo = {
  download: (address: string, signal?: AbortSignal) => Promise<Uint8Array>;
  now: () => number;
  readPointer: (
    pointer: string,
    signal?: AbortSignal
  ) => Promise<PointerState | undefined>;
  storage?: FollowedStorage;
};

export type CheckOutcome =
  | "applied"
  | "changedHere"
  | "current"
  | "failed"
  | "held"
  | "newer"
  | "off";

let storage: FollowedStorage | undefined;

export const setFollowedStorage = (next?: FollowedStorage): void => {
  storage = next;
};

const defaultIo = (): FollowerIo => ({
  download: (address, signal) =>
    downloadFromAutonomi(address, { maxBytes: MAX_CATALOG_BYTES, signal }),
  now: () => Date.now(),
  readPointer: (pointer, signal) => readPointerState(pointer, { signal }),
  storage,
});

const HEX_64 = /^[\da-f]{64}$/;
const COUNTER = /^\d{1,20}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown, max = 4096): value is string =>
  typeof value === "string" && value.length <= max;

const sourceOf = (value: unknown): ItemSource | undefined => {
  if (!isRecord(value)) return undefined;
  if (isText(value.address) && HEX_64.test(value.address)) {
    return { address: value.address };
  }
  if (isText(value.path) && value.path.startsWith("/")) {
    return { path: value.path };
  }

  return undefined;
};

const sideOf = (value: unknown): undefined | WaitingChange["after"] => {
  if (!isRecord(value) || !isText(value.id) || !isText(value.title)) {
    return undefined;
  }

  const source = sourceOf(value.source);

  return source ? { id: value.id, source, title: value.title } : undefined;
};

const versionAtOf = (value: unknown): undefined | VersionAt =>
  isRecord(value) &&
  isText(value.address) &&
  HEX_64.test(value.address) &&
  isText(value.counter) &&
  COUNTER.test(value.counter)
    ? { address: value.address, counter: value.counter }
    : undefined;

const recordOf = (value: unknown): FollowedCatalog | undefined => {
  if (
    !isRecord(value) ||
    !isText(value.path) ||
    !value.path.startsWith("/") ||
    !isText(value.pointer) ||
    !HEX_64.test(value.pointer) ||
    !isText(value.address) ||
    !HEX_64.test(value.address) ||
    !isText(value.counter) ||
    !COUNTER.test(value.counter) ||
    !isText(value.written) ||
    !HEX_64.test(value.written) ||
    (value.mode !== "follow" && value.mode !== "stay")
  ) {
    return undefined;
  }

  const changes = Array.isArray(value.changes)
    ? value.changes.flatMap((change: unknown): WaitingChange[] => {
        if (!isRecord(change)) return [];

        const after = sideOf(change.after);
        const before = sideOf(change.before);
        const { kind } = change;

        return after && before && (kind === "file" || kind === "key")
          ? [{ after, before, kind }]
          : [];
      })
    : [];
  const versions = Array.isArray(value.versions)
    ? value.versions
        .flatMap((version: unknown) =>
          isRecord(version) &&
          isText(version.address) &&
          HEX_64.test(version.address) &&
          typeof version.items === "number" &&
          typeof version.seenAt === "number" &&
          isText(version.title, 1000)
            ? [
                {
                  address: version.address,
                  ...(isText(version.counter) &&
                    COUNTER.test(version.counter) && {
                      counter: version.counter,
                    }),
                  items: version.items,
                  ...(isText(version.published, 64) && {
                    published: version.published,
                  }),
                  seenAt: version.seenAt,
                  title: version.title,
                },
              ]
            : []
        )
        .slice(0, MAX_VERSIONS_KEPT)
    : [];
  const changedHere = versionAtOf(value.changedHere);
  const newer = versionAtOf(value.newer);

  return {
    address: value.address,
    changes,
    ...(changedHere && { changedHere }),
    ...(typeof value.checkedAt === "number" && { checkedAt: value.checkedAt }),
    counter: value.counter,
    mode: value.mode,
    ...(newer && { newer }),
    newIds: Array.isArray(value.newIds)
      ? value.newIds.filter((id: unknown): id is string => isText(id))
      : [],
    path: value.path,
    pointer: value.pointer,
    ...(isText(value.problem, 1000) && { problem: value.problem }),
    versions,
    written: value.written,
  };
};

const NONE: readonly FollowedCatalog[] = [];
let snapshot: readonly FollowedCatalog[] = NONE;
let loaded = false;
const listeners = new Set<() => void>();

const readStored = (): readonly FollowedCatalog[] => {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(FOLLOWED_CATALOGS_KEY) ?? "[]"
    );

    return Array.isArray(parsed)
      ? parsed
          .map((value) => recordOf(value))
          .filter((record): record is FollowedCatalog => Boolean(record))
          .slice(0, MAX_FOLLOWED)
      : NONE;
  } catch {
    return NONE;
  }
};

const load = (): readonly FollowedCatalog[] => {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    snapshot = readStored();
    window.addEventListener("storage", ({ key }) => {
      if (key === FOLLOWED_CATALOGS_KEY) {
        snapshot = readStored();
        listeners.forEach((listener) => listener());
      }
    });
  }

  return snapshot;
};

const save = (next: readonly FollowedCatalog[]): void => {
  snapshot = next;

  try {
    localStorage.setItem(FOLLOWED_CATALOGS_KEY, JSON.stringify(next));
  } catch {
    // empty
  }

  listeners.forEach((listener) => listener());
  window.dispatchEvent(new Event(FOLLOWED_CATALOGS_EVENT));
};

export const followedCatalogs = (): readonly FollowedCatalog[] => load();

export const serverFollowedCatalogs = (): readonly FollowedCatalog[] => NONE;

export const subscribeFollowedCatalogs = (
  listener: () => void
): (() => void) => {
  load();
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const followedCatalogAt = (path: string): FollowedCatalog | undefined =>
  load().find((record) => record.path === path);

const update = (
  path: string,
  change: (record: FollowedCatalog) => FollowedCatalog | undefined
): void => {
  save(
    load().flatMap((record) => {
      if (record.path !== path) return [record];

      const changed = change(record);

      return changed ? [changed] : [];
    })
  );
};

const exclusive = <T>(path: string, task: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request(`${FOLLOWED_CATALOGS_KEY}:${path}`, task)
    : task();

const utf8 = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text, "utf8"));

const parsedFrom = (bytes: Uint8Array): Catalog | string => {
  const parsed = parseCatalogText(Buffer.from(bytes).toString("utf8"));

  return "problem" in parsed ? parsed.problem : parsed.catalog;
};

const versionOf = (
  address: string,
  catalog: Catalog,
  seenAt: number,
  counter?: string
): FollowedVersion => {
  const { published } = lastingOf(catalog.rest) ?? {};

  return {
    address,
    ...(counter && { counter }),
    items: catalog.items.length,
    ...(published && { published }),
    seenAt,
    title: catalog.title,
  };
};

const withVersion = (
  versions: readonly FollowedVersion[],
  version: FollowedVersion
): FollowedVersion[] =>
  [version, ...versions.filter(({ address }) => address !== version.address)]
    .sort((a, b) => {
      if (a.counter && b.counter) {
        const [x, y] = [BigInt(a.counter), BigInt(b.counter)];

        return x === y ? 0 : x > y ? -1 : 1;
      }

      return 0;
    })
    .slice(0, MAX_VERSIONS_KEPT);

const summary = (item: ItemChange["after"]): WaitingChange["after"] => ({
  id: item.id,
  source: item.source,
  title: item.title,
});

const storageOf = (io: FollowerIo): FollowedStorage => {
  const files = io.storage;

  if (!files) throw new Error("The OS's files are not ready yet.");

  return files;
};

const recordVersion = async (
  files: FollowedStorage,
  path: string,
  bytes: Uint8Array,
  address: string,
  now: number,
  write?: () => Promise<void>
): Promise<void> => {
  const blake3 = await blake3Hex(bytes);

  await recordUploaded({
    address,
    blake3,
    contentType: "application/json",
    mtimeMs: now,
    name: basename(path),
    path,
    size: bytes.length,
    uploadedAt: now,
  }).catch(() => false);

  await write?.();

  if (files.stat) {
    let stats: { mtimeMs: number; size: number } | undefined;

    try {
      stats = await files.stat(path);
    } catch {
      // empty
    }

    if (stats?.size === bytes.length) {
      await refreshSyncRecord(path, {
        blake3,
        mtimeMs: stats.mtimeMs,
        size: stats.size,
      }).catch(() => false);
    }
  }
};

export const recordVersionFile = (
  path: string,
  bytes: Uint8Array,
  address: string
): Promise<void> =>
  recordVersion(storageOf(defaultIo()), path, bytes, address, Date.now());

const writeVersion = async (
  io: FollowerIo,
  path: string,
  bytes: Uint8Array,
  address?: string
): Promise<string> => {
  const files = storageOf(io);
  const write = async (): Promise<void> => {
    if (!(await files.writeFile(path, Buffer.from(bytes), true))) {
      throw new Error("The catalog's file could not be written.");
    }
  };

  if (address) {
    await recordVersion(files, path, bytes, address, io.now(), write);
  } else {
    await removeSyncRecord(path).catch(() => false);
    await write();
  }

  await files.updateFolder(dirname(path), basename(path)).catch(() => {
    // empty
  });

  return sha256Hex(bytes);
};

const fileBytes = async (
  io: FollowerIo,
  path: string
): Promise<Uint8Array | undefined> => {
  const files = storageOf(io);

  if (!(await files.exists(path))) return undefined;

  return new Uint8Array(await files.readFile(path));
};

export const followCatalog = async ({
  bytes,
  catalog,
  now = Date.now(),
  path,
  pointer,
  state,
}: {
  bytes: Uint8Array;
  catalog: Catalog;
  now?: number;
  path: string;
  pointer: string;
  state: PointerState;
}): Promise<FollowedCatalog> => {
  const others = load().filter((record) => record.path !== path);

  if (others.length >= MAX_FOLLOWED) throw new Error(FULL_TEXT);

  const record: FollowedCatalog = {
    address: state.target,
    changes: [],
    checkedAt: now,
    counter: state.counter,
    mode: "follow",
    newIds: [],
    path,
    pointer,
    versions:
      state.target === UNKNOWN_VERSION
        ? []
        : [versionOf(state.target, catalog, now, state.counter)],
    written: await sha256Hex(bytes),
  };

  save([...others, record]);

  return record;
};

export const unfollowCatalog = (path: string): void =>
  save(load().filter((record) => record.path !== path));

export const moveFollowedCatalog = (from: string, to: string): void => {
  const moved = load().map((record) =>
    record.path === from || record.path.startsWith(`${from}/`)
      ? { ...record, path: join(to, record.path.slice(from.length)) }
      : record
  );

  if (moved.some((record, index) => record !== load()[index])) save(moved);
};

export const removeFollowedCatalog = (path: string): void => {
  const kept = load().filter(
    (record) => record.path !== path && !record.path.startsWith(`${path}/`)
  );

  if (kept.length !== load().length) save(kept);
};

export const watchFollowedFiles = (): (() => void) =>
  subscribeFileChanges((change) => {
    if (change.type === "moved") moveFollowedCatalog(change.from, change.to);
    else if (change.type === "removed") removeFollowedCatalog(change.path);
  });

const fail = (path: string, problem: string, now: number): CheckOutcome => {
  update(path, (record) => ({ ...record, checkedAt: now, problem }));

  return "failed";
};

export const checkFollowedCatalog = (
  path: string,
  { io = defaultIo(), signal }: { io?: FollowerIo; signal?: AbortSignal } = {}
): Promise<CheckOutcome> =>
  exclusive(path, async () => {
    const record = followedCatalogAt(path);

    if (!record) throw new Error(NOT_FOLLOWED_TEXT);
    if (!autonomiAllowed()) return "off";

    const now = io.now();
    let state: PointerState | undefined;

    try {
      state = await io.readPointer(record.pointer, signal);
    } catch (error) {
      return fail(
        path,
        error instanceof Error && error.message
          ? error.message
          : "The lasting address could not be read.",
        now
      );
    }

    if (!state) return fail(path, GONE_TEXT, now);

    const served = state;

    if (BigInt(served.counter) < BigInt(record.counter)) {
      update(path, (kept) => ({ ...kept, checkedAt: now, problem: undefined }));

      return "current";
    }

    const { counter } = served;

    if (served.target === record.address && !record.changedHere) {
      update(path, (kept) => ({
        ...kept,
        checkedAt: now,
        counter,
        problem: undefined,
      }));

      return "current";
    }

    if (record.mode === "stay") {
      update(path, (kept) => ({
        ...kept,
        checkedAt: now,
        counter,
        newer: { address: served.target, counter },
        problem: undefined,
      }));

      return "newer";
    }

    let incomingBytes: Uint8Array;

    try {
      incomingBytes = await io.download(served.target, signal);
    } catch (error) {
      return fail(
        path,
        error instanceof Error && error.message
          ? error.message
          : "The newest version could not be downloaded.",
        now
      );
    }

    const incoming = parsedFrom(incomingBytes);

    if (typeof incoming === "string") {
      return fail(path, NOT_A_CATALOG_TEXT(incoming), now);
    }

    const seen = versionOf(served.target, incoming, now, counter);
    const held = await fileBytes(io, path);

    if (!held) return fail(path, FILE_GONE_TEXT, now);

    const current = parsedFrom(held);

    if (
      typeof current === "string" ||
      (await sha256Hex(held)) !== record.written
    ) {
      update(path, (kept) => ({
        ...kept,
        changedHere: { address: served.target, counter },
        checkedAt: now,
        counter,
        problem: undefined,
        versions: withVersion(kept.versions, seen),
      }));

      return "changedHere";
    }

    const comparison = compareCatalogVersions(current, incoming);

    if (comparison.otherKind) {
      update(path, (kept) => ({
        ...kept,
        checkedAt: now,
        counter,
        problem: OTHER_KIND_TEXT,
        versions: withVersion(kept.versions, seen),
      }));

      return "failed";
    }

    const nothingWaits = comparison.changed.length === 0;
    const written = await writeVersion(
      io,
      path,
      nothingWaits
        ? incomingBytes
        : utf8(
            serializeCatalog(
              mergeCatalogVersion(incoming, comparison.changed, new Set())
            )
          ),
      nothingWaits ? served.target : undefined
    );

    update(path, (kept) => ({
      ...kept,
      address: served.target,
      changedHere: undefined,
      changes: comparison.changed.map(({ after, before, kind }) => ({
        after: summary(after),
        before: summary(before),
        kind,
      })),
      checkedAt: now,
      counter,
      newer: undefined,
      newIds: comparison.added.map(({ id }) => id),
      problem: undefined,
      versions: withVersion(kept.versions, seen),
      written,
    }));

    return nothingWaits ? "applied" : "held";
  });

const versionAt = async (
  io: FollowerIo,
  address: string,
  signal?: AbortSignal
): Promise<{ bytes: Uint8Array; catalog: Catalog }> => {
  const bytes = await io.download(address, signal);
  const catalog = parsedFrom(bytes);

  if (typeof catalog === "string") {
    throw new TypeError(
      `That version is not a catalog the OS can read (${catalog}).`
    );
  }

  return { bytes, catalog };
};

export const acceptChanges = (
  path: string,
  {
    ids,
    io = defaultIo(),
    signal,
  }: { ids?: readonly string[]; io?: FollowerIo; signal?: AbortSignal } = {}
): Promise<void> =>
  exclusive(path, async () => {
    const record = followedCatalogAt(path);

    if (!record) throw new Error(NOT_FOLLOWED_TEXT);
    if (record.changes.length === 0) return;

    const held = await fileBytes(io, path);

    if (!held) throw new Error(FILE_GONE_TEXT);
    if ((await sha256Hex(held)) !== record.written) {
      throw new Error(CHANGED_SINCE_TEXT);
    }

    const current = parsedFrom(held);

    if (typeof current === "string") throw new Error(CHANGED_SINCE_TEXT);

    const { bytes, catalog } = await versionAt(io, record.address, signal);
    const { changed } = compareCatalogVersions(current, catalog);
    const accepting = new Set(ids ?? changed.map(({ after }) => after.id));
    const waiting = changed.filter(({ after }) => !accepting.has(after.id));
    const written = await writeVersion(
      io,
      path,
      waiting.length === 0
        ? bytes
        : utf8(
            serializeCatalog(mergeCatalogVersion(catalog, changed, accepting))
          ),
      waiting.length === 0 ? record.address : undefined
    );

    update(path, (kept) => ({
      ...kept,
      changes: waiting.map(({ after, before, kind }) => ({
        after: summary(after),
        before: summary(before),
        kind,
      })),
      written,
    }));
  });

export const stayOnVersion = (
  path: string,
  address: string,
  {
    io = defaultIo(),
    overwrite = false,
    signal,
  }: { io?: FollowerIo; overwrite?: boolean; signal?: AbortSignal } = {}
): Promise<void> =>
  exclusive(path, async () => {
    const record = followedCatalogAt(path);

    if (!record) throw new Error(NOT_FOLLOWED_TEXT);

    const held = await fileBytes(io, path);

    if (held && !overwrite && (await sha256Hex(held)) !== record.written) {
      throw new Error(CHANGED_SINCE_TEXT);
    }

    const { bytes, catalog } = await versionAt(io, address, signal);
    const written = await writeVersion(io, path, bytes, address);
    const latest = record.versions.find(({ counter }) => counter);

    update(path, (kept) => ({
      ...kept,
      address,
      changedHere: undefined,
      changes: [],
      mode: "stay",
      newer:
        latest && latest.address !== address && latest.counter
          ? { address: latest.address, counter: latest.counter }
          : undefined,
      newIds: [],
      problem: undefined,
      versions: kept.versions.some((version) => version.address === address)
        ? kept.versions
        : withVersion(kept.versions, versionOf(address, catalog, io.now())),
      written,
    }));
  });

export const stayOnCurrent = (path: string): void =>
  update(path, (record) => ({ ...record, mode: "stay" }));

export const followAgain = (
  path: string,
  options: { io?: FollowerIo; signal?: AbortSignal } = {}
): Promise<CheckOutcome> => {
  update(path, (record) => ({ ...record, mode: "follow", newer: undefined }));

  return checkFollowedCatalog(path, options);
};

export const resolveChangedHere = (
  path: string,
  choice:
    { kind: "keep" } | { kind: "replace" } | { kind: "saveAs"; path: string },
  { io = defaultIo(), signal }: { io?: FollowerIo; signal?: AbortSignal } = {}
): Promise<void> =>
  exclusive(path, async () => {
    const record = followedCatalogAt(path);

    if (!record?.changedHere) throw new Error(NOT_FOLLOWED_TEXT);

    const { address } = record.changedHere;

    if (choice.kind === "keep") {
      update(path, (kept) => ({ ...kept, address, changedHere: undefined }));

      return;
    }

    const { bytes } = await versionAt(io, address, signal);
    const target = choice.kind === "saveAs" ? choice.path : path;
    const written = await writeVersion(io, target, bytes, address);

    update(path, (kept) => ({
      ...kept,
      address,
      changedHere: undefined,
      changes: [],
      newIds: [],
      path: target,
      written,
    }));
  });

export const olderVersions = async (
  path: string,
  { io = defaultIo(), signal }: { io?: FollowerIo; signal?: AbortSignal } = {}
): Promise<FollowedVersion[]> => {
  const record = followedCatalogAt(path);

  if (!record) throw new Error(NOT_FOLLOWED_TEXT);

  const found: FollowedVersion[] = [];
  const visited = new Set([record.address]);
  let { catalog } = await versionAt(io, record.address, signal);

  while (found.length < MAX_OLDER_VERSIONS) {
    const previous = lastingOf(catalog.rest)?.previous;

    if (!previous || visited.has(previous)) break;
    visited.add(previous);

    let older: Awaited<ReturnType<typeof versionAt>>;

    try {
      // eslint-disable-next-line no-await-in-loop
      older = await versionAt(io, previous, signal);
    } catch {
      break;
    }

    found.push(versionOf(previous, older.catalog, io.now()));
    ({ catalog } = older);
  }

  update(path, (kept) => ({
    ...kept,
    versions: [
      ...kept.versions,
      ...found.filter(
        (version) =>
          !kept.versions.some(({ address }) => address === version.address)
      ),
    ].slice(0, MAX_VERSIONS_KEPT),
  }));

  return found;
};

export const checkFollowedCatalogs = async ({
  every = CHECK_EVERY_MS,
  io = defaultIo(),
  signal,
}: {
  every?: number;
  io?: FollowerIo;
  signal?: AbortSignal;
} = {}): Promise<Map<string, CheckOutcome>> => {
  const outcomes = new Map<string, CheckOutcome>();
  const now = io.now();

  for (const { checkedAt = 0, path } of load()) {
    if (signal?.aborted || !autonomiAllowed()) break;
    if (now - checkedAt >= every) {
      outcomes.set(
        path,
        // eslint-disable-next-line no-await-in-loop
        await checkFollowedCatalog(path, { io, signal }).catch(
          (): CheckOutcome => "failed"
        )
      );
    }
  }

  return outcomes;
};

export const resetFollowedCatalogs = (): void => {
  snapshot = NONE;
  loaded = false;
};
