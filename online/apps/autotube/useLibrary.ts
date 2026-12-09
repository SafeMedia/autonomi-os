import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Catalog, sourceKey } from "apps/autotube/catalog";
import {
  type DefaultCatalog,
  hasDefaults,
  hideDefault,
  onDefaultsChange,
  readDefaults,
  showDefault,
} from "apps/autotube/defaults";
import {
  applyLearned,
  defaultsLearned,
  type HeldEntry,
  type Learned,
} from "apps/autotube/held";
import { type Library, mergeLibrary } from "apps/autotube/library";
import { type CatalogHandle } from "apps/autotube/useCatalog";


export type LibraryHandle = Library & {
  defaults: readonly DefaultCatalog[];
  hide: (id: string) => Promise<void>;
  keepApart: (key: string, learned: Learned) => boolean;
  learn: (key: string, learned: Learned) => void;
  loading: boolean;
  show: (id: string) => Promise<void>;
  withDefaults: boolean;
};

const keysOf = (catalogs: readonly (Catalog | undefined)[]): Set<string> =>
  new Set(
    catalogs.flatMap(
      (catalog) => catalog?.videos.map(({ source }) => sourceKey(source)) ?? []
    )
  );

const withHidden =
  (id: string, hidden: boolean) =>
  (current: readonly DefaultCatalog[]): readonly DefaultCatalog[] =>
    current.map((listed) =>
      listed.id === id && listed.hidden !== hidden
        ? { ...listed, hidden }
        : listed
    );

const useLibrary = (catalog: CatalogHandle): LibraryHandle => {
  const [defaults, setDefaults] = useState<readonly DefaultCatalog[]>([]);
  const [loading, setLoading] = useState(hasDefaults);
  const [learned, setLearned] = useState<readonly HeldEntry[]>(() =>
    defaultsLearned.entries()
  );
  const { catalog: own, learn: learnOwn } = catalog;
  const readAgainRef = useRef<() => void>(undefined);

  useEffect((): (() => void) | undefined => {
    if (!hasDefaults()) return undefined;

    let asked = 0;
    let live = true;
    const read = (): void => {
      asked += 1;

      const mine = asked;

      readDefaults()
        .catch((): DefaultCatalog[] => [])
        .then((found) => {
          if (!live || mine !== asked) return;

          setDefaults(found);
          setLoading(false);
        });
    };

    readAgainRef.current = read;
    read();

    const stop = onDefaultsChange(read);

    return () => {
      live = false;
      readAgainRef.current = undefined;
      stop();
    };
  }, []);

  const shown = useMemo(
    () => defaults.filter(({ hidden }) => !hidden),
    [defaults]
  );
  const library = useMemo(
    () =>
      mergeLibrary(
        own,
        shown,
        (listed) => applyLearned(listed, learned).catalog
      ),
    [learned, own, shown]
  );
  const ownKeys = useMemo(() => keysOf([own]), [own]);
  const defaultKeys = useMemo(
    () => keysOf(defaults.map(({ catalog: listed }) => listed)),
    [defaults]
  );
  const keysRef = useRef({ defaultKeys, ownKeys });

  keysRef.current = { defaultKeys, ownKeys };

  const keepApart = useCallback((key: string, given: Learned): boolean => {
    const { defaultKeys: listed, ownKeys: owned } = keysRef.current;

    if (owned.has(key) || !listed.has(key)) return false;

    defaultsLearned.hold(key, given);
    setLearned(defaultsLearned.entries());

    return true;
  }, []);
  const learn = useCallback(
    (key: string, given: Learned): void => {
      if (!keepApart(key, given)) learnOwn(key, given);
    },
    [keepApart, learnOwn]
  );
  const hide = useCallback(async (id: string): Promise<void> => {
    await hideDefault(id);
    setDefaults(withHidden(id, true));
    readAgainRef.current?.();
  }, []);
  const show = useCallback(async (id: string): Promise<void> => {
    await showDefault(id);
    setDefaults(withHidden(id, false));
    readAgainRef.current?.();
  }, []);

  return useMemo(
    () => ({
      ...library,
      defaults,
      hide,
      keepApart,
      learn,
      loading,
      show,
      withDefaults:
        library.videoDefaults.size > 0 || library.playlistDefaults.size > 0,
    }),
    [defaults, hide, keepApart, learn, library, loading, show]
  );
};

export default useLibrary;
