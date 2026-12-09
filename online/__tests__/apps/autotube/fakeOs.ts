import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { TextDecoder, TextEncoder } from "util";
import {
  type AutonomiFile,
  type AutonomiFrame,
  type AutonomiHead,
  type AutonomiOptions,
  type FileDownloaded,
  type FileUploaded,
  type LaunchFile,
  type Os,
  type OsDefaultCatalog,
  type OsEventMap,
  type OsFolder,
  type OsLink,
  type OsMedia,
  type OsWindow,
  type PickedFile,
  type UploadOutcome,
} from "apps/autotube/os";
import {
  createFolderBridge,
  type FolderFileSystem,
} from "utils/apps/bridgeFolders";
import { readForApp, statForApp } from "utils/apps/bridgeHost";
import { createFileHandleTable } from "utils/apps/fileHandles";
import { createFolderHandleTable } from "utils/apps/folderGrants";
import { type BridgeMethod, isBridgeError } from "utils/apps/protocol";


export const shippedVideosText = (): string => {
  const moved = join(
    process.cwd(),
    "public/catalogs/autotube/free-videos.json"
  );

  return readFileSync(
    existsSync(moved)
      ? moved
      : join(process.cwd(), "public/Users/Public/Videos/AutoTube.json"),
    "utf8"
  );
};

// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { TextDecoder, TextEncoder });

if (typeof Blob.prototype.arrayBuffer !== "function") {
  Object.assign(Blob.prototype, {
    arrayBuffer(this: Blob): Promise<ArrayBuffer> {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.addEventListener("load", () =>
          resolve(reader.result as ArrayBuffer)
        );
        reader.addEventListener("error", () =>
          reject(reader.error ?? new Error("The Blob could not be read"))
        );
        // eslint-disable-next-line unicorn/prefer-blob-reading-methods
        reader.readAsArrayBuffer(this);
      });
    },
  });
}

type FakeFile = {
  bytes: Uint8Array;
  folder?: string;
  inFolder?: string;
  modified: number;
  name: string;
  writable: boolean;
};

export const FOLDER = "/Users/Public/Videos";
export const DOCUMENTS = "/Users/Public/Documents";

export type FolderStore = {
  dirs: Set<string>;
  files: Map<string, { bytes: Uint8Array; modified: number }>;
  sizes: Map<string, number>;
};

type Handler = (event: unknown) => unknown;

export type FakeOs = {
  acked: string[];
  addFile: (
    name: string,
    contents: string | Uint8Array,
    options?: { writable?: boolean }
  ) => LaunchFile;
  addFolderFile: (
    path: string,
    contents: string | Uint8Array,
    folder?: string
  ) => void;
  antFile: jest.Mock<Uint8Array, [unknown]>;
  appData: Map<string, Uint8Array>;
  autonomi: {
    download: jest.Mock<
      Promise<AutonomiFile>,
      Parameters<Os["autonomi"]["download"]>
    >;
    downloadFiles?: jest.Mock<
      Promise<{ files: FileDownloaded[] }>,
      Parameters<NonNullable<Os["autonomi"]["downloadFiles"]>>
    >;
    frame: jest.Mock<
      Promise<AutonomiFrame>,
      Parameters<Os["autonomi"]["frame"]>
    >;
    head: jest.Mock<Promise<AutonomiHead>, Parameters<Os["autonomi"]["head"]>>;
    pointer: {
      resolve: jest.Mock<
        Promise<{ address: string }>,
        [string, AutonomiOptions | undefined]
      >;
    };
    upload: jest.Mock<
      Promise<{ address: string; known?: true; size: number }>,
      Parameters<Os["autonomi"]["upload"]>
    >;
    uploadFiles?: jest.Mock<
      Promise<{ files: FileUploaded[] }>,
      Parameters<NonNullable<Os["autonomi"]["uploadFiles"]>>
    >;
  };
  changeDefaults: (
    change: (current: OsDefaultCatalog[]) => OsDefaultCatalog[]
  ) => void;
  confirmAnswer: boolean;
  copied: string[];
  defaults?: OsDefaultCatalog[];
  downloadAnswer: boolean;
  downloads: { bytes: Uint8Array; name: string; type: string }[];
  edited: string[];
  editOffered: boolean;
  emit: <Type extends keyof OsEventMap>(
    type: Type,
    event: OsEventMap[Type]
  ) => void;
  failNext: Map<string, Error>;
  files: Map<string, FakeFile>;
  folder: OsFolder;
  folderAt: (folder: string) => FolderStore;
  folderDirs: Set<string>;
  folderFiles: Map<string, { bytes: Uint8Array; modified: number }>;
  folderSizes: Map<string, number>;
  folderText: (path: string, folder?: string) => string;
  forgetFolders: () => void;
  fullscreenAnswer: boolean;
  grantFolder: (folder?: string) => void;
  grants: Record<string, unknown>;
  links: string[];
  media: {
    open: jest.Mock<Promise<OsMedia>, [string, AutonomiOptions | undefined]>;
  };
  outcomes: UploadOutcome[];
  pickedInFolder: (path: string, folder?: string) => PickedFile;
  pickFolderAnswer: "folder" | null;
  picks: (null | PickedFile)[];
  pointersOffered: boolean;
  replaceAnswer: boolean;
  requests: { method: string; params: unknown }[];
  saveAs: (null | string)[];
  share: {
    link: jest.Mock<Promise<{ url: string }>, [OsLink]>;
    open: jest.Mock<Promise<{ url: string }>, [OsLink]>;
  };
  shareOffered: boolean;
  textOf: (handle: string) => string;
};

export const osError = (
  code: string,
  message = `The request was refused (${code})`,
  size?: number
): Error =>
  Object.assign(new Error(message), {
    code,
    ...(size !== undefined && { size }),
  });

const bytesOf = (contents: string | Uint8Array): Uint8Array =>
  new Uint8Array(
    typeof contents === "string" ? new TextEncoder().encode(contents) : contents
  );

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const bufferOf = (params: unknown): Uint8Array =>
  isRecord(params) && params.bytes instanceof ArrayBuffer
    ? new Uint8Array(new Uint8Array(params.bytes))
    : new Uint8Array();

const parentOf = (path: string): string =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

const fsError = (code: string, path: string): Error =>
  Object.assign(new Error(`${code}: ${path}`), { code });

const asOsError = (error: unknown): Error =>
  isBridgeError(error)
    ? osError(error.bridgeCode, error.message)
    : error instanceof Error
      ? error
      : new Error(String(error));

const asOs = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    throw asOsError(error);
  }
};

const linkUrlOf = (link: OsLink): { url: string } => ({
  url: `?${new URLSearchParams({
    app: "autotube",
    ...Object.fromEntries(
      Object.entries(link).map(([name, value]) => [
        name === "start" ? "t" : name,
        String(value),
      ])
    ),
  }).toString()}`,
});

export const installFakeOs = (): FakeOs => {
  const handlers = new Map<string, Set<Handler>>();
  const waiting: { event: unknown; type: string }[] = [];
  let nextHandle = 1;
  let clock = Date.UTC(2026, 9, 25);

  const fake = {
    acked: [] as string[],
    antFile: jest.fn((params: unknown) =>
      new TextEncoder().encode(`ant ${JSON.stringify(params)}`)
    ),
    appData: new Map<string, Uint8Array>(),
    autonomi: {
      download: jest.fn(() =>
        Promise.reject(osError("unreachable", "No network in tests"))
      ),
      frame: jest.fn(() =>
        Promise.reject(osError("unreachable", "No network in tests"))
      ),
      head: jest.fn(() =>
        Promise.reject(osError("unreachable", "No network in tests"))
      ),
      pointer: {
        resolve: jest.fn(() =>
          Promise.reject(
            osError(
              "not-found",
              "no pointer is on the Autonomi network at that address"
            )
          )
        ),
      },
      upload: jest.fn(() =>
        Promise.reject(osError("unreachable", "No network in tests"))
      ),
    },
    confirmAnswer: true,
    copied: [] as string[],
    downloadAnswer: true,
    downloads: [] as { bytes: Uint8Array; name: string; type: string }[],
    edited: [] as string[],
    editOffered: true,
    failNext: new Map<string, Error>(),
    files: new Map<string, FakeFile>(),
    folderDirs: new Set<string>(),
    folderFiles: new Map<string, { bytes: Uint8Array; modified: number }>(),
    folderSizes: new Map<string, number>(),
    fullscreenAnswer: true,
    grants: {} as Record<string, unknown>,
    links: [] as string[],
    media: {
      open: jest.fn(() =>
        Promise.reject(osError("unsupported", "media.open is not available"))
      ),
    },
    outcomes: [] as UploadOutcome[],
    pickFolderAnswer: "folder" as "folder" | null,
    picks: [] as (null | PickedFile)[],
    pointersOffered: false,
    replaceAnswer: true,
    requests: [] as { method: string; params: unknown }[],
    saveAs: [] as (null | string)[],
    share: {
      link: jest.fn((link: OsLink) => Promise.resolve(linkUrlOf(link))),
      open: jest.fn((link: OsLink) => Promise.resolve(linkUrlOf(link))),
    },
    shareOffered: false,
  } as unknown as FakeOs;

  const newHandle = (file: Omit<FakeFile, "modified">): string => {
    const handle = `handle-${nextHandle}`;

    nextHandle += 1;
    clock += 1000;
    fake.files.set(handle, { ...file, modified: clock });

    return handle;
  };

  fake.addFile = (name, contents, { writable = false } = {}) => {
    const bytes = bytesOf(contents);
    const handle = newHandle({ bytes, name, writable });

    return { bytes: new Uint8Array(bytes).buffer, handle, name };
  };
  const stores = new Map<string, FolderStore>([
    [
      FOLDER,
      {
        dirs: fake.folderDirs,
        files: fake.folderFiles,
        sizes: fake.folderSizes,
      },
    ],
  ]);

  fake.folderAt = (folder) => {
    const known = stores.get(folder);

    if (known) return known;

    const made: FolderStore = {
      dirs: new Set(),
      files: new Map(),
      sizes: new Map(),
    };

    stores.set(folder, made);

    return made;
  };
  fake.textOf = (handle) => {
    const file = fake.files.get(handle);

    return new TextDecoder().decode(
      file?.inFolder === undefined
        ? file?.bytes
        : fake.folderAt(file.folder ?? FOLDER).files.get(file.inFolder)?.bytes
    );
  };
  fake.folderText = (path, folder = FOLDER) =>
    new TextDecoder().decode(fake.folderAt(folder).files.get(path)?.bytes);
  fake.addFolderFile = (path, contents, folder = FOLDER) => {
    clock += 1000;
    fake
      .folderAt(folder)
      .files.set(path, { bytes: bytesOf(contents), modified: clock });
  };

  const locate = (
    path: string
  ): { relative: string; store: FolderStore } | undefined => {
    for (const [folder, store] of stores) {
      if (path === folder) return { relative: "", store };
      if (path.startsWith(`${folder}/`)) {
        return { relative: path.slice(folder.length + 1), store };
      }
    }

    return undefined;
  };
  const isFolderAt = (store: FolderStore, relative: string): boolean =>
    relative === "" ||
    store.dirs.has(relative) ||
    [...store.dirs, ...store.files.keys()].some((path) =>
      path.startsWith(`${relative}/`)
    );
  const osFiles: FolderFileSystem = {
    deletePath: (path) => {
      const found = locate(path);

      return Promise.resolve(
        Boolean(found) &&
          ((found?.store.files.delete(found.relative) ?? false) ||
            (found?.store.dirs.delete(found.relative) ?? false))
      );
    },
    mkdirRecursive: (path) => {
      const found = locate(path);
      const names = found?.relative ? found.relative.split("/") : [];

      names.forEach((_name, index) => {
        found?.store.dirs.add(names.slice(0, index + 1).join("/"));
      });

      return Promise.resolve();
    },
    readdir: (path) => {
      const found = locate(path);

      if (!found || !isFolderAt(found.store, found.relative)) {
        return Promise.reject(fsError("ENOENT", path));
      }

      const prefix = found.relative ? `${found.relative}/` : "";
      const names = new Set<string>();

      [...found.store.dirs, ...found.store.files.keys()].forEach((child) => {
        if (child.startsWith(prefix) && child.length > prefix.length) {
          names.add(child.slice(prefix.length).split("/")[0]);
        }
      });

      return Promise.resolve([...names]);
    },
    readFile: (path) => {
      const found = locate(path);

      if (found && isFolderAt(found.store, found.relative)) {
        return Promise.reject(fsError("EISDIR", path));
      }

      const file = found?.store.files.get(found.relative);

      return Promise.resolve(new Uint8Array(file?.bytes ?? []));
    },
    stat: (path) => {
      const found = locate(path);
      const file = found?.store.files.get(found.relative);

      if (found && isFolderAt(found.store, found.relative)) {
        return Promise.resolve({ isDirectory: true, modified: 1, size: 0 });
      }

      return Promise.resolve(
        file
          ? {
              isDirectory: false,
              modified: file.modified,
              size: found?.store.sizes.get(found.relative) ?? file.bytes.length,
            }
          : { isDirectory: false, modified: 0, size: -1 }
      );
    },
    writeFile: (path, data, overwrite) => {
      const found = locate(path);

      if (!found || !isFolderAt(found.store, parentOf(found.relative))) {
        return Promise.reject(fsError("ENOENT", path));
      }
      if (isFolderAt(found.store, found.relative)) {
        return Promise.reject(fsError("EISDIR", path));
      }
      if (found.store.files.has(found.relative) && !overwrite) {
        return Promise.reject(fsError("EEXIST", path));
      }

      clock += 1000;
      found.store.files.set(found.relative, {
        bytes: new Uint8Array(data),
        modified: clock,
      });

      return Promise.resolve(true);
    },
  };
  const fileHandles = createFileHandleTable("autotube");
  const folderHandles = createFolderHandleTable();
  const grantedNow = (): string[] =>
    ((fake.grants.folders as OsFolder[] | undefined) ?? []).map(
      ({ folder }) => folder
    );
  const folderBridge = createFolderBridge({
    appName: "AutoTube",
    fileSystem: () => ({ files: osFiles, handles: fileHandles }),
    folderHandles,
    // eslint-disable-next-line unicorn/no-null
    pickFolder: () => Promise.resolve(null),
    requireActivation: () => Promise.resolve(),
    services: {
      grant: () => Promise.resolve(),
      granted: () => Promise.resolve(grantedNow()),
      isMounted: () => false,
    },
  });
  const pathOf = (relative: string, folder = FOLDER): string =>
    `${folder}/${relative}`;

  const makeFolder = (folder: string): OsFolder => {
    const handle = folderHandles.handleFor(folder);
    const folderRequest = <T>(
      method: string,
      logged: Record<string, unknown>,
      params: Record<string, unknown>
    ): Promise<T> => {
      fake.requests.push({ method: `folder.${method}`, params: logged });

      const failure = fake.failNext.get(`folder.${method}`);

      if (failure) {
        fake.failNext.delete(`folder.${method}`);

        return Promise.reject(failure);
      }

      const answer = folderBridge.handlers[`folder.${method}` as BridgeMethod];

      return asOs(async () => {
        if (!answer) throw osError("unsupported", `folder.${method}`);

        return (await answer({ handle, ...params })).result as T;
      });
    };

    return {
      create: (path) => folderRequest("create", { path }, { path }),
      delete: (path) => folderRequest("delete", { path }, { path }),
      fileHandle: async (path) => {
        const made = await folderRequest<{ handle: string; name: string }>(
          "fileHandle",
          { path },
          { path }
        );

        fake.files.set(made.handle, {
          bytes: new Uint8Array(),
          folder,
          inFolder: path,
          modified: 0,
          name: made.name,
          writable: true,
        });

        return made;
      },
      folder,
      handle,
      list: (path = "") => folderRequest("list", { path }, { path }),
      read: (path) => folderRequest("read", { path }, { path }),
      stat: (path = "") => folderRequest("stat", { path }, { path }),
      write: (path, bytes, options) =>
        folderRequest(
          "write",
          { options, path },
          {
            bytes,
            path,
            ...(options?.overwrite !== undefined && {
              overwrite: options.overwrite,
            }),
          }
        ),
    };
  };

  fake.folder = makeFolder(FOLDER);
  fake.grantFolder = (folder = FOLDER) => {
    if (!locate(folder)) fake.folderAt(folder);
    fake.folder = makeFolder(folder);
    fake.grants = { ...fake.grants, folders: [fake.folder] };
  };
  fake.pickedInFolder = (path, folder = FOLDER) => {
    const found = locate(pathOf(path, folder));
    const bytes = new Uint8Array(
      found?.store.files.get(found.relative)?.bytes ?? []
    );
    const name = path.slice(path.lastIndexOf("/") + 1);

    return {
      bytes: new Uint8Array(bytes).buffer,
      handle: newHandle({ bytes, name, writable: false }),
      inFolder: { folder, path },
      name,
    };
  };
  fake.forgetFolders = () => {
    fake.grants = { ...fake.grants, folders: [] };
  };

  const fileOf = (params: unknown): [string, FakeFile] => {
    const handle = isRecord(params) ? String(params.handle) : "";
    const file = fake.files.get(handle);

    if (!file) throw osError("not-found", "that file handle is not known");

    return [handle, file];
  };

  const answers: Record<string, (params: unknown) => unknown> = {
    "autonomi.antFile": (params) => new Uint8Array(fake.antFile(params)).buffer,
    "clipboard.write": (params) => {
      fake.copied.push(isRecord(params) ? String(params.text) : "");
    },
    "dialog.confirm": () => fake.confirmAnswer,
    "download.save": (params) => {
      if (fake.downloadAnswer && isRecord(params)) {
        fake.downloads.push({
          bytes: bufferOf(params),
          name: String(params.name),
          type: String(params.type),
        });
      }

      return fake.downloadAnswer;
    },
    "fs.create": (params) => {
      const path = isRecord(params) ? String(params.path) : "";

      fake.appData.set(path, bufferOf(params));

      return {
        handle: newHandle({
          bytes: bufferOf(params),
          name: path,
          writable: true,
        }),
      };
    },
    "fs.read": (params) => {
      const [, { bytes, folder = FOLDER, inFolder }] = fileOf(params);

      if (inFolder === undefined) return new Uint8Array(bytes).buffer;

      return asOs(async () => {
        await folderBridge.requireGranted(folder);

        return new Uint8Array(
          await readForApp(osFiles, pathOf(inFolder, folder))
        ).buffer;
      });
    },
    "fs.stat": (params) => {
      const [, { bytes, folder = FOLDER, inFolder, modified, name }] =
        fileOf(params);

      if (inFolder === undefined) {
        return { modified, name, size: bytes.length };
      }

      return asOs(async () => {
        await folderBridge.requireGranted(folder);

        const stats = await statForApp(osFiles, pathOf(inFolder, folder));

        return { modified: stats.modified, name, size: stats.size };
      });
    },
    "fs.write": (params) => {
      const [handle, file] = fileOf(params);
      const { folder = FOLDER, inFolder } = file;

      if (inFolder !== undefined) {
        return asOs(async () => {
          await folderBridge.requireGranted(folder);
          await osFiles.writeFile(
            pathOf(inFolder, folder),
            bufferOf(params),
            true
          );

          return { ok: true };
        });
      }

      if (!file.writable && !fake.replaceAnswer) {
        throw osError("denied", "the user kept the file as it was");
      }

      clock += 1000;
      fake.files.set(handle, {
        ...file,
        bytes: bufferOf(params),
        modified: clock,
        writable: true,
      });

      return { ok: true };
    },
    // eslint-disable-next-line unicorn/no-null
    "pick.open": () => fake.picks.shift() ?? null,
    "pick.save": (params) => {
      const given = isRecord(params) ? String(params.name) : "";
      const name = fake.saveAs.length > 0 ? fake.saveAs.shift() : given;

      // eslint-disable-next-line unicorn/no-null
      if (name === null || name === undefined) return null;

      return {
        handle: newHandle({ bytes: bufferOf(params), name, writable: true }),
        name,
      };
    },
    "shell.open": (params) => {
      fake.links.push(isRecord(params) ? String(params.url) : "");

      return true;
    },
    "window.setFullscreen": (params) =>
      fake.fullscreenAnswer && isRecord(params) && params.on === true,
  };

  const request = (method: string, params?: unknown): Promise<unknown> => {
    fake.requests.push({ method, params });

    const failure = fake.failNext.get(method);

    if (failure) {
      fake.failNext.delete(method);

      return Promise.reject(failure);
    }

    const answer = answers[method];

    if (!answer) {
      return Promise.reject(
        osError("unsupported", `${method} is not available`)
      );
    }

    try {
      return Promise.resolve(answer(params));
    } catch (error) {
      return Promise.reject(
        error instanceof Error ? error : new Error(String(error))
      );
    }
  };

  const catalogListeners = new Set<() => void>();
  const tellCatalogs = (): void =>
    catalogListeners.forEach((listener) => listener());
  const catalogRequest = (
    method: string,
    params: unknown,
    answer: () => unknown
  ): Promise<unknown> => {
    fake.requests.push({ method, params });

    const failure = fake.failNext.get(method);

    if (failure) {
      fake.failNext.delete(method);

      return Promise.reject(failure);
    }

    try {
      return Promise.resolve(answer());
    } catch (error) {
      return Promise.reject(asOsError(error));
    }
  };
  const setHidden = (id: string, hidden: boolean): Promise<unknown> =>
    catalogRequest(hidden ? "catalogs.hide" : "catalogs.show", { id }, () => {
      if (!fake.defaults?.some((listed) => listed.id === id)) {
        throw osError("not-found", `No default catalog ${id}`);
      }

      fake.defaults = fake.defaults.map((listed) =>
        listed.id === id ? { ...listed, hidden } : listed
      );
      queueMicrotask(tellCatalogs);

      return { ok: true };
    });
  const catalogs: NonNullable<Os["catalogs"]> = {
    defaults: () =>
      catalogRequest("catalogs.defaults", undefined, () =>
        (fake.defaults ?? []).map((listed) => ({ ...listed }))
      ) as Promise<OsDefaultCatalog[]>,
    edit: (handle) =>
      catalogRequest("catalogs.edit", { handle }, () => {
        const file = fake.files.get(handle);

        if (!file) throw osError("not-found", "that file handle is not known");
        if (
          file.inFolder !== undefined &&
          !fake.folderAt(file.folder ?? FOLDER).files.has(file.inFolder)
        ) {
          throw osError("not-found", `${file.name} does not exist`);
        }
        if (!/\.json$/i.test(file.name)) {
          throw osError(
            "denied",
            "only a catalog, a .json file, can be edited"
          );
        }

        fake.edited.push(handle);

        return { ok: true };
      }),
    hide: (id) => setHidden(id, true),
    onChange: (listener) => {
      catalogListeners.add(listener);

      return () => catalogListeners.delete(listener);
    },
    show: (id) => setHidden(id, false),
  };

  fake.changeDefaults = (change) => {
    fake.defaults = change(fake.defaults ?? []);
    tellCatalogs();
  };

  const deliver = (type: string, event: unknown): void =>
    handlers.get(type)?.forEach((handler) => {
      handler({ ...(event as object), type });
    });

  fake.emit = (type, event) => {
    if (handlers.get(type)?.size) {
      deliver(type, event);
    } else {
      waiting.push({ event, type });
    }
  };

  const os: Os = {
    appId: "autotube",
    autonomi: {
      ack: (requestId) => {
        fake.requests.push({ method: "autonomi.ack", params: { requestId } });
        fake.acked.push(requestId);
        fake.outcomes = fake.outcomes.filter(
          (outcome) => outcome.requestId !== requestId
        );

        return Promise.resolve(true);
      },
      download: fake.autonomi.download,
      get downloadFiles() {
        return fake.autonomi.downloadFiles;
      },
      frame: fake.autonomi.frame,
      head: fake.autonomi.head,
      outcomes: () => Promise.resolve([...fake.outcomes]),
      get pointer() {
        return fake.pointersOffered
          ? {
              resolve: (address: string, options?: AutonomiOptions) => {
                fake.requests.push({
                  method: "autonomi.pointer.resolve",
                  params: { address },
                });

                return fake.autonomi.pointer.resolve(address, options);
              },
            }
          : undefined;
      },
      upload: fake.autonomi.upload,
      get uploadFiles() {
        return fake.autonomi.uploadFiles;
      },
    },
    get catalogs() {
      const { edit, ...withoutEdit } = catalogs;
      const offered = fake.editOffered ? { ...withoutEdit, edit } : withoutEdit;

      return fake.defaults === undefined ? undefined : offered;
    },
    files: {
      text: (path) => {
        fake.requests.push({ method: "files.text", params: { path } });

        return Promise.reject(
          osError("not-found", `No file "${path}" in the pack`)
        );
      },
    },
    folders: {
      granted: () =>
        Promise.resolve([
          ...((fake.grants.folders as OsFolder[] | undefined) ?? []),
        ]),
      pick: (options) => {
        fake.requests.push({ method: "pick.folder", params: options });

        const failure = fake.failNext.get("pick.folder");

        if (failure) {
          fake.failNext.delete("pick.folder");

          return Promise.reject(failure);
        }

        // eslint-disable-next-line unicorn/no-null
        if (fake.pickFolderAnswer === null) return Promise.resolve(null);

        fake.grantFolder();

        return Promise.resolve(fake.folder);
      },
    },
    get grants() {
      return fake.grants;
    },
    media: {
      open: (address, options) => {
        fake.requests.push({ method: "media.open", params: { address } });

        return fake.media.open(address, options);
      },
    },
    on: (type, handler) => {
      const set = handlers.get(type) ?? new Set<Handler>();

      set.add(handler as Handler);
      handlers.set(type, set);

      const replay = waiting.filter((item) => item.type === type);

      replay.forEach((item) => waiting.splice(waiting.indexOf(item), 1));
      queueMicrotask(() =>
        replay.forEach((item) => deliver(item.type, item.event))
      );

      return () => set.delete(handler as Handler);
    },
    request,
    get share() {
      return fake.shareOffered
        ? {
            link: (link: OsLink) => {
              fake.requests.push({ method: "share.link", params: link });

              return fake.share.link(link);
            },
            open: (link: OsLink) => {
              fake.requests.push({ method: "share.open", params: link });

              return fake.share.open(link);
            },
          }
        : undefined;
    },
  };

  (window as OsWindow).os = os;

  return fake;
};

export const removeFakeOs = (): void => {
  delete (window as OsWindow).os;
};
