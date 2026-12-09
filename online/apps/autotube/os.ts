
export type LaunchFile = { bytes: ArrayBuffer; handle: string; name: string };

export type OsLink = {
  address?: string;
  playlist?: string;
  start?: number;
  title?: string;
};

export type FolderPlace = { folder: string; path: string };

export type PickedFile = LaunchFile & { inFolder?: FolderPlace };

export type FileStat = { modified: number; name: string; size: number };

export type AutonomiProgress = {
  file?: number;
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

export type AutonomiFrame = {
  bytes: ArrayBuffer;
  contentType: string;
  duration: number;
  height: number;
  width: number;
};

export type MediaRect = { height: number; width: number; x: number; y: number };

export type MediaState = {
  buffered: number;
  currentTime: number;
  duration: number;
  ended: boolean;
  error?: { code: number; message: string };
  fullscreen: boolean;
  muted: boolean;
  paused: boolean;
  rate: number;
  videoHeight: number;
  videoWidth: number;
  volume: number;
};

export type MediaEvent = {
  id: string;
  name: string;
  state: MediaState;
  type: "media.event";
};

export type MediaFrame = Omit<AutonomiFrame, "duration">;

export type OsMedia = {
  close: () => Promise<unknown>;
  frame: (options?: { maxWidth?: number }) => Promise<MediaFrame>;
  fullscreen: (on?: boolean) => Promise<{ fullscreen: boolean }>;
  readonly id: string;
  readonly kind: "audio" | "video";
  readonly mime: string;
  on: (handler: (event: MediaEvent) => void) => () => void;
  pause: () => Promise<unknown>;
  place: (rect: MediaRect | null) => Promise<unknown>;
  play: () => Promise<{ playing: boolean }>;
  seek: (time: number) => Promise<unknown>;
  set: (values: {
    muted?: boolean;
    rate?: number;
    volume?: number;
  }) => Promise<unknown>;
  readonly size: number;
  state: () => Promise<MediaState>;
  readonly streamed: boolean;
};

export type AutonomiUpload = {
  bytes?: ArrayBuffer;
  contentType?: string;
  file?: Blob;
  handle?: string;
  name: string;
};

export type AutonomiUploadFile = AutonomiUpload & { requestId: string };

export type FileFailure = { failure: { code: string; message: string } };

export type FileUploaded =
  { address: string; known?: true; size: number } | FileFailure;

export type FileDownloaded = { name: string; size: number } | FileFailure;

export type DownloadPlace =
  "computer" | "downloads" | { folder: OsFolder; path?: string };

export type OsDefaultCatalog = {
  address?: string;
  from: string;
  hidden: boolean;
  id: string;
  kind: string;
  text: string;
  title: string;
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
  "media.event": MediaEvent;
  "open-file": { file: LaunchFile };
};

export type Os = {
  readonly appId: string;
  readonly autonomi: {
    ack: (requestId: string) => Promise<unknown>;
    download: (
      address: string,
      options?: AutonomiOptions & { maxBytes?: number }
    ) => Promise<AutonomiFile>;
    downloadFiles?: (
      files: { address: string; name?: string }[],
      options: AutonomiOptions & { to: DownloadPlace }
    ) => Promise<{ files: FileDownloaded[] }>;
    frame: (
      address: string,
      options?: AutonomiOptions & { at?: number; maxWidth?: number }
    ) => Promise<AutonomiFrame>;
    head: (address: string, options?: AutonomiOptions) => Promise<AutonomiHead>;
    outcomes: () => Promise<UploadOutcome[]>;
    readonly pointer?: {
      resolve: (
        address: string,
        options?: AutonomiOptions
      ) => Promise<{ address: string }>;
    };
    upload: (
      file: AutonomiUpload,
      options?: AutonomiOptions
    ) => Promise<{ address: string; known?: true; size: number }>;
    uploadFiles?: (
      files: AutonomiUploadFile[],
      options?: AutonomiOptions
    ) => Promise<{ files: FileUploaded[] }>;
  };
  readonly catalogs?: {
    defaults?: () => Promise<OsDefaultCatalog[]>;
    edit?: (handle: string) => Promise<unknown>;
    hide?: (id: string) => Promise<unknown>;
    onChange?: (listener: () => void) => () => void;
    show?: (id: string) => Promise<unknown>;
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
  readonly media?: {
    open: (address: string, options?: AutonomiOptions) => Promise<OsMedia>;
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
  readonly share?: {
    link: (link: OsLink) => Promise<{ url: string }>;
    open: (link: OsLink) => Promise<{ url: string }>;
  };
};

export type OsWindow = Window & { os?: Os };

export const NOT_IN_OS_TEXT =
  "AutoTube runs inside Autonomi OS: open it from the OS.";

export const os = (): Os => {
  const { os: api } = window as OsWindow;

  if (!api) throw new Error(NOT_IN_OS_TEXT);

  return api;
};

export const inOs = (): boolean => (window as OsWindow).os !== undefined;

export const canUploadFiles = (): boolean =>
  inOs() && typeof os().autonomi.uploadFiles === "function";

export const canDownloadFiles = (): boolean =>
  inOs() && typeof os().autonomi.downloadFiles === "function";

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

export const refusesFiles = (error: unknown): boolean =>
  errorCode(error) === "bad-request" &&
  errorText(error).includes("bytes or a handle");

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

export const openLink = async (url: string): Promise<void> => {
  await os().request("shell.open", { url });
};

export const copyText = async (text: string): Promise<void> => {
  await os().request("clipboard.write", { text });
};

export const confirmDialog = async (message: string): Promise<boolean> =>
  (await os().request("dialog.confirm", { message })) === true;

export const mayEditCatalogs = (): boolean =>
  inOs() && typeof os().catalogs?.edit === "function";

export const editCatalog = async (handle: string): Promise<void> => {
  const { catalogs } = os();

  if (typeof catalogs?.edit !== "function") {
    throw Object.assign(new Error("This version of the OS edits no catalog"), {
      code: "unsupported",
    });
  }

  await catalogs.edit(handle);
};

export const mayShare = (): boolean =>
  inOs() && typeof os().share?.open === "function";

export const openShare = async (link: OsLink): Promise<void> => {
  const { share } = os();

  if (typeof share?.open !== "function") {
    throw Object.assign(new Error("This version of the OS makes no links"), {
      code: "unsupported",
    });
  }

  await share.open(link);
};

export const notSharedText = (error: unknown): string =>
  `The link could not be shared: ${errorText(error) || "the OS refused it"}.`;

export const shareLinkOf = async (link: OsLink): Promise<string> => {
  const { share } = os();

  if (typeof share?.link !== "function") {
    throw Object.assign(new Error("This version of the OS makes no links"), {
      code: "unsupported",
    });
  }

  const { url } = await share.link(link);

  return url;
};
