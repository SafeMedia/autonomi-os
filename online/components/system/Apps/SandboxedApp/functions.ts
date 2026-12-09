import { type AppDialogAnswer } from "components/system/Dialogs/AppDialog/types";
import { type AppDialogQuestion } from "components/system/Dialogs/AppDialog/useAppDialog";
import { type PickFile } from "components/system/Dialogs/FilePicker/types";
import { minMaxSize } from "components/system/Window/functions";
import { autonomiAddressOf, autonomiLink } from "utils/apps/autonomiLinks";
import { type BridgeAutonomiServices } from "utils/apps/bridgeAutonomi";
import { type BridgeUi, type StorageFullUsage } from "utils/apps/bridgeHost";
import {
  type FolderHandleTable,
  type GrantedFolder,
} from "utils/apps/folderGrants";
import { type AppManifest, type Grants, isGranted } from "utils/apps/manifest";
import { type InstalledApp } from "utils/apps/packStore";
import {
  BRIDGE_VERSION,
  type BridgeEvent,
  HANDSHAKE_TYPE,
  type HandshakeMessage,
  type LaunchFile,
  type LaunchInfo,
  type LaunchLink,
  type UploadOutcome,
} from "utils/apps/protocol";
import { effectiveStorageLimit } from "utils/apps/storageLimit";
import { withBasePath } from "utils/basePath";
import { internetAllowed } from "utils/connections";
import { TASKBAR_HEIGHT } from "utils/constants";
import { viewHeight, viewWidth } from "utils/functions";
import { sayInConsole } from "utils/sayInConsole";


export const BOOTSTRAP_PATH = "/System/sandbox/bootstrap.js";

export const bootstrapUrl = (
  version: string | undefined = process.env.BOOTSTRAP_VERSION
): string => {
  const url = withBasePath(BOOTSTRAP_PATH);

  return version ? `${url}?v=${encodeURIComponent(version)}` : url;
};

export const RELAY_NAME = "__autonomiRelay";
export const NONCE_BYTES = 16;

export type Relay = (
  frame: HTMLIFrameElement,
  message: HandshakeMessage,
  transfer: Transferable[]
) => void;

export type RelayWindow = { [RELAY_NAME]?: unknown };

export const createNonce = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));

  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const isNonce = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{32}$/.test(value);

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const toInlineJson = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/</g, String.raw`\u003c`)
    .replace(/>/g, String.raw`\u003e`)
    .replace(/&/g, String.raw`\u0026`)
    .replace(/\u2028/g, String.raw`\u2028`)
    .replace(/\u2029/g, String.raw`\u2029`);

export const escapeInlineScript = (text: string): string =>
  text.replace(/<\/(script)/gi, String.raw`<\/$1`);

const cspMeta = (csp: string): string =>
  `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">`;

export const buildWrapperDocument = (csp: string): string =>
  [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    cspMeta(csp),
    "<title>App</title>",
    "<style>html,body{height:100%;margin:0;overflow:hidden;background:#000}iframe{display:block;border:0;width:100%;height:100%}</style>",
    `<script>window.${RELAY_NAME}=function(frame,message,transfer){frame.contentWindow.postMessage(message,"*",transfer)};</script>`,
    "</head>",
    "<body></body>",
    "</html>",
  ].join("");

export type AppDocumentOptions = {
  bootstrap: string;
  csp: string;
  nonce: string;
  origin: string;
};

export const buildAppDocument = ({
  bootstrap,
  csp,
  nonce,
  origin,
}: AppDocumentOptions): string => {
  if (!isNonce(nonce)) throw new Error("nonce must be 32 hex characters");
  if (!/^https?:\/\/[^\s/]+$/.test(origin)) {
    throw new Error("origin must be an http(s) origin");
  }

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    cspMeta(csp),
    `<script>window.__OS=${toInlineJson({ nonce, origin })};</script>`,
    `<script>${escapeInlineScript(bootstrap)}</script>`,
    "</head>",
    "<body></body>",
    "</html>",
  ].join("");
};

export const windowTitleFor = (appTitle: string, name: string): string => {
  const own = appTitle.trim();

  if (!own) return name;

  return own === name ||
    own.startsWith(`${name} - `) ||
    own.endsWith(` - ${name}`)
    ? own
    : `${own} - ${name}`;
};

export type GestureSources = {
  activeElement: () => Element | null | undefined;
  frame: () => Element | null | undefined;
  isForeground: () => boolean;
  pageHasActivation: () => boolean;
};

export const windowGestureCheck =
  ({
    activeElement,
    frame,
    isForeground,
    pageHasActivation,
  }: GestureSources): (() => boolean) =>
  (): boolean => {
    const element = frame();

    return (
      Boolean(element) &&
      activeElement() === element &&
      isForeground() &&
      pageHasActivation()
    );
  };

export const handshakeFor = (nonce: string): HandshakeMessage => ({
  nonce,
  type: HANDSHAKE_TYPE,
  version: BRIDGE_VERSION,
});

const INTERNET_PERMISSIONS: ReadonlySet<string> = new Set([
  "internet.any",
  "internet.hosts",
]);

export const grantsFor = (
  manifest: AppManifest,
  grants: Grants,
  internet = internetAllowed()
): Record<string, boolean> =>
  Object.fromEntries(
    manifest.permissions.map(({ key }) => [
      key,
      isGranted(manifest, grants, key) &&
        (internet || !INTERNET_PERMISSIONS.has(key)),
    ])
  );

export const grantedFoldersFor = (
  app: Pick<InstalledApp, "folders" | "grants" | "manifest">,
  handles: FolderHandleTable
): GrantedFolder[] =>
  isGranted(app.manifest, app.grants, "files.folder")
    ? (app.folders ?? []).map(({ folder }) => ({
        folder,
        handle: handles.handleFor(folder),
      }))
    : [];

export const launchInfoFor = (
  app: InstalledApp,
  files: Record<string, Blob>,
  storage: Record<string, string>,
  folders: GrantedFolder[] = []
): LaunchInfo => {
  const { grants, identity, manifest } = app;

  return {
    appId: identity,
    files,
    folders,
    grants: grantsFor(manifest, grants),
    manifest: {
      entry: manifest.entry,
      name: manifest.name,
      ...(manifest.adapter && { adapter: manifest.adapter }),
      ...(manifest.bootstrap && { bootstrap: manifest.bootstrap }),
    },
    storage,
    storageLimit: effectiveStorageLimit(app),
    type: "init",
  };
};

export type LaunchProcessArguments = { autonomiAddress?: unknown };

export const launchArgumentsFor = ({
  autonomiAddress,
}: LaunchProcessArguments): string[] => {
  const address = autonomiAddressOf(autonomiAddress);

  return address ? [autonomiLink(address)] : [];
};

export const launchEventFor = (
  file: LaunchFile | undefined,
  launchArguments: string[],
  uploads: UploadOutcome[] = [],
  link?: LaunchLink
): BridgeEvent => ({
  type: "launch",
  ...(launchArguments.length > 0 && { arguments: launchArguments }),
  ...(file && { file }),
  ...(link && { link }),
  ...(uploads.length > 0 && { uploads }),
});

export const openFileEventFor = (
  file: LaunchFile,
  fileArguments: string[]
): BridgeEvent => ({
  type: "open-file",
  ...(fileArguments.length > 0 && { arguments: fileArguments }),
  file,
});

export const launchUploadsFor = (
  app: Pick<InstalledApp, "grants" | "manifest" | "uploads">
): UploadOutcome[] =>
  isGranted(app.manifest, app.grants, "autonomi.upload")
    ? (app.uploads ?? [])
    : [];

export const toLaunchFile = (
  name: string,
  bytes: Uint8Array,
  handle: string
): LaunchFile => ({
  bytes: bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer,
  handle,
  name,
});

let bootstrapText: Promise<string> | undefined;

export const getBootstrapText = (
  fetchText: (url: string) => Promise<string> = async (url) => {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(
        `${BOOTSTRAP_PATH} could not be loaded (${response.status})`
      );
    }

    return response.text();
  }
): Promise<string> => {
  if (!bootstrapText) {
    const loading = fetchText(bootstrapUrl()).then((text) => {
      if (!text.includes(HANDSHAKE_TYPE)) {
        throw new Error(`${BOOTSTRAP_PATH} is not the OS bootstrap`);
      }

      return text;
    });

    bootstrapText = loading;
    loading.catch(() => {
      if (bootstrapText === loading) bootstrapText = undefined;
    });
  }

  return bootstrapText;
};

export const leavingFullscreen =
  <Args extends unknown[], Result>(
    leave: () => Promise<unknown>,
    show: (...args: Args) => Promise<Result> | Result
  ): ((...args: Args) => Promise<Result>) =>
  async (...args) => {
    try {
      await leave();
    } catch {
      // empty
    }

    return show(...args);
  };

export type AppDialogs = {
  askLargeUpload: NonNullable<BridgeAutonomiServices["askLargeUpload"]>;
  askPrice: BridgeAutonomiServices["askPrice"];
  connectWallet: NonNullable<BridgeAutonomiServices["connectWallet"]>;
  message: (message: AppMessage) => Promise<AppDialogAnswer>;
  openAutonomi: (address: string) => void;
  openCatalogEditor: (path: string) => void;
  pickFile: PickFile;
  share: (link: LaunchLink) => void;
  storageFull: (usage: StorageFullUsage) => void;
};

export const dialogsLeavingFullscreen = (
  dialogs: AppDialogs,
  leave: () => Promise<unknown>
): AppDialogs => {
  const openAutonomi = leavingFullscreen(leave, dialogs.openAutonomi);
  const openCatalogEditor = leavingFullscreen(leave, dialogs.openCatalogEditor);
  const share = leavingFullscreen(leave, dialogs.share);
  const storageFull = leavingFullscreen(leave, dialogs.storageFull);

  return {
    askLargeUpload: leavingFullscreen(leave, dialogs.askLargeUpload),
    askPrice: leavingFullscreen(leave, dialogs.askPrice),
    connectWallet: leavingFullscreen(leave, dialogs.connectWallet),
    message: leavingFullscreen(leave, dialogs.message),
    openAutonomi: (address) => {
      openAutonomi(address).catch(() => {
        // empty
      });
    },
    openCatalogEditor: (path) => {
      openCatalogEditor(path).catch(() => {
        // empty
      });
    },
    pickFile: leavingFullscreen(leave, dialogs.pickFile),
    share: (link) => {
      share(link).catch(() => {
        // empty
      });
    },
    storageFull: (usage) => {
      storageFull(usage).catch(() => {
        // empty
      });
    },
  };
};

export type AppMessage = Pick<
  AppDialogQuestion,
  "defaultValue" | "kind" | "message" | "onYes" | "yes"
>;

export const appDialogUi = (
  ask: (message: AppMessage) => Promise<AppDialogAnswer>
): Pick<BridgeUi, "alert" | "confirm" | "prompt"> => ({
  alert: async (message) => {
    await ask({ kind: "alert", message });
  },
  confirm: async (message, question) =>
    (
      await ask(
        question
          ? {
              kind: "question",
              message,
              ...(question.onYes && { onYes: question.onYes }),
              yes: question.yes,
            }
          : { kind: "confirm", message }
      )
    ).ok,
  prompt: async (message, defaultValue) => {
    const { ok, value } = await ask({ defaultValue, kind: "prompt", message });

    // eslint-disable-next-line unicorn/no-null
    return ok ? (value ?? "") : null;
  },
});

export const keepUploadOutcome =
  (
    appName: string,
    record: (outcome: UploadOutcome) => Promise<unknown>
  ): ((outcome: UploadOutcome) => void) =>
  (outcome) => {
    record(outcome).catch((error: unknown) => {
      sayInConsole(`[${appName}] upload outcome not kept`, error);
    });
  };

export const exitFullscreenToApp =
  (
    setFullscreen: (on: boolean) => Promise<unknown>,
    returnToApp: () => void
  ): (() => Promise<void>) =>
  async () => {
    try {
      await setFullscreen(false);
    } finally {
      returnToApp();
    }
  };

type Area = { height: number; width: number };

export type AppWindowState = {
  foreground: boolean;
  fullscreen: boolean;
  maximized: boolean;
  minimized: boolean;
};

export const mayResizeAppWindow = ({
  foreground,
  fullscreen,
  maximized,
  minimized,
}: AppWindowState): boolean =>
  foreground && !fullscreen && !maximized && !minimized;

export const windowRoom = (from?: { x: number; y: number }): Area => {
  const height = viewHeight() - TASKBAR_HEIGHT;
  const width = viewWidth();

  return from
    ? {
        height: height - Math.max(0, from.y),
        width: width - Math.max(0, from.x),
      }
    : { height, width };
};

export const appWindowSizeFor = (
  content: Area,
  {
    lockAspectRatio,
    room,
    titleBarHeight,
  }: { lockAspectRatio: boolean; room: Area; titleBarHeight: number }
): { content: Area; window: Area } => {
  const size = minMaxSize(
    {
      height: Math.min(content.height + titleBarHeight, room.height),
      width: Math.min(content.width, room.width),
    },
    lockAspectRatio,
    titleBarHeight
  );
  const height = Number(size.height);
  const width = Number(size.width);

  return {
    content: { height: height - titleBarHeight, width },
    window: { height, width },
  };
};
