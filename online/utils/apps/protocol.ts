
export const HANDSHAKE_TYPE = "autonomi-os-handshake";
export const BRIDGE_VERSION = 1;

export type HandshakeMessage = {
  nonce: string;
  type: typeof HANDSHAKE_TYPE;
  version: typeof BRIDGE_VERSION;
};

export type BridgeMethod =
  | "autonomi.ack"
  | "autonomi.antFile"
  | "autonomi.cancel"
  | "autonomi.download"
  | "autonomi.downloadFiles"
  | "autonomi.frame"
  | "autonomi.head"
  | "autonomi.outcomes"
  | "autonomi.pointer.create"
  | "autonomi.pointer.resolve"
  | "autonomi.pointer.update"
  | "autonomi.upload"
  | "autonomi.uploadFiles"
  | "catalogs.defaults"
  | "catalogs.edit"
  | "catalogs.hide"
  | "catalogs.show"
  | "clipboard.write"
  | "dialog.alert"
  | "dialog.confirm"
  | "dialog.prompt"
  | "download.save"
  | "folder.create"
  | "folder.delete"
  | "folder.fileHandle"
  | "folder.granted"
  | "folder.list"
  | "folder.read"
  | "folder.stat"
  | "folder.write"
  | "fs.create"
  | "fs.delete"
  | "fs.read"
  | "fs.stat"
  | "fs.write"
  | "hello"
  | "media.close"
  | "media.frame"
  | "media.fullscreen"
  | "media.open"
  | "media.pause"
  | "media.place"
  | "media.play"
  | "media.seek"
  | "media.set"
  | "media.state"
  | "notice.close"
  | "notice.show"
  | "pack.read"
  | "pick.folder"
  | "pick.open"
  | "pick.save"
  | "session.setWallpaper"
  | "share.link"
  | "share.open"
  | "shell.open"
  | "storage.estimate"
  | "storage.full"
  | "storage.get"
  | "storage.keys"
  | "storage.remove"
  | "storage.set"
  | "wallet.request"
  | "window.close"
  | "window.resize"
  | "window.setFullscreen"
  | "window.setMedia"
  | "window.setPeekImage"
  | "window.setTitle"
  | "window.setUnsaved";

export type BridgeRequest = {
  id: number;
  method: BridgeMethod;
  params?: unknown;
  type: "request";
};

export type BridgeResponse =
  | {
      error: BridgeErrorDetails;
      id: number;
      type: "response";
    }
  | { id: number; result?: unknown; type: "response" };

export type BridgeErrorDetails = {
  code: BridgeErrorCode;
  message: string;
  size?: number;
};

export type BridgeErrorCode =
  | "bad-request"
  | "busy"
  | "cancelled"
  | "denied"
  | "failed"
  | "internal"
  | "invalid"
  | "not-found"
  | "quota"
  | "rate-limited"
  | "retained"
  | "too-large"
  | "unreachable"
  | "unsupported";

export type BridgeError = Error & {
  bridgeCode: BridgeErrorCode;
  bridgeSize?: number;
};

export const bridgeError = (
  code: BridgeErrorCode,
  message: string,
  size?: number
): BridgeError =>
  Object.assign(
    new Error(message),
    { bridgeCode: code },
    size === undefined ? {} : { bridgeSize: size }
  );

export const isBridgeError = (error: unknown): error is BridgeError =>
  error instanceof Error &&
  typeof (error as Partial<BridgeError>).bridgeCode === "string";

export type LaunchLink = {
  address?: string;
  playlist?: string;
  rename?: string;
  start?: number;
  system?: string;
  title?: string;
};

export type ShareLinkResult = { url: string };

export type BridgeEvent =
  | { arguments?: string[]; file: LaunchFile; type: "open-file" }
  | {
      arguments?: string[];
      file?: LaunchFile;
      link?: LaunchLink;
      type: "launch";
      uploads?: UploadOutcome[];
    }
  | { command: "mute" | "pause" | "play" | "unmute"; type: "media" }
  | { deadlineMs: number; type: "closing" }
  | { files: LaunchFile[]; type: "drop" }
  | { limit: number; type: "storage-limit" }
  | { link: LaunchLink; type: "link" }
  | { on: boolean; type: "fullscreen" }
  | { type: "blur" }
  | { type: "focus" }
  | AutonomiProgressEvent
  | CatalogsChangeEvent
  | MediaEvent
  | NoticeEvent;


export const NOTICE_TEXT_MAX_LENGTH = 300;
export const NOTICE_ACTION_MAX_LENGTH = 32;

export type NoticeShowParams = { action?: string; text: string };

export type NoticeShowResult = { id: string };

export type NoticeCloseParams = { id: string };

export type AppNoticeEnd = "action" | "closed" | "replaced" | "timeout";

export type NoticeEvent = { end: AppNoticeEnd; id: string; type: "notice" };

export type WindowSetUnsavedParams = { unsaved: boolean; what?: string };

export type WindowSetUnsavedResult = { ok: true };

export type LaunchFile = {
  bytes: ArrayBuffer;
  handle: string;
  name: string;
};


export type PickOpenParams = {
  multiple?: boolean;
  types?: string[];
};

export type FolderPlace = { folder: string; path: string };

export type PickedFile = LaunchFile & { inFolder?: FolderPlace };

export type PickOpenResult = null | PickedFile | PickedFile[];

export type PickSaveParams = {
  bytes: ArrayBuffer;
  handle?: string;
  name: string;
  type?: string;
};

export type PickSaveResult = { handle: string; name: string } | null;

export type FsReadParams = { handle: string };

export type FsReadResult = ArrayBuffer;

export type FsStatParams = { handle: string };

export type FsStatResult = {
  modified: number;
  name: string;
  size: number;
};

export type FsWriteParams = { bytes: ArrayBuffer; handle: string };

export type FsWriteResult = { ok: true };

export type FsCreateParams = { bytes: ArrayBuffer; path: string };

export type FsCreateResult = { handle: string };

export type FsDeleteParams = { handle: string };

export type FsDeleteResult = { ok: true };


export type GrantedFolder = { folder: string; handle: string };

export type PickFolderParams = {
  reason?: string;
  suggested?: string;
};

export type PickFolderResult = GrantedFolder | null;

export type FolderEntry = {
  kind: "file" | "folder";
  mtimeMs: number;
  name: string;
  size: number;
};

export type FolderListParams = { handle: string; path?: string };

export type FolderListResult = FolderEntry[];

export type FolderReadParams = { handle: string; path: string };

export type FolderReadResult = {
  bytes: ArrayBuffer;
  mtimeMs: number;
  size: number;
};

export type FolderStatParams = { handle: string; path?: string };

export type FolderStatResult = FolderEntry;

export type FolderWriteParams = {
  bytes: ArrayBuffer;
  handle: string;
  overwrite?: boolean;
  path: string;
};

export type FolderWriteResult = { written: boolean };

export type FolderCreateParams = { handle: string; path: string };

export type FolderCreateResult = { created: boolean };

export type FolderDeleteParams = { handle: string; path: string };

export type FolderDeleteResult = { deleted: true };

export type FolderFileHandleParams = { handle: string; path: string };

export type FolderFileHandleResult = { handle: string; name: string };


export type AutonomiHeadParams = { address: string; requestId?: string };

export type AutonomiHeadResult = { contentType: string; size: number };

export type AutonomiDownloadParams = {
  address: string;
  maxBytes?: number;
  requestId?: string;
};

export type AutonomiDownloadResult = {
  bytes: ArrayBuffer;
  contentType: string;
  size: number;
};

export type AutonomiDownloadFilesParams = {
  files: { address: string; name?: string }[];
  requestId?: string;
  to: "computer" | "downloads" | { folder: string; path?: string };
};

export type AutonomiFileDownloadResult =
  | { failure: { code: BridgeErrorCode; message: string } }
  | { name: string; path?: string; size: number };

export type AutonomiDownloadFilesResult = {
  files: AutonomiFileDownloadResult[];
};

export type AutonomiFrameParams = {
  address: string;
  at?: number;
  maxWidth?: number;
  requestId?: string;
};

export type AutonomiFrameResult = {
  bytes: ArrayBuffer;
  contentType: "image/jpeg";
  duration: number;
  height: number;
  width: number;
};

export type AutonomiCancelParams = { requestId: string };

export type AutonomiAntFileParams = {
  address: string;
  name: string;
  size: number;
};

export type AutonomiAntFileResult = ArrayBuffer;

export type AutonomiUploadParams = {
  bytes?: ArrayBuffer;
  contentType?: string;
  file?: Blob;
  handle?: string;
  name: string;
  requestId?: string;
};

export type AutonomiUploadResult = {
  address: string;
  known?: true;
  size: number;
};

export type AutonomiUploadFilesParams = {
  files: (Omit<AutonomiUploadParams, "requestId"> & { requestId?: string })[];
  requestId?: string;
};

export type AutonomiFileUploadResult =
  | { failure: { code: BridgeErrorCode; message: string } }
  | AutonomiUploadResult;

export type AutonomiUploadFilesResult = { files: AutonomiFileUploadResult[] };

export const REQUEST_ID_PATTERN = /^[\w.:-]{1,64}$/;

export type UploadOutcome = {
  address?: string;
  at: number;
  failure?: { code: BridgeErrorCode; message: string };
  name: string;
  requestId: string;
  size: number;
};

export type AutonomiAckParams = { requestId: string };

export type AutonomiProgressPhase =
  | "awaitingConfirmation"
  | "connecting-wallet"
  | "connecting"
  | "downloading"
  | "locating"
  | "paying"
  | "preparing"
  | "quoting"
  | "uploading"
  | "verifying";

export type AutonomiProgressEvent = {
  file?: number;
  loaded?: number;
  phase: AutonomiProgressPhase;
  requestId: string;
  total?: number;
  type: "autonomi.progress";
};


export type MediaOpenParams = { address: string; requestId?: string };

export type MediaKind = "audio" | "video";

export type MediaOpenResult = {
  id: string;
  kind: MediaKind;
  mime: string;
  size: number;
  streamed: boolean;
};

export type MediaRect = { height: number; width: number; x: number; y: number };

export type MediaPlaceParams = { id: string; rect: MediaRect | null };

export type MediaIdParams = { id: string };

export type MediaSeekParams = { id: string; time: number };

export type MediaSetParams = {
  id: string;
  muted?: boolean;
  rate?: number;
  volume?: number;
};

export type MediaFrameParams = { id: string; maxWidth?: number };

export type MediaFullscreenParams = { id: string; on?: boolean };

export type MediaFullscreenResult = { fullscreen: boolean };

export type MediaFrameResult = {
  bytes: ArrayBuffer;
  contentType: "image/jpeg";
  height: number;
  width: number;
};

export type MediaPlayResult = { playing: boolean };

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

export type MediaEventName =
  | "durationchange"
  | "ended"
  | "error"
  | "fullscreenchange"
  | "loadeddata"
  | "loadedmetadata"
  | "pause"
  | "play"
  | "playing"
  | "ratechange"
  | "seeked"
  | "timeupdate"
  | "volumechange"
  | "waiting";

export type MediaEvent = {
  id: string;
  name: MediaEventName;
  state: MediaState;
  type: "media.event";
};


export type DefaultCatalogSource = "os" | "pack";

export type AppDefaultCatalog = {
  address?: string;
  from: DefaultCatalogSource;
  hidden: boolean;
  id: string;
  kind: string;
  text: string;
  title: string;
};

export type CatalogsDefaultsResult = { catalogs: AppDefaultCatalog[] };

export type CatalogsHideParams = { id: string };

export type CatalogsHideResult = { ok: true };

export type CatalogsEditParams = { handle: string };

export type CatalogsEditResult = { ok: true };

export type CatalogsChangeEvent = { hidden: string[]; type: "catalogs.change" };


export type StorageEstimateResult = { quota: number; usage: number };

export type StorageFullParams = { bytes: number };

export type StorageFullResult = boolean;

export type LaunchInfo = {
  appId: string;
  files: Record<string, Blob>;
  folders?: GrantedFolder[];
  grants: Record<string, boolean>;
  manifest: {
    adapter?: string;
    bootstrap?: { emscripten?: boolean; idbfs?: "memfs" };
    entry: string;
    name: string;
  };
  storage: Record<string, string>;
  storageLimit: number;
  type: "init";
};

export type PortMessage =
  BridgeEvent | BridgeRequest | BridgeResponse | LaunchInfo;

export const isBridgeRequest = (message: unknown): message is BridgeRequest =>
  typeof message === "object" &&
  message !== null &&
  (message as BridgeRequest).type === "request" &&
  typeof (message as BridgeRequest).id === "number" &&
  typeof (message as BridgeRequest).method === "string";

export const BRIDGE_LIMITS = {
  activationWaitMs: 300,
  autonomiDownloadFiles: 100,
  autonomiDownloads: 2,
  autonomiFileBytes: 1_000_000_000,
  autonomiFrameBytes: 64 * 1024 ** 2,
  autonomiInFlightBytes: 1_500_000_000,
  autonomiKnownWaitMs: 5000,
  autonomiUploadBytes: 1_000_000_000,
  autonomiUploadFiles: 100,
  burstMessages: 1000,
  closingDeadlineMs: 3000,
  maxMessageBytes: 32 * 1024 * 1024,
  mediaOpen: 2,
  messagesPerSecond: 200,
  noticesPerMinute: 10,
} as const;
