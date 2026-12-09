import { useCallback, useEffect, useRef, useState } from "react";
import {
  downloadDatabase,
  downloadFailureText,
  type DownloadProgress,
} from "apps/dbviewer/download";
import {
  askFolder,
  FOLDER_INDEX,
  freeName,
  grantedFolder,
  isPlainPath,
  mayAskFolder,
  onFolderRefused,
  ownBuffer,
  refused,
  setWindowFolder,
} from "apps/dbviewer/folder";
import { autonomiAddressOf } from "apps/dbviewer/format";
import { DATABASE_TYPES,
  KIND_CONTENT_TYPES, KIND_EXTENSIONS, MAX_FILE_BYTES, type SourceKind } from "apps/dbviewer/kinds";
import { fileName } from "apps/dbviewer/localFiles";
import {
  type DiskStamp,
  indexSource,
  openSourceBytes,
  rowsOf,
  type Source,
  type SourceStatus,
} from "apps/dbviewer/openSource";
import {
  confirmDialog,
  errorCode,
  errorText,
  inOs,
  os,
  type OsFolder,
  type PickedFile,
  pickOpen,
  pickSave,
  saveToDownloads,
  tellUnsaved,
  type UploadOutcome,
  writeFile,
} from "apps/dbviewer/os";
import {
  dropPending,
  forgetWeekOld,
  isRetained,
  pendingOf,
} from "apps/dbviewer/pendingUploads";
import {
  emptySources,
  newSourceId,
  noteOpened,
  noteRecentQuery,
  parseSources,
  serializeSources,
  sourceByAddress,
  sourceByFile,
  type SourceRecord,
  type SourcesIndex,
  type SourceVersion,
  updateSource,
  upsertSource,
  removeSource as withoutSource,
  withVersion,
} from "apps/dbviewer/sources";
import { sniffKind, textOf } from "apps/dbviewer/tables";


export const FOLDER_FORGOTTEN_TEXT =
  "DBViewer's folder was forgotten in the App Store: choose a folder.";
export const NO_FOLDER_NOTE =
  "Without a folder of its own, DBViewer keeps the files you open only while this window is open.";
export const BUSY_DOWNLOADING_TEXT =
  "DBViewer is downloading another file: wait for it, or cancel it.";
export const folderProblemText = (error: unknown): string =>
  `DBViewer could not use its folder: ${errorText(error) || "the OS refused it"}.`;
export const recordProblemText = (problem: string): string =>
  `The record of sources in the folder could not be read (${problem.replace(/\.$/, "")}): it was kept as ${FOLDER_INDEX}.broken and a new one started.`;
export const fileGoneText = (name: string): string =>
  `${name} is no longer in the folder: download it again, or remove it.`;
export const notDatabaseFileText = (name: string): string =>
  `${name} is not a database file DBViewer reads: SQLite, CSV, TSV, JSON, JSON Lines or XLSX.`;
export const tooLargeFileText = (name: string): string =>
  `${name} is larger than 1 GB, more than DBViewer opens.`;
export const couldNotOpenText = (name: string, error: unknown): string =>
  `${name} could not be opened: ${errorText(error) || "the file could not be read"}.`;
export const NOTHING_TO_SAVE_TEXT = "There is no database open to save.";
export const changedOnDiskText = (name: string): string =>
  `${name} was changed in the folder since you opened it. Save over it with your version? The file as it is now is kept beside it as ${name}.bak. Cancel keeps both: your edits stay open here, and Save as… writes them to a new file.`;
export const keptBothText = (name: string): string =>
  `Not saved: ${name} in the folder was left as it is, and your edits are still open here. Save as… writes them to a new file.`;
export const editedAndChangedText = (name: string): string =>
  `${name} has unsaved edits here, and its file in the folder was changed since. Keep the edits (OK)? Save as… writes them to a new file. Cancel opens the file as it is now, and the edits are lost.`;

export const unsavedWhat = (names: readonly string[]): string | undefined => {
  if (names.length === 0) return undefined;
  if (names.length <= 2) return names.join(" and ");

  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
};
export const KEPT_AS_IT_WAS_TEXT = "The file was kept as it was.";
export const savedText = (name: string): string => `Saved ${name}.`;
export const exportedText = (name: string): string =>
  `Saved a copy to Downloads as ${name}.`;
export const couldNotSaveText = (name: string, error: unknown): string =>
  `${name} could not be saved: ${errorText(error) || "the OS refused it"}.`;
export const couldNotChooseText = (error: unknown): string =>
  errorCode(error) === "quota"
    ? "This file is larger than 1 GB, more than the OS hands an app, and more than DBViewer opens."
    : `The file could not be chosen: ${errorText(error) || "the OS refused it"}.`;

export type SaveOutcome =
  | { kind: "cancelled" }
  | { kind: "needs-save-as" }
  | { kind: "refused"; text: string }
  | { kind: "saved"; text: string };

export type Downloading = {
  address: string;
  progress: { phase: "reading" } | DownloadProgress;
};

export type SourcesHandle = {
  addVersion: (id: string, version: SourceVersion) => Promise<void>;
  cancelDownload: () => void;
  chooseFolder: () => Promise<void>;
  clearProblem: () => void;
  clearRecent: () => void;
  downloading?: Downloading;
  exportBytes: (id: string) => Uint8Array | undefined;
  exportSource: (id: string) => Promise<SaveOutcome>;
  folder?: OsFolder;
  folderProblem?: string;
  index: SourcesIndex;
  launched: boolean;
  launchOpened?: string;
  needsFolder: boolean;
  noteQuery: (query: string) => void;
  openAddress: (address: string, stem?: string) => Promise<Source | undefined>;
  openLocalFile: (file: File) => Promise<Source | undefined>;
  openPicked: (
    picked: PickedFile,
    address?: string,
    handed?: boolean
  ) => Promise<Source | undefined>;
  openRecord: (record: SourceRecord) => Promise<Source | undefined>;
  pickInOs: () => Promise<Source | undefined>;
  problem?: string;
  redownload: (id: string) => Promise<Source | undefined>;
  refresh: (id: string) => void;
  reindex: (id: string) => void;
  removeSource: (id: string, deleteFile?: boolean) => Promise<void>;
  saveSource: (id: string) => Promise<SaveOutcome>;
  saveSourceAs: (id: string) => Promise<SaveOutcome>;
  setInSearch: (id: string, inSearch: boolean) => void;
  sources: readonly Source[];
};

const encoder = new TextEncoder();

const addressIn = (given?: unknown): string | undefined =>
  (Array.isArray(given) ? given : [])
    .map((argument) => (typeof argument === "string" ? autonomiAddressOf(argument) : undefined))
    .find((address) => address !== undefined);

const linkedOf = (
  link: unknown,
  told?: unknown
): { address: string; title?: string } | undefined => {
  if (link && typeof link === "object") {
    const { address, title } = link as { address?: unknown; title?: unknown };
    const at = typeof address === "string" ? autonomiAddressOf(address) : undefined;
    const name = typeof title === "string" ? title.trim() : "";

    return at ? { address: at, ...(name && { title: name }) } : undefined;
  }

  const at = addressIn(told);

  return at ? { address: at } : undefined;
};

const LINK_STEM_MAX_LENGTH = 60;

const linkStem = (title?: string): string | undefined => {
  const stem = (title ?? "")
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/gu, " ")
    .replace(/^[ .]+|[ .]+$/gu, "")
    .slice(0, LINK_STEM_MAX_LENGTH)
    .trim();

  return stem || undefined;
};

const newRecord = (
  kind: SourceKind,
  file: string,
  size: number,
  address?: string
): SourceRecord => ({
  addedAt: new Date().toISOString(),
  ...(address && { address }),
  file,
  id: newSourceId(),
  inSearch: true,
  kind,
  name: fileName(file),
  size,
  versions: [],
});

const readRecord = async (
  folder: OsFolder
): Promise<{ index: SourcesIndex; problem?: string }> => {
  let bytes: Uint8Array;

  try {
    bytes = new Uint8Array((await folder.read(FOLDER_INDEX)).bytes);
  } catch (error) {
    if (errorCode(error) === "not-found") return { index: emptySources() };
    throw error;
  }
  if (bytes.length === 0) return { index: emptySources() };

  const parsed = parseSources(textOf(bytes));

  if ("problem" in parsed) {
    await folder
      .write(`${FOLDER_INDEX}.broken`, ownBuffer(bytes), { overwrite: true })
      .catch(() => {
          // empty
        });

    return { index: emptySources(), problem: recordProblemText(parsed.problem) };
  }

  return { index: parsed.index };
};

const diskOf = async (at: OsFolder, file: string): Promise<DiskStamp | undefined> => {
  try {
    const entry = await at.stat(file);

    return entry.kind === "file" ? { mtimeMs: entry.mtimeMs, size: entry.size } : undefined;
  } catch {
    return undefined;
  }
};

const changedOnDisk = async (at: OsFolder, source: Source): Promise<boolean> => {
  const { disk } = source;

  if (!disk) return false;

  const now = await diskOf(at, source.record.file);

  return now !== undefined && (now.mtimeMs !== disk.mtimeMs || now.size !== disk.size);
};

const keepEdited = async (at: OsFolder, edited: Source): Promise<boolean> =>
  !(await changedOnDisk(at, edited)) ||
  confirmDialog(editedAndChangedText(edited.record.name));

const sameBytesInFolder = async (
  at: OsFolder,
  name: string,
  bytes: Uint8Array
): Promise<boolean> => {
  try {
    const entry = await at.stat(name);

    if (entry.kind !== "file" || entry.size !== bytes.length) return false;

    const kept = new Uint8Array((await at.read(name)).bytes);

    return (
      kept.length === bytes.length &&
      kept.every((byte, index) => byte === bytes[index])
    );
  } catch {
    return false;
  }
};

const useSources = (): SourcesHandle => {
  const [shownSources, setShownSources] = useState<readonly Source[]>([]);
  const [shownIndex, setShownIndex] = useState<SourcesIndex>(emptySources);
  const [shownFolder, setShownFolder] = useState<OsFolder>();
  const [folderProblem, setFolderProblem] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [downloading, setDownloading] = useState<Downloading>();
  const [launched, setLaunched] = useState(() => !inOs());
  const [launchOpened, setLaunchOpened] = useState<string>();
  const [fromLink, setFromLink] = useState(false);
  const sourcesRef = useRef<readonly Source[]>([]);
  const indexRef = useRef<SourcesIndex>(emptySources());
  const folderRef = useRef<OsFolder>(undefined);
  const recordQueue = useRef<Promise<unknown>>(Promise.resolve());
  const downloadRef = useRef<AbortController>(undefined);
  const indexingRef = useRef(new Map<string, AbortController>());
  const mountedRef = useRef(true);

  const setSources = useCallback((next: readonly Source[]): void => {
    sourcesRef.current = next;
    if (mountedRef.current) setShownSources(next);
  }, []);
  const setIndex = useCallback((next: SourcesIndex): void => {
    indexRef.current = next;
    if (mountedRef.current) setShownIndex(next);
  }, []);
  const setFolder = useCallback((next?: OsFolder): void => {
    folderRef.current = next;
    setWindowFolder(next);
    if (mountedRef.current) setShownFolder(next);
  }, []);
  const patchSource = useCallback(
    (id: string, patch: Partial<Source>): void =>
      setSources(
        sourcesRef.current.map((source) =>
          source.record.id === id ? { ...source, ...patch } : source
        )
      ),
    [setSources]
  );

  const changeRecord = useCallback(
    (change: (current: SourcesIndex) => SourcesIndex): Promise<SourcesIndex> => {
      const run = async (): Promise<SourcesIndex> => {
        const at = folderRef.current;
        const current = at ? (await readRecord(at)).index : indexRef.current;
        const next = change(current);

        if (at) {
          await at.write(
            FOLDER_INDEX,
            ownBuffer(encoder.encode(serializeSources(next))),
            { overwrite: true }
          );
        }
        setIndex(next);

        return next;
      };
      const queued = recordQueue.current.then(run, run);

      recordQueue.current = queued.catch(() => {
          // empty
        });

      return queued;
    },
    [setIndex]
  );

  const loadFolder = useCallback(
    async (given: OsFolder): Promise<void> => {
      setFolderProblem(undefined);
      try {
        const read = await readRecord(given);

        setIndex(read.index);
        if (read.problem) setFolderProblem(read.problem);
      } catch (error) {
        setFolderProblem(folderProblemText(error));
      }
    },
    [setIndex]
  );

  const closeSource = useCallback(
    (id: string): void => {
      indexingRef.current.get(id)?.abort();
      indexingRef.current.delete(id);
      sourcesRef.current.find((source) => source.record.id === id)?.db?.close();
      setSources(sourcesRef.current.filter((source) => source.record.id !== id));
    },
    [setSources]
  );

  const startIndexing = useCallback(
    (id: string, opened: Source): void => {
      const { db } = opened;

      if (!db) return;

      const controller = new AbortController();

      indexingRef.current.get(id)?.abort();
      indexingRef.current.set(id, controller);
      indexSource(
        db,
        (done, total) => {
          if (!controller.signal.aborted) {
            patchSource(id, { status: { done, kind: "indexing", total } });
          }
        },
        controller.signal
      )
        .then(({ index: built, info }) => {
          if (controller.signal.aborted) return;
          patchSource(id, { index: built, indexInfo: info, status: { kind: "ready" } });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          patchSource(id, {
            status: {
              kind: "failed",
              text: `${opened.record.name} could not be indexed: ${errorText(error) || "the search index failed"}.`,
            },
          });
        })
        .finally(() => {
          if (indexingRef.current.get(id) === controller) {
            indexingRef.current.delete(id);
          }
        });
    },
    [patchSource]
  );

  const toldUnsavedRef = useRef("");
  const tellUnsavedNow = useCallback((): void => {
    const names = sourcesRef.current
      .filter((source) => source.db?.modified === true)
      .map((source) => source.record.name);
    const key = names.join("\n");

    if (key === toldUnsavedRef.current) return;
    toldUnsavedRef.current = key;
    tellUnsaved(names.length > 0, unsavedWhat(names)).catch(() => {
      // empty
    });
  }, []);

  const openEdited = (id: string): Source | undefined =>
    sourcesRef.current.find(
      (listed) =>
        listed.record.id === id &&
        listed.status.kind !== "failed" &&
        listed.db?.modified === true
    );

  const openBytes = useCallback(
    async (
      record: SourceRecord,
      bytes: Uint8Array,
      extra: Pick<Source, "disk" | "handle" | "outside"> = {}
    ): Promise<Source | undefined> => {
      const { id } = record;
      const folder = folderRef.current;
      const disk =
        extra.disk ?? (extra.outside || !folder ? undefined : await diskOf(folder, record.file));
      const opening: Source = { ...extra, disk, record, status: { kind: "opening" }, tables: [] };
      const others = sourcesRef.current.filter((source) => source.record.id !== id);

      sourcesRef.current.find((source) => source.record.id === id)?.db?.close();
      setSources([...others, opening]);

      try {
        const { db, tables } = await openSourceBytes(record, bytes);
        const at = new Date().toISOString();

        db.onModified = tellUnsavedNow;

        changeRecord((current) => noteOpened(current, id, at)).catch(() => {
          // empty
        });
        const status: SourceStatus = { done: 0, kind: "indexing", total: rowsOf({ ...opening, tables }) };
        const opened: Source = {
          ...opening,
          db,
          record: { ...record, openedAt: at },
          status,
          tables,
        };

        patchSource(id, { db, record: opened.record, status, tables });
        startIndexing(id, opened);
        tellUnsavedNow();

        return opened;
      } catch (error) {
        const text = couldNotOpenText(record.name, error);

        patchSource(id, { status: { kind: "failed", text } });
        setProblem(text);

        return undefined;
      }
    },
    [changeRecord, patchSource, setSources, startIndexing, tellUnsavedNow]
  );

  const placeInFolder = useCallback(
    async (
      bytes: Uint8Array,
      kind: SourceKind,
      name: string,
      address?: string
    ): Promise<SourceRecord> => {
      const at = folderRef.current;
      let file = name;

      if (at) {
        file = await freeName(at, name);

        const { written } = await at.write(file, ownBuffer(bytes), { overwrite: false });

        if (!written) throw new Error(`${file} is taken`);
      }

      const record = newRecord(kind, file, bytes.length, address);

      await changeRecord((current) => upsertSource(current, record));

      return record;
    },
    [changeRecord]
  );

  const openRecord = useCallback(
    async (record: SourceRecord): Promise<Source | undefined> => {
      setProblem(undefined);

      const open = sourcesRef.current.find((source) => source.record.id === record.id);

      if (open && open.status.kind !== "failed") return open;

      const at = folderRef.current;

      if (!at) {
        setProblem(fileGoneText(record.name));

        return undefined;
      }

      try {
        const bytes = new Uint8Array((await at.read(record.file)).bytes);

        if (bytes.length === 0) {
          setProblem(fileGoneText(record.name));

          return undefined;
        }

        return await openBytes(record, bytes);
      } catch (error) {
        setProblem(
          errorCode(error) === "not-found"
            ? fileGoneText(record.name)
            : couldNotOpenText(record.name, error)
        );

        return undefined;
      }
    },
    [openBytes]
  );

  const download = useCallback(
    async (
      address: string,
      place: (bytes: Uint8Array, kind: SourceKind, name: string) => Promise<SourceRecord>
    ): Promise<Source | undefined> => {
      if (downloadRef.current) {
        setProblem(BUSY_DOWNLOADING_TEXT);

        return undefined;
      }

      const controller = new AbortController();

      downloadRef.current = controller;
      setDownloading({ address, progress: { phase: "connecting" } });

      try {
        const { bytes, kind, name } = await downloadDatabase(address, {
          onProgress: (progress) => {
            if (mountedRef.current) setDownloading({ address, progress });
          },
          signal: controller.signal,
        });

        setDownloading({ address, progress: { phase: "reading" } });

        const record = await place(bytes, kind, name);

        return await openBytes(record, bytes);
      } catch (error) {
        setProblem(downloadFailureText(error, controller.signal));

        return undefined;
      } finally {
        downloadRef.current = undefined;
        if (mountedRef.current) setDownloading(undefined);
      }
    },
    [openBytes]
  );

  const openAddress = useCallback(
    async (given: string, stem?: string): Promise<Source | undefined> => {
      const address = given.toLowerCase();

      setProblem(undefined);

      const known = sourceByAddress(indexRef.current, address);
      const open =
        known &&
        sourcesRef.current.find(
          (source) => source.record.id === known.id && source.status.kind !== "failed"
        );

      if (open) return open;
      if (known && folderRef.current) {
        const opened = await openRecord(known);

        if (opened) return opened;
      }

      return download(address, (bytes, kind, name) =>
        known && folderRef.current
          ? (async (): Promise<SourceRecord> => {
              await folderRef.current?.write(known.file, ownBuffer(bytes), { overwrite: true });

              const record = { ...known, kind, size: bytes.length };

              await changeRecord((current) => upsertSource(current, record));

              return record;
            })()
          : placeInFolder(
              bytes,
              kind,
              stem === undefined ? name : `${stem}${KIND_EXTENSIONS[kind][0]}`,
              address
            )
      );
    },
    [changeRecord, download, openRecord, placeInFolder]
  );

  const redownload = useCallback(
    async (id: string): Promise<Source | undefined> => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);
      const record = source?.record ?? indexRef.current.sources.find((listed) => listed.id === id);

      if (!record?.address) return undefined;

      const { address } = record;

      setProblem(undefined);

      return download(address, async (bytes, kind) => {
        const at = folderRef.current;

        if (at) await at.write(record.file, ownBuffer(bytes), { overwrite: true });

        const next = { ...record, kind, size: bytes.length };

        await changeRecord((current) => upsertSource(current, next));

        return next;
      });
    },
    [changeRecord, download]
  );

  const cancelDownload = useCallback((): void => {
    downloadRef.current?.abort();
  }, []);

  const openPicked = useCallback(
    async (
      picked: PickedFile,
      address?: string,
      handed = false
    ): Promise<Source | undefined> => {
      setProblem(undefined);

      const bytes = new Uint8Array(picked.bytes);
      const kind = sniffKind(bytes, picked.name);

      if (!kind) {
        setProblem(notDatabaseFileText(picked.name));

        return undefined;
      }

      const at = folderRef.current;
      const place = picked.inFolder;

      try {
        if (at && place?.folder === at.folder && isPlainPath(place.path)) {
          const known = sourceByFile(indexRef.current, place.path);
          const edited = known && openEdited(known.id);

          if (edited && (await keepEdited(at, edited))) return edited;

          const record = known ?? newRecord(kind, place.path, bytes.length, address);

          if (!known) await changeRecord((current) => upsertSource(current, record));

          return await openBytes(record, bytes);
        }
        if (at) {
          const sameFile =
            (handed || address !== undefined) &&
            (await sameBytesInFolder(at, picked.name, bytes));

          if (sameFile) {
            const known = sourceByFile(indexRef.current, picked.name);
            const edited = known && openEdited(known.id);

            if (edited && (await keepEdited(at, edited))) return edited;

            const record =
              known ?? newRecord(kind, picked.name, bytes.length, address);

            if (!known) {
              await changeRecord((current) => upsertSource(current, record));
            }

            return await openBytes(record, bytes);
          }

          return await openBytes(
            await placeInFolder(bytes, kind, picked.name, address),
            bytes
          );
        }

        const record = newRecord(kind, picked.name, bytes.length, address);

        await changeRecord((current) => upsertSource(current, record));

        return await openBytes(record, bytes, { handle: picked.handle, outside: "os" });
      } catch (error) {
        setProblem(couldNotOpenText(picked.name, error));

        return undefined;
      }
    },
    [changeRecord, openBytes, placeInFolder]
  );

  const pickInOs = useCallback(async (): Promise<Source | undefined> => {
    setProblem(undefined);
    try {
      const picked = await pickOpen(DATABASE_TYPES);

      return picked ? await openPicked(picked) : undefined;
    } catch (error) {
      setProblem(couldNotChooseText(error));

      return undefined;
    }
  }, [openPicked]);

  const openLocalFile = useCallback(
    async (file: File): Promise<Source | undefined> => {
      setProblem(undefined);
      if (file.size > MAX_FILE_BYTES) {
        setProblem(tooLargeFileText(file.name));

        return undefined;
      }

      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const kind = sniffKind(bytes, file.name);

        if (!kind) {
          setProblem(notDatabaseFileText(file.name));

          return undefined;
        }
        if (folderRef.current) {
          return await openBytes(await placeInFolder(bytes, kind, file.name), bytes);
        }

        const record = newRecord(kind, file.name, bytes.length);

        await changeRecord((current) => upsertSource(current, record));

        return await openBytes(record, bytes, { outside: "computer" });
      } catch (error) {
        setProblem(couldNotOpenText(file.name, error));

        return undefined;
      }
    },
    [changeRecord, openBytes, placeInFolder]
  );

  const keepBackup = useCallback(
    async (at: OsFolder, file: string): Promise<void> => {
      try {
        const { bytes } = await at.read(file);

        if (bytes.byteLength > 0) {
          await at.write(`${file}.bak`, bytes, { overwrite: true });
        }
      } catch {
        // empty
      }
    },
    []
  );

  const rebuilt = useCallback(
    (source: Source): void => {
      if (!source.db) return;

      patchSource(source.record.id, { tables: source.db.tables() });
      if (source.record.kind === "sqlite") {
        startIndexing(source.record.id, source);
      }
    },
    [patchSource, startIndexing]
  );

  const afterSave = useCallback(
    (source: Source, size: number, disk?: DiskStamp): void => {
      const { db } = source;
      const record = { ...source.record, size };

      if (db) db.modified = false;
      patchSource(source.record.id, { disk, record });
      changeRecord((current) => upsertSource(current, record)).catch(() => {
        // empty
      });
    },
    [changeRecord, patchSource]
  );

  const saveSource = useCallback(
    async (id: string): Promise<SaveOutcome> => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);
      const db = source?.db;

      if (!source || !db) return { kind: "refused", text: NOTHING_TO_SAVE_TEXT };

      const at = folderRef.current;
      const inFolder = at !== undefined && !source.outside;

      if (inFolder && (await changedOnDisk(at, source))) {
        const over = await confirmDialog(changedOnDiskText(source.record.name));

        if (!over) return { kind: "refused", text: keptBothText(source.record.name) };
      }

      try {
        const bytes = db.export();
        let disk: DiskStamp | undefined;

        if (inFolder) {
          await keepBackup(at, source.record.file);
          await at.write(source.record.file, ownBuffer(bytes), { overwrite: true });
          disk = await diskOf(at, source.record.file);
        } else if (source.handle) {
          await writeFile(source.handle, bytes);
        } else {
          return { kind: "needs-save-as" };
        }
        afterSave(source, bytes.length, disk);

        return { kind: "saved", text: savedText(source.record.name) };
      } catch (error) {
        refused(error);

        return {
          kind: "refused",
          text:
            errorCode(error) === "denied"
              ? KEPT_AS_IT_WAS_TEXT
              : couldNotSaveText(source.record.name, error),
        };
      } finally {
        rebuilt(source);
      }
    },
    [afterSave, keepBackup, rebuilt]
  );

  const saveSourceAs = useCallback(
    async (id: string): Promise<SaveOutcome> => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);
      const db = source?.db;

      if (!source || !db) return { kind: "refused", text: NOTHING_TO_SAVE_TEXT };

      const at = folderRef.current;
      const kept: SourceRecord = { ...source.record, id: newSourceId() };
      const fresh = {
        addedAt: new Date().toISOString(),
        versions: [] as SourceVersion[],
      };

      try {
        const bytes = db.export();
        let saved: Source;

        if (at) {
          const path = await freeName(at, source.record.name);
          const { written } = await at.write(path, ownBuffer(bytes), { overwrite: false });

          if (!written) throw new Error(`${path} is taken`);

          saved = {
            ...source,
            disk: await diskOf(at, path),
            handle: undefined,
            outside: undefined,
            record: { ...source.record, ...fresh, file: path, name: fileName(path) },
          };
        } else {
          const chosen = await pickSave(
            source.record.name,
            bytes,
            KIND_CONTENT_TYPES[source.record.kind]
          );

          if (!chosen) return { kind: "cancelled" };

          saved = {
            ...source,
            disk: undefined,
            handle: chosen.handle,
            outside: "os",
            record: { ...source.record, ...fresh, file: chosen.name, name: chosen.name },
          };
        }
        patchSource(id, { disk: saved.disk, handle: saved.handle, outside: saved.outside, record: saved.record });
        await changeRecord((current) => upsertSource(current, kept));
        afterSave(saved, bytes.length, saved.disk);

        return { kind: "saved", text: savedText(saved.record.name) };
      } catch (error) {
        return { kind: "refused", text: couldNotSaveText(source.record.name, error) };
      } finally {
        rebuilt(source);
      }
    },
    [afterSave, changeRecord, patchSource, rebuilt]
  );

  const exportSource = useCallback(
    async (id: string): Promise<SaveOutcome> => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);
      const db = source?.db;

      if (!source || !db) return { kind: "refused", text: NOTHING_TO_SAVE_TEXT };

      try {
        const bytes = db.export();
        const saved = await saveToDownloads(
          source.record.name,
          bytes,
          KIND_CONTENT_TYPES[source.record.kind]
        );

        return saved
          ? { kind: "saved", text: exportedText(source.record.name) }
          : { kind: "cancelled" };
      } catch (error) {
        return { kind: "refused", text: couldNotSaveText(source.record.name, error) };
      } finally {
        rebuilt(source);
      }
    },
    [rebuilt]
  );

  const reindex = useCallback(
    (id: string): void => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);

      if (source?.db) {
        patchSource(id, { tables: source.db.tables() });
        startIndexing(id, source);
      }
    },
    [patchSource, startIndexing]
  );

  const addVersion = useCallback(
    async (id: string, version: SourceVersion): Promise<void> => {
      const next = await changeRecord((current) => withVersion(current, id, version));
      const record = next.sources.find((listed) => listed.id === id);

      if (record) patchSource(id, { record });
    },
    [changeRecord, patchSource]
  );

  const clearProblem = useCallback((): void => setProblem(undefined), []);

  const clearRecent = useCallback((): void => {
    changeRecord((current) => ({ ...current, recent: [] })).catch(() => {
      // empty
    });
  }, [changeRecord]);

  const exportBytes = useCallback(
    (id: string): Uint8Array | undefined => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);

      if (!source?.db) return undefined;

      const bytes = source.db.export();

      rebuilt(source);

      return bytes;
    },
    [rebuilt]
  );

  const finishUploads = useCallback(
    async (outcomes: readonly UploadOutcome[]): Promise<void> => {
      const at = folderRef.current;
      const ack = (requestId: string): void => {
        os()
          .autonomi.ack(requestId)
          .catch(() => {
            // empty
          });
      };

      for (const outcome of outcomes) {
        const pending = pendingOf(outcome.requestId);

        if (isRetained(outcome)) {
          // empty
        } else if (!pending) {
          ack(outcome.requestId);
        } else if (!outcome.address) {
          dropPending(outcome.requestId);
          ack(outcome.requestId);
        } else if (at && at.folder === pending.folder) {
          // eslint-disable-next-line no-await-in-loop
          await addVersion(pending.source, {
            address: outcome.address,
            at: new Date(outcome.at).toISOString(),
            size: outcome.size,
          });
          dropPending(outcome.requestId);
          ack(outcome.requestId);
        }
      }
      forgetWeekOld();
    },
    [addVersion]
  );

  const removeSource = useCallback(
    async (id: string, deleteFile = false): Promise<void> => {
      const record =
        sourcesRef.current.find((source) => source.record.id === id)?.record ??
        indexRef.current.sources.find((listed) => listed.id === id);

      closeSource(id);
      tellUnsavedNow();
      await changeRecord((current) => withoutSource(current, id));
      if (deleteFile && record && folderRef.current) {
        const gone = folderRef.current;

        await Promise.all(
          [record.file, `${record.file}.bak`].map((path) =>
            gone.delete(path).catch(() => {
              // empty
            })
          )
        );
      }
    },
    [changeRecord, closeSource, tellUnsavedNow]
  );

  const setInSearch = useCallback(
    (id: string, inSearch: boolean): void => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);

      if (source) patchSource(id, { record: { ...source.record, inSearch } });
      changeRecord((current) =>
        updateSource(current, id, (listed) => ({ ...listed, inSearch }))
      ).catch(() => {
          // empty
        });
    },
    [changeRecord, patchSource]
  );

  const refresh = useCallback(
    (id: string): void => {
      const source = sourcesRef.current.find((listed) => listed.record.id === id);

      if (source?.db) patchSource(id, { tables: source.db.tables() });
    },
    [patchSource]
  );

  const noteQuery = useCallback(
    (query: string): void => {
      if (query.trim() === "" || indexRef.current.recent[0] === query.trim()) return;
      changeRecord((current) => noteRecentQuery(current, query)).catch(() => {
          // empty
        });
    },
    [changeRecord]
  );

  const checkFolder = useCallback(async (): Promise<void> => {
    const was = folderRef.current;

    if (!was || !inOs()) return;

    try {
      const [now] = await os().folders.granted();

      if (now?.folder === was.folder && now.handle === was.handle) return;

      setFolder(now);
      if (!now) {
        setFolderProblem(FOLDER_FORGOTTEN_TEXT);
        setIndex(emptySources());
        return;
      }
      await loadFolder(now);
    } catch {
      // empty
    }
  }, [loadFolder, setFolder, setIndex]);

  const chooseFolder = useCallback(async (): Promise<void> => {
    try {
      const chosen = await askFolder();

      if (!chosen) return;

      setFolder(chosen);
      await loadFolder(chosen);
    } catch (error) {
      setFolderProblem(`No folder could be chosen: ${errorText(error) || "the OS refused it"}.`);
    }
  }, [loadFolder, setFolder]);

  useEffect(() => {
    mountedRef.current = true;
    onFolderRefused(() => {
      checkFolder().catch(() => {
          // empty
        });
    });

    return () => {
      mountedRef.current = false;
      onFolderRefused();
    };
  }, [checkFolder]);

  useEffect(
    () => () => {
      indexingRef.current.forEach((controller) => controller.abort());
      sourcesRef.current.forEach((source) => source.db?.close());
    },
    []
  );

  useEffect((): (() => void) | undefined => {
    if (!inOs()) return undefined;

    const given = grantedFolder();

    setFolder(given);

    const openLinked = async (named: { address: string; title?: string }): Promise<void> => {
      const opened = await openAddress(named.address, linkStem(named.title));

      if (opened) setLaunchOpened(opened.record.id);
    };

    const stopLaunch = os().on("launch", ({ arguments: told, file, link, uploads }) => {
      const named = file ? undefined : linkedOf(link, told);
      const start = async (): Promise<void> => {
        if (given) await loadFolder(given);
        if (named) setFromLink(true);
        setLaunched(true);
        if (Array.isArray(uploads) && uploads.length > 0) {
          await finishUploads(uploads);
        }
        if (file) {
          const opened = await openPicked(file, addressIn(told), true);

          if (opened) setLaunchOpened(opened.record.id);
        } else if (named) {
          await openLinked(named);
        }
      };

      start().catch(() => setLaunched(true));
    });
    const stopLink = os().on("link", ({ link }) => {
      const named = linkedOf(link);

      if (!named) return;
      setFromLink(true);
      openLinked(named).catch(() => {
        // empty
      });
    });
    const stopOpen = os().on("open-file", ({ arguments: told, file }) => {
      openPicked(file, addressIn(told), true)
        .then((opened) => {
          if (opened) setLaunchOpened(opened.record.id);
        })
        .catch(() => {
          // empty
        });
    });

    return () => {
      stopLaunch();
      stopLink();
      stopOpen();
    };
  }, [finishUploads, loadFolder, openAddress, openPicked, setFolder]);

  return {
    addVersion,
    cancelDownload,
    chooseFolder,
    clearProblem,
    clearRecent,
    downloading,
    exportBytes,
    exportSource,
    folder: shownFolder,
    folderProblem,
    index: shownIndex,
    launched,
    launchOpened,
    needsFolder: launched && !shownFolder && !fromLink && inOs() && mayAskFolder(),
    noteQuery,
    openAddress,
    openLocalFile,
    openPicked,
    openRecord,
    pickInOs,
    problem,
    redownload,
    refresh,
    reindex,
    removeSource,
    saveSource,
    saveSourceAs,
    setInSearch,
    sources: shownSources,
  };
};

export default useSources;
