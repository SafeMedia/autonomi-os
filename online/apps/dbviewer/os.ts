
export type LaunchFile = { bytes: ArrayBuffer; handle: string; name: string };

export type FolderPlace = { folder: string; path: string };

export type PickedFile = LaunchFile & { inFolder?: FolderPlace };

export type FileStat = { modified: number; name: string; size: number };

export type AutonomiProgress = {
  loaded?: number;
  phase: string;
  total?: number;
};

export type AutonomiOptions = {
  onProgress?: (progress: AutonomiProgress) => void;
  requestId?: string;
  signal?: AbortSignal;
};

export type UploadOutcome = {
  address?: string;
  at: number;
  failure?: { code: string; message: string };
  name: string;
  requestId: string;
  size: number;
};

export type FolderEntry = {
  kind: "file" | "folder";
  mtimeMs: number;
  name: string;
  size: number;
};

export type OsFolder = {
  create: (path: string) => Promise<{ created: boolean }>;
  delete: (path: string) => Promise<{ deleted: true }>;
  fileHandle: (path: string) => Promise<{ handle: string; name: string }>;
  readonly folder: string;
  readonly handle: string;
  list: (path?: string) => Promise<FolderEntry[]>;
  read: (
    path: string
  ) => Promise<{ bytes: ArrayBuffer; mtimeMs: number; size: number }>;
  stat: (path?: string) => Promise<FolderEntry>;
  write: (
    path: string,
    bytes: ArrayBuffer,
    options?: { overwrite?: boolean }
  ) => Promise<{ written: boolean }>;
};

export type AutonomiFile = {
  bytes: ArrayBuffer;
  contentType: string;
  size: number;
};

export type AutonomiHead = { contentType: string; size: number };

export type AutonomiUpload = {
  bytes?: ArrayBuffer;
  contentType?: string;
  handle?: string;
  name: string;
};

export type OsLink = {
  address?: string;
  playlist?: string;
  start?: number;
  title?: string;
};

export type OsEventMap = {
  fullscreen: { on: boolean };
  launch: {
    arguments?: string[];
    file?: LaunchFile;
    link?: OsLink;
    uploads?: UploadOutcome[];
  };
  link: { link: OsLink };
  "open-file": { arguments?: string[]; file: LaunchFile };
};

export type Os = {
  readonly appId: string;
  readonly autonomi: {
    ack: (requestId: string) => Promise<unknown>;
    download: (
      address: string,
      options?: AutonomiOptions & { maxBytes?: number }
    ) => Promise<AutonomiFile>;
    head: (address: string, options?: AutonomiOptions) => Promise<AutonomiHead>;
    outcomes: () => Promise<UploadOutcome[]>;
    upload: (
      file: AutonomiUpload,
      options?: AutonomiOptions
    ) => Promise<{ address: string; known?: true; size: number }>;
  };
  readonly files: { text: (path: string) => Promise<string> };
  readonly folders: {
    granted: () => Promise<OsFolder[]>;
    pick: (options?: {
      reason?: string;
      suggested?: string;
    }) => Promise<null | OsFolder>;
  };
  readonly grants: Readonly<Record<string, unknown>> & {
    readonly folders?: readonly OsFolder[];
  };
  readonly on: <Type extends keyof OsEventMap>(
    type: Type,
    handler: (event: OsEventMap[Type] & { type: Type }) => unknown
  ) => () => void;
  readonly request: (
    method: string,
    params?: unknown,
    transfer?: Transferable[]
  ) => Promise<unknown>;
};

export type OsWindow = Window & { os?: Os };

export const NOT_IN_OS_TEXT =
  "DBViewer runs inside Autonomi OS: open it from the OS.";

export const os = (): Os => {
  const { os: api } = window as OsWindow;

  if (!api) throw new Error(NOT_IN_OS_TEXT);

  return api;
};

export const inOs = (): boolean => (window as OsWindow).os !== undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const errorCode = (error: unknown): string | undefined =>
  isRecord(error) && typeof error.code === "string" ? error.code : undefined;

export const errorSize = (error: unknown): number | undefined =>
  isRecord(error) && Number.isSafeInteger(error.size)
    ? (error.size as number)
    : undefined;

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message.replace(/\.$/, "") : "";

const PERMISSION_NOTE = /^\S+ needs the "[^"]+" permission$/;

export const deniedText = (error: unknown, otherwise: string): string => {
  const text = errorText(error);

  return text && text !== errorCode(error) && !PERMISSION_NOTE.test(text)
    ? `${text}.`
    : otherwise;
};

const ownBuffer = (bytes: Uint8Array): ArrayBuffer =>
  new Uint8Array(bytes).buffer;

const asBytes = (value: unknown): Uint8Array =>
  Object.prototype.toString.call(value) === "[object ArrayBuffer]"
    ? new Uint8Array(value as ArrayBuffer)
    : new Uint8Array();

export const readFile = async (handle: string): Promise<Uint8Array> =>
  asBytes(await os().request("fs.read", { handle }));

export const statFile = async (handle: string): Promise<FileStat> =>
  (await os().request("fs.stat", { handle })) as FileStat;

export const writeFile = async (
  handle: string,
  bytes: Uint8Array
): Promise<void> => {
  const buffer = ownBuffer(bytes);

  await os().request("fs.write", { bytes: buffer, handle }, [buffer]);
};

export const createFile = async (
  path: string,
  bytes: Uint8Array
): Promise<string> => {
  const buffer = ownBuffer(bytes);
  const { handle } = (await os().request("fs.create", { bytes: buffer, path }, [
    buffer,
  ])) as { handle: string };

  return handle;
};

export const pickOpen = async (
  types: readonly string[]
): Promise<null | PickedFile> =>
  (await os().request("pick.open", { types: [...types] })) as null | PickedFile;

export const pickSave = async (
  name: string,
  bytes: Uint8Array,
  type: string
): Promise<{ handle: string; name: string } | null> => {
  const buffer = ownBuffer(bytes);

  return (await os().request("pick.save", { bytes: buffer, name, type }, [
    buffer,
  ])) as { handle: string; name: string } | null;
};

export const saveToDownloads = async (
  name: string,
  bytes: Uint8Array,
  type: string
): Promise<boolean> => {
  const buffer = ownBuffer(bytes);

  return (await os().request("download.save", { bytes: buffer, name, type }, [
    buffer,
  ])) as boolean;
};

export const setWindowFullscreen = async (on: boolean): Promise<boolean> => {
  try {
    return (await os().request("window.setFullscreen", { on })) === true;
  } catch {
    return false;
  }
};

export const openLink = async (url: string): Promise<void> => {
  await os().request("shell.open", { url });
};

export const copyText = async (text: string): Promise<void> => {
  await os().request("clipboard.write", { text });
};

export const confirmDialog = async (message: string): Promise<boolean> =>
  (await os().request("dialog.confirm", { message })) === true;

export const tellUnsaved = async (unsaved: boolean, what?: string): Promise<void> => {
  await os().request("window.setUnsaved", what === undefined ? { unsaved } : { unsaved, what });
};
