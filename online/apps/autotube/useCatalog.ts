import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type Catalog,
  cleanText,
  MAX_TITLE_LENGTH,
  type SavedCatalog,
} from "apps/autotube/catalog";
import { CatalogFile, type CatalogShown } from "apps/autotube/catalogFile";
import {
  askFolder,
  FOLDER_CATALOG,
  folderChoiceOf,
  folderChoiceText,
  freeName,
  grantedFolder,
  isPlainPath,
  mayAskFolder,
  newFolderCatalog,
  onFolderRefused,
  ownBuffer,
  setWindowFolder,
} from "apps/autotube/folder";
import { autonomiAddressOf } from "apps/autotube/format";
import { type Learned } from "apps/autotube/held";
import {
  errorText,
  inOs,
  os,
  type OsFolder,
  type OsLink,
  type PickedFile,
  pickSave,
  type UploadOutcome,
} from "apps/autotube/os";
import { readStored, writeStored } from "apps/autotube/storage";


export const LAST_CATALOG_KEY = "lastCatalogue";
export const FOLDER_CATALOG_KEY = "folderCatalogue";
export const NO_CATALOG_TEXT = "No catalog is open.";
export const NO_FOLDER_TEXT = "AutoTube has no folder.";
export const FOLDER_FORGOTTEN_TEXT =
  "AutoTube's folder was forgotten in the App Store: choose a folder.";
export const folderChangedText = (folder: string, before: string): string =>
  `AutoTube's folder was changed in the App Store to ${folder}; the catalog in ${before} stays there.`;
export const folderProblemText = (error: unknown): string =>
  `AutoTube could not open its catalog in the folder: ${errorText(error) || "the OS refused it"}.`;

export type SavedFile = { handle: string; inFolder?: string; name: string };

export type OpenedLink = OsLink & { serial: number };

export type CatalogHandle = CatalogShown & {
  change: (change: (current: Catalog) => Catalog) => Promise<SavedCatalog>;
  checkFolder: () => Promise<void>;
  chooseFolder: () => Promise<void>;
  file?: CatalogFile;
  folder?: OsFolder;
  folderNotice?: string;
  folderProblem?: string;
  inFolder?: string;
  lastName?: string;
  lastOutsideFolder?: string;
  launched: boolean;
  launchUploads: readonly UploadOutcome[];
  learn: (key: string, learned: Learned) => void;
  name?: string;
  needsFolder: boolean;
  open: (file: PickedFile, made?: boolean) => void;
  openedLink?: OpenedLink;
  openFolderFile: (path: string) => Promise<void>;
  openSaved: (saved: SavedFile, bytes: Uint8Array) => void;
  reload: () => Promise<void>;
  saveNew: (name: string, bytes: Uint8Array) => Promise<null | SavedFile>;
};

const NONE: CatalogShown = { loading: false, readOnly: false };
const NO_UPLOADS: readonly UploadOutcome[] = [];

const NOTHING = (): void => {
  // empty
};

const addressIn = (given?: unknown): string | undefined =>
  (Array.isArray(given) ? given : [])
    .map((argument) =>
      typeof argument === "string" ? autonomiAddressOf(argument) : undefined
    )
    .find((address) => address !== undefined);

const linkedAddress = (value: unknown): string | undefined =>
  typeof value === "string" ? autonomiAddressOf(value) : undefined;

const linkOf = (link: unknown, given?: unknown): OsLink | undefined => {
  const named =
    typeof link === "object" && link !== null
      ? (link as Record<string, unknown>)
      : {};
  const address = linkedAddress(named.address);
  const playlist = linkedAddress(named.playlist);

  if (address === undefined && playlist === undefined) {
    const told = addressIn(given);

    return told === undefined ? undefined : { address: told };
  }

  const { start, title } = named;
  const name =
    typeof title === "string" ? cleanText(title, MAX_TITLE_LENGTH) : "";

  return {
    ...(address !== undefined && { address }),
    ...(playlist !== undefined && { playlist }),
    ...(typeof start === "number" &&
      Number.isFinite(start) &&
      start >= 0 && { start: Math.floor(start) }),
    ...(name !== "" && { title: name }),
  };
};

const chosenLastIn = (folder: OsFolder): string | undefined => {
  const kept = folderChoiceOf(readStored(FOLDER_CATALOG_KEY));

  return kept?.folder === folder.folder && isPlainPath(kept.path)
    ? kept.path
    : undefined;
};

const hasEntry = (folder: OsFolder, path: string): Promise<boolean> =>
  folder.stat(path).then(
    () => true,
    () => false
  );

const hasFile = (folder: OsFolder, path: string): Promise<boolean> =>
  folder.stat(path).then(
    ({ kind }) => kind === "file",
    () => false
  );

const folderCatalogFile = (
  folder: OsFolder,
  path: string,
  handle: string,
  onGone: () => void,
  bytes?: Uint8Array
): CatalogFile =>
  new CatalogFile({
    backup: async (before) => {
      await folder.write(`${path}.bak`, ownBuffer(before));
    },
    bytes,
    handle,
    made: true,
    name: path.slice(path.lastIndexOf("/") + 1),
    onGone,
  });

const useCatalog = (): CatalogHandle => {
  const [file, setFile] = useState<CatalogFile>();
  const [launched, setLaunched] = useState(() => !inOs());
  const [lastName, setLastName] = useState(() => readStored(LAST_CATALOG_KEY));
  const [openedLink, setOpenedLink] = useState<OpenedLink>();
  const linksRef = useRef(0);
  const [launchUploads, setLaunchUploads] = useState(NO_UPLOADS);
  const [folder, setFolder] = useState<OsFolder>();
  const [inFolder, setInFolder] = useState<string>();
  const [folderProblem, setFolderProblem] = useState<string>();
  const [folderNotice, setFolderNotice] = useState<string>();
  const [opening, setOpening] = useState(false);
  const folderRef = useRef<OsFolder>(undefined);
  const checkingRef = useRef(false);
  const checkFolderRef = useRef<() => Promise<void>>(undefined);
  const folderGone = useCallback((): void => {
    checkFolderRef.current?.();
  }, []);
  const heardLink = useCallback((named?: OsLink): void => {
    if (!named) return;

    linksRef.current += 1;
    setOpenedLink({ ...named, serial: linksRef.current });
  }, []);

  folderRef.current = folder;

  const show = useCallback(
    (shown: CatalogFile, where?: { folder: string; path: string }): void => {
      setFile(shown);
      setInFolder(where?.path);
      setLaunched(true);
      setLastName(shown.name);
      writeStored(LAST_CATALOG_KEY, shown.name);
      if (where) writeStored(FOLDER_CATALOG_KEY, folderChoiceText(where));
    },
    []
  );
  const open = useCallback(
    (given: PickedFile, made = false): void => {
      const at = folderRef.current;
      const place = given.inFolder;
      const showGiven = (): void =>
        show(
          new CatalogFile({
            bytes: given.bytes,
            handle: given.handle,
            made,
            name: given.name,
          })
        );

      if (!at || place?.folder !== at.folder || !isPlainPath(place.path)) {
        showGiven();
        return;
      }

      const showInFolder = async (): Promise<void> => {
        let handle: string;

        try {
          ({ handle } = await at.fileHandle(place.path));
        } catch {
          showGiven();
          return;
        }

        show(
          folderCatalogFile(
            at,
            place.path,
            handle,
            folderGone,
            new Uint8Array(given.bytes)
          ),
          { folder: at.folder, path: place.path }
        );
      };

      showInFolder();
    },
    [folderGone, show]
  );
  const openInFolder = useCallback(
    async (given: OsFolder): Promise<void> => {
      setOpening(true);
      setFolderProblem(undefined);

      try {
        const last = chosenLastIn(given);
        const path =
          last && (await hasFile(given, last)) ? last : FOLDER_CATALOG;

        if (!(await hasEntry(given, path))) {
          await given.write(path, ownBuffer(newFolderCatalog()), {
            overwrite: false,
          });
        }

        const { handle } = await given.fileHandle(path);

        show(folderCatalogFile(given, path, handle, folderGone), {
          folder: given.folder,
          path,
        });
      } catch (error) {
        setFolderProblem(folderProblemText(error));
        setLaunched(true);
      } finally {
        setOpening(false);
      }
    },
    [folderGone, show]
  );
  const checkFolder = useCallback(async (): Promise<void> => {
    const was = folderRef.current;

    if (!was || checkingRef.current || !inOs()) return;

    checkingRef.current = true;

    try {
      const [now] = await os().folders.granted();

      if (now?.folder === was.folder && now.handle === was.handle) return;

      folderRef.current = now;
      setWindowFolder(now);
      setFolder(now);
      setFolderNotice(undefined);

      if (!now) {
        setFile(undefined);
        setInFolder(undefined);
        setFolderProblem(FOLDER_FORGOTTEN_TEXT);
        return;
      }

      await openInFolder(now);
      if (now.folder !== was.folder) {
        setFolderNotice(folderChangedText(now.folder, was.folder));
      }
    } catch {
      // empty
    } finally {
      checkingRef.current = false;
    }
  }, [openInFolder]);

  checkFolderRef.current = checkFolder;

  useEffect(() => {
    onFolderRefused(folderGone);

    return () => onFolderRefused();
  }, [folderGone]);

  const chooseFolder = useCallback(async (): Promise<void> => {
    try {
      const chosen = await askFolder();

      if (!chosen) return;

      setWindowFolder(chosen);
      setFolder(chosen);
      setFolderNotice(undefined);
      await openInFolder(chosen);
    } catch (error) {
      setFolderProblem(
        `No folder could be chosen: ${errorText(error) || "the OS refused it"}.`
      );
    }
  }, [openInFolder]);

  useEffect((): (() => void) | undefined => {
    if (!inOs()) return undefined;

    const given = grantedFolder();

    setWindowFolder(given);
    setFolder(given);

    const stopLaunch = os().on(
      "launch",
      ({ arguments: told, file: launchFile, link, uploads }) => {
        heardLink(linkOf(link, told));
        if (Array.isArray(uploads)) setLaunchUploads(uploads);
        if (launchFile) {
          open(launchFile);
        } else if (given) {
          openInFolder(given);
        } else {
          setLaunched(true);
        }
      }
    );
    const stopOpen = os().on("open-file", ({ file: other }) => open(other));
    const stopLink = os().on("link", ({ link }) => heardLink(linkOf(link)));

    return () => {
      stopLaunch();
      stopOpen();
      stopLink();
    };
  }, [heardLink, open, openInFolder]);

  const saveNew = useCallback(
    async (name: string, bytes: Uint8Array): Promise<null | SavedFile> => {
      if (folder) {
        const path = await freeName(folder, name);
        const { written } = await folder.write(path, ownBuffer(bytes), {
          overwrite: false,
        });

        if (!written) throw new Error(`${path} is taken`);

        const { handle } = await folder.fileHandle(path);

        return { handle, inFolder: path, name: path };
      }

      const saved = await pickSave(name, bytes, "application/json");

      return saved && { handle: saved.handle, name: saved.name };
    },
    [folder]
  );
  const openSaved = useCallback(
    (saved: SavedFile, bytes: Uint8Array): void => {
      if (saved.inFolder !== undefined && folder) {
        show(
          folderCatalogFile(
            folder,
            saved.inFolder,
            saved.handle,
            folderGone,
            bytes
          ),
          { folder: folder.folder, path: saved.inFolder }
        );
      } else {
        open(
          {
            bytes: new Uint8Array(bytes).buffer,
            handle: saved.handle,
            name: saved.name,
          },
          true
        );
      }
    },
    [folder, folderGone, open, show]
  );
  const openFolderFile = useCallback(
    async (path: string): Promise<void> => {
      if (!folder) throw new Error(NO_FOLDER_TEXT);

      const { handle } = await folder.fileHandle(path);

      show(folderCatalogFile(folder, path, handle, folderGone), {
        folder: folder.folder,
        path,
      });
    },
    [folder, folderGone, show]
  );

  const subscribe = useCallback(
    (listener: () => void): (() => void) =>
      file ? file.subscribe(listener) : NOTHING,
    [file]
  );
  const getState = useCallback(
    (): CatalogShown => (file ? file.getState() : NONE),
    [file]
  );
  const shown = useSyncExternalStore(subscribe, getState, getState);
  const change = useCallback(
    (changeOf: (current: Catalog) => Catalog): Promise<SavedCatalog> =>
      file
        ? file.change(changeOf)
        : Promise.resolve({ problem: NO_CATALOG_TEXT, state: "refused" }),
    [file]
  );
  const learn = useCallback(
    (key: string, learned: Learned): void => file?.learn(key, learned),
    [file]
  );
  const reload = useCallback(
    (): Promise<void> => (file ? file.reload() : Promise.resolve()),
    [file]
  );

  return {
    ...shown,
    change,
    checkFolder,
    chooseFolder,
    file,
    folder,
    folderNotice,
    folderProblem,
    inFolder: file ? inFolder : undefined,
    lastName,
    lastOutsideFolder:
      lastName !== undefined &&
      lastName !==
        folderChoiceOf(readStored(FOLDER_CATALOG_KEY))?.path.split("/").pop()
        ? lastName
        : undefined,
    launched,
    launchUploads,
    learn,
    loading: file ? shown.loading : !launched || opening,
    name: file?.name,
    needsFolder:
      launched && !opening && !file && !folder && inOs() && mayAskFolder(),
    open,
    openedLink,
    openFolderFile,
    openSaved,
    reload,
    saveNew,
  };
};

export default useCatalog;
