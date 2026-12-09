import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type LinkedRead,
  readLinkedCatalog,
} from "components/system/Library/linked";
import {
  type LibraryCatalogRequest,
  type LibraryConfig,
  type LibraryRequest,
} from "components/system/Library/types";
import { useProcess, useProcessesActions } from "contexts/process";
import { showCatalog } from "utils/apps/defaultCatalogs";


export type LibraryLink = {
  done: () => void;
  item?: LibraryRequest;
  read?: LinkedRead;
  request?: LibraryCatalogRequest;
  retry: () => void;
};

type Kept = { read: LinkedRead; request: LibraryCatalogRequest };

const READING: LinkedRead = { state: "reading" };

const useLibraryLink = (id: string, config: LibraryConfig): LibraryLink => {
  const { libraryCatalog, libraryLinkedItem } = useProcess(id);
  const { argument } = useProcessesActions();
  const [kept, setKept] = useState<Kept>();
  const [item, setItem] = useState<LibraryRequest>();
  const reading = useRef<LibraryCatalogRequest>(undefined);
  const newCatalog =
    Boolean(libraryCatalog) && libraryCatalog !== kept?.request;
  const newItem = Boolean(libraryLinkedItem) && libraryLinkedItem !== item;

  if (newCatalog || newItem) {
    setKept(
      libraryCatalog
        ? newCatalog
          ? { read: READING, request: libraryCatalog }
          : kept
        : undefined
    );
    setItem(libraryLinkedItem);
  }

  useEffect(() => {
    if (libraryCatalog) argument(id, "libraryCatalog", undefined);
  }, [argument, id, libraryCatalog]);

  useEffect(() => {
    if (libraryLinkedItem) argument(id, "libraryLinkedItem", undefined);
  }, [argument, id, libraryLinkedItem]);

  useEffect(() => {
    if (kept?.read.state !== "reading" || reading.current === kept.request) {
      return;
    }

    const { request } = kept;

    reading.current = request;
    readLinkedCatalog(request, config).then((read) => {
      if (reading.current === request) reading.current = undefined;
      if (read.state === "default") {
        showCatalog(read.key);
        setKept((now) => (now?.request === request ? undefined : now));
        return;
      }
      setKept((now) => (now?.request === request ? { read, request } : now));
    });
  }, [config, kept]);

  const done = useCallback((): void => setKept(undefined), []);
  const retry = useCallback(
    (): void =>
      setKept((now) => (now ? { read: READING, request: now.request } : now)),
    []
  );

  return useMemo(
    () => ({ done, item, read: kept?.read, request: kept?.request, retry }),
    [done, item, kept, retry]
  );
};

export default useLibraryLink;
