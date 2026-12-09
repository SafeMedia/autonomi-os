import { useCallback, useEffect, useRef, useState } from "react";
import {
  type DefaultCatalog,
  hasDefaults,
  readDefaults,
} from "apps/automusic/defaults";
import { os } from "apps/automusic/os";


export const DEFAULTS_WAIT_MS = 10_000;
export const NO_DEFAULTS_TEXT =
  "The OS gives AutoMusic no default catalogs: update the OS.";

export type DefaultCatalogs = {
  catalogs: readonly DefaultCatalog[];
  hide: (id: string) => Promise<void>;
  loaded: boolean;
  show: (id: string) => Promise<void>;
};

const NONE: readonly DefaultCatalog[] = [];

const askHidden = async (id: string, hidden: boolean): Promise<void> => {
  const catalogs = hasDefaults() ? os().catalogs : undefined;

  if (!catalogs) throw new Error(NO_DEFAULTS_TEXT);

  await (hidden ? catalogs.hide(id) : catalogs.show(id));
};

const useDefaultCatalogs = (): DefaultCatalogs => {
  const [catalogs, setCatalogs] = useState(NONE);
  const [loaded, setLoaded] = useState(() => !hasDefaults());
  const knownRef = useRef(NONE);
  const askedRef = useRef(0);

  useEffect((): (() => void) | undefined => {
    if (!hasDefaults()) return undefined;

    let live = true;
    const read = (): void => {
      askedRef.current += 1;

      const asked = askedRef.current;

      readDefaults(knownRef.current)
        .then((given) => {
          if (!live || asked !== askedRef.current) return;

          knownRef.current = given;
          setCatalogs(given);
          setLoaded(true);
        })
        .catch(() => {
          if (live && asked === askedRef.current) setLoaded(true);
        });
    };
    const timer = window.setTimeout(() => setLoaded(true), DEFAULTS_WAIT_MS);

    read();

    const stop = os().catalogs?.onChange(read);

    return () => {
      live = false;
      window.clearTimeout(timer);
      stop?.();
    };
  }, []);

  const setHidden = useCallback(
    async (id: string, hidden: boolean): Promise<void> => {
      await askHidden(id, hidden);
      askedRef.current += 1;
      knownRef.current = knownRef.current.map((catalog) =>
        catalog.id === id ? { ...catalog, hidden } : catalog
      );
      setCatalogs(knownRef.current);
    },
    []
  );
  const hide = useCallback(
    (id: string): Promise<void> => setHidden(id, true),
    [setHidden]
  );
  const show = useCallback(
    (id: string): Promise<void> => setHidden(id, false),
    [setHidden]
  );

  return { catalogs, hide, loaded, show };
};

export default useDefaultCatalogs;
