import { useSyncExternalStore } from "react";
import { readStoredJson, writeStoredJson } from "apps/dbviewer/storage";
import { type DBViewerTheme } from "apps/dbviewer/theme";


export type { DBViewerTheme } from "apps/dbviewer/theme";

export const DBVIEWER_THEMES: readonly DBViewerTheme[] = [
  "light",
  "dark",
  "system",
];

export const RESULTS_PER_PAGE: readonly number[] = [10, 25, 50];

export const INDEX_ROW_LIMITS: readonly number[] = [50_000, 200_000, 1_000_000, 0];

export const INDEX_CHARACTER_LIMIT = 64 * 1024 * 1024;

export type Settings = {
  indexRowsPerTable: number;
  prefixMatch: boolean;
  resultsPerPage: number;
  theme: DBViewerTheme;
};

export type SettingKey = keyof Settings;

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  indexRowsPerTable: 200_000,
  prefixMatch: true,
  resultsPerPage: 10,
  theme: "light",
});

export const SETTINGS_KEY = "settings";

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as SettingKey[];

const SETTING_VALUES: Readonly<
  Partial<Record<SettingKey, (value: unknown) => boolean>>
> = {
  indexRowsPerTable: (value) => INDEX_ROW_LIMITS.includes(value as number),
  resultsPerPage: (value) => RESULTS_PER_PAGE.includes(value as number),
  theme: (value) => DBVIEWER_THEMES.includes(value as DBViewerTheme),
};

const isValid = (key: SettingKey, value: unknown): boolean =>
  typeof value === typeof DEFAULT_SETTINGS[key] &&
  (SETTING_VALUES[key]?.(value) ?? true);

type State = {
  settings: Readonly<Settings>;
  stored: Readonly<Record<string, unknown>>;
};

const settingsOf = (stored: Readonly<Record<string, unknown>>): Settings =>
  Object.fromEntries(
    SETTING_KEYS.map((key) => [
      key,
      isValid(key, stored[key]) ? stored[key] : DEFAULT_SETTINGS[key],
    ])
  ) as Settings;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

let state: State = { settings: DEFAULT_SETTINGS, stored: {} };
const listeners = new Set<() => void>();

export const loadSettings = (): void => {
  const stored = readStoredJson(SETTINGS_KEY, (value) =>
    isRecord(value) ? value : {}
  );

  state = { settings: settingsOf(stored ?? {}), stored: stored ?? {} };
  listeners.forEach((listener) => listener());
};

loadSettings();

export const getSettings = (): Readonly<Settings> => state.settings;

export const setSetting = <Key extends SettingKey>(
  key: Key,
  value: Settings[Key]
): void => {
  if (!isValid(key, value) || state.settings[key] === value) return;

  const stored = { ...state.stored, [key]: value };

  state = { settings: { ...state.settings, [key]: value }, stored };
  writeStoredJson(SETTINGS_KEY, stored);
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

export const useSettings = (): Readonly<Settings> =>
  useSyncExternalStore(subscribe, getSettings, getSettings);
