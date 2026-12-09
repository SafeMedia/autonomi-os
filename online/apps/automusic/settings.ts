import { useSyncExternalStore } from "react";
import { readStoredJson, writeStoredJson } from "apps/automusic/storage";
import { type AutoMusicTheme } from "apps/automusic/theme";


export type { AutoMusicTheme } from "apps/automusic/theme";

export const AUTOMUSIC_THEMES: readonly AutoMusicTheme[] = [
  "dark",
  "light",
  "system",
];

export const MAX_VOLUME = 100;

export type Settings = {
  autoplay: boolean;
  playSimilar: boolean;
  rememberLast: boolean;
  theme: AutoMusicTheme;
  volume: number;
};

export type SettingKey = keyof Settings;

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  autoplay: true,
  playSimilar: false,
  rememberLast: true,
  theme: "dark",
  volume: 80,
});

export const SETTINGS_KEY = "settings";

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as SettingKey[];

const SETTING_VALUES: Readonly<
  Partial<Record<SettingKey, (value: unknown) => boolean>>
> = {
  theme: (value) => AUTOMUSIC_THEMES.includes(value as AutoMusicTheme),
  volume: (value) =>
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= MAX_VOLUME,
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
