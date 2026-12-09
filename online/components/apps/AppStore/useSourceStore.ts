import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  contentTypeOf,
  loadSourceArchives,
  type SourceArchive,
  type SourceCatalog,
  type SourceDownloadState,
} from "components/apps/AppStore/sourceArchives";
import {
  type AutonomiSaveStream,
  openAutonomiSaveStream,
} from "utils/apps/autonomiSaveStream";


type Running = {
  controller: AbortController;
  id: string;
  stream?: AutonomiSaveStream;
};

let state: SourceDownloadState | undefined;
let running: Running | undefined;
const listeners = new Set<() => void>();

const set = (next: SourceDownloadState | undefined): void => {
  state = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

const getSnapshot = (): SourceDownloadState | undefined => state;

const getServerSnapshot = (): undefined => undefined;

const nameOf = (error: unknown): unknown =>
  typeof error === "object" && error !== null
    ? (error as { name?: unknown }).name
    : undefined;

const failureText = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message
    : "the download failed";

export const downloadSourceArchive = async (
  archive: SourceArchive
): Promise<void> => {
  if (running) return;

  const controller = new AbortController();
  const current: Running = { controller, id: archive.id };
  const active = {
    id: archive.id,
    kind: "active" as const,
    served: 0,
    size: archive.size,
  };

  running = current;
  set({ ...active, phase: "connecting" });

  try {
    const stream = await openAutonomiSaveStream(archive.autonomi, {
      contentType: contentTypeOf(archive.fileName),
      name: archive.fileName,
      onProgress: (served) => {
        if (running === current) {
          set({ ...active, phase: "downloading", served });
        }
      },
      signal: controller.signal,
      size: archive.size,
    });

    current.stream = stream;
    if (controller.signal.aborted) stream.close();
    else {
      set({ ...active, phase: "starting" });
      stream.start();
    }

    await stream.served;
    set({ id: archive.id, kind: "done", size: archive.size });
  } catch (error) {
    set(
      nameOf(error) === "AbortError"
        ? { id: archive.id, kind: "cancelled" }
        : { id: archive.id, kind: "failed", message: failureText(error) }
    );
  } finally {
    if (running === current) running = undefined;
  }
};

export const cancelSourceDownload = (): void => {
  running?.controller.abort();
  running?.stream?.close();
};

export const dismissSourceDownload = (): void => {
  if (state && state.kind !== "active") set(undefined);
};

export const resetSourceStore = (): void => {
  cancelSourceDownload();
  running = undefined;
  set(undefined);
};

export type SourceStore = {
  archives: SourceArchive[];
  cancel: () => void;
  dismiss: () => void;
  download?: SourceDownloadState;
  failed: boolean;
  leftOut: number;
  loading: boolean;
  shown?: string;
  start: (archive: SourceArchive) => void;
  toggleDetails: (id: string) => void;
};

const useSourceStore = (refreshKey = 0): SourceStore => {
  const [catalog, setCatalog] = useState<SourceCatalog>();
  const [shown, setShown] = useState<string>();
  const download = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  useEffect(() => {
    let live = true;

    setCatalog(undefined);
    loadSourceArchives()
      .then((read) => {
        if (live) setCatalog(read);
      })
      .catch(() => {
        if (live) setCatalog({ archives: [], failed: true, leftOut: 0 });
      });

    return () => {
      live = false;
    };
  }, [refreshKey]);

  const start = useCallback((archive: SourceArchive): void => {
    downloadSourceArchive(archive).catch(() => {
      // empty
    });
  }, []);
  const toggleDetails = useCallback(
    (id: string): void =>
      setShown((current) => (current === id ? undefined : id)),
    []
  );

  return {
    archives: catalog?.archives ?? [],
    cancel: cancelSourceDownload,
    dismiss: dismissSourceDownload,
    download,
    failed: catalog?.failed ?? false,
    leftOut: catalog?.leftOut ?? 0,
    loading: catalog === undefined,
    shown,
    start,
    toggleDetails,
  };
};

export default useSourceStore;
