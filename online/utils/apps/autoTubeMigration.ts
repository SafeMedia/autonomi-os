import { basename, posix } from "path";
import {
  type AppStorage,
  getAppStorage,
  setAppStorageItem,
} from "utils/apps/appStorage";
import { AUTOTUBE_PACK_ID } from "utils/apps/autoTubeApp";
import { measureAppDataFolder } from "utils/apps/bridgeHost";
import { appDataFolder } from "utils/apps/fileHandles";
import { AUTOTUBE_DATA_FOLDER, HOME, VIDEOS_FOLDER } from "utils/constants";
import { sayInConsole } from "utils/sayInConsole";
import {
  forgetStoredSettings,
  storedSettings,
  type StoredSettings,
  whenSettingsLoaded,
} from "utils/settings";


export const OLD_STATE_PATH = `${AUTOTUBE_DATA_FOLDER}/state.json`;
export const OLD_STATE_MAX_BYTES = 4 * 1024 ** 2;
const OLD_MAX_WATCHED = 50;

export type OldWatchPosition = {
  at: number;
  duration?: number;
  position: number;
};

export type OldWatchState = {
  positions: Readonly<Record<string, OldWatchPosition>>;
  watched: readonly { at: number; key: string }[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export const parseOldWatchState = (text: string): OldWatchState | undefined => {
  let read: unknown;

  try {
    read = JSON.parse(text);
  } catch {
    return undefined;
  }

  if (!isRecord(read)) return undefined;

  const positions = isRecord(read.positions)
    ? Object.fromEntries(
        Object.entries(read.positions).flatMap(([key, value]) =>
          isRecord(value) &&
          isTime(value.position) &&
          isTime(value.at) &&
          (value.duration === undefined || isTime(value.duration))
            ? [
                [
                  key,
                  {
                    at: value.at,
                    ...(value.duration !== undefined && {
                      duration: value.duration,
                    }),
                    position: value.position,
                  },
                ],
              ]
            : []
        )
      )
    : {};
  const watched = Array.isArray(read.watched)
    ? read.watched
        .filter(
          (entry: unknown): entry is { at: number; key: string } =>
            isRecord(entry) && typeof entry.key === "string" && isTime(entry.at)
        )
        .map(({ at, key }) => ({ at, key }))
        .slice(0, OLD_MAX_WATCHED)
    : [];

  return { positions, watched };
};

export type OldSettings = {
  autoTubeAutoplay: boolean;
  autoTubeCatalogue: string;
  autoTubeHistory: boolean;
  autoTubeSort: "latest" | "longest" | "oldest" | "shortest" | "title";
  autoTubeTheme: "dark" | "light" | "system";
  autoTubeThumbnailsFromPlayback: boolean;
  autoTubeVolume: number;
};

const isBoolean = (value: unknown): boolean => typeof value === "boolean";

const OLD_SETTING_VALUES: Readonly<
  Record<keyof OldSettings, (value: unknown) => boolean>
> = {
  autoTubeAutoplay: isBoolean,
  autoTubeCatalogue: (value) => typeof value === "string",
  autoTubeHistory: isBoolean,
  autoTubeSort: (value) =>
    ["latest", "longest", "oldest", "shortest", "title"].includes(
      value as string
    ),
  autoTubeTheme: (value) =>
    ["dark", "light", "system"].includes(value as string),
  autoTubeThumbnailsFromPlayback: isBoolean,
  autoTubeVolume: (value) =>
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= 100,
};

export const OLD_SETTING_KEYS = Object.keys(
  OLD_SETTING_VALUES
) as (keyof OldSettings)[];

export const readOldSettings = (
  stored: Readonly<Record<string, unknown>>
): Partial<OldSettings> => {
  const read: Partial<Record<keyof OldSettings, unknown>> = {};

  OLD_SETTING_KEYS.forEach((key) => {
    if (Object.hasOwn(stored, key) && OLD_SETTING_VALUES[key](stored[key])) {
      read[key] = stored[key];
    }
  });

  return read as Partial<OldSettings>;
};

export const AUTOTUBE_MIGRATED_KEY = "autonomi-os-autotube-migrated";

export const PACK_KEYS = {
  folderCatalog: "folderCatalogue",
  lastCatalog: "lastCatalogue",
  settings: "settings",
  watchState: "watchState",
} as const;

export const MIGRATION_MAP: Readonly<
  Record<keyof OldSettings, readonly string[]>
> = {
  autoTubeAutoplay: [PACK_KEYS.settings],
  autoTubeCatalogue: [PACK_KEYS.lastCatalog, PACK_KEYS.folderCatalog],
  autoTubeHistory: [PACK_KEYS.settings],
  autoTubeSort: [PACK_KEYS.settings],
  autoTubeTheme: [PACK_KEYS.settings],
  autoTubeThumbnailsFromPlayback: [PACK_KEYS.settings],
  autoTubeVolume: [PACK_KEYS.settings],
};

export const MIGRATED_STATE_KEY = PACK_KEYS.watchState;

export const folderCatalogValue = (folder: string, path: string): string =>
  JSON.stringify({ folder, path });

const PACK_MAX_POSITIONS = 500;

export type MigrationFiles = {
  deletePath: (path: string) => Promise<boolean>;
  exists: (path: string) => Promise<boolean>;
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Buffer>;
  stat: (path: string) => Promise<{ size: number }>;
  updateFolder?: (
    folder: string,
    newFile?: string,
    oldFile?: string
  ) => Promise<void>;
};

export type MigrationServices = {
  files: MigrationFiles;
  forgetSettings: (keys: readonly string[]) => void;
  isDone: () => boolean;
  keep: (key: string, value: string, held?: string) => Promise<unknown>;
  log: (message: string) => void;
  markDone: () => void;
  sessionSettings: () => Promise<StoredSettings | undefined>;
  storage: () => Promise<AppStorage>;
};

export type MigrationReport = {
  done: boolean;
  folderRemoved: boolean;
  forgotten: string[];
  left: string[];
  written: string[];
};

type OldStateRead =
  | { later?: true; reason: string; status: "unreadable" }
  | { state: OldWatchState; status: "read" }
  | { status: "none" };

type Planned = { key: string; value: string };

const reasonOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)) || "no reason given";

const readOldState = async (files: MigrationFiles): Promise<OldStateRead> => {
  let names: string[];

  try {
    names = await files.readdir(AUTOTUBE_DATA_FOLDER);
  } catch (error) {
    try {
      if (!(await files.exists(AUTOTUBE_DATA_FOLDER))) {
        return { status: "none" };
      }
    } catch {
      // empty
    }

    return { later: true, reason: reasonOf(error), status: "unreadable" };
  }

  if (!names.includes(basename(OLD_STATE_PATH))) return { status: "none" };

  try {
    const { size } = await files.stat(OLD_STATE_PATH);

    if (size > OLD_STATE_MAX_BYTES) {
      return {
        reason: "it is larger than the OS app read",
        status: "unreadable",
      };
    }

    const bytes = await files.readFile(OLD_STATE_PATH);

    if (!(size > 0) || bytes.length === 0) {
      return {
        later: true,
        reason: "it could not be read now",
        status: "unreadable",
      };
    }

    const state = parseOldWatchState(bytes.toString());

    return state
      ? { state, status: "read" }
      : { reason: "it is not a state the OS app wrote", status: "unreadable" };
  } catch (error) {
    return { later: true, reason: reasonOf(error), status: "unreadable" };
  }
};

const packWatchState = (state: OldWatchState): string | undefined => {
  const positions = Object.entries(state.positions)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, PACK_MAX_POSITIONS);

  if (positions.length === 0 && state.watched.length === 0) return undefined;

  return `${JSON.stringify(
    Object.fromEntries([
      ["version", 1],
      ["positions", Object.fromEntries(positions)],
      ["watched", state.watched],
    ]),
    undefined,
    2
  )}\n`;
};

const PACK_MAX_WATCHED = OLD_MAX_WATCHED;

const mergedSettings = (own: string, carried: string): string | undefined => {
  let read: unknown;

  try {
    read = JSON.parse(own);
  } catch {
    return undefined;
  }

  if (!isRecord(read)) return undefined;

  const lacking = Object.entries(
    JSON.parse(carried) as Record<string, unknown>
  ).filter(([setting]) => !Object.hasOwn(read, setting));

  return lacking.length === 0
    ? own
    : JSON.stringify({ ...read, ...Object.fromEntries(lacking) });
};

const mergedWatchState = (own: string, carried: string): string | undefined => {
  const mine = parseOldWatchState(own);
  const theirs = parseOldWatchState(carried);

  if (!mine || !theirs) return undefined;

  const room = Math.max(
    0,
    PACK_MAX_POSITIONS - Object.keys(mine.positions).length
  );
  const added = Object.entries(theirs.positions)
    .filter(([key]) => !Object.hasOwn(mine.positions, key))
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, room);
  const latest = new Map<string, number>();

  [...mine.watched, ...theirs.watched].forEach(({ at, key }) =>
    latest.set(key, Math.max(at, latest.get(key) ?? at))
  );

  const watched = [...latest]
    .map(([key, at]) => ({ at, key }))
    .sort((a, b) => b.at - a.at)
    .slice(0, PACK_MAX_WATCHED);
  const sameWatched =
    watched.length === mine.watched.length &&
    watched.every(
      ({ at, key }, index) =>
        mine.watched[index].key === key && mine.watched[index].at === at
    );

  if (added.length === 0 && sameWatched) return own;

  return `${JSON.stringify(
    Object.fromEntries([
      ["version", 1],
      ["positions", { ...mine.positions, ...Object.fromEntries(added) }],
      ["watched", watched],
    ]),
    undefined,
    2
  )}\n`;
};

const mergedInto = (
  key: string,
  own: string,
  carried: string
): string | undefined => {
  if (key === PACK_KEYS.settings) return mergedSettings(own, carried);
  if (key === MIGRATED_STATE_KEY) return mergedWatchState(own, carried);

  return undefined;
};

const isPublicFile = (path: string): boolean =>
  path.startsWith(`${HOME}/`) &&
  !path.endsWith("/") &&
  posix.normalize(path) === path;

const settingsPlan = (settings: Partial<OldSettings>): Planned[] => {
  const shared = (Object.keys(MIGRATION_MAP) as (keyof OldSettings)[]).filter(
    (key) =>
      MIGRATION_MAP[key].includes(PACK_KEYS.settings) &&
      settings[key] !== undefined
  );
  const catalog = settings.autoTubeCatalogue ?? "";
  const inVideos = catalog.startsWith(`${VIDEOS_FOLDER}/`)
    ? catalog.slice(VIDEOS_FOLDER.length + 1)
    : "";
  const plan: Planned[] = [];

  if (shared.length > 0) {
    plan.push({
      key: PACK_KEYS.settings,
      value: JSON.stringify(
        Object.fromEntries(shared.map((key) => [key, settings[key]]))
      ),
    });
  }
  if (isPublicFile(catalog)) {
    plan.push({ key: PACK_KEYS.lastCatalog, value: basename(catalog) });

    if (
      inVideos &&
      inVideos.split("/").every((part) => !part.startsWith("."))
    ) {
      plan.push({
        key: PACK_KEYS.folderCatalog,
        value: folderCatalogValue(VIDEOS_FOLDER, inVideos),
      });
    }
  }

  return plan;
};

export const migrateAutoTubeData = async (
  services: MigrationServices
): Promise<MigrationReport | undefined> => {
  if (services.isDone()) return undefined;

  const { files, log } = services;
  const oldState = await readOldState(files);
  const session = await services.sessionSettings();
  const stateValue =
    oldState.status === "read" ? packWatchState(oldState.state) : undefined;
  const plan: Planned[] = [
    ...settingsPlan(session ? readOldSettings(session) : {}),
    ...(stateValue === undefined
      ? []
      : [{ key: MIGRATED_STATE_KEY, value: stateValue }]),
  ];
  const report: MigrationReport = {
    done: false,
    folderRemoved: false,
    forgotten: [],
    left: [],
    written: [],
  };
  let complete = session !== undefined;

  if (oldState.status === "unreadable") {
    if (oldState.later) complete = false;
    log(
      oldState.later
        ? `[AutoTube] The OS app's watch history (${OLD_STATE_PATH}) could not be read now (${oldState.reason}): it is left where it is, and carried at the next launch.`
        : `[AutoTube] The OS app's watch history (${OLD_STATE_PATH}) could not be read (${oldState.reason}): it is left where it is, not carried into the pack.`
    );
  }
  if (!session) {
    log(
      "[AutoTube] The session's settings were not read yet: the OS app's settings are carried into the pack at its next launch."
    );
  }

  const before = await services.storage();
  const targets: Planned[] = [];

  for (const { key, value } of plan) {
    const held = Object.hasOwn(before, key) ? before[key] : undefined;
    const target =
      held === undefined || held === value
        ? value
        : mergedInto(key, held, value);

    if (target === undefined) {
      report.left.push(key);
      log(
        `[AutoTube] The pack has its own "${key}": it is kept as it is, and the OS app's is left where it was.`
      );
    } else {
      targets.push({ key, value: target });
    }

    if (target !== undefined && target !== held) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await services.keep(key, target, held);
        report.written.push(key);
        if (held !== undefined) {
          log(
            `[AutoTube] The pack had its own "${key}": what the OS app's adds to it is added, none of the pack's changed.`
          );
        }
      } catch (error) {
        complete = false;
        log(
          `[AutoTube] "${key}" could not be kept in the pack's storage (${reasonOf(error)}): the OS app's stays where it is, to be carried at the next launch.`
        );
      }
    }
  }

  const after = await services.storage();
  const carried = new Set(
    targets
      .filter(({ key, value }) => after[key] === value)
      .map(({ key }) => key)
  );
  const planned = new Set(plan.map(({ key }) => key));

  if (report.written.some((key) => !carried.has(key))) complete = false;

  if (
    oldState.status === "none" ||
    (oldState.status === "read" &&
      (stateValue === undefined || carried.has(MIGRATED_STATE_KEY)))
  ) {
    try {
      if (await files.exists(AUTOTUBE_DATA_FOLDER)) {
        report.folderRemoved = await files.deletePath(AUTOTUBE_DATA_FOLDER);
        if (report.folderRemoved) {
          files
            .updateFolder?.(
              VIDEOS_FOLDER,
              undefined,
              basename(AUTOTUBE_DATA_FOLDER)
            )
            .catch(() => {
              // empty
            });
        } else {
          log(`[AutoTube] ${AUTOTUBE_DATA_FOLDER} could not be removed.`);
        }
      }
    } catch (error) {
      log(
        `[AutoTube] ${AUTOTUBE_DATA_FOLDER} could not be removed (${reasonOf(error)}).`
      );
    }
  }

  if (session) {
    report.forgotten = OLD_SETTING_KEYS.filter(
      (key) =>
        Object.hasOwn(session, key) &&
        MIGRATION_MAP[key].every(
          (target) => !planned.has(target) || carried.has(target)
        )
    );
    services.forgetSettings(report.forgotten);
  }

  report.done = complete;
  if (complete) services.markDone();

  return report;
};

let carrying: Promise<MigrationReport | undefined> | undefined;

export const carryOverAutoTube = (
  services: MigrationServices
): Promise<MigrationReport | undefined> => {
  if (!carrying) {
    carrying = migrateAutoTubeData(services).finally(() => {
      carrying = undefined;
    });
  }

  return carrying;
};

export const SESSION_WAIT_MS = 5000;

export type LaunchFileSystem = Omit<MigrationFiles, "stat"> & {
  readdir: (path: string) => Promise<string[]>;
  stat: (
    path: string
  ) => Promise<{ isDirectory: () => boolean; mtimeMs: number; size: number }>;
};

export const sessionSettingsRead = async (
  timeoutMs = SESSION_WAIT_MS
): Promise<StoredSettings | undefined> => {
  let timer: number | undefined;
  const late = new Promise<false>((resolve) => {
    timer = window.setTimeout(() => resolve(false), timeoutMs);
  });
  const loaded = await Promise.race([
    whenSettingsLoaded().then(() => true),
    late,
  ]);

  window.clearTimeout(timer);

  return loaded ? storedSettings() : undefined;
};

export const osMigrationServices = (
  fs: LaunchFileSystem
): MigrationServices => {
  let folderBytes: Promise<number> | undefined;
  const otherBytes = (): Promise<number> => {
    const folder = appDataFolder(AUTOTUBE_PACK_ID);

    folderBytes ??= folder
      ? measureAppDataFolder(
          {
            exists: fs.exists,
            readdir: fs.readdir,
            stat: async (path) => {
              const stats = await fs.stat(path);

              return {
                isDirectory: stats.isDirectory(),
                modified: stats.mtimeMs,
                size: stats.size,
              };
            },
          },
          folder
        ).then(({ bytes, complete }) =>
          complete ? bytes : Number.POSITIVE_INFINITY
        )
      : Promise.resolve(0);

    return folderBytes;
  };

  return {
    files: fs,
    forgetSettings: forgetStoredSettings,
    isDone: () => {
      try {
        return localStorage.getItem(AUTOTUBE_MIGRATED_KEY) !== null;
      } catch {
        return false;
      }
    },
    keep: async (key, value, held) =>
      setAppStorageItem(AUTOTUBE_PACK_ID, key, value, await otherBytes(), {
        ifStill: held === undefined ? {} : { value: held },
      }),
    log: sayInConsole,
    markDone: () => {
      try {
        localStorage.setItem(AUTOTUBE_MIGRATED_KEY, new Date().toISOString());
      } catch {
        // empty
      }
    },
    sessionSettings: () => sessionSettingsRead(),
    storage: () => getAppStorage(AUTOTUBE_PACK_ID),
  };
};
