import { basename } from "path";
import { useEffect, useRef, useState } from "react";
import {
  getBootstrapText,
  grantedFoldersFor,
  launchInfoFor,
  launchUploadsFor,
  toLaunchFile,
} from "components/system/Apps/SandboxedApp/functions";
import {
  installBuiltInApp,
  launchPlan,
  LAZY_INSTALL_ERROR_NAME,
} from "components/system/Apps/SandboxedApp/lazyInstall";
import { useFileSystemActions } from "contexts/fileSystem";
import { getAppStorage } from "utils/apps/appStorage";
import { AUTOTUBE_PACK_ID } from "utils/apps/autoTubeApp";
import {
  carryOverAutoTube,
  type LaunchFileSystem,
  osMigrationServices,
} from "utils/apps/autoTubeMigration";
import {
  createFileHandleTable,
  type FileHandleTable,
  isProtectedPath,
} from "utils/apps/fileHandles";
import {
  createFolderHandleTable,
  type FolderHandleTable,
} from "utils/apps/folderGrants";
import {
  getInstalledApp,
  getPackFiles,
  type InstalledApp,
} from "utils/apps/packStore";
import {
  buildCsp,
  type FrameAttributes,
  frameAttributes,
} from "utils/apps/policy";
import {
  type LaunchFile,
  type LaunchInfo,
  type UploadOutcome,
} from "utils/apps/protocol";
import { identityFromPid } from "utils/apps/registry";
import { isBuiltInApp } from "utils/apps/registryState";


export type AppLaunch = {
  app: InstalledApp;
  bootstrap: string;
  csp: string;
  file?: LaunchFile;
  files: Record<string, Blob>;
  folderHandles: FolderHandleTable;
  frame: FrameAttributes;
  handles: FileHandleTable;
  info: LaunchInfo;
  uploads: UploadOutcome[];
  url: string;
};

export type ReadFile = (path: string) => Promise<Buffer>;

export type AppLaunchState = { error?: string; launch?: AppLaunch };

export const readLaunchFile = async (
  readFile: ReadFile,
  path: string,
  handles: FileHandleTable
): Promise<LaunchFile | undefined> => {
  if (!path || isProtectedPath(path)) return undefined;

  try {
    const bytes = await readFile(path);

    return toLaunchFile(
      basename(path),
      bytes,
      handles.create(path, { writable: false })
    );
  } catch {
    return undefined;
  }
};

export type LaunchServices = {
  getInstalledApp: (identity: string) => Promise<InstalledApp | undefined>;
  installBuiltInApp: (identity: string) => Promise<InstalledApp>;
  isBuiltInApp: (identity: string) => boolean;
  migrateAutoTube?: () => Promise<unknown>;
};

const LAUNCH_SERVICES: LaunchServices = {
  getInstalledApp,
  installBuiltInApp: (identity) => installBuiltInApp(identity),
  isBuiltInApp,
};

export const ensureInstalled = async (
  identity: string,
  services: LaunchServices = LAUNCH_SERVICES
): Promise<InstalledApp> => {
  const installed = await services.getInstalledApp(identity);
  const plan = launchPlan(
    installed !== undefined,
    services.isBuiltInApp(identity)
  );

  if (plan === "missing") throw new Error("it is not installed");

  return installed ?? services.installBuiltInApp(identity);
};

export const readyForLaunch = async (
  identity: string,
  services: LaunchServices = LAUNCH_SERVICES
): Promise<InstalledApp> => {
  const app = await ensureInstalled(identity, services);

  if (identity === AUTOTUBE_PACK_ID && services.migrateAutoTube) {
    try {
      await services.migrateAutoTube();
    } catch (error) {
      console.error(
        "[AutoTube] what the OS's own AutoTube kept was not carried over",
        error
      );
    }
  }

  return app;
};

export const loadAppLaunch = async (
  identity: string,
  url: string,
  readFile: ReadFile,
  services: LaunchServices = LAUNCH_SERVICES
): Promise<AppLaunch> => {
  const app = await readyForLaunch(identity, services);
  const { grants, manifest } = app;
  const handles = createFileHandleTable(identity);
  const folderHandles = createFolderHandleTable();
  const [files, storage, bootstrap, file] = await Promise.all([
    getPackFiles(app.packHash),
    getAppStorage(identity),
    getBootstrapText(),
    readLaunchFile(readFile, url, handles),
  ]);

  if (!Object.hasOwn(files, manifest.entry)) {
    throw new Error("its pack has no entry document");
  }

  return {
    app,
    bootstrap,
    csp: buildCsp(manifest, grants),
    ...(file && { file }),
    files,
    folderHandles,
    frame: frameAttributes(manifest, grants, {
      crossOriginIsolated: window.crossOriginIsolated,
    }),
    handles,
    info: launchInfoFor(
      app,
      files,
      storage,
      grantedFoldersFor(app, folderHandles)
    ),
    uploads: launchUploadsFor(app),
    url,
  };
};

export const launchErrorMessage = (
  identity: string,
  error: unknown
): string => {
  if (error instanceof Error && error.name === LAZY_INSTALL_ERROR_NAME) {
    return `${error.message}.`;
  }

  const reason = error instanceof Error ? error.message : "an unknown error";

  return `${identity} could not be started: ${reason}.`;
};

const useAppLaunch = (id: string, url: string): AppLaunchState => {
  const { deletePath, exists, readdir, readFile, stat, updateFolder } =
    useFileSystemActions();
  const [state, setState] = useState<AppLaunchState>({});
  const fileSystemRef = useRef<LaunchFileSystem>(undefined);

  fileSystemRef.current = {
    deletePath,
    exists,
    readdir,
    readFile,
    stat,
    updateFolder,
  };
  const initialUrl = useRef(url);

  useEffect(() => {
    const identity = identityFromPid(id);
    let active = true;

    if (identity) {
      loadAppLaunch(identity, initialUrl.current, readFile, {
        ...LAUNCH_SERVICES,
        migrateAutoTube: async () =>
          fileSystemRef.current &&
          carryOverAutoTube(osMigrationServices(fileSystemRef.current)),
      })
        .then((launch) => {
          if (active) setState({ launch });
        })
        .catch((error: unknown) => {
          if (active) setState({ error: launchErrorMessage(identity, error) });
        });
    } else {
      setState({ error: `${id} is not an installed app.` });
    }

    return () => {
      active = false;
    };
  }, [id, readFile]);

  return state;
};

export default useAppLaunch;
