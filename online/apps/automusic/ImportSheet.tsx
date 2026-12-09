import {
  type ChangeEvent,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  addTrack,
  albumsOf,
  type Catalog,
  type CatalogTrack,
  emptyCatalog,
  MAX_CATALOG_BYTES,
  newTrackId,
  parseCatalog,
  sourceKey,
} from "apps/automusic/catalog";
import { KEPT_AS_IT_WAS_TEXT } from "apps/automusic/catalogFile";
import Cover from "apps/automusic/Cover";
import { pictureCover, tagCover } from "apps/automusic/covers";
import {
  freeName,
  MAX_FOLDER_READ_BYTES,
  pathIn,
} from "apps/automusic/folder";
import {
  autonomiAddressOf,
  getFormattedSize,
  INVALID_ADDRESS_TEXT,
  plural,
  shortAddress,
  songCount,
} from "apps/automusic/format";
import { CloseIcon } from "apps/automusic/icons";
import { importCatalog, type ImportPlan } from "apps/automusic/importCatalog";
import { fileName } from "apps/automusic/localFiles";
import { describeFile, isPlayable, sentenceCase } from "apps/automusic/media";
import {
  formatOfType,
  headFormat,
  type MediaSignature,
} from "apps/automusic/mediaSignature";
import {
  canUploadFiles,
  deniedText,
  errorCode,
  errorSize,
  errorText,
  type FolderEntry,
  os,
  type OsFolder,
  pickOpen,
  resolvedAddress,
} from "apps/automusic/os";
import { type EntryFields, pendingPlace } from "apps/automusic/pendingUploads";
import { readTags, TAG_READ_BYTES, type Tags, tagsOfName } from "apps/automusic/tags";
import {
  AUDIO_TYPES,
  audioTypeOfName,
  isAudioName,
  PICTURE_TYPES,
  PUBLIC_NOTE,
  sizeProblem,
} from "apps/automusic/upload";
import UploadState from "apps/automusic/UploadState";
import { type CatalogHandle } from "apps/automusic/useCatalog";
import {
  CATALOG_FILE_TYPES,
  DOWNLOADING_TEXT,
  notACatalogText,
  readFailureText,
  READING_FILE_TEXT,
  READING_SIZE_TEXT,
  tooLargeCatalogText,
} from "apps/automusic/useLoadCatalog";
import useUpload, {
  isWritten,
  type UploadFileJob,
  type UploadStatus,
} from "apps/automusic/useUpload";


export const IMPORT_TITLE = "Add music";
export const FOLDER_TAB = "From the Music folder";
export const FILES_TAB = "From this computer";
export const ADDRESS_TAB = "By Autonomi address";
export const CATALOG_TAB = "A catalog";
export const NO_FOLDER_TEXT =
  "AutoMusic has no folder of its own: choose one in Settings › Library, and its songs can be added here.";
export const NO_CATALOG_OPEN_TEXT =
  "No catalog is open: choose a folder or open a catalog first.";
export const NO_FOLDER_SONGS_TEXT =
  "No songs in the folder yet: put MP3, FLAC, Ogg, Opus, M4A, AAC or WAV files in it.";
export const IN_LIBRARY_TEXT = "In the library";
export const ALL_LISTED_TEXT = "Those songs are in the library already.";
export const SELECT_ALL_NEW_LABEL = "Select all new";
export const CHOOSE_FILES_LABEL = "Choose files…";
export const CHOOSE_IN_OS_LABEL = "Choose a file in this OS…";
export const ADD_TO_FOLDER_LABEL = "Add to Music folder";
export const UPLOAD_LABEL = "Upload to Autonomi";
export const uploadAllLabel = (count: number): string =>
  `Upload all ${count} to Autonomi`;
export const UPLOAD_ALL_NOTE =
  "They go up together: the OS asks one price for all of them.";
export const ADDED_BY_PATH_LABEL = "Add";
export const CHECK_LABEL = "Check";
export const ADD_LABEL = "Add";
export const DEFAULT_TITLE = "Track";
export const CHECKING_TEXT = "Asking the OS for the file's type and size…";
export { INVALID_ADDRESS_TEXT } from "apps/automusic/format";
export const UNKNOWN_TYPE_TEXT =
  "The OS does not know the file's type: AutoMusic tells when it plays.";
export const TOO_LARGE_FOR_FOLDER_TEXT =
  "This file is larger than 1 GB, more than AutoMusic can copy into the folder.";
export const ADDED_TO_FOLDER_TEXT = "Added: it plays from the folder.";
export const ADDED_AT_ADDRESS_TEXT = "Uploaded, and added to the library.";
export const MAX_FOLDER_SONGS = 2000;
export const MAX_FOLDER_DEPTH = 4;
const MAX_FOLDERS_LISTED = 500;
export const moreSongsText = (count: number): string =>
  `And ${songCount(count)} more in the folder, not listed.`;
export const addLabel = (count: number): string => `Add ${songCount(count)}`;
export const readingText = (done: number, total: number): string =>
  `Reading ${done} of ${total}…`;
export const notASongText = (name: string, format?: MediaSignature): string =>
  `${name} is not a song file browsers play${format ? ` (${describeFile(format)})` : ""}.`;
export const notASongAtAddressText = (format?: MediaSignature): string =>
  `The file at that address is ${format ? describeFile(format) : "not a song"}, which AutoMusic does not play.`;
export const alreadyThereText = (title: string): string =>
  `${title} is in the library already, at this address.`;
export const checkedText = (format: MediaSignature | undefined, size: number): string =>
  `${format ? sentenceCase(describeFile(format)) : "A file"}, ${getFormattedSize(size)}.`;
export const skippedText = (count: number): string =>
  `${count} of them could not be read and ${count === 1 ? "was" : "were"} left out.`;
export const CATALOG_HELP_TEXT =
  "Every song of another catalog, with the albums and playlists it lists: one at an Autonomi address, a file of the OS, or a file of this computer. A song the catalog lists already is skipped.";
export const LOAD_CATALOG_LABEL = "Load";
export const CATALOG_IN_OS_LABEL = "A file of the OS…";
export const CATALOG_FILE_LABEL = "A file of this computer…";
export const CATALOG_ADDRESS_LABEL = "Autonomi address of a catalog";
export const CATALOG_FILE_FIELD_LABEL = "Catalog file of this computer";
export const FOLLOWING_TEXT = "Asking the OS where the address leads…";
export const catalogSummaryText = (title: string, catalog: Catalog): string => {
  const albums = albumsOf(catalog).length;

  return `${title}: ${songCount(catalog.tracks.length)}${
    albums > 0 ? ` on ${plural(albums, "album")}` : ""
  }${
    catalog.playlists.length > 0
      ? `, ${plural(catalog.playlists.length, "playlist")}`
      : ""
  }.`;
};
export const skippedSongsText = (count: number): string =>
  `${count} of them ${count === 1 ? "is" : "are"} in the catalog already and ${count === 1 ? "is" : "are"} skipped.`;
export const skippedPlaylistsText = (count: number): string =>
  `${plural(count, "playlist")} ${count === 1 ? "is" : "are"} there already, with the same songs.`;
export const allListedText = (title: string): string =>
  `Everything in ${title} is in the catalog already.`;
export const addCatalogLabel = (songs: number, playlists: number): string =>
  songs > 0
    ? `Add ${songCount(songs)}${playlists > 0 ? ` and ${plural(playlists, "playlist")}` : ""}`
    : `Add ${plural(playlists, "playlist")}`;
export const catalogNotChosenText = (error: unknown): string => {
  const size = errorCode(error) === "too-large" ? errorSize(error) : undefined;

  return size === undefined
    ? `The file could not be chosen: ${errorText(error) || "the OS refused it"}.`
    : tooLargeCatalogText(size);
};

type Tab = "address" | "catalog" | "files" | "folder";

export type ImportedFrom = { playlists: string[]; title: string };

type LoadedCatalog =
  | { catalog: Catalog; state: "read"; title: string }
  | { state: "busy"; text: string }
  | { state: "failed"; text: string }
  | { state: "idle" };

export const folderSongsOf = async (
  folder: OsFolder
): Promise<{ more: number; songs: string[] }> => {
  const songs: string[] = [];
  const pending: { depth: number; path: string }[] = [{ depth: 0, path: "" }];
  let more = 0;
  let listed = 0;

  while (pending.length > 0 && listed < MAX_FOLDERS_LISTED) {
    const { depth, path } = pending.shift() as { depth: number; path: string };

    listed += 1;

    // eslint-disable-next-line no-await-in-loop
    const entries = await folder
      .list(path || undefined)
      .catch((): FolderEntry[] => []);

    for (const { kind, name } of entries) {
      const child = path ? `${path}/${name}` : name;

      if (kind === "folder") {
        if (depth < MAX_FOLDER_DEPTH) pending.push({ depth: depth + 1, path: child });
      } else if (isAudioName(name)) {
        if (songs.length < MAX_FOLDER_SONGS) {
          songs.push(child);
        } else {
          more += 1;
        }
      }
    }
  }

  return { more, songs: songs.sort((a, b) => a.localeCompare(b)) };
};

const defined = <T extends object>(item: T): T =>
  Object.fromEntries(
    Object.entries(item).filter(([, value]) => value !== undefined)
  ) as T;

const stemOf = (name: string): string => name.replace(/\.[^.]+$/, "");

export const fieldsOfFile = async (
  name: string,
  size: number,
  bytes?: Uint8Array
): Promise<EntryFields> => {
  const tags: Tags = bytes ? readTags(bytes) : {};
  const named = tagsOfName(name);
  const format = bytes ? headFormat(bytes, size) : undefined;
  const cover = tags.picture ? await tagCover(tags.picture) : undefined;

  return defined({
    addedAt: new Date().toISOString(),
    album: tags.album,
    albumArtist: tags.albumArtist,
    artist: tags.artist ?? named.artist,
    contentType: format?.browserType ?? audioTypeOfName(name),
    cover,
    discNumber: tags.discNumber,
    genre: tags.genre,
    id: newTrackId(),
    size,
    title: tags.title ?? named.title ?? stemOf(name),
    trackNumber: tags.trackNumber,
    year: tags.year,
  });
};

const checkFailureText = (error: unknown): string => {
  switch (errorCode(error)) {
    case "busy":
      return "AutoMusic is reading another file for you: try again in a moment.";
    case "denied":
      return deniedText(
        error,
        "Reading from the Autonomi network is switched off for AutoMusic: switch it on in the App Store."
      );
    default:
      return errorText(error)
        ? `${sentenceCase(errorText(error))}.`
        : "The file at that address could not be opened.";
  }
};

type ChosenFile = {
  bytes?: Uint8Array;
  fields: EntryFields;
  file?: File;
  format?: MediaSignature;
  handle?: string;
  inFolder?: string;
  key: string;
  name: string;
  size: number;
  state:
    | { kind: "busy"; text: string }
    | { kind: "done"; text: string }
    | { kind: "failed"; text: string }
    | { kind: "idle" };
};

type Checked =
  | { format?: MediaSignature; size: number; state: "song" }
  | { state: "checking" }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "refused"; text: string };

type ImportSheetProps = {
  catalog: CatalogHandle;
  given?: { address: string; catalog: Catalog; title: string };
  onAdded: (ids: string[], close: boolean, imported?: ImportedFrom) => void;
  onClose: () => void;
  playlistId?: string;
};

const ALL_KEY = "upload-all";

const isUploadable = (file: ChosenFile): boolean =>
  file.state.kind === "idle" &&
  file.inFolder === undefined &&
  (file.file !== undefined || file.handle !== undefined) &&
  sizeProblem(file.size) === undefined;

const rowStateOf = (ending: UploadStatus): ChosenFile["state"] =>
  ending.state === "uploaded"
    ? { kind: "done", text: ADDED_AT_ADDRESS_TEXT }
    : ending.state === "idle"
      ? { kind: "idle" }
      : { kind: "failed", text: ending.text };

const ImportSheet: FC<ImportSheetProps> = ({
  catalog,
  given,
  onAdded,
  onClose,
  playlistId,
}) => {
  const { change, folder } = catalog;
  const shown = catalog.catalog;
  const flow = useUpload();
  const mountedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<Tab>(
    given ? "catalog" : folder ? "folder" : "files"
  );
  const [problem, setProblem] = useState<string>();
  const [folderSongs, setFolderSongs] = useState<string[]>();
  const [folderMore, setFolderMore] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [progress, setProgress] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<ChosenFile[]>([]);
  const [uploadingKey, setUploadingKey] = useState<string>();
  const [addressText, setAddressText] = useState("");
  const [checked, setChecked] = useState<Checked>({ state: "idle" });
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [album, setAlbum] = useState("");
  const [year, setYear] = useState("");
  const [genre, setGenre] = useState("");
  const [cover, setCover] = useState<string>();
  const checkRef = useRef<AbortController>(undefined);
  const catalogInputRef = useRef<HTMLInputElement>(null);
  const [catalogAddressText, setCatalogAddressText] = useState(
    given?.address ?? ""
  );
  const [loaded, setLoaded] = useState<LoadedCatalog>(() =>
    given
      ? { catalog: given.catalog, state: "read", title: given.title }
      : { state: "idle" }
  );
  const address = autonomiAddressOf(addressText);
  const invalidAddress = addressText.trim() !== "" && !address;
  const catalogAddress = autonomiAddressOf(catalogAddressText);
  const invalidCatalogAddress =
    catalogAddressText.trim() !== "" && !catalogAddress;
  const known = address
    ? shown?.tracks.find(
        ({ source }) => sourceKey(source) === sourceKey({ address })
      )
    : undefined;
  const cannotAdd = catalog.file
    ? catalog.readOnly
      ? KEPT_AS_IT_WAS_TEXT
      : undefined
    : NO_CATALOG_OPEN_TEXT;
  const listedPaths = useMemo(
    () =>
      new Set(
        (shown?.tracks ?? []).flatMap(({ source }) =>
          "path" in source ? [source.path] : []
        )
      ),
    [shown]
  );
  const isListed = useCallback(
    (relative: string): boolean =>
      folder !== undefined && listedPaths.has(pathIn(folder, relative)),
    [folder, listedPaths]
  );
  const newSongs = useMemo(
    () => (folderSongs ?? []).filter((relative) => !isListed(relative)),
    [folderSongs, isListed]
  );
  const uploadableCount = chosen.filter(isUploadable).length;
  const plan = useMemo(
    (): ImportPlan | undefined =>
      loaded.state === "read"
        ? importCatalog(shown ?? emptyCatalog(), loaded.catalog)
        : undefined,
    [loaded, shown]
  );

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      checkRef.current?.abort();
    };
  }, []);

  useEffect((): (() => void) | undefined => {
    if (!folder) return undefined;

    let live = true;

    folderSongsOf(folder)
      .then(({ more, songs }) => {
        if (live) {
          setFolderSongs(songs);
          setFolderMore(more);
        }
      })
      .catch(() => {
        if (live) setFolderSongs([]);
      });

    return () => {
      live = false;
    };
  }, [folder]);

  const addEntries = useCallback(
    async (entries: readonly CatalogTrack[], close: boolean): Promise<boolean> => {
      if (entries.length === 0) return false;

      const listedKeys = new Set(
        (shown?.tracks ?? []).map(({ source }) => sourceKey(source))
      );
      const fresh = entries.filter(
        ({ source }) => !listedKeys.has(sourceKey(source))
      );

      if (fresh.length === 0) {
        if (mountedRef.current) setProblem(ALL_LISTED_TEXT);

        return false;
      }

      const saved = await change((current) =>
        fresh.reduce((kept, entry) => addTrack(kept, entry, playlistId), current)
      );

      if ("problem" in saved) {
        if (mountedRef.current) setProblem(saved.problem);

        return false;
      }

      onAdded(
        fresh.map(({ id }) => id),
        close
      );

      return true;
    },
    [change, onAdded, playlistId, shown]
  );

  const addFromFolder = useCallback(async (): Promise<void> => {
    if (!folder || cannotAdd || selected.size === 0 || busy) return;

    const paths = [...selected];
    const entries: CatalogTrack[] = [];
    let skipped = 0;

    setBusy(true);
    setProblem(undefined);

    for (const [index, relative] of paths.entries()) {
      if (!mountedRef.current) return;

      setProgress(readingText(index + 1, paths.length));

      try {
        // eslint-disable-next-line no-await-in-loop
        const { size } = await folder.stat(relative);
        const bytes =
          size <= MAX_FOLDER_READ_BYTES
            ? // eslint-disable-next-line no-await-in-loop
              new Uint8Array((await folder.read(relative)).bytes)
            : undefined;
        // eslint-disable-next-line no-await-in-loop
        const fields = await fieldsOfFile(fileName(relative), size, bytes);

        entries.push({ ...fields, source: { path: pathIn(folder, relative) } });
      } catch {
        skipped += 1;
      }
    }

    if (mountedRef.current) {
      setProgress(skipped > 0 ? skippedText(skipped) : undefined);
      setSelected(new Set());
      setBusy(false);
    }

    await addEntries(entries, skipped === 0);
  }, [addEntries, busy, cannotAdd, folder, selected]);

  const updateChosen = useCallback(
    (key: string, patch: Partial<ChosenFile>): void =>
      setChosen((now) =>
        now.map((file) => (file.key === key ? { ...file, ...patch } : file))
      ),
    []
  );

  const chooseOnComputer = useCallback(
    async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const files = [...(event.target.files ?? [])];

      if (fileInputRef.current) fileInputRef.current.value = "";

      for (const file of files) {
        // eslint-disable-next-line no-await-in-loop
        const head = new Uint8Array(await file.slice(0, TAG_READ_BYTES).arrayBuffer());
        const format = headFormat(head, file.size);

        if (!mountedRef.current) return;

        if (isPlayable(format)) {
          // eslint-disable-next-line no-await-in-loop
          const fields = await fieldsOfFile(file.name, file.size, head);

          setChosen((now) => [
            ...now,
            {
              fields,
              file,
              format,
              key: `${file.name}-${file.size}-${file.lastModified}-${now.length}`,
              name: file.name,
              size: file.size,
              state: { kind: "idle" },
            },
          ]);
        } else {
          setProblem(notASongText(file.name, format));
        }
      }
    },
    []
  );

  const chooseInOs = useCallback(async (): Promise<void> => {
    try {
      const picked = await pickOpen(AUDIO_TYPES);

      if (!picked || !mountedRef.current) return;

      const bytes = new Uint8Array(picked.bytes);
      const format = headFormat(bytes, bytes.length);

      if (!isPlayable(format)) {
        setProblem(notASongText(picked.name, format));
        return;
      }

      const fields = await fieldsOfFile(picked.name, bytes.length, bytes);
      const inFolder =
        folder && picked.inFolder?.folder === folder.folder
          ? picked.inFolder.path
          : undefined;
      const listed =
        folder !== undefined &&
        inFolder !== undefined &&
        listedPaths.has(pathIn(folder, inFolder));

      if (!mountedRef.current) return;

      setChosen((now) => [
        ...now,
        {
          bytes,
          fields,
          format,
          handle: picked.handle,
          ...(inFolder !== undefined && { inFolder }),
          key: `${picked.handle}-${now.length}`,
          name: picked.name,
          size: bytes.length,
          state: listed ? { kind: "done", text: IN_LIBRARY_TEXT } : { kind: "idle" },
        },
      ]);
    } catch (error) {
      if (mountedRef.current) {
        setProblem(
          errorCode(error) === "quota"
            ? TOO_LARGE_FOR_FOLDER_TEXT
            : `The file could not be chosen: ${errorText(error) || "the OS refused it"}.`
        );
      }
    }
  }, [folder, listedPaths]);

  const addByPath = useCallback(
    async (file: ChosenFile): Promise<void> => {
      if (!folder || file.inFolder === undefined || cannotAdd) return;

      updateChosen(file.key, { state: { kind: "busy", text: "Adding…" } });

      const added = await addEntries(
        [{ ...file.fields, source: { path: pathIn(folder, file.inFolder) } }],
        false
      );

      if (mountedRef.current) {
        updateChosen(file.key, {
          state: added
            ? { kind: "done", text: ADDED_TO_FOLDER_TEXT }
            : { kind: "failed", text: "It was not added." },
        });
      }
    },
    [addEntries, cannotAdd, folder, updateChosen]
  );

  const addToFolder = useCallback(
    async (file: ChosenFile): Promise<void> => {
      if (!folder || cannotAdd) return;
      if (file.size > MAX_FOLDER_READ_BYTES) {
        updateChosen(file.key, { state: { kind: "failed", text: TOO_LARGE_FOR_FOLDER_TEXT } });
        return;
      }

      updateChosen(file.key, { state: { kind: "busy", text: "Copying into the folder…" } });

      try {
        const bytes = file.bytes
          ? new Uint8Array(file.bytes).buffer
          : await (file.file as File).arrayBuffer();
        const relative = await freeName(folder, file.name);
        const { written } = await folder.write(relative, bytes, { overwrite: false });

        if (!written) throw new Error(`${relative} is taken`);

        const added = await addEntries(
          [{ ...file.fields, source: { path: pathIn(folder, relative) } }],
          false
        );

        if (mountedRef.current) {
          updateChosen(file.key, {
            state: added
              ? { kind: "done", text: ADDED_TO_FOLDER_TEXT }
              : { kind: "failed", text: "Copied, but not added." },
          });
        }
      } catch (error) {
        if (mountedRef.current) {
          updateChosen(file.key, {
            state: {
              kind: "failed",
              text: `It could not be copied into the folder: ${errorText(error) || "the OS refused it"}.`,
            },
          });
        }
      }
    },
    [addEntries, cannotAdd, folder, updateChosen]
  );

  const upload = useCallback(
    async (file: ChosenFile): Promise<void> => {
      if (cannotAdd || flow.busy) return;

      const problemOfSize = sizeProblem(file.size);

      if (problemOfSize) {
        updateChosen(file.key, { state: { kind: "failed", text: problemOfSize } });
        return;
      }

      const contentType = file.fields.contentType ?? "application/octet-stream";
      const { fields } = file;
      const place = pendingPlace(catalog);
      const entryAt = (
        uploadedAt: string,
        size: number
      ): CatalogTrack => ({
        ...fields,
        ...(size > 0 && { size }),
        source: { address: uploadedAt },
      });

      setUploadingKey(file.key);
      updateChosen(file.key, { state: { kind: "busy", text: "Uploading…" } });
      flow.reset();

      try {
        const bytes = file.bytes
          ? new Uint8Array(file.bytes).buffer
          : await (file.file as File).arrayBuffer();
        const ending = await flow.start(
          { bytes, contentType, name: file.name },
          async ({ address: uploadedAt, size }) => {
            const saved = await change((current) =>
              current.tracks.some(
                ({ source }) => sourceKey(source) === sourceKey({ address: uploadedAt })
              )
                ? current
                : addTrack(current, entryAt(uploadedAt, size), playlistId)
            );

            if (isWritten(saved)) onAdded([fields.id], false);

            return saved;
          },
          place && { ...place, fields, kind: "add", playlistId }
        );

        if (mountedRef.current) {
          updateChosen(file.key, {
            state:
              ending.state === "uploaded"
                ? { kind: "done", text: ADDED_AT_ADDRESS_TEXT }
                : ending.state === "idle"
                  ? { kind: "idle" }
                  : { kind: "failed", text: ending.text },
          });
        }
      } catch (error) {
        if (mountedRef.current) {
          updateChosen(file.key, {
            state: {
              kind: "failed",
              text: `It could not be read: ${errorText(error) || "the file changed"}.`,
            },
          });
        }
      }
    },
    [cannotAdd, catalog, change, flow, onAdded, playlistId, updateChosen]
  );

  const uploadAll = useCallback(async (): Promise<void> => {
    const files = chosen.filter(isUploadable);

    if (cannotAdd || flow.busy || files.length < 2) return;

    const place = pendingPlace(catalog);
    const added: string[] = [];
    const jobs = files.map(({ fields, file, handle, name }): UploadFileJob => {
      const contentType = fields.contentType ?? "application/octet-stream";

      return {
        file: file ? { contentType, file, name } : { contentType, handle, name },
        pending: place && { ...place, fields, kind: "add", playlistId },
      };
    });

    setUploadingKey(ALL_KEY);
    files.forEach(({ key }) =>
      updateChosen(key, { state: { kind: "busy", text: "Uploading…" } })
    );
    flow.reset();

    const endings = await flow.startFiles(jobs, async (index, { address: at, size }) => {
      const { fields } = files[index];
      const saved = await change((current) =>
        current.tracks.some(
          ({ source }) => sourceKey(source) === sourceKey({ address: at })
        )
          ? current
          : addTrack(
              current,
              { ...fields, ...(size > 0 && { size }), source: { address: at } },
              playlistId
            )
      );

      if (isWritten(saved)) added.push(fields.id);

      return saved;
    });

    if (added.length > 0) onAdded(added, false);
    if (mountedRef.current) {
      files.forEach(({ key }, index) =>
        updateChosen(key, {
          state: endings[index] ? rowStateOf(endings[index]) : { kind: "idle" },
        })
      );
    }
  }, [cannotAdd, catalog, change, chosen, flow, onAdded, playlistId, updateChosen]);

  const check = useCallback(async (): Promise<void> => {
    if (!address) return;

    checkRef.current?.abort();

    const controller = new AbortController();

    checkRef.current = controller;
    setChecked({ state: "checking" });

    try {
      const { contentType, size } = await os().autonomi.head(address, {
        signal: controller.signal,
      });
      const format = formatOfType(contentType);

      if (!mountedRef.current || controller.signal.aborted) return;

      if (format && !isPlayable(format)) {
        setChecked({ state: "refused", text: notASongAtAddressText(format) });
      } else {
        setChecked({ format, size, state: "song" });
      }
    } catch (error) {
      if (mountedRef.current && !controller.signal.aborted) {
        setChecked({ state: "failed", text: checkFailureText(error) });
      }
    }
  }, [address]);

  const pickCover = useCallback(async (): Promise<void> => {
    try {
      const picked = await pickOpen(PICTURE_TYPES);

      if (!picked || !mountedRef.current) return;

      const made = await pictureCover(new Blob([picked.bytes]));

      if (!mountedRef.current) return;
      if (made) {
        setCover(made);
      } else {
        setProblem("That file could not be drawn as a cover.");
      }
    } catch (error) {
      if (mountedRef.current) {
        setProblem(`The picture could not be chosen: ${errorText(error) || "the OS refused it"}.`);
      }
    }
  }, []);

  const addAddress = useCallback(async (): Promise<void> => {
    if (!address || cannotAdd || known || busy) return;

    const yearNumber = Number(year.trim());
    const entry: CatalogTrack = defined({
      addedAt: new Date().toISOString(),
      album: album.trim() || undefined,
      artist: artist.trim() || undefined,
      ...(checked.state === "song" && {
        contentType: checked.format?.browserType,
        size: checked.size,
      }),
      cover,
      genre: genre.trim() || undefined,
      id: newTrackId(),
      source: { address },
      title: title.trim() || DEFAULT_TITLE,
      year:
        year.trim() && Number.isInteger(yearNumber) && yearNumber >= 1000
          ? yearNumber
          : undefined,
    });

    setBusy(true);
    setProblem(undefined);
    await addEntries([entry], true);
    if (mountedRef.current) setBusy(false);
  }, [addEntries, address, album, artist, busy, cannotAdd, checked, cover, genre, known, title, year]);

  const readCatalogBytes = useCallback(
    (bytes: Uint8Array, name: string): void => {
      if (bytes.length > MAX_CATALOG_BYTES) {
        setLoaded({ state: "failed", text: tooLargeCatalogText(bytes.length) });
        return;
      }

      const parsed = parseCatalog(new TextDecoder().decode(bytes));

      setLoaded(
        "problem" in parsed
          ? { state: "failed", text: notACatalogText(parsed.problem) }
          : {
              catalog: parsed.catalog,
              state: "read",
              title: parsed.catalog.title ?? name,
            }
      );
    },
    []
  );

  const loadCatalogAddress = useCallback(async (): Promise<void> => {
    if (!catalogAddress) return;

    setLoaded({ state: "busy", text: FOLLOWING_TEXT });

    try {
      const resolved = await resolvedAddress(catalogAddress);

      if (!mountedRef.current) return;

      setLoaded({ state: "busy", text: READING_SIZE_TEXT });

      const { size } = await os().autonomi.head(resolved);

      if (!mountedRef.current) return;
      if (size > MAX_CATALOG_BYTES) {
        setLoaded({ state: "failed", text: tooLargeCatalogText(size) });
        return;
      }

      setLoaded({ state: "busy", text: DOWNLOADING_TEXT });

      const { bytes } = await os().autonomi.download(resolved, {
        maxBytes: MAX_CATALOG_BYTES,
      });

      if (!mountedRef.current) return;

      readCatalogBytes(new Uint8Array(bytes), shortAddress(catalogAddress));
    } catch (error) {
      if (mountedRef.current) {
        setLoaded({ state: "failed", text: readFailureText(error) });
      }
    }
  }, [catalogAddress, readCatalogBytes]);

  const chooseCatalogInOs = useCallback(async (): Promise<void> => {
    try {
      const picked = await pickOpen([".json"]);

      if (!picked || !mountedRef.current) return;

      readCatalogBytes(new Uint8Array(picked.bytes), picked.name);
    } catch (error) {
      if (mountedRef.current) {
        setLoaded({ state: "failed", text: catalogNotChosenText(error) });
      }
    }
  }, [readCatalogBytes]);

  const chooseCatalogOnComputer = useCallback(
    async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const [file] = [...(event.target.files ?? [])];

      if (catalogInputRef.current) catalogInputRef.current.value = "";
      if (!file) return;
      if (file.size > MAX_CATALOG_BYTES) {
        setLoaded({ state: "failed", text: tooLargeCatalogText(file.size) });
        return;
      }

      setLoaded({ state: "busy", text: READING_FILE_TEXT });

      try {
        const bytes = new Uint8Array(await file.arrayBuffer());

        if (mountedRef.current) readCatalogBytes(bytes, file.name);
      } catch (error) {
        if (mountedRef.current) {
          setLoaded({
            state: "failed",
            text: `The file could not be read: ${errorText(error) || "it changed"}.`,
          });
        }
      }
    },
    [readCatalogBytes]
  );

  const addCatalog = useCallback(async (): Promise<void> => {
    if (loaded.state !== "read" || cannotAdd || busy) return;

    const { catalog: source, title: sourceTitle } = loaded;
    let made: ImportPlan | undefined;

    setBusy(true);
    setProblem(undefined);

    const saved = await change((current) => {
      made = importCatalog(current, source);

      return made.catalog;
    });

    if (mountedRef.current) setBusy(false);
    if ("problem" in saved) {
      if (mountedRef.current) setProblem(saved.problem);

      return;
    }
    if (!made || saved.state === "unchanged") {
      if (mountedRef.current) setProblem(allListedText(sourceTitle));

      return;
    }

    onAdded(
      made.addedTracks.map(({ id }) => id),
      true,
      {
        playlists: made.addedPlaylists.map(({ id }) => id),
        title: sourceTitle,
      }
    );
  }, [busy, cannotAdd, change, loaded, onAdded]);

  const tabs: readonly { label: string; tab: Tab }[] = [
    { label: FOLDER_TAB, tab: "folder" },
    { label: FILES_TAB, tab: "files" },
    { label: ADDRESS_TAB, tab: "address" },
    { label: CATALOG_TAB, tab: "catalog" },
  ];
  const planned =
    plan && (plan.addedTracks.length > 0 || plan.addedPlaylists.length > 0)
      ? plan
      : undefined;
  let body: React.JSX.Element;

  if (tab === "folder") {
    body = folder ? folderSongs === undefined ? (
      <p className="dim" role="status">
        Looking through the folder…
      </p>
    ) : folderSongs.length === 0 ? (
      <p>{NO_FOLDER_SONGS_TEXT}</p>
    ) : (
      <>
        <div className="upload-buttons">
          <button
            className="pill"
            disabled={newSongs.length === 0 || busy}
            onClick={() => setSelected(new Set(newSongs))}
            type="button"
          >
            {SELECT_ALL_NEW_LABEL}
          </button>
          <span className="dim">
            {songCount(newSongs.length)} not in the library yet
            {folderMore > 0 && ` · ${moreSongsText(folderMore)}`}
          </span>
        </div>
        <div aria-label="Songs of the folder" className="file-list" role="list">
          {[...newSongs, ...folderSongs.filter(isListed)].map((relative) => {
            const listed = isListed(relative);

            return (
              <label key={relative} className={`file-row${listed ? " done" : ""}`} role="listitem">
                <input
                  checked={selected.has(relative)}
                  disabled={listed || busy}
                  onChange={(event) =>
                    setSelected((now) => {
                      const next = new Set(now);

                      if (event.target.checked) {
                        next.add(relative);
                      } else {
                        next.delete(relative);
                      }

                      return next;
                    })
                  }
                  type="checkbox"
                />
                <span className="file-words">
                  <span className="file-name">{relative}</span>
                  {listed && <span className="file-sub">{IN_LIBRARY_TEXT}</span>}
                </span>
              </label>
            );
          })}
        </div>
        {progress && (
          <p className="dim" role="status">
            {progress}
          </p>
        )}
      </>
    ) : (
      <p>{NO_FOLDER_TEXT}</p>
    );
  } else if (tab === "files") {
    body = (
      <>
        <div className="upload-buttons">
          <button
            className="pill"
            onClick={() => fileInputRef.current?.click()}
            type="button"
          >
            {CHOOSE_FILES_LABEL}
          </button>
          <input
            ref={fileInputRef}
            accept={AUDIO_TYPES.join(",")}
            aria-label="Song files of this computer"
            onChange={(event) => {
              chooseOnComputer(event).catch(() => {
                // empty
              });
            }}
            type="file"
            hidden
            multiple
          />
          <button
            className="pill"
            onClick={() => {
              chooseInOs().catch(() => {
  // empty
});
            }}
            type="button"
          >
            {CHOOSE_IN_OS_LABEL}
          </button>
        </div>
        <p className="dim">{PUBLIC_NOTE}</p>
        {uploadableCount > 1 && !cannotAdd && canUploadFiles() && (
          <div className="upload-buttons">
            <button
              className="pill primary"
              disabled={flow.busy}
              onClick={() => {
                uploadAll().catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              {uploadAllLabel(uploadableCount)}
            </button>
            <span className="dim">{UPLOAD_ALL_NOTE}</span>
          </div>
        )}
        {uploadingKey === ALL_KEY && flow.status.state !== "idle" && (
          <div className="file-upload">
            <UploadState upload={flow} uploaded={undefined} />
          </div>
        )}
        {chosen.length > 0 && (
          <div aria-label="Files chosen" className="file-list" role="list">
            {chosen.map((file) => (
              <div key={file.key} className={`file-row${file.state.kind === "done" ? " done" : ""}`} role="listitem">
                <Cover cover={file.fields.cover} name={file.fields.album ?? file.fields.title} size={40} />
                <span className="file-words">
                  <span className="file-name">
                    {file.fields.title}
                    {file.fields.artist ? ` · ${file.fields.artist}` : ""}
                  </span>
                  <span className="file-sub">
                    {file.name} · {getFormattedSize(file.size)}
                    {file.state.kind !== "idle" && ` · ${file.state.text}`}
                  </span>
                </span>
                {file.state.kind !== "done" && (
                <span className="choices">
                  {file.inFolder === undefined ? (
                    <>
                      {folder && (
                        <button
                          className="pill"
                          disabled={file.state.kind !== "idle" || Boolean(cannotAdd)}
                          onClick={() => {
                            addToFolder(file).catch(() => {
  // empty
});
                          }}
                          type="button"
                        >
                          {ADD_TO_FOLDER_LABEL}
                        </button>
                      )}
                      <button
                        className="pill primary"
                        disabled={file.state.kind !== "idle" || flow.busy || Boolean(cannotAdd)}
                        onClick={() => {
                          upload(file).catch(() => {
  // empty
});
                        }}
                        type="button"
                      >
                        {UPLOAD_LABEL}
                      </button>
                    </>
                  ) : (
                    <button
                      className="pill primary"
                      disabled={file.state.kind !== "idle" || Boolean(cannotAdd)}
                      onClick={() => {
                        addByPath(file).catch(() => {
  // empty
});
                      }}
                      type="button"
                    >
                      {ADDED_BY_PATH_LABEL}
                    </button>
                  )}
                </span>
                )}
                {uploadingKey === file.key && flow.status.state !== "idle" && (
                  <div className="file-upload">
                    <UploadState upload={flow} uploaded={undefined} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </>
    );
  } else if (tab === "catalog") {
    body = (
      <>
        <p className="dim">{CATALOG_HELP_TEXT}</p>
        <label className="field">
          <span className="field-label">Autonomi address</span>
          <span className="check">
            <input
              aria-label={CATALOG_ADDRESS_LABEL}
              className="field-input"
              onChange={(event) => {
                setCatalogAddressText(event.target.value);
                setLoaded({ state: "idle" });
              }}
              placeholder="Autonomi Address"
              type="text"
              value={catalogAddressText}
            />
            <button
              className="pill"
              disabled={!catalogAddress || loaded.state === "busy"}
              onClick={() => {
                loadCatalogAddress().catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              {LOAD_CATALOG_LABEL}
            </button>
          </span>
        </label>
        {invalidCatalogAddress && <p role="alert">{INVALID_ADDRESS_TEXT}</p>}
        <div className="upload-buttons">
          <button
            className="pill"
            disabled={loaded.state === "busy"}
            onClick={() => {
              chooseCatalogInOs().catch(() => {
                // empty
              });
            }}
            type="button"
          >
            {CATALOG_IN_OS_LABEL}
          </button>
          <button
            className="pill"
            disabled={loaded.state === "busy"}
            onClick={() => catalogInputRef.current?.click()}
            type="button"
          >
            {CATALOG_FILE_LABEL}
          </button>
          <input
            ref={catalogInputRef}
            accept={CATALOG_FILE_TYPES}
            aria-label={CATALOG_FILE_FIELD_LABEL}
            onChange={(event) => {
              chooseCatalogOnComputer(event).catch(() => {
                // empty
              });
            }}
            type="file"
            hidden
          />
        </div>
        {loaded.state === "busy" && (
          <p className="dim" role="status">
            {loaded.text}
          </p>
        )}
        {loaded.state === "failed" && <p role="alert">{loaded.text}</p>}
        {loaded.state === "read" && plan && (
          <>
            <p role="status">{catalogSummaryText(loaded.title, loaded.catalog)}</p>
            {plan.skippedTracks > 0 && (
              <p className="dim">{skippedSongsText(plan.skippedTracks)}</p>
            )}
            {plan.skippedPlaylists > 0 && (
              <p className="dim">{skippedPlaylistsText(plan.skippedPlaylists)}</p>
            )}
            {!planned && <p role="status">{allListedText(loaded.title)}</p>}
          </>
        )}
      </>
    );
  } else {
    body = (
      <>
        <label className="field">
          <span className="field-label">Autonomi address</span>
          <span className="check">
            <input
              aria-label="Autonomi address"
              className="field-input"
              onChange={(event) => {
                setAddressText(event.target.value);
                setChecked({ state: "idle" });
              }}
              placeholder="Autonomi Address"
              type="text"
              value={addressText}
            />
            <button
              className="pill"
              disabled={!address || checked.state === "checking"}
              onClick={() => {
                check().catch(() => {
  // empty
});
              }}
              type="button"
            >
              {CHECK_LABEL}
            </button>
          </span>
        </label>
        {invalidAddress && <p role="alert">{INVALID_ADDRESS_TEXT}</p>}
        {known && <p role="alert">{alreadyThereText(known.title)}</p>}
        {checked.state === "checking" && (
          <p className="dim" role="status">
            {CHECKING_TEXT}
          </p>
        )}
        {checked.state === "song" && (
          <p role="status">
            {checkedText(checked.format, checked.size)}
            {!checked.format && ` ${UNKNOWN_TYPE_TEXT}`}
          </p>
        )}
        {(checked.state === "failed" || checked.state === "refused") && (
          <p role="alert">{checked.text}</p>
        )}
        <div className="fields">
          {[
            ["Title", title, setTitle],
            ["Artist", artist, setArtist],
            ["Album", album, setAlbum],
            ["Year", year, setYear],
            ["Genre", genre, setGenre],
          ].map(([label, value, set]) => (
            <label key={label as string} className={`field${label === "Title" ? " wide" : ""}`}>
              <span className="field-label">{label as string}</span>
              <input
                aria-label={label as string}
                className="field-input"
                onChange={(event) => (set as (text: string) => void)(event.target.value)}
                placeholder={label === "Title" ? DEFAULT_TITLE : undefined}
                type="text"
                value={value as string}
              />
            </label>
          ))}
        </div>
        <div className="cover-row">
          <Cover cover={cover} name={album || title || DEFAULT_TITLE} size={64} />
          <div className="choices">
            <button
              className="pill"
              onClick={() => {
                pickCover().catch(() => {
  // empty
});
              }}
              type="button"
            >
              Choose a picture…
            </button>
            {cover && (
              <button className="pill ghost" onClick={() => setCover(undefined)} type="button">
                Remove cover
              </button>
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <div
      className="scrim"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      role="presentation"
    >
      <div aria-labelledby="import-title" aria-modal="true" className="sheet" role="dialog">
        <div className="sheet-head">
          <h2 id="import-title">{IMPORT_TITLE}</h2>
          <button aria-label="Close" className="icon-button" onClick={onClose} type="button">
            <CloseIcon />
          </button>
        </div>
        <div aria-label="Ways to add music" className="sheet-tabs" role="tablist">
          {tabs.map(({ label, tab: own }) => (
            <button
              key={own}
              aria-selected={tab === own}
              className="chip"
              onClick={() => {
                setTab(own);
                setProblem(undefined);
              }}
              role="tab"
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="sheet-body">
          {cannotAdd && <p role="alert">{cannotAdd}</p>}
          {body}
          {problem && <p role="alert">{problem}</p>}
        </div>
        <div className="sheet-foot">
          <button className="pill ghost" onClick={onClose} type="button">
            Close
          </button>
          {tab === "folder" && folder && (
            <button
              className="pill primary"
              disabled={selected.size === 0 || busy || Boolean(cannotAdd)}
              onClick={() => {
                addFromFolder().catch(() => {
  // empty
});
              }}
              type="button"
            >
              {addLabel(selected.size)}
            </button>
          )}
          {tab === "address" && (
            <button
              className="pill primary"
              disabled={!address || Boolean(known) || busy || Boolean(cannotAdd) || checked.state === "refused"}
              onClick={() => {
                addAddress().catch(() => {
  // empty
});
              }}
              type="button"
            >
              {ADD_LABEL}
            </button>
          )}
          {tab === "catalog" && planned && (
            <button
              className="pill primary"
              disabled={busy || Boolean(cannotAdd)}
              onClick={() => {
                addCatalog().catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              {addCatalogLabel(
                planned.addedTracks.length,
                planned.addedPlaylists.length
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(ImportSheet);
