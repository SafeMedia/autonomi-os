import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type Catalog,
  type CatalogVideo,
  emptyCatalog,
  MAX_CATALOG_BYTES,
  newVideoId,
  sourceKey,
} from "apps/autotube/catalog";
import { KEPT_AS_IT_WAS_TEXT } from "apps/autotube/catalogFile";
import {
  importingCatalog,
  type ImportTold,
  planImport,
} from "apps/autotube/catalogImport";
import {
  MAX_FOLDER_READ_BYTES,
  pathIn,
  useWindowFolder,
} from "apps/autotube/folder";
import {
  autonomiAddressOf,
  getFormattedSize,
  shortAddress,
} from "apps/autotube/format";
import { pictureThumbnail, videoFrame } from "apps/autotube/frames";
import { addedCountsText, countsText } from "apps/autotube/functions";
import { CloseIcon } from "apps/autotube/icons";
import {
  describeFile,
  isPlayable,
  notVideoText,
  READ_DENIED_TEXT,
  sentenceCase,
} from "apps/autotube/media";
import {
  formatOfName,
  formatOfType,
  headFormat,
  MEDIA_SIGNATURE_BYTES,
  type MediaSignature,
} from "apps/autotube/mediaSignature";
import {
  type AutonomiUpload,
  deniedText,
  errorCode,
  errorSize,
  errorText,
  type FileStat,
  type FolderEntry,
  os,
  type OsFolder,
  pickOpen,
  statFile,
} from "apps/autotube/os";
import { pendingPlace } from "apps/autotube/pendingUploads";
import {
  isVideoName,
  OS_FILE_TOO_LARGE_TEXT,
  PICTURE_TYPES,
  sizeProblem,
  VIDEO_TYPES,
} from "apps/autotube/upload";
import UploadState, {
  UPLOADED_TEXT,
  type Written,
  WrittenState,
} from "apps/autotube/UploadState";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import {
  catalogOf,
  downloadCatalog,
  DOWNLOADING_TEXT,
  FILE_NOT_READ_TEXT,
  headCatalog,
  readFailureText,
  READING_FILE_TEXT,
  TOO_LARGE_FILE_TEXT,
  tooLargeText,
} from "apps/autotube/useLoadCatalog";
import useUpload, {
  isWritten,
  type UploadWrite,
} from "apps/autotube/useUpload";
import VideoFields, {
  addingVideo,
  detailsProblem,
  NO_DETAILS,
  type VideoDetails,
} from "apps/autotube/VideoFields";


export const NO_CATALOG_OPEN_TEXT =
  "No catalog is open: choose a folder or open a catalog first.";
export const CHECKING_TEXT = "Reading the first bytes at that address…";
export const INVALID_ADDRESS_TEXT =
  "That is not an Autonomi address (64 characters, each 0-9 or a-f).";
export const CHANGED_TEXT =
  "The file has changed since it was chosen: choose it again.";
export const NOT_A_VIDEO_FILE_TEXT = (
  name: string,
  format?: MediaSignature
): string => notVideoText(format, name);
export const alreadyThereText = (title: string): string =>
  `This video is in the catalog already, as “${title}”.`;
export const UPLOAD_TO_LIST_TEXT =
  "A video chosen in the OS's dialog cannot be listed at its place: Upload and add lists it at its address on Autonomi. A video of AutoTube's folder can be: choose it from the folder.";
export const FOLDER_VIDEOS_LABEL = "A video in AutoTube's folder";
export const NO_FOLDER_VIDEOS_TEXT = "No videos in the folder yet.";
export const MAX_FOLDER_DEPTH = 4;
export const MAX_FOLDER_VIDEOS = 2000;
const MAX_FOLDERS_LISTED = 500;
export const moreVideosText = (count: number): string =>
  `And ${count} more ${count === 1 ? "video" : "videos"} of the folder, not listed.`;

const folderVideosOf = async (
  folder: OsFolder
): Promise<{ more: number; videos: string[] }> => {
  const videos: string[] = [];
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
        if (depth < MAX_FOLDER_DEPTH) {
          pending.push({ depth: depth + 1, path: child });
        }
      } else if (isVideoName(name)) {
        if (videos.length < MAX_FOLDER_VIDEOS) videos.push(child);
        else more += 1;
      }
    }
  }

  return { more, videos };
};
export const PICTURE_PROBLEM_TEXT = "That picture could not be used.";
export const CHECK_BUSY_TEXT =
  "AutoTube is reading another file's first bytes: try again in a moment.";
export const CHECK_DENIED_TEXT = READ_DENIED_TEXT;

export const FIRST_FRAME_AT = 0.1;

export const VIDEO_TAB_LABEL = "A video";
export const CATALOG_TAB_LABEL = "A catalog";
export const FROM_AUTONOMI_TAB_LABEL = "From Autonomi";
export const LOCAL_TAB_LABEL = "Local";
export const CATALOG_TAB_HELP =
  "Adds the videos and playlists of another catalog to this one: a catalog of AutoTube's, shared or made in the Catalog Crafter, on Autonomi or in a file. A video listed already is skipped.";
export const OS_FILE_LABEL = "A file of the OS…";
export const COMPUTER_FILE_LABEL = "A file of this computer…";
export const CATALOG_FILE_INPUT_LABEL = "A catalog file on this computer";
export const LOAD_CATALOG_LABEL = "Load";
export const FINDING_CATALOG_TEXT = "Finding the catalog at that address…";
export const skippedText = (count: number): string => {
  if (count === 0) return "None of its videos is in the catalog yet.";

  return count === 1
    ? "1 of its videos is in the catalog already, and is skipped."
    : `${count} of its videos are in the catalog already, and are skipped.`;
};
export const addCatalogLabel = (videos: number, playlists: number): string =>
  `Add ${addedCountsText(videos, playlists)}`;
export const nothingNewText = (name: string): string =>
  `Everything in ${name} is in the catalog already.`;

export type AddedCatalog = ImportTold & { title: string };

type Level = "catalog" | "video";
type VideoTab = "address" | "upload";
type CatalogTab = "autonomi" | "local";
type Tab = CatalogTab | Level | VideoTab;

type Found =
  | { catalog: Catalog; name: string; state: "read" }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "reading"; text: string };

const foundIn = (bytes: Uint8Array, name: string): Found => {
  if (bytes.length > MAX_CATALOG_BYTES) {
    return { state: "failed", text: tooLargeText(bytes.length) };
  }

  const read = catalogOf(bytes);

  return "problem" in read
    ? { state: "failed", text: read.problem }
    : {
        catalog: read.catalog,
        name: read.catalog.title ?? name,
        state: "read",
      };
};

export const findFailureText = (error: unknown): string => {
  if (errorCode(error) === "too-large") {
    const size = errorSize(error);

    return size === undefined ? TOO_LARGE_FILE_TEXT : tooLargeText(size);
  }

  return readFailureText(error);
};

type Checked =
  | { format: MediaSignature; size: number; state: "video" }
  | { state: "checking" }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "refused"; text: string };

export const NOT_SHOWN_TEXT =
  "This video is larger than 1 GB, more than the OS hands an app: it can be added, but AutoTube cannot show, play or upload it.";

type Chosen =
  | {
      bytes?: Uint8Array;
      format: MediaSignature;
      handle: string;
      kind: "os";
      name: string;
      original: FileStat;
      path?: string;
      size: number;
    }
  | {
      file: File;
      format: MediaSignature;
      kind: "computer";
      name: string;
      size: number;
    };

const isVideo = (format?: MediaSignature): format is MediaSignature =>
  isPlayable(format) && format?.kind === "video";

const checkFailureText = (error: unknown): string => {
  switch (errorCode(error)) {
    case "busy":
      return CHECK_BUSY_TEXT;
    case "denied":
      return deniedText(error, CHECK_DENIED_TEXT);
    default:
      return errorText(error)
        ? `${sentenceCase(errorText(error))}.`
        : "The file at that address could not be opened.";
  }
};

const chooseFailureText = (error: unknown): string =>
  errorCode(error) === "quota"
    ? OS_FILE_TOO_LARGE_TEXT
    : `The file could not be chosen: ${errorText(error) || "the OS refused it"}.`;

const toUpload = async (video: Chosen): Promise<AutonomiUpload | undefined> => {
  const { browserType: contentType } = video.format;

  try {
    if (video.kind === "computer") {
      return { contentType, file: video.file, name: video.name };
    }

    const now = await statFile(video.handle);

    return now.size === video.original.size &&
      now.modified === video.original.modified
      ? { contentType, handle: video.handle, name: video.name }
      : undefined;
  } catch {
    return undefined;
  }
};

type ImportSheetProps = {
  catalog: CatalogHandle;
  onAdded: (video: CatalogVideo, updated: boolean) => void;
  onAddedCatalog: (added: AddedCatalog) => void;
  onClose: () => void;
  shared?: { address: string; catalog: Catalog; name: string };
};

type EntryFields = Omit<CatalogVideo, "description" | "tags" | "title">;

export const NOT_LISTED_TEXT = "The catalog written does not list it.";

const addingTold =
  (
    toAdd: VideoDetails,
    fields: EntryFields,
    before: { listed: boolean }
  ): ((current: Catalog) => Catalog) =>
  (current) => {
    Object.assign(before, {
      listed: current.videos.some(
        ({ source }) => sourceKey(source) === sourceKey(fields.source)
      ),
    });

    return addingVideo(toAdd, fields)(current);
  };

const entryAt = (
  videos: readonly CatalogVideo[],
  source: CatalogVideo["source"]
): CatalogVideo | undefined =>
  [...videos]
    .reverse()
    .find((video) => sourceKey(video.source) === sourceKey(source));

const PictureChooser: FC<{
  disabled: boolean;
  onChange: (thumbnail?: string) => void;
  thumbnail?: string;
}> = ({ disabled, onChange, thumbnail }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  const use = async (picture: Blob): Promise<void> => {
    const made = await pictureThumbnail(picture);

    setProblem(made ? undefined : PICTURE_PROBLEM_TEXT);
    if (made) onChange(made);
  };

  return (
    <div className="picture-chooser">
      <span className="field">Thumbnail (optional)</span>
      {thumbnail && (
        <img
          alt="The video's thumbnail"
          className="thumbnail-preview"
          src={thumbnail}
        />
      )}
      <div className="sheet-buttons">
        <button
          className="pill"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          Picture on this computer
        </button>
        <button
          className="pill"
          disabled={disabled}
          onClick={async () => {
            try {
              const picked = await pickOpen(PICTURE_TYPES);

              if (picked) await use(new Blob([new Uint8Array(picked.bytes)]));
            } catch {
              setProblem(PICTURE_PROBLEM_TEXT);
            }
          }}
          type="button"
        >
          Picture in this OS
        </button>
        {thumbnail && (
          <button
            className="pill"
            disabled={disabled}
            onClick={() => onChange()}
            type="button"
          >
            Remove
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        accept="image/jpeg,image/png,image/webp,image/gif"
        aria-label="A picture on this computer"
        onChange={({ target }) => {
          const [file] = target.files ?? [];

          if (file) use(file);
          Object.assign(target, { value: "" });
        }}
        type="file"
        hidden
      />
      {problem && <p className="sheet-problem">{problem}</p>}
    </div>
  );
};

const ImportSheet: FC<ImportSheetProps> = ({
  catalog,
  onAdded,
  onAddedCatalog,
  onClose,
  shared,
}) => {
  const id = useId();
  const [level, setLevel] = useState<Level>(shared ? "catalog" : "video");
  const [videoTab, setVideoTab] = useState<VideoTab>("address");
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("autonomi");
  const flow = useUpload();
  const mountedRef = useRef(false);
  const onAddedRef = useRef(onAdded);
  const checkRef = useRef<AbortController>(undefined);
  const findRef = useRef<AbortController>(undefined);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const computerRef = useRef<HTMLInputElement>(null);
  const catalogFileRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const [catalogAddressText, setCatalogAddressText] = useState(
    shared?.address ?? ""
  );
  const [found, setFound] = useState<Found>(
    shared
      ? { catalog: shared.catalog, name: shared.name, state: "read" }
      : { state: "idle" }
  );
  const [addingCatalog, setAddingCatalog] = useState(false);
  const [catalogNote, setCatalogNote] = useState<{
    failed: boolean;
    text: string;
  }>();
  const [addressText, setAddressText] = useState("");
  const [checked, setChecked] = useState<Checked>({ state: "idle" });
  const [details, setDetails] = useState<VideoDetails>(NO_DETAILS);
  const [thumbnail, setThumbnail] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [addProblem, setAddProblem] = useState<string>();
  const [chosen, setChosen] = useState<Chosen>();
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [duration, setDuration] = useState<number>();
  const [frameAt, setFrameAt] = useState(FIRST_FRAME_AT * 100);
  const [frame, setFrame] = useState<string>();
  const [uploadDetails, setUploadDetails] = useState<VideoDetails>(NO_DETAILS);
  const [uploadProblem, setUploadProblem] = useState<string>();
  const [reading, setReading] = useState(false);
  const [written, setWritten] = useState<Written>();
  const uploadedRef = useRef<EntryFields>(undefined);
  const folder = useWindowFolder();
  const [folderVideos, setFolderVideos] = useState<string[]>();
  const [folderMore, setFolderMore] = useState(0);
  const [folderPick, setFolderPick] = useState("");
  const address = autonomiAddressOf(addressText);
  const invalidAddress = addressText.trim() !== "" && !address;
  const catalogAddress = autonomiAddressOf(catalogAddressText);
  const invalidCatalogAddress =
    catalogAddressText.trim() !== "" && !catalogAddress;
  const shown = catalog.catalog;
  const plan = useMemo(
    () =>
      found.state === "read"
        ? planImport(shown ?? emptyCatalog(), found.catalog)
        : undefined,
    [found, shown]
  );
  const known = address
    ? catalog.catalog?.videos.find(
        ({ source }) => sourceKey(source) === sourceKey({ address })
      )
    : undefined;
  const locked = flow.busy || reading;
  const cannotAdd = catalog.file
    ? catalog.readOnly
      ? KEPT_AS_IT_WAS_TEXT
      : undefined
    : NO_CATALOG_OPEN_TEXT;
  const uploadedNotAdded = written !== undefined && written.state !== "written";

  onAddedRef.current = onAdded;

  useEffect(() => {
    mountedRef.current = true;
    firstFieldRef.current?.focus();

    return () => {
      mountedRef.current = false;
      checkRef.current?.abort();
      findRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let url: string | undefined;

    if (chosen?.kind === "computer") {
      url = URL.createObjectURL(chosen.file);
    } else if (chosen?.bytes) {
      url = URL.createObjectURL(
        new Blob([chosen.bytes as BlobPart], {
          type: chosen.format.browserType,
        })
      );
    }

    setPreviewUrl(url);

    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [chosen]);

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

      setChecked(
        isVideo(format)
          ? { format, size, state: "video" }
          : {
              state: "refused",
              text: notVideoText(format, "The file at that address"),
            }
      );
    } catch (error) {
      if (mountedRef.current && !controller.signal.aborted) {
        setChecked({ state: "failed", text: checkFailureText(error) });
      }
    }
  }, [address]);

  const addAddress = useCallback(async (): Promise<void> => {
    if (!address || cannotAdd || detailsProblem(details) || known) return;

    const video: EntryFields = {
      addedAt: new Date().toISOString(),
      id: newVideoId(),
      source: { address },
      ...(checked.state === "video" && {
        contentType: checked.format.browserType,
        size: checked.size,
      }),
      ...(thumbnail && { thumbnail }),
    };

    setAdding(true);

    const before = { listed: false };
    const saved = await catalog.change(addingTold(details, video, before));

    if (!mountedRef.current) return;

    setAdding(false);

    if ("problem" in saved) {
      setAddProblem(saved.problem);
      return;
    }

    const entry = entryAt(saved.catalog.videos, { address });

    if (entry) onAdded(entry, before.listed);
  }, [
    address,
    cannotAdd,
    catalog,
    checked,
    details,
    known,
    onAdded,
    thumbnail,
  ]);

  const choose = useCallback(
    (next: Chosen | string): void => {
      if (typeof next === "string") {
        setUploadProblem(next);
        return;
      }

      setChosen(next);
      setUploadProblem(sizeProblem(next.size));
      setDuration(undefined);
      setFrame(undefined);
      setFrameAt(FIRST_FRAME_AT * 100);
      setUploadDetails((current) =>
        current.title
          ? current
          : { ...current, title: next.name.replace(/\.[^.]+$/, "") }
      );
      setWritten(undefined);
      flow.reset();
    },
    [flow]
  );
  const chooseOnComputer = useCallback(
    async (file: File): Promise<void> => {
      const head = new Uint8Array(
        await file.slice(0, MEDIA_SIGNATURE_BYTES).arrayBuffer()
      );
      const format = headFormat(head, file.size);

      choose(
        isVideo(format)
          ? { file, format, kind: "computer", name: file.name, size: file.size }
          : NOT_A_VIDEO_FILE_TEXT(file.name, format)
      );
    },
    [choose]
  );
  const chooseInOs = useCallback(async (): Promise<void> => {
    setReading(true);

    try {
      const picked = await pickOpen(VIDEO_TYPES);

      if (!picked || !mountedRef.current) return;

      const bytes = new Uint8Array(picked.bytes);
      const original = await statFile(picked.handle);

      if (!mountedRef.current) return;
      if (original.size !== bytes.length) {
        choose(CHANGED_TEXT);
        return;
      }

      const format = headFormat(bytes, bytes.length);

      choose(
        isVideo(format)
          ? {
              bytes,
              format,
              handle: picked.handle,
              kind: "os",
              name: picked.name,
              original,
              size: original.size,
            }
          : NOT_A_VIDEO_FILE_TEXT(picked.name, format)
      );
    } catch (error) {
      if (mountedRef.current) choose(chooseFailureText(error));
    } finally {
      if (mountedRef.current) setReading(false);
    }
  }, [choose]);

  useEffect((): (() => void) | undefined => {
    if (!folder) return undefined;

    let live = true;

    folderVideosOf(folder)
      .then(({ more, videos }) => {
        if (live) {
          setFolderVideos(videos);
          setFolderMore(more);
          setFolderPick(videos[0] ?? "");
        }
      })
      .catch(() => {
        if (live) setFolderVideos([]);
      });

    return () => {
      live = false;
    };
  }, [folder]);

  const chooseInFolder = useCallback(async (): Promise<void> => {
    if (!folder || !folderPick) return;

    setReading(true);

    try {
      const { size } = await folder.stat(folderPick);
      const { handle } = await folder.fileHandle(folderPick);
      const original = await statFile(handle);
      const bytes =
        size > MAX_FOLDER_READ_BYTES
          ? undefined
          : new Uint8Array((await folder.read(folderPick)).bytes);

      if (!mountedRef.current) return;

      const format = bytes
        ? headFormat(bytes, bytes.length)
        : formatOfName(folderPick);
      const name = folderPick.slice(folderPick.lastIndexOf("/") + 1);

      choose(
        isVideo(format)
          ? {
              ...(bytes && { bytes }),
              format,
              handle,
              kind: "os",
              name,
              original,
              path: pathIn(folder, folderPick),
              size: bytes?.length ?? size,
            }
          : NOT_A_VIDEO_FILE_TEXT(name, format)
      );
    } catch (error) {
      if (mountedRef.current) choose(chooseFailureText(error));
    } finally {
      if (mountedRef.current) setReading(false);
    }
  }, [choose, folder, folderPick]);

  const entryFields = useCallback(
    (): Omit<EntryFields, "source"> => ({
      addedAt: new Date().toISOString(),
      ...(chosen && {
        contentType: chosen.format.browserType,
        size: chosen.size,
      }),
      ...(duration !== undefined && {
        duration: Math.round(duration * 10) / 10,
      }),
      id: newVideoId(),
      ...(frame && { thumbnail: frame }),
    }),
    [chosen, duration, frame]
  );

  const addUploaded = useCallback(
    (
      change: CatalogHandle["change"],
      toAdd: VideoDetails,
      fields: EntryFields
    ): Promise<UploadWrite> => {
      const { source } = fields;
      const before = { listed: false };

      if (mountedRef.current) setWritten({ state: "writing" });

      return change(addingTold(toAdd, fields, before)).then((saved) => {
        const entry =
          "catalog" in saved && "address" in source
            ? entryAt(saved.catalog.videos, source)
            : undefined;

        if (mountedRef.current && "address" in source) {
          if (entry) {
            setWritten({ state: "written" });
            onAddedRef.current(entry, before.listed);
          } else {
            setWritten({
              address: source.address,
              problem: "problem" in saved ? saved.problem : NOT_LISTED_TEXT,
              state: "failed",
            });
          }
        }

        return entry ? saved : { state: "failed" };
      });
    },
    []
  );
  const addAgain = useCallback((): void => {
    const fields = uploadedRef.current;

    if (
      written?.state === "failed" &&
      fields &&
      !detailsProblem(uploadDetails)
    ) {
      addUploaded(catalog.change, uploadDetails, fields).then((write) => {
        if (isWritten(write)) flow.entryWritten();
      });
    }
  }, [addUploaded, catalog, flow, uploadDetails, written]);

  const upload = useCallback(async (): Promise<void> => {
    if (
      !chosen ||
      cannotAdd ||
      sizeProblem(chosen.size) ||
      detailsProblem(uploadDetails) ||
      locked ||
      uploadedNotAdded ||
      flow.retained
    ) {
      return;
    }

    setReading(true);

    const file = await toUpload(chosen);

    if (!mountedRef.current) return;

    setReading(false);

    if (!file) {
      setUploadProblem(CHANGED_TEXT);
      return;
    }

    const fields = entryFields();
    const { change } = catalog;
    const place = pendingPlace(catalog);
    const toAdd = uploadDetails;

    setUploadProblem(undefined);
    setWritten(undefined);
    await flow.start(
      file,
      ({ address: uploaded }) => {
        const entry = { ...fields, source: { address: uploaded } };

        uploadedRef.current = entry;

        return addUploaded(change, toAdd, entry);
      },
      place && { ...place, details: toAdd, fields, kind: "add" }
    );
  }, [
    addUploaded,
    cannotAdd,
    catalog,
    chosen,
    entryFields,
    flow,
    locked,
    uploadDetails,
    uploadedNotAdded,
  ]);

  const addInPlace = useCallback(async (): Promise<void> => {
    if (
      chosen?.kind !== "os" ||
      !chosen.path ||
      cannotAdd ||
      detailsProblem(uploadDetails) ||
      locked ||
      uploadedNotAdded
    ) {
      return;
    }

    const fields: EntryFields = {
      ...entryFields(),
      source: { path: chosen.path },
    };
    const before = { listed: false };

    setUploadProblem(undefined);
    setReading(true);

    const saved = await catalog.change(
      addingTold(uploadDetails, fields, before)
    );

    if (!mountedRef.current) return;

    setReading(false);

    const entry =
      "catalog" in saved
        ? entryAt(saved.catalog.videos, fields.source)
        : undefined;

    if (entry) {
      onAddedRef.current(entry, before.listed);
    } else {
      setUploadProblem("problem" in saved ? saved.problem : NOT_LISTED_TEXT);
    }
  }, [
    cannotAdd,
    catalog,
    chosen,
    entryFields,
    locked,
    uploadDetails,
    uploadedNotAdded,
  ]);

  const seekPreview = (share: number): void => {
    const preview = previewRef.current;

    if (preview && duration) {
      Object.assign(preview, { currentTime: duration * share });
    }
  };

  const findAtAddress = useCallback(async (): Promise<void> => {
    if (!catalogAddress || cannotAdd) return;

    findRef.current?.abort();

    const controller = new AbortController();

    findRef.current = controller;
    setCatalogNote(undefined);
    setFound({ state: "reading", text: FINDING_CATALOG_TEXT });

    try {
      const { address: at, size } = await headCatalog(catalogAddress, {
        signal: controller.signal,
      });

      if (!mountedRef.current || controller.signal.aborted) return;
      if (size > MAX_CATALOG_BYTES) {
        setFound({ state: "failed", text: tooLargeText(size) });
        return;
      }

      setFound({ state: "reading", text: DOWNLOADING_TEXT });

      const read = await downloadCatalog(at, { signal: controller.signal });

      if (!mountedRef.current || controller.signal.aborted) return;

      setFound(
        "problem" in read
          ? { state: "failed", text: read.problem }
          : {
              catalog: read.catalog,
              name: read.catalog.title ?? shortAddress(catalogAddress),
              state: "read",
            }
      );
    } catch (error) {
      if (mountedRef.current && !controller.signal.aborted) {
        setFound({ state: "failed", text: findFailureText(error) });
      }
    }
  }, [cannotAdd, catalogAddress]);

  const findInOs = useCallback(async (): Promise<void> => {
    if (cannotAdd) return;

    setCatalogNote(undefined);
    setFound({ state: "reading", text: READING_FILE_TEXT });

    try {
      const picked = await pickOpen([".json"]);

      if (!mountedRef.current) return;

      setFound(
        picked
          ? foundIn(new Uint8Array(picked.bytes), picked.name)
          : { state: "idle" }
      );
    } catch (error) {
      if (mountedRef.current) {
        setFound({ state: "failed", text: chooseFailureText(error) });
      }
    }
  }, [cannotAdd]);

  const findOnComputer = useCallback(
    async (file: File): Promise<void> => {
      if (cannotAdd) return;

      setCatalogNote(undefined);
      if (file.size > MAX_CATALOG_BYTES) {
        setFound({ state: "failed", text: tooLargeText(file.size) });
        return;
      }

      setFound({ state: "reading", text: READING_FILE_TEXT });

      try {
        const bytes = new Uint8Array(await file.arrayBuffer());

        if (mountedRef.current) setFound(foundIn(bytes, file.name));
      } catch {
        if (mountedRef.current) {
          setFound({ state: "failed", text: FILE_NOT_READ_TEXT });
        }
      }
    },
    [cannotAdd]
  );

  const addCatalog = useCallback(async (): Promise<void> => {
    if (found.state !== "read" || cannotAdd || addingCatalog) return;

    const told: ImportTold = { playlists: 0, videos: 0 };

    setAddingCatalog(true);
    setCatalogNote(undefined);

    const saved = await catalog.change(importingCatalog(found.catalog, told));

    if (!mountedRef.current) return;

    setAddingCatalog(false);

    if ("problem" in saved) {
      setCatalogNote({ failed: true, text: saved.problem });
    } else if (saved.state === "unchanged") {
      setCatalogNote({ failed: false, text: nothingNewText(found.name) });
    } else {
      onAddedCatalog({ ...told, title: found.name });
    }
  }, [addingCatalog, cannotAdd, catalog, found, onAddedCatalog]);

  const tabId = (name: Tab): string => `${id}-tab-${name}`;
  const panelId = (name: Tab): string => `${id}-panel-${name}`;
  const addressProblem = invalidAddress ? INVALID_ADDRESS_TEXT : undefined;
  const addressWhyNot =
    addressProblem ??
    (address ? cannotAdd : undefined) ??
    (known ? alreadyThereText(known.title) : undefined) ??
    (checked.state === "refused" ? checked.text : undefined) ??
    (address ? detailsProblem(details) : undefined);
  const uploadWhyNot =
    uploadProblem ??
    (chosen ? (cannotAdd ?? detailsProblem(uploadDetails)) : undefined);

  return (
    <div className="scrim">
      <div
        aria-labelledby={`${id}-title`}
        aria-modal="true"
        className="sheet"
        role="dialog"
      >
        <header className="sheet-header">
          <h2 className="section-title" id={`${id}-title`}>
            Import
          </h2>
          <button
            aria-label="Close"
            className="icon-button"
            onClick={onClose}
            title="Close"
            type="button"
          >
            <CloseIcon />
          </button>
        </header>
        <div aria-label="Import" className="sheet-tabs" role="tablist">
          {(
            [
              ["video", VIDEO_TAB_LABEL],
              ["catalog", CATALOG_TAB_LABEL],
            ] as const
          ).map(([name, label]) => (
            <button
              key={name}
              aria-controls={panelId(name)}
              aria-selected={level === name}
              id={tabId(name)}
              onClick={() => setLevel(name)}
              role="tab"
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
        <div
          aria-labelledby={tabId("video")}
          className="sheet-level"
          hidden={level !== "video"}
          id={panelId("video")}
          role="tabpanel"
        >
          <div
            aria-labelledby={tabId("video")}
            className="sheet-tabs sheet-subtabs"
            role="tablist"
          >
            {(
              [
                ["address", "Already on Autonomi"],
                ["upload", "Upload a video file"],
              ] as const
            ).map(([name, label]) => (
              <button
                key={name}
                aria-controls={panelId(name)}
                aria-selected={videoTab === name}
                id={tabId(name)}
                onClick={() => setVideoTab(name)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <section
            aria-labelledby={tabId("address")}
            className="sheet-panel"
            hidden={level !== "video" || videoTab !== "address"}
            id={panelId("address")}
            role="tabpanel"
          >
            <label className="field" htmlFor={`${id}-address`}>
              Address
            </label>
            <div className="address-row">
              <input
                ref={firstFieldRef}
                aria-invalid={invalidAddress || undefined}
                id={`${id}-address`}
                onChange={({ target }) => {
                  checkRef.current?.abort();
                  setAddressText(target.value);
                  setChecked({ state: "idle" });
                  setAddProblem(undefined);
                }}
                placeholder="Autonomi Address"
                spellCheck={false}
                type="text"
                value={addressText}
              />
              <button
                className="pill"
                disabled={!address || checked.state === "checking"}
                onClick={check}
                type="button"
              >
                Check
              </button>
            </div>
            {addressProblem && (
              <p className="sheet-problem" role="alert">
                {addressProblem}
              </p>
            )}
            {checked.state === "checking" && (
              <p role="status">{CHECKING_TEXT}</p>
            )}
            {checked.state === "failed" && (
              <p className="sheet-problem" role="status">
                {checked.text}
              </p>
            )}
            {checked.state === "video" && (
              <p className="sheet-checked" role="status">
                {`${sentenceCase(describeFile(checked.format))} · ${getFormattedSize(checked.size)}`}
              </p>
            )}
            <VideoFields
              catalog={catalog.catalog}
              details={details}
              disabled={adding}
              onChange={setDetails}
            />
            <PictureChooser
              disabled={adding}
              onChange={setThumbnail}
              thumbnail={thumbnail}
            />
            {(addProblem ?? addressWhyNot) && (
              <p className="sheet-problem">{addProblem ?? addressWhyNot}</p>
            )}
            <div className="sheet-buttons end">
              <button
                className="pill primary"
                disabled={!address || Boolean(addressWhyNot) || adding}
                onClick={addAddress}
                type="button"
              >
                Add
              </button>
            </div>
          </section>
          <section
            aria-labelledby={tabId("upload")}
            className="sheet-panel"
            hidden={level !== "video" || videoTab !== "upload"}
            id={panelId("upload")}
            role="tabpanel"
          >
            <div className="sheet-buttons">
              <button
                className="pill"
                disabled={locked}
                onClick={() => computerRef.current?.click()}
                type="button"
              >
                Choose a file on this computer
              </button>
              <button
                className="pill"
                disabled={locked}
                onClick={chooseInOs}
                type="button"
              >
                Choose a file in this OS
              </button>
            </div>
            {folder && (
              <div className="sheet-buttons">
                {folderVideos && folderVideos.length === 0 ? (
                  <p className="meta">{NO_FOLDER_VIDEOS_TEXT}</p>
                ) : (
                  <>
                    <select
                      aria-label={FOLDER_VIDEOS_LABEL}
                      className="text-field"
                      disabled={locked || !folderVideos}
                      onChange={({ target }) => setFolderPick(target.value)}
                      value={folderPick}
                    >
                      {(folderVideos ?? []).map((video) => (
                        <option key={video} value={video}>
                          {video}
                        </option>
                      ))}
                    </select>
                    <button
                      className="pill"
                      disabled={locked || !folderPick}
                      onClick={chooseInFolder}
                      type="button"
                    >
                      Choose from the folder
                    </button>
                    {folderMore > 0 && (
                      <p className="meta">{moreVideosText(folderMore)}</p>
                    )}
                  </>
                )}
              </div>
            )}
            <input
              ref={computerRef}
              accept="video/*"
              aria-label="A video on this computer"
              onChange={({ target }) => {
                const [file] = target.files ?? [];

                if (file && !locked) chooseOnComputer(file);
                Object.assign(target, { value: "" });
              }}
              type="file"
              hidden
            />
            {chosen && (
              <div className="chosen-video">
                <video
                  ref={previewRef}
                  aria-label={`Preview of ${chosen.name}`}
                  onLoadedMetadata={({ currentTarget }) => {
                    if (!Number.isFinite(currentTarget.duration)) return;

                    setDuration(currentTarget.duration);
                    Object.assign(currentTarget, {
                      currentTime: currentTarget.duration * FIRST_FRAME_AT,
                    });
                  }}
                  onSeeked={({ currentTarget }) => {
                    const made = videoFrame(currentTarget);

                    if (made) setFrame(made);
                  }}
                  preload="auto"
                  src={previewUrl}
                  muted
                  playsInline
                />
                {chosen.kind === "os" && !chosen.bytes && (
                  <p className="note" role="status">
                    {NOT_SHOWN_TEXT}
                  </p>
                )}
                <p className="meta">
                  {[
                    chosen.name,
                    getFormattedSize(chosen.size),
                    chosen.kind === "computer" ? "This computer" : "This OS",
                  ].join(" · ")}
                </p>
                <label className="field" htmlFor={`${id}-frame`}>
                  Thumbnail: the frame at {Math.round(frameAt)}%
                </label>
                <input
                  disabled={!duration}
                  id={`${id}-frame`}
                  max={100}
                  min={0}
                  onChange={({ target }) => {
                    const share = Number(target.value);

                    setFrameAt(share);
                    seekPreview(share / 100);
                  }}
                  type="range"
                  value={frameAt}
                />
                {frame && (
                  <img
                    alt="The video's thumbnail"
                    className="thumbnail-preview"
                    src={frame}
                  />
                )}
              </div>
            )}
            {chosen && (
              <VideoFields
                catalog={catalog.catalog}
                details={uploadDetails}
                disabled={locked}
                onChange={setUploadDetails}
              />
            )}
            {uploadWhyNot && <p className="sheet-problem">{uploadWhyNot}</p>}
            {chosen?.kind === "os" && !chosen.path && (
              <p className="meta">{UPLOAD_TO_LIST_TEXT}</p>
            )}
            <div className="sheet-buttons end">
              {chosen?.kind === "os" && chosen.path && (
                <button
                  className="pill"
                  disabled={
                    Boolean(cannotAdd) ||
                    Boolean(detailsProblem(uploadDetails)) ||
                    locked ||
                    uploadedNotAdded
                  }
                  onClick={addInPlace}
                  type="button"
                >
                  Add without uploading
                </button>
              )}
              <button
                className="pill primary"
                disabled={
                  !chosen ||
                  Boolean(uploadWhyNot) ||
                  locked ||
                  uploadedNotAdded ||
                  flow.retained
                }
                onClick={upload}
                type="button"
              >
                Upload and add
              </button>
            </div>
            <div className="sheet-status" role="status">
              <UploadState
                upload={flow}
                uploaded={
                  <WrittenState
                    onAddAgain={addAgain}
                    written={written}
                    writtenText={UPLOADED_TEXT}
                  />
                }
              />
            </div>
          </section>
        </div>
        <div
          aria-labelledby={tabId("catalog")}
          className="sheet-level"
          hidden={level !== "catalog"}
          id={panelId("catalog")}
          role="tabpanel"
        >
          <p className="meta">{CATALOG_TAB_HELP}</p>
          <div
            aria-labelledby={tabId("catalog")}
            className="sheet-tabs sheet-subtabs"
            role="tablist"
          >
            {(
              [
                ["autonomi", FROM_AUTONOMI_TAB_LABEL],
                ["local", LOCAL_TAB_LABEL],
              ] as const
            ).map(([name, label]) => (
              <button
                key={name}
                aria-controls={panelId(name)}
                aria-selected={catalogTab === name}
                id={tabId(name)}
                onClick={() => setCatalogTab(name)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <section
            aria-labelledby={tabId("autonomi")}
            className="sheet-panel"
            hidden={level !== "catalog" || catalogTab !== "autonomi"}
            id={panelId("autonomi")}
            role="tabpanel"
          >
            <label className="field" htmlFor={`${id}-catalog-address`}>
              Address
            </label>
            <div className="address-row">
              <input
                aria-invalid={invalidCatalogAddress || undefined}
                disabled={Boolean(cannotAdd)}
                id={`${id}-catalog-address`}
                onChange={({ target }) => {
                  findRef.current?.abort();
                  setCatalogAddressText(target.value);
                  setFound({ state: "idle" });
                  setCatalogNote(undefined);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") findAtAddress();
                }}
                placeholder="Autonomi Address"
                spellCheck={false}
                type="text"
                value={catalogAddressText}
              />
              <button
                className="pill"
                disabled={
                  !catalogAddress ||
                  Boolean(cannotAdd) ||
                  found.state === "reading"
                }
                onClick={findAtAddress}
                type="button"
              >
                {LOAD_CATALOG_LABEL}
              </button>
            </div>
            {invalidCatalogAddress && (
              <p className="sheet-problem" role="alert">
                {INVALID_ADDRESS_TEXT}
              </p>
            )}
          </section>
          <section
            aria-labelledby={tabId("local")}
            className="sheet-panel"
            hidden={level !== "catalog" || catalogTab !== "local"}
            id={panelId("local")}
            role="tabpanel"
          >
            <div className="sheet-buttons">
              <button
                className="pill"
                disabled={Boolean(cannotAdd) || found.state === "reading"}
                onClick={findInOs}
                type="button"
              >
                {OS_FILE_LABEL}
              </button>
              <button
                className="pill"
                disabled={Boolean(cannotAdd) || found.state === "reading"}
                onClick={() => catalogFileRef.current?.click()}
                type="button"
              >
                {COMPUTER_FILE_LABEL}
              </button>
            </div>
            <input
              ref={catalogFileRef}
              accept=".json,application/json"
              aria-label={CATALOG_FILE_INPUT_LABEL}
              onChange={({ target }) => {
                const [file] = target.files ?? [];

                if (file) findOnComputer(file);
                Object.assign(target, { value: "" });
              }}
              type="file"
              hidden
            />
          </section>
          { }
          {level === "catalog" &&
            (found.state !== "idle" || cannotAdd !== undefined) && (
              <div className="sheet-panel">
                {found.state === "reading" && <p role="status">{found.text}</p>}
                {found.state === "failed" && (
                  <p className="sheet-problem" role="status">
                    {found.text}
                  </p>
                )}
                {found.state === "read" && plan && (
                  <div
                    aria-label="Catalog found"
                    className="confirm"
                    role="group"
                  >
                    <p>
                      <strong>{found.name}</strong>
                      {` · ${countsText(found.catalog.videos.length, found.catalog.playlists.length)}`}
                    </p>
                    {plan.videos.length === 0 && plan.playlists.length === 0 ? (
                      <p role="status">{nothingNewText(found.name)}</p>
                    ) : (
                      <>
                        <p>{skippedText(plan.skipped)}</p>
                        {catalogNote && (
                          <p
                            className={
                              catalogNote.failed ? "sheet-problem" : "note"
                            }
                            role="status"
                          >
                            {catalogNote.text}
                          </p>
                        )}
                        <div className="sheet-buttons end">
                          <button
                            className="pill primary"
                            disabled={Boolean(cannotAdd) || addingCatalog}
                            onClick={addCatalog}
                            type="button"
                          >
                            {addCatalogLabel(
                              plan.videos.length,
                              plan.playlists.length
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
                {cannotAdd && <p className="sheet-problem">{cannotAdd}</p>}
              </div>
            )}
        </div>
      </div>
    </div>
  );
};

export default memo(ImportSheet);
