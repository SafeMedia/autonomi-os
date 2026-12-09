import { basename, dirname, extname, join } from "path";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readCatalogFile } from "components/apps/CatalogCrafter/catalogList";
import {
  CATALOGS_FOLDER,
  emptyCatalog,
  isBuiltInKind,
  type ItemSource,
  KINDS,
  newItem,
  serializeCatalog,
} from "components/apps/CatalogCrafter/kinds";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import { saveCopy } from "components/system/Files/FileEntry/autonomiFileActions";
import {
  addressOfBytes,
  existsOnAutonomi,
} from "components/system/Library/address";
import {
  defaultSections,
  extensionsOf,
  handedSection,
  heldCopyOf,
  isItemName,
  itemFileName,
  librarySections,
  type ListedSection,
  systemNamed,
  systemOfFile,
  touchesLibrary,
} from "components/system/Library/items";
import {
  catalogFailureText,
  copyLink,
  type LinkedCatalog,
  linkedTitle,
  shareLinkOf,
} from "components/system/Library/linked";
import { noteRecent, readRecent } from "components/system/Library/recent";
import {
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  NOT_ADDRESS_TEXT,
  NOT_REMOVED_TEXT,
  removedText,
  removeQuestion,
} from "components/system/Library/texts";
import {
  type LibraryConfig,
  type LibraryFileSystem,
  type LibraryItem,
  type LibraryRequest,
  type LibrarySection,
  type RecentItem,
} from "components/system/Library/types";
import { type LibraryLink } from "components/system/Library/useLibraryLink";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { subscribeFileChanges } from "contexts/fileSystem/fileChanges";
import { useProcessesActions } from "contexts/process";
import useAutonomiUploadFlow, {
  type AutonomiUploadFlow,
} from "hooks/useAutonomiUploadFlow";
import useHiddenCatalogs from "hooks/useHiddenCatalogs";
import {
  type AutonomiProgress,
  downloadFromAutonomi,
  isAutonomiDownloadError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import {
  CATALOG_IMPORTING_TEXT,
  CATALOG_NOT_SAVED_TEXT,
  type CatalogImport,
  importCatalogFromAddress,
  importCatalogFromFile,
  importedText,
  listedText,
} from "utils/apps/catalogImport";
import {
  catalogKey,
  hideCatalog,
  showCatalog,
} from "utils/apps/defaultCatalogs";
import { recordUploaded, syncSnapshot } from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { getMimeType } from "utils/functions";
import { setSetting, useSettings } from "utils/settings";


export type LibraryView = "catalogs" | "items" | "systems";

export type LibraryOpening = {
  catalog?: string;
  link?: LibraryLink;
  request?: LibraryRequest;
};

export const CHANGES_SETTLE_MS = 250;

const NOT_DISCARDED_TEXT = "It could not be discarded.";

export type LibraryState = {
  addressText: string;
  answerDiscard: (discard: boolean) => Promise<void>;
  answerRemove: (remove: boolean) => Promise<void>;
  askDiscard: (item: LibraryItem | RecentItem) => void;
  askRemove: (section: LibrarySection) => void;
  busy: boolean;
  chooseFolder: () => Promise<void>;
  config: LibraryConfig;
  covers: ReadonlyMap<string, string>;
  defaultSections: LibrarySection[];
  discardQuestion?: string;
  download: () => Promise<void>;
  downloadProgress?: AutonomiProgress;
  edit: (section: LibrarySection) => void;
  flow: AutonomiUploadFlow;
  folder: string;
  handedSection?: ListedSection;
  hiddenSections: LibrarySection[];
  hide: (section: LibrarySection) => void;
  importAddressText: string;
  importFromAddress: () => Promise<void>;
  importFromFile: () => Promise<void>;
  importLinked: () => Promise<void>;
  kept: ReadonlySet<string>;
  linked?: LinkedCatalog;
  linkedItem?: LibraryItem;
  message?: string;
  recent: RecentItem[];
  refresh: () => Promise<void>;
  removeQuestion?: string;
  retryLinked: () => void;
  run: (item: LibraryItem | RecentItem) => Promise<void>;
  sections: ListedSection[];
  setAddressText: (text: string) => void;
  setImportAddressText: (text: string) => void;
  setView: (view: LibraryView) => void;
  share: (address: string, title: string) => void;
  show: (section: LibrarySection) => void;
  upload: () => Promise<void>;
  useDefaultFolder: () => Promise<void>;
  view: LibraryView;
};

const isHiddenSection = (
  hidden: ReadonlySet<string>,
  { defaultCatalog }: LibrarySection
): boolean =>
  defaultCatalog !== undefined &&
  hidden.has(catalogKey(defaultCatalog.app, defaultCatalog.id));

const addressOf = (text: string): string | undefined =>
  normalizeAutonomiAddress(
    text.replace(/^\s*(?:autonomi|ant):\/\//i, "").replace(/\/\s*$/, "")
  );

const coverCache = new Map<string, string | undefined>();

const fileNameOf = (title: string, extension: string): string =>
  `${title
    .replaceAll(/[\p{Cc}"*/:<>?\\|]/gu, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, 80)}${extension}`;

const pathHolding = (address: string): string | undefined =>
  [...syncSnapshot().records.values()].find(
    (record) => record.address === address
  )?.path;

export const pathOf = (source: ItemSource): string | undefined =>
  "path" in source ? source.path : pathHolding(source.address);

const itemAt = (
  listed: readonly LibrarySection[],
  address: string
): LibraryItem | undefined =>
  listed
    .flatMap(({ items }) => items)
    .find(({ source }) => "address" in source && source.address === address);

const MAX_PICTURE_BYTES = 64 * 1024;

const pictureOf = async (
  fs: LibraryFileSystem,
  cover: LibraryItem["cover"]
): Promise<string | undefined> => {
  const path = cover && typeof cover !== "string" ? pathOf(cover) : undefined;

  if (!path || (await fs.stat(path)).size > MAX_PICTURE_BYTES) return undefined;

  const bytes = await fs.readFile(path);

  return `data:${getMimeType(path)};base64,${bytes.toString("base64")}`;
};

const iconOf = async (
  fs: LibraryFileSystem,
  config: LibraryConfig,
  item: LibraryItem
): Promise<string | undefined> => {
  const path = pathOf(item.source);

  if (!config.coverOf || !path || !config.coversFrom?.(path)) return undefined;

  const size =
    item.size ??
    (config.coverMaxBytes === undefined
      ? undefined
      : (await fs.stat(path)).size);

  if (size !== undefined && size > (config.coverMaxBytes ?? size)) {
    return undefined;
  }

  const key = `${path}:${item.size ?? ""}`;

  if (!coverCache.has(key)) {
    const bytes = new Uint8Array(await fs.readFile(path));

    coverCache.set(key, await config.coverOf(path, bytes));
  }

  return coverCache.get(key);
};

const coverOfItem = async (
  fs: LibraryFileSystem,
  config: LibraryConfig,
  item: LibraryItem
): Promise<string | undefined> => {
  if (typeof item.cover === "string") return undefined;

  try {
    const picture = await pictureOf(fs, item.cover);

    if (picture) return picture;
  } catch {
    // empty
  }

  try {
    return await iconOf(fs, config, item);
  } catch {
    return undefined;
  }
};

const useLibrary = (
  id: string,
  config: LibraryConfig,
  { catalog: handedPath, link, request }: LibraryOpening = {}
): LibraryState => {
  const { texts } = config;
  const fs = useFileSystemActions();
  const { argument, open } = useProcessesActions();
  const { appendFileToTitle } = useTitle(id);
  const pickFile = useFilePicker();
  const flow = useAutonomiUploadFlow();
  const folder = useSettings()[config.folderSetting];
  const [sections, setSections] = useState<ListedSection[]>([]);
  const [defaults, setDefaults] = useState<LibrarySection[]>([]);
  const [handed, setHanded] = useState<ListedSection>();
  const hidden = useHiddenCatalogs();
  const [recent, setRecent] = useState<RecentItem[]>(() =>
    readRecent(config.recentKey)
  );
  const [covers, setCovers] = useState<Map<string, string>>(() => new Map());
  const [view, setView] = useState<LibraryView>("items");
  const [addressText, setAddressText] = useState("");
  const [importAddressText, setImportAddressText] = useState("");
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<AutonomiProgress>();
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const [ready, setReady] = useState(false);
  const requested = useRef<LibraryRequest>(undefined);
  const awaited = useRef<LibraryItem | RecentItem>(undefined);
  const [discarding, setDiscarding] = useState<{
    path: string;
    title: string;
  }>();
  const [removing, setRemoving] = useState<{ path: string; title: string }>();
  const coversRead = useRef(new Set<string>());

  const failureText = useCallback(
    (error: unknown): string =>
      isAutonomiDownloadError(error)
        ? `${error.message}.`
        : texts.notDownloaded,
    [texts]
  );

  const readCovers = useCallback(
    async (listed: LibrarySection[]): Promise<void> => {
      const icons = new Map<string, string>();

      for (const item of listed.flatMap(({ items }) => items)) {
        const readKey = [
          item.id,
          pathOf(item.source),
          item.cover && typeof item.cover !== "string"
            ? pathOf(item.cover)
            : undefined,
        ].join(":");

        if (!coversRead.current.has(readKey)) {
          coversRead.current.add(readKey);
          // eslint-disable-next-line no-await-in-loop
          const icon = await coverOfItem(fs, config, item);

          if (icon) icons.set(item.id, icon);
        }
      }

      if (icons.size > 0) {
        setCovers((current) => new Map([...current, ...icons]));
      }
    },
    [config, fs]
  );

  const readKept = useCallback(
    async (listed: LibrarySection[]): Promise<void> => {
      const { kept: keptState } = config;

      if (!keptState) return;

      const paths = new Set<string>();

      for (const item of [
        ...listed.flatMap(({ items }) => items),
        ...readRecent(config.recentKey),
      ]) {
        const path = pathOf(item.source);

        if (path) paths.add(path);
      }

      const marked = new Set<string>();

      await Promise.all(
        [...paths].map(async (path) => {
          if (await keptState.has(fs, path).catch(() => false)) {
            marked.add(path);
          }
        })
      );

      setKept(marked);
    },
    [config, fs]
  );

  const refresh = useCallback(async (): Promise<void> => {
    const shipped = defaultSections(config);
    const [found, opened] = await Promise.all([
      librarySections(fs, folder, config),
      handedPath ? handedSection(fs, handedPath, config) : undefined,
    ]);
    const users = opened ? [opened, ...found] : found;

    setSections(found);
    setHanded(opened);
    await readCovers(users);

    const listed = await shipped;

    setDefaults(listed);
    setReady(true);
    await readCovers(listed);

    readKept([...listed, ...users]).catch(() => {
      // empty
    });
  }, [config, folder, fs, handedPath, readCovers, readKept]);

  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch(() => {
        // empty
      });
    });
  }, [refresh]);

  useEffect(() => {
    let timer = 0;
    const stop = subscribeFileChanges((change) => {
      if (!touchesLibrary(change, config, folder, handedPath)) return;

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
  }, [config, folder, handedPath, refresh]);

  useEffect(() => {
    appendFileToTitle("");
  }, [appendFileToTitle]);

  const linkedSection =
    link?.read?.state === "read" ? link.read.section : undefined;
  const linkedRequest = link?.item;
  const requestedItem = useMemo(
    (): LibraryItem | undefined =>
      linkedRequest && {
        id: `linked-item:${linkedRequest.address}`,
        source: { address: linkedRequest.address },
        system: systemNamed(config, linkedRequest.system),
        title: linkedRequest.title,
      },
    [config, linkedRequest]
  );
  const inLinkedCatalog =
    linkedRequest && linkedSection
      ? itemAt([linkedSection], linkedRequest.address)
      : undefined;
  const ownLinkedItem =
    linkedRequest &&
    ready &&
    !inLinkedCatalog &&
    link?.read?.state !== "reading"
      ? (itemAt(
          [...defaults, ...(handed ? [handed] : []), ...sections],
          linkedRequest.address
        ) ?? requestedItem)
      : undefined;
  const unlistedItem =
    ownLinkedItem === requestedItem ? requestedItem : undefined;
  const unlistedCopy = unlistedItem ? pathOf(unlistedItem.source) : undefined;

  useEffect(() => {
    if (!linkedSection) return;

    queueMicrotask(() => {
      readCovers([linkedSection]).catch(() => {
        // empty
      });
    });
  }, [linkedSection, readCovers]);

  useEffect(() => {
    if (!unlistedItem || !unlistedCopy) return;

    queueMicrotask(() => {
      readCovers([{ items: [unlistedItem], title: unlistedItem.title }]).catch(
        () => {
          // empty
        }
      );
    });
  }, [readCovers, unlistedCopy, unlistedItem]);

  const makeFolder = useCallback(
    async (path: string): Promise<void> => {
      await fs.mkdirRecursive(path).catch(() => {
        // empty
      });
      setSetting(config.folderSetting, path);
      setMessage(undefined);
    },
    [config.folderSetting, fs]
  );

  const chooseFolder = useCallback(async (): Promise<void> => {
    const [path] =
      (await pickFile({
        defaultName: config.folderName,
        directory: folder || config.defaultFolder,
        mode: "folder",
        reason: texts.folderReason,
        title: texts.folderTitle,
      })) ?? [];

    if (path) await makeFolder(path);
  }, [config, folder, makeFolder, pickFile, texts]);

  const useDefaultFolder = useCallback(
    (): Promise<void> => makeFolder(config.defaultFolder),
    [config.defaultFolder, makeFolder]
  );

  const runFile = useCallback(
    (
      path: string,
      item: { cover?: string; system?: string; title: string }
    ): void => {
      setRecent(
        noteRecent(config.recentKey, {
          cover: item.cover,
          source: { path },
          system: item.system,
          title: item.title,
        })
      );
      argument(id, "url", path);
    },
    [argument, config.recentKey, id]
  );

  const fetchFile = useCallback(
    async (
      address: string,
      name: ((bytes: Uint8Array) => Promise<string>) | string,
      into = folder
    ): Promise<string | undefined> => {
      if (!folder || !into) {
        setMessage(texts.chooseFolderFirst);
        return undefined;
      }
      if (!autonomiAllowed()) {
        setMessage(AUTONOMI_OFF_TEXT);
        return undefined;
      }

      setBusy(true);
      setMessage(texts.downloading);
      setDownloadProgress({ phase: "connecting" });

      let ended = false;

      try {
        const bytes = await downloadFromAutonomi(address, {
          maxBytes: config.maxBytes,
          onProgress: (progress) => {
            if (!ended) setDownloadProgress(progress);
          },
        });

        ended = true;
        setDownloadProgress({
          loaded: bytes.byteLength,
          phase: "downloading",
          total: bytes.byteLength,
        });
        await fs.mkdirRecursive(into).catch(() => {
          // empty
        });

        const saved = await saveCopy(
          fs,
          into,
          {
            address,
            name: typeof name === "string" ? name : await name(bytes),
          },
          bytes
        );

        setDownloadProgress(undefined);
        setBusy(false);
        if (!saved) {
          setMessage(texts.notSaved);
          return undefined;
        }

        setMessage(
          `Saved ${saved} to ${into === folder ? "your folder" : into}.`
        );
        await refresh();

        return join(into, saved);
      } catch (error) {
        ended = true;
        setDownloadProgress(undefined);
        setBusy(false);
        setMessage(failureText(error));

        return undefined;
      }
    },
    [config.maxBytes, failureText, folder, fs, refresh, texts]
  );

  const run = useCallback(
    async (item: LibraryItem | RecentItem): Promise<void> => {
      const cover =
        typeof item.cover === "string"
          ? item.cover
          : "id" in item
            ? covers.get(item.id)
            : undefined;

      if ("path" in item.source) {
        const { path } = item.source;

        if (await fs.exists(path)) {
          runFile(path, { cover, system: item.system, title: item.title });
        } else {
          setMessage(texts.notFound(path));
        }
        return;
      }

      const { address } = item.source;
      const held = await heldCopyOf(fs, folder, address);

      if (!held && !folder) {
        awaited.current = item;
        setMessage(texts.chooseFolderFirst);
        return;
      }

      const name = itemFileName(config, {
        ...item,
        contentType: "contentType" in item ? item.contentType : undefined,
      });
      const path = held ?? (await fetchFile(address, name));

      if (path) {
        runFile(path, { cover, system: item.system, title: item.title });
      }
    },
    [config, covers, fetchFile, folder, fs, runFile, texts]
  );

  useEffect(() => {
    const item = awaited.current;

    if (!item || !folder) return;

    awaited.current = undefined;
    run(item).catch(() => {
      // empty
    });
  }, [folder, run]);

  useEffect(() => {
    if (!request || !ready || !folder || requested.current === request) {
      return;
    }

    requested.current = request;
    argument(id, "libraryItem", undefined);

    const item = itemAt(
      [...defaults, ...(handed ? [handed] : []), ...sections],
      request.address
    );

    run(
      item ?? {
        id: `request:${request.address}`,
        source: { address: request.address },
        system: systemNamed(config, request.system),
        title: request.title,
      }
    ).catch(() => {
      // empty
    });
  }, [
    argument,
    config,
    defaults,
    folder,
    handed,
    id,
    ready,
    request,
    run,
    sections,
  ]);

  const upload = useCallback(async (): Promise<void> => {
    const [path] =
      (await pickFile({
        directory: folder || config.defaultFolder,
        mode: "open",
        title: texts.uploadTitle,
        types: extensionsOf(config),
      })) ?? [];

    if (!path) return;
    if (!isItemName(config, path)) {
      setMessage(texts.notItem(basename(path)));
      return;
    }
    if (!autonomiAllowed()) {
      setMessage(AUTONOMI_OFF_TEXT);
      return;
    }

    setBusy(true);
    setMessage(texts.checking);

    try {
      const bytes = new Uint8Array(await fs.readFile(path));
      const address = await addressOfBytes(bytes);

      if (await existsOnAutonomi(address)) {
        const stats = await fs.stat(path);

        await recordUploaded({
          address,
          blake3: await blake3Hex(bytes),
          contentType: "application/octet-stream",
          mtimeMs: stats.mtimeMs,
          name: basename(path),
          path,
          size: bytes.length,
          uploadedAt: Date.now(),
        });
        setBusy(false);
        setMessage(texts.alreadyOnAutonomi(address));
        await refresh();

        return;
      }

      setBusy(false);
      setMessage(undefined);
      await flow.start(
        new Blob([bytes], { type: "application/octet-stream" }),
        { contentType: "application/octet-stream", name: basename(path), path },
        config.sourceName,
        { onUploaded: () => refresh() }
      );
    } catch (error) {
      setBusy(false);
      setMessage(error instanceof Error ? error.message : texts.notDownloaded);
    }
  }, [config, flow, folder, fs, pickFile, refresh, texts]);

  const addToDownloads = useCallback(
    async (address: string, path: string): Promise<void> => {
      const { downloadsCatalog } = config;

      if (!downloadsCatalog || !isBuiltInKind(config.catalogKind)) return;

      const catalogPath = join(CATALOGS_FOLDER, downloadsCatalog.fileName);
      const catalog =
        (await readCatalogFile(fs, catalogPath)) ??
        emptyCatalog(KINDS[config.catalogKind], downloadsCatalog.title);

      if (
        catalog.items.some(
          ({ source }) => "address" in source && source.address === address
        )
      ) {
        return;
      }

      let size: number | undefined;

      try {
        size = (await fs.stat(path)).size;
      } catch {
        // empty
      }

      const item = {
        ...newItem(catalog.info, basename(path, extname(path)), { address }),
        ...(size !== undefined && { size }),
      };

      await fs.mkdirRecursive(CATALOGS_FOLDER).catch(() => {
        // empty
      });
      await fs.writeFile(
        catalogPath,
        Buffer.from(
          serializeCatalog({ ...catalog, items: [...catalog.items, item] })
        ),
        true
      );
      await fs.updateFolder(CATALOGS_FOLDER, downloadsCatalog.fileName);
    },
    [config, fs]
  );

  const download = useCallback(async (): Promise<void> => {
    const address = addressOf(addressText);

    if (!address) {
      setMessage(NOT_ADDRESS_TEXT);
      return;
    }
    if (!folder) {
      setMessage(texts.chooseFolder);
      return;
    }

    const extension = config.systems[0]?.extensions[0] ?? "";
    let saved: string | undefined;

    if (config.downloadsCatalog) {
      saved = await fetchFile(address, async (bytes) => {
        let title: string | undefined;

        try {
          title = (await config.titleOf?.(bytes))?.trim();
        } catch {
          // empty
        }

        return fileNameOf(title || address.slice(0, 12), extension);
      });
      if (saved) {
        await addToDownloads(address, saved).catch(() => {
          // empty
        });
      }
    } else {
      const [chosen] =
        (await pickFile({
          defaultName: `${address.slice(0, 12)}${extension}`,
          directory: folder,
          mode: "save",
          title: texts.saveAsTitle,
          types: extensionsOf(config),
        })) ?? [];

      if (!chosen) return;
      if (!isItemName(config, chosen)) {
        setMessage(texts.notItem(basename(chosen)));
        return;
      }

      saved = await fetchFile(address, basename(chosen), dirname(chosen));
    }

    if (saved) {
      setAddressText("");
      await refresh();
      runFile(saved, {
        system: systemOfFile(config, saved),
        title: basename(saved).replace(/\.[^.]+$/, ""),
      });
    }
  }, [
    addToDownloads,
    addressText,
    config,
    fetchFile,
    folder,
    pickFile,
    refresh,
    runFile,
    texts,
  ]);

  const importDone = useCallback(
    async (done: CatalogImport): Promise<void> => {
      switch (done.state) {
        case "imported":
          setImportAddressText("");
          setMessage(importedText(done));
          await refresh();
          break;
        case "listed":
          setImportAddressText("");
          setMessage(listedText(done.path));
          break;
        default:
          setMessage(done.problem);
      }
    },
    [refresh]
  );

  const importAddress = useCallback(
    async (address: string): Promise<boolean> => {
      if (!autonomiAllowed()) {
        setMessage(AUTONOMI_OFF_TEXT);
        return false;
      }

      setBusy(true);
      setMessage(CATALOG_IMPORTING_TEXT);

      try {
        const done = await importCatalogFromAddress(
          fs,
          address,
          config.catalogKind
        );

        setBusy(false);
        await importDone(done);

        return done.state !== "refused";
      } catch (error) {
        setBusy(false);
        setMessage(catalogFailureText(error));

        return false;
      }
    },
    [config.catalogKind, fs, importDone]
  );

  const importFromAddress = useCallback(async (): Promise<void> => {
    const address = addressOf(importAddressText);

    if (!address) {
      setMessage(NOT_ADDRESS_TEXT);
      return;
    }

    await importAddress(address);
  }, [importAddress, importAddressText]);

  const importLinked = useCallback(async (): Promise<void> => {
    if (link?.request && (await importAddress(link.request.address))) {
      link.done();
    }
  }, [importAddress, link]);

  const share = useCallback(
    (address: string, title: string): void => {
      copyLink(shareLinkOf(id, { playlist: address, title })).then((copied) => {
        setMessage(copied ? LINK_COPIED_TEXT : LINK_NOT_COPIED_TEXT);
      });
    },
    [id]
  );

  const importFromFile = useCallback(async (): Promise<void> => {
    const [path] =
      (await pickFile({
        directory: CATALOGS_FOLDER,
        mode: "open",
        title: texts.importTitle,
        types: [".json"],
      })) ?? [];

    if (!path) return;

    setBusy(true);
    setMessage(undefined);

    try {
      const done = await importCatalogFromFile(fs, path, config.catalogKind);

      setBusy(false);
      await importDone(done);
    } catch (error) {
      setBusy(false);
      setMessage(
        error instanceof Error && error.message
          ? error.message
          : CATALOG_NOT_SAVED_TEXT
      );
    }
  }, [config.catalogKind, fs, importDone, pickFile, texts.importTitle]);

  const askDiscard = useCallback(
    (item: LibraryItem | RecentItem): void => {
      const path = pathOf(item.source);

      if (config.kept && path) setDiscarding({ path, title: item.title });
    },
    [config.kept]
  );

  const answerDiscard = useCallback(
    async (discard: boolean): Promise<void> => {
      const asked = discarding;

      setDiscarding(undefined);

      if (!discard || !asked || !config.kept) return;

      try {
        await config.kept.discard(fs, asked.path);
        setKept((current) => {
          const next = new Set(current);

          next.delete(asked.path);

          return next;
        });
        setMessage(config.kept.discarded(asked.title));
      } catch (error) {
        setMessage(
          error instanceof Error && error.message
            ? error.message
            : NOT_DISCARDED_TEXT
        );
      }
    },
    [config.kept, discarding, fs]
  );

  const edit = useCallback(
    ({ path }: LibrarySection): void => {
      if (path) open("CatalogCrafter", { url: path });
    },
    [open]
  );

  const askRemove = useCallback(({ path, title }: LibrarySection): void => {
    if (path) setRemoving({ path, title });
  }, []);

  const answerRemove = useCallback(
    async (remove: boolean): Promise<void> => {
      const asked = removing;

      setRemoving(undefined);

      if (!remove || !asked) return;

      try {
        if (await fs.deletePath(asked.path)) {
          await fs.updateFolder(
            dirname(asked.path),
            undefined,
            basename(asked.path)
          );
          setMessage(removedText(asked.title));
          await refresh();
        } else {
          setMessage(NOT_REMOVED_TEXT);
        }
      } catch (error) {
        setMessage(
          error instanceof Error && error.message
            ? error.message
            : NOT_REMOVED_TEXT
        );
      }
    },
    [fs, refresh, removing]
  );

  const hide = useCallback(({ defaultCatalog }: LibrarySection): void => {
    if (defaultCatalog) {
      hideCatalog(catalogKey(defaultCatalog.app, defaultCatalog.id));
    }
  }, []);

  const show = useCallback(({ defaultCatalog }: LibrarySection): void => {
    if (defaultCatalog) {
      showCatalog(catalogKey(defaultCatalog.app, defaultCatalog.id));
    }
  }, []);

  const shownDefaults = defaults.filter(
    (section) => !isHiddenSection(hidden, section)
  );
  const own = sections.filter(({ path }) => !handed || path !== handed.path);
  const waitingForFolder = Boolean(request) && ready && !folder;

  return {
    addressText,
    answerDiscard,
    answerRemove,
    askDiscard,
    askRemove,
    busy,
    chooseFolder,
    config,
    covers,
    defaultSections: shownDefaults,
    discardQuestion:
      discarding && config.kept
        ? config.kept.question(discarding.title)
        : undefined,
    download,
    downloadProgress,
    edit,
    flow,
    folder,
    handedSection: handed,
    hiddenSections: defaults.filter((section) =>
      isHiddenSection(hidden, section)
    ),
    hide,
    importAddressText,
    importFromAddress,
    importFromFile,
    importLinked,
    kept,
    linked:
      link?.request && link.read
        ? {
            address: link.request.address,
            ...(inLinkedCatalog && { item: inLinkedCatalog }),
            read: link.read,
            title: linkedTitle(link.request),
          }
        : undefined,
    linkedItem: ownLinkedItem,
    message:
      message ?? (waitingForFolder ? texts.chooseFolderFirst : undefined),
    recent,
    refresh,
    removeQuestion: removing
      ? removeQuestion(
          removing.title,
          basename(removing.path),
          dirname(removing.path)
        )
      : undefined,
    retryLinked: () => link?.retry(),
    run,
    sections: [
      ...shownDefaults,
      ...(shownDefaults.length > 0
        ? own.filter(
            ({ items, path }) => path !== undefined || items.length > 0
          )
        : own),
    ],
    setAddressText,
    setImportAddressText,
    setView,
    share,
    show,
    upload,
    useDefaultFolder,
    view,
  };
};

export default useLibrary;
