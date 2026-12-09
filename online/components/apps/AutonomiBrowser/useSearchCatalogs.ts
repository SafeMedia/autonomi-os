import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  entriesOf,
  type SearchEntry,
} from "components/apps/AutonomiBrowser/search";
import {
  CHANGES_SETTLE_MS,
  defaultSearchCatalogs,
  ownSearchCatalogs,
  type SearchCatalog,
  touchesSearchCatalogs,
} from "components/apps/AutonomiBrowser/searchCatalogs";
import { useFileSystemActions } from "contexts/fileSystem";
import { subscribeFileChanges } from "contexts/fileSystem/fileChanges";
import useHiddenCatalogs from "hooks/useHiddenCatalogs";
import { catalogKey } from "utils/apps/defaultCatalogs";


export type SearchCatalogs = {
  catalogs: SearchCatalog[];
  entries: SearchEntry[];
  hidden: SearchCatalog[];
  ready: boolean;
  refresh: () => Promise<void>;
};

let lastRead: { defaults: SearchCatalog[]; own: SearchCatalog[] } | undefined;

export const resetSearchCatalogs = (): void => {
  lastRead = undefined;
};

const isHidden = (
  hidden: ReadonlySet<string>,
  { defaultCatalog }: SearchCatalog
): boolean =>
  defaultCatalog !== undefined &&
  hidden.has(catalogKey(defaultCatalog.app, defaultCatalog.id));

const useSearchCatalogs = (): SearchCatalogs => {
  const fs = useFileSystemActions();
  const hiddenKeys = useHiddenCatalogs();
  const [defaults, setDefaults] = useState<SearchCatalog[]>(
    () => lastRead?.defaults ?? []
  );
  const [own, setOwn] = useState<SearchCatalog[]>(() => lastRead?.own ?? []);
  const [ready, setReady] = useState(false);
  const mountedRef = useRef(false);

  const refresh = useCallback(async (): Promise<void> => {
    const [shipped, found] = await Promise.all([
      defaultSearchCatalogs(),
      ownSearchCatalogs(fs),
    ]);

    lastRead = { defaults: shipped, own: found };

    if (!mountedRef.current) return;

    setDefaults(shipped);
    setOwn(found);
    setReady(true);
  }, [fs]);

  useEffect(() => {
    mountedRef.current = true;
    refresh().catch(() => {
      // empty
    });

    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  useEffect(() => {
    let timer = 0;
    const stop = subscribeFileChanges((change) => {
      if (!touchesSearchCatalogs(change)) return;

      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        refresh().catch(() => {
          // empty
        });
      }, CHANGES_SETTLE_MS);
    });

    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [refresh]);

  const catalogs = useMemo(
    () => [
      ...defaults.filter((catalog) => !isHidden(hiddenKeys, catalog)),
      ...own,
    ],
    [defaults, hiddenKeys, own]
  );
  const hidden = useMemo(
    () => defaults.filter((catalog) => isHidden(hiddenKeys, catalog)),
    [defaults, hiddenKeys]
  );
  const entries = useMemo(() => entriesOf(catalogs), [catalogs]);

  return { catalogs, entries, hidden, ready, refresh };
};

export default useSearchCatalogs;
