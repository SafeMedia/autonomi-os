import { basename, dirname } from "path";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import {
  cleanText,
  FILE_MAX_BYTES,
  formatSize,
  readNothing,
  statOrNone as statOrNoneOf,
  toArrayBuffer,
  toBytes,
} from "utils/apps/bridgeData";
import { type FileHandleTable, isUnderFolder } from "utils/apps/fileHandles";
import {
  FOLDER_GRANT_LIMIT_ERROR_NAME,
  FOLDER_LIST_MAX_ENTRIES,
  type FolderHandleTable,
  isGrantableFolder,
  MAX_FOLDER_GRANTS,
  pathInFolder,
  relativeToFolder,
} from "utils/apps/folderGrants";
import {
  bridgeError,
  type BridgeMethod,
  type FolderEntry,
  type FolderFileHandleResult,
  type FolderListResult,
  type FolderPlace,
  type FolderReadResult,
  type GrantedFolder,
} from "utils/apps/protocol";


type FolderFileStats = {
  isDirectory: boolean;
  modified: number;
  size: number;
};

export type FolderFileSystem = {
  deletePath: (path: string) => Promise<boolean>;
  mkdirRecursive: (path: string) => Promise<void>;
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Uint8Array>;
  stat: (path: string) => Promise<FolderFileStats>;
  updateFolder?: (
    folder: string,
    newFile?: string,
    oldFile?: string
  ) => unknown;
  writeFile: (
    path: string,
    data: Uint8Array,
    overwrite: boolean
  ) => Promise<boolean>;
};

export type FolderServices = {
  grant: (folder: string) => Promise<void>;
  granted: () => Promise<string[]>;
  isMounted: (path: string) => boolean;
};

export type FolderBridgeOptions = {
  appName: string;
  fileSystem: () => { files: FolderFileSystem; handles: FileHandleTable };
  folderHandles?: FolderHandleTable;
  pickFolder: (options: FilePickerOptions) => Promise<null | string[]>;
  recordWrite?: (path: string) => Promise<void>;
  requireActivation: (method: BridgeMethod) => Promise<void>;
  services?: FolderServices;
  suggested?: string;
};

export type FolderOutcome = { result?: unknown; transfer?: Transferable[] };

export type FolderBridge = {
  handlers: Partial<
    Record<
      BridgeMethod,
      (params: unknown) => FolderOutcome | Promise<FolderOutcome>
    >
  >;
  locate: (params: unknown) => Promise<{ folder: string; path: string }>;
  placeOf: (path: string) => Promise<FolderPlace | undefined>;
  requireGranted: (folder: string) => Promise<void>;
};

const REASON_MAX_LENGTH = 200;
const LIST_STAT_BATCH = 64;

// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const reasonOf = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;

  const line = cleanText(value).replace(/\s+/g, " ").trim();

  return line
    ? line.length > REASON_MAX_LENGTH
      ? `${line.slice(0, REASON_MAX_LENGTH - 1)}…`
      : line
    : undefined;
};

const outsideError = (): Error =>
  bridgeError(
    "denied",
    "that path is outside the folder, or not one an app may use"
  );

const notFound = (path: string): Error =>
  bridgeError("not-found", `${basename(path)} does not exist`);

const statOrNone = (
  files: FolderFileSystem,
  path: string
): Promise<FolderFileStats | undefined> =>
  statOrNoneOf((at) => files.stat(at), path);

const entryOf = (name: string, stats: FolderFileStats): FolderEntry => ({
  kind: stats.isDirectory ? "folder" : "file",
  mtimeMs: stats.modified,
  name,
  size: stats.isDirectory ? 0 : stats.size,
});

export const createFolderBridge = ({
  appName,
  fileSystem,
  folderHandles,
  pickFolder,
  recordWrite,
  requireActivation,
  services,
  suggested,
}: FolderBridgeOptions): FolderBridge => {
  const folders = (): {
    handles: FolderHandleTable;
    services: FolderServices;
  } => {
    if (!folderHandles || !services) {
      throw bridgeError("unsupported", "folders are not available to this app");
    }

    return { handles: folderHandles, services };
  };

  const grantedNow = async (): Promise<string[]> => {
    const { services: folderServices } = folders();

    return (await folderServices.granted()).filter(
      (folder) => isGrantableFolder(folder) && !folderServices.isMounted(folder)
    );
  };

  const requireGranted = async (folder: string): Promise<void> => {
    const granted = await grantedNow();

    if (!granted.includes(folder)) {
      folders().handles.keepOnly(granted);
      throw bridgeError(
        "denied",
        "that folder is no longer given to the app (the App Store forgets or changes it)"
      );
    }
  };

  const locate = async (
    params: unknown,
    needsPath: boolean
  ): Promise<{ folder: string; path: string }> => {
    const { handles, services: folderServices } = folders();
    const { handle, path: relative } = isRecord(params)
      ? params
      : { handle: undefined, path: undefined };
    const folder = handles.resolve(handle);

    if (!folder) {
      throw bridgeError("not-found", "that folder handle is not known");
    }
    if (relative !== undefined && typeof relative !== "string") {
      throw bridgeError("bad-request", "path must be text");
    }
    if (needsPath && !relative) {
      throw bridgeError(
        "bad-request",
        "path must name a file or folder in the folder"
      );
    }

    await requireGranted(folder);

    const path = pathInFolder(folder, relative);

    if (!path || folderServices.isMounted(path)) throw outsideError();

    return { folder, path };
  };

  const placeOf = async (path: string): Promise<FolderPlace | undefined> => {
    if (!folderHandles || !services) return undefined;

    for (const folder of await grantedNow()) {
      const relative = isUnderFolder(path, folder)
        ? relativeToFolder(folder, path)
        : undefined;

      if (
        relative &&
        pathInFolder(folder, relative) === path &&
        !services.isMounted(path)
      ) {
        return { folder, path: relative };
      }
    }

    return undefined;
  };

  return {
    handlers: {
      "folder.create": async (params) => {
        const { files } = fileSystem();
        const { path } = await locate(params, true);
        const existing = await statOrNone(files, path);

        if (existing) {
          if (!existing.isDirectory) {
            throw bridgeError(
              "bad-request",
              `${basename(path)} is a file, not a folder`
            );
          }

          return { result: { created: false } };
        }

        try {
          await files.mkdirRecursive(path);
        } catch {
          throw bridgeError(
            "internal",
            `${basename(path)} could not be created`
          );
        }

        files.updateFolder?.(dirname(path), basename(path));

        return { result: { created: true } };
      },
      "folder.delete": async (params) => {
        const { files } = fileSystem();
        const { path } = await locate(params, true);
        const stats = await statOrNone(files, path);

        if (!stats) throw notFound(path);
        if (stats.isDirectory && (await files.readdir(path)).length > 0) {
          throw bridgeError(
            "denied",
            `${basename(path)} is a folder with something in it: only a file or an empty folder can be deleted`
          );
        }

        let deleted = false;

        try {
          deleted = await files.deletePath(path);
        } catch {
          deleted = false;
        }

        if (!deleted) {
          throw bridgeError(
            "internal",
            `${basename(path)} could not be deleted`
          );
        }

        files.updateFolder?.(dirname(path), "", basename(path));

        return { result: { deleted: true } };
      },
      "folder.fileHandle": async (params) => {
        const { files, handles } = fileSystem();
        const { folder, path } = await locate(params, true);
        const stats = await statOrNone(files, path);

        if (!stats) throw notFound(path);
        if (stats.isDirectory) {
          throw bridgeError("bad-request", `${basename(path)} is a folder`);
        }

        const result: FolderFileHandleResult = {
          handle: handles.create(path, { folder, writable: true }),
          name: basename(path),
        };

        return { result };
      },
      "folder.granted": async () => {
        const { handles } = folders();
        const granted = await grantedNow();

        handles.keepOnly(granted);

        const result: GrantedFolder[] = granted.map((folder) => ({
          folder,
          handle: handles.handleFor(folder),
        }));

        return { result };
      },
      "folder.list": async (params) => {
        const { files } = fileSystem();
        const { services: folderServices } = folders();
        const { folder, path } = await locate(params, false);
        const stats = await statOrNone(files, path);

        if (!stats) throw notFound(path);
        if (!stats.isDirectory) {
          throw bridgeError("bad-request", `${basename(path)} is a file`);
        }

        let names: string[];

        try {
          names = await files.readdir(path);
        } catch {
          throw bridgeError("not-found", `${basename(path)} could not be read`);
        }

        const base = relativeToFolder(folder, path);
        const listed = names
          .filter((name) => {
            if (typeof name !== "string") return false;

            const child = pathInFolder(folder, base ? `${base}/${name}` : name);

            return (
              child !== undefined &&
              dirname(child) === path &&
              !folderServices.isMounted(child)
            );
          })
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
          .slice(0, FOLDER_LIST_MAX_ENTRIES);
        const result: FolderListResult = [];

        for (let start = 0; start < listed.length; start += LIST_STAT_BATCH) {
          // eslint-disable-next-line no-await-in-loop
          const batch = await Promise.all(
            listed.slice(start, start + LIST_STAT_BATCH).map(async (name) => {
              const entry = await statOrNone(files, `${path}/${name}`);

              return entry ? entryOf(name, entry) : undefined;
            })
          );

          batch.forEach((entry) => {
            if (entry) result.push(entry);
          });
        }

        return { result };
      },
      "folder.read": async (params) => {
        const { files } = fileSystem();
        const { path } = await locate(params, true);
        const stats = await statOrNone(files, path);

        if (!stats) throw notFound(path);
        if (stats.isDirectory) {
          throw bridgeError("bad-request", `${basename(path)} is a folder`);
        }
        if (stats.size > FILE_MAX_BYTES) {
          throw bridgeError(
            "quota",
            `files over ${formatSize(FILE_MAX_BYTES)} cannot be read`
          );
        }

        let bytes: Uint8Array;

        try {
          bytes = await files.readFile(path);
        } catch {
          throw bridgeError("not-found", `${basename(path)} could not be read`);
        }

        if (readNothing(bytes, stats)) {
          throw bridgeError("not-found", `${basename(path)} could not be read`);
        }

        const buffer = toArrayBuffer(bytes);
        const result: FolderReadResult = {
          bytes: buffer,
          mtimeMs: stats.modified,
          size: bytes.byteLength,
        };

        return { result, transfer: [buffer] };
      },
      "folder.stat": async (params) => {
        const { files } = fileSystem();
        const { path } = await locate(params, false);
        const stats = await statOrNone(files, path);

        if (!stats) throw notFound(path);

        return { result: entryOf(basename(path), stats) };
      },
      "folder.write": async (params) => {
        const { files } = fileSystem();
        const { path } = await locate(params, true);
        const overwrite = isRecord(params) ? params.overwrite : undefined;

        if (overwrite !== undefined && typeof overwrite !== "boolean") {
          throw bridgeError("bad-request", "overwrite must be true or false");
        }

        const data = isRecord(params) ? await toBytes(params.bytes) : undefined;

        if (!data) {
          throw bridgeError("bad-request", "bytes must be binary data");
        }
        if (data.byteLength > FILE_MAX_BYTES) {
          throw bridgeError(
            "quota",
            `files over ${formatSize(FILE_MAX_BYTES)} cannot be written`
          );
        }

        const parent = await statOrNone(files, dirname(path));

        if (!parent?.isDirectory) {
          throw bridgeError(
            "not-found",
            `the folder ${basename(dirname(path))} does not exist`
          );
        }

        const existing = await statOrNone(files, path);

        if (existing?.isDirectory) {
          throw bridgeError("bad-request", `${basename(path)} is a folder`);
        }
        if (existing && overwrite === false) {
          return { result: { written: false } };
        }

        await recordWrite?.(path);

        let written = false;

        try {
          written = await files.writeFile(path, data, overwrite !== false);
        } catch {
          written = false;
        }

        if (!written && overwrite === false) {
          return { result: { written: false } };
        }
        if (!written) {
          throw bridgeError(
            "internal",
            `${basename(path)} could not be written`
          );
        }

        files.updateFolder?.(dirname(path), basename(path));

        return { result: { written: true } };
      },
      "pick.folder": async (params) => {
        await requireActivation("pick.folder");

        const { handles, services: folderServices } = folders();
        const { files } = fileSystem();
        const asked = isRecord(params) ? params : {};
        const start = [asked.suggested, suggested].find(
          (folder): folder is string =>
            isGrantableFolder(folder) && !folderServices.isMounted(folder)
        );
        const reason = reasonOf(asked.reason);
        const [chosen] =
          (await pickFolder({
            defaultName: appName,
            ...(start && { directory: start }),
            mode: "folder",
            ...(reason && { reason: `${appName} says: ${reason}` }),
            title: `${appName} wants a folder`,
          })) ?? [];

        if (!chosen) return { result: CANCELLED };

        if (!isGrantableFolder(chosen) || folderServices.isMounted(chosen)) {
          throw bridgeError("denied", "that folder cannot be given to an app");
        }
        if (!(await statOrNone(files, chosen))?.isDirectory) {
          throw bridgeError("not-found", `${basename(chosen)} does not exist`);
        }

        const granted = await folderServices.granted();

        if (!granted.includes(chosen)) {
          if (granted.length >= MAX_FOLDER_GRANTS) {
            throw bridgeError(
              "quota",
              `an app may keep ${MAX_FOLDER_GRANTS} folders at most: forget one in the App Store first`
            );
          }

          try {
            await folderServices.grant(chosen);
          } catch (error) {
            throw error instanceof Error &&
              error.name === FOLDER_GRANT_LIMIT_ERROR_NAME
              ? bridgeError(
                  "quota",
                  `an app may keep ${MAX_FOLDER_GRANTS} folders at most: forget one in the App Store first`
                )
              : bridgeError("internal", "the folder could not be kept");
          }
        }

        const result: GrantedFolder = {
          folder: chosen,
          handle: handles.handleFor(chosen),
        };

        return { result };
      },
    },
    locate: (params) => locate(params, false),
    placeOf,
    requireGranted,
  };
};
