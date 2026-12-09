import { act } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import Browser, { NOT_LOADED_PAGE } from "components/apps/Browser";
import { HOME_PAGE } from "components/apps/Browser/config";
import { SETTINGS_LINK_TEXT } from "components/apps/Browser/ConnectionsOffBar";
import {
  NEW_TAB_BAR_CLOSED_KEY,
  NEW_TAB_FEATURES,
  offlineSrcDoc,
} from "components/apps/Browser/functions";
import { NEW_TAB_BAR_HEIGHT } from "components/apps/Browser/StyledNewTabBar";
import { NETWORK_SETTINGS_LABEL } from "components/apps/Marked/OnlineImagesBar";
import { ONLINE_IMAGES_BAR_HEIGHT } from "components/apps/Marked/StyledOnlineImagesBar";
import type * as SettingsOpenerModule from "components/apps/Settings/settingsOpener";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as MenuContext from "contexts/menu";
import { type MenuItem } from "contexts/menu/useMenuContextState";
import type * as ProcessContext from "contexts/process";
import type * as ProcessDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import type * as FileOrigins from "utils/apps/fileOrigins";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


type FakeProcess = { url?: string };

const PID = "Browser";
const TRY = "https://try.autonomi.com/";
const LOCAL_PAGE = "/Users/Public/Desktop/page.html";
const SLOW_PAGE = "https://example.com/page.html";
const ARCHIVED = `https://web.archive.org/web/2024/${TRY}`;
const OWN_PAGES = [
  ["the home page", ""],
  ["the Google bookmark, the home page's address", HOME_PAGE],
  ["a local HTML file", LOCAL_PAGE],
  ["the index of a folder of the OS", "http://localhost/"],
  ["the dino game", "chrome://dino"],
  ["the old site kept in the OS", "http://surf.to/misc"],
];
const NOT_WEB_ADDRESSES = [
  // eslint-disable-next-line no-script-url
  "javascript:alert(1)",
  "data:text/html,<p>hi</p>",
  "blob:https://example.com/0",
  "file:///etc/passwd",
  "about:blank",
  "ftp://example.com/file",
];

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
const mockPrependFileToTitle = jest.fn();
const mockMenuItems: MenuItem[] = [];
const mockContextMenu = jest.fn(
  (getItems: (event?: unknown) => MenuItem[]) => ({
    onContextMenuCapture: () => {
      mockMenuItems.splice(0, mockMenuItems.length, ...getItems());
    },
  })
);
const mockFiles: Record<string, string> = {
  [LOCAL_PAGE]: "<title>A page</title><p>Made here</p>",
};
const heldAnswers = new Map<string, ((found: boolean) => void) | undefined>();
const mockExists = jest.fn((path: string) =>
  heldAnswers.has(path)
    ? new Promise<boolean>((resolve) => {
        heldAnswers.set(path, resolve);
      })
    : Promise.resolve(path === "/" || path in mockFiles)
);
const mockReadFile = jest.fn((path: string) =>
  path in mockFiles
    ? Promise.resolve(Buffer.from(mockFiles[path]))
    : Promise.reject(new Error(`No file ${path}`))
);
const mockReaddir = jest.fn(() => Promise.resolve([] as string[]));
const mockStat = jest.fn((path: string) =>
  Promise.resolve({ isDirectory: () => path === "/", mtimeMs: 0, size: 0 })
);
const mockBlockFor = jest.fn(
  (_path: string): Promise<FileOrigins.OnlineImagesBlock | undefined> =>
    Promise.resolve(undefined)
);
const frameReplace = jest.fn();
const fetchSnapshot = jest.fn(() =>
  Promise.resolve({
    json: () =>
      Promise.resolve({ archived_snapshots: { closest: { url: ARCHIVED } } }),
  })
);

const mockStore = <T,>(listeners: Set<() => void>, get: () => T): T =>
  jest
    .requireActual<typeof ReactModule>("react")
    .useSyncExternalStore((listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }, get);

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  hasProcess: (process) => process !== (mockNoProcess as unknown),
  useProcess: (id: string) =>
    mockStore(
      mockProcessListeners,
      () => mockProcesses[id] ?? mockNoProcess
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      icon: jest.fn(),
      linkElement: jest.fn(),
      open: jest.fn(),
      url: mockSetUrl,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof ProcessDirectory>>(
  "contexts/process/directory",
  () => ({
    __esModule: true,
    default: {
      Browser: { icon: "/System/Icons/chromium.webp" },
    } as unknown as typeof ProcessDirectory.default,
  })
);
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => "",
  useSessionActions: () =>
    ({
      setForegroundId: jest.fn(),
      updateRecentFiles: jest.fn(),
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
}));
jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenu: () => ({}),
  useMenuActions: () =>
    ({ contextMenu: mockContextMenu }) as unknown as ReturnType<
      typeof MenuContext.useMenuActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      exists: (path: string) => mockExists(path),
      readdir: () => mockReaddir(),
      readFile: (path: string) => mockReadFile(path),
      stat: (path: string) => mockStat(path),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
  useFs: () => ({}) as ReturnType<typeof FileSystemContext.useFs>,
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
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));
const mockOpenSettings = jest.fn<void, [string]>();

jest.mock<Partial<typeof SettingsOpenerModule>>(
  "components/apps/Settings/settingsOpener",
  () => ({
    __esModule: true,
    openSettingsAt: (section) => mockOpenSettings(section),
  })
);
jest.mock<Partial<typeof FileOrigins>>("utils/apps/fileOrigins", () => ({
  ...jest.requireActual<typeof FileOrigins>("utils/apps/fileOrigins"),
  onlineImagesBlockFor: (path: string) => mockBlockFor(path),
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

const render = async (url = ""): Promise<void> => {
  mockProcesses[PID] = { url };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <section className="window">
          <Browser id={PID} />
        </section>
      </ThemeProvider>
    );
  });
  await settle();
};

const toolbarButton = (name: string): HTMLButtonElement => {
  const match = container.querySelector<HTMLButtonElement>(
    `nav[aria-label=Toolbar] button[aria-label="${name}"]`
  );

  if (!match) throw new Error(`No toolbar button "${name}"`);

  return match;
};

const newTabButton = (): HTMLButtonElement =>
  toolbarButton("Open in a new tab");

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const typeAddress = async (value: string): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>(
    "input[aria-label='Address and search bar']"
  );

  if (!input) throw new Error("No address bar");

  act(() => {
    input.value = value;
    input.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
    );
  });
  await settle();
};

const chooseProxy = async (...labels: string[]): Promise<void> => {
  await click(toolbarButton("Proxy settings"));

  const item = labels.reduce<MenuItem | undefined>(
    (parent, itemLabel) =>
      (parent ? parent.menu : mockMenuItems)?.find(
        (entry) => entry.label === itemLabel
      ),
    undefined
  );

  if (!item?.action) throw new Error(`No proxy "${labels.join(" > ")}"`);

  act(() => item.action?.());
  await settle();
};

const holdExists = (path: string): ((found: boolean) => Promise<void>) => {
  heldAnswers.set(path, undefined);

  return async (found) => {
    const answer = heldAnswers.get(path);

    heldAnswers.delete(path);
    act(() => answer?.(found));
    await settle();
  };
};

const bars = (): Element[] => {
  const children = [
    ...(container.querySelector("nav[aria-label=Bookmarks]")?.parentElement
      ?.children ?? []),
  ];
  const bookmarks = children.findIndex(
    (element) => element.getAttribute("aria-label") === "Bookmarks"
  );
  const page = children.findIndex((element) => element.tagName === "IFRAME");

  return children.slice(bookmarks + 1, page);
};

const newTabBar = (): Element | undefined =>
  bars().find((bar) => bar.textContent?.includes("refused to connect"));

const barButton = (name: string): HTMLButtonElement => {
  const match = [...(newTabBar()?.querySelectorAll("button") ?? [])].find(
    (element) =>
      (element.getAttribute("aria-label") ?? element.textContent) === name
  );

  if (!match) throw new Error(`No button "${name}" in the bar`);

  return match;
};

const closeBar = async (host = "try.autonomi.com"): Promise<void> =>
  click(barButton(`Close (not shown again for ${host})`));

const connectionsBar = (): Element | undefined =>
  bars().find(
    (bar) =>
      bar.textContent?.includes(INTERNET_OFF_TEXT) &&
      bar.querySelector("button.link")
  );

const pageHeight = (): string => {
  const page = container.querySelector("iframe");

  if (!page) throw new Error("No page");

  return window.getComputedStyle(page).height;
};

const heightUnder = (barHeight: number): string =>
  `calc(100% - ${42 + 37 + barHeight}px)`;

const keptHosts = (): unknown =>
  JSON.parse(localStorage.getItem(NEW_TAB_BAR_CLOSED_KEY) ?? "null");

const storageSpies: jest.SpyInstance[] = [];

const refuseStorage = (): never => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};

const storageFails = (): void => {
  storageSpies.push(
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(refuseStorage),
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(refuseStorage)
  );
};

const remount = async (url: string): Promise<void> => {
  act(() => root.unmount());
  container.remove();
  await settle();
  await render(url);
};

const frameWindow = Object.getOwnPropertyDescriptor(
  HTMLIFrameElement.prototype,
  "contentWindow"
);
const realFetch = globalThis.fetch;
const realOpen = window.open;

describe("the web Browser", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      configurable: true,
      get: () => ({
        addEventListener: jest.fn(),
        location: { replace: frameReplace },
      }),
    });
    Object.assign(globalThis, { fetch: fetchSnapshot });
    Object.assign(window, { open: jest.fn() });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockMenuItems.length = 0;
    heldAnswers.clear();
    localStorage.clear();
  });

  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    await settle();
    storageSpies.splice(0).forEach((spy) => spy.mockRestore());
    mockBlockFor.mockResolvedValue(undefined);
  });

  afterAll(() => {
    if (frameWindow) {
      Object.defineProperty(
        HTMLIFrameElement.prototype,
        "contentWindow",
        frameWindow
      );
    }
    Object.assign(globalThis, { fetch: realFetch });
    Object.assign(window, { open: realOpen });
  });

  describe("its Open in a new tab button", () => {
    it("is a toolbar button between the address bar and the proxy button", async () => {
      await render(TRY);

      const button = newTabButton();

      expect(button.title).toBe("Open in a new tab of your browser");
      expect(button.previousElementSibling?.getAttribute("aria-label")).toBe(
        "Address and search bar"
      );
      expect(button.nextElementSibling?.getAttribute("aria-label")).toBe(
        "Proxy settings"
      );
      expect(button.disabled).toBe(false);
    });

    it("opens the page's own address in a new tab of the user's browser, with no handle on the OS", async () => {
      await render(TRY);
      await click(newTabButton());

      expect(NEW_TAB_FEATURES).toBe("noopener,noreferrer");
      expect(window.open).toHaveBeenCalledTimes(1);
      expect(window.open).toHaveBeenCalledWith(
        TRY,
        "_blank",
        "noopener,noreferrer"
      );
    });

    it.each([
      [["allOrigins"], `https://api.allorigins.win/raw?url=${TRY}`],
      [
        ["The Old Net", "1999"],
        `https://theoldnet.com/get?scripts=true&decode=true&year=1999&url=${TRY}`,
      ],
      [["Wayback Machine"], ARCHIVED],
    ])(
      "opens the address asked for, not the proxy's, for a page shown through %j",
      async (proxy, proxied) => {
        await render();
        await chooseProxy(...proxy);
        await typeAddress(TRY);

        expect(frameReplace).toHaveBeenLastCalledWith(proxied);

        await click(newTabButton());

        expect(window.open).toHaveBeenCalledTimes(1);
        expect(window.open).toHaveBeenCalledWith(
          TRY,
          "_blank",
          "noopener,noreferrer"
        );
      }
    );

    it.each(OWN_PAGES)(
      "is off on %s, one of the Browser's own pages",
      async (_page, url) => {
        await render(url);

        expect(newTabButton().disabled).toBe(true);

        await click(newTabButton());

        expect(window.open).not.toHaveBeenCalled();
      }
    );

    it.each(NOT_WEB_ADDRESSES)(
      "never hands %s to the user's browser",
      async (address) => {
        await render(TRY);
        await typeAddress(address);

        expect(newTabButton().disabled).toBe(true);

        await click(newTabButton());

        expect(window.open).not.toHaveBeenCalled();
      }
    );

    it("is off while the next address is on its way, then opens that page", async () => {
      await render(TRY);

      expect(newTabButton().disabled).toBe(false);

      const found = holdExists(SLOW_PAGE);

      await typeAddress(SLOW_PAGE);

      expect(newTabButton().disabled).toBe(true);

      await found(false);
      await click(newTabButton());

      expect(window.open).toHaveBeenCalledWith(
        SLOW_PAGE,
        "_blank",
        "noopener,noreferrer"
      );
    });

    it("follows the frame when an address asked for first is found last", async () => {
      await render(TRY);

      const webPageFound = holdExists(SLOW_PAGE);
      const localFileFound = holdExists(LOCAL_PAGE);

      await typeAddress(SLOW_PAGE);
      await typeAddress(LOCAL_PAGE);
      await webPageFound(false);
      await localFileFound(true);

      expect(newTabButton().disabled).toBe(true);

      await click(newTabButton());

      expect(window.open).not.toHaveBeenCalled();
    });
  });

  describe("its bar saying why a page may not show", () => {
    it("is under the bookmarks over a web page, alone, with its words and two buttons", async () => {
      await render(TRY);

      expect(bars()).toHaveLength(1);
      expect(newTabBar()?.querySelector("p")?.textContent).toBe(
        "If this page says it refused to connect, the website does not allow being shown inside another page, which is how this Browser shows it."
      );
      expect(
        [...(newTabBar()?.querySelectorAll("button") ?? [])].map(
          (button) => button.getAttribute("aria-label") ?? button.textContent
        )
      ).toStrictEqual([
        "Open in a new tab",
        "Close (not shown again for try.autonomi.com)",
      ]);
      expect(barButton("Open in a new tab").title).toBe(
        "Open in a new tab of your browser"
      );
    });

    it("opens the page's own address in a new tab, as the toolbar's button does", async () => {
      await render();
      await chooseProxy("allOrigins");
      await typeAddress(TRY);
      await click(barButton("Open in a new tab"));

      expect(window.open).toHaveBeenCalledTimes(1);
      expect(window.open).toHaveBeenCalledWith(
        TRY,
        "_blank",
        "noopener,noreferrer"
      );
    });

    it("makes the page shorter by its height while it shows", async () => {
      await render(TRY);

      const bar = newTabBar();

      expect(bar && window.getComputedStyle(bar).height).toBe(
        `${NEW_TAB_BAR_HEIGHT}px`
      );
      expect(pageHeight()).toBe(heightUnder(NEW_TAB_BAR_HEIGHT));

      await closeBar();

      expect(pageHeight()).toBe(heightUnder(0));
    });

    it.each(OWN_PAGES)(
      "is not on %s, one of the Browser's own pages",
      async (_page, url) => {
        await render(url);

        expect(bars()).toHaveLength(0);
      }
    );

    it.each(NOT_WEB_ADDRESSES)("is not over %s", async (address) => {
      await render(TRY);
      await typeAddress(address);

      expect(bars()).toHaveLength(0);
    });

    it("closed, is gone for that host from then on, also in a window opened again", async () => {
      await render(TRY);
      await closeBar();

      expect(bars()).toHaveLength(0);
      expect(newTabButton().disabled).toBe(false);

      await remount(TRY);

      expect(bars()).toHaveLength(0);
    });

    it("closed, still shows for another host", async () => {
      await render(TRY);
      await closeBar();
      await typeAddress("https://example.com/");

      expect(newTabBar()).toBeDefined();

      await typeAddress(`${TRY}page`);

      expect(bars()).toHaveLength(0);
    });

    it("is not shown for a host closed before, in any window", async () => {
      localStorage.setItem(
        NEW_TAB_BAR_CLOSED_KEY,
        JSON.stringify(["try.autonomi.com"])
      );
      await render(TRY);

      expect(bars()).toHaveLength(0);
    });

    it("keeps the 200 host names closed most recently in the OS's storage", async () => {
      localStorage.setItem(
        NEW_TAB_BAR_CLOSED_KEY,
        JSON.stringify(
          Array.from({ length: 200 }, (_, index) => `site-${index}.example`)
        )
      );
      await render(TRY);
      await closeBar();

      const kept = keptHosts() as string[];

      expect(kept).toHaveLength(200);
      expect(kept.at(-1)).toBe("try.autonomi.com");
      expect(kept[0]).toBe("site-1.example");
    });

    it("works on when the OS's storage cannot be used", async () => {
      storageFails();
      await render(TRY);

      expect(newTabBar()).toBeDefined();

      await closeBar();
      await typeAddress("https://example.com/");

      expect(newTabBar()).toBeDefined();

      await typeAddress(TRY);

      expect(bars()).toHaveLength(0);

      await click(newTabButton());

      expect(window.open).toHaveBeenCalledWith(
        TRY,
        "_blank",
        "noopener,noreferrer"
      );
    });

    it("gives way to the online-images bar of a local file made by an app without internet access", async () => {
      mockBlockFor.mockResolvedValue({ appName: "Vim" });
      await render(LOCAL_PAGE);

      expect(bars()).toHaveLength(1);
      expect(bars()[0].textContent).toContain("Load online images");
    });

    it("gives way to the online-images bar when both would show: a web page found after such a file", async () => {
      mockBlockFor.mockResolvedValue({ appName: "Vim" });
      await render(TRY);

      const webPageFound = holdExists(SLOW_PAGE);

      await typeAddress(SLOW_PAGE);
      await typeAddress(LOCAL_PAGE);
      await webPageFound(false);

      expect(bars()).toHaveLength(1);
      expect(bars()[0].textContent).toContain("Load online images");
      expect(pageHeight()).toBe(heightUnder(ONLINE_IMAGES_BAR_HEIGHT));
    });
  });

  describe("under Connections that keep the OS off the internet", () => {
    const OWN_LOCAL_PAGES = OWN_PAGES.filter(
      ([, address]) => address !== "" && address !== HOME_PAGE
    );

    beforeEach(() => {
      loadSettings({ connections: "autonomi" });
    });

    afterEach(() => {
      act(() => resetSettings());
    });

    it.each(["autonomi", "none"])(
      "keeps a web page's place empty under %s, the bar saying why, and sends the frame nowhere",
      async (level) => {
        loadSettings({ connections: level });
        await render(TRY);

        const page = container.querySelector("iframe");

        expect(bars().map((bar) => bar.textContent)).toStrictEqual([
          `${INTERNET_OFF_TEXT}${SETTINGS_LINK_TEXT}`,
        ]);
        expect(page?.getAttribute("srcdoc")).toBe(NOT_LOADED_PAGE);
        expect([
          frameReplace.mock.calls.length,
          page?.hasAttribute("src"),
        ]).toStrictEqual([0, false]);
        expect(newTabButton().disabled).toBe(true);
        expect(pageHeight()).toBe(heightUnder(NEW_TAB_BAR_HEIGHT));
      }
    );

    it("keeps the home page, a search and a page through a proxy off the internet too, asking no proxy", async () => {
      await render();

      const home = connectionsBar() !== undefined;

      await typeAddress("autonomi network");

      const search = connectionsBar() !== undefined;

      await chooseProxy("Wayback Machine");
      await typeAddress(TRY);

      expect([home, search, connectionsBar() !== undefined]).toStrictEqual([
        true,
        true,
        true,
      ]);
      expect(fetchSnapshot).not.toHaveBeenCalled();
      expect(frameReplace).not.toHaveBeenCalled();
    });

    it.each(OWN_LOCAL_PAGES)(
      "still shows its own pages: %s",
      async (_name, address) => {
        await render(address);

        expect(connectionsBar()).toBeUndefined();
        expect(
          container.querySelector("iframe")?.getAttribute("srcdoc")
        ).not.toBe(NOT_LOADED_PAGE);
      }
    );

    it("opens Settings at Network from the bar's link", async () => {
      await render(TRY);

      const link = [
        ...(connectionsBar()?.querySelectorAll("button") ?? []),
      ].find((button) => button.textContent === SETTINGS_LINK_TEXT);

      await click(link as HTMLButtonElement);

      expect(SETTINGS_LINK_TEXT).toBe("Settings › Network");
      expect(mockOpenSettings).toHaveBeenCalledWith("Network");
    });

    it.each([
      ["made by an app without internet access", { appName: "Vim" }],
      ["of the user's own", undefined],
    ])(
      "shows a local file %s without its online content, the bar saying why and opening Settings, not loading it",
      async (_kind, block) => {
        mockBlockFor.mockResolvedValue(block);
        await render(LOCAL_PAGE);

        const srcDoc = container
          .querySelector("iframe")
          ?.getAttribute("srcdoc");
        const [button] = bars()[0].querySelectorAll("button");

        await click(button);

        expect(bars().map((bar) => bar.textContent)).toStrictEqual([
          `${INTERNET_OFF_TEXT}${NETWORK_SETTINGS_LABEL}`,
        ]);
        expect(srcDoc).toBe(offlineSrcDoc(mockFiles[LOCAL_PAGE]));
        expect(mockOpenSettings).toHaveBeenCalledWith("Network");
        expect(container.querySelector("iframe")?.getAttribute("srcdoc")).toBe(
          srcDoc
        );
      }
    );

    it("loads web pages again, with no bar of its own, once Connections are all", async () => {
      await render(TRY);
      act(() => setSetting("connections", "all"));
      await typeAddress("https://example.com/");

      expect(connectionsBar()).toBeUndefined();
      expect(container.querySelector("iframe")?.getAttribute("src")).toBe(
        "https://example.com/"
      );
    });
  });
});
