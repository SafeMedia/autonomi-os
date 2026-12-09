import { basename, dirname, extname, join } from "path";
import type Stats from "browserfs/dist/node/core/node_fs_stats";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { MAX_FILE_BYTES } from "components/apps/AutonomiBrowser/config";
import {
  type RenderedPage,
  renderPage,
} from "components/apps/AutonomiBrowser/functions";
import {
  itemPathOf,
  placeSelection,
  readSelection,
  readSurface,
  refreshEmptyMarks,
  renderSurface,
} from "components/apps/SiteMaker/surface";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import { useFileSystemActions } from "contexts/fileSystem";
import {
  type BlockKind,
  blockKindAt,
  caretAt,
  containerAt,
  containerFrom,
  containersOf,
  deleteRange,
  type Edit,
  endOf,
  indentItem,
  inListItem,
  insertBreak,
  insertImage,
  insertTable,
  insertText,
  isCaret,
  lengthOf,
  linkAt,
  marksAt,
  mergeBackward,
  mergeForward,
  outdentItem,
  type Range,
  samePath,
  setBlockKind,
  setChecked,
  setLink,
  splitBlock,
  toggleCodeBlock,
  toggleList,
  toggleMark,
  toggleQuote,
} from "utils/apps/pageEditing";
import {
  type HeadingLevel,
  type ImageRun,
  joinRecord,
  type Mark,
  type Page,
  type Link as PageLink,
  type PageRecord,
  pageTitle,
  parsePage,
  plainText,
  serializePage,
  splitRecord,
} from "utils/apps/pageModel";
import { pageSizeProblem } from "utils/apps/pagePictures";
import { getFormattedSize, loadFiles } from "utils/functions";


export const APP_NAME = "Site Maker";
export const WEBSITES_FOLDER = "/Users/Public/Documents/Websites";
export const PAGE_TYPES = [".md", ".markdown", ".txt"];
export const NEW_PAGE_NAME = "New page";
export const SAVED_TEXT = "Saved.";
export const NOT_SAVED_TEXT = "The page could not be saved.";
export const NOT_READ_TEXT = "The page's file could not be read.";
export const UNSAVED_TEXT = "Unsaved changes.";
export const HOME_PAGE = "index.md";
export const NO_PAGES_TEXT = "No pages in this site yet. New page starts one.";
export const NO_SITES_TEXT =
  "No sites yet. New site makes one: a folder of Documents/Websites, with its home page.";
export const NO_SITE_NAME_TEXT = "Give the site a name.";
export const SITE_EXISTS_TEXT = (name: string): string =>
  `There is a site called ${name} already.`;
export const SITE_NOT_MADE_TEXT = "The site could not be made.";
export const UNSAVED_QUESTION_TEXT = (name: string): string =>
  `${name} has unsaved changes. Save them first, or discard them?`;
export const TOO_LARGE_TO_OPEN_TEXT = (name: string, size: number): string =>
  `${name} is ${getFormattedSize(size)}, more than the ${MAX_FILE_BYTES / 1024 ** 2} MB the Autonomi Browser downloads, so this editor does not open it.`;
const UNTITLED = "Untitled page";
const TYPING_STEP_MS = 1000;
const MAX_HISTORY = 200;
const MOST_PAGES = 500;
const FIRST_HEADING = /^ {0,3}#{1,6}[\t ]+(\S.*)$/m;

export type View = "design" | "markdown" | "preview";

export type DialogKind = "link" | "picture" | "table";

export type UnsavedAnswer = "cancel" | "discard" | "save";

export type Toggle =
  | "bold"
  | "bullets"
  | "code"
  | "codeBlock"
  | "italic"
  | "numbers"
  | "quote"
  | "strike";

export type SiteMakerChange = {
  askFirst: (action: () => Promise<void> | void) => Promise<void>;
  dirty: boolean;
  name?: string;
};

export type SiteMakerHost = {
  libs?: string[];
  onChange: (change?: SiteMakerChange) => void;
  onOpen: (address: string, name?: string) => void;
  url?: string;
};

export type ListedPage = {
  folder: string;
  name: string;
  path: string;
  title: string;
};

export type ListedSite = {
  name: string;
  pages: number;
  path: string;
};

type Listed = { pages: ListedPage[]; sites: ListedSite[] };

export type OpenPage = {
  dirty: boolean;
  folder?: string;
  page: Page;
  path?: string;
  record?: PageRecord;
  session: number;
};

export type LinkInPlace = { link?: PageLink; text: string };

export type SiteMakerState = {
  answerUnsaved: (answer: UnsavedAnswer) => Promise<void>;
  blockKind?: BlockKind;
  canRedo: boolean;
  canUndo: boolean;
  closeDialog: () => void;
  dialog?: DialogKind;
  giveFocusBack: (returnTo?: Element | null) => void;
  headings: string[];
  insertLink: (link: PageLink | undefined, text: string) => void;
  insertPicture: (image: ImageRun) => void;
  insertTableOf: (columns: number, rows: number) => void;
  latest: () => OpenPage | undefined;
  linkInPlace: LinkInPlace;
  markdown: string;
  marks: readonly Mark[];
  message?: string;
  newPage: () => Promise<void>;
  newSite: (name: string) => Promise<boolean>;
  onSurfaceClick: (event: MouseEvent<HTMLDivElement>) => void;
  onSurfaceInput: () => void;
  onSurfaceKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onSurfacePaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  open?: OpenPage;
  openDialog: (kind: DialogKind) => void;
  openOther: () => Promise<void>;
  openPage: (path: string) => Promise<void>;
  openSite: (name?: string) => void;
  pages: ListedPage[];
  preview?: RenderedPage;
  ready: boolean;
  redo: () => void;
  refresh: () => Promise<void>;
  run: (
    operation: (page: Page, range: Range) => Edit,
    options?: { keepFocus?: boolean }
  ) => void;
  save: () => Promise<boolean>;
  saveAs: () => Promise<string | undefined>;
  say: (text?: string) => void;
  selection?: Range;
  setBlock: (kind: "paragraph" | HeadingLevel) => void;
  setRecord: (record: PageRecord | undefined) => void;
  setSource: (text: string) => void;
  setView: (view: View) => void;
  site?: string;
  sites: ListedSite[];
  source: string;
  surfaceRef: RefObject<HTMLDivElement | null>;
  title: string;
  toggle: (what: Toggle) => void;
  undo: () => void;
  unsavedQuestion?: string;
  view: View;
  writeOpen: (
    record?: PageRecord
  ) => Promise<Uint8Array<ArrayBuffer> | undefined>;
};

type HistoryEntry = { page: Page; range?: Range };

let sessions = 0;

const newSession = (): number => {
  sessions += 1;

  return sessions;
};

const isPageFile = (name: string): boolean =>
  PAGE_TYPES.includes(extname(name).toLowerCase());

const isHomePage = (name: string): boolean =>
  isPageFile(name) && basename(name, extname(name)).toLowerCase() === "index";

const siteOf = (path: string): string | undefined => {
  const folder = dirname(path);

  if (folder === WEBSITES_FOLDER) return "";

  return dirname(folder) === WEBSITES_FOLDER ? basename(folder) : undefined;
};

export const fileNameOf = (title: string): string => {
  const cleaned = title
    .replace(/[\p{Cc}"*/:<>?\\|]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "")
    .slice(0, 100);

  return `${cleaned || UNTITLED}.md`;
};

export const siteFolderOf = (name: string): string =>
  name
    .replace(/[\p{Cc}"*/:<>?\\|]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, 100)
    .replace(/[\s.]+$/, "");

export const headingOfText = (text: string): string =>
  (FIRST_HEADING.exec(text)?.[1] ?? "")
    .trimEnd()
    .replace(/[\t ]+#+$/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .trim();

const bytesOf = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Buffer.from(text, "utf8"));

const useSiteMaker = ({
  libs,
  onChange,
  url,
}: SiteMakerHost): SiteMakerState => {
  const fs = useFileSystemActions();
  const pickFile = useFilePicker();
  const [ready, setReady] = useState(false);
  const [pages, setPages] = useState<ListedPage[]>([]);
  const [sites, setSites] = useState<ListedSite[]>([]);
  const [site, setSite] = useState<string>();
  const [open, setOpen] = useState<OpenPage>();
  const [message, setMessage] = useState<string>();
  const [view, setView] = useState<View>("design");
  const [source, setSource] = useState("");
  const [dialog, setDialog] = useState<DialogKind>();
  const [selection, setSelection] = useState<Range>();
  const [past, setPast] = useState<HistoryEntry[]>([]);
  const [future, setFuture] = useState<HistoryEntry[]>([]);
  const [drawn, setDrawn] = useState(0);
  const [unsavedAction, setUnsavedAction] =
    useState<() => Promise<void> | void>();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  const selectionRef = useRef(selection);
  const pendingSelection = useRef<Range>(undefined);
  const typing = useRef(false);
  const typingTimer = useRef<number>(undefined);
  const liveSession = useRef<number>(undefined);
  const openedUrl = useRef<string>(undefined);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    if (ready) return;

    loadFiles(libs)
      .then(() => {
        setReady(
          Boolean(
            (window as unknown as { marked?: { lexer?: unknown } }).marked
              ?.lexer && window.DOMPurify
          )
        );
      })
      .catch(() => setReady(false));
  }, [libs, ready]);

  useEffect(() => {
    const { current: surface } = surfaceRef;
    const { current } = openRef;

    if (!surface || !current || view !== "design") return;

    surface.innerHTML = renderSurface(current.page);
    surface.dataset.drawn = String(drawn);

    const { current: range } = pendingSelection;

    pendingSelection.current = undefined;
    if (range) placeSelection(surface, range);
  }, [drawn, view]);

  const findPages = useCallback(async (): Promise<Listed> => {
    const found: ListedPage[] = [];
    const sitesFound: ListedSite[] = [];
    const list = async (folder: string, under: string): Promise<void> => {
      const names = (await fs.readdir(folder).catch(() => [] as string[]))
        .sort(
          (one, other) =>
            Number(isHomePage(other)) - Number(isHomePage(one)) ||
            one.localeCompare(other)
        )
        .slice(0, MOST_PAGES);

      for (const name of names) {
        const path = join(folder, name);

        if (isPageFile(name)) {
          let title = "";

          try {
            // eslint-disable-next-line no-await-in-loop
            title = headingOfText((await fs.readFile(path)).toString("utf8"));
          } catch {
            // empty
          }

          found.push({ folder: under, name, path, title });
        } else if (under === "") {
          let folderStats: Stats | undefined;

          try {
            // eslint-disable-next-line no-await-in-loop
            folderStats = await fs.stat(path);
          } catch {
            // empty
          }

          if (folderStats?.isDirectory()) {
            const before = found.length;

            // eslint-disable-next-line no-await-in-loop
            await list(path, name);
            sitesFound.push({ name, pages: found.length - before, path });
          }
        }
      }
    };

    await list(WEBSITES_FOLDER, "");

    return { pages: found, sites: sitesFound };
  }, [fs]);

  const showListed = useCallback(
    ({ pages: found, sites: made }: Listed): void => {
      setPages(found);
      setSites(made);
      setSite((shown) =>
        shown !== undefined && !made.some(({ name }) => name === shown)
          ? undefined
          : shown
      );
    },
    []
  );

  const refresh = useCallback(async (): Promise<void> => {
    showListed(await findPages());
  }, [findPages, showListed]);

  useEffect(() => {
    findPages()
      .then(showListed)
      .catch(() => {
        // empty
      });
  }, [findPages, showListed]);

  const openSite = useCallback((name?: string): void => setSite(name), []);

  const resetHistory = useCallback((): void => {
    setPast([]);
    setFuture([]);
    typing.current = false;
  }, []);

  const show = useCallback(
    (page: Page, path?: string, record?: PageRecord, folder?: string): void => {
      const session = newSession();
      const inSite = path ? siteOf(path) : undefined;

      liveSession.current = session;
      setOpen({ dirty: false, folder, page, path, record, session });
      if (inSite !== undefined) setSite(inSite || undefined);
      resetHistory();
      setDialog(undefined);
      setView("design");
      setMessage(undefined);
      const start = caretAt(
        containerFrom({ blocks: page.blocks }, [])?.path ?? [0]
      );

      pendingSelection.current = start;
      setSelection(start);
      setDrawn((count) => count + 1);
    },
    [resetHistory]
  );

  const askFirst = useCallback(
    async (action: () => Promise<void> | void): Promise<void> => {
      if (!openRef.current?.dirty) {
        await action();
        return;
      }

      setUnsavedAction(() => action);
      setMessage(undefined);
    },
    []
  );

  const name = open
    ? pageTitle(open.page) || (open.path ? basename(open.path) : NEW_PAGE_NAME)
    : undefined;
  const dirty = Boolean(open?.dirty);

  useEffect(() => {
    onChange({ askFirst, dirty, name });
  }, [askFirst, dirty, name, onChange]);

  useEffect(() => () => onChange(undefined), [onChange]);

  const showFile = useCallback(
    async (path: string): Promise<void> => {
      let text: string;

      try {
        const bytes = await fs.readFile(path);

        if (bytes.length > MAX_FILE_BYTES) {
          setMessage(TOO_LARGE_TO_OPEN_TEXT(basename(path), bytes.length));
          return;
        }

        text = bytes.toString("utf8");
      } catch {
        setMessage(NOT_READ_TEXT);
        return;
      }

      const { body, record } = splitRecord(text);

      show(parsePage(body), path, record);
    },
    [fs, show]
  );

  const giveFocusBack = useCallback((returnTo?: Element | null): void => {
    const { current: surface } = surfaceRef;

    if (!surface?.isConnected) {
      if (returnTo instanceof HTMLElement && returnTo.isConnected) {
        returnTo.focus({ preventScroll: true });
      }

      return;
    }

    if (surface.hidden) {
      surface.parentElement
        ?.querySelector<HTMLElement>(".source, .preview")
        ?.focus({ preventScroll: true });

      return;
    }

    const { current: range } = selectionRef;

    if (range) placeSelection(surface, range);
    if (!surface.contains(document.activeElement)) {
      surface.focus({ preventScroll: true });
    }
  }, []);

  const openPage = useCallback(
    (path: string): Promise<void> => askFirst(() => showFile(path)),
    [askFirst, showFile]
  );

  const newPage = useCallback(
    (): Promise<void> =>
      askFirst(() =>
        show(
          {
            blocks: [
              { inlines: [], kind: "heading", level: 1 },
              { inlines: [], kind: "paragraph" },
            ],
          },
          undefined,
          undefined,
          site === undefined ? undefined : join(WEBSITES_FOLDER, site)
        )
      ),
    [askFirst, show, site]
  );

  const openOther = useCallback(async (): Promise<void> => {
    const returnTo = document.activeElement;
    const [path] =
      (await pickFile({
        directory: WEBSITES_FOLDER,
        mode: "open",
        title: "Open a page",
        types: PAGE_TYPES,
      })) ?? [];

    giveFocusBack(returnTo);
    if (path) await openPage(path);
  }, [giveFocusBack, openPage, pickFile]);

  useEffect(() => {
    if (ready && url && openedUrl.current !== url) {
      openedUrl.current = url;
      queueMicrotask(() => {
        openPage(url).catch(() => {
          // empty
        });
      });
    }
  }, [openPage, ready, url]);

  const markdown = useMemo(
    () => (open ? serializePage(open.page) : ""),
    [open]
  );

  const preview = useMemo(
    (): RenderedPage | undefined =>
      open && ready && view === "preview" ? renderPage(markdown) : undefined,
    [markdown, open, ready, view]
  );

  const title = useMemo(
    (): string =>
      open
        ? pageTitle(open.page) ||
          (open.path ? basename(open.path, extname(open.path)) : "")
        : "",
    [open]
  );

  const writeText = useCallback(
    async (text: string, path: string): Promise<string | undefined> => {
      const bytes = bytesOf(text);
      const problem = pageSizeProblem(bytes.length);

      if (problem) return problem;

      try {
        await fs.mkdirRecursive(dirname(path));

        if (!(await fs.writeFile(path, Buffer.from(bytes), true))) {
          return NOT_SAVED_TEXT;
        }

        await fs.updateFolder(dirname(path), basename(path));
      } catch {
        return NOT_SAVED_TEXT;
      }

      return undefined;
    },
    [fs]
  );

  const writeOpen = useCallback(
    async (
      record?: PageRecord
    ): Promise<Uint8Array<ArrayBuffer> | undefined> => {
      const { current } = openRef;

      if (!current?.path) return undefined;

      const text = joinRecord(
        serializePage(current.page),
        record ?? current.record
      );
      const problem = await writeText(text, current.path);

      if (problem) {
        if (liveSession.current === current.session) setMessage(problem);
        return undefined;
      }

      setOpen((shown) =>
        shown?.session === current.session
          ? {
              ...shown,
              dirty: shown.page !== current.page,
              record: record ?? shown.record,
            }
          : shown
      );

      return bytesOf(text);
    },
    [writeText]
  );

  const saveTo = useCallback(
    async (path: string): Promise<boolean> => {
      const { current } = openRef;

      if (!current) return false;

      const text = joinRecord(serializePage(current.page), current.record);
      const problem = await writeText(text, path);
      const stillOpen = liveSession.current === current.session;

      if (problem) {
        if (stillOpen) setMessage(problem);
        return false;
      }

      setOpen((shown) =>
        shown?.session === current.session
          ? { ...shown, dirty: shown.page !== current.page, path }
          : shown
      );
      if (stillOpen) setMessage(SAVED_TEXT);
      await refresh();

      const inSite = siteOf(path);

      if (stillOpen && path !== current.path && inSite !== undefined) {
        setSite(inSite || undefined);
      }

      return true;
    },
    [refresh, writeText]
  );

  const saveAs = useCallback(async (): Promise<string | undefined> => {
    const { current } = openRef;

    if (!current) return undefined;

    const [chosen] =
      (await pickFile({
        defaultName: current.path
          ? basename(current.path)
          : fileNameOf(pageTitle(current.page)),
        directory: current.path
          ? dirname(current.path)
          : (current.folder ?? WEBSITES_FOLDER),
        mode: "save",
        title: "Save the page as",
        types: [".md"],
      })) ?? [];

    giveFocusBack();

    if (!chosen || liveSession.current !== current.session) return undefined;

    const path = isPageFile(chosen) ? chosen : `${chosen}.md`;

    return (await saveTo(path)) ? path : undefined;
  }, [giveFocusBack, pickFile, saveTo]);

  const save = useCallback(async (): Promise<boolean> => {
    const { current } = openRef;

    if (!current) return false;
    if (!current.path) return (await saveAs()) !== undefined;

    return saveTo(current.path);
  }, [saveAs, saveTo]);

  const newSite = useCallback(
    async (siteName: string): Promise<boolean> => {
      const folder = siteFolderOf(siteName);

      if (!folder) {
        setMessage(NO_SITE_NAME_TEXT);

        return false;
      }

      const path = join(WEBSITES_FOLDER, folder);
      const taken = sites.find(
        (each) => each.name.toLowerCase() === folder.toLowerCase()
      );

      if (taken || (await fs.exists(path))) {
        setMessage(SITE_EXISTS_TEXT(taken?.name ?? folder));

        return false;
      }

      await askFirst(async () => {
        const home = join(path, HOME_PAGE);
        const problem = await writeText(`# ${siteName.trim()}\n`, home);

        if (problem) {
          setMessage(SITE_NOT_MADE_TEXT);

          return;
        }

        await refresh();
        setSite(folder);
        await showFile(home);
      });

      return true;
    },
    [askFirst, fs, refresh, showFile, sites, writeText]
  );

  const answerUnsaved = useCallback(
    async (answer: UnsavedAnswer): Promise<void> => {
      const action = unsavedAction;

      setUnsavedAction(undefined);
      if (!action || answer === "cancel") return;
      if (answer === "save" && !(await save())) return;

      await action();
    },
    [save, unsavedAction]
  );

  const unsavedQuestion = useMemo(
    (): string | undefined =>
      unsavedAction && open
        ? UNSAVED_QUESTION_TEXT(
            pageTitle(open.page) ||
              (open.path ? basename(open.path) : NEW_PAGE_NAME)
          )
        : undefined,
    [open, unsavedAction]
  );

  const remember = useCallback((entry: HistoryEntry): void => {
    setPast((entries) => [...entries.slice(-(MAX_HISTORY - 1)), entry]);
    setFuture([]);
  }, []);

  const commit = useCallback(
    (edit: Edit): void => {
      const { current } = openRef;

      if (!current || edit.page === current.page) {
        pendingSelection.current = edit.range;
        setSelection(edit.range);
        setDrawn((count) => count + 1);
        return;
      }

      typing.current = false;
      remember({ page: current.page, range: selectionRef.current });
      setOpen({ ...current, dirty: true, page: edit.page });
      pendingSelection.current = edit.range;
      setSelection(edit.range);
      setDrawn((count) => count + 1);
    },
    [remember]
  );

  const selectionNow = useCallback((): Range | undefined => {
    const { current: surface } = surfaceRef;
    const { current } = openRef;

    if (!current) return undefined;

    const found = (surface && readSelection(surface)) ?? selectionRef.current;

    if (
      found &&
      containerAt(current.page, found.start.path) &&
      containerAt(current.page, found.end.path)
    ) {
      return found;
    }

    const first = containerFrom(current.page, []);

    return first ? caretAt(first.path) : undefined;
  }, []);

  const run = useCallback(
    (operation: (page: Page, range: Range) => Edit): void => {
      const { current } = openRef;
      const range = selectionNow();

      if (!current || !range) return;

      commit(operation(current.page, range));
    },
    [commit, selectionNow]
  );

  const onSurfaceInput = useCallback((): void => {
    const { current: surface } = surfaceRef;
    const { current } = openRef;

    if (!surface || !current) return;

    surface.querySelectorAll("textarea").forEach((area) => {
      area.setAttribute(
        "rows",
        String(Math.max(1, area.value.split("\n").length))
      );
    });

    const page = readSurface(surface);

    refreshEmptyMarks(surface);

    if (!typing.current) {
      typing.current = true;
      remember({ page: current.page, range: selectionRef.current });
    }

    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      typing.current = false;
    }, TYPING_STEP_MS);

    setOpen({ ...current, dirty: true, page });
    setSelection(readSelection(surface));
  }, [remember]);

  const undo = useCallback((): void => {
    const { current } = openRef;
    const entry = past.at(-1);

    if (!current || !entry) return;

    typing.current = false;
    setPast((entries) => entries.slice(0, -1));
    setFuture((entries) => [
      ...entries,
      { page: current.page, range: selectionRef.current },
    ]);
    setOpen({ ...current, dirty: true, page: entry.page });
    pendingSelection.current = entry.range;
    setSelection(entry.range);
    setDrawn((count) => count + 1);
  }, [past]);

  const redo = useCallback((): void => {
    const { current } = openRef;
    const entry = future.at(-1);

    if (!current || !entry) return;

    typing.current = false;
    setFuture((entries) => entries.slice(0, -1));
    setPast((entries) => [
      ...entries,
      { page: current.page, range: selectionRef.current },
    ]);
    setOpen({ ...current, dirty: true, page: entry.page });
    pendingSelection.current = entry.range;
    setSelection(entry.range);
    setDrawn((count) => count + 1);
  }, [future]);

  const onSurfaceKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>): void => {
      const { current } = openRef;
      const { current: surface } = surfaceRef;

      if (!current || !surface) return;

      const modifier = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (modifier && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (modifier && key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (modifier && key === "b") {
        event.preventDefault();
        run((page, range) => toggleMark(page, range, "bold"));
        return;
      }
      if (modifier && key === "i") {
        event.preventDefault();
        run((page, range) => toggleMark(page, range, "italic"));
        return;
      }
      if (modifier && key === "k") {
        event.preventDefault();
        setDialog("link");
        return;
      }
      if (modifier && key === "s") {
        event.preventDefault();
        save().catch(() => {
          // empty
        });
        return;
      }
      if (modifier) return;

      if (event.target instanceof HTMLTextAreaElement) return;

      const range = readSelection(surface);

      if (!range) return;

      const spanning = !samePath(range.start.path, range.end.path);

      if (event.key === "Tab") {
        if (!isCaret(range) || !inListItem(current.page, range.start.path)) {
          return;
        }

        event.preventDefault();
        commit(
          event.shiftKey
            ? outdentItem(current.page, range.start)
            : indentItem(current.page, range.start)
        );
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();

        const cleared = spanning
          ? deleteRange(current.page, range)
          : { page: current.page, range };

        commit(
          event.shiftKey
            ? insertBreak(cleared.page, cleared.range.start)
            : splitBlock(cleared.page, cleared.range.start)
        );
        return;
      }
      if (spanning && (event.key === "Backspace" || event.key === "Delete")) {
        event.preventDefault();
        commit(deleteRange(current.page, range));
        return;
      }
      if (spanning && event.key.length === 1) {
        event.preventDefault();

        const cleared = deleteRange(current.page, range);

        commit(insertText(cleared.page, cleared.range.start, event.key));
        return;
      }
      if (
        event.key === "Backspace" &&
        isCaret(range) &&
        range.start.offset === 0
      ) {
        event.preventDefault();
        commit(mergeBackward(current.page, range.start));
        return;
      }
      if (event.key === "Delete" && isCaret(range)) {
        const container = containerAt(current.page, range.start.path);
        const end =
          container?.kind === "inlines" ? lengthOf(container.inlines) : -1;

        if (range.start.offset === end) {
          event.preventDefault();
          commit(mergeForward(current.page, range.start));
        }
      }
    },
    [commit, redo, run, save, undo]
  );

  const onSurfacePaste = useCallback(
    (event: ClipboardEvent<HTMLDivElement>): void => {
      const { current } = openRef;
      const { current: surface } = surfaceRef;

      if (!current || !surface || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      event.preventDefault();

      const text = event.clipboardData.getData("text/plain");
      const range = readSelection(surface);

      if (!text || !range) return;

      const cleared = deleteRange(current.page, range);

      commit(insertText(cleared.page, cleared.range.start, text));
    },
    [commit]
  );

  const onSurfaceClick = useCallback(
    (event: MouseEvent<HTMLDivElement>): void => {
      const { current } = openRef;
      const target = event.target as HTMLElement;

      if (!current) return;

      if (target === surfaceRef.current) {
        const last = containersOf(current.page).at(-1);

        if (last) {
          const end = endOf(last);
          const range = caretAt(end.path, end.offset);

          placeSelection(target, range);
          setSelection(range);
        }

        return;
      }

      if (target.closest("a")) event.preventDefault();

      if (target instanceof HTMLInputElement && target.type === "checkbox") {
        const path = itemPathOf(target);

        if (path) {
          commit({
            page: setChecked(current.page, [...path, 0], target.checked),
            range: selectionRef.current ?? caretAt([...path, 0]),
          });
        }
      }
    },
    [commit]
  );

  useEffect(() => {
    const follow = (): void => {
      const { current: surface } = surfaceRef;

      if (!surface) return;

      const range = readSelection(surface);

      if (range) setSelection(range);
    };

    document.addEventListener("selectionchange", follow);

    return () => document.removeEventListener("selectionchange", follow);
  }, []);

  const marks = useMemo(
    (): readonly Mark[] =>
      open && selection ? marksAt(open.page, selection.start) : [],
    [open, selection]
  );

  const blockKind = useMemo(
    (): BlockKind | undefined =>
      open && selection ? blockKindAt(open.page, selection.start) : undefined,
    [open, selection]
  );

  const linkInPlace = useMemo((): LinkInPlace => {
    if (!open || !selection) return { text: "" };

    const found = linkAt(open.page, selection.start);
    const range = found?.range ?? selection;
    const container = containerAt(open.page, range.start.path);

    if (
      container?.kind !== "inlines" ||
      !samePath(range.start.path, range.end.path)
    ) {
      return { link: found?.link, text: "" };
    }

    const units = container.inlines
      .map((inline) => (inline.kind === "text" ? inline.text : " "))
      .join("");

    return {
      link: found?.link,
      text: units.slice(range.start.offset, range.end.offset).trim(),
    };
  }, [open, selection]);

  const headings = useMemo(
    (): string[] =>
      open
        ? open.page.blocks
            .flatMap((block) =>
              block.kind === "heading" ? [plainText(block.inlines).trim()] : []
            )
            .filter(Boolean)
        : [],
    [open]
  );

  const toggle = useCallback(
    (what: Toggle): void => {
      switch (what) {
        case "bold":
        case "code":
        case "italic":
        case "strike":
          run((page, range) => toggleMark(page, range, what));
          break;
        case "quote":
          run(toggleQuote);
          break;
        case "codeBlock":
          run(toggleCodeBlock);
          break;
        case "bullets":
          run((page, range) => toggleList(page, range, false));
          break;
        default:
          run((page, range) => toggleList(page, range, true));
      }
    },
    [run]
  );

  const setBlock = useCallback(
    (kind: "paragraph" | HeadingLevel): void =>
      run((page, range) =>
        setBlockKind(
          page,
          range,
          kind === "paragraph"
            ? { kind: "paragraph" }
            : { kind: "heading", level: kind }
        )
      ),
    [run]
  );

  const insertLink = useCallback(
    (link: PageLink | undefined, text: string): void => {
      setDialog(undefined);
      run((page, range) => {
        const found = linkAt(page, range.start);
        const target = found && isCaret(range) ? found.range : range;

        return setLink(page, target, link, text);
      });
    },
    [run]
  );

  const insertPicture = useCallback(
    (image: ImageRun): void => {
      setDialog(undefined);
      run((page, range) => {
        const cleared = deleteRange(page, range);

        return insertImage(cleared.page, cleared.range.start, image);
      });
    },
    [run]
  );

  const insertTableOf = useCallback(
    (columns: number, rows: number): void => {
      setDialog(undefined);
      run((page, range) => insertTable(page, range.start, columns, rows));
    },
    [run]
  );

  const changeView = useCallback((next: View): void => {
    const { current } = openRef;

    if (next === "markdown" && current) {
      setSource(serializePage(current.page));
    }
    if (next === "design") {
      pendingSelection.current = selectionRef.current;
    }

    setDialog(undefined);
    setView(next);
    setDrawn((count) => count + 1);
  }, []);

  const typeSource = useCallback(
    (text: string): void => {
      const { current } = openRef;

      setSource(text);
      if (!current) return;

      const page = parsePage(text);

      if (!typing.current) {
        typing.current = true;
        remember({ page: current.page, range: selectionRef.current });
      }

      window.clearTimeout(typingTimer.current);
      typingTimer.current = window.setTimeout(() => {
        typing.current = false;
      }, TYPING_STEP_MS);

      setOpen({ ...current, dirty: true, page });
      setSelection(undefined);
    },
    [remember]
  );

  const setRecord = useCallback((record: PageRecord | undefined): void => {
    setOpen((shown) => (shown ? { ...shown, record } : shown));
  }, []);

  const openDialog = useCallback((kind: DialogKind): void => {
    const { current: surface } = surfaceRef;

    if (surface) {
      const range = readSelection(surface);

      if (range) setSelection(range);
    }

    setDialog(kind);
  }, []);

  const closeDialog = useCallback((): void => {
    setDialog(undefined);

    const { current: surface } = surfaceRef;
    const range = selectionRef.current;

    if (surface && range) placeSelection(surface, range);
  }, []);

  const latest = useCallback((): OpenPage | undefined => openRef.current, []);

  return {
    answerUnsaved,
    blockKind,
    canRedo: future.length > 0,
    canUndo: past.length > 0,
    closeDialog,
    dialog,
    giveFocusBack,
    headings,
    insertLink,
    insertPicture,
    insertTableOf,
    latest,
    linkInPlace,
    markdown,
    marks,
    message,
    newPage,
    newSite,
    onSurfaceClick,
    onSurfaceInput,
    onSurfaceKeyDown,
    onSurfacePaste,
    open,
    openDialog,
    openOther,
    openPage,
    openSite,
    pages,
    preview,
    ready,
    redo,
    refresh,
    run,
    save,
    saveAs,
    say: setMessage,
    selection,
    setBlock,
    setRecord,
    setSource: typeSource,
    setView: changeView,
    site,
    sites,
    source,
    surfaceRef,
    title,
    toggle,
    undo,
    unsavedQuestion,
    view,
    writeOpen,
  };
};

export default useSiteMaker;
