import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_CATALOG_BYTES, parseCatalog } from "apps/automusic/catalog";
import {
  getFormattedSize,
  portableName,
  problemAfterColon,
} from "apps/automusic/format";
import {
  errorCode,
  errorSize,
  errorText,
  os,
  resolvedAddress,
} from "apps/automusic/os";
import { loadedName } from "apps/automusic/share";
import { type CatalogHandle } from "apps/automusic/useCatalog";


export const MAX_CATALOG_MB = MAX_CATALOG_BYTES / 1024 ** 2;
export const TOO_LARGE_FILE_TEXT = `That file is larger than ${MAX_CATALOG_MB} MB, more than a catalog may be.`;
export const tooLargeCatalogText = (size: number): string =>
  `That file is ${getFormattedSize(size)}, larger than a catalog may be (${MAX_CATALOG_MB} MB).`;
export const notACatalogText = (problem: string): string =>
  `That file is not a catalog AutoMusic reads: ${problemAfterColon(problem).replace(/\.$/, "")}.`;
export const loadQuestionText = (name: string, size: number): string =>
  `Download it (${getFormattedSize(size)}) and save it as ${name}?`;
export const nowUsingText = (name: string): string => `Now using ${name}.`;
export const READING_SIZE_TEXT = "Asking the OS for its size…";
export const DOWNLOADING_TEXT = "Downloading…";
export const READING_FILE_TEXT = "Reading the file…";
export const SAVING_TEXT = "Saving…";
export const NOT_READ_TEXT = "The file at that address could not be read.";
export const CATALOG_FILE_TYPES = ".json,application/json";

export const dialogFailureText = (what: string, error: unknown): string =>
  `${what}: ${errorText(error) || "the OS refused it"}.`;

export const readFailureText = (error: unknown): string => {
  switch (errorCode(error)) {
    case "too-large": {
      const size = errorSize(error);

      return size === undefined
        ? TOO_LARGE_FILE_TEXT
        : tooLargeCatalogText(size);
    }
    case "busy":
      return "AutoMusic is reading another file for you: try again in a moment.";
    default:
      return errorText(error) ? `${errorText(error)}.` : NOT_READ_TEXT;
  }
};

export const savedFileName = (name: string): string => {
  const safe = portableName(name) ?? "catalog.json";

  return /\.json$/i.test(safe) ? safe : `${safe}.json`;
};

export type LoadState =
  | { address: string; name: string; size: number; state: "asking" }
  | { bytes: Uint8Array; name: string; state: "downloaded" }
  | { state: "checking" }
  | { state: "done"; text: string }
  | { state: "downloading" }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "reading" }
  | { state: "saving" };

export type LoadCatalog = {
  askToLoad: (address: string) => Promise<void>;
  cancel: () => void;
  load: (andUse?: boolean) => Promise<void>;
  loading: LoadState;
  openBytes: (name: string, bytes: Uint8Array) => Promise<void>;
  openFile: (file: File) => Promise<void>;
  saveLoaded: () => Promise<void>;
};

export const busyText = (loading: LoadState): string | undefined => {
  switch (loading.state) {
    case "reading":
      return READING_SIZE_TEXT;
    case "downloading":
      return DOWNLOADING_TEXT;
    case "checking":
      return READING_FILE_TEXT;
    case "saving":
      return SAVING_TEXT;
    default:
      return undefined;
  }
};

const useLoadCatalog = (
  catalog: Pick<CatalogHandle, "openSaved" | "saveNew">
): LoadCatalog => {
  const { openSaved, saveNew } = catalog;
  const [loading, setLoading] = useState<LoadState>({ state: "idle" });
  const mountedRef = useRef(false);
  const runRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const start = useCallback((state: LoadState): number => {
    runRef.current += 1;
    setLoading(state);

    return runRef.current;
  }, []);
  const say = useCallback((run: number, state: LoadState): void => {
    if (mountedRef.current && run === runRef.current) setLoading(state);
  }, []);

  const saveAndUse = useCallback(
    async (run: number, name: string, bytes: Uint8Array): Promise<void> => {
      say(run, { state: "saving" });

      try {
        const saved = await saveNew(name, bytes);

        if (!saved) {
          say(run, { state: "idle" });
          return;
        }

        openSaved(saved, bytes);
        say(run, { state: "done", text: nowUsingText(saved.name) });
      } catch (error) {
        say(run, {
          state: "failed",
          text: dialogFailureText("The catalog was not saved", error),
        });
      }
    },
    [openSaved, say, saveNew]
  );

  const askToLoad = useCallback(
    async (address: string): Promise<void> => {
      const run = start({ state: "reading" });

      try {
        const resolved = await resolvedAddress(address);
        const { size } = await os().autonomi.head(resolved);

        say(
          run,
          size > MAX_CATALOG_BYTES
            ? { state: "failed", text: tooLargeCatalogText(size) }
            : {
                address: resolved,
                name: loadedName(address),
                size,
                state: "asking",
              }
        );
      } catch (error) {
        say(run, { state: "failed", text: readFailureText(error) });
      }
    },
    [say, start]
  );

  const load = useCallback(
    async (andUse = false): Promise<void> => {
      if (loading.state !== "asking") return;

      const { address, name } = loading;
      const run = start({ state: "downloading" });

      try {
        const { bytes } = await os().autonomi.download(address, {
          maxBytes: MAX_CATALOG_BYTES,
        });
        const read = new Uint8Array(bytes);
        const parsed = parseCatalog(new TextDecoder().decode(read));

        if ("problem" in parsed) {
          say(run, { state: "failed", text: notACatalogText(parsed.problem) });
        } else if (andUse) {
          await saveAndUse(run, name, read);
        } else {
          say(run, { bytes: read, name, state: "downloaded" });
        }
      } catch (error) {
        say(run, { state: "failed", text: readFailureText(error) });
      }
    },
    [loading, saveAndUse, say, start]
  );

  const saveLoaded = useCallback(async (): Promise<void> => {
    if (loading.state !== "downloaded") return;

    await saveAndUse(start(loading), loading.name, loading.bytes);
  }, [loading, saveAndUse, start]);

  const openBytes = useCallback(
    async (name: string, bytes: Uint8Array): Promise<void> => {
      const run = start({ state: "checking" });

      if (bytes.length > MAX_CATALOG_BYTES) {
        say(run, { state: "failed", text: tooLargeCatalogText(bytes.length) });
        return;
      }

      const parsed = parseCatalog(new TextDecoder().decode(bytes));

      if ("problem" in parsed) {
        say(run, { state: "failed", text: notACatalogText(parsed.problem) });
        return;
      }

      await saveAndUse(run, name, bytes);
    },
    [saveAndUse, say, start]
  );

  const openFile = useCallback(
    async (file: File): Promise<void> => {
      if (file.size > MAX_CATALOG_BYTES) {
        start({ state: "failed", text: tooLargeCatalogText(file.size) });
        return;
      }

      const run = start({ state: "checking" });
      let bytes: Uint8Array;

      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch (error) {
        say(run, {
          state: "failed",
          text: `The file could not be read: ${errorText(error) || "it changed"}.`,
        });
        return;
      }

      if (run !== runRef.current) return;

      await openBytes(savedFileName(file.name), bytes);
    },
    [openBytes, say, start]
  );

  const cancel = useCallback((): void => {
    start({ state: "idle" });
  }, [start]);

  return { askToLoad, cancel, load, loading, openBytes, openFile, saveLoaded };
};

export default useLoadCatalog;
