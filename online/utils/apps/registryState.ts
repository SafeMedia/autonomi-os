import { type CatalogEntry } from "components/apps/AppStore/functions";
import { type AppWindowOptions } from "utils/apps/manifest";
import { PROCESS_DELIMITER } from "utils/constants";


export const INSTALLED_APP_PID_PREFIX = "app-";

export const processIdFor = (identity: string): string =>
  `${INSTALLED_APP_PID_PREFIX}${identity}`;

export const isInstalledAppPid = (pid: string): boolean =>
  typeof pid === "string" &&
  pid.startsWith(INSTALLED_APP_PID_PREFIX) &&
  pid.length > INSTALLED_APP_PID_PREFIX.length;

export const LEGACY_APP_IDS: Readonly<Record<string, string>> = {
  AutoTube: "autotube",
  ClassiCube: "classicube",
  DXBall: "dx-ball",
  IRC: "kiwi-irc",
  MonacoEditor: "monaco",
  Paint: "paint",
  Quake3: "quake3",
  Ruffle: "ruffle",
  SpaceCadet: "pinball",
  Tic80: "tic80",
  TinyMCE: "tinymce",
  Vim: "vim",
};

export const legacyAppPid = (name: string): string | undefined => {
  if (typeof name !== "string" || name.length === 0) return undefined;

  const lowerName = name.toLowerCase();
  const oldId = Object.keys(LEGACY_APP_IDS).find(
    (id) => id.toLowerCase() === lowerName
  );

  return oldId ? processIdFor(LEGACY_APP_IDS[oldId]) : undefined;
};

export type BuiltInApp = {
  entry: CatalogEntry;
  window?: AppWindowOptions;
};

const builtInApps = new Map<string, BuiltInApp>();

export const setBuiltInApps = (apps: readonly BuiltInApp[]): void => {
  builtInApps.clear();
  apps.forEach((app) => {
    if (!builtInApps.has(app.entry.id)) builtInApps.set(app.entry.id, app);
  });
};

export const getBuiltInApp = (identity: string): BuiltInApp | undefined =>
  typeof identity === "string" ? builtInApps.get(identity) : undefined;

export const isBuiltInApp = (identity: string): boolean =>
  getBuiltInApp(identity) !== undefined;

export const getBuiltInApps = (): BuiltInApp[] => [...builtInApps.values()];

const ownerKeys = new Map<string, string>();

export const setCatalogOwnerKeys = (
  keys: ReadonlyMap<string, string>
): void => {
  ownerKeys.clear();
  keys.forEach((key, identity) => ownerKeys.set(identity, key));
};

export const getCatalogOwnerKey = (identity: string): string | undefined =>
  typeof identity === "string" ? ownerKeys.get(identity) : undefined;

export const UNSHIPPED_APP_IDS: ReadonlySet<string> = new Set([
  "pinball",
  "quake3",
]);

const SHIPPED_APP_IDS: ReadonlySet<string> = new Set(
  Object.values(LEGACY_APP_IDS).filter((id) => !UNSHIPPED_APP_IDS.has(id))
);

export const isShippedAppId = (identity: string): boolean =>
  isBuiltInApp(identity) || SHIPPED_APP_IDS.has(identity);

const identityOfPid = (pid: string): string | undefined =>
  isInstalledAppPid(pid)
    ? pid.slice(INSTALLED_APP_PID_PREFIX.length).split(PROCESS_DELIMITER)[0]
    : undefined;

export const isBuiltInPid = (pid: string): boolean => {
  const identity = identityOfPid(pid);

  return identity !== undefined && isBuiltInApp(identity);
};

export const isShippedPid = (pid: string): boolean => {
  const identity = identityOfPid(pid);

  return identity !== undefined && isShippedAppId(identity);
};

let firstPassDone = false;
let announceFirstPass: (() => void) | undefined;
const firstPass = new Promise<void>((resolve) => {
  announceFirstPass = resolve;
});

export const areAppsRegistered = (): boolean => firstPassDone;

export const whenAppsRegistered = (): Promise<void> => firstPass;

export const markAppsRegistered = (): void => {
  if (firstPassDone) return;

  firstPassDone = true;
  announceFirstPass?.();
};

export const waitsForRegistry = (pid: string, known: boolean): boolean =>
  !known && !firstPassDone && isInstalledAppPid(pid);
