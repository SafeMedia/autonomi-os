export {};

declare global {
  interface Window {
    os?: AutonomiOS;
  }

  type OsPermissionKey =
    | "internet.hosts"
    | "internet.any"
    | "files"
    | "files.folder"
    | "files.types"
    | "storage"
    | "fullscreen"
    | "pointerLock"
    | "gamepad"
    | "audio"
    | "clipboard.write"
    | "downloads"
    | "links"
    | "dialogs"
    | "wallpaper"
    | "openApps"
    | "background"
    | "threads"
    | "autonomi.read"
    | "autonomi.upload"
    | "wallet.read"
    | "wallet.address"
    | "wallet.sign"
    | "wallet.transact";

  type OsErrorCode =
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

  interface OsError extends Error {
    code: OsErrorCode;
    size?: number;
  }

  interface OsFile {
    bytes: ArrayBuffer;
    handle: string;
    name: string;
  }

  interface OsPickedFile extends OsFile {
    inFolder?: { folder: string; path: string };
  }

  interface OsUploadOutcome {
    address?: string;
    at: number;
    failure?: { code: OsErrorCode; message: string };
    name: string;
    requestId: string;
    size: number;
  }

  type OsProgressPhase =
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

  interface OsProgress {
    loaded?: number;
    phase: OsProgressPhase;
    requestId: string;
    total?: number;
    type: "autonomi.progress";
  }

  interface OsNetworkOptions {
    onProgress?: (event: OsProgress) => void;
    requestId?: string;
    signal?: AbortSignal;
  }

  interface OsFolderEntry {
    kind: "file" | "folder";
    mtimeMs: number;
    name: string;
    size: number;
  }

  interface OsFolder {
    create(path: string): Promise<{ created: boolean }>;
    delete(path: string): Promise<{ deleted: true }>;
    fileHandle(path: string): Promise<{ handle: string; name: string }>;
    readonly folder: string;
    readonly handle: string;
    list(path?: string): Promise<OsFolderEntry[]>;
    read(path: string): Promise<{ bytes: ArrayBuffer; mtimeMs: number; size: number }>;
    stat(path?: string): Promise<OsFolderEntry>;
    write(path: string, bytes: ArrayBuffer, options?: { overwrite?: boolean }): Promise<{ written: boolean }>;
  }

  interface OsMediaState {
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
  }

  type OsMediaEventName =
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

  interface OsMediaEvent {
    id: string;
    name: OsMediaEventName;
    state: OsMediaState;
    type: "media.event";
  }

  interface OsMedia {
    close(): Promise<{ ok: true }>;
    frame(options?: { maxWidth?: number }): Promise<{ bytes: ArrayBuffer; contentType: "image/jpeg"; height: number; width: number }>;
    fullscreen(on?: boolean): Promise<{ fullscreen: boolean }>;
    readonly id: string;
    readonly kind: "audio" | "video";
    readonly mime: string;
    on(handler: (event: OsMediaEvent) => void): () => void;
    pause(): Promise<{ ok: true }>;
    place(rect: { height: number; width: number; x: number; y: number } | null): Promise<{ ok: true }>;
    play(): Promise<{ playing: boolean }>;
    seek(time: number): Promise<{ ok: true }>;
    set(values: { muted?: boolean; rate?: number; volume?: number }): Promise<{ ok: true }>;
    readonly size: number;
    state(): Promise<OsMediaState>;
    readonly streamed: boolean;
  }

  interface OsDefaultCatalog {
    address?: string;
    from: "os" | "pack";
    hidden: boolean;
    id: string;
    kind: string;
    text: string;
    title: string;
  }

  type OsUploadSource =
    | { bytes: ArrayBuffer; file?: never; handle?: never }
    | { bytes?: never; file: Blob; handle?: never }
    | { bytes?: never; file?: never; handle: string };

  type OsUpload = OsUploadSource & { contentType?: string; name: string };

  interface OsDocument {
    bytes: ArrayBuffer;
    contentType?: string;
    name: string;
  }

  interface OsSaved {
    address: string;
    id: string;
    pointer: string;
  }

  interface OsLink {
    address?: string;
    playlist?: string;
    start?: number;
    title?: string;
  }

  interface OsEvents {
    "autonomi.progress": OsProgress;
    blur: { type: "blur" };
    "catalogs.change": { hidden: string[]; type: "catalogs.change" };
    closing: { deadlineMs: number; type: "closing" };
    drop: { files: OsFile[]; type: "drop" };
    focus: { type: "focus" };
    fullscreen: { on: boolean; type: "fullscreen" };
    launch: { arguments?: string[]; file?: OsFile; link?: OsLink; type: "launch"; uploads?: OsUploadOutcome[] };
    link: { link: OsLink; type: "link" };
    "media.event": OsMediaEvent;
    "open-file": { arguments?: string[]; file: OsFile; type: "open-file" };
    "storage-limit": { limit: number; type: "storage-limit" };
  }

  type OsGrants = Readonly<Partial<Record<OsPermissionKey, boolean>>> & { readonly folders: readonly OsFolder[] };

  interface AutonomiOS {
    readonly appId: string;
    readonly autonomi: {
      ack(requestId: string): Promise<boolean>;
      download(
        address: string,
        options?: OsNetworkOptions & { maxBytes?: number }
      ): Promise<{ bytes: ArrayBuffer; contentType: string; size: number }>;
      frame(
        address: string,
        options?: OsNetworkOptions & { at?: number; maxWidth?: number }
      ): Promise<{ bytes: ArrayBuffer; contentType: "image/jpeg"; duration: number; height: number; width: number }>;
      head(address: string, options?: OsNetworkOptions): Promise<{ contentType: string; size: number }>;
      outcomes(): Promise<OsUploadOutcome[]>;
      readonly pointer: {
        create(document: OsDocument, options?: OsNetworkOptions): Promise<OsSaved>;
        resolve(address: string, options?: OsNetworkOptions): Promise<{ address: string }>;
        update(id: string, document: OsDocument, options?: OsNetworkOptions): Promise<OsSaved>;
      };
      upload(file: OsUpload, options?: OsNetworkOptions): Promise<{ address: string; known?: true; size: number }>;
    };
    readonly catalogs: {
      defaults(): Promise<OsDefaultCatalog[]>;
      edit(handle: string): Promise<{ ok: true }>;
      hide(id: string): Promise<{ ok: true }>;
      onChange(listener: (change: { hidden: string[] }) => void): () => void;
      show(id: string): Promise<{ ok: true }>;
    };
    readonly diagnostics: {
      blocked: { detail: string; kind: string }[];
      droppedHandshakes: number;
      initError?: string;
      misses: { detail: string; kind: string }[];
    };
    readonly files: {
      list(): string[];
      read(path: string): Promise<ArrayBuffer>;
      text(path: string): Promise<string>;
      url(path: string): string | undefined;
    };
    readonly folders: {
      granted(): Promise<OsFolder[]>;
      pick(options?: { reason?: string; suggested?: string }): Promise<OsFolder | null>;
    };
    readonly grants: OsGrants;
    readonly loader: {
      locateFile(path: string, scriptDirectory?: string): string;
      url(ref: string): string;
    };
    readonly media: {
      open(address: string, options?: OsNetworkOptions): Promise<OsMedia>;
    };
    readonly name: string;
    on<K extends keyof OsEvents>(type: K, handler: (event: OsEvents[K]) => unknown): () => void;
    readonly ready: Promise<{ appId: string; grants: OsGrants; name: string }>;
    request<T = unknown>(method: string, params?: unknown, transfer?: Transferable[]): Promise<T>;
    readonly share?: {
      link(link: OsLink): Promise<{ url: string }>;
      open(link: OsLink): Promise<{ url: string }>;
    };
    readonly storage: {
      get(key: string): Promise<string | null>;
      keys(): Promise<string[]>;
      remove(key: string): Promise<void>;
      set(key: string, value: string): Promise<void>;
    };
    readonly window: {
      close(): Promise<void>;
      resize(
        width: number,
        height: number
      ): Promise<{ applied: true; height: number; width: number } | { applied: false } | undefined>;
      setPeekImage(image: string): Promise<void>;
      setTitle(title: string): Promise<void>;
      setUnsaved(unsaved: boolean, what?: string): Promise<{ ok: true }>;
    };
  }
}
