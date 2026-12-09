import { TextDecoder as NodeTextDecoder } from "util";
import { act } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  LINK_NOTE,
  NOT_WEB_TEXT,
  PICTURE_NOTE,
} from "components/apps/SiteMaker/Dialogs";
import SiteMakerEditor, {
  CREATE_LABEL,
  LOOSE_PAGES_LABEL,
  NEW_PAGE_LABEL,
  NEW_SITE_LABEL,
  pagesText,
  SITE_NAME_LABEL,
  SITES_LABEL,
  WELCOME_TEXT,
} from "components/apps/SiteMaker/SiteMaker";
import {
  BOOKMARKED_TEXT,
  NEW_ADDRESS_TEXT,
  NO_WALLET_TEXT,
  PAGE_CONTENT_TYPE,
  PAGE_POINTER_APP,
  PUBLISH_CANCELLED_TEXT,
  PUBLISHED_TEXT,
} from "components/apps/SiteMaker/usePublishing";
import {
  NO_PAGES_TEXT,
  NO_SITE_NAME_TEXT,
  NO_SITES_TEXT,
  SAVED_TEXT,
  SITE_EXISTS_TEXT,
  siteFolderOf,
  type SiteMakerChange,
  UNSAVED_QUESTION_TEXT,
  WEBSITES_FOLDER,
} from "components/apps/SiteMaker/useSiteMaker";
import type * as PriceDialog from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as UploadFlowModule from "hooks/useAutonomiUploadFlow";
import defaultTheme from "styles/defaultTheme";
import type * as AppPointers from "utils/apps/appPointers";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  CONNECT_WALLET_TEXT,
  connectFailureText,
} from "utils/apps/autonomiUpload";
import {
  browserBookmarks,
  resetBrowserBookmarks,
} from "utils/apps/browserBookmarks";
import { recordUploaded, resetSyncRecords } from "utils/apps/fileSync";
import { type BackupQuestion } from "utils/apps/listPointer";
import { joinRecord, type PageRecord, splitRecord } from "utils/apps/pageModel";
import {
  NOT_A_PICTURE_TEXT,
  NOT_ADDRESS_TEXT,
  pictureWarning,
} from "utils/apps/pagePictures";
import type * as Wallet from "utils/wallet";
import { CURRENT_USER_KEY } from "utils/wallet";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const PICTURE_ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const UPLOADED = "a1".repeat(32);
const PUBLISHED = "d".repeat(64);
const PUBLISHED_AGAIN = "e".repeat(64);
const IDS = ["1".repeat(32), "2".repeat(32)];
const pointerOf = (id: string): string => id.charAt(0).repeat(64);
const MINE = pointerOf(IDS[0]);
const HOME_PATH = `${WEBSITES_FOLDER}/Home.md`;
const ABOUT_PATH = `${WEBSITES_FOLDER}/Site/about.md`;
const NOTES_PATH = "/Users/Public/Documents/Notes/page.md";
const HOME = "# Home page\n\nText\n";
const WHEN = "2026-11-20T10:00:00.000Z";
const EARLIER = "2026-11-19T10:00:00.000Z";
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T/;
const png = (size = 64): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  return bytes;
};

const mockFiles = new Map<string, string>();
const mockBytes = new Map<string, Uint8Array>();
const mockFolders = new Set<string>();
const mockOpen = jest.fn();
const mockTitle = jest.fn();
const mockUnsaved = jest.fn();
const mockPickFile = jest.fn<Promise<null | string[]>, [FilePickerOptions]>();
const mockStart = jest.fn<
  Promise<void>,
  [
    Blob,
    { contentType: string; name: string; path?: string },
    string,
    UploadFlowModule.UploadFlowOptions?,
  ]
>(() => Promise.resolve());
const mockCopyAddress = jest.fn(() => Promise.resolve());
const mockOpenInBrowser = jest.fn();
const mockChange = jest.fn<void, [SiteMakerChange?]>();
const mockOpenPage = jest.fn<void, [string, string?]>();
const mockAskPrice = jest.fn<
  Promise<boolean>,
  Parameters<PriceDialog.AskAutonomiPrice>
>(() => Promise.resolve(true));
const mockSave = jest.fn<Promise<AppPointers.AppPointerSaved>, [unknown]>();
const mockKeys = jest.fn((_app: string, id: string) =>
  Promise.resolve({
    listKey: new Uint8Array(32),
    ownerSeed: new Uint8Array(32),
    pointerAddress: pointerOf(id),
    wallet: "0x1",
  })
);
const mockResolve = jest.fn<Promise<string | undefined>, []>();
const mockConnect = jest.fn<Promise<string>, []>();
const mockDownload = jest.fn<
  Promise<Uint8Array>,
  [AutonomiSource.AutonomiFileRef, AutonomiSource.AutonomiDownloadOptions?]
>();
const flowState: {
  busy: boolean;
  held: boolean;
  status: UploadFlowModule.UploadFlowStatus;
} = { busy: false, held: false, status: { state: "idle" } };
const mockFlowListeners = new Set<() => void>();
const mockFlowReset = jest.fn(() => {
  if (flowState.busy || flowState.held) return;

  flowState.status = { state: "idle" };
  mockFlowListeners.forEach((listener) => listener());
});
let mockFlowRead:
  | (typeof flowState & { flow: UploadFlowModule.AutonomiUploadFlow })
  | undefined;
const mockFlow = (): UploadFlowModule.AutonomiUploadFlow => {
  if (
    mockFlowRead?.busy !== flowState.busy ||
    mockFlowRead.held !== flowState.held ||
    mockFlowRead.status !== flowState.status
  ) {
    mockFlowRead = {
      ...flowState,
      flow: {
        busy: flowState.busy,
        cancel: jest.fn(),
        copyAddress: mockCopyAddress,
        decline: jest.fn(),
        discard: jest.fn(),
        held: flowState.held,
        openInBrowser: mockOpenInBrowser,
        pay: jest.fn(),
        reset: mockFlowReset,
        resume: jest.fn(),
        start: mockStart,
        status: flowState.status,
      },
    };
  }

  return mockFlowRead.flow;
};
let mockNewIds: string[];

const fsActions = {
  exists: (path: string) =>
    Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
  mkdirRecursive: (path: string) => {
    mockFolders.add(path);

    return Promise.resolve();
  },
  readdir: (folder: string) =>
    Promise.resolve(
      [...mockFiles.keys(), ...mockBytes.keys(), ...mockFolders]
        .filter(
          (path) =>
            path.startsWith(`${folder}/`) &&
            !path.slice(folder.length + 1).includes("/")
        )
        .map((path) => path.slice(folder.length + 1))
    ),
  readFile: (path: string) => {
    const bytes = mockBytes.get(path);
    const text = mockFiles.get(path);

    if (bytes) return Promise.resolve(Buffer.from(bytes));

    return text === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve(Buffer.from(text));
  },
  stat: (path: string) =>
    Promise.resolve({
      isDirectory: () => mockFolders.has(path),
      mtimeMs: 1000,
      size: mockFiles.get(path)?.length ?? 0,
    }),
  updateFolder: () => Promise.resolve(),
  writeFile: (path: string, data: Buffer | string) => {
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  },
};

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({}) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      open: mockOpen,
      title: mockTitle,
      unsaved: mockUnsaved,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    fsActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof FilePickerHook>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({ __esModule: true, default: () => mockPickFile })
);
jest.mock<Partial<typeof PriceDialog>>(
  "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog",
  () => ({ __esModule: true, default: () => mockAskPrice })
);
jest.mock<Partial<typeof UploadFlowModule>>(
  "hooks/useAutonomiUploadFlow",
  () => ({
    ...jest.requireActual<typeof UploadFlowModule>(
      "hooks/useAutonomiUploadFlow"
    ),
    __esModule: true,
    default: () =>
      jest
        .requireActual<typeof ReactModule>("react")
        .useSyncExternalStore((listener) => {
          mockFlowListeners.add(listener);

          return () => mockFlowListeners.delete(listener);
        }, mockFlow),
  })
);
jest.mock<Partial<typeof AppPointers>>("utils/apps/appPointers", () => ({
  appPointerKeys: (appId: string, id: string) =>
    mockKeys(appId, id) as unknown as ReturnType<
      typeof AppPointers.appPointerKeys
    >,
  newPointerId: () => mockNewIds.shift() ?? "0".repeat(32),
  resolvePointerAddress: () => mockResolve(),
  saveAppPointerVersion: (save) => mockSave(save),
}));
jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnect(),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: AutonomiSource.AutonomiDownloadOptions
  ) => mockDownload(file, options),
}));

let container: HTMLDivElement;
let root: Root;

const tick = (): Promise<void> =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );

const draw = (): void =>
  act(() => {
    mockFlowListeners.forEach((listener) => listener());
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <SiteMakerEditor onChange={mockChange} onOpen={mockOpenPage} />
      </ThemeProvider>
    );
  });

const lastChange = (): SiteMakerChange | undefined =>
  mockChange.mock.lastCall?.[0];

const render = async (): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  draw();
  await tick();
  await tick();
};

const buttons = (name: string): HTMLButtonElement[] =>
  [...container.querySelectorAll("button")].filter(
    ({ textContent }) => textContent === name
  );

const button = (name: string): HTMLButtonElement => {
  const [found] = buttons(name);

  if (!found) throw new Error(`No button ${name}`);

  return found;
};

const click = async (element: HTMLElement): Promise<void> => {
  await act(async () => {
    element.click();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
  await tick();
};

const press = (name: string): Promise<void> => click(button(name));

const openListed = (name: string): Promise<void> => {
  const found = [
    ...container.querySelectorAll<HTMLButtonElement>(
      "[aria-label=Pages] li button"
    ),
  ].find((each) => each.querySelector(".name")?.textContent === name);

  if (!found) throw new Error(`No page ${name} listed`);

  return click(found);
};

const siteShown = (): string | undefined => {
  const where = container.querySelector(
    ".crumbs [aria-current=page]"
  )?.textContent;

  return where === SITES_LABEL ? undefined : (where ?? undefined);
};

const openSite = async (name: string): Promise<void> => {
  if (siteShown() === name) return;
  if (siteShown() !== undefined) await click(button(SITES_LABEL));

  const found = [
    ...container.querySelectorAll<HTMLButtonElement>(
      `[aria-label="${SITES_LABEL}"] li button`
    ),
  ].find((each) => each.querySelector(".name")?.textContent === name);

  if (!found) throw new Error(`No site ${name} listed`);

  await click(found);
};

const newPageIn = async (site = "Site"): Promise<void> => {
  await openSite(site);
  await press(NEW_PAGE_LABEL);
};

const surface = (): HTMLElement => {
  const found = container.querySelector<HTMLElement>(".surface");

  if (!found) throw new Error("No surface");

  return found;
};

const message = (): string =>
  container.querySelector(".message")?.textContent ?? "";

const publishing = (): string =>
  container.querySelector(".publishing")?.textContent ?? "";

const publishingStatus = (): string =>
  container.querySelector(".publishing [role=status]")?.textContent ?? "";

const problem = (): string =>
  container.querySelector(".dialog [role=alert]")?.textContent ?? "";

const listed = (): string[][] => [
  [...container.querySelectorAll("[aria-label=Pages] li .name")].map(
    ({ textContent }) => textContent ?? ""
  ),
  [...container.querySelectorAll("[aria-label=Pages] li .where")].map(
    ({ textContent }) => textContent ?? ""
  ),
];

const sitesListed = (): string[][] => [
  [...container.querySelectorAll(`[aria-label="${SITES_LABEL}"] li .name`)].map(
    ({ textContent }) => textContent ?? ""
  ),
  [
    ...container.querySelectorAll(`[aria-label="${SITES_LABEL}"] li .where`),
  ].map(({ textContent }) => textContent ?? ""),
];

const markdownShown = async (): Promise<string> => {
  await press("Markdown");

  return (
    container.querySelector<HTMLTextAreaElement>("textarea.source")?.value ?? ""
  );
};

const field = (label: string): HTMLInputElement => {
  const found = [...container.querySelectorAll("label")].find(
    ({ textContent }) => textContent === label
  );
  const input = found?.htmlFor
    ? container.querySelector(`[id="${found.htmlFor}"]`)
    : container.querySelector(`[aria-label="${label}"]`);

  if (!input) throw new Error(`No field ${label}`);

  return input as HTMLInputElement;
};

const type = (
  element: HTMLInputElement | HTMLTextAreaElement,
  text: string
): void => {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;

  act(() => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(
      element,
      text
    );
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const choose = (label: string, value: string): void => {
  const select = field(label) as unknown as HTMLSelectElement;

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      "value"
    )?.set?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

const textNodeOf = (text: string): [Text, number] => {
  const walker = document.createTreeWalker(surface(), NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();

  while (node) {
    const at = (node.textContent ?? "").indexOf(text);

    if (at !== -1) return [node as Text, at];
    node = walker.nextNode();
  }

  throw new Error(`No text ${text} in the page`);
};

const selectText = (text: string, length = text.length): void => {
  const [node, at] = textNodeOf(text);

  act(() => {
    document.getSelection()?.setBaseAndExtent(node, at, node, at + length);
    document.dispatchEvent(new Event("selectionchange"));
  });
};

const typeOver = (text: string, replacement: string): void => {
  const [node, at] = textNodeOf(text);

  act(() => {
    node.data = `${node.data.slice(0, at)}${replacement}${node.data.slice(at + text.length)}`;
    surface().dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const keyDown = (key: string, init: KeyboardEventInit = {}): boolean => {
  let taken = false;

  act(() => {
    taken = !surface().dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...init,
      })
    );
  });

  return taken;
};

const caretIn = (text: string, offset: number): void => {
  const [node, at] = textNodeOf(text);

  act(() => {
    document
      .getSelection()
      ?.setBaseAndExtent(node, at + offset, node, at + offset);
  });
};

const dialogTakesFocus = (): void => {
  const dialogField = document.createElement("input");

  container.append(dialogField);
  act(() => {
    dialogField.focus();
    document.getSelection()?.removeAllRanges();
    document.dispatchEvent(new Event("selectionchange"));
  });
};

const pickerAnswers = (paths: string[]): void => {
  mockPickFile.mockImplementationOnce(() => {
    dialogTakesFocus();

    return Promise.resolve(paths);
  });
};

const caret = (): unknown[] => {
  const selection = document.getSelection();

  return [selection?.anchorNode, selection?.anchorOffset];
};

const follow = async (text: string): Promise<boolean> => {
  const found = [
    ...container.querySelectorAll<HTMLAnchorElement>("article.preview a"),
  ].find(({ textContent }) => textContent === text);

  if (!found) throw new Error(`No link ${text} in the Preview`);

  const event = new MouseEvent("click", { bubbles: true, cancelable: true });

  act(() => {
    found.dispatchEvent(event);
  });
  await tick();

  return event.defaultPrevented;
};

const styles = (): string =>
  [...document.querySelectorAll("style")]
    .map(({ textContent }) => textContent)
    .join("\n");

const recordOf = (path: string): PageRecord | undefined =>
  splitRecord(mockFiles.get(path) ?? "").record;

const bookmarked = (address: string): number =>
  browserBookmarks().filter((bookmark) => bookmark.address === address).length;

const knownVersion = (address: string): Promise<boolean> =>
  recordUploaded({
    address,
    blake3: "ab".repeat(32),
    contentType: PAGE_CONTENT_TYPE,
    mtimeMs: 1000,
    name: "Home.md",
    path: HOME_PATH,
    size: 10,
    uploadedAt: 1000,
  });

describe("the Site Maker editor", () => {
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
    Object.assign(navigator, {
      clipboard: { writeText: jest.fn(() => Promise.resolve()) },
    });
    let objectUrls = 0;

    Object.assign(URL, {
      createObjectURL: jest.fn(() => {
        objectUrls += 1;

        return `blob:http://localhost/${objectUrls}`;
      }),
      revokeObjectURL: jest.fn(),
    });
    Object.assign(Element.prototype, { scrollIntoView: jest.fn() });
    Object.assign(window, { open: jest.fn() });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(CURRENT_USER_KEY, "0x1");
    resetBrowserBookmarks();
    resetSyncRecords();
    mockFiles.clear();
    mockBytes.clear();
    mockFolders.clear();
    mockFolders.add(WEBSITES_FOLDER);
    mockFolders.add(`${WEBSITES_FOLDER}/Site`);
    mockFiles.set(HOME_PATH, HOME);
    mockFiles.set(ABOUT_PATH, "# About\n\nUs\n");
    mockNewIds = [...IDS];
    flowState.busy = false;
    flowState.held = false;
    flowState.status = { state: "idle" };
    mockSave.mockResolvedValue({
      address: PUBLISHED,
      id: IDS[0],
      pointer: MINE,
    });
    mockResolve.mockResolvedValue(undefined);
    mockConnect.mockResolvedValue("0x1");
    mockDownload.mockResolvedValue(png());
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  describe("the pages", () => {
    it("lists the sites of Documents/Websites, the pages in no site below them, and welcomes", async () => {
      await render();

      expect(sitesListed()).toStrictEqual([["Site"], [pagesText(1)]]);
      expect(listed()).toStrictEqual([["Home page"], ["Home.md"]]);
      expect(container.textContent).toContain(LOOSE_PAGES_LABEL);
      expect(container.textContent).toContain(WELCOME_TEXT);
      expect(lastChange()?.name).toBeUndefined();
    });

    it("says so when there are no sites or pages yet", async () => {
      mockFiles.clear();
      mockFolders.delete(`${WEBSITES_FOLDER}/Site`);
      await render();

      expect(container.textContent).toContain(NO_SITES_TEXT);
      expect(buttons(NEW_PAGE_LABEL)).toStrictEqual([]);
    });

    it("shows a site's pages, its home page first, with New page, and goes back to the sites", async () => {
      mockFiles.set(`${WEBSITES_FOLDER}/Site/index.md`, "# Welcome\n");
      await render();
      await openSite("Site");

      expect([siteShown(), listed()]).toStrictEqual([
        "Site",
        [
          ["Welcome", "About"],
          ["index.md", "about.md"],
        ],
      ]);
      expect([
        buttons(NEW_PAGE_LABEL).length,
        buttons(NEW_SITE_LABEL).length,
      ]).toStrictEqual([1, 0]);

      await press(SITES_LABEL);

      expect([siteShown(), sitesListed()[0]]).toStrictEqual([
        undefined,
        ["Site"],
      ]);
    });

    it("says so when a site has no pages yet", async () => {
      mockFolders.add(`${WEBSITES_FOLDER}/Empty`);
      await render();

      expect(sitesListed()).toStrictEqual([
        ["Empty", "Site"],
        [pagesText(0), pagesText(1)],
      ]);

      await openSite("Empty");

      expect(container.textContent).toContain(NO_PAGES_TEXT);
    });

    it("starts a new page in the site on show, which Save keeps in that site's folder", async () => {
      await render();
      await newPageIn("Site");
      act(() => {
        const heading = surface().querySelector("h1[data-path='0']");

        if (heading) heading.textContent = "Contact";
        surface().dispatchEvent(new Event("input", { bubbles: true }));
      });
      pickerAnswers([`${WEBSITES_FOLDER}/Site/Contact.md`]);
      await press("Save");

      expect(mockPickFile).toHaveBeenCalledWith(
        expect.objectContaining({
          defaultName: "Contact.md",
          directory: `${WEBSITES_FOLDER}/Site`,
        })
      );
      expect(mockFiles.get(`${WEBSITES_FOLDER}/Site/Contact.md`)).toBe(
        "# Contact\n"
      );
      expect([siteShown(), listed()[0]]).toStrictEqual([
        "Site",
        ["About", "Contact"],
      ]);
    });

    it("makes a new site, its folder and its home page, and opens the page", async () => {
      await render();
      await press(NEW_SITE_LABEL);
      type(field(SITE_NAME_LABEL), "My: Garden?");
      await press(CREATE_LABEL);

      expect(mockFiles.get(`${WEBSITES_FOLDER}/My Garden/index.md`)).toBe(
        "# My: Garden?\n"
      );
      expect([siteShown(), listed()]).toStrictEqual([
        "My Garden",
        [["My: Garden?"], ["index.md"]],
      ]);
      expect(surface().querySelector("h1")?.textContent).toBe("My: Garden?");
      expect(container.querySelector("form")).toBeNull();
    });

    it("makes no site without a name, nor one whose name is taken, whatever its case", async () => {
      await render();
      await press(NEW_SITE_LABEL);
      type(field(SITE_NAME_LABEL), " . ");
      await press(CREATE_LABEL);

      expect(message()).toBe(NO_SITE_NAME_TEXT);

      type(field(SITE_NAME_LABEL), "site");
      await press(CREATE_LABEL);

      expect(message()).toBe(SITE_EXISTS_TEXT("Site"));
      expect(
        [...mockFiles.keys()].filter((path) => path.endsWith("index.md"))
      ).toStrictEqual([]);
      expect(container.querySelector("form")).not.toBeNull();

      await press("Cancel");

      expect(container.querySelector("form")).toBeNull();
    });

    it("names a site's folder after the name given, without what a name may not hold", () => {
      expect(
        ["  My  Site ", "A/B:C?", "..dots..", "\u0007", "x".repeat(120)].map(
          siteFolderOf
        )
      ).toStrictEqual(["My Site", "ABC", "dots", "", "x".repeat(100)]);
    });

    it("follows a page opened with Open… to the site it is in", async () => {
      pickerAnswers([ABOUT_PATH]);
      await render();
      await press("Open…");

      expect([siteShown(), listed()[0]]).toStrictEqual(["Site", ["About"]]);
      expect(
        container.querySelector(".pages [aria-current='true']")?.textContent
      ).toContain("About");
    });

    it("opens a page from the list, drawn as the browser draws it, and names its tab after it", async () => {
      await render();
      await openListed("Home page");

      expect([
        surface().querySelector("h1[data-path='0']")?.textContent,
        surface().querySelector("p[data-path='1']")?.textContent,
      ]).toStrictEqual(["Home page", "Text"]);
      expect(lastChange()?.name).toBe("Home page");
      expect(
        container.querySelector(".pages [aria-current='true']")?.textContent
      ).toContain("Home page");
      expect(button("Save").disabled).toBe(true);
    });

    it("writes what is typed as Markdown, tells its tab of the unsaved changes, and saves", async () => {
      await render();
      await openListed("Home page");
      typeOver("Text", "Typed words");

      expect(lastChange()?.dirty).toBe(true);
      expect(container.textContent).toContain("Unsaved changes.");
      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\nTyped words\n"
      );

      await press("Save");

      expect([mockFiles.get(HOME_PATH), message()]).toStrictEqual([
        "# Home page\n\nTyped words\n",
        SAVED_TEXT,
      ]);
      expect(lastChange()?.dirty).toBe(false);
    });

    it("asks before another page takes the place of unsaved changes, and Cancel keeps them", async () => {
      await render();
      await openListed("Home page");
      typeOver("Text", "Changed");
      await openSite("Site");
      await openListed("About");

      expect(
        container.querySelector("[role=alertdialog]")?.textContent
      ).toContain(UNSAVED_QUESTION_TEXT("Home page"));
      expect(surface().textContent).toContain("Changed");

      await press("Cancel");

      expect(container.querySelector("[role=alertdialog]")).toBeNull();
      expect(surface().textContent).toContain("Changed");
    });

    it("discards the changes, or saves them first, as answered", async () => {
      await render();
      await openListed("Home page");
      typeOver("Text", "Changed");
      await openSite("Site");
      await openListed("About");
      await press("Discard");

      expect(surface().querySelector("h1")?.textContent).toBe("About");
      expect(mockFiles.get(HOME_PATH)).toBe(HOME);

      typeOver("Us", "We");
      await newPageIn();
      await press("Save first");

      expect(mockFiles.get(ABOUT_PATH)).toBe("# About\n\nWe\n");
      expect(surface().querySelector("h1")?.textContent).toBe("");
    });

    it("starts a new page with the caret in its heading, ready to type", async () => {
      await render();
      await newPageIn();

      const heading = surface().querySelector("h1[data-path='0']");
      const selection = document.getSelection();

      expect(document.activeElement).toBe(surface());
      expect([
        Boolean(
          selection?.anchorNode && heading?.contains(selection.anchorNode)
        ),
        selection?.isCollapsed,
      ]).toStrictEqual([true, true]);
    });

    it("goes on under the title of a new page in the paragraph New page made, leaving no empty one behind", async () => {
      await render();
      await newPageIn();
      act(() => {
        const heading = surface().querySelector("h1[data-path='0']");

        if (heading) heading.textContent = "Caret test";
        surface().dispatchEvent(new Event("input", { bubbles: true }));
      });
      caretIn("Caret test", 10);
      keyDown("Enter");

      const { anchorNode } = document.getSelection() ?? {};
      const inParagraph = Boolean(
        anchorNode &&
        surface().querySelector("p[data-path='1']")?.contains(anchorNode)
      );

      act(() => {
        const paragraph = surface().querySelector("p[data-path='1']");

        if (paragraph) paragraph.textContent = "Some text";
        surface().dispatchEvent(new Event("input", { bubbles: true }));
      });

      expect(inParagraph).toBe(true);
      expect(surface().querySelectorAll("[data-empty]")).toHaveLength(0);
      await expect(markdownShown()).resolves.toBe(
        "# Caret test\n\nSome text\n"
      );
    });

    it("opens a page with the caret in its first block, and a click under the last block puts the caret at its end", async () => {
      await render();
      await openListed("Home page");

      const [title] = textNodeOf("Home page");

      expect(document.activeElement).toBe(surface());
      expect(document.getSelection()?.anchorNode).toBe(title);

      act(() => {
        surface().dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      const [text] = textNodeOf("Text");
      const selection = document.getSelection();

      expect([selection?.anchorNode, selection?.anchorOffset]).toStrictEqual([
        text,
        4,
      ]);
    });

    it("shows what goes into an empty heading or paragraph, in words that are not in the page", async () => {
      await render();
      await newPageIn();

      const css = styles();

      expect([
        surface().querySelector<HTMLElement>("h1[data-path='0']")?.dataset
          .empty,
        surface().querySelector<HTMLElement>("p[data-path='1']")?.dataset.empty,
      ]).toStrictEqual(["", ""]);
      expect(css).toMatch(/content:\s*"Title of the page"/);
      expect(css).toMatch(/content:\s*"Write here…"/);

      act(() => {
        const heading = surface().querySelector("h1[data-path='0']");

        if (heading) heading.textContent = "Typed";
        surface().dispatchEvent(new Event("input", { bubbles: true }));
      });

      expect(
        surface().querySelector<HTMLElement>("h1[data-path='0']")?.dataset.empty
      ).toBeUndefined();
      await expect(markdownShown()).resolves.toBe("# Typed\n");
    });

    it("starts a new page and saves it under a name from its title, in the site's folder", async () => {
      await render();
      await newPageIn();

      expect(lastChange()?.name).toBe("New page");

      act(() => {
        const heading = surface().querySelector("h1[data-path='0']");

        if (heading) heading.textContent = "My: Page?";
        surface().dispatchEvent(new Event("input", { bubbles: true }));
      });
      mockPickFile.mockResolvedValueOnce([
        `${WEBSITES_FOLDER}/Site/My Page.md`,
      ]);
      await press("Save as…");

      expect(mockPickFile).toHaveBeenCalledWith({
        defaultName: "My Page.md",
        directory: `${WEBSITES_FOLDER}/Site`,
        mode: "save",
        title: "Save the page as",
        types: [".md"],
      });
      expect(mockFiles.get(`${WEBSITES_FOLDER}/Site/My Page.md`)).toBe(
        "# My: Page?\n"
      );
      expect(listed()[0]).toContain("My: Page?");
      expect(lastChange()?.name).toBe("My: Page?");
    });
  });

  describe("the publishing record", () => {
    const record: PageRecord = {
      id: IDS[0],
      lasting: MINE,
      published: WHEN,
      versions: [{ address: PUBLISHED, published: EARLIER }],
    };
    const comment = (mark: string): string =>
      `<!-- ${mark} ${JSON.stringify(record)} -->`;

    beforeEach(() => {
      mockFiles.set(NOTES_PATH, joinRecord("# Noted\n\nText\n", record));
      mockPickFile.mockResolvedValueOnce([NOTES_PATH]);
    });

    it("comes with a page opened from anywhere, and stays out of sight", async () => {
      await render();
      await press("Open…");

      expect(mockPickFile).toHaveBeenCalledWith({
        directory: WEBSITES_FOLDER,
        mode: "open",
        title: "Open a page",
        types: [".md", ".markdown", ".txt"],
      });
      expect(surface().textContent).not.toContain("site-maker");
      expect([
        publishing().includes(MINE),
        container.querySelector(".publishing summary")?.textContent,
        buttons("Publish a new version").length,
      ]).toStrictEqual([true, "Versions before this one (1)", 1]);
      await expect(markdownShown()).resolves.toBe("# Noted\n\nText\n");
    });

    it("is written back with the page, and its upgradable address is copied and opened", async () => {
      await render();
      await press("Open…");
      typeOver("Text", "More");
      await press("Save");

      expect(mockFiles.get(NOTES_PATH)).toBe(
        joinRecord("# Noted\n\nMore\n", record)
      );

      await press("Copy");

      const copied = publishingStatus();

      await press("Open in the Autonomi Browser");

      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(MINE);
      expect(copied).toBe("Upgradable address copied.");
      expect(mockOpenPage).toHaveBeenCalledWith(MINE, "Noted");
    });

    it("reads under the mark it had while Site Maker was called Page Maker, unseen, and the next save writes the new mark", async () => {
      mockFiles.set(
        NOTES_PATH,
        `# Noted\n\nText\n\n${comment("page-maker")}\n`
      );
      await render();
      await press("Open…");

      const opened = [
        surface().textContent?.includes("page-maker"),
        publishing().includes(MINE),
        buttons("Publish a new version").length,
      ];

      typeOver("Text", "More");
      await press("Save");

      expect(opened).toStrictEqual([false, true, 1]);
      expect(mockFiles.get(NOTES_PATH)).toBe(
        `# Noted\n\nMore\n\n${comment("site-maker")}\n`
      );
    });
  });

  describe("the design", () => {
    it("draws the page with the browser's own rules for one, the OS's resets taken off all of it but the editor's own widgets", async () => {
      await render();

      const css = styles();

      expect(css).toContain(
        '.surface :where(:not([contenteditable="false"]):not([contenteditable="false"] *)){all:revert;user-select:text;}'
      );
      expect(css).toContain(".preview *{all:revert;user-select:text;}");
      expect(css.match(/\.(?:surface|preview) h1\{[^}]*\}/g)).toStrictEqual([
        ".preview h1{font-size:2em;padding:9px 0;}",
        ".surface h1{font-size:2em;padding:9px 0;}",
      ]);
      expect(css).toContain(
        '.surface li[data-checked]>input[type="checkbox"] +p{display:inline;}'
      );
    });

    it("keeps a picture that ends a paragraph in it, Enter pressed after it", async () => {
      mockFiles.set(
        HOME_PATH,
        "# Home page\n\nText then a picture![sq](data:image/png;base64,iVBORw0KGgo=)\n"
      );
      await render();
      await openListed("Home page");

      const paragraph = surface().querySelector("p[data-path='1']");

      act(() => {
        if (paragraph) {
          document.getSelection()?.setBaseAndExtent(paragraph, 2, paragraph, 2);
        }
      });
      keyDown("Enter");

      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\nText then a picture![sq](data:image/png;base64,iVBORw0KGgo=)\n"
      );
      expect(surface().querySelectorAll("p")).toHaveLength(2);
    });

    it("formats the selection with the toolbar, deterministically, and undoes it", async () => {
      await render();
      await openListed("Home page");
      selectText("Text");
      await press("Bold");

      expect(surface().querySelector("p[data-path='1']")?.innerHTML).toBe(
        "<strong>Text</strong>"
      );
      expect(button("Bold").getAttribute("aria-pressed")).toBe("true");

      selectText("Text");
      await press("Italic");
      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\n***Text***\n"
      );

      await press("Design");
      await press("Undo");
      await press("Undo");
      await expect(markdownShown()).resolves.toBe(HOME);

      await press("Design");
      await press("Redo");
      await expect(markdownShown()).resolves.toBe("# Home page\n\n**Text**\n");
    });

    it("changes a block's kind, makes lists and quotes", async () => {
      await render();
      await openListed("Home page");
      selectText("Text");
      choose("Block kind", "2");
      await press("Bulleted list");
      await expect(markdownShown()).resolves.toBe("# Home page\n\n- ## Text\n");

      await press("Design");
      selectText("Text");
      await press("Bulleted list");
      choose("Block kind", "paragraph");
      await press("Quote");
      await expect(markdownShown()).resolves.toBe("# Home page\n\n> Text\n");
    });

    it("puts tables, rules and code blocks in", async () => {
      await render();
      await openListed("Home page");
      selectText("Text");
      await press("Table…");
      await press("Insert table");
      await press("Rule");
      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\nText\n\n|  |  |  |\n|---|---|---|\n|  |  |  |\n|  |  |  |\n\n---\n"
      );

      await press("Design");
      selectText("Text");
      await press("Code block");
      await expect(markdownShown()).resolves.toContain("```\nText\n```");
    });

    it("splits and joins paragraphs with Enter and Backspace", async () => {
      await render();
      await openListed("Home page");

      const [node] = textNodeOf("Text");

      act(() => {
        document.getSelection()?.setBaseAndExtent(node, 2, node, 2);
      });
      keyDown("Enter");
      await expect(markdownShown()).resolves.toBe("# Home page\n\nTe\n\nxt\n");

      await press("Design");

      const [second] = textNodeOf("xt");

      act(() => {
        document.getSelection()?.setBaseAndExtent(second, 0, second, 0);
      });
      keyDown("Backspace");
      await expect(markdownShown()).resolves.toBe(HOME);
    });

    it("indents a list item with Tab and outdents it with Shift+Tab; elsewhere Tab leaves the page", async () => {
      mockFiles.set(HOME_PATH, "# Home page\n\n- one\n- two\n");
      await render();
      await openListed("Home page");
      caretIn("two", 1);

      expect(keyDown("Tab")).toBe(true);
      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\n- one\n  - two\n"
      );

      await press("Design");
      caretIn("two", 1);

      expect(keyDown("Tab", { shiftKey: true })).toBe(true);
      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\n- one\n- two\n"
      );

      await press("Design");
      caretIn("Home page", 2);

      expect(keyDown("Tab")).toBe(false);
    });

    it("puts a picture in by its Autonomi address", async () => {
      await render();
      await openListed("Home page");
      selectText("Text", 0);
      await press("Picture…");

      expect(container.querySelector(".dialog")?.textContent).toContain(
        PICTURE_NOTE
      );
      expect(field("Autonomi address").placeholder).toBe("Autonomi Address");

      type(field("Alternative text"), "A photo");
      type(field("Autonomi address"), "not an address");
      await press("Insert from Autonomi");

      expect(problem()).toBe(NOT_ADDRESS_TEXT);

      type(field("Autonomi address"), `ant://${PICTURE_ADDRESS}`);
      await press("Insert from Autonomi");
      await expect(markdownShown()).resolves.toBe(
        `# Home page\n\n![A photo](autonomi://${PICTURE_ADDRESS})Text\n`
      );
    });

    it("puts a file of the OS in as a data: URL, with a warning for a big one, and refuses what is no picture", async () => {
      mockBytes.set("/Users/Public/Pictures/dot.png", png());
      mockBytes.set("/Users/Public/Pictures/big.png", png(300 * 1024));
      mockBytes.set(
        "/Users/Public/Documents/notes.txt",
        Buffer.from("plain text")
      );
      await render();
      await openListed("Home page");
      selectText("Text", 0);
      await press("Picture…");
      mockPickFile.mockResolvedValueOnce(["/Users/Public/Documents/notes.txt"]);
      await press("Choose a file of the OS…");

      expect(problem()).toBe(NOT_A_PICTURE_TEXT);

      mockPickFile.mockResolvedValueOnce(["/Users/Public/Pictures/dot.png"]);
      await press("Choose a file of the OS…");

      expect(mockPickFile).toHaveBeenLastCalledWith({
        directory: "/Users/Public/Pictures",
        mode: "open",
        title: "Choose a picture",
        types: [".gif", ".jpeg", ".jpg", ".png", ".svg", ".webp"],
      });
      expect([
        surface().querySelector("img[src^='data:image/png;base64,']") !== null,
        message(),
      ]).toStrictEqual([true, ""]);

      await press("Picture…");
      mockPickFile.mockResolvedValueOnce(["/Users/Public/Pictures/big.png"]);
      await press("Choose a file of the OS…");

      expect(message()).toBe(pictureWarning(300 * 1024));
      await expect(markdownShown()).resolves.toContain(
        `![](data:image/png;base64,${Buffer.from(png(300 * 1024)).toString("base64")})`
      );
    });

    it("links the selected text to a web page, and says what does not work on the network", async () => {
      await render();
      await openListed("Home page");
      selectText("Text");
      await press("Link…");

      expect(container.querySelector(".dialog")?.textContent).toContain(
        LINK_NOTE
      );

      choose("Where it leads", "web");
      type(field("Web address"), "http://example.com/");
      await press("Insert link");

      expect(problem()).toBe(NOT_WEB_TEXT);

      type(field("Web address"), "https://example.com/");
      await press("Insert link");
      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\n[Text](https://example.com/)\n"
      );
    });

    it("links to a heading of the page or to an Autonomi address, and takes a link off", async () => {
      await render();
      await openListed("Home page");
      selectText("Text");
      await press("Link…");
      choose("Where it leads", "heading");
      await press("Insert link");
      await expect(markdownShown()).resolves.toBe(
        "# Home page\n\n[Text](#home-page)\n"
      );

      await press("Design");
      selectText("Text");
      await press("Link…");
      await press("Remove link");
      selectText("Text");
      await press("Link…");
      choose("Where it leads", "autonomi");
      type(field("Autonomi address"), "nope");
      await press("Insert link");

      expect(problem()).toBe(NOT_ADDRESS_TEXT);

      type(field("Autonomi address"), ADDRESS);
      await press("Insert link");
      await expect(markdownShown()).resolves.toBe(
        `# Home page\n\n[Text](autonomi://${ADDRESS})\n`
      );
    });

    it("shows the browser's own rendering in Preview, and takes Markdown typed in the source", async () => {
      await render();
      await openListed("Home page");
      await press("Preview");

      expect(container.querySelector("article.preview h1")?.textContent).toBe(
        "Home page"
      );

      await press("Markdown");

      const source =
        container.querySelector<HTMLTextAreaElement>("textarea.source");

      if (!source) throw new Error("No source");
      type(source, "# Changed\n\n- item\n");

      expect(lastChange()?.name).toBe("Changed");

      await press("Design");

      expect([
        surface().querySelector("h1")?.textContent,
        surface().querySelector("li p")?.textContent,
      ]).toStrictEqual(["Changed", "item"]);
    });
  });

  describe("the Preview", () => {
    it("shows the page's pictures from the network as the browser fetches them, again at once when it comes back, and lets go of them when it goes", async () => {
      mockFiles.set(
        HOME_PATH,
        `# Home page\n\n![Lucky](autonomi://${PICTURE_ADDRESS})\n`
      );
      await render();
      await openListed("Home page");
      await press("Preview");

      const first = container
        .querySelector("article.preview img")
        ?.getAttribute("src");

      await press("Design");

      const revoked = jest.mocked(URL.revokeObjectURL).mock.calls.flat();

      await press("Preview");

      expect(first).toMatch(/^blob:/);
      expect(revoked).toStrictEqual([first]);
      expect(
        container.querySelector("article.preview img")?.getAttribute("src")
      ).toMatch(/^blob:/);
      expect(mockDownload.mock.calls.map(([file]) => file)).toStrictEqual([
        PICTURE_ADDRESS,
      ]);
    });

    it("follows its links as the browser does: a heading scrolled to, an address in a new tab beside its own, a web page outside, the OS's own address as it was", async () => {
      mockFiles.set(
        HOME_PATH,
        `# Home page\n\n[Down](#second-part), [Page](autonomi://${ADDRESS}) and [Web](https://example.com/)\n\n## Second part\n`
      );
      await render();
      await openListed("Home page");
      await press("Preview");

      const kept = [
        await follow("Down"),
        await follow("Page"),
        await follow("Web"),
      ];

      expect(
        jest.mocked(Element.prototype.scrollIntoView).mock.contexts
      ).toStrictEqual([container.querySelector("article.preview h2")]);
      expect(mockOpenPage.mock.calls).toStrictEqual([[ADDRESS, "Page"]]);
      expect(window.open).toHaveBeenCalledWith(
        "https://example.com/",
        "_blank",
        "noopener,noreferrer"
      );
      expect(kept).toStrictEqual([true, true, true]);
    });
  });

  describe("the focus", () => {
    it("comes back to the page after Save as…, at the caret it had", async () => {
      await render();
      await openListed("Home page");
      selectText("xt", 0);
      pickerAnswers([`${WEBSITES_FOLDER}/Copy.md`]);
      await press("Save as…");

      const [text] = textNodeOf("Text");

      expect(document.activeElement).toBe(surface());
      expect(caret()).toStrictEqual([text, 2]);
      expect(mockFiles.get(`${WEBSITES_FOLDER}/Copy.md`)).toBe(HOME);
    });

    it("comes back to the Markdown source after Save as… from it, and with no page open to the button that opened the picker", async () => {
      await render();
      act(() => button("Open…").focus());
      pickerAnswers([]);
      await press("Open…");

      const welcome = document.activeElement;

      await openListed("Home page");
      await markdownShown();
      pickerAnswers([]);
      await press("Save as…");

      expect(welcome).toBe(button("Open…"));
      expect(document.activeElement).toBe(
        container.querySelector("textarea.source")
      );
    });

    it("comes back to the dialog's button when the OS's picker gives no picture, and to the page after one", async () => {
      mockBytes.set("/Users/Public/Pictures/dot.png", png());
      await render();
      await openListed("Home page");
      selectText("Text", 0);
      await press("Picture…");

      const chooser = button("Choose a file of the OS…");

      pickerAnswers([]);
      await click(chooser);

      const cancelled = document.activeElement;

      pickerAnswers(["/Users/Public/Pictures/dot.png"]);
      await click(chooser);

      expect(cancelled).toBe(chooser);
      expect(document.activeElement).toBe(surface());
      expect(surface().querySelector("p[data-path='1'] img")).not.toBeNull();
    });

    it("comes back to the page once the price of a publish is answered", async () => {
      mockSave.mockImplementationOnce(async (save) => {
        await (save as AppPointers.AppPointerSave).confirm({
          total: { atto: "1", text: "0.000001 ANT" },
        } as BackupQuestion);

        return { address: PUBLISHED, id: IDS[0], pointer: MINE };
      });
      mockAskPrice.mockImplementationOnce(
        (_question, _signal, _icon, returnFocus) => {
          dialogTakesFocus();
          returnFocus?.();

          return Promise.resolve(true);
        }
      );
      await render();
      await openListed("Home page");
      selectText("xt", 0);
      await press("Publish as upgradable website");

      const [text] = textNodeOf("Text");

      expect(mockAskPrice).toHaveBeenCalledTimes(1);
      expect([document.activeElement, ...caret()]).toStrictEqual([
        surface(),
        text,
        2,
      ]);
    });
  });

  describe("the Upload to Autonomi button", () => {
    it("uploads the file as written, its record published now, through the OS's upload flow", async () => {
      await render();
      await openListed("Home page");
      await press("Upload to Autonomi");

      const [blob, file, source] = mockStart.mock.calls[0];

      expect(mockStart).toHaveBeenCalledTimes(1);
      expect([file, source, blob.type]).toStrictEqual([
        { contentType: PAGE_CONTENT_TYPE, name: "Home.md", path: HOME_PATH },
        "Site Maker",
        PAGE_CONTENT_TYPE,
      ]);
      expect(blob.size).toBe(Buffer.byteLength(mockFiles.get(HOME_PATH) ?? ""));
      expect(recordOf(HOME_PATH)).toStrictEqual({
        published: expect.stringMatching(ISO_TIME) as string,
        versions: [],
      });
      expect(container.textContent).not.toContain("Unsaved changes.");
    });

    it("bookmarks the page once when it is uploaded, and shows its address with Copy and Open", async () => {
      await render();
      await openListed("Home page");
      await press("Upload to Autonomi");

      const options = mockStart.mock.calls[0][3];

      act(() => options?.onUploaded?.({ address: UPLOADED }));
      act(() => options?.onUploaded?.({ address: UPLOADED }));

      expect(
        browserBookmarks().filter(({ address }) => address === UPLOADED)
      ).toStrictEqual([{ address: UPLOADED, name: "Home page" }]);

      flowState.status = {
        address: UPLOADED,
        copied: false,
        state: "uploaded",
      };
      draw();

      expect(publishing()).toContain("Uploaded. The address of the page:");
      expect([
        container.querySelector<HTMLInputElement>(".publishing input.address")
          ?.value,
        publishing().includes(BOOKMARKED_TEXT),
      ]).toStrictEqual([UPLOADED, true]);

      await press("Copy");
      await press("Open in the Autonomi Browser");

      expect(mockCopyAddress).toHaveBeenCalledTimes(1);
      expect(mockOpenPage).toHaveBeenCalledWith(UPLOADED, "Home page");
    });

    it("puts the record back when the upload comes to nothing", async () => {
      await render();
      await openListed("Home page");
      await press("Upload to Autonomi");

      expect(recordOf(HOME_PATH)?.published).toBeDefined();

      flowState.status = {
        state: "cancelled",
        text: "Upload cancelled. Nothing was paid.",
      };
      draw();
      await tick();

      expect(mockFiles.get(HOME_PATH)).toBe(HOME);
    });
  });

  describe("the publishing buttons", () => {
    it("say how uploading and publishing as an upgradable website differ, in their tooltips, and so does Publish a new version", async () => {
      mockFiles.set(
        NOTES_PATH,
        joinRecord("# Noted\n\nText\n", {
          id: IDS[0],
          lasting: MINE,
          published: WHEN,
          versions: [],
        })
      );
      mockPickFile.mockResolvedValueOnce([NOTES_PATH]);
      await render();
      await openListed("Home page");

      const fresh = [
        button("Upload to Autonomi").title,
        button("Publish as upgradable website").title,
      ];

      await press("Open…");

      expect(fresh).toStrictEqual([
        "Uploads this version of the page: its address always shows exactly this version.",
        "Publishes the page at an address of your own that you can move to each new version: share it once, and readers always get the newest.",
      ]);
      expect([
        button("Publish a new version").title,
        buttons("Publish as upgradable website").length,
      ]).toStrictEqual([
        "Moves your upgradable address to the page as it is now: its address stays the same.",
        0,
      ]);
    });
  });

  describe("the Publish as upgradable website button", () => {
    it("uploads the page and makes its pointer, bookmarked by its upgradable address", async () => {
      await render();
      await openListed("Home page");
      await press("Publish as upgradable website");

      expect(mockSave).toHaveBeenCalledWith(
        expect.objectContaining({
          appId: PAGE_POINTER_APP,
          appName: "Site Maker",
          contentType: PAGE_CONTENT_TYPE,
          id: IDS[0],
          name: "Home.md",
        })
      );
      expect(recordOf(HOME_PATH)).toStrictEqual({
        id: IDS[0],
        lasting: MINE,
        published: expect.stringMatching(ISO_TIME) as string,
        versions: [],
      });
      expect([
        mockAskPrice.mock.calls.length,
        publishingStatus(),
        bookmarked(MINE),
        buttons("Publish a new version").length,
      ]).toStrictEqual([0, `${PUBLISHED_TEXT(MINE)} ${BOOKMARKED_TEXT}`, 1, 1]);
      expect([PUBLISHED_TEXT(MINE), publishing()]).toStrictEqual([
        `Published. Its upgradable address, which always leads to its newest version: ${MINE}`,
        expect.stringContaining(
          `Upgradable address, which always leads to the newest version: ${MINE}`
        ) as string,
      ]);
    });

    it("publishes a new version at the same address, the version before listed, bookmarked once", async () => {
      await render();
      await openListed("Home page");
      await press("Publish as upgradable website");

      const first = recordOf(HOME_PATH);

      await act(() => knownVersion(PUBLISHED));
      mockSave.mockResolvedValue({
        address: PUBLISHED_AGAIN,
        id: IDS[0],
        pointer: MINE,
      });
      typeOver("Text", "Newer text");
      await press("Publish a new version");

      expect(mockSave).toHaveBeenCalledTimes(2);
      expect(mockSave).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: IDS[0] })
      );
      expect(recordOf(HOME_PATH)).toStrictEqual({
        id: IDS[0],
        lasting: MINE,
        published: expect.stringMatching(ISO_TIME) as string,
        versions: [{ address: PUBLISHED, published: first?.published }],
      });
      expect(mockFiles.get(HOME_PATH)).toContain("Newer text");
      expect([publishingStatus(), bookmarked(MINE)]).toStrictEqual([
        PUBLISHED_TEXT(MINE),
        1,
      ]);
    });

    it("publishes a page of another wallet's at an address of its own", async () => {
      mockFiles.set(
        HOME_PATH,
        joinRecord(HOME, {
          id: IDS[0],
          lasting: "b".repeat(64),
          published: WHEN,
          versions: [],
        })
      );
      mockResolve.mockResolvedValue(PUBLISHED);
      mockNewIds = [IDS[1]];
      await render();
      await openListed("Home page");
      await press("Publish a new version");

      expect(mockSave).toHaveBeenCalledWith(
        expect.objectContaining({ id: IDS[1] })
      );
      expect(recordOf(HOME_PATH)).toStrictEqual({
        id: IDS[1],
        lasting: pointerOf(IDS[1]),
        published: expect.stringMatching(ISO_TIME) as string,
        versions: [],
      });
      expect(mockResolve).not.toHaveBeenCalled();
      expect(publishingStatus()).toContain(
        "This page's upgradable address is not one your wallet can move: it was published at a new one of yours."
      );
    });

    it("publishes a page published under Site Maker's first name at a new address of the wallet's own", async () => {
      mockKeys.mockImplementation((app: string, id: string) =>
        Promise.resolve({
          listKey: new Uint8Array(32),
          ownerSeed: new Uint8Array(32),
          pointerAddress:
            app === "os:page-maker" ? pointerOf(id) : pointerOf(`f${id}`),
          wallet: "0x1",
        })
      );
      mockFiles.set(
        HOME_PATH,
        joinRecord(HOME, {
          id: IDS[0],
          lasting: pointerOf(IDS[0]),
          published: WHEN,
          versions: [],
        })
      );
      mockNewIds = [IDS[1]];
      await render();
      await openListed("Home page");
      await press("Publish a new version");

      expect(PAGE_POINTER_APP).toBe("os:site-maker");
      expect(mockSave).toHaveBeenCalledWith(
        expect.objectContaining({ appId: "os:site-maker", id: IDS[1] })
      );
      expect(recordOf(HOME_PATH)?.lasting).toBe(pointerOf(`f${IDS[1]}`));
      expect(publishingStatus()).toContain(NEW_ADDRESS_TEXT);
    });

    it("puts the record back when the publish is stopped, and says nothing was paid", async () => {
      const error = new Error("Cancelled");

      error.name = "AbortError";
      mockSave.mockRejectedValue(error);
      await render();
      await openListed("Home page");
      await press("Publish as upgradable website");

      expect(publishingStatus()).toBe(PUBLISH_CANCELLED_TEXT);
      expect(mockFiles.get(HOME_PATH)).toBe(HOME);
      expect(bookmarked(MINE)).toBe(0);
      expect(buttons("Publish as upgradable website")).toHaveLength(1);
    });

    it("says once that the wallet could not be connected, whether the upload or the publish said it last", async () => {
      const refused = new Error("MetaMask was not detected.");
      const said = connectFailureText(refused);
      const times = (): number => publishing().split(said).length - 1;
      const flowSaysSo = (): void => {
        flowState.status = { state: "failed", text: said };
        draw();
      };

      localStorage.removeItem(CURRENT_USER_KEY);
      mockConnect.mockRejectedValue(refused);
      await render();
      await openListed("Home page");
      await press("Upload to Autonomi");
      flowSaysSo();
      await press("Publish as upgradable website");

      const afterPublish = times();

      await press("Upload to Autonomi");
      flowSaysSo();

      expect(afterPublish).toBe(1);
      expect(times()).toBe(1);
      expect(publishingStatus()).toBe("");
    });

    it("says that a wallet is needed, and how", async () => {
      localStorage.removeItem(CURRENT_USER_KEY);
      mockConnect.mockRejectedValue(new Error("closed"));
      await render();
      await openListed("Home page");

      expect(publishing()).toContain(NO_WALLET_TEXT);

      await press("Publish as upgradable website");

      expect(publishingStatus()).toContain(CONNECT_WALLET_TEXT);
      expect(mockSave).not.toHaveBeenCalled();
      expect(mockFiles.get(HOME_PATH)).toBe(HOME);
    });
  });

  describe("hosted by a tab of the Autonomi Browser", () => {
    it("tells its tab its page's name and unsaved changes, and names no window", async () => {
      await render();

      const welcome = lastChange();

      await openListed("Home page");

      const opened = lastChange();

      typeOver("Text", "Typed words");

      expect([welcome?.name, welcome?.dirty]).toStrictEqual([undefined, false]);
      expect([opened?.name, opened?.dirty]).toStrictEqual(["Home page", false]);
      expect([lastChange()?.name, lastChange()?.dirty]).toStrictEqual([
        "Home page",
        true,
      ]);
      expect(
        [mockTitle, mockUnsaved].map(({ mock }) => mock.calls.length)
      ).toStrictEqual([0, 0]);
    });

    it("asks before its tab lets unsaved changes go, as before another page: Cancel stays, Discard goes on", async () => {
      const leave = jest.fn();

      await render();
      await openListed("Home page");
      await act(() => lastChange()?.askFirst(leave));

      const clean = leave.mock.calls.length;

      typeOver("Text", "Changed");
      await act(() => lastChange()?.askFirst(leave));

      const asked = container.querySelector("[role=alertdialog]")?.textContent;

      await press("Cancel");

      const cancelled = leave.mock.calls.length;

      await act(() => lastChange()?.askFirst(leave));
      await press("Discard");

      expect([clean, cancelled]).toStrictEqual([1, 1]);
      expect(asked).toContain(UNSAVED_QUESTION_TEXT("Home page"));
      expect(leave).toHaveBeenCalledTimes(2);
    });

    it("opens the pages it publishes through its tab, by their titles, and opens no window", async () => {
      mockFiles.set(
        NOTES_PATH,
        joinRecord("# Noted\n\nText\n", {
          id: IDS[0],
          lasting: MINE,
          published: WHEN,
          versions: [],
        })
      );
      mockPickFile.mockResolvedValueOnce([NOTES_PATH]);
      await render();
      await press("Open…");
      await press("Open in the Autonomi Browser");
      await openListed("Home page");
      flowState.status = {
        address: UPLOADED,
        copied: false,
        state: "uploaded",
      };
      draw();
      await press("Open in the Autonomi Browser");

      expect(mockOpenPage.mock.calls).toStrictEqual([
        [MINE, "Noted"],
        [UPLOADED, "Home page"],
      ]);
      expect(
        [mockOpen, mockOpenInBrowser].map(({ mock }) => mock.calls.length)
      ).toStrictEqual([0, 0]);
    });

    it("tells its tab once it is gone", async () => {
      await render();
      act(() => root.unmount());
      root = createRoot(container);

      expect(mockChange).toHaveBeenLastCalledWith(undefined);
    });
  });
});
