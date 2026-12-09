import dynamic from "next/dynamic";
import { parseCatalog } from "components/apps/AppStore/functions";
import extensions from "components/system/Files/FileEntry/extensions";
import { getProcessByFileExtension } from "components/system/Files/FileEntry/functions";
import processDirectory from "contexts/process/directory";
import { type Process } from "contexts/process/types";
import {
  type AppManifest,
  type AppWindowOptions,
  isGranted,
  MANIFEST_SDK_VERSION,
  validateManifest,
} from "utils/apps/manifest";
import { type InstalledApp, isIdentity } from "utils/apps/packStore";
import {
  type BuiltInApp,
  INSTALLED_APP_PID_PREFIX,
  isInstalledAppPid,
  processIdFor,
} from "utils/apps/registryState";
import { PROCESS_DELIMITER, UNKNOWN_ICON_PATH } from "utils/constants";


export {
  INSTALLED_APP_PID_PREFIX,
  isInstalledAppPid,
  processIdFor,
} from "utils/apps/registryState";

const RESERVED_EXTENSIONS = new Set([".ini", ".lnk", ".url"]);

const createdExtensions = new Set<string>();

const addedAssociations = new Map<string, Set<string>>();

const SandboxedApp = dynamic(
  () => import("components/system/Apps/SandboxedApp")
);

export const identityFromPid = (pid: string): string | undefined => {
  if (!isInstalledAppPid(pid)) return undefined;

  const [identity] = pid
    .slice(INSTALLED_APP_PID_PREFIX.length)
    .split(PROCESS_DELIMITER);

  return isIdentity(identity) ? identity : undefined;
};

export const isRegistered = (identity: string): boolean =>
  Object.hasOwn(processDirectory, processIdFor(identity));

export const associatedExtensions = (
  manifest: AppManifest,
  grants: InstalledApp["grants"]
): string[] => {
  if (!isGranted(manifest, grants, "files.types")) return [];

  const permission = manifest.permissions.find(
    ({ key }) => key === "files.types"
  );

  return (permission?.types ?? []).filter(
    (extension) =>
      /^\.[a-z0-9]{1,10}$/.test(extension) &&
      !RESERVED_EXTENSIONS.has(extension)
  );
};

export const applyFileAssociations = (
  pid: string,
  manifest: AppManifest,
  grants: InstalledApp["grants"]
): void => {
  const added = addedAssociations.get(pid) ?? new Set<string>();

  associatedExtensions(manifest, grants).forEach((extension) => {
    if (Object.hasOwn(extensions, extension)) {
      const { process } = extensions[extension];

      if (!process.includes(pid)) {
        process.push(pid);
        added.add(extension);
      }
    } else {
      const current = getProcessByFileExtension(extension);

      if (current === pid) {
        extensions[extension] = { process: [pid] };
      } else {
        extensions[extension] = current
          ? { process: [current, pid] }
          : { process: [pid], type: `${manifest.name} File` };
      }
      createdExtensions.add(extension);
      added.add(extension);
    }
  });

  if (added.size > 0) addedAssociations.set(pid, added);
};

export const removeFileAssociations = (pid: string): void => {
  const added = addedAssociations.get(pid);

  if (!added) return;

  addedAssociations.delete(pid);
  added.forEach((extension) => {
    if (!Object.hasOwn(extensions, extension)) return;

    const { process } = extensions[extension];
    let index = process.indexOf(pid);

    while (index !== -1) {
      process.splice(index, 1);
      index = process.indexOf(pid);
    }

    if (
      createdExtensions.has(extension) &&
      ![...addedAssociations.values()].some((extensionsOfApp) =>
        extensionsOfApp.has(extension)
      )
    ) {
      createdExtensions.delete(extension);
      delete extensions[extension];
    }
  });
};

const appEntry = (
  title: string,
  icon: string | undefined,
  { defaultSize, lockAspectRatio, singleton }: AppWindowOptions = {},
  readsAutonomi = false
): Process => ({
  autoSizing: true,
  backgroundColor: "#000",
  Component: SandboxedApp,
  icon: icon || UNKNOWN_ICON_PATH,
  preferProcessIcon: true,
  title,
  ...(defaultSize && { defaultSize }),
  ...(lockAspectRatio !== undefined && { lockAspectRatio }),
  ...(readsAutonomi && { opensAutonomiAddress: true }),
  ...(singleton !== undefined && { singleton }),
});

export const registerInstalledApp = (
  app: InstalledApp,
  iconUrl?: string
): string => {
  const { grants, identity, manifest } = app;
  const pid = processIdFor(identity);

  processDirectory[pid] = appEntry(
    manifest.name,
    iconUrl,
    manifest.window,
    isGranted(manifest, grants, "autonomi.read")
  );
  removeFileAssociations(pid);
  applyFileAssociations(pid, manifest, grants);

  return pid;
};

export const registerBuiltInApp = ({ entry, window }: BuiltInApp): string => {
  const pid = processIdFor(entry.id);

  processDirectory[pid] = appEntry(
    entry.name,
    entry.icon,
    window,
    entry.manifest.permissions.some(({ key }) => key === "autonomi.read")
  );
  removeFileAssociations(pid);

  return pid;
};

export const unregisterInstalledApp = (identity: string): void => {
  const pid = processIdFor(identity);

  removeFileAssociations(pid);
  delete processDirectory[pid];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const catalogWindowOptions = (
  window: unknown
): AppWindowOptions | undefined => {
  if (window === undefined) return undefined;

  const validation = validateManifest({
    entry: "index.html",
    id: "window-options",
    name: "Window options",
    permissions: [],
    publisher: "Catalog",
    sdk: MANIFEST_SDK_VERSION,
    version: "1",
    window,
  });

  return validation.ok ? validation.manifest.window : undefined;
};

export const builtInAppsFrom = (catalog: unknown): BuiltInApp[] => {
  const windows = new Map<string, unknown>();

  if (Array.isArray(catalog)) {
    catalog.forEach((value) => {
      if (
        isRecord(value) &&
        typeof value.id === "string" &&
        !windows.has(value.id)
      ) {
        windows.set(value.id, value.window);
      }
    });
  }

  return parseCatalog(catalog)
    .filter(({ shipped }) => shipped !== false)
    .map((entry) => {
      const window = catalogWindowOptions(windows.get(entry.id));

      return window ? { entry, window } : { entry };
    });
};
