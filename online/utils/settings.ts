import { useSyncExternalStore } from "react";
import {
  ANT_FOLDERS,
  type AntFolder,
  isAntFolder,
} from "utils/assistant/folders";


export type ConnectionsLevel = "all" | "autonomi" | "none";

export const CONNECTIONS_LEVELS: readonly ConnectionsLevel[] = Object.freeze([
  "all",
  "autonomi",
  "none",
]);

export const CONNECTIONS_STORAGE_KEY = "autonomi-os-connections";

export type AntPlace = "left" | "right" | "taskbar";

export const ANT_PLACES: readonly AntPlace[] = Object.freeze([
  "right",
  "left",
  "taskbar",
]);

export type PublicFileNewVersions = "" | "private" | "public";

export const PUBLIC_FILE_NEW_VERSIONS: readonly PublicFileNewVersions[] =
  Object.freeze(["", "public", "private"]);

export type NewUploads = "private" | "public";

export const NEW_UPLOADS: readonly NewUploads[] = Object.freeze([
  "private",
  "public",
]);

export type Settings = {
  antBuiltIn: boolean;
  antChip: boolean;
  antDocs: boolean;
  antFiles: boolean;
  antFolders: readonly AntFolder[];
  antHelp: boolean;
  antModel: string;
  antOn: boolean;
  antPlace: AntPlace;
  antRememberChats: boolean;
  antWelcomed: boolean;
  askToUploadAfterChange: boolean;
  askToUploadAsked: boolean;
  backUpListAfterUpload: boolean;
  boxedWineFolder: string;
  connections: ConnectionsLevel;
  emulatorFolder: string;
  newUploads: NewUploads;
  pdfFolder: string;
  publicFileNewVersions: PublicFileNewVersions;
  v86Folder: string;
};

export type SettingKey = keyof Settings;

export type StoredSettings = Readonly<Record<string, unknown>>;

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  antBuiltIn: false,
  antChip: true,
  antDocs: true,
  antFiles: false,
  antFolders: ANT_FOLDERS,
  antHelp: true,
  antModel: "",
  antOn: true,
  antPlace: "right",
  antRememberChats: false,
  antWelcomed: false,
  askToUploadAfterChange: false,
  askToUploadAsked: false,
  backUpListAfterUpload: false,
  boxedWineFolder: "",
  connections: "all",
  emulatorFolder: "",
  newUploads: "private",
  pdfFolder: "",
  publicFileNewVersions: "",
  v86Folder: "",
});

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as SettingKey[];

const isValid = (key: SettingKey, value: unknown): boolean => {
  if (key === "connections") {
    return CONNECTIONS_LEVELS.includes(value as ConnectionsLevel);
  }
  if (key === "antPlace") return ANT_PLACES.includes(value as AntPlace);
  if (key === "publicFileNewVersions") {
    return PUBLIC_FILE_NEW_VERSIONS.includes(value as PublicFileNewVersions);
  }
  if (key === "newUploads") return NEW_UPLOADS.includes(value as NewUploads);
  if (key === "antFolders") {
    return (
      Array.isArray(value) &&
      value.every(isAntFolder) &&
      new Set(value).size === value.length
    );
  }

  return typeof value === typeof DEFAULT_SETTINGS[key];
};

const mirrorConnections = (level: ConnectionsLevel): void => {
  try {
    if (level === "all") {
      window.localStorage.removeItem(CONNECTIONS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CONNECTIONS_STORAGE_KEY, level);
    }
  } catch {
    // empty
  }
};

type SettingsState = {
  loaded: boolean;
  settings: Readonly<Settings>;
  stored: StoredSettings;
};

const NOT_LOADED: SettingsState = {
  loaded: false,
  settings: DEFAULT_SETTINGS,
  stored: DEFAULT_SETTINGS,
};

let state = NOT_LOADED;
const listeners = new Set<() => void>();
let announceLoaded: (() => void) | undefined;
let loadedOnce = new Promise<void>((resolve) => {
  announceLoaded = resolve;
});

const publish = (next: SettingsState): void => {
  state = next;
  listeners.forEach((listener) => listener());
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toSettings = (read: Record<string, unknown>): Settings =>
  Object.fromEntries(
    SETTING_KEYS.map((key) => [
      key,
      isValid(key, read[key]) ? read[key] : DEFAULT_SETTINGS[key],
    ])
  ) as Settings;

export const subscribeSettings = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const getSettings = (): Readonly<Settings> => state.settings;

export const settingsLoaded = (): boolean => state.loaded;

export const whenSettingsLoaded = (): Promise<void> => loadedOnce;

export const storedSettings = (): StoredSettings => state.stored;

const serverSettings = (): Readonly<Settings> => DEFAULT_SETTINGS;

const notLoaded = (): boolean => false;

export const useSettings = (): Readonly<Settings> =>
  useSyncExternalStore(subscribeSettings, getSettings, serverSettings);

export const useSettingsLoaded = (): boolean =>
  useSyncExternalStore(subscribeSettings, settingsLoaded, notLoaded);

export const loadSettings = (read: unknown): void => {
  const kept = isRecord(read) ? read : {};
  const settings = toSettings(kept);

  mirrorConnections(settings.connections);
  publish({ loaded: true, settings, stored: { ...kept, ...settings } });
  announceLoaded?.();
};

export const setSetting = <Key extends SettingKey>(
  key: Key,
  value: Settings[Key]
): void => {
  if (state.settings[key] === value || !isValid(key, value)) return;

  if (key === "connections") mirrorConnections(value as ConnectionsLevel);

  publish({
    loaded: state.loaded,
    settings: { ...state.settings, [key]: value },
    stored: { ...state.stored, [key]: value },
  });
};

export const forgetStoredSettings = (keys: readonly string[]): void => {
  const forgotten = new Set(
    keys.filter(
      (key) =>
        !SETTING_KEYS.includes(key as SettingKey) &&
        Object.hasOwn(state.stored, key)
    )
  );

  if (forgotten.size === 0) return;

  publish({
    ...state,
    stored: Object.fromEntries(
      Object.entries(state.stored).filter(([key]) => !forgotten.has(key))
    ),
  });
};

export const resetSettings = (): void => {
  loadedOnce = new Promise<void>((resolve) => {
    announceLoaded = resolve;
  });
  publish(NOT_LOADED);
};
