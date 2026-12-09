import { join, relative } from "path";
import { nameToSuggest } from "components/apps/AutonomiDownload/functions";
import {
  type CopyFileSystem,
  freeCopyName,
  saveCopy,
} from "components/system/Files/FileEntry/autonomiFileActions";
import { shortAddress } from "utils/apps/autonomiLinks";
import { downloadFromAutonomi } from "utils/apps/autonomiSource";
import {
  addressOf,
  readError,
  refuseWhenOff,
  requestIdOf,
} from "utils/apps/bridgeAutonomi";
import { sanitizeFileName } from "utils/apps/bridgeData";
import { type PermissionKey } from "utils/apps/manifest";
import {
  type AutonomiDownloadFilesResult,
  type AutonomiFileDownloadResult,
  type AutonomiProgressEvent,
  bridgeError,
  type BridgeEvent,
  type BridgeMethod,
  isBridgeError,
} from "utils/apps/protocol";
import { DOWNLOADS_FOLDER } from "utils/constants";


export const DOWNLOAD_LABEL = "Download";
export const CANCEL_LABEL = "Cancel";
export const OPEN_FOLDER_LABEL = "Open folder";
export const NOTHING_DOWNLOADED_TEXT = "Cancelled. Nothing was downloaded.";
export const NOT_SAVED_TEXT =
  "The file was downloaded, and could not be saved.";
export const CANCELLED_TEXT = "Cancelled before it was downloaded.";
const DOWNLOADS_NAME = "Downloads";

type DownloadFile = { address: string; name?: string };

type DownloadTarget =
  | {
      folder: string;
      granted?: string;
      kind: "folder";
      shown: string;
    }
  | { kind: "computer" };

export type DownloadFiles = {
  exists: (path: string) => Promise<boolean>;
  mkdirRecursive: (path: string) => Promise<void>;
  readFile: (path: string) => Promise<Uint8Array>;
  stat: (path: string) => Promise<{ modified: number; size: number }>;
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

export type DownloadNotice = {
  action?: string;
  id: string;
  onAction?: () => void;
  onEnd: () => void;
  persistent?: true;
  progress?: number;
  text: string;
};

export type DownloadsUi = {
  ask: (message: string) => Promise<boolean>;
  endNotice?: (id: string, end: "closed" | "replaced") => void;
  openFolder?: (folder: string) => void;
  saveFile: (name: string, blob: Blob) => void;
  showNotice?: (notice: DownloadNotice) => void;
  updateNotice?: (
    id: string,
    patch: { progress?: number; text?: string }
  ) => void;
};

export type DownloadsBridgeOptions = {
  appName: string;
  files?: DownloadFiles;
  identity: string;
  limits: { autonomiDownloadFiles: number; autonomiFileBytes: number };
  locateFolder: (params: unknown) => Promise<{ folder: string; path: string }>;
  recordWrite?: (path: string) => Promise<void>;
  requirePermission: (key: PermissionKey, method: BridgeMethod) => void;
  send: (event: BridgeEvent) => void;
  track: (requestId?: string) => { end: () => void; signal: AbortSignal };
  ui: DownloadsUi;
  windowGone: AbortSignal;
};

const downloading = new Set<string>();
let downloadsRun = 0;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const downloadFileOf = (value: unknown, index: number): DownloadFile => {
  const at = `files[${index}]`;

  if (!isRecord(value)) {
    throw bridgeError("bad-request", `${at} must be { address, name? }`);
  }

  let address: string;

  try {
    address = addressOf(value).toLowerCase();
  } catch (error) {
    if (!isBridgeError(error)) throw error;

    throw bridgeError(error.bridgeCode, `${at}: ${error.message}`);
  }

  if (value.name === undefined) return { address };

  const name = sanitizeFileName(value.name);

  if (!name) {
    throw bridgeError("bad-request", `${at}: name is not a usable file name`);
  }

  return { address, name };
};

const filesWord = (files: readonly DownloadFile[]): string =>
  files.length === 1 ? (files[0].name ?? "a file") : `${files.length} files`;

export const downloadQuestionText = (
  appName: string,
  files: readonly DownloadFile[]
): string =>
  `${appName} wants to download ${filesWord(files)} from the Autonomi network and save ${files.length === 1 ? "it" : "them"} on this computer.`;

export const downloadEndText = (
  results: readonly AutonomiFileDownloadResult[],
  target: DownloadTarget,
  stopped: boolean
): string => {
  const saved = results.filter((result) => !("failure" in result)).length;
  const failure = results.find(
    (
      result
    ): result is Extract<AutonomiFileDownloadResult, { failure: unknown }> =>
      "failure" in result && result.failure.code !== "cancelled"
  );
  const into =
    target.kind === "computer"
      ? "handed to the browser, to save on this computer"
      : `downloaded into ${target.shown}`;
  const total = results.length;

  if (saved === 0) {
    return stopped || !failure
      ? NOTHING_DOWNLOADED_TEXT
      : `Nothing was downloaded: ${failure.failure.message}`;
  }

  const count =
    saved === total
      ? total === 1
        ? "The file was"
        : `All ${total} files were`
      : `${saved} of ${total} files were`;
  const why = stopped
    ? " The rest was cancelled."
    : failure
      ? ` The rest was not: ${failure.failure.message}`
      : "";

  return `${count} ${into}.${why}`;
};

const copyFileSystem = (files: DownloadFiles): CopyFileSystem => ({
  exists: (path) => files.exists(path),
  mkdirRecursive: (path) => files.mkdirRecursive(path),
  readFile: (path) => files.readFile(path),
  stat: async (path) => {
    const { modified, size } = await files.stat(path);

    return { mtimeMs: modified, size };
  },
  updateFolder: async (folder, newFile, oldFile) => {
    await files.updateFolder?.(folder, newFile, oldFile);
  },
  writeFile: (path, data, overwrite = false) =>
    files.writeFile(
      path,
      typeof data === "string" ? Buffer.from(data) : data,
      overwrite
    ),
});

const saveInFolder = async (
  files: DownloadFiles,
  folder: string,
  { address, name }: { address: string; name: string },
  bytes: Uint8Array,
  recordWrite?: (path: string) => Promise<void>
): Promise<string> => {
  const fs = copyFileSystem(files);

  if (!(await fs.exists(folder))) await files.mkdirRecursive(folder);

  const free = await freeCopyName(fs.exists, folder, name);

  await recordWrite?.(join(folder, free));

  const saved = await saveCopy(fs, folder, { address, name: free }, bytes);

  if (saved) {
    await fs.updateFolder(folder, saved).catch(() => {
      // empty
    });
  }

  return saved;
};

export const createDownloadsBridge = ({
  appName,
  files: fileSystem,
  identity,
  limits,
  locateFolder,
  recordWrite,
  requirePermission,
  send,
  track,
  ui,
  windowGone,
}: DownloadsBridgeOptions): {
  handlers: Partial<
    Record<BridgeMethod, (params: unknown) => Promise<{ result: unknown }>>
  >;
} => {
  const method: BridgeMethod = "autonomi.downloadFiles";

  const targetOf = async (to: unknown): Promise<DownloadTarget> => {
    if (to === "downloads" || to === "computer") {
      requirePermission("downloads", method);

      return to === "computer"
        ? { kind: "computer" }
        : { folder: DOWNLOADS_FOLDER, kind: "folder", shown: DOWNLOADS_NAME };
    }
    if (isRecord(to) && typeof to.folder === "string") {
      requirePermission("files.folder", method);

      const { folder, path } = await locateFolder({
        handle: to.folder,
        path: to.path,
      });

      return { folder: path, granted: folder, kind: "folder", shown: path };
    }

    throw bridgeError(
      "bad-request",
      'to must be "downloads", "computer" or { folder, path? }'
    );
  };

  const run = async (
    files: readonly DownloadFile[],
    target: DownloadTarget,
    stop: AbortController,
    requestId: string | undefined
  ): Promise<AutonomiFileDownloadResult[]> => {
    downloadsRun += 1;

    const noticeId = `download-${downloadsRun}`;
    const results: AutonomiFileDownloadResult[] = [];
    let onShow = Boolean(ui.showNotice);
    const tell = (index: number, share: number): void => {
      const file = files[index];
      const name = file.name ?? shortAddress(file.address);

      if (!onShow) return;

      ui.updateNotice?.(noticeId, {
        progress: (index + Math.min(1, Math.max(0, share))) / files.length,
        text:
          files.length === 1
            ? `Downloading ${name}…`
            : `Downloading ${index + 1} of ${files.length}: ${name}`,
      });
    };
    const progress = (
      event: Omit<AutonomiProgressEvent, "requestId" | "type">
    ): void => {
      if (requestId !== undefined && !windowGone.aborted) {
        send({ ...event, requestId, type: "autonomi.progress" });
      }
    };

    ui.showNotice?.({
      action: CANCEL_LABEL,
      id: noticeId,
      onAction: () => stop.abort(),
      onEnd: () => {
        onShow = false;
      },
      persistent: true,
      progress: 0,
      text: `Downloading ${filesWord(files)} from the Autonomi network…`,
    });

    for (const [index, file] of files.entries()) {
      if (stop.signal.aborted) {
        results.push({
          failure: { code: "cancelled", message: CANCELLED_TEXT },
        });
      } else {
        tell(index, 0);

        try {
          // eslint-disable-next-line no-await-in-loop
          const bytes = await downloadFromAutonomi(file.address, {
            maxBytes: limits.autonomiFileBytes,
            onProgress: (step) => {
              if (step.phase === "downloading") {
                progress({
                  file: index,
                  loaded: step.loaded,
                  phase: "downloading",
                  total: step.total,
                });
                tell(index, step.total > 0 ? step.loaded / step.total : 0);
              } else {
                progress({ file: index, phase: step.phase });
              }
            },
            signal: stop.signal,
          });
          const name =
            file.name ??
            // eslint-disable-next-line no-await-in-loop
            (await nameToSuggest({ address: file.address }, bytes));

          if (target.kind === "computer") {
            ui.saveFile(name, new Blob([bytes as BlobPart]));
            results.push({ name, size: bytes.length });
          } else if (fileSystem) {
            // eslint-disable-next-line no-await-in-loop
            const saved = await saveInFolder(
              fileSystem,
              target.folder,
              { address: file.address, name },
              bytes,
              recordWrite
            );

            results.push(
              saved
                ? {
                    name: saved,
                    ...(target.granted !== undefined && {
                      path: relative(
                        target.granted,
                        join(target.folder, saved)
                      ),
                    }),
                    size: bytes.length,
                  }
                : { failure: { code: "failed", message: NOT_SAVED_TEXT } }
            );
          }
        } catch (error) {
          const failed = isBridgeError(error) ? error : readError(error);

          results.push({
            failure: stop.signal.aborted
              ? { code: "cancelled", message: CANCELLED_TEXT }
              : {
                  code: isBridgeError(failed) ? failed.bridgeCode : "failed",
                  message: failed.message,
                },
          });
        }
      }
    }

    if (onShow) ui.endNotice?.(noticeId, "replaced");

    const saved = results.some((result) => !("failure" in result));

    ui.showNotice?.({
      ...(target.kind === "folder" &&
        saved &&
        ui.openFolder && {
          action: OPEN_FOLDER_LABEL,
          onAction: () => ui.openFolder?.(target.folder),
        }),
      id: `${noticeId}-done`,
      onEnd: () => {
        // empty
      },
      text: downloadEndText(results, target, stop.signal.aborted),
    });

    return results;
  };

  return {
    handlers: {
      "autonomi.downloadFiles": async (params) => {
        refuseWhenOff();

        if (!isRecord(params) || !Array.isArray(params.files)) {
          throw bridgeError(
            "bad-request",
            "autonomi.downloadFiles needs { files: [{ address, name? }], to }"
          );
        }

        const requestId = requestIdOf(params);
        const listed = params.files as unknown[];

        if (
          listed.length === 0 ||
          listed.length > limits.autonomiDownloadFiles
        ) {
          throw bridgeError(
            "bad-request",
            `autonomi.downloadFiles takes 1 to ${limits.autonomiDownloadFiles} files`
          );
        }

        const files = listed.map(downloadFileOf);
        const target = await targetOf(params.to);

        if (target.kind === "folder" && !fileSystem) {
          throw bridgeError(
            "unsupported",
            "files cannot be saved into the OS's folders here"
          );
        }
        if (downloading.has(identity)) {
          throw bridgeError(
            "busy",
            "an app may have the OS download one set of files at a time"
          );
        }

        downloading.add(identity);

        const tracked = (() => {
          try {
            return track(requestId);
          } catch (error) {
            downloading.delete(identity);
            throw error;
          }
        })();
        const stop = new AbortController();
        const onCancel = (): void => {
          if (!windowGone.aborted) stop.abort();
        };

        tracked.signal.addEventListener("abort", onCancel, { once: true });

        try {
          if (target.kind === "computer") {
            const yes = await ui.ask(downloadQuestionText(appName, files));

            if (!yes || stop.signal.aborted) {
              throw bridgeError("cancelled", NOTHING_DOWNLOADED_TEXT);
            }
          }

          const result: AutonomiDownloadFilesResult = {
            files: await run(files, target, stop, requestId),
          };

          return { result };
        } finally {
          tracked.signal.removeEventListener("abort", onCancel);
          tracked.end();
          downloading.delete(identity);
        }
      },
    },
  };
};
