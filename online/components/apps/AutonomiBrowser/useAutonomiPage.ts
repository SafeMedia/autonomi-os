import { basename, join } from "path";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CATALOGS_TITLE,
  CATALOGS_URL,
  isSearchUrl,
  isSiteMakerUrl,
  searchQueryOf,
  searchTitle,
  SITE_MAKER_TITLE,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  type ImportNote,
  listedNoteText,
} from "components/apps/AutonomiBrowser/CatalogImport";
import {
  type CraftedCatalog,
  craftedCatalogOf,
} from "components/apps/AutonomiBrowser/catalogOffers";
import {
  FILE_TIMEOUT_MS,
  IMAGE_DOWNLOADS_AT_ONCE,
  MAX_FILE_BYTES,
  MAX_PAGE_IMAGES,
} from "components/apps/AutonomiBrowser/config";
import {
  BOOKMARKS_TITLE,
  BOOKMARKS_URL,
  type BrowserProgress,
  describeFile,
  failureText,
  type FileKind,
  fileKindOf,
  headFormat,
  isCatalogPath,
  isObjectUrlType,
  isPlayable,
  lastingFailureText,
  lastingReadFailureText,
  LINKED_FILE_NAME,
  playbackFailureText,
  PRIVATE_FILE_TEXT,
  type RenderedPage,
  renderPage,
  saveName,
  shortAddress,
  SVG_FORMAT,
  svgDataUrl,
  unloadMedia,
} from "components/apps/AutonomiBrowser/functions";
import { createPageMemory } from "components/apps/AutonomiBrowser/pageMemory";
import { SEARCH_KIND } from "components/apps/AutonomiBrowser/searchCatalogs";
import { recordSavedCopy } from "components/system/Files/FileEntry/autonomiFileActions";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess } from "contexts/process";
import {
  antDisplayName,
  type AntEntry,
  type AntManifest,
  decodeManifest,
  encodeDataMap,
  isAntFile,
  isAntManifestError,
  readAntManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import {
  autonomiAddressOf,
  isManifestLink,
  manifestBytesOf,
} from "utils/apps/autonomiLinks";
import {
  AUTONOMI_STREAM_MAX_BYTES,
  type AutonomiStream,
  type AutonomiVideo,
  autonomiVideoFromBytes,
  openAutonomiStream,
  openAutonomiVideo,
  openFailureText,
  PRIVATE_FILE_NAME,
  readAutonomiHead,
} from "utils/apps/autonomiMedia";
import {
  type AutonomiFileRef,
  downloadFromAutonomi,
  invalidAutonomiAddressError,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import { type CatalogKind, catalogKindOf } from "utils/apps/autoTubeFiles";
import { importCatalogFromFile, importedText } from "utils/apps/catalogImport";
import { type DatabaseKind, databaseKindOf } from "utils/apps/dbViewerFiles";
import { onlineImagesBlockFor, UNKNOWN_APP_NAME } from "utils/apps/fileOrigins";
import { type PointerState, readPointerState } from "utils/apps/listPointer";
import { privateUploadOf } from "utils/apps/uploadedFile";
import { DOWNLOADS_FOLDER } from "utils/constants";
import { loadFiles } from "utils/functions";
import { type MediaSignature } from "utils/mediaSignature";


export type PageImage = { error: string } | { src: string };

export type PageMedia = {
  attach: (element: HTMLMediaElement) => () => void;
  audio: boolean;
  close: () => void;
  name: string;
  src: string;
  streamed: boolean;
};

export type ManifestPageEntry = {
  address?: string;
  name: string;
  size?: bigint | number;
};

export type AntTarget = { file: AutonomiFileRef; name: string };

export type LastingVersion = { address: string; target: string };

export type PageFile =
  | { address: string; lasting?: string; private?: undefined }
  | { address?: undefined; lasting?: undefined; private: true };

type PageContent =
  | {
      appName: string;
      kind: "madeBy";
      pending: AntTarget;
    }
  | {
      entries: ManifestPageEntry[];
      kind: "manifest";
      title: string;
    }
  | { kind: "bookmarks" }
  | {
      kind: "catalogs";
      note?: ImportNote;
    }
  | { kind: "search"; query: string }
  | { kind: "siteMaker" }
  | (PageFile & {
      bytes?: Uint8Array;
      catalog?: CatalogKind;
      crafted?: CraftedCatalog;
      database?: DatabaseKind;
      format?: MediaSignature;
      kind: "file";
      size?: number;
    })
  | (PageFile & { format: MediaSignature; kind: "image"; src: string })
  | (PageFile & { format: MediaSignature; kind: "media"; media: PageMedia })
  | (PageFile & {
      kind: "loading";
      name: string;
    })
  | (PageFile & { kind: "markdown"; rendered: RenderedPage; text: string })
  | (Partial<PageFile> & { heading: string; kind: "message"; text: string });

export type Page = PageContent & {
  fileName?: string;
  serial: number;
  url: string;
};

const pageAddress = (page?: Page): string | undefined =>
  page && "address" in page ? page.address : undefined;

const pageLasting = (page?: Page): string | undefined =>
  page && "lasting" in page ? page.lasting : undefined;

const lastingOf = (page?: Page): LastingVersion | undefined => {
  const address = pageLasting(page);
  const target = pageAddress(page);

  return address === undefined || target === undefined
    ? undefined
    : { address, target };
};

const showsPrivate = (page?: Page): boolean =>
  page !== undefined && "private" in page && page.private === true;

const pageFileOf = (file: AutonomiFileRef, lasting?: string): PageFile =>
  typeof file === "string"
    ? { address: file, ...(lasting && { lasting }) }
    : { private: true };

const fileKeyOf = (file: AutonomiFileRef): string =>
  typeof file === "string" ? file : privateUploadOf(file.dataMap).dataMap;

const showsFile = (
  page: Page | undefined,
  file: PageFile,
  url: string
): boolean => {
  if (page === undefined || page.kind === "message") return false;

  return file.address === undefined
    ? showsPrivate(page) && page.url === url
    : pageAddress(page) === file.address || pageLasting(page) === file.address;
};

export type SaveState =
  | { name: string; state: "saved" }
  | { state: "failed"; text: string }
  | { state: "saving" };

export type AutonomiPageState = {
  address?: string;
  allowOnlineImages: () => void;
  fileName?: string;
  images: Record<string, PageImage>;
  isLoading: (address: string) => boolean;
  lasting?: LastingVersion;
  mediaFailed: (media: PageMedia, code?: number) => void;
  mediaReady: (media: PageMedia) => void;
  openAppFile: () => void;
  page?: Page;
  privateFileName?: string;
  progress?: BrowserProgress;
  reload: () => void;
  save: () => void;
  saving?: SaveState;
  stop: () => void;
  title?: string;
};

type PageResources = {
  hold: (letGo: () => void) => void;
  objectUrl: (blob: Blob) => string | undefined;
  release: () => void;
  signal: AbortSignal;
};

type Opened =
  | { bytes: Uint8Array; kind: "whole" }
  | { format?: MediaSignature; kind: "stream"; stream: AutonomiStream }
  | { format?: MediaSignature; kind: "too-large"; size?: number };

type Starting = { controller: AbortController; media: PageMedia };

type LoadOptions = {
  approved?: AntTarget;
  fresh?: boolean;
};

const pageResources = (): PageResources => {
  const controller = new AbortController();
  const urls: string[] = [];
  const held: (() => void)[] = [];

  return {
    hold: (letGo) => {
      if (controller.signal.aborted) letGo();
      else held.push(letGo);
    },
    objectUrl: (blob) => {
      const url =
        controller.signal.aborted || !isObjectUrlType(blob.type)
          ? undefined
          : URL.createObjectURL(blob);

      if (url) urls.push(url);

      return url;
    },
    release: () => {
      controller.abort();
      held.splice(0).forEach((letGo) => letGo());
      urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
    },
    signal: controller.signal,
  };
};

const pageMedia = (
  video: AutonomiVideo,
  format: MediaSignature,
  name = video.name
): PageMedia => {
  let playing: HTMLMediaElement | undefined;
  let closed = false;

  return {
    attach: (element) => {
      playing = element;

      return () => {
        if (playing === element) playing = undefined;
      };
    },
    audio: format.kind === "audio",
    close: () => {
      if (closed) return;

      closed = true;
      if (playing) unloadMedia(playing);
      playing = undefined;
      video.close();
    },
    name,
    src: video.src,
    streamed: video.streamed,
  };
};

const isTooLarge = (error: unknown): boolean =>
  isAutonomiDownloadError(error) && error.reason === "too-large";

const pictureUrl = (
  bytes: Uint8Array,
  format: MediaSignature,
  resources: PageResources
): string | undefined => {
  if (resources.signal.aborted) return undefined;

  return format.browserType === SVG_FORMAT.browserType
    ? svgDataUrl(bytes)
    : resources.objectUrl(
        new Blob([bytes as BlobPart], { type: format.browserType })
      );
};

const openFile = async (
  file: AutonomiFileRef,
  signal: AbortSignal,
  report: (progress: BrowserProgress) => void
): Promise<Opened> => {
  try {
    return {
      bytes: await downloadFromAutonomi(file, {
        maxBytes: MAX_FILE_BYTES,
        onProgress: report,
        signal,
        timeoutMs: FILE_TIMEOUT_MS,
      }),
      kind: "whole",
    };
  } catch (error) {
    if (!isTooLarge(error)) throw error;

    const { size } = error as { size?: unknown };
    const knownSize = typeof size === "number" ? size : undefined;

    report({ phase: "checking" });

    try {
      const stream =
        knownSize === undefined || knownSize <= AUTONOMI_STREAM_MAX_BYTES
          ? await openAutonomiStream(file, { signal })
          : undefined;

      if (stream) {
        return {
          format: headFormat(stream.head, stream.size),
          kind: "stream",
          stream,
        };
      }

      const head = await readAutonomiHead(file, { signal });

      return {
        format: headFormat(head.head, head.size),
        kind: "too-large",
        size: head.size,
      };
    } catch (headError) {
      if (signal.aborted) throw headError;

      return { kind: "too-large", size: knownSize };
    }
  }
};

type AtAddress =
  { kind: "file"; opened: Opened } | { kind: "lasting"; target: string };

const LASTING_READ_ERROR_NAME = "LastingReadError";

const isLastingReadError = (error: unknown): error is Error =>
  error instanceof Error && error.name === LASTING_READ_ERROR_NAME;

type PointerAnswer = { kind: "pointer"; target?: string };
type FileAnswer =
  { error: unknown; kind: "failed" } | { kind: "file"; opened: Opened };

const letGoOf = (fileRead: Promise<FileAnswer>): void => {
  fileRead.then((answer) => {
    if (answer.kind === "file" && answer.opened.kind === "stream") {
      answer.opened.stream.close();
    }
  });
};

const openAddress = async (
  address: string,
  knownLasting: boolean,
  signal: AbortSignal,
  report: (progress: BrowserProgress) => void
): Promise<AtAddress> => {
  if (knownLasting) {
    let state: PointerState | undefined;

    try {
      state = await readPointerState(address, { signal });
    } catch (error) {
      if (signal.aborted) throw error;

      throw Object.assign(new Error(lastingReadFailureText(error)), {
        name: LASTING_READ_ERROR_NAME,
      });
    }

    if (state) return { kind: "lasting", target: state.target };

    return { kind: "file", opened: await openFile(address, signal, report) };
  }

  const download = new AbortController();
  const pointer = new AbortController();

  signal.addEventListener(
    "abort",
    () => {
      download.abort();
      pointer.abort();
    },
    { once: true }
  );

  const pointerRead: Promise<PointerAnswer> = readPointerState(address, {
    signal: pointer.signal,
  }).then(
    (state) => ({ kind: "pointer", target: state?.target }),
    () => ({ kind: "pointer" })
  );
  const fileRead: Promise<FileAnswer> = openFile(
    address,
    download.signal,
    report
  ).then(
    (opened) => ({ kind: "file", opened }),
    (error: unknown) => ({ error, kind: "failed" })
  );
  const first = await Promise.race([pointerRead, fileRead]);

  if (first.kind === "file") {
    pointer.abort();

    return first;
  }

  const { target } = first.kind === "pointer" ? first : await pointerRead;

  if (target !== undefined) {
    download.abort();
    letGoOf(fileRead);

    return { kind: "lasting", target };
  }

  const file = first.kind === "failed" ? first : await fileRead;

  if (file.kind === "failed") throw file.error;

  return file;
};

const imageFailure = (error: unknown): string =>
  `This picture could not be shown. ${failureText(error)}`;

const pictureOf = (
  bytes: Uint8Array,
  resources: PageResources
): PageImage | undefined => {
  const kind = fileKindOf(bytes);

  if (kind.kind !== "image") {
    return {
      error: `Not a picture: ${
        kind.kind === "text" ? "text" : describeFile(kind.format)
      }.`,
    };
  }

  const src = pictureUrl(bytes, kind.format, resources);

  return src ? { src } : undefined;
};

type KeptPictures = {
  find: (address: string) => Uint8Array | undefined;
  keep: (address: string, bytes: Uint8Array) => void;
};

const fetchImages = (
  addresses: string[],
  resources: PageResources,
  kept: KeptPictures,
  shown: (address: string, image: PageImage) => void
): void => {
  const queue: string[] = [];
  const { signal } = resources;

  addresses.forEach((address) => {
    const bytes = kept.find(address);

    if (!bytes) {
      queue.push(address);

      return;
    }

    const image = pictureOf(bytes, resources);

    if (!image) return;
    if ("src" in image) kept.keep(address, bytes);
    shown(address, image);
  });

  const next = async (): Promise<void> => {
    const address = queue.shift();

    if (!address || signal.aborted) return;

    let image: PageImage | undefined;

    try {
      const bytes = await downloadFromAutonomi(address, {
        maxBytes: MAX_FILE_BYTES,
        signal,
        timeoutMs: FILE_TIMEOUT_MS,
      });

      if (signal.aborted) return;

      image = pictureOf(bytes, resources);

      if (!image) return;
      if ("src" in image) kept.keep(address, bytes);
    } catch (error) {
      if (signal.aborted) return;

      image = { error: imageFailure(error) };
    }

    shown(address, image);
    await next();
  };

  Array.from({ length: IMAGE_DOWNLOADS_AT_ONCE }, next);
};

const NO_IMAGES: Record<string, PageImage> = {};

type ShownPictures = { images: Record<string, PageImage>; key: string };

const NONE_SHOWN: ShownPictures = { images: NO_IMAGES, key: "" };

export const usePagePictures = (
  addresses: readonly string[]
): Record<string, PageImage> => {
  const memory = useMemo(() => createPageMemory(MAX_PAGE_IMAGES), []);
  const [shown, setShown] = useState<ShownPictures>(NONE_SHOWN);
  const key = addresses.join(" ");

  useEffect(() => {
    const resources = pageResources();

    if (key) {
      fetchImages(
        key.split(" "),
        resources,
        {
          find: (address) => memory.picture(address),
          keep: (address, bytes) => memory.keepPage(address, bytes),
        },
        (address, image) =>
          setShown((current) => ({
            images: {
              ...(current.key === key ? current.images : NO_IMAGES),
              [address]: image,
            },
            key,
          }))
      );
    }

    return () => {
      resources.release();
      setShown(NONE_SHOWN);
    };
  }, [key, memory]);

  return shown.key === key ? shown.images : NO_IMAGES;
};

const addressTitle = (address: string | undefined, ext = ""): string =>
  address === undefined ? PRIVATE_FILE_TEXT : `${shortAddress(address)}${ext}`;

const namingAddress = (page: Partial<PageFile>): string | undefined =>
  page.lasting ?? page.address;

const pageTitle = (page: Page): string => {
  switch (page.kind) {
    case "search":
      return page.query ? searchTitle(page.query) : "";
    case "bookmarks":
      return BOOKMARKS_TITLE;
    case "catalogs":
      return CATALOGS_TITLE;
    case "siteMaker":
      return SITE_MAKER_TITLE;
    case "manifest":
      return page.title;
    case "loading":
      return page.name;
    case "madeBy":
      return page.pending.name;
    case "markdown":
      return page.rendered.title || addressTitle(namingAddress(page));
    case "media":
      return page.media.name;
    case "message":
      return page.address || page.private
        ? addressTitle(namingAddress(page))
        : "";
    case "file":
      return addressTitle(
        namingAddress(page),
        page.catalog || page.crafted ? ".json" : (page.format?.ext ?? "")
      );
    default:
      return addressTitle(namingAddress(page), page.format.ext);
  }
};

const stoppedPage = (file: PageFile): PageContent => ({
  ...file,
  heading: "Stopped",
  kind: "message",
  text: "The download stopped before the file arrived. Reload to try again.",
});

const sameFile = (page: PageFile): PageFile =>
  page.address === undefined
    ? { private: true }
    : { address: page.address, ...(page.lasting && { lasting: page.lasting }) };

export const NOT_AN_AUTONOMI_FILE_TEXT = "This is not a valid Autonomi file.";
export const UNREADABLE_AUTONOMI_FILE_TEXT =
  "The Autonomi file could not be read.";
export const NOT_A_MANIFEST_LINK_TEXT =
  "This link could not be read: part of it may have been lost when it was copied.";
export const CATALOG_FILE_NOT_READ_TEXT =
  "The catalog's file could not be read.";
export const UNNAMED_PRIVATE_TEXT = "A private file with no name";

const manifestPageEntry = ({
  path,
  size,
  source,
}: AntEntry): ManifestPageEntry => {
  const address = source.kind === "public" ? source.address : undefined;

  return {
    ...(address && { address }),
    name: path ?? (address ? shortAddress(address) : UNNAMED_PRIVATE_TEXT),
    ...(size !== undefined && { size }),
  };
};

const antTargetOf = (
  manifest: AntManifest,
  name: string
): AntTarget | PageContent => {
  const source = singleSourceOf(manifest);

  if (!source) {
    return {
      entries: manifest.entries.map(manifestPageEntry),
      kind: "manifest",
      title: manifest.name ?? name,
    };
  }

  return {
    file:
      source.kind === "public"
        ? source.address
        : { dataMap: encodeDataMap(source) },
    name: manifest.entries[0].path ?? name,
  };
};

const linkedAntTarget = (link: string): AntTarget | PageContent => {
  const bytes = manifestBytesOf(link);

  if (bytes) {
    try {
      return antTargetOf(decodeManifest(bytes), LINKED_FILE_NAME);
    } catch {
      // empty
    }
  }

  return {
    heading: "This link could not be opened",
    kind: "message",
    text: NOT_A_MANIFEST_LINK_TEXT,
  };
};

const VIEWER_MISSING: PageContent = {
  heading: "This page could not be shown",
  kind: "message",
  text: "The Markdown viewer could not be loaded.",
};

const useAutonomiPage = (
  id: string,
  url: string,
  nameOf?: (address: string) => string | undefined,
  renamedAs?: (address: string) => string | undefined
): AutonomiPageState => {
  const { closing = false, libs } = useProcess(id);
  const fs = useFileSystemActions();
  const { createPath, readFile, stat, updateFolder } = fs;
  const [ready, setReady] = useState<boolean>();
  const [page, setPage] = useState<Page>();
  const [progress, setProgress] = useState<BrowserProgress>();
  const [images, setImages] = useState<Record<string, PageImage>>({});
  const [saving, setSaving] = useState<SaveState>();
  const pageRef = useRef<Page>(undefined);
  const loadsRef = useRef(0);
  const serialRef = useRef(0);
  const loadingRef = useRef<AbortController>(undefined);
  const loadingKeyRef = useRef<string>(undefined);
  const startingRef = useRef<Starting>(undefined);
  const resourcesRef = useRef<PageResources>(undefined);
  const loadedUrlRef = useRef<string>(undefined);
  const fileNameRef = useRef<string>(undefined);
  const mountedRef = useRef(false);
  const memory = useMemo(() => createPageMemory(), []);
  const lastingRef = useRef(new Map<string, string>());
  const handedRef = useRef(new Map<string, ImportNote>());
  const importHanded = useCallback(
    async (path: string, fresh: boolean): Promise<ImportNote> => {
      const kept = fresh ? undefined : handedRef.current.get(path);

      if (kept) return kept;

      let note: ImportNote;

      try {
        const done = await importCatalogFromFile(fs, path, SEARCH_KIND);

        note =
          done.state === "imported"
            ? { text: importedText(done) }
            : done.state === "listed"
              ? { text: listedNoteText(done.path) }
              : { problem: true, text: done.problem };
      } catch {
        note = { problem: true, text: CATALOG_FILE_NOT_READ_TEXT };
      }

      handedRef.current.set(path, note);

      return note;
    },
    [fs]
  );
  const show = useCallback(
    (content: PageContent, resources = pageResources()): void => {
      serialRef.current += 1;

      const next: Page = {
        ...content,
        fileName: fileNameRef.current,
        serial: serialRef.current,
        url: loadedUrlRef.current ?? "",
      };

      resourcesRef.current?.release();
      resourcesRef.current = resources;
      pageRef.current = next;
      setPage(next);
      setImages({});
      setSaving(undefined);
    },
    []
  );
  const showFile = useCallback(
    (
      shown: PageFile,
      key: string,
      bytes: Uint8Array,
      kind: Exclude<FileKind, { kind: "media" }>,
      fresh = false
    ): void => {
      const resources = pageResources();

      const catalog =
        kind.kind === "text" && shown.address !== undefined
          ? catalogKindOf(kind.text)
          : undefined;
      const crafted =
        kind.kind === "text" && shown.address !== undefined && !catalog
          ? craftedCatalogOf(kind.text)
          : undefined;
      const database =
        catalog ||
        crafted ||
        kind.kind === "image" ||
        shown.address === undefined
          ? undefined
          : databaseKindOf(bytes, kind.kind === "text" ? kind.text : undefined);

      if (kind.kind === "text" && (catalog || crafted)) {
        show(
          {
            ...shown,
            bytes,
            ...(catalog && { catalog }),
            ...(crafted && { crafted }),
            kind: "file",
            size: bytes.length,
          },
          resources
        );
      } else if (database) {
        show(
          {
            ...shown,
            bytes,
            database,
            ...(kind.kind === "other" && { format: kind.format }),
            kind: "file",
            size: bytes.length,
          },
          resources
        );
      } else if (kind.kind === "text") {
        const rendered = renderPage(kind.text);

        show(
          { ...shown, kind: "markdown", rendered, text: kind.text },
          resources
        );
        fetchImages(
          rendered.autonomiImages,
          resources,
          {
            find: (picture) => (fresh ? undefined : memory.picture(picture)),
            keep: (picture, pictureBytes) =>
              memory.keepPicture(key, picture, pictureBytes),
          },
          (imageAddress, image) =>
            setImages((current) => ({ ...current, [imageAddress]: image }))
        );
      } else if (kind.kind === "image") {
        const src = pictureUrl(bytes, kind.format, resources);

        if (src) {
          show(
            { ...shown, format: kind.format, kind: "image", src },
            resources
          );
        }
      } else {
        show(
          {
            ...shown,
            bytes,
            format: kind.format,
            kind: "file",
            size: bytes.length,
          },
          resources
        );
      }
    },
    [memory, show]
  );
  const startMedia = useCallback(
    (
      shown: PageFile,
      format: MediaSignature,
      video: AutonomiVideo,
      controller: AbortController
    ): void => {
      const media = pageMedia(
        video,
        format,
        fileNameRef.current ??
          (shown.lasting === undefined
            ? undefined
            : `${shortAddress(shown.lasting)}${format.ext}`)
      );
      const resources = pageResources();

      resources.hold(media.close);
      show({ ...shown, format, kind: "media", media }, resources);
      startingRef.current = { controller, media };
      setProgress({ kind: media.audio ? "audio" : "video", phase: "starting" });
      controller.signal.addEventListener(
        "abort",
        () => {
          if (!mountedRef.current || startingRef.current?.media !== media) {
            return;
          }

          startingRef.current = undefined;
          loadingRef.current = undefined;
          setProgress(undefined);
          show(stoppedPage(shown));
        },
        { once: true }
      );
    },
    [show]
  );
  const stopMedia = useCallback((): void => {
    if (pageRef.current?.kind !== "media") return;

    resourcesRef.current?.release();
    resourcesRef.current = undefined;
    pageRef.current = undefined;
    setPage(undefined);
  }, []);
  const readAntFile = useCallback(
    async (path: string): Promise<AntTarget | PageContent> => {
      try {
        return antTargetOf(
          await readAntManifest({ readFile, stat }, path),
          antDisplayName(path)
        );
      } catch (error) {
        return {
          heading: "This file could not be opened",
          kind: "message",
          text: isAntManifestError(error)
            ? NOT_AN_AUTONOMI_FILE_TEXT
            : UNREADABLE_AUTONOMI_FILE_TEXT,
        };
      }
    },
    [readFile, stat]
  );
  const load = useCallback(
    async (
      target: string,
      { approved, fresh = false }: LoadOptions = {}
    ): Promise<void> => {
      if (ready === undefined) return;

      loadsRef.current += 1;
      loadedUrlRef.current = target;
      fileNameRef.current = undefined;

      const loading = loadsRef.current;
      const isCurrent = (): boolean =>
        mountedRef.current && loadsRef.current === loading;

      startingRef.current = undefined;
      loadingRef.current?.abort();
      loadingRef.current = undefined;
      setProgress(undefined);
      stopMedia();

      if (!ready) {
        show(VIEWER_MISSING);

        return;
      }

      if (isSearchUrl(target)) {
        show({ kind: "search", query: searchQueryOf(target) });

        return;
      }

      if (target === CATALOGS_URL) {
        show({ kind: "catalogs" });

        return;
      }

      if (isCatalogPath(target)) {
        const note = await importHanded(target, fresh);

        if (!isCurrent()) return;

        fileNameRef.current = basename(target);
        show({ kind: "catalogs", note });

        return;
      }

      if (target === BOOKMARKS_URL) {
        show({ kind: "bookmarks" });

        return;
      }

      if (isSiteMakerUrl(target)) {
        show({ kind: "siteMaker" });

        return;
      }

      const asked = autonomiAddressOf(target);
      let file: AutonomiFileRef | undefined = asked;

      if (asked) fileNameRef.current = renamedAs?.(asked);

      if (!file && approved) {
        ({ file } = approved);
        fileNameRef.current = approved.name;
      } else if (!file && isManifestLink(target)) {
        const linked = linkedAntTarget(target);

        if ("kind" in linked) {
          show(linked);

          return;
        }

        ({ file } = linked);
        fileNameRef.current = linked.name;
      } else if (!file && isAntFile(target)) {
        const [antFile, madeBy] = await Promise.all([
          readAntFile(target),
          onlineImagesBlockFor(target).catch(() => ({
            appName: UNKNOWN_APP_NAME,
          })),
        ]);

        if (!isCurrent()) return;
        if ("kind" in antFile) {
          show(antFile);

          return;
        }
        if (madeBy) {
          show({ appName: madeBy.appName, kind: "madeBy", pending: antFile });

          return;
        }

        ({ file } = antFile);
        fileNameRef.current = antFile.name;
      }

      if (!file) {
        show({
          heading: "Not an Autonomi address",
          kind: "message",
          text: `${invalidAutonomiAddressError().message}.`,
        });

        return;
      }

      const controller = new AbortController();
      const report = (step: BrowserProgress): void => {
        if (isCurrent()) setProgress(step);
      };
      let shown = pageFileOf(file);
      const key = fileKeyOf(file);
      let lasting: LastingVersion | undefined;
      let opening = false;
      let starting = false;

      const kept = fresh ? undefined : memory.page(key);

      loadingRef.current = controller;
      loadingKeyRef.current = key;

      if (!kept) {
        if (!showsFile(pageRef.current, shown, target)) {
          show({
            ...shown,
            kind: "loading",
            name:
              fileNameRef.current ??
              (shown.address === undefined
                ? PRIVATE_FILE_TEXT
                : (nameOf?.(shown.address) ?? shortAddress(shown.address))),
          });
        }

        report({ phase: "connecting" });
      }

      try {
        let opened: Opened;

        if (kept) {
          const version =
            asked === undefined ? undefined : lastingRef.current.get(asked);

          if (asked !== undefined && version !== undefined) {
            lasting = { address: asked, target: version };
            file = version;
            shown = pageFileOf(file, asked);
          }

          opened = { bytes: kept, kind: "whole" };
        } else if (asked === undefined) {
          opened = await openFile(file, controller.signal, report);
        } else {
          const found = await openAddress(
            asked,
            lastingRef.current.has(asked),
            controller.signal,
            report
          );

          if (found.kind === "file") {
            lastingRef.current.delete(asked);
            ({ opened } = found);
          } else {
            if (!isCurrent()) return;

            lasting = { address: asked, target: found.target };
            lastingRef.current.set(asked, found.target);
            file = found.target;
            shown = pageFileOf(file, asked);
            report({ phase: "connecting" });
            opened = await openFile(file, controller.signal, report);
          }
        }

        if (!isCurrent()) {
          if (opened.kind === "stream") opened.stream.close();

          return;
        }

        let format: MediaSignature;
        let video: AutonomiVideo;

        if (opened.kind === "whole") {
          const kind = fileKindOf(opened.bytes);

          if (!kept) memory.keepPage(key, opened.bytes);

          if (kind.kind !== "media") {
            showFile(shown, key, opened.bytes, kind, fresh);

            return;
          }

          format = kind.format;
          video = autonomiVideoFromBytes(file, opened.bytes);
        } else if (
          opened.kind === "stream" &&
          opened.format &&
          isPlayable(opened.format)
        ) {
          format = opened.format;
          video = opened.stream.play(format);
        } else if (
          opened.kind === "too-large" &&
          opened.format &&
          isPlayable(opened.format)
        ) {
          format = opened.format;
          opening = true;
          video = await openAutonomiVideo(file, {
            format,
            onProgress: report,
            signal: controller.signal,
          });
        } else {
          if (opened.kind === "stream") opened.stream.close();

          show({
            ...shown,
            format: opened.format,
            kind: "file",
            size: opened.kind === "stream" ? opened.stream.size : opened.size,
          });

          return;
        }

        if (!isCurrent() || controller.signal.aborted) {
          video.close();
          if (isCurrent()) show(stoppedPage(shown));

          return;
        }

        starting = true;
        startMedia(shown, format, video, controller);
      } catch (error) {
        if (!isCurrent()) return;

        if (controller.signal.aborted) {
          show(stoppedPage(shown));
        } else {
          const why = isLastingReadError(error)
            ? error.message
            : opening
              ? openFailureText(error)
              : failureText(error);

          show({
            ...shown,
            heading: "This file could not be opened",
            kind: "message",
            text: lasting ? lastingFailureText(lasting.target, why) : why,
          });
        }
      } finally {
        if (isCurrent() && !starting) {
          loadingRef.current = undefined;
          setProgress(undefined);
        }
      }
    },
    [
      importHanded,
      memory,
      nameOf,
      readAntFile,
      ready,
      renamedAs,
      show,
      showFile,
      startMedia,
      stopMedia,
    ]
  );
  const reload = useCallback((): void => {
    if (ready === false) {
      loadedUrlRef.current = undefined;
      setReady(undefined);
      return;
    }

    load(url, { fresh: true });
  }, [load, ready, url]);
  const openAppFile = useCallback((): void => {
    const { current } = pageRef;

    if (current?.kind === "madeBy") load(url, { approved: current.pending });
  }, [load, url]);
  const stop = useCallback((): void => loadingRef.current?.abort(), []);
  const isLoading = useCallback(
    (address: string): boolean =>
      loadingRef.current !== undefined && loadingKeyRef.current === address,
    []
  );
  const endStarting = useCallback((media: PageMedia): void => {
    if (startingRef.current?.media !== media) return;

    startingRef.current = undefined;
    loadingRef.current = undefined;
    setProgress(undefined);
  }, []);
  const mediaFailed = useCallback(
    (media: PageMedia, code?: number): void => {
      const { current } = pageRef;

      if (current?.kind !== "media" || current.media !== media) return;

      endStarting(media);
      show({
        ...sameFile(current),
        heading: "This file could not be played",
        kind: "message",
        text: playbackFailureText(media.streamed, code),
      });
    },
    [endStarting, show]
  );
  const allowOnlineImages = useCallback((): void => {
    const { current } = pageRef;

    if (current?.kind !== "markdown") return;

    const next: Page = { ...current, rendered: renderPage(current.text, true) };

    pageRef.current = next;
    setPage(next);
  }, []);
  const save = useCallback(async (): Promise<void> => {
    const { current } = pageRef;

    if (current?.kind !== "file" || !current.bytes) return;

    setSaving({ state: "saving" });

    const { address, catalog, crafted, fileName, format } = current;
    let saved: SaveState;

    try {
      const name = await createPath(
        fileName ??
          (address === undefined
            ? saveName(PRIVATE_FILE_NAME, format)
            : catalog || crafted
              ? `${address}.json`
              : saveName(address, format)),
        DOWNLOADS_FOLDER,
        Buffer.from(current.bytes)
      );

      if (!name) throw new Error("The file was not written");

      await updateFolder(DOWNLOADS_FOLDER, name);
      if (address !== undefined) {
        await recordSavedCopy(
          { stat },
          join(DOWNLOADS_FOLDER, name),
          { address },
          current.bytes
        ).catch(() => {
          // empty
        });
      }
      saved = { name, state: "saved" };
    } catch {
      saved = {
        state: "failed",
        text: "The file could not be saved to Downloads.",
      };
    }

    if (mountedRef.current && pageRef.current === current) setSaving(saved);
  }, [createPath, stat, updateFolder]);
  const closeAll = useCallback((): void => {
    loadsRef.current += 1;
    startingRef.current = undefined;
    loadingRef.current?.abort();
    loadingRef.current = undefined;
    resourcesRef.current?.release();
    resourcesRef.current = undefined;
    memory.clear();
    lastingRef.current.clear();
  }, [memory]);

  useEffect(() => {
    if (ready !== undefined) return;

    loadFiles(libs)
      .then(() => setReady(Boolean(window.marked && window.DOMPurify)))
      .catch(() => setReady(false));
  }, [libs, ready]);

  useEffect(() => {
    if (ready !== undefined && !closing && url !== loadedUrlRef.current) {
      load(url);
    }
  }, [closing, load, ready, url]);

  useEffect(() => {
    const { current } = pageRef;
    const asked = autonomiAddressOf(url);
    const name = asked ? renamedAs?.(asked) : undefined;

    if (!name || current?.url !== url || current.fileName === name) return;

    fileNameRef.current = name;

    const next: Page = { ...current, fileName: name };

    pageRef.current = next;
    setPage(next);
  }, [renamedAs, url]);

  const title = page ? (page.fileName ?? pageTitle(page)) : undefined;

  useEffect(() => {
    if (closing) closeAll();
  }, [closeAll, closing]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      setTimeout(() => {
        if (!mountedRef.current) closeAll();
      }, 0);
    };
  }, [closeAll]);

  return {
    address:
      page?.url === url ? (pageLasting(page) ?? pageAddress(page)) : undefined,
    allowOnlineImages,
    fileName:
      page?.url === url && pageAddress(page) !== undefined
        ? page.fileName
        : undefined,
    images,
    isLoading,
    lasting: page?.url === url ? lastingOf(page) : undefined,
    mediaFailed,
    mediaReady: endStarting,
    openAppFile,
    page,
    privateFileName:
      page?.url === url && showsPrivate(page) ? page.fileName : undefined,
    progress,
    reload,
    save,
    saving,
    stop,
    title,
  };
};

export default useAutonomiPage;
