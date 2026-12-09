import { readFileSync } from "fs";
import { join } from "path";
import ini from "ini";
import { act } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import Marked from "components/apps/Marked";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as UseFilePickerModule from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as MenuContext from "contexts/menu";
import {
  type MenuItem,
  type MenuState,
} from "contexts/menu/useMenuContextState";
import type * as ProcessContext from "contexts/process";
import type * as LinkHandlerModule from "hooks/useLinkHandler";
import defaultTheme from "styles/defaultTheme";
import type * as FileOrigins from "utils/apps/fileOrigins";
import { INTERNET_OFF_TEXT } from "utils/connections";
import type * as Functions from "utils/functions";
import { loadSettings, resetSettings } from "utils/settings";


type FakeProcess = {
  libs?: string[];
  markedHeading?: { occurrence: number; text: string };
  url?: string;
};
type PendingPick = {
  options: FilePickerOptions;
  resolve: (paths: null | string[]) => void;
};

const PID = "Marked";
// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;
const NOTES = "/Users/Public/Documents/notes.md";
const VIM_NOTES = "/Users/Public/Documents/vim.md";
const LOGO_NOTES = "/Users/Public/Documents/logo.md";
const SLOW_NOTES = "/Users/Public/Documents/slow.md";
const DOCS_PAGE = "/System/Ant/docs/autonomi-docs.md";
const DOCS_PICTURES = "/System/Ant/docs/pictures.md";
const FILES: Record<string, string> = {
  "/CREDITS.md": "# Credits\n\nThe projects this OS is made of.",
  [DOCS_PAGE]: [
    "# FAQs",
    "",
    "<table><tr><td><h2>Pay once</h2></td></tr></table>",
    "",
    "## Pay once",
    "",
    "First page.",
    "",
    "# FAQs",
    "",
    "## Pay once",
    "",
    "Second page.",
  ].join("\n"),
  [DOCS_PICTURES]: [
    "# Pictures",
    "",
    "![The network](https://files.gitbook.example/network.png)",
    "",
    '<figure><img src="https://content.gitbook.example/stack.png" alt=""><figcaption><p>The stack</p></figcaption></figure>',
  ].join("\n"),
  [LOGO_NOTES]: "# Mine\n\n![logo](https://example.com/logo.png)",
  [NOTES]: "# Notes\n\nSome **bold** text.",
  [VIM_NOTES]: "# From Vim\n\n![logo](https://example.com/logo.png)",
};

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
let mockMenuState: MenuState;
const mockMenuListeners = new Set<() => void>();
const mockSetMenu = jest.fn((state: MenuState) => {
  mockMenuState = state;
  mockMenuListeners.forEach((listener) => listener());
});
const mockContextMenu = jest.fn((getItems: () => MenuItem[]) => ({
  onContextMenuCapture: (_event?: unknown, rect?: DOMRect) =>
    mockSetMenu({
      items: getItems(),
      x: rect?.x ?? 0,
      y: (rect?.y ?? 0) + (rect?.height ?? 0),
    }),
}));
const mockSlowReads: ((data: Buffer) => void)[] = [];
const mockReadFile = jest.fn((path: string) => {
  if (path === SLOW_NOTES) {
    return new Promise<Buffer>((resolve) => {
      mockSlowReads.push(resolve);
    });
  }

  const text = FILES[path];

  return text === undefined
    ? Promise.reject(new Error(`No file ${path}`))
    : Promise.resolve(Buffer.from(text));
});
const mockWriteFile = jest.fn(() => Promise.resolve(true));
const mockCreatePath = jest.fn(() => Promise.resolve(""));
const mockMkdirRecursive = jest.fn(() => Promise.resolve());
const mockBlockFor = jest.fn((path: string) =>
  Promise.resolve(path === VIM_NOTES ? { appName: "Vim" } : undefined)
);
const mockPicks: PendingPick[] = [];
const mockPickFile = jest.fn(
  (options: FilePickerOptions) =>
    new Promise<null | string[]>((resolve) => {
      mockPicks.push({ options, resolve });
    })
);
const mockOnDrop = jest.fn();
const mockOpenLink = jest.fn();
const mockPrependFileToTitle = jest.fn();
const mockLoadFiles = jest.fn((_files?: string[]) => Promise.resolve());

const mockStore = <T,>(listeners: Set<() => void>, get: () => T): T =>
  jest
    .requireActual<typeof ReactModule>("react")
    .useSyncExternalStore((listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }, get);

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: (id: string) =>
    mockStore(
      mockProcessListeners,
      () => mockProcesses[id] ?? mockNoProcess
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ url: mockSetUrl }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenu: () => mockStore(mockMenuListeners, () => mockMenuState),
  useMenuActions: () =>
    ({
      contextMenu: mockContextMenu,
      setMenu: mockSetMenu,
    }) as unknown as ReturnType<typeof MenuContext.useMenuActions>,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      createPath: mockCreatePath,
      mkdirRecursive: mockMkdirRecursive,
      readFile: mockReadFile,
      writeFile: mockWriteFile,
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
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
jest.mock<Partial<typeof UseFileDropModule>>(
  "components/system/Files/FileManager/useFileDrop",
  () => ({
    __esModule: true,
    default: () => ({ onDragOver: jest.fn(), onDrop: mockOnDrop }),
  })
);
jest.mock<Partial<typeof UseFilePickerModule>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({
    __esModule: true,
    default: () => mockPickFile,
  })
);
jest.mock<Partial<typeof LinkHandlerModule>>("hooks/useLinkHandler", () => ({
  useLinkHandler: () => mockOpenLink,
}));
jest.mock<Partial<typeof FileOrigins>>("utils/apps/fileOrigins", () => ({
  ...jest.requireActual<typeof FileOrigins>("utils/apps/fileOrigins"),
  onlineImagesBlockFor: (path: string) => mockBlockFor(path),
}));
jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  loadFiles: (files?: string[]) => mockLoadFiles(files),
}));

let container: HTMLDivElement;
let root: Root;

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
  more: Pick<FakeProcess, "markedHeading"> = {}
): Promise<void> => {
  mockProcesses[PID] = {
    libs: [
      "/Program Files/Marked/marked.min.js",
      "/Program Files/Marked/purify.min.js",
    ],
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
          <Marked id={PID} />
        </section>
      </ThemeProvider>
    );
  });
  await settle();
};

const query = (selector: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(selector);

const startScreen = (): HTMLElement | null => query("section.start");

const article = (): HTMLElement => {
  const element = query("article");

  if (!element) throw new Error("No page");

  return element;
};

const heading = (): string | undefined =>
  article().querySelector("h1")?.textContent ?? undefined;

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const fileButton = (): HTMLButtonElement => {
  const match = container.querySelector<HTMLButtonElement>("nav button");

  if (!match) throw new Error("No File button");

  return match;
};

const fileInput = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>("input[type=file]");

  if (!input) throw new Error("No file input");

  return input;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const closeMenuAsTheClickReachesIt = (): void => {
  if (mockMenuState.items) act(() => mockSetMenu({}));
};

const pressFile = async (): Promise<void> => {
  act(() => {
    fileButton().dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true })
    );
  });
  closeMenuAsTheClickReachesIt();
  await click(fileButton());
};

const chooseMenuItem = async (label: string): Promise<void> => {
  const item = mockMenuState.items?.find((entry) => entry.label === label);

  if (!item?.action) throw new Error(`No menu item "${label}"`);

  act(() => {
    item.action?.();
    mockSetMenu({});
  });
  await settle();
};

const pickerAnswers = async (paths: null | string[]): Promise<void> => {
  const pending = mockPicks.shift();

  if (!pending) throw new Error("No file picker open");

  act(() => pending.resolve(paths));
  await settle();
};

const localFile = (name: string, text: Promise<string> | string): File => {
  const file = new File([], name, { type: "text/markdown" });

  Object.defineProperty(file, "text", { value: () => Promise.resolve(text) });

  return file;
};

const chooseLocalFile = async (file: File): Promise<void> => {
  Object.defineProperty(fileInput(), "files", {
    configurable: true,
    value: [file],
  });
  act(() => {
    fileInput().dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const focusElsewhere = (): HTMLButtonElement => {
  const elsewhere = document.createElement("button");

  document.body.append(elsewhere);
  act(() => elsewhere.focus());

  return elsewhere;
};

describe("the Marked window", () => {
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
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockMenuState = {};
    mockPicks.length = 0;
    mockSlowReads.length = 0;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.replaceChildren();
  });

  describe("with no file", () => {
    it("shows the start screen in the page's place", async () => {
      await render();

      expect(startScreen()?.getAttribute("aria-label")).toBe(
        "Open a Markdown file"
      );
      expect(
        [...(startScreen()?.querySelectorAll("button") ?? [])].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual(["Open file", "Open local file", "Credits"]);
      expect(startScreen()?.querySelector("p")?.textContent).toBe(
        "or drop a Markdown file here"
      );
      expect(article().hidden).toBe(true);
    });

    it("reads no file and leaves the title as it is", async () => {
      await render();

      expect(mockReadFile).not.toHaveBeenCalled();
      expect(mockPrependFileToTitle).not.toHaveBeenCalled();
    });

    it("lets a drop on it through to the window, which opens what is dropped", async () => {
      await render();
      act(() => {
        startScreen()
          ?.querySelector("p")
          ?.dispatchEvent(
            new Event("drop", { bubbles: true, cancelable: true })
          );
      });

      expect(mockOnDrop).toHaveBeenCalledTimes(1);
    });
  });

  describe("the File menu", () => {
    it("opens under File with Open file, Open local file and Credits, and closes on a second click", async () => {
      await render();
      jest.spyOn(fileButton(), "getBoundingClientRect").mockReturnValue({
        height: 21,
        width: 34,
        x: 2,
        y: 64,
      } as DOMRect);

      await pressFile();

      expect(mockMenuState).toMatchObject({ x: 2, y: 85 });
      expect(mockMenuState.items?.map(({ label }) => label)).toStrictEqual([
        "Open file",
        "Open local file",
        "Credits",
      ]);
      expect(fileButton().getAttribute("aria-expanded")).toBe("true");

      await pressFile();

      expect(fileButton().getAttribute("aria-expanded")).toBe("false");
    });

    it("is the OS's menu bar: a nav named Menu bar, no header", async () => {
      await render();

      expect(fileButton().closest("nav")?.getAttribute("aria-label")).toBe(
        "Menu bar"
      );
      expect(query("header")).toBeNull();
    });

    it("gives the focus back to File before an item runs", async () => {
      await render();

      let focusedAtChooser: Element | undefined;

      jest.spyOn(fileInput(), "click").mockImplementation(() => {
        focusedAtChooser = document.activeElement ?? undefined;
      });
      focusElsewhere();
      await pressFile();
      await chooseMenuItem("Open local file");

      expect(focusedAtChooser).toBe(fileButton());
    });
  });

  describe("opening a file of the OS", () => {
    it("asks the OS's file picker for Markdown and text files, and shows the one chosen", async () => {
      await render();
      await click(button("Open file"));

      expect(mockPickFile).toHaveBeenCalledWith({
        mode: "open",
        types: [".md", ".markdown", ".txt"],
      });

      await pickerAnswers([NOTES]);

      expect(mockSetUrl).toHaveBeenCalledWith(PID, NOTES);
      expect(heading()).toBe("Notes");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("notes.md");
      expect(startScreen()).toBeNull();
    });

    it("is on the File menu too", async () => {
      await render();
      await pressFile();
      await chooseMenuItem("Open file");
      await pickerAnswers([NOTES]);

      expect(mockPickFile).toHaveBeenCalledTimes(1);
      expect(heading()).toBe("Notes");
    });

    it("gives the window the focus back once a file is chosen, on File", async () => {
      await render();
      await click(button("Open file"));
      focusElsewhere();
      await pickerAnswers([NOTES]);

      expect(document.activeElement).toBe(fileButton());
    });

    it("cancelled, changes nothing and gives the focus back to the button that asked", async () => {
      await render();

      const openFile = button("Open file");

      await click(openFile);
      focusElsewhere();
      await pickerAnswers(CANCELLED);

      expect(mockSetUrl).not.toHaveBeenCalled();
      expect(startScreen()).not.toBeNull();
      expect(document.activeElement).toBe(openFile);
    });
  });

  describe("opening a file of this computer", () => {
    it("opens the browser's file chooser for Markdown, from the start screen and the File menu", async () => {
      await render();

      const chooser = jest
        .spyOn(fileInput(), "click")
        .mockReturnValue(undefined);

      await click(button("Open local file"));
      await pressFile();
      await chooseMenuItem("Open local file");

      expect(chooser).toHaveBeenCalledTimes(2);
      expect(fileInput().accept).toBe(".md,.markdown,.txt,text/markdown");
    });

    it("shows a file of this computer from memory, named in the title, the OS's files and url untouched", async () => {
      await render();
      await chooseLocalFile(localFile("trip.md", "# Trip\n\nDay one"));

      expect(heading()).toBe("Trip");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("trip.md");
      expect(startScreen()).toBeNull();
      expect(mockSetUrl).not.toHaveBeenCalled();
      expect(
        [mockCreatePath, mockMkdirRecursive, mockReadFile, mockWriteFile].map(
          ({ mock }) => mock.calls.length
        )
      ).toStrictEqual([0, 0, 0, 0]);
    });

    it("counts the same file chosen again as a new choice", async () => {
      await render();

      const value = jest.spyOn(fileInput(), "value", "set");

      await chooseLocalFile(localFile("trip.md", "# Trip"));

      expect(value).toHaveBeenCalledWith("");
    });

    it("gives the focus to File once chosen from the start screen, which goes", async () => {
      await render();
      focusElsewhere();
      await chooseLocalFile(localFile("trip.md", "# Trip"));

      expect(document.activeElement).toBe(fileButton());
    });

    it("takes the place of a file of the OS, whose url it clears", async () => {
      await render(NOTES);
      await chooseLocalFile(localFile("trip.md", "# Trip"));

      expect(mockSetUrl).toHaveBeenCalledWith(PID, "");
      expect(heading()).toBe("Trip");
      expect(startScreen()).toBeNull();
    });

    it("shows the last file chosen, however slowly an earlier one is read", async () => {
      await render();

      const first = Promise.withResolvers<string>();

      await chooseLocalFile(localFile("first.md", first.promise));
      await chooseLocalFile(localFile("second.md", "# Second"));
      act(() => first.resolve("# First"));
      await settle();

      expect(heading()).toBe("Second");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("second.md");
    });

    it("gives way to a file of the OS asked for while it is still read", async () => {
      await render();

      const trip = Promise.withResolvers<string>();

      await chooseLocalFile(localFile("trip.md", trip.promise));
      await click(button("Credits"));
      act(() => trip.resolve("# Trip"));
      await settle();

      expect(heading()).toBe("Credits");
      expect(mockSetUrl).not.toHaveBeenCalledWith(PID, "");
    });

    it("gives way to a file of the OS for good: cleared, the url brings back the start screen", async () => {
      await render();
      await chooseLocalFile(localFile("trip.md", "# Trip"));
      await pressFile();
      await chooseMenuItem("Credits");

      const shown = heading();

      act(() => mockSetProcess({ url: "" }));
      await settle();

      expect(shown).toBe("Credits");
      expect(startScreen()).not.toBeNull();
      expect(article().innerHTML).toBe("");
    });
  });

  describe("the credits", () => {
    it("shows /CREDITS.md in this window, from the File menu", async () => {
      await render();
      await pressFile();
      await chooseMenuItem("Credits");

      expect(mockSetUrl).toHaveBeenCalledWith(PID, "/CREDITS.md");
      expect(mockReadFile).toHaveBeenCalledWith("/CREDITS.md");
      expect(heading()).toBe("Credits");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("CREDITS.md");
    });

    it("is the start screen's link too, which leaves the focus on File", async () => {
      await render();
      await click(button("Credits"));

      expect(mockSetUrl).toHaveBeenCalledWith(PID, "/CREDITS.md");
      expect(heading()).toBe("Credits");
      expect(document.activeElement).toBe(fileButton());
    });
  });

  describe("the process url", () => {
    it("shows the file a window is opened with, and no start screen", async () => {
      await render(NOTES);

      expect(startScreen()).toBeNull();
      expect(article().hidden).toBe(false);
      expect(article().querySelector("strong")?.textContent).toBe("bold");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("notes.md");
    });

    it("brings the start screen back when cleared: an empty page, no bar, the app's own title", async () => {
      await render(VIM_NOTES);

      const bar = query("[role=status]")?.textContent;

      act(() => mockSetProcess({ url: "" }));
      await settle();

      expect(bar).toContain("made by Vim");
      expect(startScreen()).not.toBeNull();
      expect(query("[role=status]")).toBeNull();
      expect(article().innerHTML).toBe("");
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("");
    });

    it("blocks the online images of a file an app without internet access made, until asked", async () => {
      await render(VIM_NOTES);

      const blocked = article().querySelector("img")?.getAttribute("src");

      await click(button("Load online images"));

      expect(blocked).toBeNull();
      expect(article().querySelector("img")?.getAttribute("src")).toBe(
        "https://example.com/logo.png"
      );
      expect(query("[role=status]")).toBeNull();
      expect(mockBlockFor).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["made by an app without internet access", VIM_NOTES],
      ["of the user's own", LOGO_NOTES],
    ])(
      "shows a file %s without its online images under Connections at autonomi, the bar saying why and opening Settings",
      async (_kind, path) => {
        loadSettings({ connections: "autonomi" });

        try {
          await render(path);
          await click(button("Settings › Network"));

          expect(query("[role=status]")?.textContent).toBe(
            `${INTERNET_OFF_TEXT}Settings › Network`
          );
          expect(
            article().querySelector("img")?.getAttribute("src")
          ).toBeNull();
          expect(button("Settings › Network")).toBeDefined();
        } finally {
          act(() => resetSettings());
        }
      }
    );

    it("shows a file of the user's own with its online images under all, as before", async () => {
      await render(LOGO_NOTES);

      expect(query("[role=status]")).toBeNull();
      expect(article().querySelector("img")?.getAttribute("src")).toBe(
        "https://example.com/logo.png"
      );
    });

    it("opens a file at a heading: the one asked for of that text, never one inside a table", async () => {
      const scrolled: (null | string | undefined)[] = [];

      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value(this: HTMLElement) {
          scrolled.push(this.nextElementSibling?.textContent);
        },
      });
      await render(DOCS_PAGE, {
        markedHeading: { occurrence: 2, text: "Pay once" },
      });
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");

      expect(scrolled).toStrictEqual(["Second page."]);
    });

    it("never loads a picture of Ant's knowledge from the web, under All connections too, and says so without a way to load them", async () => {
      await render(DOCS_PICTURES);

      const loaded = [...article().querySelectorAll("img")].map((image) =>
        image.hasAttribute("src")
      );
      const bar = query("[role=status]");

      expect(loaded).toStrictEqual([false, false]);
      expect(bar?.textContent).toBe(
        "Pictures of the documentation are not loaded from the web."
      );
      expect(bar?.querySelector("button")).toBeNull();
      expect(mockBlockFor).not.toHaveBeenCalledWith(DOCS_PICTURES);
    });

    it("leaves unshown a file still being read when it is cleared", async () => {
      await render(SLOW_NOTES);
      act(() => mockSetProcess({ url: "" }));
      await settle();
      act(() =>
        mockSlowReads.forEach((finish) => finish(Buffer.from("# Late")))
      );
      await settle();

      expect(startScreen()).not.toBeNull();
      expect(article().innerHTML).toBe("");
    });
  });
});

describe("the Start Menu's Marked", () => {
  it("opens the app with no file, the credits no longer forced on the user", () => {
    const { InternetShortcut } = ini.parse(
      readFileSync(
        join(process.cwd(), "public/Users/Public/Start Menu/Marked.url"),
        "utf8"
      )
    ) as { InternetShortcut?: Record<string, string> };

    expect({ ...InternetShortcut }).toStrictEqual({
      BaseURL: "Marked",
      Comment: "Markdown Viewer",
      IconFile: "/System/Icons/marked.webp",
    });
  });
});
