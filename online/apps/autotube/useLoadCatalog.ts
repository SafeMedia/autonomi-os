import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Catalog,
  MAX_CATALOG_BYTES,
  parseCatalog,
} from "apps/autotube/catalog";
import {
  autonomiAddressOf,
  getFormattedSize,
  problemAfterColon,
} from "apps/autotube/format";
import { countsText } from "apps/autotube/functions";
import { READ_DENIED_TEXT } from "apps/autotube/media";
import {
  type AutonomiOptions,
  deniedText,
  errorCode,
  errorText,
  os,
} from "apps/autotube/os";
import { loadedName } from "apps/autotube/share";
import { type CatalogHandle } from "apps/autotube/useCatalog";


export const NOT_A_CATALOG_FILE_TEXT = (problem: string): string =>
  `That file is not a catalog AutoTube can use: ${problemAfterColon(problem)}`;
export const TOO_LARGE_FILE_TEXT =
  "That file is larger than 16 MB, more than a catalog may be.";
export const tooLargeText = (size: number): string =>
  `That file is ${getFormattedSize(size)}, more than a catalog may be (16 MB).`;
export const SAVE_LOADED_TEXT =
  "Downloaded. Save it where you choose, and AutoTube uses it as the catalog.";
export const saveFileText = (name: string, catalog: Catalog): string =>
  `${name} is a catalog of ${countsText(catalog.videos.length, catalog.playlists.length)}. Save it, and AutoTube uses it as the catalog.`;
export const FILE_NOT_READ_TEXT = "The file could not be read.";
export const READING_FILE_TEXT = "Reading the file…";
export const READING_SIZE_TEXT = "Reading the size of that file…";
export const DOWNLOADING_TEXT =
  "Downloading the catalog from the Autonomi network…";
export const loadQuestionText = (name: string, size: number): string =>
  `Download ${name} (${getFormattedSize(size)}) from the Autonomi network, save it where you choose and use it as the catalog?`;
export const nowUsingText = (name: string): string => `Now using ${name}.`;

export const readFailureText = (error: unknown): string => {
  if (errorCode(error) === "denied") {
    return deniedText(error, READ_DENIED_TEXT);
  }

  return errorText(error)
    ? `${errorText(error)}.`
    : "The file at that address could not be opened.";
};

export const loadFailureText = (error: unknown): string =>
  errorCode(error) === "too-large"
    ? TOO_LARGE_FILE_TEXT
    : readFailureText(error);

export const dialogFailureText = (what: string, error: unknown): string =>
  `${what}: ${errorText(error) || "the OS refused it"}.`;

export const resolveAddress = async (
  address: string,
  options?: AutonomiOptions
): Promise<string> => {
  const { pointer } = os().autonomi;

  if (typeof pointer?.resolve !== "function") return address;

  try {
    const { address: target } = await pointer.resolve(address, options);

    return (typeof target === "string" && autonomiAddressOf(target)) || address;
  } catch {
    return address;
  }
};

export const headCatalog = async (
  address: string,
  options?: AutonomiOptions
): Promise<{ address: string; size: number }> => {
  const at = await resolveAddress(address, options);
  const { size } = await os().autonomi.head(at, options);

  return { address: at, size };
};

export const catalogOf = (
  bytes: Uint8Array
): { catalog: Catalog } | { problem: string } => {
  if (bytes.length > MAX_CATALOG_BYTES) return { problem: TOO_LARGE_FILE_TEXT };

  const parsed = parseCatalog(new TextDecoder().decode(bytes));

  return "problem" in parsed
    ? { problem: NOT_A_CATALOG_FILE_TEXT(parsed.problem) }
    : { catalog: parsed.catalog };
};

export const downloadCatalog = async (
  address: string,
  options?: AutonomiOptions
): Promise<{ bytes: Uint8Array; catalog: Catalog } | { problem: string }> => {
  const { bytes } = await os().autonomi.download(address, {
    ...options,
    maxBytes: MAX_CATALOG_BYTES,
  });
  const read = new Uint8Array(bytes);
  const checked = catalogOf(read);

  return "problem" in checked
    ? checked
    : { bytes: read, catalog: checked.catalog };
};

export type Loading =
  | { address: string; name: string; size: number; state: "asking" }
  | { bytes: Uint8Array; name: string; state: "ready"; text: string }
  | { state: "done"; text: string }
  | { state: "downloading" }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "reading"; text: string };

export type LoadCatalogHandle = {
  askToLoad: (text: string) => Promise<void>;
  cancel: () => void;
  chooseFile: (file: File) => Promise<void>;
  load: () => Promise<void>;
  loading: Loading;
  saveLoaded: () => Promise<boolean>;
};

const useLoadCatalog = ({
  openSaved,
  saveNew,
}: Pick<CatalogHandle, "openSaved" | "saveNew">): LoadCatalogHandle => {
  const [loading, setLoading] = useState<Loading>({ state: "idle" });
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const askToLoad = useCallback(async (text: string): Promise<void> => {
    const address = autonomiAddressOf(text);

    if (!address) return;

    setLoading({ state: "reading", text: READING_SIZE_TEXT });

    try {
      const { address: at, size } = await headCatalog(address);

      if (!mountedRef.current) return;

      setLoading(
        size > MAX_CATALOG_BYTES
          ? { state: "failed", text: TOO_LARGE_FILE_TEXT }
          : { address: at, name: loadedName(address), size, state: "asking" }
      );
    } catch (error) {
      if (mountedRef.current) {
        setLoading({ state: "failed", text: readFailureText(error) });
      }
    }
  }, []);

  const load = useCallback(async (): Promise<void> => {
    if (loading.state !== "asking") return;

    const { address, name } = loading;

    setLoading({ state: "downloading" });

    try {
      const read = await downloadCatalog(address);

      if (!mountedRef.current) return;

      setLoading(
        "problem" in read
          ? { state: "failed", text: read.problem }
          : { bytes: read.bytes, name, state: "ready", text: SAVE_LOADED_TEXT }
      );
    } catch (error) {
      if (mountedRef.current) {
        setLoading({ state: "failed", text: loadFailureText(error) });
      }
    }
  }, [loading]);

  const chooseFile = useCallback(async (file: File): Promise<void> => {
    if (file.size > MAX_CATALOG_BYTES) {
      setLoading({ state: "failed", text: TOO_LARGE_FILE_TEXT });
      return;
    }

    setLoading({ state: "reading", text: READING_FILE_TEXT });

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());

      if (!mountedRef.current) return;

      const read = catalogOf(bytes);

      setLoading(
        "problem" in read
          ? { state: "failed", text: read.problem }
          : {
              bytes,
              name: file.name,
              state: "ready",
              text: saveFileText(file.name, read.catalog),
            }
      );
    } catch {
      if (mountedRef.current) {
        setLoading({ state: "failed", text: FILE_NOT_READ_TEXT });
      }
    }
  }, []);

  const saveLoaded = useCallback(async (): Promise<boolean> => {
    if (loading.state !== "ready") return false;

    const { bytes, name } = loading;

    try {
      const saved = await saveNew(name, bytes);

      if (!saved) return false;

      openSaved(saved, bytes);
      if (mountedRef.current) {
        setLoading({ state: "done", text: nowUsingText(saved.name) });
      }

      return true;
    } catch (error) {
      if (mountedRef.current) {
        setLoading({
          state: "failed",
          text: dialogFailureText("The catalog was not saved", error),
        });
      }

      return false;
    }
  }, [loading, openSaved, saveNew]);

  const cancel = useCallback((): void => setLoading({ state: "idle" }), []);

  return { askToLoad, cancel, chooseFile, load, loading, saveLoaded };
};

export default useLoadCatalog;
