import { TextDecoder as NodeTextDecoder } from "util";
import { act } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  installServedFetch,
  serveCatalogs,
} from "__tests__/utils/apps/servedCatalogs";
import AutonomiBrowser, {
  CATALOG_NOT_KEPT_TEXT,
} from "components/apps/AutonomiBrowser";
import {
  MORE_BOOKMARKS_LABEL,
  MORE_BOOKMARKS_TITLE,
  NO_BOOKMARKS_HINT,
} from "components/apps/AutonomiBrowser/BrowserTab";
import {
  BUILT_IN_TEXT,
  CATALOGS_TITLE,
  CATALOGS_URL,
  MAX_SITE_MAKER_NAME,
  OLD_SITE_MAKER_URL,
  SEARCH_TITLE,
  searchUrl,
  SITE_MAKER_ICON,
  SITE_MAKER_TITLE,
  SITE_MAKER_URL,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  CHOOSE_FILE_LABEL,
  IMPORT_ADDRESS_LABEL,
  IMPORT_FILE_TITLE,
  IMPORT_LABEL,
  listedNoteText,
} from "components/apps/AutonomiBrowser/CatalogImport";
import {
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  SHARE_LABEL,
} from "components/apps/AutonomiBrowser/catalogLinks";
import {
  CATALOG_OFFERS,
  IMPORT_INTO_SEARCH_LABEL,
  listsText,
  type OfferedKind,
} from "components/apps/AutonomiBrowser/catalogOffers";
import {
  CANCEL_LABEL,
  EDIT_LABEL,
  FOLLOWED_TEXT,
  HIDDEN_CATALOGS_LABEL,
  HIDE_LABEL,
  OPEN_CRAFTER_LABEL,
  REMOVE_CATALOG_LABEL,
  removedText,
  removeQuestion,
  searchedText,
  SHOW_LABEL,
  WITH_OS_TEXT,
} from "components/apps/AutonomiBrowser/CatalogsPage";
import {
  BUILT_IN_BOOKMARKS,
  EXAMPLES,
  MAX_FILE_BYTES,
  MAX_KEPT_PAGES,
} from "components/apps/AutonomiBrowser/config";
import type * as Config from "components/apps/AutonomiBrowser/config";
import {
  BOOKMARKS_TITLE,
  BOOKMARKS_URL,
  LASTING_NOTE_TEXT,
  privateFileText,
  shortAddress,
} from "components/apps/AutonomiBrowser/functions";
import {
  ASK_ANT_ABOUT_LABEL,
  askAntAboutText,
  BOOKMARKS_TEXT,
  builtInSearchText,
  CATALOG_HEADING,
  LOADING_TEXT,
  NO_BOOKMARKS_TEXT,
  OPEN_LABEL,
  PRIVATE_ENTRY_TEXT,
  REMOVE_LABEL,
  RESTORE_EXAMPLES_LABEL,
  SHOW_IN_SEARCH_LABEL,
} from "components/apps/AutonomiBrowser/PageView";
import {
  CATALOGS_LINK_LABEL,
  IMPORT_CATALOG_LABEL,
  LUCKY_LABEL,
  NO_CATALOGS_TEXT,
  NO_RESULTS_HINT,
  noResultsText,
  resultsText,
  SEARCH_BOX_LABEL,
  SEARCH_BUTTON_LABEL,
  searchingText,
} from "components/apps/AutonomiBrowser/SearchPage";
import {
  CLOSE_OTHER_TABS_LABEL,
  CLOSE_TAB_LABEL,
  CLOSE_TABS_RIGHT_LABEL,
  DUPLICATE_TAB_LABEL,
  NEW_TAB_LABEL,
} from "components/apps/AutonomiBrowser/TabStrip";
import {
  NOT_A_MANIFEST_LINK_TEXT,
  NOT_AN_AUTONOMI_FILE_TEXT,
  UNNAMED_PRIVATE_TEXT,
  UNREADABLE_AUTONOMI_FILE_TEXT,
} from "components/apps/AutonomiBrowser/useAutonomiPage";
import {
  OPEN_IN_NEW_TAB_LABEL,
  REMOVE_BOOKMARK_LABEL,
} from "components/apps/AutonomiBrowser/useBookmarkMenu";
import { resetSearchCatalogs } from "components/apps/AutonomiBrowser/useSearchCatalogs";
import {
  type BuiltInKind,
  CATALOGS_FOLDER,
  KINDS,
  serializeCatalog,
} from "components/apps/CatalogCrafter/kinds";
import { WELCOME_TEXT } from "components/apps/SiteMaker/SiteMaker";
import {
  UNSAVED_QUESTION_TEXT,
  WEBSITES_FOLDER,
} from "components/apps/SiteMaker/useSiteMaker";
import type * as UseFilePickerModule from "components/system/Dialogs/FilePicker/useFilePicker";
import { SHARE_LINK_PID } from "components/system/Dialogs/ShareLink/functions";
import { getNotices } from "components/system/Notices/functions";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as MenuContext from "contexts/menu";
import { type MenuItem } from "contexts/menu/useMenuContextState";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import {
  type AntEntry,
  encodeDataMap,
  encodeManifest,
  MAX_MANIFEST_BYTES,
  singleFileManifest,
} from "utils/apps/antManifest";
import { autonomiLink, manifestLinkOf } from "utils/apps/autonomiLinks";
import type * as AutonomiMedia from "utils/apps/autonomiMedia";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { autonomiDownloadError } from "utils/apps/autonomiSource";
import {
  BROWSER_BOOKMARKS_KEY,
  resetBrowserBookmarks,
} from "utils/apps/browserBookmarks";
import {
  catalogKey,
  HIDDEN_CATALOGS_KEY,
  hiddenCatalogs,
  hideCatalog,
  resetDefaultCatalogs,
} from "utils/apps/defaultCatalogs";
import type * as FileOrigins from "utils/apps/fileOrigins";
import {
  loadSyncRecords,
  resetSyncRecords,
  setSyncStorage,
  syncRecordOf,
} from "utils/apps/fileSync";
import {
  followedCatalogs,
  resetFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import type * as ListPointer from "utils/apps/listPointer";
import { joinRecord } from "utils/apps/pageModel";
import { type LaunchLink } from "utils/apps/protocol";
import { markAppsRegistered } from "utils/apps/registryState";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";
import type * as AskAntModule from "utils/assistant/askAnt";
import { AUTONOMI_OFF_TEXT, INTERNET_OFF_TEXT } from "utils/connections";
import { DOWNLOADS_FOLDER } from "utils/constants";
import type * as Functions from "utils/functions";
import { getFormattedSize } from "utils/functions";
import { sniffMedia } from "utils/mediaSignature";
import { loadSettings, resetSettings } from "utils/settings";


type FakeProcess = {
  closing?: boolean;
  libs?: string[];
  link?: LaunchLink;
  url?: string;
};
type DownloadOptions = AutonomiSource.AutonomiDownloadOptions;
type OpenOptions = Parameters<typeof AutonomiMedia.openAutonomiVideo>[1];
type StreamOptions = Parameters<typeof AutonomiMedia.openAutonomiStream>[1];
type FakeStream = AutonomiMedia.AutonomiStream & {
  close: jest.Mock;
  play: jest.Mock;
};
type Pending<T, Options = DownloadOptions> = {
  file: AutonomiSource.AutonomiFileRef;
  options: Options;
  reject: (error: unknown) => void;
  resolve: (value: T) => void;
};

const PID = "AutonomiBrowser";
const [WELCOME, LUCKY, LEGO] = EXAMPLES.map(({ address }) => address);
const OTHER =
  "08e07281787c501a99967501c48454057ae92c4ae5b5315e1f1d36654b410183";
const nthAddress = (n: number): string => n.toString(16).padStart(64, "0");

const mockProcesses: Record<string, FakeProcess> = {};
const mockProcessListeners = new Set<() => void>();
const mockNoProcess: FakeProcess = {};
const mockSetProcess = (changes: FakeProcess): void => {
  mockProcesses[PID] = { ...mockProcesses[PID], ...changes };
  mockProcessListeners.forEach((listener) => listener());
};
const mockSetUrl = jest.fn((_id: string, url: string) =>
  mockSetProcess({ url })
);
const mockArgument = jest.fn((_id: string, name: string, value: unknown) =>
  mockSetProcess({ [name]: value })
);
const mockOpen = jest.fn();
const mockClose = jest.fn();
const mockUnsaved = jest.fn<void, [string, { what?: string }?]>();
const mockPrependFileToTitle = jest.fn();
const mockContextMenu = jest.fn(
  (_getItems: (event?: unknown) => MenuItem[]) => ({
    onContextMenuCapture: jest.fn(),
  })
);
const mockCreatePath = jest.fn((name: string, _directory: string) =>
  Promise.resolve(name)
);
const mockUpdateFolder = jest.fn(() => Promise.resolve());
const mockOsFiles = new Map<string, Uint8Array>();
const mockDeletePath = jest.fn((path: string) =>
  Promise.resolve(mockOsFiles.delete(path))
);
const mockPickFile = jest.fn((_options: unknown): Promise<null | string[]> =>
  // eslint-disable-next-line unicorn/no-null
  Promise.resolve(null)
);
const mockReadFile = jest.fn((path: string) => {
  const bytes = mockOsFiles.get(path);

  return bytes
    ? Promise.resolve(Buffer.from(bytes))
    : Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
});
const mockStat = jest.fn((path: string) =>
  Promise.resolve({
    isDirectory: () =>
      [...mockOsFiles.keys()].some((file) => file.startsWith(`${path}/`)),
    mtimeMs: 0,
    size: mockOsFiles.get(path)?.length ?? -1,
  })
);
const mockWrites = { refused: false };
const mockWriteFile = jest.fn(
  (path: string, data: Buffer | string, overwrite?: boolean) => {
    if (mockWrites.refused || (overwrite === false && mockOsFiles.has(path))) {
      return Promise.resolve(false);
    }

    mockOsFiles.set(path, Buffer.from(data));

    return Promise.resolve(true);
  }
);
const mockLoadFiles = jest.fn((_files?: string[]) => Promise.resolve());
const mockBlockFor = jest.fn(
  (_path: string): Promise<FileOrigins.OnlineImagesBlock | undefined> =>
    Promise.resolve(undefined)
);
const mockDownloads: Pending<Uint8Array>[] = [];
const mockHeads: Pending<AutonomiMedia.AutonomiHead>[] = [];
const cancelled = (): Error =>
  Object.assign(new Error("The download was cancelled"), {
    name: "AbortError",
  });
const mockDownloadFromAutonomi = jest.fn(
  (file: AutonomiSource.AutonomiFileRef, options: DownloadOptions = {}) =>
    new Promise<Uint8Array>((resolve, reject) => {
      mockDownloads.push({ file, options, reject, resolve });
      options.signal?.addEventListener("abort", () => reject(cancelled()), {
        once: true,
      });
    })
);
const mockReadAutonomiHead = jest.fn(
  (file: AutonomiSource.AutonomiFileRef, options: DownloadOptions = {}) =>
    new Promise<AutonomiMedia.AutonomiHead>((resolve, reject) => {
      mockHeads.push({ file, options, reject, resolve });
      options.signal?.addEventListener("abort", () => reject(cancelled()), {
        once: true,
      });
    })
);
const mockOpens: Pending<
  AutonomiMedia.AutonomiVideo,
  NonNullable<OpenOptions>
>[] = [];
const mockOpenAutonomiVideo = jest.fn(
  (file: AutonomiSource.AutonomiFileRef, options: OpenOptions = {}) =>
    new Promise<AutonomiMedia.AutonomiVideo>((resolve, reject) => {
      mockOpens.push({ file, options, reject, resolve });
      options.signal?.addEventListener(
        "abort",
        () =>
          reject(
            Object.assign(new Error("Opening the video was cancelled"), {
              name: "AbortError",
            })
          ),
        { once: true }
      );
    })
);
const mockStreams: Pending<
  AutonomiMedia.AutonomiStream | undefined,
  NonNullable<StreamOptions>
>[] = [];
const mockOpenAutonomiStream = jest.fn(
  (file: AutonomiSource.AutonomiFileRef, options: StreamOptions = {}) =>
    new Promise<AutonomiMedia.AutonomiStream | undefined>((resolve, reject) => {
      mockStreams.push({ file, options, reject, resolve });
      options.signal?.addEventListener(
        "abort",
        () =>
          reject(
            Object.assign(new Error("Opening the video was cancelled"), {
              name: "AbortError",
            })
          ),
        { once: true }
      );
    })
);
const mockPlay = jest.fn(() => Promise.resolve());
const mockPointers = new Map<string, ListPointer.PointerState>();
const mockPointerReads: Pending<
  ListPointer.PointerState | undefined,
  { signal?: AbortSignal }
>[] = [];
const mockPointerHold = { held: false };
const mockReadPointerState = jest.fn(
  (address: string, options: { signal?: AbortSignal } = {}) =>
    mockPointerHold.held
      ? new Promise<ListPointer.PointerState | undefined>((resolve, reject) => {
          mockPointerReads.push({ file: address, options, reject, resolve });
          options.signal?.addEventListener("abort", () => reject(cancelled()), {
            once: true,
          });
        })
      : Promise.resolve(mockPointers.get(address))
);

const mockStore = <T,>(listeners: Set<() => void>, get: () => T): T =>
  jest
    .requireActual<typeof ReactModule>("react")
    .useSyncExternalStore((listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }, get);

const mockAskAnt = jest.fn();

jest.mock<Partial<typeof AskAntModule>>("utils/assistant/askAnt", () => ({
  askAnt: (...args: Parameters<typeof AskAntModule.askAnt>) => {
    mockAskAnt(...args);
  },
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcess: (id: string) =>
    mockStore(
      mockProcessListeners,
      () => mockProcesses[id] ?? mockNoProcess
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      argument: mockArgument,
      closeWithTransition: mockClose,
      open: mockOpen,
      unsaved: mockUnsaved,
      url: mockSetUrl,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof Config>>(
  "components/apps/AutonomiBrowser/config",
  () => ({
    ...jest.requireActual<typeof Config>(
      "components/apps/AutonomiBrowser/config"
    ),
    BUILT_IN_BOOKMARKS: [],
  })
);
jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenuActions: () =>
    ({ contextMenu: mockContextMenu }) as unknown as ReturnType<
      typeof MenuContext.useMenuActions
    >,
}));
let mockFileSystem:
  ReturnType<typeof FileSystemContext.useFileSystemActions> | undefined;

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () => {
    mockFileSystem ??= {
      createPath: mockCreatePath,
      deletePath: mockDeletePath,
      exists: (path: string) => Promise.resolve(mockOsFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readdir: (folder: string) =>
        Promise.resolve([
          ...new Set(
            [...mockOsFiles.keys()]
              .filter((path) => path.startsWith(`${folder}/`))
              .map((path) => path.slice(folder.length + 1).split("/")[0])
          ),
        ]),
      readFile: (path: string) => mockReadFile(path),
      stat: (path: string) => mockStat(path),
      updateFolder: mockUpdateFolder,
      writeFile: mockWriteFile,
    } as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>;

    return mockFileSystem;
  },
}));
jest.mock<Partial<typeof UseFilePickerModule>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({
    __esModule: true,
    default: () => mockPickFile,
  })
);
jest.mock<Partial<typeof UseTitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: () => ({
      appendFileToTitle: jest.fn(),
      prependFileToTitle: mockPrependFileToTitle,
    }),
  })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));
jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  loadFiles: (files?: string[]) => mockLoadFiles(files),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: DownloadOptions
  ) => mockDownloadFromAutonomi(file, options),
}));
jest.mock<Partial<typeof FileOrigins>>("utils/apps/fileOrigins", () => ({
  ...jest.requireActual<typeof FileOrigins>("utils/apps/fileOrigins"),
  onlineImagesBlockFor: (path: string) => mockBlockFor(path),
}));
jest.mock<Partial<typeof AutonomiMedia>>("utils/apps/autonomiMedia", () => ({
  ...jest.requireActual<typeof AutonomiMedia>("utils/apps/autonomiMedia"),
  openAutonomiStream: (
    file: AutonomiSource.AutonomiFileRef,
    options?: StreamOptions
  ) => mockOpenAutonomiStream(file, options),
  openAutonomiVideo: (
    file: AutonomiSource.AutonomiFileRef,
    options?: OpenOptions
  ) => mockOpenAutonomiVideo(file, options),
  readAutonomiHead: (
    file: AutonomiSource.AutonomiFileRef,
    options?: DownloadOptions
  ) => mockReadAutonomiHead(file, options),
}));
jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  readPointerState: (address: string, options?: { signal?: AbortSignal }) =>
    mockReadPointerState(address, options),
}));

const bytesOf = (text: string): Uint8Array => Buffer.from(text, "utf8");

const fileOf = (head: string, size = 8000): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const JPEG = fileOf("ffd8ffe000104a46494600010101004800480000ffdb0043");
const PDF = fileOf("255044462d312e370a25e2e3cfd30a");
const MP4 = fileOf(
  "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174"
);
const MP3 = fileOf(
  "49443304000000000023545353450000000f0000034c61766636322e31322e3130300000000000000000000000fffb40"
);
const STREAM_SRC = `http://localhost/__autonomi_stream/${"0".repeat(31)}1/file?size=54900000&type=video%2Fmp4&name=${LEGO}.mp4`;
const AVI = fileOf(
  "5249464614000100415649204c495354ca2200006864726c61766968380000006a040100a86100000000000010090000"
);
const DECODER_TEXT =
  "This browser cannot play an AVI video here; the Video Player can.";
const SVG = bytesOf(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.domain)</script><text>café ✓</text></svg>'
);
const SVG_DATA_URL = /^data:image\/svg\+xml;base64,/;
const WELCOME_PAGE = [
  "# Welcome to Autonomi",
  "",
  "![logo](https://example.com/logo.png)",
  "",
  `[Next page](autonomi://${OTHER}) · [The web](https://example.com/page) · [Elsewhere](notes/b.md) · [Up](#welcome-to-autonomi)`,
].join("\n");

const downloadRefusal = (
  reason: AutonomiSource.AutonomiDownloadFailure,
  message: string,
  extra: Record<string, unknown> = {}
): Error =>
  Object.assign(new Error(message), {
    name: "AutonomiDownloadError",
    reason,
    ...extra,
  });

const TOO_LARGE = downloadRefusal(
  "too-large",
  "The file at that address is larger than 8 MB, too large to download here",
  { size: 54_900_000 }
);

const closedWhilePlaying: (string | undefined)[] = [];

const streamVideo = (
  overrides: Partial<AutonomiMedia.AutonomiVideo> = {}
): AutonomiMedia.AutonomiVideo & { close: jest.Mock } => ({
  address: LEGO,
  mime: "video/mp4",
  name: "41852ea4…fc34645c.mp4",
  playerType: "video/mp4",
  size: 54_900_000,
  src: STREAM_SRC,
  streamed: true,
  ...overrides,
  close: jest.fn(() => {
    closedWhilePlaying.push(
      document.querySelector("video, audio")?.getAttribute("src") ?? undefined
    );
  }),
});

let container: HTMLDivElement;
let root: Root;
let objectUrls: number;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (
  url = "",
  more: Partial<FakeProcess> = {}
): Promise<void> => {
  mockProcesses[PID] = {
    libs: ["/Program Files/Marked/marked.min.js"],
    url,
    ...more,
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <section className="window">
          <AutonomiBrowser id={PID} />
        </section>
      </ThemeProvider>
    );
  });
  await settle();
};

const panel = (): ParentNode =>
  container.querySelector("[role=tabpanel]:not([hidden])") ?? container;

const query = (selector: string): HTMLElement | null =>
  panel().querySelector<HTMLElement>(selector);

const article = (): HTMLElement => {
  const element = query("article");

  if (!element) throw new Error("No page");

  return element;
};

const addressInput = (): HTMLInputElement => {
  const input = query("input[aria-label='Autonomi address']");

  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError("No address field");
  }

  return input;
};

const button = (name: string): HTMLButtonElement => {
  const match = [...panel().querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const link = (text: string): HTMLAnchorElement => {
  const match = [...article().querySelectorAll("a")].find(
    (element) => element.textContent === text
  );

  if (!match) throw new Error(`No link "${text}"`);

  return match;
};

const tabs = (): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>("[role=tab]"),
];

const tabLabels = (): string[] =>
  tabs().map((tab) => tab.querySelector("span")?.textContent ?? "");

const activeTabIndex = (): number =>
  tabs().findIndex((tab) => tab.getAttribute("aria-selected") === "true");

const tabUrls = (): string[] =>
  [
    ...container.querySelectorAll<HTMLInputElement>(
      "input[aria-label='Autonomi address']"
    ),
  ].map(({ value }) => value);

const stripButton = (name: string, index = 0): HTMLButtonElement => {
  const match = [
    ...container.querySelectorAll<HTMLButtonElement>(
      "nav[aria-label=Tabs] button"
    ),
  ].filter((element) => element.getAttribute("aria-label") === name)[index];

  if (!match) throw new Error(`No button "${name}" in the strip`);

  return match;
};

const layoutTabs = (): void =>
  tabs().forEach((tab) => {
    Object.defineProperty(tab, "getBoundingClientRect", {
      configurable: true,
      value: () => {
        const left = tabs().indexOf(tab) * 100;

        return {
          bottom: 32,
          height: 32,
          left,
          right: left + 100,
          toJSON: () => ({}),
          top: 0,
          width: 100,
          x: left,
          y: 0,
        };
      },
    });
  });

const pointer = async (
  tab: Element,
  type: "pointerdown" | "pointermove" | "pointerup",
  clientX: number
): Promise<void> => {
  act(() => {
    tab.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        button: 0,
        cancelable: true,
        clientX,
      })
    );
  });
  await settle();
};

const tabMenuItems = (index: number): MenuItem[] => {
  const menus = mockContextMenu.mock.calls
    .map(([getItems]) => getItems())
    .filter((items) => items.some(({ label }) => label === CLOSE_TAB_LABEL));

  return menus.slice(-tabs().length)[index];
};

const bookmarkButtons = (): HTMLButtonElement[] => [
  ...panel().querySelectorAll<HTMLButtonElement>(
    "nav[aria-label=Bookmarks] button"
  ),
];

const bookmarkNames = (): string[] =>
  bookmarkButtons().map((element) => element.textContent ?? "");

const bookmarkMenuItems = (index: number): MenuItem[] => {
  const menus = mockContextMenu.mock.calls
    .map(([getItems]) => getItems())
    .filter((items) =>
      items.some(({ label }) => label === OPEN_IN_NEW_TAB_LABEL)
    );

  return menus.slice(-bookmarkButtons().length)[index];
};

const star = (): HTMLButtonElement => {
  const element = query("nav[aria-label=Toolbar] button[aria-pressed]");

  if (!(element instanceof HTMLButtonElement)) throw new TypeError("No star");

  return element;
};

const bookmarkRows = (): string[] =>
  [...panel().querySelectorAll("section[aria-label=Bookmarks] li .name")].map(
    (name) => name.textContent ?? ""
  );

const rowAddresses = (): string[][] =>
  [
    ...panel().querySelectorAll<HTMLElement>(
      "section[aria-label=Bookmarks] li .address"
    ),
  ].map((address) => [address.textContent ?? "", address.title]);

const rowButton = (index: number, text: string): HTMLButtonElement => {
  const row = [...panel().querySelectorAll("section[aria-label=Bookmarks] li")][
    index
  ];
  const match = [...(row?.querySelectorAll("button") ?? [])].find(
    (element) => element.textContent === text
  );

  if (!match) throw new Error(`No "${text}" on row ${index}`);

  return match;
};

const bookmarksPageText = (): string[] =>
  [...panel().querySelectorAll("section[aria-label=Bookmarks] > p")].map(
    (paragraph) => paragraph.textContent ?? ""
  );

const storedBookmarks = (): unknown =>
  JSON.parse(window.localStorage.getItem(BROWSER_BOOKMARKS_KEY) ?? "null");

const rowsOf = (
  bookmarks: readonly { description?: string; name: string }[]
): string[] =>
  bookmarks.map(({ description, name }) =>
    description ? `${name}, ${description}` : name
  );

const reopen = async (url = ""): Promise<void> => {
  act(() => root.unmount());
  container.remove();
  resetBrowserBookmarks();
  await render(url);
};

const lastTitle = (): unknown =>
  (mockPrependFileToTitle.mock.calls as unknown[][]).at(-1)?.[0];

const pressItem = async (items: MenuItem[], name: string): Promise<void> => {
  const item = items.find(({ label }) => label === name);

  if (!item?.action) throw new Error(`No item "${name}"`);

  act(() => item.action?.());
  await settle();
};

const manifestRows = (): string[] =>
  [...panel().querySelectorAll(".manifest li")].map(
    (row) => row.textContent ?? ""
  );

const statusText = (): string | undefined =>
  query(".status [role=status]")?.textContent ?? undefined;

const alertText = (): string | undefined =>
  query("[role=alert]")?.textContent ?? undefined;

const heading = (): string | undefined => query("h1")?.textContent ?? undefined;

const loadingView = (): string | undefined =>
  query("section[aria-label=Loading][aria-busy=true]")?.textContent ??
  undefined;

const click = async (
  element: Element,
  init: MouseEventInit = {}
): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, ...init })
    );
  });
  await settle();
};

const typeAddress = async (value: string): Promise<void> => {
  const input = addressInput();

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
    );
  });
  await settle();
};

const arrive = async (bytes: Uint8Array): Promise<void> => {
  const pending = mockDownloads.at(-1);

  if (!pending) throw new Error("No download");

  act(() => pending.resolve(bytes));
  await settle();
};

const fail = async (error: Error): Promise<void> => {
  const pending = mockDownloads.at(-1);

  if (!pending) throw new Error("No download");

  act(() => pending.reject(error));
  await settle();
};

const report = (progress: AutonomiSource.AutonomiProgress): void => {
  act(() => mockDownloads.at(-1)?.options.onProgress?.(progress));
};

const holdPointers = (): void => {
  mockPointerHold.held = true;
};

const leadsTo = (target: string, counter = "1"): ListPointer.PointerState => ({
  counter,
  target,
});

const pointerAnswers = async (
  state?: ListPointer.PointerState
): Promise<void> => {
  const pending = mockPointerReads.at(-1);

  if (!pending) throw new Error("No pointer read");

  act(() => pending.resolve(state));
  await settle();
};

const lastingNote = (): (null | string | undefined)[] | undefined => {
  const note = query("[role=note]");

  if (!note) return undefined;

  const anchor = note.querySelector("a");

  return [
    note.textContent,
    anchor?.getAttribute("href"),
    anchor?.getAttribute("title"),
  ];
};

const noteOf = (target: string): string[] => [
  `${LASTING_NOTE_TEXT}${shortAddress(target)}`,
  autonomiLink(target),
  autonomiLink(target),
];

const openLargeVideo = async (): Promise<void> => {
  await render(LEGO);
  await fail(TOO_LARGE);
};

type StreamFake = {
  head?: Uint8Array;
  size?: number;
  video?: AutonomiMedia.AutonomiVideo;
};

const fakeStream = ({
  head = MP4,
  size = 54_900_000,
  video = streamVideo(),
}: StreamFake = {}): FakeStream => ({
  close: jest.fn(),
  head: head.slice(0, 4100),
  play: jest.fn(() => video),
  size,
});

const streamArrives = async (fake: StreamFake = {}): Promise<FakeStream> => {
  const pending = mockStreams.at(-1);

  if (!pending) throw new Error("No stream opening");

  const stream = fakeStream(fake);

  act(() => pending.resolve(stream));
  await settle();

  return stream;
};

const nothingStreams = async ({
  head = MP4,
  size = 54_900_000,
}: Omit<StreamFake, "video"> = {}): Promise<void> => {
  act(() => mockStreams.at(-1)?.resolve(undefined));
  await settle();
  act(() => mockHeads.at(-1)?.resolve({ head: head.slice(0, 4100), size }));
  await settle();
};

const videoOpens = async (
  video: AutonomiMedia.AutonomiVideo
): Promise<void> => {
  act(() => mockOpens.at(-1)?.resolve(video));
  await settle();
};

const mediaElement = (): HTMLMediaElement => {
  const element = panel().querySelector<HTMLMediaElement>("video, audio");

  if (!element) throw new Error("No sound or video");

  return element;
};

const firstFrame = (): void => {
  act(() => {
    mediaElement().dispatchEvent(new Event("loadeddata"));
  });
};

const mediaError = async (code: number): Promise<void> => {
  const element = mediaElement();

  Object.defineProperty(element, "error", {
    configurable: true,
    value: { code },
  });
  act(() => {
    element.dispatchEvent(new Event("error"));
  });
  await settle();
};

let restoreViewer: (() => void) | undefined;

const holdViewer = (): (() => Promise<void>) => {
  const { DOMPurify, marked } = window;
  let loaded: (() => void) | undefined;

  restoreViewer = () => Object.assign(window, { DOMPurify, marked });
  Object.assign(window, { DOMPurify: undefined, marked: undefined });
  mockLoadFiles.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        loaded = () => {
          restoreViewer?.();
          resolve();
        };
      })
  );

  return async () => {
    act(() => loaded?.());
    await settle();
  };
};

const PHOTO_ANT = "/Users/Public/Desktop/holiday.jpg.ant";
const NOTES_ANT = "/Users/Public/Documents/notes.md.ant";
const PUBLIC_ONLY = Buffer.from(
  `c1414e540181a7656e74726965739183a470617468a161a473697a6505a6736f7572636581a65075626c696381a761646472657373c420${"11".repeat(32)}`,
  "hex"
);
const GOLDEN_HEX = [
  "c1414e5401",
  "82a46e616d65a172a7656e747269657392",
  "81a6736f7572636581a8456d62656464656481a8646174615f6d617081a66368756e6b73c444",
  "22".repeat(32),
  "33".repeat(32),
  "00000102",
  "83a470617468a161a473697a6505a6736f7572636581a65075626c696381a761646472657373c420",
  "11".repeat(32),
].join("");
const publicEntry = (address: string, path?: string): AntEntry => ({
  ...(path && { path }),
  source: { address, kind: "public" },
});

const openTabAt = async (address: string, page: string): Promise<void> => {
  await click(stripButton(NEW_TAB_LABEL));
  await typeAddress(address);
  await arrive(bytesOf(page));
};

const editorShown = (): boolean => query("aside.pages") !== null;

const editorText = (): string => query(".editor")?.textContent ?? "";

const question = (): string | undefined =>
  query("[role=alertdialog] p")?.textContent ?? undefined;

const typeTitle = async (text: string): Promise<void> => {
  act(() => {
    const surface = query(".surface");
    const title = surface?.querySelector("h1");

    if (title) title.textContent = text;
    surface?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};

const newPage = async (text: string): Promise<void> => {
  const site = [
    ...panel().querySelectorAll<HTMLButtonElement>(
      "[aria-label=Sites] li button"
    ),
  ].find((each) => each.querySelector(".name")?.textContent === "Site");

  if (site) await click(site);
  await click(button("New page"));
  if (text) await typeTitle(text);
};

const openListed = async (text: string): Promise<void> => {
  const listed = [
    ...panel().querySelectorAll<HTMLButtonElement>(".pages li button"),
  ].find((each) => each.querySelector(".name")?.textContent === text);

  if (!listed) throw new Error(`No page "${text}" listed`);

  await click(listed);
};

const historyMenu = (): (string | undefined)[] | undefined =>
  mockContextMenu.mock.calls
    .map(([getItems]) => getItems().map((item) => item.label))
    .findLast(
      (items) =>
        items.includes(SITE_MAKER_TITLE) &&
        !items.includes(OPEN_IN_NEW_TAB_LABEL)
    );

let undoStripLayout: (() => void) | undefined;

const stripRect = (left: number, right: number): DOMRect => ({
  bottom: 28,
  height: 28,
  left,
  right,
  toJSON: () => ({}),
  top: 0,
  width: right - left,
  x: left,
  y: 0,
});

const layOutStrip = (width: number): void => {
  const spy = jest
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function laidOut(this: HTMLElement) {
      if (this.matches("nav.bookmarks > .more")) {
        return stripRect(width - 28, width);
      }
      if (this.matches("nav.bookmarks > .list")) {
        const more = this.parentElement?.querySelector(":scope > .more");

        return stripRect(0, more ? width - 32 : width);
      }
      if (this.matches("nav.bookmarks > .list > button")) {
        const left = [...(this.parentElement?.children ?? [])].indexOf(this);

        return stripRect(left * 104, left * 104 + 100);
      }

      return stripRect(0, 0);
    });

  undoStripLayout = () => spy.mockRestore();
};

const SITES_PATH = `${CATALOGS_FOLDER}/Sites.json`;
const WEBSITES = "/Users/Public/Documents/Websites";
const MORE_ADDRESS = nthAddress(11);

const catalogText = (
  title: string,
  items: {
    address: string;
    description?: string;
    tags?: string[];
    title: string;
    website?: string;
  }[]
): string =>
  serializeCatalog({
    info: KINDS.addresses,
    items: items.map(
      ({ address, description, tags, title: itemTitle, website }, index) => ({
        ...(description && { description }),
        extra: {},
        fields: website ? { website } : {},
        id: `w-${index}`,
        source: { address },
        ...(tags && { tags }),
        title: itemTitle,
      })
    ),
    kind: "addresses",
    rest: {},
    title,
  });

const SITES = catalogText("Sites", [
  {
    address: OTHER,
    description: "A page about lighthouses and the sea.",
    tags: ["sea"],
    title: "Lighthouse keeper",
    website: "Lighthouse",
  },
  {
    address: nthAddress(7),
    description: "Notes on sailing.",
    title: "Sailing notes",
  },
]);
const MORE = catalogText("More sites", [
  {
    address: nthAddress(9),
    description: "Boats in the harbor.",
    title: "Harbor",
    website: "Sea",
  },
]);
const STARTER = catalogText("Known addresses", [
  {
    address: LEGO,
    description:
      "A video of 55 MB that plays here as it streams: how data encrypts itself, told with LEGO.",
    tags: ["video", "lego"],
    title: "Data That Encrypts Itself (with LEGO)",
  },
  {
    address: WELCOME,
    description: "A short Markdown page.",
    tags: ["page"],
    title: "Welcome.md",
  },
]);
const GAMES = serializeCatalog({
  info: KINDS.games,
  items: [
    {
      extra: {},
      fields: { system: "nes" },
      id: "g-1",
      source: { address: nthAddress(5) },
      title: "A game",
    },
  ],
  kind: "games",
  rest: {},
  title: "Games",
});
const NOT_ADDRESSES_TEXT =
  "That is a games catalog, not an addresses catalog: Emulator shows those.";

let restoreFetch: (() => void) | undefined;

const serveStarter = (): void => {
  serveCatalogs([
    {
      app: "AutonomiBrowser",
      id: "known-addresses",
      kind: "addresses",
      text: STARTER,
      title: "Known addresses",
    },
  ]);
  restoreFetch = installServedFetch();
};

const searchPage = (): HTMLElement => {
  const element = query("section.search");

  if (!element) throw new Error("No AutoSearch page");

  return element;
};

const searchBox = (): HTMLInputElement => {
  const input = query(`input[aria-label='${SEARCH_BOX_LABEL}']`);

  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError("No search box");
  }

  return input;
};

const typeInto = (input: HTMLInputElement, value: string): void => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const typeSearch = async (value: string): Promise<void> => {
  const input = searchBox();

  typeInto(input, value);
  act(() => {
    input.form?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const cornerLink = (text: string): HTMLAnchorElement => {
  const match = [
    ...searchPage().querySelectorAll<HTMLAnchorElement>("nav.corner a"),
  ].find((element) => element.textContent === text);

  if (!match) throw new Error(`No corner link "${text}"`);

  return match;
};

const cornerLabels = (): string[] =>
  [...searchPage().querySelectorAll("nav.corner a, nav.corner button")].map(
    (element) => element.textContent ?? ""
  );

const searchStatus = (): string | undefined =>
  query(".search .count, .search .none [role=status]")?.textContent ??
  undefined;

const resultTitles = (): string[] =>
  [...panel().querySelectorAll("ol.results h3 a")].map(
    (element) => element.textContent ?? ""
  );

const resultLink = (text: string): HTMLAnchorElement => {
  const match = [
    ...panel().querySelectorAll<HTMLAnchorElement>("ol.results h3 a"),
  ].find((element) => element.textContent === text);

  if (!match) throw new Error(`No result "${text}"`);

  return match;
};

const boldPieces = (): string[] =>
  [...panel().querySelectorAll("ol.results b")].map(
    (element) => element.textContent ?? ""
  );

const importInput = (): HTMLInputElement => {
  const input = query(`input[aria-label='${IMPORT_ADDRESS_LABEL}']`);

  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError("No import box");
  }

  return input;
};

const importNote = (): string | undefined =>
  query(".catalog-import p")?.textContent ?? undefined;

const catalogRows = (): (string | string[])[][] =>
  [...panel().querySelectorAll("section.catalogs > ul > li")].map((row) => [
    row.querySelector(".name")?.textContent ?? "",
    row.querySelector(".where")?.textContent ?? "",
    row.querySelector(".state")?.textContent ?? "",
    [...row.querySelectorAll(".actions button")].map(
      (element) =>
        element.getAttribute("aria-label") ?? element.textContent ?? ""
    ),
  ]);

const catalogNames = (): string[] =>
  catalogRows().map(([name]) => name as string);

const pageStatus = (): string | undefined =>
  query("section.catalogs > p[role=status]")?.textContent ?? undefined;

const questionButton = (text: string): HTMLButtonElement => {
  const match = [
    ...panel().querySelectorAll<HTMLButtonElement>("[role=alertdialog] button"),
  ].find((element) => element.textContent === text);

  if (!match) throw new Error(`No "${text}" in the question`);

  return match;
};

const fileTexts = (): string[] =>
  [
    ...panel().querySelectorAll("section[aria-label=File] > p:not(.address)"),
  ].map(({ textContent }) => textContent ?? "");

const fileNote = (): string | undefined =>
  query(
    "section[aria-label=File] .actions [role=status], section[aria-label=File] .actions [role=alert]"
  )?.textContent ?? undefined;

const importAt = async (address: string): Promise<void> => {
  typeInto(importInput(), address);
  await click(button(IMPORT_LABEL));
  await arrive(bytesOf(MORE));
  await settle();
};

describe("the Autonomi Browser", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.marked = jest.requireActual<Window["marked"]>(
      "public/Program Files/Marked/marked.min.js"
    );
    window.DOMPurify = jest.requireActual<Window["DOMPurify"]>(
      "public/Program Files/Marked/purify.min.js"
    );
    Object.assign(globalThis, { TextDecoder: NodeTextDecoder });
    Object.assign(URL, {
      createObjectURL: jest.fn(() => {
        objectUrls += 1;

        return `blob:http://localhost/${objectUrls}`;
      }),
      revokeObjectURL: jest.fn(),
    });
    Object.assign(Element.prototype, { scrollIntoView: jest.fn() });
    Object.assign(window, { open: jest.fn() });
    Object.assign(globalThis, {
      MediaError: {
        MEDIA_ERR_ABORTED: 1,
        MEDIA_ERR_DECODE: 3,
        MEDIA_ERR_NETWORK: 2,
        MEDIA_ERR_SRC_NOT_SUPPORTED: 4,
      },
    });
    Object.assign(HTMLMediaElement.prototype, {
      load: jest.fn(),
      pause: jest.fn(),
      play: mockPlay,
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    resetBrowserBookmarks();
    objectUrls = 0;
    mockDownloads.length = 0;
    mockHeads.length = 0;
    mockOpens.length = 0;
    mockStreams.length = 0;
    closedWhilePlaying.length = 0;
    mockOsFiles.clear();
    mockPointers.clear();
    mockPointerReads.length = 0;
    mockPointerHold.held = false;
    mockPickFile.mockReset();
    // eslint-disable-next-line unicorn/no-null
    mockPickFile.mockResolvedValue(null);
    resetDefaultCatalogs();
    resetSearchCatalogs();
  });

  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    await settle();
    restoreViewer?.();
    restoreViewer = undefined;
    undoStripLayout?.();
    undoStripLayout = undefined;
  });

  describe("the home page, AutoSearch", () => {
    beforeEach(() => {
      mockOsFiles.set(SITES_PATH, bytesOf(SITES));
      serveStarter();
    });

    afterEach(() => {
      restoreFetch?.();
      restoreFetch = undefined;
    });

    it("is the browser's own page, nothing asked of the network: the logo, the box, Search and Lucky pick, the corner links, and how much is searched", async () => {
      await render();

      expect([heading(), tabLabels(), lastTitle()]).toStrictEqual([
        SEARCH_TITLE,
        [SEARCH_TITLE],
        "",
      ]);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect([addressInput().placeholder, searchBox().value]).toStrictEqual([
        "Autonomi Address",
        "",
      ]);
      expect(
        [button(SEARCH_BUTTON_LABEL), button(LUCKY_LABEL)].map(
          ({ disabled }) => disabled
        )
      ).toStrictEqual([false, false]);
      expect([cornerLabels(), searchStatus()]).toStrictEqual([
        [
          BOOKMARKS_TITLE,
          SITE_MAKER_TITLE,
          CATALOGS_LINK_LABEL,
          IMPORT_CATALOG_LABEL,
        ],
        searchingText(4, 2),
      ]);
    });

    it("searches for the words typed, at a url of its own: the results by title, the words in bold, the tab and the window named by the search; a result opens here, or in a new tab behind with Ctrl; Back comes back to the search, then home", async () => {
      await render();
      await typeSearch("lighthouse");

      const searched = [
        mockSetUrl.mock.lastCall,
        tabLabels(),
        lastTitle(),
        addressInput().value,
        searchBox().value,
        resultTitles(),
        boldPieces(),
        searchStatus(),
      ];

      await click(resultLink("Lighthouse keeper"), { ctrlKey: true });

      const behind = [tabUrls(), activeTabIndex()];

      await click(resultLink("Lighthouse keeper"));

      const opened = [
        mockSetUrl.mock.lastCall,
        mockDownloads.at(-1)?.file,
        loadingView(),
      ];

      await click(button("Back"));

      const back = [resultTitles(), searchBox().value];

      await click(button("Back"));

      expect(searched).toStrictEqual([
        [PID, searchUrl("lighthouse")],
        ["lighthouse · AutoSearch"],
        "lighthouse · AutoSearch",
        "",
        "lighthouse",
        ["Lighthouse keeper"],
        ["Lighthouse", "lighthouse"],
        resultsText(1),
      ]);
      expect(behind).toStrictEqual([["", OTHER], 0]);
      expect(opened).toStrictEqual([
        [PID, OTHER],
        OTHER,
        `Lighthouse keeper${autonomiLink(OTHER)}${LOADING_TEXT}`,
      ]);
      expect(back).toStrictEqual([["Lighthouse keeper"], "lighthouse"]);
      expect([
        heading(),
        searchBox().value,
        mockSetUrl.mock.lastCall,
      ]).toStrictEqual([SEARCH_TITLE, "", [PID, ""]]);
    });

    it("opens the address typed in the box instead of searching for it, and goes home for nothing typed", async () => {
      await render();
      await typeSearch(`autonomi://${WELCOME}`);

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, WELCOME);
      expect(mockDownloads.at(-1)?.file).toBe(WELCOME);

      await arrive(bytesOf("# Hello"));
      await click(button("Home"));
      await typeSearch("   ");

      expect([heading(), mockSetUrl.mock.lastCall]).toStrictEqual([
        SEARCH_TITLE,
        [PID, ""],
      ]);
    });

    it("says when nothing matches, and offers a catalog to import when there is none to search", async () => {
      await render();
      await typeSearch("zebra");

      const none = [
        searchStatus(),
        searchPage().textContent?.includes(NO_RESULTS_HINT),
      ];

      mockOsFiles.delete(SITES_PATH);
      serveCatalogs([]);
      resetDefaultCatalogs();
      resetSearchCatalogs();
      await reopen();

      const empty = [searchStatus(), button(LUCKY_LABEL).disabled];

      await typeSearch("zebra");

      expect(none).toStrictEqual([noResultsText("zebra"), true]);
      expect(empty).toStrictEqual([NO_CATALOGS_TEXT, true]);
      expect(searchPage().textContent).toContain(NO_CATALOGS_TEXT);
    });

    it("opens one of the addresses at random with Lucky pick", async () => {
      const random = jest.spyOn(Math, "random").mockReturnValue(0.99);

      await render();
      await click(button(LUCKY_LABEL));
      random.mockRestore();

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, nthAddress(7));
      expect(loadingView()).toContain("Sailing notes");
    });

    it("leads to the bookmarks, Site Maker and the catalogs from its corner, here or in a new tab behind with Ctrl", async () => {
      await render();
      await click(cornerLink(CATALOGS_LINK_LABEL), { ctrlKey: true });

      const behind = [tabLabels(), activeTabIndex()];

      await click(cornerLink(BOOKMARKS_TITLE));

      const bookmarks = heading();

      await click(button("Back"));
      await click(cornerLink(SITE_MAKER_TITLE));

      const maker = [editorShown(), mockSetUrl.mock.lastCall];

      await click(button("Back"));
      await click(cornerLink(CATALOGS_LINK_LABEL));

      expect(behind).toStrictEqual([[SEARCH_TITLE, CATALOGS_TITLE], 0]);
      expect(bookmarks).toBe(BOOKMARKS_TITLE);
      expect(maker).toStrictEqual([true, [PID, SITE_MAKER_URL]]);
      expect([heading(), mockSetUrl.mock.lastCall]).toStrictEqual([
        CATALOGS_TITLE,
        [PID, CATALOGS_URL],
      ]);
    });

    it("imports a catalog by its address from Import catalog, says so, and searches it from then on", async () => {
      await render();
      await click(button(IMPORT_CATALOG_LABEL));
      typeInto(importInput(), MORE_ADDRESS);
      await click(button(IMPORT_LABEL));

      expect(mockDownloads.at(-1)?.file).toBe(MORE_ADDRESS);

      await arrive(bytesOf(MORE));

      expect(importNote()).toBe(
        "Imported More sites (1 address) into Documents/Catalogs."
      );
      expect(mockOsFiles.has(`${CATALOGS_FOLDER}/More sites.json`)).toBe(true);
      expect(searchStatus()).toBe(searchingText(5, 3));

      await typeSearch("harbor");

      expect(resultTitles()).toStrictEqual(["Harbor"]);
    });

    it("has the same files as bookmarks, and no web ones", async () => {
      await render();

      const bookmarks = [
        ...panel().querySelectorAll("nav[aria-label=Bookmarks] button"),
      ];

      expect(bookmarks.map((element) => element.textContent)).toStrictEqual(
        EXAMPLES.map(({ name }) => name)
      );

      await click(bookmarks[1]);

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, LUCKY);

      await click(bookmarks[0], { ctrlKey: true });

      expect([tabUrls(), activeTabIndex()]).toStrictEqual([
        [LUCKY, WELCOME],
        0,
      ]);
    });

    it("comes back with the Home button", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("Home"));

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, "");
      expect(heading()).toBe(SEARCH_TITLE);
    });
  });

  describe("the address bar", () => {
    it.each([
      ["0x and capitals", `0x${WELCOME.toUpperCase()}`],
      ["spaces around", `  ${WELCOME}  `],
      ["an autonomi:// link", `autonomi://${WELCOME}`],
      ["an ant:// link", `ant://${WELCOME}`],
    ])(
      "takes an address with %s, and shows it as an address",
      async (_label, typed) => {
        await render();
        await typeAddress(typed);

        expect(mockSetUrl).toHaveBeenLastCalledWith(PID, WELCOME);
        expect(addressInput().value).toBe(WELCOME);
        expect(mockDownloads.map(({ file }) => file)).toStrictEqual([WELCOME]);
      }
    );

    it("asks nothing of the network for text that is not an address", async () => {
      await render();
      await typeAddress("https://example.com/");

      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(alertText()).toBe(
        "That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f)."
      );
      expect(addressInput().getAttribute("aria-invalid")).toBe("true");
      expect(addressInput().value).toBe("https://example.com/");
    });

    it("opens the browser's own pages by their urls, in any case, Site Maker's old one at its own, and takes no other url", async () => {
      await render();
      await typeAddress(" About:Bookmarks ");

      const bookmarksPage = [heading(), addressInput().value, alertText()];

      await typeAddress("about:page-maker");

      const siteMaker = [editorShown(), mockSetUrl.mock.lastCall];

      await typeAddress("about:blank");

      expect(bookmarksPage).toStrictEqual([BOOKMARKS_TITLE, "", undefined]);
      expect(siteMaker).toStrictEqual([true, [PID, SITE_MAKER_URL]]);
      expect([alertText(), addressInput().value]).toStrictEqual([
        "That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f).",
        "about:blank",
      ]);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("puts the address on show back on Escape", async () => {
      await render(WELCOME);

      const input = addressInput();

      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value"
        )?.set?.call(input, "half typed");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      act(() => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
        );
      });

      expect(input.value).toBe(WELCOME);
    });

    it("says so when the window is opened at something that is not an address", async () => {
      await render("/Users/Public/Desktop/notes.md");

      expect(heading()).toBe("Not an Autonomi address");
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("downloads the address on show again on Enter and on Reload", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await typeAddress(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("Reload"));

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        WELCOME,
        WELCOME,
        WELCOME,
      ]);
      expect(mockSetUrl).not.toHaveBeenCalled();
    });
  });

  describe("its history", () => {
    it("names the pages in the back menu by their titles, AutoSearch for the home page", async () => {
      await render();
      await typeAddress(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await typeAddress(OTHER);

      const labels = mockContextMenu.mock.calls
        .map(([getItems]) => getItems().map((item) => item.label))
        .filter((items) => items.includes(SEARCH_TITLE));

      expect(labels.at(-1)).toStrictEqual([
        "Welcome to Autonomi",
        SEARCH_TITLE,
      ]);
    });

    it("goes back once to the page before after a link and Enter on its address", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"));
      await arrive(bytesOf("# The next page"));
      await typeAddress(OTHER);
      await arrive(bytesOf("# The next page"));
      await click(button("Back"));

      expect([heading(), button("Back").disabled]).toStrictEqual([
        "Welcome to Autonomi",
        true,
      ]);
    });

    it("goes back once to an Autonomi file's page after Enter on its address and a link", async () => {
      mockOsFiles.set(
        NOTES_ANT,
        encodeManifest(singleFileManifest("notes.md", 64, OTHER))
      );
      await render(NOTES_ANT);
      await arrive(bytesOf(`# Notes\n\n[Welcome](autonomi://${WELCOME})`));
      await typeAddress(OTHER);

      expect(mockSetUrl).not.toHaveBeenCalled();

      await arrive(bytesOf(`# Notes\n\n[Welcome](autonomi://${WELCOME})`));
      await click(link("Welcome"));
      await arrive(bytesOf("# Hello"));
      await click(button("Back"));

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, NOTES_ANT);
      expect([heading(), button("Back").disabled]).toStrictEqual([
        "Notes",
        true,
      ]);
    });

    it("downloads the file of an Autonomi file again for a bookmark or a link to it, adding no entry", async () => {
      mockOsFiles.set(
        NOTES_ANT,
        encodeManifest(singleFileManifest("Welcome.md", 64, WELCOME))
      );
      await render(NOTES_ANT);
      await arrive(bytesOf(`# Hello\n\n[Again](ant://${WELCOME})`));
      await click(button("Welcome.md"));
      await arrive(bytesOf(`# Hello\n\n[Again](ant://${WELCOME})`));
      await click(link("Again"));

      expect(mockSetUrl).not.toHaveBeenCalled();
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        WELCOME,
        WELCOME,
        WELCOME,
      ]);
    });

    it("takes the file on show at its url in another form for the same entry", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      act(() => mockSetProcess({ url: `autonomi://${WELCOME.toUpperCase()}` }));
      await settle();

      expect([heading(), button("Back").disabled]).toStrictEqual([
        "Hello",
        true,
      ]);
    });
  });

  describe("going to another file", () => {
    it("shows at once the file a link asks for, by the link's text, in place of the page left, until it comes", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"));

      expect([
        heading(),
        statusText(),
        query("article") ?? undefined,
      ]).toStrictEqual([
        "Next page",
        "Connecting to the Autonomi network…",
        undefined,
      ]);
      expect(loadingView()).toBe(`Next pageautonomi://${OTHER}${LOADING_TEXT}`);
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("Next page");

      await arrive(bytesOf("# The next page"));

      expect([heading(), loadingView()]).toStrictEqual([
        "The next page",
        undefined,
      ]);
    });

    it.each([
      [
        "a bookmark, by its name",
        async () => click(button("lucky.jpg")),
        "lucky.jpg",
      ],
      [
        "an address typed, by its short address",
        async () => typeAddress(LUCKY),
        "711c7e20…0bb7078a",
      ],
    ])("shows at once the file %s", async (_label, goThere, name) => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await goThere();

      expect([heading(), statusText()]).toStrictEqual([
        name,
        "Connecting to the Autonomi network…",
      ]);
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(name);
    });

    it("names a file an Autonomi file lists by its name there", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest({
          entries: [publicEntry(OTHER, "a.jpg"), publicEntry(WELCOME, "b.md")],
        })
      );
      await render(PHOTO_ANT);
      await click(button("a.jpg"));

      expect([heading(), loadingView()]).toStrictEqual([
        "a.jpg",
        `a.jpgautonomi://${OTHER}${LOADING_TEXT}`,
      ]);
    });

    it("names the file of an Autonomi file of the OS by its own name, its address in the bar, as soon as it is read", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 8000, OTHER))
      );
      await render(PHOTO_ANT);

      expect([heading(), addressInput().value]).toStrictEqual([
        "holiday.jpg",
        OTHER,
      ]);
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("holiday.jpg");
    });

    it("names a file it goes back or forward to by the name it was asked for by", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"));
      await fail(
        downloadRefusal("not-found", "Not found on the Autonomi network")
      );
      await click(button("Back"));
      await click(button("Forward"));

      expect([heading(), statusText()]).toStrictEqual([
        "Next page",
        "Connecting to the Autonomi network…",
      ]);
    });

    it("names a file by its short address when its link has no text", async () => {
      await render(WELCOME);
      await arrive(
        bytesOf(`[![](https://example.com/x.png)](autonomi://${OTHER})`)
      );
      await click(article().querySelector("a") ?? article());

      expect(heading()).toBe("08e07281…4b410183");
    });

    it("leaves the page on show while Reload downloads its file again", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("Reload"));

      expect([heading(), statusText(), loadingView()]).toStrictEqual([
        "Hello",
        "Connecting to the Autonomi network…",
        undefined,
      ]);
    });

    it("says it stopped, in place of the file it was going to, on Stop", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"));
      await click(button("Stop"));

      expect([heading(), loadingView()]).toStrictEqual(["Stopped", undefined]);
      expect(query("section")?.textContent).toContain(`autonomi://${OTHER}`);
    });

    it("gives way to the file asked for again after a message about it", async () => {
      await render(WELCOME);
      await fail(downloadRefusal("unreachable", "Could not reach the network"));
      await click(button("Reload"));

      expect(heading()).toBe("52af8a18…c7cb453b");
    });
  });

  describe("the pages it has shown", () => {
    it("shows the page left again at once on Back, and the next on Forward, asking the network nothing", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"));
      await arrive(bytesOf("# The next page"));
      await click(button("Back"));

      expect([heading(), statusText()]).toStrictEqual([
        "Welcome to Autonomi",
        undefined,
      ]);

      await click(button("Forward"));

      expect(heading()).toBe("The next page");
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(2);
    });

    it.each([
      ["a bookmark", async () => click(button("Welcome.md"))],
      ["an address typed", async () => typeAddress(`ant://${WELCOME}`)],
      ["a link", async () => click(link("Back to the start"))],
    ])("shows a page it has shown at once from %s", async (_label, goThere) => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await typeAddress(OTHER);
      await arrive(bytesOf(`[Back to the start](autonomi://${WELCOME})`));
      await goThere();

      expect([
        heading(),
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual(["Hello", 2]);
    });

    it("shows a page's pictures again with it, asking the network nothing, from new object URLs", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`# Pictures\n\n![lucky](autonomi://${LUCKY})`));
      await arrive(JPEG);
      await typeAddress(OTHER);
      await arrive(bytesOf("# Other"));

      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:http://localhost/1"
      );

      await click(button("Back"));

      expect(article().querySelector("img")?.getAttribute("src")).toBe(
        "blob:http://localhost/2"
      );
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        WELCOME,
        LUCKY,
        OTHER,
      ]);
    });

    it("shows a picture it has shown again at once, from a new object URL", async () => {
      await render(LUCKY);
      await arrive(JPEG);
      await typeAddress(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("Back"));

      expect(query(".picture img")?.getAttribute("src")).toBe(
        "blob:http://localhost/2"
      );
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(2);
    });

    it("shows a picture another page showed without asking the network for it", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`![lucky](autonomi://${LUCKY})`));
      await arrive(JPEG);
      await click(button("lucky.jpg"));

      expect(query(".picture img")?.getAttribute("src")).toBe(
        "blob:http://localhost/2"
      );
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(2);
    });

    it("downloads a page again on Reload, with its pictures, and keeps what comes in place of what was", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`# Hello\n\n![lucky](autonomi://${LUCKY})`));
      await arrive(JPEG);
      await click(button("Reload"));
      await arrive(bytesOf(`# Hello again\n\n![lucky](autonomi://${LUCKY})`));

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        WELCOME,
        LUCKY,
        WELCOME,
        LUCKY,
      ]);

      await arrive(JPEG);
      await typeAddress(OTHER);
      await arrive(bytesOf("# Other"));
      await click(button("Back"));

      expect([
        heading(),
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual(["Hello again", 5]);
    });

    it("plays sound or video downloaded whole again from its bytes", async () => {
      await render(OTHER);
      await arrive(MP3);
      await typeAddress(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("Back"));

      expect(query("audio")?.getAttribute("src")).toBe(
        "blob:http://localhost/2"
      );
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(2);
    });

    it("opens sound or video that streams again", async () => {
      await openLargeVideo();
      await streamArrives();
      await typeAddress(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("Back"));

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        LEGO,
        WELCOME,
        LEGO,
      ]);
    });

    it.each([
      [
        "could not be opened",
        async () =>
          fail(
            downloadRefusal("not-found", "Not found on the Autonomi network")
          ),
      ],
      ["was stopped", async () => click(button("Stop"))],
    ])("asks the network again for a file that %s", async (_label, end) => {
      await render(WELCOME);
      await end();
      await typeAddress(OTHER);
      await arrive(bytesOf("# Other"));
      await click(button("Back"));

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        WELCOME,
        OTHER,
        WELCOME,
      ]);
    });

    it.each([
      [MAX_KEPT_PAGES - 1, 0],
      [MAX_KEPT_PAGES, 1],
    ])(
      "after %i other pages, asks the network for the first %i more times: it keeps the 24 shown last",
      async (others, again) => {
        await render(WELCOME);
        await arrive(bytesOf("# First"));

        for (let n = 1; n <= others; n += 1) {
          // eslint-disable-next-line no-await-in-loop
          await typeAddress(nthAddress(n));
          // eslint-disable-next-line no-await-in-loop
          await arrive(bytesOf(`# Page ${n}`));
        }

        await typeAddress(WELCOME);

        expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(
          1 + others + again
        );
      }
    );

    it("forgets what it kept when the window closes", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      act(() => mockSetProcess({ closing: true }));
      await settle();
      act(() => mockSetProcess({ closing: false, url: OTHER }));
      await settle();
      await arrive(bytesOf("# Other"));
      await typeAddress(WELCOME);

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        WELCOME,
        OTHER,
        WELCOME,
      ]);
    });
  });

  describe("a file asked for again while it comes", () => {
    it("goes on from where it has got to on Enter on its address", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"));
      report({ loaded: 1024, phase: "downloading", total: 4096 });
      await typeAddress(OTHER);

      expect([
        mockDownloadFromAutonomi.mock.calls.length,
        mockDownloads[1].options.signal?.aborted,
        statusText(),
      ]).toStrictEqual([
        2,
        false,
        `Downloading the file from the Autonomi network: ${getFormattedSize(1024)} of ${getFormattedSize(4096)}`,
      ]);

      await arrive(bytesOf("# The next page"));

      expect(heading()).toBe("The next page");
      expect(mockSetUrl).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["its bookmark", async () => click(button("lucky.jpg"))],
      ["its link typed", async () => typeAddress(`autonomi://${LUCKY}`)],
    ])("goes on when %s asks for it again", async (_label, again) => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("lucky.jpg"));
      await again();

      expect([
        mockDownloadFromAutonomi.mock.calls.length,
        mockDownloads[1].options.signal?.aborted,
        heading(),
      ]).toStrictEqual([2, false, "lucky.jpg"]);
    });

    it("goes on reloading a page when its link to itself is clicked", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`# Hello\n\n[Here](autonomi://${WELCOME})`));
      await click(button("Reload"));
      await click(link("Here"));

      expect([
        mockDownloadFromAutonomi.mock.calls.length,
        mockDownloads[1].options.signal?.aborted,
      ]).toStrictEqual([2, false]);
    });

    it("goes on with the file an Autonomi file names on Enter on its address", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 8000, OTHER))
      );
      await render(PHOTO_ANT);
      await typeAddress(OTHER);

      expect([
        mockDownloadFromAutonomi.mock.calls.length,
        mockDownloads[0].options.signal?.aborted,
      ]).toStrictEqual([1, false]);
      expect(mockSetUrl).not.toHaveBeenCalled();
    });

    it("lets sound or video that is starting go on", async () => {
      const video = streamVideo();

      await openLargeVideo();
      await streamArrives({ video });
      await typeAddress(LEGO);

      expect([
        video.close.mock.calls.length,
        mockStreams.length,
        statusText(),
      ]).toStrictEqual([0, 1, "Starting the video…"]);
    });

    it("stops on Stop, and downloads it again on Enter once it has stopped", async () => {
      await render(WELCOME);
      await click(button("Stop"));
      await typeAddress(WELCOME);

      expect([
        mockDownloads[0].options.signal?.aborted,
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual([true, 2]);
    });
  });

  describe("the address bar of an Autonomi file's window", () => {
    it("shows the address it names once its page is on show, never that of the page left", async () => {
      const manifest = encodeManifest(
        singleFileManifest("holiday.jpg", 8000, OTHER)
      );
      const read =
        Promise.withResolvers<Awaited<ReturnType<typeof mockReadFile>>>();

      mockOsFiles.set(PHOTO_ANT, manifest);
      await render(PHOTO_ANT);
      await arrive(JPEG);
      await click(button("lucky.jpg"));
      await arrive(JPEG);
      mockReadFile.mockReturnValueOnce(read.promise);
      await click(button("Back"));

      expect(addressInput().value).toBe(PHOTO_ANT);

      await act(async () => {
        read.resolve(Buffer.from(manifest));
        await read.promise;
      });
      await settle();

      expect([addressInput().value, heading()]).toStrictEqual([
        OTHER,
        undefined,
      ]);
      expect(query(".picture img")?.getAttribute("src")).toBe(
        "blob:http://localhost/3"
      );
    });
  });

  describe("downloading", () => {
    it.each([
      [{ phase: "connecting" }, "Connecting to the Autonomi network…"],
      [{ phase: "locating" }, "Finding the file on the Autonomi network…"],
      [
        { loaded: 1024, phase: "downloading", total: 4096 },
        `Downloading the file from the Autonomi network: ${getFormattedSize(1024)} of ${getFormattedSize(4096)}`,
      ],
    ] as [AutonomiSource.AutonomiProgress, string][])(
      "says what it is at: %j",
      async (progress, text) => {
        await render(WELCOME);
        report(progress);

        expect(statusText()).toBe(text);
        expect(button("Stop")).toBeInstanceOf(HTMLButtonElement);
      }
    );

    it("shows how far a download has got", async () => {
      await render(WELCOME);
      report({ loaded: 1024, phase: "downloading", total: 4096 });

      const bar = query("progress");

      expect([
        bar?.getAttribute("value"),
        bar?.getAttribute("max"),
      ]).toStrictEqual(["1024", "4096"]);
    });

    it("stops on Stop, and says so", async () => {
      await render(WELCOME);
      await click(button("Stop"));

      expect(mockDownloads[0].options.signal?.aborted).toBe(true);
      expect(heading()).toBe("Stopped");
      expect(query("section")?.textContent).toContain(
        "The download stopped before the file arrived. Reload to try again."
      );
      expect(statusText()).toBeUndefined();
      expect(button("Reload")).toBeInstanceOf(HTMLButtonElement);
    });

    it("says why a file could not be opened", async () => {
      await render(WELCOME);
      await fail(
        downloadRefusal("not-found", "Not found on the Autonomi network")
      );

      expect(heading()).toBe("This file could not be opened");
      expect(query("section")?.textContent).toContain(
        "Not found on the Autonomi network."
      );
      expect(query("section")?.textContent).toContain(`autonomi://${WELCOME}`);
    });

    it("offers to ask Ant about it, with the page's own words, and asks nothing before the click", async () => {
      await render(WELCOME);
      await fail(
        downloadRefusal("not-found", "Not found on the Autonomi network")
      );

      const asked = mockAskAnt.mock.calls.length;
      const text = query("section p")?.textContent ?? "";

      act(() => button(ASK_ANT_ABOUT_LABEL).click());

      expect(asked).toBe(0);
      expect(text).toBe("Not found on the Autonomi network.");
      expect(mockAskAnt).toHaveBeenCalledWith(
        askAntAboutText("This file could not be opened", text),
        { context: { app: "AutonomiBrowser" } }
      );
    });

    it("offers no Ask Ant while Ant is off, and offers it again once Ant is on", async () => {
      act(() => loadSettings({ antOn: false }));

      try {
        await render(WELCOME);
        await fail(
          downloadRefusal("not-found", "Not found on the Autonomi network")
        );

        const off = query("section .actions");

        act(() => loadSettings({}));

        expect(off).toBeNull();
        expect(button(ASK_ANT_ABOUT_LABEL)).toBeDefined();
      } finally {
        act(() => resetSettings());
      }
    });

    it("says, in the OS's words, to try again shortly when the nodes that hold the file are busy", async () => {
      await render(WELCOME);
      await fail(autonomiDownloadError("busy"));

      expect(heading()).toBe("This file could not be opened");
      expect(query("section")?.textContent).toContain(
        "The nodes that hold that file on the Autonomi network are busy; try again shortly."
      );
    });

    it("says, under Connections set to none, that connections to the Autonomi network are off", async () => {
      await render(WELCOME);
      await fail(downloadRefusal("off", AUTONOMI_OFF_TEXT.replace(/\.$/, "")));

      expect(heading()).toBe("This file could not be opened");
      expect(query("section")?.textContent).toContain(AUTONOMI_OFF_TEXT);
    });

    it("drops the download of a page it has moved on from", async () => {
      await render(WELCOME);
      await click(button("Home"));
      await fail(downloadRefusal("unreachable", "Could not reach the network"));

      expect(mockDownloads[0].options.signal?.aborted).toBe(true);
      expect(heading()).toBe(SEARCH_TITLE);
    });
  });

  describe("a Markdown page", () => {
    it("is shown with its online pictures blocked, and the bar to allow them", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));

      expect(heading()).toBe("Welcome to Autonomi");
      expect(article().querySelector("img")?.hasAttribute("src")).toBe(false);
      expect(query("[role=status] p")?.textContent).toBe(
        "1 online picture is blocked: loading it tells its website that you opened this page."
      );

      await click(button("Load online images"));

      expect(article().querySelector("img")?.getAttribute("src")).toBe(
        "https://example.com/logo.png"
      );
      expect(query("[role=status] p")).toBeNull();
    });

    it("is titled by its first heading, or by its address without one", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));

      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        "Welcome to Autonomi"
      );

      await typeAddress(OTHER);
      await arrive(bytesOf("Just text, no heading."));

      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        "08e07281…4b410183"
      );
      expect(article().textContent).toContain("Just text, no heading.");
    });

    it("opens an autonomi:// link as the next page, and Back returns", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"));
      await arrive(bytesOf("# The next page"));

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, OTHER);
      expect(heading()).toBe("The next page");

      await click(button("Back"));

      expect(heading()).toBe("Welcome to Autonomi");
      expect(button("Forward").disabled).toBe(false);
    });

    it("opens an autonomi:// link in a new tab behind this one with Ctrl", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Next page"), { ctrlKey: true });

      expect([tabUrls(), activeTabIndex()]).toStrictEqual([
        [WELCOME, OTHER],
        0,
      ]);
      expect(mockSetUrl).not.toHaveBeenCalled();
      expect(tabLabels()[1]).toBe("Next page");
    });

    it("keeps no href the browser would hand to another app, and opens a link to the network in a new tab on a middle click", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));

      expect(link("Next page").getAttribute("href")).toBe("#");
      expect(article().innerHTML).not.toMatch(/href="\s*(?:autonomi|ant):/i);

      act(() => {
        link("Next page").dispatchEvent(
          new MouseEvent("auxclick", {
            bubbles: true,
            button: 1,
            cancelable: true,
          })
        );
      });
      await settle();

      expect([tabUrls(), activeTabIndex()]).toStrictEqual([
        [WELCOME, OTHER],
        0,
      ]);
      expect(mockSetUrl).not.toHaveBeenCalled();
    });

    it("opens a web link in a tab of the user's browser, never in the OS", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("The web"));

      expect(window.open).toHaveBeenCalledWith(
        "https://example.com/page",
        "_blank",
        "noopener,noreferrer"
      );
      expect(mockOpen).not.toHaveBeenCalled();
      expect(mockSetUrl).not.toHaveBeenCalled();
    });

    it("keeps its online pictures and its web links off under Connections at autonomi, saying why", async () => {
      loadSettings({ connections: "autonomi" });

      try {
        await render(WELCOME);
        await arrive(bytesOf(WELCOME_PAGE));
        await click(link("The web"));

        expect(query("[role=status] p")?.textContent).toBe(INTERNET_OFF_TEXT);
        expect(() => button("Load online images")).toThrow(
          'No button "Load online images"'
        );
        expect(article().querySelector("img")?.hasAttribute("src")).toBe(false);
        expect(window.open).not.toHaveBeenCalled();
        expect(
          getNotices().map(({ text, title }) => [title, text])
        ).toContainEqual(["Autonomi Browser", INTERNET_OFF_TEXT]);
      } finally {
        act(() => resetSettings());
      }
    });

    it("follows no link that leads outside Autonomi, and says why", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Elsewhere"));

      expect(link("Elsewhere").title).toBe(
        "This link leads outside Autonomi: notes/b.md"
      );
      expect(window.open).not.toHaveBeenCalled();
      expect(mockSetUrl).not.toHaveBeenCalled();
    });

    it("scrolls to a heading a #fragment link names", async () => {
      await render(WELCOME);
      await arrive(bytesOf(WELCOME_PAGE));
      await click(link("Up"));

      expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
      expect(
        jest.mocked(Element.prototype.scrollIntoView).mock.contexts[0]
      ).toBe(article().querySelector("h1"));
    });

    it("shows its pictures from the network, apart from online ones", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`# Pictures\n\n![lucky](autonomi://${LUCKY})`));

      expect(mockDownloads[1].file).toBe(LUCKY);
      expect(mockDownloads[1].options.maxBytes).toBe(MAX_FILE_BYTES);

      await arrive(JPEG);

      expect(article().querySelector("img")?.getAttribute("src")).toBe(
        "blob:http://localhost/1"
      );
      expect(query("[role=status] p")).toBeNull();
    });

    it("keeps its pictures from the network when online pictures are allowed", async () => {
      await render(WELCOME);
      await arrive(
        bytesOf(`![a](https://example.com/a.png) ![b](autonomi://${LUCKY})`)
      );
      await arrive(JPEG);
      await click(button("Load online images"));

      expect(
        [...article().querySelectorAll("img")].map((image) =>
          image.getAttribute("src")
        )
      ).toStrictEqual(["https://example.com/a.png", "blob:http://localhost/1"]);
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(2);
    });

    it("downloads its pictures three at a time", async () => {
      const pictures = [LUCKY, LEGO, OTHER, WELCOME.replace("5", "6")];

      await render(WELCOME);
      await arrive(
        bytesOf(
          pictures.map((address) => `![x](autonomi://${address})`).join(" ")
        )
      );

      expect(mockDownloads.slice(1).map(({ file }) => file)).toStrictEqual(
        pictures.slice(0, 3)
      );

      await arrive(JPEG);

      expect(mockDownloads.at(-1)?.file).toBe(pictures[3]);
    });

    it("shows its SVG pictures from data: URLs of their bytes, never from object URLs", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`# Drawings\n\n![drawing](autonomi://${LUCKY})`));
      await arrive(SVG);

      const src = article().querySelector("img")?.getAttribute("src") ?? "";

      expect(src).toMatch(SVG_DATA_URL);
      expect(
        Buffer.from(src.replace(SVG_DATA_URL, ""), "base64")
      ).toStrictEqual(Buffer.from(SVG));
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it("says why a picture from the network is not shown", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`![a](autonomi://${LUCKY})`));
      await arrive(PDF);

      expect(article().querySelector("img")?.title).toBe(
        "Not a picture: a PDF document."
      );
      expect(article().querySelector("img")?.hasAttribute("src")).toBe(false);
    });
  });

  describe("other files", () => {
    it("shows a picture", async () => {
      await render(LUCKY);
      await arrive(JPEG);

      const blob = jest.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;

      expect(query(".picture img")?.getAttribute("src")).toBe(
        "blob:http://localhost/1"
      );
      expect(blob.type).toBe("image/jpeg");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        "711c7e20…0bb7078a.jpg"
      );
    });

    it("shows an SVG from a data: URL of its bytes, never from an object URL", async () => {
      await render(LUCKY);
      await arrive(SVG);

      const src = query(".picture img")?.getAttribute("src") ?? "";

      expect(src).toMatch(SVG_DATA_URL);
      expect(
        Buffer.from(src.replace(SVG_DATA_URL, ""), "base64")
      ).toStrictEqual(Buffer.from(SVG));
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        "711c7e20…0bb7078a.svg"
      );

      await typeAddress(WELCOME);
      await arrive(bytesOf("# Hello"));

      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    });

    it("names a PDF and offers to save it to Downloads", async () => {
      await render(OTHER);
      await arrive(PDF);

      expect(heading()).toBe("A PDF document");
      expect(query("section")?.textContent).toContain(
        `autonomi://${OTHER} · ${getFormattedSize(PDF.length)}`
      );

      await click(button("Save to Downloads"));

      expect(mockCreatePath).toHaveBeenCalledWith(
        `${OTHER}.pdf`,
        DOWNLOADS_FOLDER,
        Buffer.from(PDF)
      );
      expect(query("section [role=status]")?.textContent).toBe(
        `Saved to Downloads as ${OTHER}.pdf.`
      );
    });

    it("keeps where a public file came from once it is saved, as a download into an app's folder does: the PDF viewer's Copy share link has its address", async () => {
      const saved = `${DOWNLOADS_FOLDER}/${OTHER}.pdf`;

      await render(OTHER);
      await arrive(PDF);
      mockOsFiles.set(saved, PDF);
      await click(button("Save to Downloads"));
      await settle();

      const record = syncRecordOf(saved);

      resetSyncRecords();

      expect(record).toMatchObject({
        address: OTHER,
        name: `${OTHER}.pdf`,
        path: saved,
        size: PDF.length,
      });
    });

    it("opens the Downloads folder once a file is saved there", async () => {
      await render(OTHER);
      await arrive(PDF);
      await click(button("Save to Downloads"));
      await click(button("Open Downloads"));

      expect(mockUpdateFolder).toHaveBeenCalledWith(
        DOWNLOADS_FOLDER,
        `${OTHER}.pdf`
      );
      expect(mockOpen).toHaveBeenCalledWith("FileExplorer", {
        url: DOWNLOADS_FOLDER,
      });
    });

    it("says when a file could not be saved", async () => {
      mockCreatePath.mockResolvedValueOnce("");
      await render(OTHER);
      await arrive(PDF);
      await click(button("Save to Downloads"));

      expect(alertText()).toBe("The file could not be saved to Downloads.");
    });

    it("offers a video only the Video Player plays to it, and to save", async () => {
      await render(OTHER);
      await arrive(AVI);

      expect(heading()).toBe("An AVI video");
      expect(query("section")?.textContent).toContain(DECODER_TEXT);

      await click(button("Open in the Video Player"));

      expect(mockOpen).toHaveBeenCalledWith("VideoPlayer", {
        autonomiAddress: OTHER,
      });

      await click(button("Save to Downloads"));

      expect(mockCreatePath).toHaveBeenCalledWith(
        `${OTHER}.avi`,
        DOWNLOADS_FOLDER,
        Buffer.from(AVI)
      );
    });
  });

  describe("an AutoTube catalog", () => {
    const CATALOG = JSON.stringify({
      title: "Lisbon trip",
      version: 1,
      videos: [{ source: { address: LUCKY }, title: "Tram 28" }],
    });
    const KEPT = `/Users/Public/Videos/AutoTube-${OTHER.slice(0, 8)}.json`;
    const SONGS = JSON.stringify({
      title: "Road trip",
      tracks: [{ source: { address: LUCKY }, title: "Three tones" }],
      version: 1,
    });
    const KEPT_SONGS = `/Users/Public/Music/AutoMusic-${OTHER.slice(0, 8)}.json`;

    beforeEach(async () => {
      mockWrites.refused = false;
      setSyncStorage({
        exists: (path) => Promise.resolve(mockOsFiles.has(path)),
        mkdirRecursive: () => Promise.resolve(),
        readFile: (path) => {
          const bytes = mockOsFiles.get(path);

          return bytes
            ? Promise.resolve(Buffer.from(bytes))
            : Promise.reject(new Error(path));
        },
        updateFolder: () => Promise.resolve(),
        writeFile: (path, data) => {
          mockOsFiles.set(path, Buffer.from(data));

          return Promise.resolve(true);
        },
      });
      await loadSyncRecords();
    });

    afterEach(() => {
      resetSyncRecords();
    });

    it("is offered to AutoTube, not shown as a page: kept in Videos as AutoTube-<its address's first 8 characters>.json with its sync record, then opened from there by AutoTube's pack, with no pack store to ask: the OS has no AutoTube of its own", async () => {
      await render(OTHER);
      await arrive(bytesOf(CATALOG));
      await click(button("Open in AutoTube"));

      expect([heading(), query("article") === null]).toStrictEqual([
        CATALOG_HEADING,
        true,
      ]);
      expect(mockOpen.mock.calls).toStrictEqual([
        ["app-autotube", { url: KEPT }],
      ]);
      expect(Buffer.from(mockOsFiles.get(KEPT) ?? [])).toStrictEqual(
        Buffer.from(CATALOG)
      );
      expect(syncRecordOf(KEPT)?.address).toBe(OTHER);
    });

    it("uses the copy kept in Videos before as it is, when it holds the same catalog", async () => {
      mockOsFiles.set(KEPT, Buffer.from(CATALOG));
      await render(OTHER);
      await arrive(bytesOf(CATALOG));
      await click(button("Open in AutoTube"));

      expect(mockOpen.mock.calls).toStrictEqual([
        ["app-autotube", { url: KEPT }],
      ]);
      expect([...mockOsFiles.keys()]).toStrictEqual([KEPT]);
    });

    it("keeps it under a free name when another file has that name in Videos, leaving that one as it was", async () => {
      const other = Buffer.from('{"version":1,"videos":[]}');
      const free = KEPT.replace(/\.json$/, " (1).json");

      mockOsFiles.set(KEPT, other);
      await render(OTHER);
      await arrive(bytesOf(CATALOG));
      await click(button("Open in AutoTube"));

      expect(mockOpen.mock.calls).toStrictEqual([
        ["app-autotube", { url: free }],
      ]);
      expect(Buffer.from(mockOsFiles.get(KEPT) ?? [])).toStrictEqual(other);
      expect(Buffer.from(mockOsFiles.get(free) ?? [])).toStrictEqual(
        Buffer.from(CATALOG)
      );
    });

    it.each([
      ["of another version", '{"version":2,"videos":[]}'],
      ["with no list of videos", '{"version":1,"videos":{}}'],
      ["of another kind", '{"name":"notes","version":1}'],
      ["a list", "[1, 2, 3]"],
    ])(
      "is not offered for a JSON file %s, shown as a page",
      async (_what, text) => {
        await render(OTHER);
        await arrive(bytesOf(text));

        expect(query("article")).not.toBeNull();
        expect(
          [...panel().querySelectorAll("button")].some(
            ({ textContent }) => textContent === "Open in AutoTube"
          )
        ).toBe(false);
      }
    );

    it("is saved to Downloads as a .json file", async () => {
      await render(OTHER);
      await arrive(bytesOf(CATALOG));
      await click(button("Save to Downloads"));

      expect(mockCreatePath).toHaveBeenCalledWith(
        `${OTHER}.json`,
        DOWNLOADS_FOLDER,
        Buffer.from(CATALOG)
      );
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        `${OTHER.slice(0, 8)}…${OTHER.slice(-8)}.json`
      );
    });

    it("says why when it cannot be kept in Videos, opening nothing", async () => {
      mockWrites.refused = true;
      await render(OTHER);
      await arrive(bytesOf(CATALOG));
      await click(button("Open in AutoTube"));

      expect(alertText()).toBe(CATALOG_NOT_KEPT_TEXT);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("offers an AutoMusic catalog (version 1 with a list of tracks) to AutoMusic: kept in Music as AutoMusic-<its address's first 8 characters>.json, then opened by AutoMusic's pack", async () => {
      await render(OTHER);
      await arrive(bytesOf(SONGS));

      expect(heading()).toBe("An AutoMusic catalog");

      await click(button("Open in AutoMusic"));

      expect(mockOpen.mock.calls).toStrictEqual([
        ["app-automusic", { url: KEPT_SONGS }],
      ]);
      expect(Buffer.from(mockOsFiles.get(KEPT_SONGS) ?? [])).toStrictEqual(
        Buffer.from(SONGS)
      );
      expect(syncRecordOf(KEPT_SONGS)?.address).toBe(OTHER);
    });
  });

  describe("a catalog of the Catalog Crafter's other kinds", () => {
    const POINTER = nthAddress(0xc0);

    const craftedText = (kind: BuiltInKind, title: string): string =>
      serializeCatalog({
        info: KINDS[kind],
        items: [
          {
            extra: {},
            fields: {},
            id: `${KINDS[kind].prefix}-1`,
            source: { address: nthAddress(5) },
            title: "An item",
          },
        ],
        kind,
        rest: {},
        title,
      });

    beforeEach(() => {
      resetFollowedCatalogs();
    });

    afterEach(() => {
      resetFollowedCatalogs();
      resetSyncRecords();
    });

    it("is an address catalog offered to AutoSearch, not shown as a page: nothing is imported before Import into AutoSearch, which imports it by its address into Documents/Catalogs", async () => {
      await render(MORE_ADDRESS);
      await arrive(bytesOf(MORE));

      const shown = [
        heading(),
        fileTexts(),
        query("article") === null,
        mockWriteFile.mock.calls.length,
      ];

      await click(button(IMPORT_INTO_SEARCH_LABEL));

      const importing = fileNote();

      await arrive(bytesOf(MORE));

      expect(shown).toStrictEqual([
        CATALOG_OFFERS.addresses.heading,
        [
          listsText({ count: 1, kind: "addresses", title: "More sites" }),
          CATALOG_OFFERS.addresses.text,
        ],
        true,
        0,
      ]);
      expect(importing).toBe(
        "Downloading the catalog from the Autonomi network…"
      );
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        MORE_ADDRESS,
        MORE_ADDRESS,
      ]);
      expect(fileNote()).toBe(
        "Imported More sites (1 address) into Documents/Catalogs."
      );
      expect(syncRecordOf(`${CATALOGS_FOLDER}/More sites.json`)?.address).toBe(
        MORE_ADDRESS
      );
    });

    it("is, at the copy of the OS's own address catalog on the network, searched already: said so, no Import; Show in AutoSearch when the user hid it", async () => {
      restoreFetch?.();
      serveCatalogs([
        {
          app: "AutonomiBrowser",
          autonomi: MORE_ADDRESS,
          id: "known-addresses",
          kind: "addresses",
          text: STARTER,
          title: "Known addresses",
        },
      ]);
      restoreFetch = installServedFetch();
      await render(MORE_ADDRESS);
      await arrive(bytesOf(MORE));
      await settle();

      const searched = [
        fileNote(),
        () => button(IMPORT_INTO_SEARCH_LABEL),
        () => button(SHOW_IN_SEARCH_LABEL),
      ];

      act(() => hideCatalog(catalogKey("AutonomiBrowser", "known-addresses")));
      await settle();

      const hidden = fileNote();

      await click(button(SHOW_IN_SEARCH_LABEL));

      expect(searched[0]).toBe(builtInSearchText("Known addresses", false));
      expect(searched[1]).toThrow("No button");
      expect(searched[2]).toThrow("No button");
      expect([hidden, fileNote(), hiddenCatalogs().size]).toStrictEqual([
        builtInSearchText("Known addresses", true),
        builtInSearchText("Known addresses", false),
        0,
      ]);
      restoreFetch();
      restoreFetch = undefined;
    });

    it("is an address catalog at a lasting address imported by that address, and followed", async () => {
      mockPointers.set(POINTER, leadsTo(MORE_ADDRESS));
      await render(POINTER);
      await arrive(bytesOf(MORE));
      await click(button(IMPORT_INTO_SEARCH_LABEL));
      await arrive(bytesOf(MORE));

      expect(fileNote()).toBe(
        "Imported More sites (1 address) into Documents/Catalogs. Its lasting address is followed: newer versions come by themselves."
      );
      expect(
        followedCatalogs().map(({ path, pointer: at }) => [path, at])
      ).toStrictEqual([[`${CATALOGS_FOLDER}/More sites.json`, POINTER]]);
    });

    it.each([
      [
        "documents",
        "Open in PDF",
        "PDF",
        { libraryCatalog: { address: OTHER, title: "Papers" } },
      ],
      [
        "games",
        "Open in Emulator",
        "Emulator",
        { libraryCatalog: { address: OTHER, title: "Papers" } },
      ],
      [
        "programs",
        "Open in BoxedWine",
        "BoxedWine",
        { libraryCatalog: { address: OTHER, title: "Papers" } },
      ],
      [
        "systems",
        "Open in Virtual x86",
        "V86",
        { libraryCatalog: { address: OTHER, title: "Papers" } },
      ],
      [
        "apps",
        "Open in App Store",
        "AppStore",
        { appStore: { catalogAddress: OTHER } },
      ],
    ] as [OfferedKind, string, string, unknown][])(
      "is a %s catalog opened by %s as a link to its app opens it, by its address and title, nothing kept here",
      async (kind, label, pid, args) => {
        await render(OTHER);
        await arrive(bytesOf(craftedText(kind, "Papers")));

        const shown = [heading(), fileTexts()];

        await click(button(label));

        expect(shown).toStrictEqual([
          CATALOG_OFFERS[kind].heading,
          [
            listsText({ count: 1, kind, title: "Papers" }),
            CATALOG_OFFERS[kind].text,
          ],
        ]);
        expect(mockOpen.mock.calls).toStrictEqual([[pid, args]]);
        expect(mockWriteFile).not.toHaveBeenCalled();
      }
    );

    it("is a catalog at a lasting address opened in its app by that address, so that the app can follow it", async () => {
      mockPointers.set(POINTER, leadsTo(OTHER));
      await render(POINTER);
      await arrive(bytesOf(GAMES));
      await click(button("Open in Emulator"));

      expect(mockOpen.mock.calls).toStrictEqual([
        ["Emulator", { libraryCatalog: { address: POINTER, title: "Games" } }],
      ]);
    });

    it("is a Flash catalog opened in the Flash Player's pack, which hears it as its launch's link, once the registry has made its first pass", async () => {
      Object.assign(processDirectory, {
        "app-ruffle": { opensAutonomiAddress: true },
      });
      markAppsRegistered();

      try {
        await render(OTHER);
        await arrive(bytesOf(craftedText("flash", "Classics")));
        await click(button("Open in Flash Player"));

        expect(mockOpen.mock.calls).toStrictEqual([
          ["app-ruffle", { link: { playlist: OTHER, title: "Classics" } }],
        ]);
      } finally {
        delete (processDirectory as Record<string, unknown>)["app-ruffle"];
      }
    });

    it("is saved to Downloads as a .json file", async () => {
      await render(OTHER);
      await arrive(bytesOf(GAMES));
      await click(button("Save to Downloads"));

      expect(mockCreatePath).toHaveBeenCalledWith(
        `${OTHER}.json`,
        DOWNLOADS_FOLDER,
        Buffer.from(GAMES)
      );
    });

    it("is not offered for a catalog of plain files, which no app of the OS's opens: a JSON file, for DBViewer as before", async () => {
      await render(OTHER);
      await arrive(bytesOf(craftedText("files", "Odds and ends")));

      expect(
        [
          ...panel().querySelectorAll(
            "section[aria-label=File] .actions button"
          ),
        ].map(({ textContent }) => textContent)
      ).toStrictEqual(["Open in DBViewer", "Save to Downloads"]);
    });
  });

  describe("a database file", () => {
    const SQLITE = new Uint8Array([
      ...bytesOf("SQLite format 3"),
      0,
      ...Array.from({ length: 100 }, () => 1),
    ]);
    const KEPT_DB = `/Users/Public/Documents/Databases/DBViewer-${OTHER.slice(0, 8)}.sqlite`;

    beforeEach(async () => {
      mockWrites.refused = false;
      setSyncStorage({
        exists: (path) => Promise.resolve(mockOsFiles.has(path)),
        mkdirRecursive: () => Promise.resolve(),
        readFile: (path) => {
          const bytes = mockOsFiles.get(path);

          return bytes
            ? Promise.resolve(Buffer.from(bytes))
            : Promise.reject(new Error(path));
        },
        updateFolder: () => Promise.resolve(),
        writeFile: (path, data) => {
          mockOsFiles.set(path, Buffer.from(data));

          return Promise.resolve(true);
        },
      });
      await loadSyncRecords();
    });

    afterEach(() => {
      resetSyncRecords();
    });

    it("is offered to DBViewer: kept in Documents/Databases as DBViewer-<its address's first 8 characters>.sqlite with its sync record, then opened by DBViewer's pack, told its address", async () => {
      await render(OTHER);
      await arrive(SQLITE);

      expect(heading()).toBe("A SQLite database");

      await click(button("Open in DBViewer"));

      expect(mockOpen.mock.calls).toStrictEqual([
        ["app-dbviewer", { autonomiAddress: OTHER, url: KEPT_DB }],
      ]);
      expect(Buffer.from(mockOsFiles.get(KEPT_DB) ?? [])).toStrictEqual(
        Buffer.from(SQLITE)
      );
      expect(syncRecordOf(KEPT_DB)?.address).toBe(OTHER);
    });

    it("tells a CSV table from a page, and offers it to DBViewer too", async () => {
      await render(OTHER);
      await arrive(bytesOf("id,name,city\n1,Ann,Lisbon\n2,Bob,Porto\n"));

      expect(heading()).toBe("A CSV table");
      expect(button("Open in DBViewer")).toBeDefined();
    });
  });

  describe("the size cap", () => {
    it("reads the first bytes of a file over 8 MiB through its stream, to say what it is", async () => {
      await render(LEGO);
      await fail(TOO_LARGE);

      expect(statusText()).toBe("Checking the file at that address…");
      expect(mockStreams[0].file).toBe(LEGO);
      expect(mockReadAutonomiHead).not.toHaveBeenCalled();
    });

    it("refuses anything else over 8 MiB, with its size and no Save, letting its stream go", async () => {
      await render(OTHER);
      await fail(TOO_LARGE);

      const stream = await streamArrives({ head: PDF, size: 12_000_000 });

      expect(heading()).toBe("A PDF document");
      expect(query("section")?.textContent).toContain(
        `It is ${getFormattedSize(12_000_000)}, more than the 8 MB this browser downloads.`
      );
      expect(() => button("Save to Downloads")).toThrow("No button");
      expect(stream.close).toHaveBeenCalledTimes(1);
      expect(stream.play).not.toHaveBeenCalled();
    });

    it("takes a text over 8 MiB that starts with a format's letters for no format", async () => {
      await render(OTHER);
      await fail(TOO_LARGE);

      const stream = await streamArrives({
        head: bytesOf(
          "ID3 tags are how an MP3 file carries its title. ".repeat(100)
        ),
        size: 12_000_000,
      });

      expect(heading()).toBe("A file of a kind this browser does not know");
      expect(() => button("Open in the Video Player")).toThrow("No button");
      expect(stream.close).toHaveBeenCalledTimes(1);
    });

    it("offers a video over 8 MiB that only the Video Player plays to it, with no Save", async () => {
      await render(OTHER);
      await fail(TOO_LARGE);

      const stream = await streamArrives({ head: AVI, size: 300_000_000 });

      await click(button("Open in the Video Player"));

      expect(query("section")?.textContent).toContain(DECODER_TEXT);
      expect(query("section")?.textContent).toContain(
        `It is ${getFormattedSize(300_000_000)}, more than the 8 MB this browser downloads.`
      );
      expect(mockOpen).toHaveBeenCalledWith("VideoPlayer", {
        autonomiAddress: OTHER,
      });
      expect(() => button("Save to Downloads")).toThrow("No button");
      expect(stream.close).toHaveBeenCalledTimes(1);
    });

    it("still refuses it when its stream cannot be opened, reading its first bytes no other way", async () => {
      await render(OTHER);
      await fail(TOO_LARGE);
      act(() =>
        mockStreams[0].reject(
          downloadRefusal("unreachable", "Could not reach the network")
        )
      );
      await settle();

      expect(heading()).toBe("A file of a kind this browser does not know");
      expect(query("section")?.textContent).toContain(
        `${getFormattedSize(54_900_000)}, more than the 8 MB`
      );
      expect(mockReadAutonomiHead).not.toHaveBeenCalled();
    });

    it("reads the first bytes alone where nothing streams, and names the file by them", async () => {
      await render(OTHER);
      await fail(TOO_LARGE);
      await nothingStreams({ head: PDF, size: 12_000_000 });

      expect(mockHeads[0].file).toBe(OTHER);
      expect(heading()).toBe("A PDF document");
      expect(query("section")?.textContent).toContain(
        `It is ${getFormattedSize(12_000_000)}, more than the 8 MB this browser downloads.`
      );
    });

    it("reads the first bytes of a file over 8 GiB alone, as nothing streams one", async () => {
      await render(OTHER);
      await fail(
        downloadRefusal(
          "too-large",
          "The file at that address is larger than 8 MB, too large to download here",
          { size: 9_000_000_000 }
        )
      );

      expect(mockOpenAutonomiStream).not.toHaveBeenCalled();
      expect(mockHeads[0].file).toBe(OTHER);
    });

    it("opens the stream of a file over 1 GB, which streams since SDK 0.1.5", async () => {
      await render(OTHER);
      await fail(
        downloadRefusal(
          "too-large",
          "The file at that address is larger than 8 MB, too large to download here",
          { size: 2_000_000_000 }
        )
      );

      expect(mockStreams.map(({ file }) => file)).toStrictEqual([OTHER]);
      expect(mockReadAutonomiHead).not.toHaveBeenCalled();
    });

    it("stops opening its stream on Stop", async () => {
      await render(LEGO);
      await fail(TOO_LARGE);
      await click(button("Stop"));

      expect(mockStreams[0].options.signal?.aborted).toBe(true);
      expect(heading()).toBe("Stopped");
    });
  });

  describe("sound and video", () => {
    it("streams a video over 8 MiB in the window from the stream its first bytes came through, titled by its short name, with nothing else on the page", async () => {
      await openLargeVideo();

      const stream = await streamArrives();
      const video = query("video");

      expect(stream.play).toHaveBeenCalledWith(sniffMedia(MP4));
      expect(video?.getAttribute("src")).toBe(STREAM_SRC);
      expect(
        ["controls", "autoplay", "playsinline"].map((name) =>
          video?.hasAttribute(name)
        )
      ).toStrictEqual([true, true, true]);
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        "41852ea4…fc34645c.mp4"
      );
      expect(query(".media")?.children).toHaveLength(1);
    });

    it("reads its first bytes once, through its stream: no read of their own, no second open, and never the whole file", async () => {
      await openLargeVideo();
      await streamArrives();
      firstFrame();
      await settle();

      expect(mockReadAutonomiHead).not.toHaveBeenCalled();
      expect(mockOpenAutonomiVideo).not.toHaveBeenCalled();
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(1);
      expect(mockDownloads[0].options.maxBytes).toBe(MAX_FILE_BYTES);
    });

    it("says it is checking the file while its stream opens, with Stop", async () => {
      await openLargeVideo();

      expect(statusText()).toBe("Checking the file at that address…");
      expect(button("Stop")).toBeInstanceOf(HTMLButtonElement);
    });

    it("says the video starts until it shows a first frame, with Stop, then gives Reload back", async () => {
      await openLargeVideo();
      await streamArrives();

      expect(statusText()).toBe("Starting the video…");
      expect(button("Stop")).toBeInstanceOf(HTMLButtonElement);

      firstFrame();
      await settle();

      expect(statusText()).toBeUndefined();
      expect(button("Reload")).toBeInstanceOf(HTMLButtonElement);
    });

    it("plays sound over 8 MiB in a bar, its name above it", async () => {
      await openLargeVideo();
      await streamArrives({
        head: MP3,
        video: streamVideo({
          mime: "audio/mpeg",
          name: "41852ea4…fc34645c.mp3",
        }),
      });

      expect(query("audio")?.getAttribute("src")).toBe(STREAM_SRC);
      expect(query("audio")?.hasAttribute("controls")).toBe(true);
      expect(query(".media p")?.textContent).toBe("41852ea4…fc34645c.mp3");
      expect(query("video")).toBeNull();
      expect(statusText()).toBe("Starting the sound…");
    });

    it("plays a video of up to 8 MiB from the bytes it downloaded, asking the network nothing more", async () => {
      await render(OTHER);
      await arrive(MP4);

      const blob = jest.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;

      expect(query("video")?.getAttribute("src")).toBe(
        "blob:http://localhost/1"
      );
      expect(blob.type).toBe("video/mp4");
      expect(mockOpenAutonomiStream).not.toHaveBeenCalled();
      expect(mockOpenAutonomiVideo).not.toHaveBeenCalled();
      expect(statusText()).toBe("Starting the video…");
    });

    it("plays sound of up to 8 MiB from its bytes in a bar, titled by its short name", async () => {
      await render(OTHER);
      await arrive(MP3);

      expect(query("audio")?.getAttribute("src")).toBe(
        "blob:http://localhost/1"
      );
      expect(query(".media p")?.textContent).toBe("08e07281…4b410183.mp3");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        "08e07281…4b410183.mp3"
      );
    });

    it("lets go of what it played from its bytes when the page changes", async () => {
      await render(OTHER);
      await arrive(MP4);
      firstFrame();
      await click(button("Home"));

      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:http://localhost/1"
      );
      expect(query("video")).toBeNull();
    });

    it("stops a video that is starting on Stop, emptying its element before it lets go of the stream", async () => {
      const video = streamVideo();

      await openLargeVideo();
      await streamArrives({ video });
      await click(button("Stop"));

      expect(mockStreams[0].options.signal?.aborted).toBe(true);
      expect(video.close).toHaveBeenCalledTimes(1);
      expect(closedWhilePlaying).toStrictEqual([undefined]);
      expect(heading()).toBe("Stopped");
    });

    it("lets go of a stream that comes as Stop is pressed, and plays none", async () => {
      const video = streamVideo();

      await openLargeVideo();
      act(() => {
        mockStreams[0].resolve(fakeStream({ video }));
        button("Stop").click();
      });
      await settle();

      expect(video.close).toHaveBeenCalledTimes(1);
      expect(query("video")).toBeNull();
      expect(heading()).toBe("Stopped");
    });

    it("lets go of sound or video downloaded whole as Stop is pressed, and plays none", async () => {
      await render(OTHER);
      act(() => {
        mockDownloads[0].resolve(MP4);
        button("Stop").click();
      });
      await settle();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:http://localhost/1"
      );
      expect(query("video")).toBeNull();
      expect(heading()).toBe("Stopped");
    });

    it("lets go of a stream that comes after the page moved on, unplayed", async () => {
      const arriving = Promise.withResolvers<
        AutonomiMedia.AutonomiStream | undefined
      >();
      const stream = fakeStream();

      mockOpenAutonomiStream.mockReturnValueOnce(arriving.promise);
      await openLargeVideo();
      await click(button("Home"));
      await act(async () => {
        arriving.resolve(stream);
        await arriving.promise;
      });
      await settle();

      expect(stream.close).toHaveBeenCalledTimes(1);
      expect(stream.play).not.toHaveBeenCalled();
      expect(heading()).toBe(SEARCH_TITLE);
    });

    it.each([
      ["Home", async () => click(button("Home"))],
      ["an address typed", async () => typeAddress(WELCOME)],
      ["Reload", async () => click(button("Reload"))],
    ])(
      "lets go of the video at once on %s, emptying its element first",
      async (_label, leave) => {
        const video = streamVideo();

        await openLargeVideo();
        await streamArrives({ video });
        firstFrame();
        await settle();
        await leave();

        expect(video.close).toHaveBeenCalledTimes(1);
        expect(closedWhilePlaying).toStrictEqual([undefined]);
        expect(query("video")).toBeNull();
      }
    );

    it("plays a video a page links to, and lets go of it on Back", async () => {
      const video = streamVideo();

      await render(WELCOME);
      await arrive(bytesOf(`# Films\n\n[The LEGO video](autonomi://${LEGO})`));
      await click(link("The LEGO video"));
      await fail(TOO_LARGE);
      await streamArrives({ video });

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, LEGO);
      expect(query("video")?.getAttribute("src")).toBe(STREAM_SRC);

      await click(button("Back"));

      expect(video.close).toHaveBeenCalledTimes(1);
      expect([
        heading(),
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual(["Films", 2]);
    });

    it("lets go of the video when the window closes, emptying its element first", async () => {
      const video = streamVideo();

      await openLargeVideo();
      await streamArrives({ video });
      firstFrame();
      act(() => mockSetProcess({ closing: true }));
      await settle();

      expect(video.close).toHaveBeenCalledTimes(1);
      expect(closedWhilePlaying).toStrictEqual([undefined]);
    });

    it("stops opening a stream when the window closes", async () => {
      await openLargeVideo();
      act(() => mockSetProcess({ closing: true }));
      await settle();

      expect(mockStreams[0].options.signal?.aborted).toBe(true);
    });

    it("lets go of the video when the window goes, after its element is emptied", async () => {
      const video = streamVideo();

      await openLargeVideo();
      await streamArrives({ video });

      const element = mediaElement();
      const unload = jest.mocked(HTMLMediaElement.prototype.load);

      act(() => root.unmount());
      await settle();

      expect(video.close).toHaveBeenCalledTimes(1);
      expect(element.hasAttribute("src")).toBe(false);
      expect(unload.mock.contexts).toContain(element);
      expect(Math.max(...unload.mock.invocationCallOrder)).toBeLessThan(
        video.close.mock.invocationCallOrder[0]
      );

      root = createRoot(document.createElement("div"));
    });

    it("says why a stream stopped, lets go of it, and opens it again on Reload", async () => {
      const video = streamVideo();

      await openLargeVideo();
      await streamArrives({ video });
      firstFrame();
      await mediaError(2);

      expect(heading()).toBe("This file could not be played");
      expect(query("section")?.textContent).toContain(
        "The video stopped: the Autonomi network did not send the next part in time."
      );
      expect(video.close).toHaveBeenCalledTimes(1);
      expect(addressInput().value).toBe(LEGO);

      await click(button("Reload"));
      await fail(TOO_LARGE);

      expect(mockStreams.map(({ file }) => file)).toStrictEqual([LEGO, LEGO]);
    });

    it("says when the browser cannot play what it streams", async () => {
      await openLargeVideo();
      await streamArrives();
      await mediaError(3);

      expect(heading()).toBe("This file could not be played");
      expect(query("section")?.textContent).toContain(
        "This browser cannot play the video at that address."
      );
      expect(statusText()).toBeUndefined();
    });

    it("leaves a video the browser will not start by itself paused, its controls showing", async () => {
      mockPlay.mockRejectedValueOnce(
        Object.assign(new Error("play() needs a click"), {
          name: "NotAllowedError",
        })
      );
      await openLargeVideo();
      await streamArrives();

      expect(mockPlay).toHaveBeenCalledTimes(1);
      expect(query("video")?.hasAttribute("controls")).toBe(true);
      expect(statusText()).toBeUndefined();
      expect(heading()).toBeUndefined();
    });

    describe("where nothing streams it", () => {
      it("reads its first bytes alone, and has openAutonomiVideo download it whole", async () => {
        await openLargeVideo();
        await nothingStreams();
        await videoOpens(
          streamVideo({ src: "blob:http://localhost/9", streamed: false })
        );

        expect(mockHeads[0].file).toBe(LEGO);
        expect(mockOpens[0].file).toBe(LEGO);
        expect(query("video")?.getAttribute("src")).toBe(
          "blob:http://localhost/9"
        );
      });

      it.each([
        ["a video", MP4],
        ["sound", MP3],
      ])(
        "hands that open the format its first bytes gave for %s, so they are not read again",
        async (_label, head) => {
          await openLargeVideo();
          await nothingStreams({ head });

          expect(mockOpens[0].options.format).toStrictEqual(sniffMedia(head));
        }
      );

      it.each([
        [{ kind: "video", phase: "starting" }, "Starting the video…"],
        [{ kind: "audio", phase: "starting" }, "Starting the sound…"],
        [
          { kind: "video", loaded: 1024, phase: "downloading", total: 4096 },
          `Downloading the video from the Autonomi network: ${getFormattedSize(1024)} of ${getFormattedSize(4096)}`,
        ],
      ] as [AutonomiMedia.AutonomiVideoProgress, string][])(
        "says what that open is at: %j",
        async (progress, text) => {
          await openLargeVideo();
          await nothingStreams();
          act(() => mockOpens[0].options.onProgress?.(progress));

          expect(statusText()).toBe(text);
          expect(button("Stop")).toBeInstanceOf(HTMLButtonElement);
        }
      );

      it.each([
        [
          "too large to play here",
          Object.assign(
            new Error(
              "The video at that address is larger than 8 GB, too large to play here"
            ),
            { name: "AutonomiVideoError" }
          ),
          "The video at that address is larger than 8 GB, too large to play here.",
        ],
        [
          "the network out of reach",
          downloadRefusal(
            "unreachable",
            "Could not reach the Autonomi network"
          ),
          "Could not reach the Autonomi network.",
        ],
        [
          "an open the network client cancelled",
          Object.assign(new Error("The Autonomi client was closed"), {
            name: "AbortError",
          }),
          "Opening the video was cancelled.",
        ],
      ])("says why that open failed: %s", async (_label, error, text) => {
        await openLargeVideo();
        await nothingStreams();
        act(() => mockOpens[0].reject(error));
        await settle();

        expect(heading()).toBe("This file could not be opened");
        expect(query("section p")?.textContent).toBe(text);
        expect(query("section")?.textContent).toContain(`autonomi://${LEGO}`);
      });
    });
  });

  it("says so when its Markdown viewer cannot be loaded", async () => {
    mockLoadFiles.mockRejectedValueOnce(new Error("offline"));
    await render(WELCOME);

    expect(heading()).toBe("This page could not be shown");
    expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
  });

  describe("an Autonomi file of the OS (a .ant file)", () => {
    it("opens the file its one public entry stands for, by its address", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 8000, OTHER))
      );
      await render(PHOTO_ANT);

      expect(mockReadFile).toHaveBeenCalledWith(PHOTO_ANT);
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([OTHER]);

      await arrive(JPEG);

      expect(query(".picture img")?.getAttribute("src")).toBe(
        "blob:http://localhost/1"
      );
    });

    it("shows it under its own name, with its address in the bar", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 8000, OTHER))
      );
      await render(PHOTO_ANT);
      await arrive(JPEG);

      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("holiday.jpg");
      expect(addressInput().value).toBe(OTHER);
    });

    it("reads the bytes ant-client writes for a public entry alone", async () => {
      mockOsFiles.set("/Users/Public/Documents/a.ant", PUBLIC_ONLY);
      await render("/Users/Public/Documents/a.ant");

      expect(mockDownloads[0].file).toBe("11".repeat(32));

      await arrive(bytesOf("# A"));

      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("a");
    });

    it("names the file by the Autonomi file's own name when its entry has none", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest({ entries: [publicEntry(OTHER)] })
      );
      await render(PHOTO_ANT);
      await arrive(JPEG);

      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("holiday.jpg");
    });

    it("lists the files of an Autonomi file of several, asking nothing of the network", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest({
          entries: [
            { ...publicEntry(OTHER, "a.jpg"), size: 2048 },
            publicEntry(WELCOME, "b.md"),
          ],
        })
      );
      await render(PHOTO_ANT);

      expect(heading()).toBe("holiday.jpg");
      expect(query(".manifest > p")?.textContent).toBe(
        "This Autonomi file lists 2 files."
      );
      expect(manifestRows()).toStrictEqual([
        `a.jpg${getFormattedSize(2048)}autonomi://${OTHER}`,
        `b.mdautonomi://${WELCOME}`,
      ]);
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("holiday.jpg");
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("follows a listed public file's link, in a new tab with Ctrl", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest({
          entries: [publicEntry(OTHER, "a.jpg"), publicEntry(WELCOME, "b.md")],
        })
      );
      await render(PHOTO_ANT);
      await click(button("b.md"), { ctrlKey: true });

      expect([tabUrls().at(-1), activeTabIndex()]).toStrictEqual([WELCOME, 0]);

      await click(button("a.jpg"));

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, OTHER);
    });

    it("lists the golden fixture: its name, its private file marked, its public one a link", async () => {
      mockOsFiles.set(PHOTO_ANT, Buffer.from(GOLDEN_HEX, "hex"));
      await render(PHOTO_ANT);

      expect(heading()).toBe("r");
      expect(manifestRows()).toStrictEqual([
        `${UNNAMED_PRIVATE_TEXT}${PRIVATE_ENTRY_TEXT}`,
        `a${getFormattedSize(5)}autonomi://${"11".repeat(32)}`,
      ]);
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("r");
    });

    it("opens the file its one private entry stands for, by its DataMap, and says in the bar that it is a private file", async () => {
      const dataMap = {
        chunks: new Uint8Array(68).fill(7),
        kind: "embedded" as const,
      };

      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest({
          entries: [{ path: "holiday.jpg", size: 8000, source: dataMap }],
        })
      );
      await render(PHOTO_ANT);

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        { dataMap: encodeDataMap(dataMap) },
      ]);

      await arrive(JPEG);

      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("holiday.jpg");
      expect(addressInput().value).toBe(privateFileText("holiday.jpg"));
      expect(document.body.textContent).not.toContain(
        Buffer.from(encodeDataMap(dataMap)).toString("base64")
      );
    });

    it("opens the private file a link carries, by its DataMap, named by it, the bar showing no key", async () => {
      const dataMap = {
        chunks: new Uint8Array(68).fill(9),
        kind: "embedded" as const,
      };
      const privateLink = manifestLinkOf(
        encodeManifest({
          entries: [{ path: "holiday.jpg", size: 8000, source: dataMap }],
        })
      );

      await render(privateLink);

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        { dataMap: encodeDataMap(dataMap) },
      ]);

      await arrive(JPEG);

      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("holiday.jpg");
      expect(addressInput().value).toBe(privateFileText("holiday.jpg"));
    });

    it("opens a private link typed in the bar, as one handed to the window", async () => {
      const dataMap = {
        chunks: new Uint8Array(68).fill(5),
        kind: "embedded" as const,
      };

      await render(OTHER);
      await typeAddress(
        `  ${manifestLinkOf(
          encodeManifest({
            entries: [{ path: "notes.txt", size: 50, source: dataMap }],
          })
        )}  `
      );

      expect(mockDownloads.at(-1)?.file).toStrictEqual({
        dataMap: encodeDataMap(dataMap),
      });
    });

    it("says a link cut short could not be read, asking nothing of the network", async () => {
      await render("ant://manifest/AQIDB");

      expect(heading()).toBe("This link could not be opened");
      expect(query("section p")?.textContent).toBe(NOT_A_MANIFEST_LINK_TEXT);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("asks first when an app without internet access made it, asking nothing of the network", async () => {
      mockBlockFor.mockResolvedValueOnce({ appName: "Notes" });
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 8000, OTHER))
      );
      await render(PHOTO_ANT);

      expect(mockBlockFor).toHaveBeenCalledWith(PHOTO_ANT);
      expect(heading()).toBe("Made by Notes");
      expect(query("section p")?.textContent).toBe(
        "This Autonomi file was made by Notes. Opening it asks the Autonomi network for the file it names."
      );
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("opens the file of one an app made with Open, for that load only", async () => {
      mockBlockFor
        .mockResolvedValueOnce({ appName: "Notes" })
        .mockResolvedValueOnce({ appName: "Notes" });
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 8000, OTHER))
      );
      await render(PHOTO_ANT);
      await click(button("Open"));
      await arrive(JPEG);

      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([OTHER]);
      expect(query(".picture img")).not.toBeNull();

      await click(button("Reload"));

      expect(heading()).toBe("Made by Notes");
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(1);
    });

    it("says a file that is not one is not a valid Autonomi file", async () => {
      mockOsFiles.set(PHOTO_ANT, bytesOf("not a manifest"));
      await render(PHOTO_ANT);

      expect(heading()).toBe("This file could not be opened");
      expect(query("section p")?.textContent).toBe(NOT_AN_AUTONOMI_FILE_TEXT);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("refuses one over 64 MiB by its size, never reading it", async () => {
      mockOsFiles.set(PHOTO_ANT, PUBLIC_ONLY);
      mockStat.mockResolvedValueOnce({
        isDirectory: () => false,
        mtimeMs: 0,
        size: MAX_MANIFEST_BYTES + 1,
      });
      await render(PHOTO_ANT);

      expect(query("section p")?.textContent).toBe(NOT_AN_AUTONOMI_FILE_TEXT);
      expect(mockReadFile).not.toHaveBeenCalled();
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("says so when the Autonomi file cannot be read", async () => {
      await render(PHOTO_ANT);

      expect(query("section p")?.textContent).toBe(
        UNREADABLE_AUTONOMI_FILE_TEXT
      );
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });
  });

  describe("before its viewer has loaded", () => {
    it("shows the home page once the viewer is there, after a Reload and Home before then", async () => {
      const viewerLoads = holdViewer();

      await render();
      await click(button("Reload"));
      await click(button("Home"));

      expect(heading()).toBeUndefined();

      await viewerLoads();

      expect(heading()).toBe(SEARCH_TITLE);
      expect(mockPrependFileToTitle).toHaveBeenCalledTimes(1);
    });

    it("downloads the address on show once the viewer is there, after a Reload before then", async () => {
      const viewerLoads = holdViewer();

      await render(WELCOME);
      await click(button("Reload"));

      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();

      await viewerLoads();
      await arrive(bytesOf("# Hello"));

      expect(heading()).toBe("Hello");
      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(1);
    });

    it("opens an address entered before then once the viewer is there", async () => {
      const viewerLoads = holdViewer();

      await render(WELCOME);
      await typeAddress(WELCOME);

      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();

      await viewerLoads();
      await arrive(bytesOf("# Hello"));

      expect(heading()).toBe("Hello");
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([WELCOME]);
    });
  });

  it("asks for its viewer again on Reload when it could not be loaded: the same words while it still cannot be, the page once it is", async () => {
    mockLoadFiles.mockRejectedValueOnce(new Error("offline"));
    mockLoadFiles.mockRejectedValueOnce(new Error("offline"));
    await render(WELCOME);

    const asked = mockLoadFiles.mock.calls.length;

    await click(button("Reload"));

    const stillMissing = [
      heading(),
      mockDownloadFromAutonomi.mock.calls.length,
    ];

    await click(button("Reload"));
    await arrive(bytesOf("# Hello"));

    expect(stillMissing).toStrictEqual(["This page could not be shown", 0]);
    expect(mockLoadFiles.mock.calls.length - asked).toBe(2);
    expect(heading()).toBe("Hello");
  });

  describe("letting go", () => {
    it("revokes a picture's object URL as soon as another file is asked for, whose page takes its place", async () => {
      await render(LUCKY);
      await arrive(JPEG);

      expect(URL.revokeObjectURL).not.toHaveBeenCalled();

      await typeAddress(WELCOME);

      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:http://localhost/1"
      );
      expect(query(".picture img")).toBeNull();
    });

    it("revokes a page's pictures from the network, and stops their downloads, when it changes", async () => {
      await render(WELCOME);
      await arrive(
        bytesOf(`![a](autonomi://${LUCKY}) ![b](autonomi://${LEGO})`)
      );
      act(() => mockDownloads[1].resolve(JPEG));
      await settle();
      await click(button("Home"));

      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:http://localhost/1"
      );
      expect(mockDownloads[2].options.signal?.aborted).toBe(true);
    });

    it("revokes them when the window closes", async () => {
      await render(LUCKY);
      await arrive(JPEG);
      act(() => mockSetProcess({ closing: true }));
      await settle();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:http://localhost/1"
      );
    });

    it("stops a download, and revokes what it held, when the window goes", async () => {
      await render(LUCKY);
      await arrive(JPEG);
      await typeAddress(OTHER);
      act(() => root.unmount());
      await settle();

      expect(mockDownloads[1].options.signal?.aborted).toBe(true);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:http://localhost/1"
      );

      root = createRoot(document.createElement("div"));
    });
  });

  describe("its tabs", () => {
    it("opens with one tab, named by its page; + opens a new tab at the home page, on show", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));

      const first = [tabLabels(), activeTabIndex()];

      await click(stripButton(NEW_TAB_LABEL));

      expect(first).toStrictEqual([["Hello"], 0]);
      expect([tabLabels(), activeTabIndex()]).toStrictEqual([
        ["Hello", SEARCH_TITLE],
        1,
      ]);
      expect(heading()).toBe(SEARCH_TITLE);
      expect(document.activeElement).toBe(addressInput());
    });

    it("shows a tab at a click, each keeping its page, and names the window by the one on show", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await openTabAt(OTHER, "# Other");

      const second = [heading(), lastTitle()];

      await pointer(tabs()[0], "pointerdown", 10);
      await pointer(tabs()[0], "pointerup", 10);

      const first = [heading(), lastTitle()];

      await pointer(tabs()[1], "pointerdown", 110);
      await pointer(tabs()[1], "pointerup", 110);

      expect(second).toStrictEqual(["Other", "Other"]);
      expect(first).toStrictEqual(["Hello", "Hello"]);
      expect(heading()).toBe("Other");
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        WELCOME,
        OTHER,
      ]);
    });

    it("closes a tab at its ×, the tab at its right coming to the front, else the left; a middle click closes too; the last closed closes the window", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(stripButton(NEW_TAB_LABEL));
      await click(stripButton(NEW_TAB_LABEL));
      await pointer(tabs()[1], "pointerdown", 110);
      await pointer(tabs()[1], "pointerup", 110);
      await click(stripButton(CLOSE_TAB_LABEL, 1));

      const right = [tabLabels(), activeTabIndex()];

      act(() => {
        tabs()[1].dispatchEvent(
          new MouseEvent("auxclick", {
            bubbles: true,
            button: 1,
            cancelable: true,
          })
        );
      });
      await settle();

      const left = [tabLabels(), activeTabIndex()];

      await click(stripButton(CLOSE_TAB_LABEL));

      expect(right).toStrictEqual([["Hello", SEARCH_TITLE], 1]);
      expect(left).toStrictEqual([["Hello"], 0]);
      expect(mockClose).toHaveBeenCalledWith(PID);
    });

    it("leaves Enter and Space on a tab's × to the button, whose click closes it, and shows a tab at Enter on the tab", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(stripButton(NEW_TAB_LABEL));

      const keys = ["Enter", " "].map((key) => {
        const press = new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          key,
        });

        act(() => {
          stripButton(CLOSE_TAB_LABEL, 0).dispatchEvent(press);
        });

        return press.defaultPrevented;
      });

      act(() => {
        tabs()[0].dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
        );
      });
      await settle();

      expect(keys).toStrictEqual([false, false]);
      expect(activeTabIndex()).toBe(0);
    });

    it("opens a bookmark in a new tab behind this one from its menu, as Ctrl does", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await pressItem(bookmarkMenuItems(0), OPEN_IN_NEW_TAB_LABEL);

      expect([tabUrls(), activeTabIndex()]).toStrictEqual([
        [WELCOME, EXAMPLES[0].address],
        0,
      ]);
      expect(tabLabels()[1]).toBe(EXAMPLES[0].name);
    });

    it("is handed a url by the OS in a new tab at the end, or brings the tab that shows it to the front, telling the OS the url on show", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      act(() => mockSetProcess({ url: OTHER }));
      await settle();
      await arrive(bytesOf("# Other"));

      const handed = [tabLabels(), activeTabIndex()];

      act(() => mockSetProcess({ url: `autonomi://${WELCOME.toUpperCase()}` }));
      await settle();

      expect(handed).toStrictEqual([["Hello", "Other"], 1]);
      expect([tabLabels(), activeTabIndex()]).toStrictEqual([
        ["Hello", "Other"],
        0,
      ]);
      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, WELCOME);
    });

    it("moves a tab along the strip when it is dragged past its neighbours' middles and let go, the tabs sliding aside meanwhile; a short drag is a click", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# One"));
      await openTabAt(OTHER, "# Two");
      await click(stripButton(NEW_TAB_LABEL));
      layoutTabs();
      await pointer(tabs()[0], "pointerdown", 10);
      await pointer(tabs()[0], "pointermove", 13);

      const still = [tabLabels(), tabs()[0].className];

      await pointer(tabs()[0], "pointermove", 160);

      const during = [
        tabLabels(),
        tabs()[0].className,
        tabs()[0].style.transform,
        tabs()[1].style.transform,
        tabs()[2].style.transform,
      ];

      await pointer(tabs()[0], "pointermove", 260);
      await pointer(tabs()[0], "pointerup", 260);

      expect(still).toStrictEqual([["One", "Two", SEARCH_TITLE], ""]);
      expect(during).toStrictEqual([
        ["One", "Two", SEARCH_TITLE],
        "dragging",
        "translateX(150px)",
        "translateX(-100px)",
        "",
      ]);
      expect([
        tabLabels(),
        activeTabIndex(),
        tabs()[2].className,
        tabs()[2].style.transform,
      ]).toStrictEqual([["Two", SEARCH_TITLE, "One"], 1, "", ""]);
    });

    it("has a menu on each tab: New tab, Duplicate tab, Close tab, Close other tabs, Close tabs to the right", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(stripButton(NEW_TAB_LABEL));

      const items = tabMenuItems(0);
      const lastTab = tabMenuItems(1);

      await pressItem(items, DUPLICATE_TAB_LABEL);
      await arrive(bytesOf("# Hello"));

      const duplicated = [tabLabels(), activeTabIndex()];

      await pressItem(tabMenuItems(1), CLOSE_OTHER_TABS_LABEL);

      const alone = tabLabels();

      await click(stripButton(NEW_TAB_LABEL));
      await click(stripButton(NEW_TAB_LABEL));
      await pressItem(tabMenuItems(0), CLOSE_TABS_RIGHT_LABEL);

      expect(items.map(({ label }) => label ?? "·")).toStrictEqual([
        NEW_TAB_LABEL,
        DUPLICATE_TAB_LABEL,
        "·",
        CLOSE_TAB_LABEL,
        CLOSE_OTHER_TABS_LABEL,
        CLOSE_TABS_RIGHT_LABEL,
      ]);
      expect(lastTab.at(-1)?.disabled).toBe(true);
      expect(duplicated).toStrictEqual([["Hello", "Hello", SEARCH_TITLE], 1]);
      expect(alone).toStrictEqual(["Hello"]);
      expect([tabLabels(), activeTabIndex()]).toStrictEqual([["Hello"], 0]);
    });
  });

  describe("a link's name for its file", () => {
    const GZIP = fileOf("1f8b0800000000000003");
    const NAMED: LaunchLink = { address: OTHER, rename: "myfiles.tar.gz" };

    it("names the file by it in the tab, the window and while it comes, takes the link off the process, and saves the file to Downloads under it, recorded as the network's", async () => {
      const saved = `${DOWNLOADS_FOLDER}/myfiles.tar.gz`;

      await render(OTHER, { link: NAMED });

      const coming = [tabLabels(), heading()];

      await arrive(GZIP);
      mockOsFiles.set(saved, GZIP);
      await click(button("Save to Downloads"));
      await settle();

      const record = syncRecordOf(saved);

      resetSyncRecords();

      expect(coming).toStrictEqual([["myfiles.tar.gz"], "myfiles.tar.gz"]);
      expect(mockArgument).toHaveBeenCalledWith(PID, "link", undefined);
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("myfiles.tar.gz");
      expect(mockCreatePath).toHaveBeenCalledWith(
        "myfiles.tar.gz",
        DOWNLOADS_FOLDER,
        Buffer.from(GZIP)
      );
      expect([
        query("section [role=status]")?.textContent,
        record?.address,
      ]).toStrictEqual(["Saved to Downloads as myfiles.tar.gz.", OTHER]);
    });

    it("names that file alone: another address in the same tab is saved under its own", async () => {
      await render(OTHER, { link: NAMED });
      await arrive(GZIP);
      await typeAddress(WELCOME);
      await arrive(PDF);
      await click(button("Save to Downloads"));

      expect(mockCreatePath).toHaveBeenLastCalledWith(
        `${WELCOME}.pdf`,
        DOWNLOADS_FOLDER,
        Buffer.from(PDF)
      );
    });

    it("names nothing with a link to another file than the url's", async () => {
      await render(OTHER, { link: { address: WELCOME, rename: "a.pdf" } });
      await arrive(PDF);
      await click(button("Save to Downloads"));

      expect(mockCreatePath).toHaveBeenLastCalledWith(
        `${OTHER}.pdf`,
        DOWNLOADS_FOLDER,
        Buffer.from(PDF)
      );
    });

    it("names the file of a url handed later by its link: in a new tab, or in the tab that shows it already", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      act(() => mockSetProcess({ link: NAMED, url: OTHER }));
      await settle();
      await arrive(GZIP);

      const added = [tabLabels(), activeTabIndex()];

      act(() =>
        mockSetProcess({
          link: { address: WELCOME, rename: "hello.md" },
          url: WELCOME,
        })
      );
      await settle();

      expect(added).toStrictEqual([["Hello", "myfiles.tar.gz"], 1]);
      expect([
        activeTabIndex(),
        mockPrependFileToTitle.mock.lastCall,
      ]).toStrictEqual([0, ["hello.md"]]);
      expect(mockProcesses[PID].link).toBeUndefined();
    });

    it("passes the name on in Share's link, beside the page's title", async () => {
      await render(OTHER, { link: NAMED });
      await arrive(GZIP);
      await click(button("Share"));

      const [pid, args] = (mockOpen.mock.lastCall ?? []) as [
        string?,
        { shareLink?: { link?: LaunchLink } }?,
      ];

      expect([pid, args?.shareLink?.link]).toStrictEqual([
        SHARE_LINK_PID,
        { address: OTHER, rename: "myfiles.tar.gz", title: "myfiles.tar.gz" },
      ]);
    });

    it("saves a public file of an Autonomi file under the name the Autonomi file gives it", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("report.pdf", PDF.length, OTHER))
      );
      await render(PHOTO_ANT);
      await arrive(PDF);
      await click(button("Save to Downloads"));

      expect(mockCreatePath).toHaveBeenLastCalledWith(
        "report.pdf",
        DOWNLOADS_FOLDER,
        Buffer.from(PDF)
      );
    });
  });

  describe("its bookmarks", () => {
    const EXAMPLE_NAMES = EXAMPLES.map(({ name }) => name);
    const EXAMPLE_ADDRESSES = EXAMPLES.map(({ address }) => address);

    it("bookmarks the page on show with the star, by its address and its title alone, shows it in the strip at once, and removes it again; the star is pressed meanwhile", async () => {
      await render(OTHER);
      await arrive(bytesOf("# Other"));

      const before = [
        star().getAttribute("aria-label"),
        star().getAttribute("aria-pressed"),
        star().disabled,
      ];

      await click(star());

      const added = [
        star().getAttribute("aria-label"),
        star().getAttribute("aria-pressed"),
        bookmarkNames(),
        bookmarkButtons().at(-1)?.querySelectorAll("img").length,
        storedBookmarks(),
      ];

      await click(star());

      expect(before).toStrictEqual(["Bookmark this page", "false", false]);
      expect(added).toStrictEqual([
        "Remove bookmark",
        "true",
        [...EXAMPLE_NAMES, "Other"],
        0,
        {
          bookmarks: [...EXAMPLES, { address: OTHER, name: "Other" }],
          offered: EXAMPLE_ADDRESSES,
        },
      ]);
      expect([
        star().getAttribute("aria-pressed"),
        bookmarkNames(),
      ]).toStrictEqual(["false", EXAMPLE_NAMES]);
    });

    it("has the star pressed on an example's page, and disabled on the home page and on the page of the bookmarks", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));

      const example = [star().getAttribute("aria-pressed"), star().disabled];

      await click(button("Home"));

      const home = [star().getAttribute("aria-pressed"), star().disabled];

      await click(button(BOOKMARKS_TITLE));

      expect(example).toStrictEqual(["true", false]);
      expect(home).toStrictEqual(["false", true]);
      expect([heading(), star().disabled]).toStrictEqual([
        BOOKMARKS_TITLE,
        true,
      ]);
    });

    it("bookmarks an example starred again after it was removed as the OS offers it: its own name, description and icon", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await pressItem(bookmarkMenuItems(0), REMOVE_BOOKMARK_LABEL);
      await click(star());

      expect(storedBookmarks()).toStrictEqual({
        bookmarks: [...EXAMPLES.slice(1), EXAMPLES[0]],
        offered: EXAMPLE_ADDRESSES,
      });
      expect(bookmarkButtons().at(-1)?.textContent).toBe(EXAMPLES[0].name);
    });

    it("bookmarks nothing from a page that says the file could not be opened, and still removes a bookmark from one", async () => {
      const notFound = downloadRefusal(
        "not-found",
        "Not found on the Autonomi network"
      );

      await render(OTHER);
      await fail(notFound);

      const other = [heading(), star().disabled];

      await typeAddress(WELCOME);
      await fail(notFound);

      const example = [star().getAttribute("aria-pressed"), star().disabled];

      await click(star());

      expect(other).toStrictEqual(["This file could not be opened", true]);
      expect(example).toStrictEqual(["true", false]);
      expect([star().disabled, bookmarkNames()]).toStrictEqual([
        true,
        EXAMPLE_NAMES.slice(1),
      ]);
    });

    it("shows as many bookmarks as fit in the strip, the others behind a » button at its end, whose menu opens them", async () => {
      layOutStrip(300);
      await render();

      const more = button(MORE_BOOKMARKS_LABEL);
      const behind = bookmarkButtons()
        .filter((element) => element.getAttribute("aria-hidden") === "true")
        .map((element) => element.textContent);

      await click(more);

      const items = mockContextMenu.mock.lastCall?.[0]() ?? [];

      await pressItem(items, EXAMPLES[3].name);
      await pressItem(bookmarkMenuItems(0), REMOVE_BOOKMARK_LABEL);
      await pressItem(bookmarkMenuItems(0), REMOVE_BOOKMARK_LABEL);

      expect([more.title, behind]).toStrictEqual([
        MORE_BOOKMARKS_TITLE,
        EXAMPLE_NAMES.slice(2),
      ]);
      expect(items.map(({ icon, label }) => [label, icon])).toStrictEqual(
        EXAMPLES.slice(2).map(({ icon, name }) => [name, icon])
      );
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        EXAMPLES[3].address,
      ]);
      expect(
        panel().querySelectorAll("nav[aria-label=Bookmarks] .more")
      ).toHaveLength(0);
    });

    it("names a bookmark by its file name for an Autonomi file's page, and by its short address for a page without a heading", async () => {
      mockOsFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 8000, OTHER))
      );
      await render(PHOTO_ANT);
      await arrive(JPEG);
      await click(star());
      await openTabAt(nthAddress(7), "Plain words, no heading.");
      await click(star());

      expect(storedBookmarks()).toMatchObject({
        bookmarks: [
          ...EXAMPLES,
          { address: OTHER, name: "holiday.jpg" },
          { address: nthAddress(7), name: shortAddress(nthAddress(7)) },
        ],
      });
    });

    it("shows a new bookmark in the strip of every tab at once, and keeps the list when the window opens again", async () => {
      await render(OTHER);
      await arrive(bytesOf("# Other"));
      await click(stripButton(NEW_TAB_LABEL));
      await pointer(tabs()[0], "pointerdown", 10);
      await pointer(tabs()[0], "pointerup", 10);
      await click(star());

      const strips = [...container.querySelectorAll("[role=tabpanel]")].map(
        (tab) =>
          [...tab.querySelectorAll("nav[aria-label=Bookmarks] button")].map(
            (element) => element.textContent
          )
      );

      await reopen();

      expect(strips).toStrictEqual([
        [...EXAMPLE_NAMES, "Other"],
        [...EXAMPLE_NAMES, "Other"],
      ]);
      expect(bookmarkNames()).toStrictEqual([...EXAMPLE_NAMES, "Other"]);
    });

    it("removes a bookmark from the strip's menu; an example removed stays removed when the window opens again", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));
      await pressItem(bookmarkMenuItems(0), REMOVE_BOOKMARK_LABEL);

      const removed = [bookmarkNames(), star().getAttribute("aria-pressed")];

      await reopen();

      expect(removed).toStrictEqual([EXAMPLE_NAMES.slice(1), "false"]);
      expect(bookmarkNames()).toStrictEqual(EXAMPLE_NAMES.slice(1));
    });

    it("has a page of them, from the Bookmarks button: each by its name, its description and its short address, the whole as its tooltip; Open opens one here, or in a new tab behind with Ctrl or a middle click; Back comes back to the page", async () => {
      await render();
      await click(button(BOOKMARKS_TITLE));

      const page = [
        heading(),
        tabLabels(),
        lastTitle(),
        addressInput().value,
        bookmarksPageText(),
        bookmarkRows(),
        rowAddresses(),
      ];

      await click(rowButton(1, OPEN_LABEL), { ctrlKey: true });
      act(() => {
        rowButton(0, OPEN_LABEL).dispatchEvent(
          new MouseEvent("auxclick", {
            bubbles: true,
            button: 1,
            cancelable: true,
          })
        );
      });
      await settle();

      const behind = [tabUrls(), tabLabels(), activeTabIndex()];

      await click(rowButton(2, OPEN_LABEL));

      const opened = [
        mockSetUrl.mock.lastCall,
        mockDownloads.at(-1)?.file,
        mockContextMenu.mock.calls
          .map(([getItems]) => getItems().map(({ label }) => label))
          .findLast((items) => items.includes(BOOKMARKS_TITLE)),
      ];

      await click(button("Back"));

      expect(page).toStrictEqual([
        BOOKMARKS_TITLE,
        [BOOKMARKS_TITLE],
        BOOKMARKS_TITLE,
        "",
        [BOOKMARKS_TEXT],
        rowsOf(EXAMPLES),
        EXAMPLES.map(({ address }) => [
          shortAddress(address),
          autonomiLink(address),
        ]),
      ]);
      expect(behind).toStrictEqual([
        ["", WELCOME, LUCKY],
        [BOOKMARKS_TITLE, EXAMPLES[0].name, EXAMPLES[1].name],
        0,
      ]);
      expect(opened).toStrictEqual([
        [PID, LEGO],
        LEGO,
        [BOOKMARKS_TITLE, SEARCH_TITLE],
      ]);
      expect([heading(), mockSetUrl.mock.lastCall]).toStrictEqual([
        BOOKMARKS_TITLE,
        [PID, BOOKMARKS_URL],
      ]);
    });

    it("removes a bookmark from its page, says so once the list is empty, as the strip does, and brings the examples back with Restore the examples, which is disabled while they are all there", async () => {
      await render();
      await click(button(BOOKMARKS_TITLE));

      const full = button(RESTORE_EXAMPLES_LABEL).disabled;

      await click(rowButton(0, REMOVE_LABEL));

      const one = [
        bookmarkRows(),
        bookmarkNames(),
        button(RESTORE_EXAMPLES_LABEL).disabled,
      ];

      for (let left = EXAMPLES.length - 1; left > 0; left -= 1) {
        // eslint-disable-next-line no-await-in-loop
        await click(rowButton(0, REMOVE_LABEL));
      }

      const empty = [
        bookmarksPageText(),
        bookmarkRows(),
        query("nav[aria-label=Bookmarks] .hint")?.textContent,
        storedBookmarks(),
      ];

      await click(button(RESTORE_EXAMPLES_LABEL));

      expect(full).toBe(true);
      expect(one).toStrictEqual([
        rowsOf(EXAMPLES.slice(1)),
        EXAMPLE_NAMES.slice(1),
        false,
      ]);
      expect(empty).toStrictEqual([
        [NO_BOOKMARKS_TEXT, BOOKMARKS_TEXT],
        [],
        NO_BOOKMARKS_HINT,
        { bookmarks: [], offered: EXAMPLE_ADDRESSES },
      ]);
      expect([
        bookmarkRows(),
        bookmarkNames(),
        button(RESTORE_EXAMPLES_LABEL).disabled,
      ]).toStrictEqual([rowsOf(EXAMPLES), EXAMPLE_NAMES, true]);
    });

    it("follows a change made in another window of the OS, in the strip and on the page", async () => {
      await render();
      await click(button(BOOKMARKS_TITLE));
      window.localStorage.setItem(
        BROWSER_BOOKMARKS_KEY,
        JSON.stringify({
          bookmarks: [{ address: OTHER, name: "Elsewhere" }],
          offered: EXAMPLE_ADDRESSES,
        })
      );
      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", { key: BROWSER_BOOKMARKS_KEY })
        );
      });
      await settle();

      expect([bookmarkNames(), bookmarkRows()]).toStrictEqual([
        ["Elsewhere"],
        ["Elsewhere"],
      ]);
    });
  });

  describe("its Site Maker page", () => {
    const OWN_BOOKMARKS = jest.requireActual<typeof Config>(
      "components/apps/AutonomiBrowser/config"
    ).BUILT_IN_BOOKMARKS;
    const [SITE_MAKER] = OWN_BOOKMARKS;
    const NOTED_PATH = `${WEBSITES_FOLDER}/Noted.md`;

    beforeEach(() => {
      BUILT_IN_BOOKMARKS.push(...OWN_BOOKMARKS);
      mockOsFiles.set(`${WEBSITES_FOLDER}/Site/index.md`, bytesOf("# Home\n"));
    });

    afterEach(() => {
      BUILT_IN_BOOKMARKS.length = 0;
    });

    it("opens from its bookmark, first in the strip: the editor in the tab's page, the bar's box empty, the star disabled, the tab and the window named Site Maker", async () => {
      await render();

      const [first] = bookmarkButtons();
      const strip = [
        first.textContent,
        first.title,
        first.querySelector("img")?.dataset.icon,
      ];

      await click(first);

      expect(strip).toStrictEqual([
        SITE_MAKER_TITLE,
        `${SITE_MAKER_TITLE}\n${BUILT_IN_TEXT}`,
        SITE_MAKER_ICON,
      ]);
      expect([
        editorShown(),
        editorText().includes(WELCOME_TEXT),
        addressInput().value,
        star().disabled,
      ]).toStrictEqual([true, true, "", true]);
      expect([
        tabLabels(),
        lastTitle(),
        mockSetUrl.mock.lastCall,
      ]).toStrictEqual([
        [SITE_MAKER_TITLE],
        SITE_MAKER_TITLE,
        [PID, SITE_MAKER_URL],
      ]);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("opens at the url it had while it was called Page Maker, by its new name in the tab, the window and the history", async () => {
      await render(OLD_SITE_MAKER_URL);

      const opened = [
        editorShown(),
        addressInput().value,
        tabLabels(),
        lastTitle(),
      ];

      await click(button("Home"));

      expect(opened).toStrictEqual([
        true,
        "",
        [SITE_MAKER_TITLE],
        SITE_MAKER_TITLE,
      ]);
      expect([heading(), historyMenu()]).toStrictEqual([
        SEARCH_TITLE,
        [SITE_MAKER_TITLE],
      ]);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("moves a bookmark kept at the url it had before to its own, in place, named, described and drawn as the OS has it now", async () => {
      const examples = EXAMPLES.map(({ address }) => address);

      window.localStorage.setItem(
        BROWSER_BOOKMARKS_KEY,
        JSON.stringify({
          bookmarks: [
            { address: OTHER, name: "Elsewhere" },
            {
              description: "design a Markdown page and publish it on Autonomi",
              icon: "/System/Icons/page_maker.webp",
              name: "Page Maker",
              url: OLD_SITE_MAKER_URL,
            },
          ],
          offered: [OLD_SITE_MAKER_URL, ...examples],
        })
      );
      await render();

      const [, moved] = bookmarkButtons();
      const strip = [
        bookmarkNames(),
        moved.title,
        moved.querySelector("img")?.dataset.icon,
      ];

      await click(moved);

      expect(strip).toStrictEqual([
        ["Elsewhere", SITE_MAKER_TITLE],
        `${SITE_MAKER_TITLE}\n${BUILT_IN_TEXT}`,
        SITE_MAKER_ICON,
      ]);
      expect([editorShown(), mockSetUrl.mock.lastCall]).toStrictEqual([
        true,
        [PID, SITE_MAKER_URL],
      ]);
      expect(storedBookmarks()).toStrictEqual({
        bookmarks: [{ address: OTHER, name: "Elsewhere" }, SITE_MAKER],
        offered: [OLD_SITE_MAKER_URL, ...examples, SITE_MAKER_URL],
      });
    });

    it("opens from AutoSearch's corner link, here or in a new tab behind with Ctrl; Back comes home, the forward menu naming it", async () => {
      await render();
      await click(cornerLink(SITE_MAKER_TITLE), { ctrlKey: true });

      const behind = [tabUrls(), tabLabels(), activeTabIndex()];

      await click(cornerLink(SITE_MAKER_TITLE));

      const here = [editorShown(), mockSetUrl.mock.lastCall];

      await click(button("Back"));

      expect(behind).toStrictEqual([
        ["", ""],
        [SEARCH_TITLE, SITE_MAKER_TITLE],
        0,
      ]);
      expect(here).toStrictEqual([true, [PID, SITE_MAKER_URL]]);
      expect([heading(), historyMenu()]).toStrictEqual([
        SEARCH_TITLE,
        [SITE_MAKER_TITLE],
      ]);
    });

    it("names the tab and the window by the page open in it, cut short", async () => {
      await render(SITE_MAKER_URL);
      await newPage("");

      const fresh = [tabLabels(), lastTitle()];

      await typeTitle("A page of my own");

      const titled = tabLabels();
      const long = "x".repeat(MAX_SITE_MAKER_NAME + 20);

      await typeTitle(long);

      const cut = `${long.slice(0, MAX_SITE_MAKER_NAME - 1)}… · ${SITE_MAKER_TITLE}`;

      expect(fresh).toStrictEqual([
        ["New page · Site Maker"],
        "New page · Site Maker",
      ]);
      expect(titled).toStrictEqual(["A page of my own · Site Maker"]);
      expect([tabLabels(), lastTitle()]).toStrictEqual([[cut], cut]);
    });

    it("asks before its unsaved changes leave the tab: Cancel keeps them, Discard goes on, and Reload starts it again", async () => {
      await render(SITE_MAKER_URL);
      await newPage("Typed");
      await click(button("Home"));

      const asked = [question(), heading()];

      await click(button("Cancel"));

      const kept = [question(), heading(), tabLabels()];

      await click(button("Reload"));

      const reloading = question();

      await click(button("Discard"));

      const reloaded = [editorText().includes(WELCOME_TEXT), tabLabels()];

      await click(button("Home"));

      expect(asked).toStrictEqual([UNSAVED_QUESTION_TEXT("Typed"), "Typed"]);
      expect(kept).toStrictEqual([undefined, "Typed", ["Typed · Site Maker"]]);
      expect([reloading, ...reloaded]).toStrictEqual([
        UNSAVED_QUESTION_TEXT("Typed"),
        true,
        [SITE_MAKER_TITLE],
      ]);
      expect([heading(), question()]).toStrictEqual([SEARCH_TITLE, undefined]);
    });

    it("asks before a bookmark, an address or Back takes its unsaved changes away, and goes there on Discard", async () => {
      await render();
      await click(bookmarkButtons()[0]);
      await newPage("Typed");
      await click(bookmarkButtons()[1]);

      const bookmark = [question(), mockDownloads.length];

      await click(button("Cancel"));
      await typeAddress(OTHER);

      const address = [question(), mockDownloads.length];

      await click(button("Cancel"));
      await click(button("Back"));
      await click(button("Discard"));

      expect(bookmark).toStrictEqual([UNSAVED_QUESTION_TEXT("Typed"), 0]);
      expect(address).toStrictEqual([UNSAVED_QUESTION_TEXT("Typed"), 0]);
      expect([heading(), mockSetUrl.mock.lastCall]).toStrictEqual([
        SEARCH_TITLE,
        [PID, ""],
      ]);
    });

    it("asks before its tab closes, brought to the front; Cancel keeps it, Discard closes it, and the OS is told meanwhile", async () => {
      await render(SITE_MAKER_URL);
      await newPage("Typed");
      await click(stripButton(NEW_TAB_LABEL));

      const told = mockUnsaved.mock.lastCall;

      await click(stripButton(CLOSE_TAB_LABEL, 0));

      const asked = [activeTabIndex(), question()];

      await click(button("Cancel"));

      const kept = [tabLabels(), activeTabIndex()];

      await click(stripButton(CLOSE_TAB_LABEL, 0));
      await click(button("Discard"));

      expect(told).toStrictEqual([PID, { what: "Typed" }]);
      expect(asked).toStrictEqual([0, UNSAVED_QUESTION_TEXT("Typed")]);
      expect(kept).toStrictEqual([["Typed · Site Maker", SEARCH_TITLE], 0]);
      expect([tabLabels(), mockUnsaved.mock.lastCall]).toStrictEqual([
        [SEARCH_TITLE],
        [PID, undefined],
      ]);
    });

    it("closes the window with its last tab once Discard is answered, asking nothing more", async () => {
      await render(SITE_MAKER_URL);
      await newPage("Typed");
      await click(stripButton(CLOSE_TAB_LABEL, 0));

      const asked = [question(), mockClose.mock.calls.length];

      await click(button("Discard"));

      expect(asked).toStrictEqual([UNSAVED_QUESTION_TEXT("Typed"), 0]);
      expect(mockClose).toHaveBeenCalledWith(PID);
    });

    it("holds a page of its own in each tab, kept while another tab is on show", async () => {
      await render(SITE_MAKER_URL);
      await newPage("First");
      await click(bookmarkButtons()[0], { ctrlKey: true });
      await pointer(tabs()[1], "pointerdown", 110);
      await pointer(tabs()[1], "pointerup", 110);

      const second = [activeTabIndex(), editorText().includes(WELCOME_TEXT)];

      await newPage("Second");
      await pointer(tabs()[0], "pointerdown", 10);
      await pointer(tabs()[0], "pointerup", 10);

      expect(second).toStrictEqual([1, true]);
      expect([activeTabIndex(), heading()]).toStrictEqual([0, "First"]);
      expect(tabLabels()).toStrictEqual([
        "First · Site Maker",
        "Second · Site Maker",
      ]);
    });

    it("opens a page it published in a new tab beside its own, shown at once, with Open in the Autonomi Browser", async () => {
      mockOsFiles.set(
        NOTED_PATH,
        bytesOf(
          joinRecord("# Noted\n\nText\n", {
            id: "1".repeat(32),
            lasting: OTHER,
            published: "2026-11-20T10:00:00.000Z",
            versions: [],
          })
        )
      );
      await render(SITE_MAKER_URL);
      await click(stripButton(NEW_TAB_LABEL));
      await pointer(tabs()[0], "pointerdown", 10);
      await pointer(tabs()[0], "pointerup", 10);
      await openListed("Noted");
      await click(button("Open in the Autonomi Browser"));

      expect([tabLabels(), activeTabIndex()]).toStrictEqual([
        ["Noted · Site Maker", "Noted", SEARCH_TITLE],
        1,
      ]);
      expect([addressInput().value, mockDownloads.at(-1)?.file]).toStrictEqual([
        OTHER,
        OTHER,
      ]);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("is refused to a page from the network that links to it, as a link that leads outside Autonomi", async () => {
      await render(OTHER);
      await arrive(bytesOf(`# Other\n\n[Make a page](${SITE_MAKER_URL})`));

      const made = link("Make a page");

      await click(made);

      expect([
        made.hasAttribute("href"),
        made.getAttribute("aria-disabled"),
        made.title,
      ]).toStrictEqual([
        false,
        "true",
        `This link leads outside Autonomi: ${SITE_MAKER_URL}`,
      ]);
      expect([heading(), tabs().length, editorShown()]).toStrictEqual([
        "Other",
        1,
        false,
      ]);
    });

    it("is on the page of the bookmarks, built into the browser: Remove removes it, Restore the examples brings it back first, and Open opens it", async () => {
      await render();
      await click(button(BOOKMARKS_TITLE));

      const row = [
        bookmarkRows()[0],
        [
          ...panel().querySelectorAll(
            "section[aria-label=Bookmarks] li .built-in"
          ),
        ].map((element) => element.textContent),
        rowAddresses().length,
      ];

      await click(rowButton(0, REMOVE_LABEL));

      const removed = [
        bookmarkNames().includes(SITE_MAKER_TITLE),
        button(RESTORE_EXAMPLES_LABEL).disabled,
      ];

      await click(button(RESTORE_EXAMPLES_LABEL));
      await click(rowButton(0, OPEN_LABEL));

      expect(row).toStrictEqual([
        `${SITE_MAKER_TITLE}, ${SITE_MAKER.description}`,
        [BUILT_IN_TEXT],
        EXAMPLES.length,
      ]);
      expect(removed).toStrictEqual([false, false]);
      expect([
        bookmarkNames()[0],
        editorShown(),
        mockSetUrl.mock.lastCall,
      ]).toStrictEqual([SITE_MAKER_TITLE, true, [PID, SITE_MAKER_URL]]);
    });

    it("opens in a new tab behind from its menu in the strip, which removes it too, removed for good", async () => {
      await render();
      await pressItem(bookmarkMenuItems(0), OPEN_IN_NEW_TAB_LABEL);

      const behind = [tabLabels(), activeTabIndex()];

      await pressItem(bookmarkMenuItems(0), REMOVE_BOOKMARK_LABEL);
      await reopen();

      expect(behind).toStrictEqual([[SEARCH_TITLE, SITE_MAKER_TITLE], 0]);
      expect(bookmarkNames()).toStrictEqual(EXAMPLES.map(({ name }) => name));
      expect(storedBookmarks()).toMatchObject({
        offered: [SITE_MAKER_URL, ...EXAMPLES.map(({ address }) => address)],
      });
    });
  });

  describe("the page of the search catalogs", () => {
    beforeEach(() => {
      mockOsFiles.set(SITES_PATH, bytesOf(SITES));
      serveStarter();
    });

    afterEach(() => {
      restoreFetch?.();
      restoreFetch = undefined;
    });

    it("lists the OS's own catalog, with Hide, and the user's, with Edit and Remove, each by its title and its file; how much is searched; the row that imports; Open Catalog Crafter", async () => {
      await render(CATALOGS_URL);

      expect([heading(), tabLabels(), addressInput().value]).toStrictEqual([
        CATALOGS_TITLE,
        [CATALOGS_TITLE],
        "",
      ]);
      expect(catalogRows()).toStrictEqual([
        [
          "Known addresses",
          `known-addresses.json · 2 addresses · ${getFormattedSize(Buffer.byteLength(STARTER))}`,
          WITH_OS_TEXT,
          [`${HIDE_LABEL} Known addresses`],
        ],
        [
          "Sites",
          `Sites.json · ${CATALOGS_FOLDER} · 2 addresses · ${getFormattedSize(Buffer.byteLength(SITES))}`,
          "",
          [`${EDIT_LABEL} Sites`, `${REMOVE_CATALOG_LABEL} Sites`],
        ],
      ]);
      expect([
        query("section.catalogs .count")?.textContent,
        importInput().placeholder,
        button(IMPORT_LABEL).disabled,
      ]).toStrictEqual([searchedText(4, 2), "Autonomi Address", true]);

      await click(button(OPEN_CRAFTER_LABEL));

      expect(mockOpen).toHaveBeenLastCalledWith("CatalogCrafter", undefined);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("hides one of the OS's own, lists it under Hidden catalogs with Show, which brings it back, and AutoSearch searches it no more meanwhile", async () => {
      await render(CATALOGS_URL);
      await click(button(`${HIDE_LABEL} Known addresses`));

      const hidden = [
        catalogNames(),
        query("section.catalogs .count")?.textContent,
        button(`${HIDDEN_CATALOGS_LABEL} (1)`).getAttribute("aria-expanded"),
        JSON.parse(window.localStorage.getItem(HIDDEN_CATALOGS_KEY) ?? "null"),
      ];

      await click(button(`${HIDDEN_CATALOGS_LABEL} (1)`));
      await click(button(`${SHOW_LABEL} Known addresses`));

      expect(hidden).toStrictEqual([
        ["Sites"],
        searchedText(2, 1),
        "false",
        { "AutonomiBrowser:known-addresses": true },
      ]);
      expect(catalogNames()).toStrictEqual(["Known addresses", "Sites"]);
      expect(window.localStorage.getItem(HIDDEN_CATALOGS_KEY)).toBeNull();
    });

    it("opens a catalog in the Catalog Crafter with Edit", async () => {
      await render(CATALOGS_URL);
      await click(button(`${EDIT_LABEL} Sites`));

      expect(mockOpen).toHaveBeenLastCalledWith("CatalogCrafter", {
        url: SITES_PATH,
      });
    });

    it("asks before Remove: Cancel keeps the file; Remove deletes it, tells its folder, says so and lists it no more", async () => {
      await render(CATALOGS_URL);
      await click(button(`${REMOVE_CATALOG_LABEL} Sites`));

      const asked = question();

      await click(questionButton(CANCEL_LABEL));

      const kept = [question(), mockOsFiles.has(SITES_PATH)];

      await click(button(`${REMOVE_CATALOG_LABEL} Sites`));
      await click(questionButton(REMOVE_CATALOG_LABEL));

      expect(asked).toBe(
        removeQuestion("Sites", "Sites.json", CATALOGS_FOLDER)
      );
      expect(kept).toStrictEqual([undefined, true]);
      expect(mockDeletePath).toHaveBeenCalledWith(SITES_PATH);
      expect(mockUpdateFolder).toHaveBeenLastCalledWith(
        CATALOGS_FOLDER,
        undefined,
        "Sites.json"
      );
      expect([
        mockOsFiles.has(SITES_PATH),
        catalogNames(),
        pageStatus(),
      ]).toStrictEqual([false, ["Known addresses"], removedText("Sites")]);
    });

    it("imports a catalog that is a file of the OS with Choose file…, copied into Documents/Catalogs under its name, and refuses one that is no address catalog", async () => {
      mockOsFiles.set(`${WEBSITES}/More sites.json`, bytesOf(MORE));
      mockOsFiles.set(`${WEBSITES}/Games.json`, bytesOf(GAMES));
      mockPickFile.mockResolvedValueOnce([`${WEBSITES}/More sites.json`]);
      await render(CATALOGS_URL);
      await click(button(CHOOSE_FILE_LABEL));

      const imported = [
        mockPickFile.mock.lastCall,
        importNote(),
        mockOsFiles.has(`${CATALOGS_FOLDER}/More sites.json`),
        catalogNames(),
      ];

      mockPickFile.mockResolvedValueOnce([`${WEBSITES}/Games.json`]);
      await click(button(CHOOSE_FILE_LABEL));

      expect(imported).toStrictEqual([
        [
          {
            directory: CATALOGS_FOLDER,
            mode: "open",
            title: IMPORT_FILE_TITLE,
            types: [".json"],
          },
        ],
        "Imported More sites (1 address) into Documents/Catalogs.",
        true,
        ["Known addresses", "More sites", "Sites"],
      ]);
      expect([alertText(), catalogNames()]).toStrictEqual([
        NOT_ADDRESSES_TEXT,
        ["Known addresses", "More sites", "Sites"],
      ]);
    });
  });

  describe("the Share of the page of the search catalogs", () => {
    const POINTER = nthAddress(0xb0);
    const mockWriteText = jest.fn((_text: string) => Promise.resolve());

    beforeEach(() => {
      mockOsFiles.set(SITES_PATH, bytesOf(SITES));
      serveStarter();
      resetFollowedCatalogs();
      mockWriteText.mockReset();
      mockWriteText.mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: mockWriteText },
      });
    });

    afterEach(() => {
      restoreFetch?.();
      restoreFetch = undefined;
      delete (navigator as { clipboard?: unknown }).clipboard;
      resetFollowedCatalogs();
      resetSyncRecords();
    });

    it("is on a catalog imported by its address, and copies the link that opens it in the Autonomi Browser, with its title; not on the OS's own, nor on one only this computer has", async () => {
      await render(CATALOGS_URL);
      await importAt(MORE_ADDRESS);

      const buttons = catalogRows().map((row) => [row[0], row[3]]);

      await click(button(`${SHARE_LABEL} More sites`));

      expect(buttons).toStrictEqual([
        ["Known addresses", [`${HIDE_LABEL} Known addresses`]],
        [
          "More sites",
          [
            `${SHARE_LABEL} More sites`,
            `${EDIT_LABEL} More sites`,
            `${REMOVE_CATALOG_LABEL} More sites`,
          ],
        ],
        ["Sites", [`${EDIT_LABEL} Sites`, `${REMOVE_CATALOG_LABEL} Sites`]],
      ]);
      expect(mockWriteText.mock.calls).toStrictEqual([
        [`${PUBLIC_OS_URL}?catalog=${MORE_ADDRESS}&title=More+sites`],
      ]);
      expect(pageStatus()).toBe(LINK_COPIED_TEXT);
    });

    it("is on the OS's own catalog when the OS names its copy on the network, before Hide, and copies the link that opens it", async () => {
      const uploaded = nthAddress(0xc1);

      restoreFetch?.();
      serveCatalogs([
        {
          app: "AutonomiBrowser",
          autonomi: uploaded,
          id: "known-addresses",
          kind: "addresses",
          text: STARTER,
          title: "Known addresses",
        },
      ]);
      restoreFetch = installServedFetch();
      await render(CATALOGS_URL);

      const buttons = catalogRows()[0][3];

      await click(button(`${SHARE_LABEL} Known addresses`));

      expect(buttons).toStrictEqual([
        `${SHARE_LABEL} Known addresses`,
        `${HIDE_LABEL} Known addresses`,
      ]);
      expect(mockWriteText.mock.calls).toStrictEqual([
        [`${PUBLIC_OS_URL}?catalog=${uploaded}&title=Known+addresses`],
      ]);
    });

    it("is on a catalog followed at its lasting address, by that address", async () => {
      mockPointers.set(POINTER, leadsTo(MORE_ADDRESS));
      await render(CATALOGS_URL);
      await importAt(POINTER);

      const followedRow = catalogRows().find(([name]) => name === "More sites");

      await click(button(`${SHARE_LABEL} More sites`));

      expect(followedRow?.[2]).toBe(FOLLOWED_TEXT);
      expect(mockWriteText).toHaveBeenCalledWith(
        `${PUBLIC_OS_URL}?catalog=${POINTER}&title=More+sites`
      );
    });

    it("says so when the link could not be copied", async () => {
      mockWriteText.mockRejectedValue(new Error("Not allowed"));
      await render(CATALOGS_URL);
      await importAt(MORE_ADDRESS);
      await click(button(`${SHARE_LABEL} More sites`));

      expect(alertText()).toBe(LINK_NOT_COPIED_TEXT);
    });
  });

  describe("an address catalog handed to it", () => {
    const HANDED = `${WEBSITES}/Sites.json`;

    beforeEach(() => {
      serveStarter();
    });

    afterEach(() => {
      restoreFetch?.();
      restoreFetch = undefined;
    });

    it("is imported into Documents/Catalogs as the page of the catalogs opens, which says so and lists it; the tab and the window go by the file, the bar by its path", async () => {
      mockOsFiles.set(HANDED, bytesOf(SITES));
      await render(HANDED);

      expect([
        heading(),
        tabLabels(),
        lastTitle(),
        addressInput().value,
        pageStatus(),
      ]).toStrictEqual([
        CATALOGS_TITLE,
        ["Sites.json"],
        "Sites.json",
        HANDED,
        "Imported Sites (2 addresses) into Documents/Catalogs.",
      ]);
      expect(mockOsFiles.has(SITES_PATH)).toBe(true);
      expect(catalogNames()).toStrictEqual(["Known addresses", "Sites"]);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("is said to be there already when it is in a folder the catalogs are looked for in (Downloads), and imported once: Back to it imports nothing more", async () => {
      const downloaded = "/Users/Public/Downloads/Sites.json";

      mockOsFiles.set(downloaded, bytesOf(SITES));
      await render(downloaded);

      const listed = pageStatus();

      await typeAddress(WELCOME);
      await arrive(bytesOf("# Hello"));
      await click(button("Back"));

      expect(listed).toBe(listedNoteText(downloaded));
      expect([
        heading(),
        pageStatus(),
        tabLabels(),
        catalogNames(),
      ]).toStrictEqual([
        CATALOGS_TITLE,
        listedNoteText(downloaded),
        ["Sites.json"],
        ["Known addresses", "Sites"],
      ]);
      expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it("says why a file that is no address catalog lists nothing", async () => {
      mockOsFiles.set(`${WEBSITES}/Games.json`, bytesOf(GAMES));
      await render(`${WEBSITES}/Games.json`);

      expect([heading(), alertText(), catalogNames()]).toStrictEqual([
        CATALOGS_TITLE,
        NOT_ADDRESSES_TEXT,
        ["Known addresses"],
      ]);
      expect(mockWriteFile).not.toHaveBeenCalled();
    });
  });

  describe("a lasting address", () => {
    const POINTER = nthAddress(0xa0);
    const VERSION_1 = nthAddress(0xa1);
    const VERSION_2 = nthAddress(0xa2);
    const NOT_FOUND = downloadRefusal(
      "not-found",
      "Not found on the Autonomi network"
    );

    beforeEach(() => {
      mockPointers.set(POINTER, leadsTo(VERSION_1));
    });

    it("opens the version it leads to, asked for with the file at the address at once, keeps the address in the bar, and says under it which version this is, as a link", async () => {
      await render(POINTER);

      expect([
        mockReadPointerState.mock.calls[0]?.[0],
        mockReadPointerState.mock.calls[0]?.[1]?.signal instanceof AbortSignal,
      ]).toStrictEqual([POINTER, true]);
      expect([
        mockDownloads.map(({ file }) => file),
        mockDownloads.map(({ options }) => options.signal?.aborted),
      ]).toStrictEqual([
        [POINTER, VERSION_1],
        [true, false],
      ]);

      await arrive(bytesOf("# Lasting page"));

      expect([
        heading(),
        addressInput().value,
        lastingNote(),
        lastTitle(),
        tabLabels(),
        star().disabled,
      ]).toStrictEqual([
        "Lasting page",
        POINTER,
        noteOf(VERSION_1),
        "Lasting page",
        ["Lasting page"],
        false,
      ]);
      expect(mockSetUrl).not.toHaveBeenCalled();
    });

    it("has no note for a plain address", async () => {
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));

      expect([heading(), lastingNote()]).toStrictEqual(["Hello", undefined]);
    });

    it("opens the version as any file: a picture, titled by the lasting address", async () => {
      await render(POINTER);
      await arrive(JPEG);

      expect([
        query(".picture img")?.getAttribute("alt"),
        lastTitle(),
        lastingNote(),
      ]).toStrictEqual([
        "A JPEG image",
        `${shortAddress(POINTER)}.jpg`,
        noteOf(VERSION_1),
      ]);
    });

    it("streams a video the version is too large to download, named by the lasting address", async () => {
      await render(POINTER);
      await fail(TOO_LARGE);

      expect(mockStreams.at(-1)?.file).toBe(VERSION_1);

      await streamArrives();

      expect([
        mediaElement().getAttribute("src"),
        lastTitle(),
        lastingNote(),
      ]).toStrictEqual([
        STREAM_SRC,
        `${shortAddress(POINTER)}.mp4`,
        noteOf(VERSION_1),
      ]);
    });

    it("names a page without a heading by the lasting address", async () => {
      await render(POINTER);
      await arrive(bytesOf("Plain words, no heading."));

      expect([lastTitle(), tabLabels()]).toStrictEqual([
        shortAddress(POINTER),
        [shortAddress(POINTER)],
      ]);
    });

    it("opens one a link leads to, and the links of its page lead on as before", async () => {
      await render(WELCOME);
      await arrive(bytesOf(`# Hello\n\n[Lasting](autonomi://${POINTER})`));
      await click(link("Lasting"));

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, POINTER);
      expect([heading(), loadingView()]).toStrictEqual([
        "Lasting",
        `Lastingautonomi://${POINTER}${LOADING_TEXT}`,
      ]);

      await arrive(bytesOf(`# Lasting page\n\n[Next](autonomi://${OTHER})`));
      await click(link("Next"));

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, OTHER);

      await arrive(bytesOf("# Other"));

      expect([heading(), lastingNote()]).toStrictEqual(["Other", undefined]);

      await click(button("Back"));

      expect([
        heading(),
        addressInput().value,
        lastingNote(),
        mockDownloads.map(({ file }) => file),
      ]).toStrictEqual([
        "Lasting page",
        POINTER,
        noteOf(VERSION_1),
        [WELCOME, POINTER, VERSION_1, OTHER],
      ]);
    });

    it("waits for the pointer's answer when the download at the address fails first, then opens the version it names", async () => {
      holdPointers();
      await render(POINTER);
      await fail(NOT_FOUND);

      expect([heading(), statusText()]).toStrictEqual([
        shortAddress(POINTER),
        "Connecting to the Autonomi network…",
      ]);

      await pointerAnswers(leadsTo(VERSION_1));

      expect(mockDownloads.at(-1)?.file).toBe(VERSION_1);

      await arrive(bytesOf("# Found"));

      expect([heading(), lastingNote()]).toStrictEqual([
        "Found",
        noteOf(VERSION_1),
      ]);
    });

    it("shows the file that comes before the pointer's answer, and waits for the answer no more", async () => {
      holdPointers();
      await render(WELCOME);
      await arrive(bytesOf("# Hello"));

      expect([
        heading(),
        lastingNote(),
        mockPointerReads[0].options.signal?.aborted,
      ]).toStrictEqual(["Hello", undefined, true]);
    });

    it.each([
      ["fails", true],
      ["finds no pointer", false],
    ])(
      "opens a plain address as before when the pointer read %s",
      async (_label, failing) => {
        if (failing) {
          mockReadPointerState.mockRejectedValueOnce(
            new Error("Could not reach the Autonomi network.")
          );
        }

        await render(WELCOME);
        await arrive(bytesOf("# Hello"));

        expect([heading(), lastingNote(), addressInput().value]).toStrictEqual([
          "Hello",
          undefined,
          WELCOME,
        ]);
        expect(mockDownloads.map(({ file }) => file)).toStrictEqual([WELCOME]);
      }
    );

    it("says why when the download at a plain address fails, whatever the pointer read did", async () => {
      mockReadPointerState.mockRejectedValueOnce(new Error("offline"));
      await render(WELCOME);
      await fail(NOT_FOUND);

      expect([heading(), lastingNote()]).toStrictEqual([
        "This file could not be opened",
        undefined,
      ]);
      expect(query("section")?.textContent).toContain(
        "Not found on the Autonomi network."
      );
    });

    it("says so when the version it leads to is not found, naming the version", async () => {
      await render(POINTER);
      await fail(NOT_FOUND);

      expect([heading(), addressInput().value, lastingNote()]).toStrictEqual([
        "This file could not be opened",
        POINTER,
        noteOf(VERSION_1),
      ]);
      expect(query("section")?.textContent).toContain(
        `The lasting address leads to ${shortAddress(VERSION_1)}. Not found on the Autonomi network.`
      );
      expect(query("section")?.textContent).toContain(
        `autonomi://${VERSION_1}`
      );
    });

    it("stops on Stop while the pointer is read, and says so", async () => {
      holdPointers();
      await render(POINTER);
      await click(button("Stop"));

      expect([
        heading(),
        mockPointerReads[0].options.signal?.aborted,
        mockDownloads[0].options.signal?.aborted,
      ]).toStrictEqual(["Stopped", true, true]);
    });

    it("shows the newer version on Reload, reading the pointer alone, and keeps it in place of the one before", async () => {
      await render(POINTER);
      await arrive(bytesOf("# Version 1"));
      mockPointers.set(POINTER, leadsTo(VERSION_2, "2"));
      await click(button("Reload"));

      expect([heading(), statusText(), loadingView()]).toStrictEqual([
        "Version 1",
        "Connecting to the Autonomi network…",
        undefined,
      ]);
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        POINTER,
        VERSION_1,
        VERSION_2,
      ]);

      await arrive(bytesOf("# Version 2"));

      expect([heading(), addressInput().value, lastingNote()]).toStrictEqual([
        "Version 2",
        POINTER,
        noteOf(VERSION_2),
      ]);

      await typeAddress(OTHER);
      await arrive(bytesOf("# Other"));
      await click(button("Back"));

      expect([
        heading(),
        lastingNote(),
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual(["Version 2", noteOf(VERSION_2), 4]);
    });

    it("shows the version it kept again at once when the address is typed from another page, and reads the pointer again on Enter on it", async () => {
      await render(POINTER);
      await arrive(bytesOf("# Version 1"));
      await typeAddress(OTHER);
      await arrive(bytesOf("# Other"));
      mockPointers.set(POINTER, leadsTo(VERSION_2, "2"));
      await typeAddress(POINTER);

      expect([
        heading(),
        lastingNote(),
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual(["Version 1", noteOf(VERSION_1), 3]);

      await typeAddress(POINTER);

      expect(mockDownloads.at(-1)?.file).toBe(VERSION_2);

      await arrive(bytesOf("# Version 2"));

      expect([heading(), lastingNote()]).toStrictEqual([
        "Version 2",
        noteOf(VERSION_2),
      ]);
    });

    it("says why when a lasting address it knows cannot be read again, downloading nothing at it", async () => {
      await render(POINTER);
      await arrive(bytesOf("# Version 1"));
      mockReadPointerState.mockRejectedValueOnce(
        new Error("Could not reach the Autonomi network.")
      );
      await click(button("Reload"));

      expect([heading(), addressInput().value, lastingNote()]).toStrictEqual([
        "This file could not be opened",
        POINTER,
        undefined,
      ]);
      expect(query("section")?.textContent).toContain(
        "Could not reach the Autonomi network."
      );
      expect(query("section")?.textContent).toContain(`autonomi://${POINTER}`);
      expect(mockDownloads.map(({ file }) => file)).toStrictEqual([
        POINTER,
        VERSION_1,
      ]);
    });

    it("opens the exact version from the note's link, as a plain address, here or in a new tab behind with Ctrl", async () => {
      await render(POINTER);
      await arrive(bytesOf("# Version 1"));

      const version = query("[role=note] a");

      if (!version) throw new Error("No link in the note");

      await click(version);

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, VERSION_1);
      expect(mockDownloads.at(-1)?.file).toBe(VERSION_1);

      await arrive(bytesOf("# Version 1"));

      expect([heading(), addressInput().value, lastingNote()]).toStrictEqual([
        "Version 1",
        VERSION_1,
        undefined,
      ]);

      await click(button("Back"));

      expect([addressInput().value, lastingNote()]).toStrictEqual([
        POINTER,
        noteOf(VERSION_1),
      ]);

      await click(query("[role=note] a") ?? version, { ctrlKey: true });

      expect([tabUrls(), activeTabIndex()]).toStrictEqual([
        [POINTER, VERSION_1],
        0,
      ]);
    });

    it("is bookmarked as the lasting address, by its page's title, which names it in the history too", async () => {
      await render(POINTER);
      await arrive(bytesOf("# Lasting page"));
      await click(star());

      expect([
        star().getAttribute("aria-pressed"),
        storedBookmarks(),
      ]).toStrictEqual([
        "true",
        {
          bookmarks: [...EXAMPLES, { address: POINTER, name: "Lasting page" }],
          offered: EXAMPLES.map(({ address }) => address),
        },
      ]);

      await typeAddress(OTHER);
      await arrive(bytesOf("# Other"));

      const backLabels = mockContextMenu.mock.calls
        .map(([getItems]) => getItems().map((item) => item.label))
        .filter((labels) => labels.length === 1 && labels[0] !== OTHER);

      expect(backLabels.at(-1)).toStrictEqual(["Lasting page"]);

      await click(button("Lasting page"));

      expect([
        heading(),
        addressInput().value,
        lastingNote(),
        star().getAttribute("aria-pressed"),
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual(["Lasting page", POINTER, noteOf(VERSION_1), "true", 3]);
    });
  });
});
