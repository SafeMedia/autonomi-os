import { readFileSync } from "fs";
import { join } from "path";
import {
  TextDecoder as NodeTextDecoder,
  TextEncoder as NodeTextEncoder,
} from "util";


type Handler = (event: Record<string, unknown>) => unknown;
type Progress = { loaded?: number; phase: string; total?: number };
type AutonomiOptions = {
  maxBytes?: number;
  onProgress?: (progress: Progress) => void;
  signal?: AbortSignal;
};
type Head = { contentType: string; size: number };
type Downloaded = Head & { bytes: ArrayBuffer };
type LoadOptions = { data: Uint8Array; swfFileName: string };
type Player = HTMLElement & {
  load: jest.Mock<Promise<void>, [LoadOptions]>;
  pause: jest.Mock;
  play: jest.Mock;
  volume: number;
};

// eslint-disable-next-line unicorn/prefer-module
const PACKS_DIR = join(__dirname, "../../packs");
const ADAPTER = readFileSync(join(PACKS_DIR, "ruffle/adapter.js"), "utf8");
const PAGE = readFileSync(join(PACKS_DIR, "ruffle/index.html"), "utf8");
const PAGE_BODY = (/<body>([\s\S]*)<script/.exec(PAGE) ?? [])[1];
const PAGE_STYLE = (/<style>([\s\S]*)<\/style>/.exec(PAGE) ?? [])[1] ?? "";
const ADDRESS = "0123456789abcdef".repeat(4);
const SWF_TYPE = "application/x-shockwave-flash";
const testWindow = window as unknown as Record<string, unknown>;

const runScript = (source: string): void => {
  // eslint-disable-next-line no-eval
  (0, eval)(source);
};

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 10);
  });

const encode = (text: string): ArrayBuffer =>
  Uint8Array.from(text, (character) => character.codePointAt(0) ?? 0).buffer;
const decode = (bytes: Uint8Array): string => String.fromCodePoint(...bytes);

const file = (name: string, text = "FWS"): Record<string, unknown> => ({
  bytes: encode(text),
  handle: "h1",
  name,
});

const message = (): HTMLElement =>
  document.querySelector("#message") as HTMLElement;
const addressBox = (): HTMLInputElement =>
  document.querySelector("#address") as HTMLInputElement;
const addressForm = (): HTMLFormElement =>
  document.querySelector("#address-form") as HTMLFormElement;
const downloadMode = (): HTMLButtonElement =>
  document.querySelector("#download-mode") as HTMLButtonElement;
const importMode = (): HTMLButtonElement =>
  document.querySelector("#import-mode") as HTMLButtonElement;
const importForm = (): HTMLFormElement =>
  document.querySelector("#import-form") as HTMLFormElement;
const importBox = (): HTMLInputElement =>
  document.querySelector("#import-address") as HTMLInputElement;
const importButton = (): HTMLButtonElement =>
  document.querySelector("#import-button") as HTMLButtonElement;
const chooseCatalog = (): HTMLButtonElement =>
  document.querySelector("#import-file") as HTMLButtonElement;
const statusText = (): string =>
  document.querySelector("#status")?.textContent ?? "";
const loading = (): HTMLElement =>
  document.querySelector("#loading") as HTMLElement;
const loadingText = (): string =>
  document.querySelector("#loading-status")?.textContent ?? "";
const loadingTitle = (): string =>
  document.querySelector("#loading-title")?.textContent ?? "";
const meter = (): HTMLElement =>
  document.querySelector("#loading-meter") as HTMLElement;
const network = (): Record<string, unknown> =>
  (testWindow.os as { autonomi: Record<string, unknown> }).autonomi;

const enterAddress = (text: string): void => {
  if (addressForm().hidden) downloadMode().click();
  addressBox().value = text;
  addressForm().dispatchEvent(new Event("submit", { cancelable: true }));
};

const enterImport = async (text: string): Promise<void> => {
  importBox().value = text;
  importForm().dispatchEvent(new Event("submit", { cancelable: true }));
  await flush();
  await flush();
};

describe("the Flash Player adapter (Ruffle)", () => {
  let handlers: Map<string, Handler>;
  let player: Player;
  let createPlayer: jest.Mock;
  let ruffle: { config?: Record<string, unknown>; newest: () => unknown };
  let error: jest.SpyInstance;
  let head: jest.Mock<Promise<Head>, [string, AutonomiOptions]>;
  let download: jest.Mock<Promise<Downloaded>, [string, AutonomiOptions]>;

  const install = (): void => {
    handlers = new Map();
    player = Object.assign(document.createElement("div"), {
      load: jest.fn<Promise<void>, [LoadOptions]>(() => Promise.resolve()),
      pause: jest.fn(),
      play: jest.fn(),
      volume: 0.8,
    });
    createPlayer = jest.fn(() => player);
    ruffle = { newest: () => ({ createPlayer }) };
    testWindow.RufflePlayer = ruffle;
    head = jest.fn<Promise<Head>, [string, AutonomiOptions]>(() =>
      Promise.resolve({ contentType: SWF_TYPE, size: 3 })
    );
    download = jest.fn<Promise<Downloaded>, [string, AutonomiOptions]>(
      (_address, { onProgress }) => {
        onProgress?.({ loaded: 1, phase: "downloading", total: 3 });

        return Promise.resolve({
          bytes: encode("FWS"),
          contentType: SWF_TYPE,
          size: 3,
        });
      }
    );
    testWindow.os = {
      autonomi: { download, head },
      on: (type: string, handler: Handler) => handlers.set(type, handler),
      request: jest.fn(),
    };
    jest.spyOn(window, "focus").mockImplementation();
    runScript(ADAPTER);
  };

  beforeEach(() => {
    error = jest.spyOn(console, "error").mockReturnValue(undefined);
    document.body.innerHTML = PAGE_BODY;
  });

  afterEach(() => {
    delete testWindow.os;
    delete testWindow.RufflePlayer;
    document.title = "";
    jest.restoreAllMocks();
  });

  it("does nothing without the OS bridge or without Ruffle", () => {
    testWindow.RufflePlayer = { newest: jest.fn() };
    runScript(ADAPTER);

    expect(
      (testWindow.RufflePlayer as { config?: unknown }).config
    ).toBeUndefined();

    testWindow.os = { on: jest.fn(), request: jest.fn() };
    delete testWindow.RufflePlayer;

    expect(() => runScript(ADAPTER)).not.toThrow();
  });

  it("configures Ruffle like the OS window did and listens for files and links", () => {
    install();

    expect(ruffle.config).toStrictEqual({
      allowScriptAccess: false,
      autoplay: "on",
      backgroundColor: "#000000",
      contextMenu: "off",
      letterbox: "on",
      menu: false,
      polyfills: false,
      splashScreen: false,
      unmuteOverlay: "hidden",
    });
    expect([...handlers.keys()].sort()).toStrictEqual([
      "drop",
      "focus",
      "launch",
      "link",
      "media",
      "open-file",
    ]);
    expect(createPlayer).not.toHaveBeenCalled();
  });

  it("shows the drop message when launched without a file", () => {
    install();
    handlers.get("launch")?.({ type: "launch" });

    expect(message().hidden).toBe(false);
    expect(createPlayer).not.toHaveBeenCalled();
    expect(document.title).toBe("");
  });

  it("puts the player in the page and names the window after the movie", () => {
    install();
    handlers.get("launch")?.({ file: file("Game Demo.swf"), type: "launch" });

    expect(createPlayer).toHaveBeenCalledTimes(1);
    expect(player.isConnected).toBe(true);
    expect(message().hidden).toBe(true);
    expect(document.title).toBe("Flash Player - Game Demo");
  });

  it("plays the launched movie from its bytes", () => {
    install();
    handlers.get("launch")?.({ file: file("Game Demo.swf"), type: "launch" });

    const [options] = player.load.mock.calls[0];

    expect(options.data).toBeInstanceOf(Uint8Array);
    expect(decode(options.data)).toBe("FWS");
    expect(options.swfFileName).toBe("Game Demo.swf");
  });

  it("reuses the player for files handed over or dropped later", () => {
    install();
    handlers.get("launch")?.({ file: file("a.swf"), type: "launch" });
    handlers.get("open-file")?.({ file: file("b.spl"), type: "open-file" });
    handlers.get("drop")?.({
      files: [file("c.swf"), file("d.swf")],
      type: "drop",
    });

    expect(createPlayer).toHaveBeenCalledTimes(1);
    expect(player.load).toHaveBeenCalledTimes(3);
    expect(document.title).toBe("Flash Player - c");
  });

  it("ignores events without a usable file", () => {
    install();
    handlers.get("open-file")?.({ type: "open-file" });
    handlers.get("drop")?.({ files: [], type: "drop" });
    handlers.get("drop")?.({
      files: [{ bytes: "x", name: "e.swf" }],
      type: "drop",
    });
    handlers.get("drop")?.({ type: "drop" });

    expect(createPlayer).not.toHaveBeenCalled();
  });

  it("keeps names to one path segment", () => {
    install();
    handlers.get("launch")?.({
      file: file(String.raw`../x/y\z.swf`),
      type: "launch",
    });

    expect(player.load.mock.calls[0][0].swfFileName).toBe(".._x_y_z.swf");
  });

  it("logs a movie Ruffle refuses instead of throwing", async () => {
    install();
    player.load.mockRejectedValue(new Error("bad swf"));
    handlers.get("launch")?.({ file: file("broken.swf"), type: "launch" });
    await flush();

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not load broken.swf: bad swf")
    );
  });

  it("pauses and resumes the player on the OS media commands", () => {
    install();
    handlers.get("media")?.({ command: "pause", type: "media" });

    expect(player.pause).not.toHaveBeenCalled();

    handlers.get("launch")?.({ file: file("a.swf"), type: "launch" });
    handlers.get("media")?.({ command: "pause", type: "media" });
    handlers.get("media")?.({ command: "play", type: "media" });
    handlers.get("media")?.({ command: "bogus", type: "media" });

    expect(player.pause).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it("mutes once and restores the volume on unmute", () => {
    install();
    handlers.get("launch")?.({ file: file("a.swf"), type: "launch" });
    handlers.get("media")?.({ command: "mute", type: "media" });
    handlers.get("media")?.({ command: "mute", type: "media" });

    expect(player.volume).toBe(0);

    handlers.get("media")?.({ command: "unmute", type: "media" });

    expect(player.volume).toBe(0.8);

    handlers.get("media")?.({ command: "unmute", type: "media" });

    expect(player.volume).toBe(0.8);
  });

  it("focuses the player when the window comes to the front", () => {
    install();
    handlers.get("focus")?.({ type: "focus" });
    handlers.get("launch")?.({ file: file("a.swf"), type: "launch" });

    const focus = jest.spyOn(player, "focus");

    handlers.get("focus")?.({ type: "focus" });

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  describe("a movie from its Autonomi address", () => {
    it("names the bar's buttons: Upload to Autonomi, Download from Autonomi, Import Flash catalog, Catalogs, Folder…", () => {
      install();

      expect(
        [...document.querySelectorAll(".bar button")].map(({ textContent }) =>
          textContent?.trim()
        )
      ).toStrictEqual([
        "Upload to Autonomi",
        "Download from Autonomi",
        "Import Flash catalog",
        "Catalogs",
        "Folder…",
      ]);
    });

    it("keeps the address box out of the drop message until Download from Autonomi is pressed, then shows it, focused, and hides it again", () => {
      install();
      handlers.get("launch")?.({ type: "launch" });

      expect([
        message().hidden,
        addressForm().hidden,
        downloadMode().hidden,
        downloadMode().getAttribute("aria-pressed"),
      ]).toStrictEqual([false, true, false, "false"]);

      downloadMode().click();

      expect([
        addressForm().hidden,
        downloadMode().getAttribute("aria-pressed"),
        document.activeElement,
        addressBox().placeholder,
      ]).toStrictEqual([false, "true", addressBox(), "Autonomi Address"]);

      downloadMode().click();

      expect([
        addressForm().hidden,
        downloadMode().getAttribute("aria-pressed"),
      ]).toStrictEqual([true, "false"]);
    });

    it("focuses the address box again on ◀ Library while its row is shown", () => {
      install();
      handlers.get("launch")?.({ type: "launch" });
      downloadMode().click();
      handlers.get("open-file")?.({ file: file("a.swf"), type: "open-file" });
      addressBox().blur();
      (document.querySelector("#back") as HTMLButtonElement).click();

      expect([message().hidden, document.activeElement]).toStrictEqual([
        false,
        addressBox(),
      ]);
    });

    it("refuses text that is no address, asking again, with nothing asked of the OS", () => {
      install();
      enterAddress("not an address");

      expect(statusText()).toBe(
        "That is not an Autonomi address: 64 hex digits, or an autonomi:// link."
      );
      expect(head).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(addressBox());
    });

    it("asks the file's size, downloads it with its progress shown, and plays it as soon as it has arrived", async () => {
      install();
      enterAddress(ADDRESS);

      expect([loading().hidden, loadingTitle(), loadingText()]).toStrictEqual([
        false,
        "01234567…cdef",
        "Finding the file on the Autonomi network…",
      ]);
      expect(head).toHaveBeenCalledWith(ADDRESS, {
        signal: expect.any(AbortSignal) as AbortSignal,
      });
      await flush();

      expect(download.mock.calls[0][0]).toBe(ADDRESS);
      expect(download.mock.calls[0][1].maxBytes).toBe(256 * 1024 * 1024);
      expect(player.load).toHaveBeenCalledWith({
        data: new Uint8Array(encode("FWS")),
        swfFileName: "0123456789ab.swf",
      });
    });

    it("takes the address as a link, in either case, with 0x, and names the window by it", async () => {
      install();
      enterAddress(`  ant://0x${ADDRESS.toUpperCase()}/ `);
      await flush();

      expect(head.mock.calls[0][0]).toBe(ADDRESS);
      expect([message().hidden, statusText(), document.title]).toStrictEqual([
        true,
        "",
        "Flash Player - 0123456789ab",
      ]);
    });

    it("shows how far the download is", async () => {
      install();
      download.mockImplementation((_address, { onProgress }) => {
        onProgress?.({ loaded: 1, phase: "downloading", total: 4 });
        onProgress?.({ loaded: 3, phase: "downloading", total: 4 });

        return new Promise(() => {
          // empty
        });
      });
      enterAddress(ADDRESS);
      await flush();

      expect([
        loadingText(),
        meter().getAttribute("aria-valuenow"),
      ]).toStrictEqual(["Downloading… 75%", "75"]);
    });

    it("refuses a file that is no Flash movie, by its first bytes, and plays nothing", async () => {
      install();
      download.mockResolvedValue({
        bytes: encode("PK\u0003\u0004"),
        contentType: "application/zip",
        size: 4,
      });
      enterAddress(ADDRESS);
      await flush();

      expect(loadingText()).toBe(
        "The file at that address is not a Flash movie (a SWF or SPL file)."
      );
      expect(player.load).not.toHaveBeenCalled();
    });

    it("refuses a file over 256 MB from its size alone, with no download", async () => {
      install();
      head.mockResolvedValue({
        contentType: SWF_TYPE,
        size: 300 * 1024 * 1024,
      });
      enterAddress(ADDRESS);
      await flush();

      expect(loadingText()).toBe(
        "The file is 300 MB; the Flash Player plays files up to 256 MB."
      );
      expect(download).not.toHaveBeenCalled();
    });

    it("shows the OS's reason when the download fails, and says nothing of one it cancelled itself", async () => {
      install();
      download.mockRejectedValue(
        new Error("No file was found at that address")
      );
      enterAddress(ADDRESS);
      await flush();

      expect(loadingText()).toBe("No file was found at that address");

      const cancelled = Object.assign(new Error("The request was cancelled"), {
        code: "cancelled",
      });

      download.mockRejectedValue(cancelled);
      enterAddress(ADDRESS);
      await flush();

      expect(loadingText()).toBe("Finding the file on the Autonomi network…");
    });

    it("stops the download running when another address is entered", async () => {
      install();
      download.mockImplementation(
        (_address, { signal }) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener("abort", () =>
              reject(
                Object.assign(new Error("The request was cancelled"), {
                  code: "cancelled",
                })
              )
            );
          })
      );
      enterAddress(ADDRESS);
      await flush();
      enterAddress(ADDRESS.replaceAll("0", "f"));
      await flush();

      expect(download.mock.calls[0][1].signal?.aborted).toBe(true);
      expect(download).toHaveBeenCalledTimes(2);
    });

    it("hides Download from Autonomi and the address boxes on an OS whose bridge cannot download, leaving a catalog to import from a file", () => {
      handlers = new Map();
      testWindow.RufflePlayer = { newest: () => ({ createPlayer: jest.fn() }) };
      testWindow.os = {
        on: (type: string, handler: Handler) => handlers.set(type, handler),
        request: jest.fn(),
      };
      runScript(ADAPTER);

      expect([
        addressForm().hidden,
        downloadMode().hidden,
        importMode().hidden,
        importBox().hidden,
        importButton().hidden,
        chooseCatalog().hidden,
      ]).toStrictEqual([true, true, false, true, true, false]);

      importMode().click();

      expect([importForm().hidden, document.activeElement]).toStrictEqual([
        false,
        chooseCatalog(),
      ]);
    });

    it("hides Import Flash catalog too on an OS with neither the network nor the open dialog", () => {
      testWindow.RufflePlayer = { newest: () => ({ createPlayer: jest.fn() }) };
      testWindow.os = { on: jest.fn() };
      runScript(ADAPTER);

      expect([importMode().hidden, importForm().hidden]).toStrictEqual([
        true,
        true,
      ]);
    });
  });
});

const catalogText = (
  title: string,
  movies: unknown[],
  kind = "flash"
): string => JSON.stringify({ kind, movies, title, version: 1 });

const catalog = (title: string, movies: unknown[]): Uint8Array =>
  new NodeTextEncoder().encode(catalogText(title, movies));

const untitledCatalog = (movies: unknown[]): Uint8Array =>
  new NodeTextEncoder().encode(
    JSON.stringify({ kind: "flash", movies, version: 1 })
  );

const pickedFile = (
  name: string,
  bytes: Uint8Array
): Record<string, unknown> => ({
  bytes: Uint8Array.from(bytes).buffer,
  handle: `h:${name}`,
  name,
});

// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;

const headings = (): string[] =>
  [...document.querySelectorAll("#shelves h2")].map(
    ({ textContent }) => textContent ?? ""
  );

const press = async (selector: string): Promise<void> => {
  (document.querySelector(selector) as HTMLButtonElement).click();
  await flush();
  await flush();
};

type DefaultCatalog = {
  address?: string;
  from: string;
  id: string;
  kind: string;
  text: string;
  title: string;
};
type Changed = Promise<{ ok: boolean }>;
type FakeCatalogs = {
  change: () => void;
  defaults: jest.Mock<Promise<(DefaultCatalog & { hidden: boolean })[]>, []>;
  edit?: jest.Mock<Changed, [string]>;
  hidden: Set<string>;
  hide: jest.Mock<Changed, [string]>;
  onChange: jest.Mock<() => void, [() => void]>;
  show: jest.Mock<Changed, [string]>;
};

const fakeCatalogs = (
  catalogs: DefaultCatalog[],
  hiddenIds: string[] = [],
  withEdit = true
): FakeCatalogs => {
  const hidden = new Set(hiddenIds);
  const listeners = new Set<() => void>();
  const change = (): void => {
    for (const listener of listeners) listener();
  };
  const setHidden = (id: string, hide: boolean): Changed => {
    if (hide) hidden.add(id);
    else hidden.delete(id);
    change();

    return Promise.resolve({ ok: true });
  };

  const api: FakeCatalogs = {
    change,
    defaults: jest.fn(() =>
      Promise.resolve(
        catalogs.map((entry) => ({ ...entry, hidden: hidden.has(entry.id) }))
      )
    ),
    edit: jest.fn<Changed, [string]>(() => Promise.resolve({ ok: true })),
    hidden,
    hide: jest.fn((id: string) => setHidden(id, true)),
    onChange: jest.fn((listener: () => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    }),
    show: jest.fn((id: string) => setHidden(id, false)),
  };

  if (!withEdit) delete api.edit;

  return api;
};

const OTHER = "fedcba9876543210".repeat(4);
const THIRD = "0f".repeat(32);
const COVER = "data:image/jpeg;base64,TFVOQVI=";
const openFlash = (): DefaultCatalog => ({
  from: "os",
  id: "open-flash",
  kind: "flash",
  text: catalogText("Open Flash", [
    { cover: COVER, source: { address: OTHER }, title: "Lunar Lander" },
    { source: { address: THIRD }, title: "Iceway" },
  ]),
  title: "Open Flash",
});
const OPEN_FLASH_AT = "ad".repeat(32);
const openFlashAt = (): DefaultCatalog => ({
  ...openFlash(),
  address: OPEN_FLASH_AT,
});
const moreFlash = (): DefaultCatalog => ({
  from: "os",
  id: "more-flash",
  kind: "flash",
  text: catalogText("More Flash", [
    { source: { address: ADDRESS }, title: "Space Game" },
  ]),
  title: "More Flash",
});

const scroller = (): HTMLElement =>
  document.querySelector(".screen") as HTMLElement;

const shelfOf = (name: string): Element | undefined =>
  [...document.querySelectorAll("#shelves section")].find(
    (shelf) => (shelf as HTMLElement).dataset.file === name
  );

const layOut = (top: number): jest.SpyInstance => {
  jest
    .spyOn(scroller(), "getBoundingClientRect")
    .mockReturnValue({ top: 100 } as DOMRect);

  return jest
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue({ top } as DOMRect);
};

const json = (text: string): Uint8Array => new NodeTextEncoder().encode(text);

const hiddenLine = (): HTMLDetailsElement =>
  document.querySelector("#hidden-catalogs") as HTMLDetailsElement;
const hiddenSummary = (): HTMLElement =>
  document.querySelector("#hidden-catalogs summary") as HTMLElement;
const hiddenTitles = (): string[] =>
  [...document.querySelectorAll("#hidden-catalogs li span")].map(
    ({ textContent }) => textContent ?? ""
  );

const catalogsView = (): HTMLElement =>
  document.querySelector("#catalogs") as HTMLElement;
const catalogsMode = (): HTMLButtonElement =>
  document.querySelector("#catalogs-mode") as HTMLButtonElement;
const backToLibrary = (): HTMLButtonElement =>
  document.querySelector("#catalogs .shelf-head button") as HTMLButtonElement;
const shelvesBlock = (): HTMLElement =>
  document.querySelector("#shelves") as HTMLElement;
const setupBlock = (): HTMLElement =>
  document.querySelector("#setup") as HTMLElement;
const viewHeadings = (): string[] =>
  [...document.querySelectorAll("#catalogs h2")].map(
    ({ textContent }) => textContent ?? ""
  );
const rowsOf = (group = "Catalogs"): [string, string, string[]][] =>
  [
    ...document.querySelectorAll(`#catalogs section[aria-label='${group}'] li`),
  ].map((row) => [
    row.querySelector(".name")?.textContent ?? "",
    row.querySelector(".where")?.textContent ?? "",
    [...row.querySelectorAll("button")].map(
      ({ textContent }) => textContent ?? ""
    ),
  ]);
const question = (): HTMLElement | null =>
  document.querySelector("#catalogs .question");
const playButton = (): HTMLButtonElement =>
  document.querySelector("#loading-play") as HTMLButtonElement;
const cardButtons = (): string[] =>
  [...document.querySelectorAll<HTMLButtonElement>("#loading .actions button")]
    .filter(({ hidden }) => !hidden)
    .map(({ textContent }) => textContent ?? "");
const barButtons = (): string[] =>
  [...document.querySelectorAll<HTMLButtonElement>("#playbar button")]
    .filter(({ hidden }) => !hidden)
    .map(({ textContent }) => textContent ?? "");
const coverShown = (): string =>
  document.querySelector("#loading-cover img")?.getAttribute("src") ?? "";
const playerShown = (): boolean =>
  [...document.body.children].some((element) => element.shadowRoot !== null);
const linkShelf = (): HTMLElement | null =>
  document.querySelector("#shelves section[data-link]");
const linkNote = (): string =>
  linkShelf()?.querySelector(".from-link span")?.textContent ?? "";
const linkButtons = (): string[] =>
  [
    ...(linkShelf()?.querySelectorAll<HTMLButtonElement>(".from-link button") ??
      []),
  ].map(({ textContent }) => textContent ?? "");
const linkText = (): string =>
  linkShelf()?.querySelector(".empty")?.textContent ?? "";
const defaultShelfOf = (id: string): Element | undefined =>
  [...document.querySelectorAll("#shelves section")].find(
    (shelf) => (shelf as HTMLElement).dataset.default === id
  );

const countLinkShelves = (): (() => number) => {
  let drawn = 0;
  const count = (records: MutationRecord[]): void => {
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (node instanceof HTMLElement && node.dataset.link !== undefined) {
          drawn += 1;
        }
      }
    }
  };
  const observer = new MutationObserver(count);

  observer.observe(shelvesBlock(), { childList: true });

  return () => {
    count(observer.takeRecords());
    observer.disconnect();

    return drawn;
  };
};

const openingView = (): HTMLElement =>
  document.querySelector("#opening") as HTMLElement;
const openingLine = (): HTMLElement =>
  document.querySelector("#opening-text") as HTMLElement;

const countOpenings = (): (() => number) => {
  const view = openingView();
  const hiddenBefore: boolean[] = [];
  const note = (records: MutationRecord[]): void => {
    for (const { oldValue } of records) {
      hiddenBefore.push(oldValue !== null);
    }
  };
  const observer = new MutationObserver(note);

  observer.observe(view, {
    attributeFilter: ["hidden"],
    attributeOldValue: true,
  });

  return () => {
    note(observer.takeRecords());
    observer.disconnect();

    return hiddenBefore.filter(
      (hidden, at) => hidden && !(hiddenBefore[at + 1] ?? view.hidden)
    ).length;
  };
};

const holdDefaults = (catalogs: FakeCatalogs): (() => void) => {
  const give = catalogs.defaults.getMockImplementation();
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = () => resolve();
  });

  catalogs.defaults.mockImplementation(async () => {
    await held;

    return give ? give() : [];
  });

  return () => release?.();
};

describe("the Flash Player's library", () => {
  const FOLDER = "/Users/Public/Documents/Flash";
  let handlers: Map<string, Handler>;
  let files: Map<string, Uint8Array>;
  let load: jest.Mock;
  let upload: jest.Mock;
  let pick: jest.Mock;
  let remove: jest.Mock;
  let request: jest.Mock;
  let picks: (null | Record<string, unknown>)[];
  let pointer: { resolve: jest.Mock } | undefined;
  let share: { open: jest.Mock } | undefined;
  let networkHead: jest.Mock;
  let networkDownload: jest.Mock;
  let catalogsAt: Map<string, Uint8Array>;

  const fakeFolder = {
    delete: (path: string) => remove(path) as Promise<unknown>,
    fileHandle: (path: string) =>
      Promise.resolve({ handle: `h:${path}`, name: path }),
    folder: FOLDER,
    list: () =>
      Promise.resolve(
        [...files.entries()].map(([name, bytes]) => ({
          kind: "file",
          name,
          size: bytes.length,
        }))
      ),
    read: (path: string) => {
      const bytes = files.get(path);

      return bytes
        ? Promise.resolve({
            bytes: Uint8Array.from(bytes).buffer,
            size: bytes.length,
          })
        : Promise.reject(
            Object.assign(new Error("Not found"), { code: "not-found" })
          );
    },
    write: (path: string, bytes: ArrayBuffer) => {
      files.set(path, new Uint8Array(bytes));

      return Promise.resolve({ written: true });
    },
  };

  const textOf = (name: string): string =>
    new NodeTextDecoder().decode(files.get(name));
  const networkAsked = (): number[] => [
    networkHead.mock.calls.length,
    networkDownload.mock.calls.length,
  ];
  const hearLink = async (link: Record<string, unknown>): Promise<void> => {
    handlers.get("link")?.({ link, type: "link" });
    await flush();
  };
  const shared = (): unknown[] => share?.open.mock.calls ?? [];

  const launch = async (
    granted = true,
    catalogs?: FakeCatalogs,
    launchFile?: Record<string, unknown>,
    more: Record<string, unknown> = {}
  ): Promise<void> => {
    handlers = new Map();
    load = jest.fn(() => Promise.resolve());

    const player = Object.assign(document.createElement("div"), {
      load,
      pause: jest.fn(),
      play: jest.fn(),
      volume: 1,
    });
    const screen = Object.assign(document.createElement("canvas"), {
      height: 400,
      width: 550,
    });

    player.attachShadow({ mode: "open" }).append(screen);

    testWindow.RufflePlayer = {
      newest: () => ({ createPlayer: () => player }),
    };
    networkDownload = jest.fn((address: string) => {
      const served = catalogsAt.get(address);

      return Promise.resolve(
        served
          ? {
              bytes: Uint8Array.from(served).buffer,
              contentType: "application/json",
              size: served.length,
            }
          : { bytes: encode("CWS1"), contentType: SWF_TYPE, size: 4 }
      );
    });
    networkHead = jest.fn((address: string) => {
      const served = catalogsAt.get(address);

      return Promise.resolve(
        served
          ? { contentType: "application/json", size: served.length }
          : { contentType: SWF_TYPE, size: 4 }
      );
    });
    testWindow.os = {
      autonomi: {
        download: networkDownload,
        head: networkHead,
        upload,
        ...(pointer ? { pointer } : {}),
      },
      catalogs,
      folders: { pick },
      on: (type: string, handler: Handler) => handlers.set(type, handler),
      ready: Promise.resolve({
        grants: { folders: granted ? [fakeFolder] : [] },
      }),
      request,
      ...(share ? { share } : {}),
    };
    jest.spyOn(window, "focus").mockImplementation();
    runScript(ADAPTER);
    await flush();
    handlers.get("launch")?.({
      ...(launchFile ? { file: launchFile } : {}),
      ...more,
    });
    await flush();
  };

  beforeEach(() => {
    jest.spyOn(console, "error").mockReturnValue(undefined);
    document.body.innerHTML = PAGE_BODY;
    localStorage.clear();
    testWindow.TextEncoder = NodeTextEncoder;
    testWindow.TextDecoder = NodeTextDecoder;
    files = new Map([
      [
        "Arcade.json",
        catalog("Arcade", [
          { source: { address: ADDRESS }, title: "Space Game" },
        ]),
      ],
      ["notes.txt", encode("notes") as unknown as Uint8Array],
      ["pong.swf", new Uint8Array(encode("FWSpong"))],
    ]);
    upload = jest.fn(() =>
      Promise.resolve({ address: ADDRESS, known: false, size: 7 })
    );
    pick = jest.fn(() => Promise.resolve(fakeFolder));
    remove = jest.fn((path: string) => {
      files.delete(path);

      return Promise.resolve({ deleted: true });
    });
    picks = [];
    pointer = undefined;
    share = {
      open: jest.fn(() => Promise.resolve({ url: "?app=flash" })),
    };
    catalogsAt = new Map();
    request = jest.fn((method: string) =>
      Promise.resolve(
        method === "pick.open" ? (picks.shift() ?? CANCELLED) : CANCELLED
      )
    );
  });

  afterEach(() => {
    delete testWindow.os;
    delete testWindow.RufflePlayer;
    jest.restoreAllMocks();
  });

  it("asks for a folder first when none is granted, through the OS's folder picker", async () => {
    await launch(false);

    expect((document.querySelector("#setup") as HTMLElement).hidden).toBe(
      false
    );
    await press("#setup-folder");
    expect(pick).toHaveBeenCalledWith(
      expect.objectContaining({ suggested: FOLDER })
    );
    expect(headings()).toContain("Your Flash files (1)");
  });

  it("shows each Flash catalog of the folder and the folder's movies as tiles, and plays one on a click, then lists it as played", async () => {
    await launch();

    expect(headings()).toStrictEqual(["Arcade (1)", "Your Flash files (1)"]);
    await press("button[title='Play pong']");
    expect(load).toHaveBeenCalledWith(
      expect.objectContaining({ swfFileName: "pong.swf" })
    );
    expect((document.querySelector("#playbar") as HTMLElement).hidden).toBe(
      false
    );

    await press("#back");
    expect(headings()[0]).toBe("Recently played (1)");
  });

  it("shows a loading screen at once for a movie of a catalog: its cover and title, how far it has got, and for how long", async () => {
    const cover = "data:image/jpeg;base64,Q09WRVI=";

    files.set(
      "Arcade.json",
      catalog("Arcade", [
        { cover, source: { address: ADDRESS }, title: "Space Game" },
      ])
    );
    await launch();
    network().download = (
      _address: string,
      { onProgress }: AutonomiOptions
    ) => {
      onProgress?.({ loaded: 2, phase: "downloading", total: 4 });

      return new Promise(() => {
        // empty
      });
    };
    jest.useFakeTimers();
    (
      document.querySelector(
        "button[title='Play Space Game']"
      ) as HTMLButtonElement
    ).click();

    expect([message().hidden, loading().hidden, loadingTitle()]).toStrictEqual([
      true,
      false,
      "Space Game",
    ]);
    expect(
      document.querySelector("#loading-cover img")?.getAttribute("src")
    ).toBe(cover);

    await jest.advanceTimersByTimeAsync(2100);
    jest.useRealTimers();

    expect([
      loadingText(),
      meter().getAttribute("aria-valuenow"),
      document.querySelector("#loading-time")?.textContent,
    ]).toStrictEqual(["Downloading… 50%", "50", "2 s"]);
    expect(document.querySelector("#loading-hint")?.textContent).toContain(
      "kept in your Flash folder"
    );
  });

  it("stops the download on Cancel, back in the library as it was left, and plays nothing of a file that arrives after", async () => {
    let arrive: ((value: Downloaded) => void) | undefined;
    let signal: AbortSignal | undefined;

    await launch();
    network().download = (_address: string, options: AutonomiOptions) => {
      ({ signal } = options);

      return new Promise<Downloaded>((resolve) => {
        arrive = resolve;
      });
    };
    (
      document.querySelector(
        "button[title='Play Space Game']"
      ) as HTMLButtonElement
    ).focus();
    await press("button[title='Play Space Game']");
    await press("#loading-cancel");
    arrive?.({ bytes: encode("CWS1"), contentType: SWF_TYPE, size: 4 });
    await flush();

    expect([loading().hidden, message().hidden, signal?.aborted]).toStrictEqual(
      [true, false, true]
    );
    expect(load).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      document.querySelector("button[title='Play Space Game']")
    );
  });

  it("says on the loading screen why a movie could not be downloaded, and downloads it again on Try again", async () => {
    await launch();

    const download = jest
      .fn()
      .mockRejectedValueOnce(
        new Error("The nodes that hold the file were busy")
      )
      .mockResolvedValue({
        bytes: encode("CWS1"),
        contentType: SWF_TYPE,
        size: 4,
      });

    network().download = download;
    await press("button[title='Play Space Game']");

    expect([
      loadingText(),
      (document.querySelector("#loading-retry") as HTMLElement).hidden,
      document.querySelector("#loading-cancel")?.textContent,
    ]).toStrictEqual([
      "The nodes that hold the file were busy",
      false,
      "◀ Library",
    ]);

    await press("#loading-retry");

    expect(download).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledWith(
      expect.objectContaining({ swfFileName: "Space Game.swf" })
    );
  });

  it("plays a catalog's movie from the copy kept in the folder, which is not listed again among the folder's files, and lists it as played with its catalog's cover", async () => {
    const cover = "data:image/jpeg;base64,Q09WRVI=";
    const head = jest.fn();

    files.set(
      "Arcade.json",
      catalog("Arcade", [
        { cover, source: { address: ADDRESS }, title: "Space Game" },
      ])
    );
    files.set(`${ADDRESS.slice(0, 12)}.swf`, new Uint8Array(encode("CWS1")));
    await launch();
    network().head = head;

    expect(headings()).toStrictEqual(["Arcade (1)", "Your Flash files (1)"]);

    await press("button[title='Play Space Game']");

    expect(load).toHaveBeenCalledWith(
      expect.objectContaining({ swfFileName: "Space Game.swf" })
    );
    expect(head).not.toHaveBeenCalled();

    await press("#back");

    expect(
      document
        .querySelector("section[aria-label='Recently played'] img")
        ?.getAttribute("src")
    ).toBe(cover);
  });

  it("downloads a movie by its address into the folder, adds it to Downloaded Flash, and plays it", async () => {
    await launch();
    enterAddress(ADDRESS);
    await flush();
    await flush();

    const downloads = JSON.parse(
      new NodeTextDecoder().decode(files.get("Downloaded Flash.json"))
    ) as { kind: string; movies: { source: unknown }[]; title: string };

    expect(
      decode(files.get(`${ADDRESS.slice(0, 12)}.swf`) ?? new Uint8Array())
    ).toBe("CWS1");
    expect([
      downloads.kind,
      downloads.title,
      downloads.movies[0].source,
    ]).toStrictEqual(["flash", "Downloaded Flash", { address: ADDRESS }]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("takes a picture of a movie a few seconds into its play, and shows it on its tile; a blank frame is tried again later", async () => {
    const frames = [false, true];
    const drawn: unknown[] = [];

    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: (source: unknown) => drawn.push(source),
      getImageData: () => ({
        data: frames.shift()
          ? Uint8ClampedArray.from({ length: 4000 }, (_, at) => at % 251)
          : new Uint8ClampedArray(4000),
      }),
    } as unknown as ReturnType<HTMLCanvasElement["getContext"]>);
    jest
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue("data:image/jpeg;base64,UE9ORw==");
    testWindow.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0);
    await launch();
    jest.useFakeTimers();
    (
      document.querySelector("button[title='Play pong']") as HTMLButtonElement
    ).click();
    await jest.advanceTimersByTimeAsync(3100);

    expect(drawn).toHaveLength(1);
    expect(localStorage.getItem("flash-thumbs")).toBeNull();

    await jest.advanceTimersByTimeAsync(3100);
    jest.useRealTimers();
    await press("#back");

    expect(drawn).toHaveLength(2);
    expect(
      document
        .querySelector("button[title='Play pong'] img")
        ?.getAttribute("src")
    ).toBe("data:image/jpeg;base64,UE9ORw==");
  });

  it("uploads a file of the folder through the OS, from Upload to Autonomi, and says when it is on Autonomi already", async () => {
    await launch();

    const uploadMode = document.querySelector("#upload-mode") as HTMLElement;

    expect(uploadMode.textContent?.trim()).toBe("Upload to Autonomi");

    await press("#upload-mode");
    await press("button[title='Upload pong to Autonomi']");

    expect(upload).toHaveBeenCalledWith({
      handle: "h:pong.swf",
      name: "pong.swf",
    });
    expect([
      uploadMode.getAttribute("aria-pressed"),
      statusText(),
    ]).toStrictEqual(["true", `Uploaded. Its address: ${ADDRESS}`]);

    upload.mockResolvedValueOnce({ address: ADDRESS, known: true, size: 7 });
    await press("button[title='Upload pong to Autonomi']");
    expect(statusText()).toContain("on Autonomi already");
    expect(load).not.toHaveBeenCalled();
  });

  describe("its default catalogs", () => {
    it("shows each first, a shelf with Hide, then the folder's catalogs, a copy of a default one among them, and the folder's files", async () => {
      files.set(
        "Open Flash.json",
        new NodeTextEncoder().encode(openFlash().text)
      );
      await launch(true, fakeCatalogs([openFlash()]));

      expect(headings()).toStrictEqual([
        "Open Flash (2)",
        "Arcade (1)",
        "Open Flash (2)",
        "Your Flash files (1)",
      ]);
      expect(
        [
          ...document.querySelectorAll<HTMLButtonElement>(
            "#shelves button[data-hide]"
          ),
        ].map(({ title }) => title)
      ).toStrictEqual(["Hide Open Flash"]);
      expect(hiddenLine().hidden).toBe(true);
    });

    it("keeps a default catalog's movie in the folder by its address, leaves the copy out of Your Flash files, and lists the movie as played with its catalog's cover", async () => {
      await launch(true, fakeCatalogs([openFlash()]));
      await press("button[title='Play Lunar Lander']");

      expect(load).toHaveBeenCalledWith(
        expect.objectContaining({ swfFileName: "Lunar Lander.swf" })
      );
      expect(
        decode(files.get(`${OTHER.slice(0, 12)}.swf`) ?? new Uint8Array())
      ).toBe("CWS1");

      await press("#back");

      expect(headings()).toStrictEqual([
        "Recently played (1)",
        "Open Flash (2)",
        "Arcade (1)",
        "Your Flash files (1)",
      ]);
      expect(
        document
          .querySelector("section[aria-label='Recently played'] img")
          ?.getAttribute("src")
      ).toBe(COVER);
    });

    it("shows and plays them with no folder chosen, the folder asked for below them, and keeps no copy of what is played", async () => {
      await launch(false, fakeCatalogs([openFlash()]));

      expect([
        headings(),
        (document.querySelector("#setup") as HTMLElement).hidden,
        document.querySelector("#shelves ~ #setup") === null,
      ]).toStrictEqual([["Open Flash (2)"], false, false]);

      await press("button[title='Play Lunar Lander']");

      expect(load).toHaveBeenCalledWith(
        expect.objectContaining({ swfFileName: "Lunar Lander.swf" })
      );
      expect([
        document.querySelector("#loading-hint")?.textContent,
        [...files.keys()],
      ]).toStrictEqual([
        "Files on the Autonomi network can take a minute to arrive.",
        ["Arcade.json", "notes.txt", "pong.swf"],
      ]);

      await press("#back");

      expect(headings()).toStrictEqual([
        "Recently played (1)",
        "Open Flash (2)",
      ]);
    });

    it("hides one on Hide, lists it under Show hidden catalogs, and shows it again on Show, the focus each time on what undoes it", async () => {
      const catalogs = fakeCatalogs([openFlash()]);

      await launch(true, catalogs);
      await press("button[title='Hide Open Flash']");

      expect([catalogs.hide.mock.calls, headings()]).toStrictEqual([
        [["open-flash"]],
        ["Arcade (1)", "Your Flash files (1)"],
      ]);
      expect([
        hiddenLine().hidden,
        hiddenSummary().textContent,
        hiddenTitles(),
      ]).toStrictEqual([false, "Show hidden catalogs (1)", ["Open Flash"]]);
      expect(document.activeElement).toBe(hiddenSummary());

      await press("button[title='Show Open Flash']");

      expect([
        catalogs.show.mock.calls,
        headings(),
        hiddenLine().hidden,
      ]).toStrictEqual([
        [["open-flash"]],
        ["Open Flash (2)", "Arcade (1)", "Your Flash files (1)"],
        true,
      ]);
      expect(document.activeElement).toBe(
        document.querySelector("button[title='Hide Open Flash']")
      );
    });

    it("leaves one the user hid off the shelves, listed under Show hidden catalogs, its cover still on the movie played from it", async () => {
      localStorage.setItem(
        "flash-recent",
        JSON.stringify([
          { at: 1, source: { address: OTHER }, title: "Lunar Lander" },
        ])
      );
      await launch(
        false,
        fakeCatalogs(
          [
            openFlash(),
            {
              from: "os",
              id: "more-flash",
              kind: "flash",
              text: catalogText("More Flash", [
                { source: { address: ADDRESS }, title: "Space Game" },
              ]),
              title: "More Flash",
            },
          ],
          ["open-flash"]
        )
      );

      expect(headings()).toStrictEqual([
        "Recently played (1)",
        "More Flash (1)",
      ]);
      expect([
        hiddenLine().hidden,
        hiddenSummary().textContent,
        hiddenTitles(),
      ]).toStrictEqual([false, "Show hidden catalogs (1)", ["Open Flash"]]);
      expect(
        document
          .querySelector("button[title='Play Lunar Lander'] img")
          ?.getAttribute("src")
      ).toBe(COVER);
    });

    it("follows them hidden or shown in another window, drawn anew while the library is shown, else on ◀ Library", async () => {
      const catalogs = fakeCatalogs([openFlash()]);

      await launch(true, catalogs);
      catalogs.hidden.add("open-flash");
      catalogs.change();
      await flush();

      expect([headings(), hiddenSummary().textContent]).toStrictEqual([
        ["Arcade (1)", "Your Flash files (1)"],
        "Show hidden catalogs (1)",
      ]);

      await press("button[title='Play pong']");
      catalogs.hidden.delete("open-flash");
      catalogs.change();
      await flush();

      expect(headings()).toStrictEqual(["Arcade (1)", "Your Flash files (1)"]);

      await press("#back");

      expect([
        headings(),
        hiddenLine().hidden,
        catalogs.onChange.mock.calls.length,
      ]).toStrictEqual([
        [
          "Recently played (1)",
          "Open Flash (2)",
          "Arcade (1)",
          "Your Flash files (1)",
        ],
        true,
        1,
      ]);
    });

    it("says why one could not be hidden, and leaves it on its shelf", async () => {
      const catalogs = fakeCatalogs([openFlash()]);

      catalogs.hide.mockRejectedValue(
        Object.assign(new Error("No such catalog"), { code: "not-found" })
      );
      await launch(true, catalogs);
      await press("button[title='Hide Open Flash']");

      expect([statusText(), headings()[0], hiddenLine().hidden]).toStrictEqual([
        "No such catalog",
        "Open Flash (2)",
        true,
      ]);
    });

    it("reads only those of kind flash, and leaves out one whose JSON is no Flash catalog's, hidden or not", async () => {
      await launch(
        true,
        fakeCatalogs(
          [
            {
              ...openFlash(),
              id: "tunes",
              kind: "music",
              title: "Tunes",
            },
            {
              ...openFlash(),
              id: "songs",
              text: catalogText("Songs", [], "music"),
              title: "Songs",
            },
            {
              ...openFlash(),
              id: "broken",
              text: "{ not JSON",
              title: "Broken",
            },
            { ...openFlash(), id: "lost", text: "[", title: "Lost" },
            openFlash(),
          ],
          ["lost"]
        )
      );

      expect([headings(), hiddenLine().hidden]).toStrictEqual([
        ["Open Flash (2)", "Arcade (1)", "Your Flash files (1)"],
        true,
      ]);
    });

    it("counts their shelves among those that stand for the movies the folder keeps, when Your Flash files has none", async () => {
      files.clear();
      files.set(`${OTHER.slice(0, 12)}.swf`, new Uint8Array(encode("CWS1")));
      await launch(true, fakeCatalogs([openFlash()]));

      expect([
        headings(),
        document.querySelector("section[aria-label='Your Flash files'] .empty")
          ?.textContent,
      ]).toStrictEqual([
        ["Open Flash (2)", "Your Flash files"],
        "None of your own yet: SWF files you put in your Flash folder show here. A movie you play from a catalog is kept in the folder too, and shows with its catalog.",
      ]);
    });

    it("shows the library as before on an OS without them", async () => {
      await launch();

      expect([
        headings(),
        hiddenLine().hidden,
        document.querySelectorAll("button[data-hide]").length,
      ]).toStrictEqual([["Arcade (1)", "Your Flash files (1)"], true, 0]);
    });

    it("shows the folder alone when the OS cannot give them", async () => {
      const catalogs = fakeCatalogs([openFlash()]);

      catalogs.defaults.mockRejectedValue(
        new Error("The OS bridge is not connected")
      );
      await launch(true, catalogs);

      expect(headings()).toStrictEqual(["Arcade (1)", "Your Flash files (1)"]);
    });
  });

  describe("its Catalogs view", () => {
    const OPEN_FLASH_ROW: [string, string, string[]] = [
      "Open Flash",
      "Comes with the OS · 2 movies",
      ["Hide"],
    ];
    const ARCADE_ROW: [string, string, string[]] = [
      "Arcade",
      "Arcade.json · 1 movie",
      ["Edit", "Remove"],
    ];

    it("shows one row per catalog from Catalogs, in place of the shelves: the OS's default catalogs with Hide, the folder's with Edit and Remove; ◀ Library, or Catalogs again, brings the shelves back", async () => {
      await launch(true, fakeCatalogs([openFlash()]));

      expect([
        catalogsView().hidden,
        catalogsMode().getAttribute("aria-pressed"),
      ]).toStrictEqual([true, "false"]);

      await press("#catalogs-mode");

      expect([
        catalogsView().hidden,
        shelvesBlock().hidden,
        setupBlock().hidden,
        catalogsMode().getAttribute("aria-pressed"),
        document.activeElement,
      ]).toStrictEqual([false, true, true, "true", catalogsView()]);
      expect([
        viewHeadings(),
        rowsOf(),
        backToLibrary().textContent,
        [
          ...document.querySelectorAll<HTMLButtonElement>(
            "#catalogs li button"
          ),
        ].map(({ title }) => title),
        headings(),
      ]).toStrictEqual([
        ["Catalogs (2)"],
        [OPEN_FLASH_ROW, ARCADE_ROW],
        "◀ Library",
        ["Hide Open Flash", "Edit Arcade", "Remove Arcade"],
        ["Open Flash (2)", "Arcade (1)", "Your Flash files (1)"],
      ]);

      await press("#catalogs .shelf-head button");

      expect([
        catalogsView().hidden,
        shelvesBlock().hidden,
        catalogsMode().getAttribute("aria-pressed"),
        document.activeElement,
      ]).toStrictEqual([true, false, "false", catalogsMode()]);

      await press("#catalogs-mode");
      await press("#catalogs-mode");

      expect([catalogsView().hidden, shelvesBlock().hidden]).toStrictEqual([
        true,
        false,
      ]);
    });

    it("hides a default catalog from its row into Hidden catalogs, where Show brings it back, the focus each time on what undoes it; the shelves follow behind", async () => {
      const catalogs = fakeCatalogs([openFlash()]);

      await launch(true, catalogs);
      await press("#catalogs-mode");
      await press("#catalogs button[title='Hide Open Flash']");

      expect([
        catalogs.hide.mock.calls,
        viewHeadings(),
        rowsOf(),
        rowsOf("Hidden catalogs"),
        document.activeElement,
      ]).toStrictEqual([
        [["open-flash"]],
        ["Catalogs (1)", "Hidden catalogs (1)"],
        [ARCADE_ROW],
        [["Open Flash", "Comes with the OS · 2 movies", ["Show"]]],
        document.querySelector("#catalogs button[title='Show Open Flash']"),
      ]);
      expect([
        headings(),
        hiddenSummary().textContent,
        hiddenLine().hidden,
      ]).toStrictEqual([
        ["Arcade (1)", "Your Flash files (1)"],
        "Show hidden catalogs (1)",
        true,
      ]);

      await press("#catalogs button[title='Show Open Flash']");

      expect([
        catalogs.show.mock.calls,
        viewHeadings(),
        rowsOf(),
        document.activeElement,
      ]).toStrictEqual([
        [["open-flash"]],
        ["Catalogs (2)"],
        [OPEN_FLASH_ROW, ARCADE_ROW],
        document.querySelector("#catalogs button[title='Hide Open Flash']"),
      ]);

      await press("#catalogs button[title='Hide Open Flash']");
      await press("#catalogs .shelf-head button");

      expect([hiddenLine().hidden, hiddenTitles()]).toStrictEqual([
        false,
        ["Open Flash"],
      ]);
    });

    it("lists Downloaded Flash among the folder's catalogs, and a catalog imported while the view is shown", async () => {
      await launch(true, fakeCatalogs([openFlash()]));
      enterAddress(ADDRESS);
      await flush();
      await flush();
      await press("#back");
      await press("#catalogs-mode");

      expect(rowsOf()).toStrictEqual([
        OPEN_FLASH_ROW,
        ARCADE_ROW,
        [
          "Downloaded Flash",
          "Downloaded Flash.json · 1 movie",
          ["Edit", "Remove"],
        ],
      ]);

      picks = [
        pickedFile(
          "retro.json",
          catalog("Retro Games", [
            { source: { address: OTHER }, title: "Lunar Lander" },
          ])
        ),
      ];
      await press("#import-mode");
      await press("#import-file");

      expect([
        catalogsView().hidden,
        viewHeadings(),
        rowsOf().map(([title]) => title),
        statusText(),
      ]).toStrictEqual([
        false,
        ["Catalogs (4)"],
        ["Open Flash", "Arcade", "Downloaded Flash", "Retro Games"],
        "Imported Retro Games (1 movie) into your folder.",
      ]);
    });

    it("hands a catalog of the folder to the Catalog Crafter on Edit: its file's handle asked of the folder, then given to the OS; what the OS refuses is said", async () => {
      const catalogs = fakeCatalogs([openFlash()]);
      const fileHandle = jest.spyOn(fakeFolder, "fileHandle");

      await launch(true, catalogs);
      await press("#catalogs-mode");
      await press("#catalogs button[title='Edit Arcade']");

      expect([
        fileHandle.mock.calls,
        catalogs.edit?.mock.calls,
        statusText(),
      ]).toStrictEqual([[["Arcade.json"]], [["h:Arcade.json"]], ""]);

      catalogs.edit?.mockRejectedValue(
        Object.assign(new Error("The file is not a catalog (.json)."), {
          code: "denied",
        })
      );
      await press("#catalogs button[title='Edit Arcade']");

      expect(statusText()).toBe("The file is not a catalog (.json).");
    });

    it("draws no Edit on an OS without os.catalogs.edit", async () => {
      await launch(true, fakeCatalogs([openFlash()], [], false));
      await press("#catalogs-mode");

      expect(rowsOf()).toStrictEqual([
        OPEN_FLASH_ROW,
        ["Arcade", "Arcade.json · 1 movie", ["Remove"]],
      ]);
    });

    it("lists the folder's catalogs alone on an OS without default catalogs, with no Edit", async () => {
      await launch();
      await press("#catalogs-mode");

      expect([viewHeadings(), rowsOf()]).toStrictEqual([
        ["Catalogs (1)"],
        [["Arcade", "Arcade.json · 1 movie", ["Remove"]]],
      ]);
    });

    it("asks before a catalog is removed, in its row, the question's Remove focused; Cancel keeps the catalog and gives the row its buttons back", async () => {
      await launch(true, fakeCatalogs([openFlash()]));
      await press("#catalogs-mode");
      await press("#catalogs button[title='Remove Arcade']");

      const asked = question();

      expect([
        asked?.closest("li")?.dataset.file,
        asked?.getAttribute("role"),
        asked?.getAttribute("aria-label"),
        asked?.querySelector("p")?.textContent,
        rowsOf()[1],
        document.activeElement,
        remove.mock.calls.length,
      ]).toStrictEqual([
        "Arcade.json",
        "alertdialog",
        "Remove Arcade",
        "Remove Arcade? Its file, Arcade.json, is deleted from your Flash folder.",
        ["Arcade", "Arcade.json · 1 movie", ["Remove", "Cancel"]],
        asked?.querySelector("button"),
        0,
      ]);

      await press("#catalogs .question button:last-child");

      expect([
        question(),
        rowsOf()[1],
        remove.mock.calls.length,
        files.has("Arcade.json"),
        document.activeElement,
      ]).toStrictEqual([
        // eslint-disable-next-line unicorn/no-null
        null,
        ARCADE_ROW,
        0,
        true,
        document.querySelector("#catalogs button[title='Remove Arcade']"),
      ]);
    });

    it("removes a catalog on the question's Remove: its file deleted through the folder, said in the footer, its row gone and the library drawn again", async () => {
      await launch(true, fakeCatalogs([openFlash()]));
      await press("#catalogs-mode");
      await press("#catalogs button[title='Remove Arcade']");
      await press("#catalogs .question button");

      expect([
        remove.mock.calls,
        statusText(),
        viewHeadings(),
        rowsOf(),
      ]).toStrictEqual([
        [["Arcade.json"]],
        "Removed Arcade.",
        ["Catalogs (1)"],
        [OPEN_FLASH_ROW],
      ]);
      expect([
        headings(),
        files.has("Arcade.json"),
        document.activeElement,
      ]).toStrictEqual([
        ["Open Flash (2)", "Your Flash files (1)"],
        false,
        catalogsView(),
      ]);
    });

    it("says why a catalog's file could not be deleted, and keeps its row", async () => {
      await launch(true, fakeCatalogs([openFlash()]));
      remove.mockRejectedValue(
        Object.assign(new Error("The folder is no longer granted."), {
          code: "denied",
        })
      );
      await press("#catalogs-mode");
      await press("#catalogs button[title='Remove Arcade']");
      await press("#catalogs .question button");

      expect([statusText(), rowsOf(), files.has("Arcade.json")]).toStrictEqual([
        "The folder is no longer granted.",
        [OPEN_FLASH_ROW, ARCADE_ROW],
        true,
      ]);
    });

    it("lists the default catalogs alone with no folder chosen, and asks for the folder where the folder's rows would be", async () => {
      await launch(false, fakeCatalogs([openFlash()]));
      await press("#catalogs-mode");

      expect([
        viewHeadings(),
        rowsOf(),
        document.querySelector("#catalogs .empty")?.textContent,
        setupBlock().hidden,
      ]).toStrictEqual([
        ["Catalogs (1)"],
        [OPEN_FLASH_ROW],
        "Choose your Flash folder first: imported catalogs are kept there.",
        true,
      ]);

      await press("#catalogs .shelf-head button");

      expect(setupBlock().hidden).toBe(false);
    });

    it("says there are none of the folder's yet when it holds no catalog", async () => {
      files.delete("Arcade.json");
      await launch(true, fakeCatalogs([openFlash()]));
      await press("#catalogs-mode");

      expect([
        rowsOf(),
        document.querySelector("#catalogs .empty")?.textContent,
      ]).toStrictEqual([
        [OPEN_FLASH_ROW],
        "No Flash catalogs in your folder yet: Import Flash catalog brings one in, and the Catalog Crafter makes one (kind Flash, saved into your Flash folder).",
      ]);
    });

    it("comes back to the shelves on ◀ Library after a movie opened while the view was shown", async () => {
      await launch(true, fakeCatalogs([openFlash()]));
      await press("#catalogs-mode");
      handlers.get("open-file")?.({ file: file("a.swf"), type: "open-file" });
      await press("#back");

      expect([
        catalogsView().hidden,
        shelvesBlock().hidden,
        catalogsMode().getAttribute("aria-pressed"),
      ]).toStrictEqual([true, false, "false"]);
    });
  });

  describe("importing a Flash catalog", () => {
    const MAX_CATALOG_BYTES = 16 * 1024 * 1024;
    const JSON_TYPE = "application/json";
    const RETRO_MOVIES = [
      { source: { address: OTHER }, title: "Lunar Lander" },
      { source: { address: THIRD }, title: "Iceway" },
    ];
    const RETRO = catalog("Retro Games", RETRO_MOVIES);
    const NO_FOLDER_TEXT =
      "Choose your Flash folder first: imported catalogs are kept there.";
    const IMPORTED_RETRO_TEXT =
      "Imported Retro Games (2 movies) into your folder.";

    const serve = (
      bytes: Uint8Array
    ): { download: jest.Mock; head: jest.Mock } => {
      const head = jest.fn(() =>
        Promise.resolve({ contentType: JSON_TYPE, size: bytes.length })
      );
      const download = jest.fn(() =>
        Promise.resolve({
          bytes: Uint8Array.from(bytes).buffer,
          contentType: JSON_TYPE,
          size: bytes.length,
        })
      );

      network().head = head;
      network().download = download;

      return { download, head };
    };

    it("shows its row from Import Flash catalog, its address box focused, and hides it again", async () => {
      await launch();

      expect([
        importForm().hidden,
        importMode().getAttribute("aria-pressed"),
      ]).toStrictEqual([true, "false"]);

      await press("#import-mode");

      expect([
        importForm().hidden,
        importMode().getAttribute("aria-pressed"),
        document.activeElement,
        importBox().placeholder,
        importBox().getAttribute("aria-label"),
        [...importForm().querySelectorAll("button")].map(({ textContent }) =>
          textContent?.trim()
        ),
      ]).toStrictEqual([
        false,
        "true",
        importBox(),
        "Autonomi Address",
        "Autonomi address of a Flash catalog",
        ["Import", "Choose file…"],
      ]);

      await press("#import-mode");

      expect([
        importForm().hidden,
        importMode().getAttribute("aria-pressed"),
      ]).toStrictEqual([true, "false"]);
    });

    it("imports the catalog at an address: its size asked, its bytes downloaded (16 MB at most), kept in the folder under its title, its shelf shown, and said", async () => {
      await launch();

      const { download, head } = serve(RETRO);

      await press("#import-mode");
      await enterImport(`ant://${ADDRESS}`);

      expect(head).toHaveBeenCalledWith(ADDRESS);
      expect(download).toHaveBeenCalledWith(ADDRESS, {
        maxBytes: MAX_CATALOG_BYTES,
      });
      expect(textOf("Retro Games.json")).toBe(
        catalogText("Retro Games", RETRO_MOVIES)
      );
      expect(headings()).toStrictEqual([
        "Arcade (1)",
        "Retro Games (2)",
        "Your Flash files (1)",
      ]);
      expect([statusText(), importBox().value]).toStrictEqual([
        IMPORTED_RETRO_TEXT,
        "",
      ]);
    });

    it("resolves a lasting address to the catalog's file first, where the OS can, and takes one that is no pointer as the file's own", async () => {
      const resolve = jest.fn(() => Promise.resolve({ address: OTHER }));

      pointer = { resolve };
      await launch();

      const { head } = serve(RETRO);

      await press("#import-mode");
      await enterImport(ADDRESS);

      expect(resolve).toHaveBeenCalledWith(ADDRESS);
      expect(head).toHaveBeenCalledWith(OTHER);
      expect(files.has("Retro Games.json")).toBe(true);

      resolve.mockRejectedValue(
        Object.assign(
          new Error("no pointer is on the Autonomi network at that address"),
          { code: "not-found" }
        )
      );
      await enterImport(THIRD);

      expect(head).toHaveBeenLastCalledWith(THIRD);
      expect(statusText()).toBe(
        "That catalog is in your folder already, as Retro Games.json."
      );
    });

    it("says Downloading the catalog… meanwhile, the row's buttons held, then the OS's reason when the download fails", async () => {
      let fail: ((error: Error) => void) | undefined;

      await launch();
      serve(RETRO);
      network().download = () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        });
      await press("#import-mode");
      await enterImport(ADDRESS);

      expect([
        statusText(),
        importButton().disabled,
        chooseCatalog().disabled,
      ]).toStrictEqual(["Downloading the catalog…", true, true]);

      fail?.(new Error("The nodes that hold the file were busy"));
      await flush();

      expect([
        statusText(),
        importButton().disabled,
        chooseCatalog().disabled,
        files.has("Retro Games.json"),
      ]).toStrictEqual([
        "The nodes that hold the file were busy",
        false,
        false,
        false,
      ]);
    });

    it("refuses a catalog over 16 MB from its size alone, with no download, and a file of that size from the dialog", async () => {
      await launch();

      const { download } = serve(RETRO);

      network().head = () =>
        Promise.resolve({ contentType: JSON_TYPE, size: 20 * 1024 * 1024 });
      await press("#import-mode");
      await enterImport(ADDRESS);

      expect([statusText(), download.mock.calls.length]).toStrictEqual([
        "The file is 20 MB; a Flash catalog is at most 16 MB.",
        0,
      ]);

      picks = [pickedFile("huge.json", new Uint8Array(MAX_CATALOG_BYTES + 1))];
      await press("#import-file");

      expect(statusText()).toBe(
        "The file is 17 MB; a Flash catalog is at most 16 MB."
      );
    });

    it("refuses text that is no address, asking again, with nothing asked of the OS", async () => {
      await launch();

      const { head } = serve(RETRO);

      await press("#import-mode");
      await enterImport("not an address");

      expect([
        statusText(),
        head.mock.calls.length,
        document.activeElement,
      ]).toStrictEqual([
        "That is not an Autonomi address: 64 hex digits, or an autonomi:// link.",
        0,
        importBox(),
      ]);
    });

    it("imports a .json file chosen in the OS's open dialog, and nothing when the dialog is cancelled", async () => {
      await launch();
      picks = [CANCELLED, pickedFile("retro.json", RETRO)];
      await press("#import-mode");
      await press("#import-file");

      expect(request).toHaveBeenCalledWith("pick.open", { types: [".json"] });
      expect([statusText(), files.has("Retro Games.json")]).toStrictEqual([
        "",
        false,
      ]);

      await press("#import-file");

      expect([statusText(), headings()]).toStrictEqual([
        IMPORTED_RETRO_TEXT,
        ["Arcade (1)", "Retro Games (2)", "Your Flash files (1)"],
      ]);
    });

    it("refuses a catalog of another kind, by its kind, and a file that is no catalog, and keeps neither", async () => {
      await launch();
      picks = [
        pickedFile(
          "songs.json",
          new NodeTextEncoder().encode(catalogText("Songs", [], "music"))
        ),
        pickedFile(
          "notes.json",
          new NodeTextEncoder().encode('{ "notes": [] }')
        ),
        pickedFile("broken.json", new NodeTextEncoder().encode("{ not JSON")),
      ];
      await press("#import-mode");
      await press("#import-file");

      expect(statusText()).toBe(
        "That is a music catalog, not a Flash catalog."
      );

      await press("#import-file");

      expect(statusText()).toBe("That file is not a Flash catalog.");

      await press("#import-file");

      expect([statusText(), [...files.keys()]]).toStrictEqual([
        "That file is not a Flash catalog.",
        ["Arcade.json", "notes.txt", "pong.swf"],
      ]);
    });

    it("asks for the Flash folder first when none is chosen, and asks nothing of the network or the dialog", async () => {
      await launch(false);

      const { head } = serve(RETRO);

      picks = [pickedFile("retro.json", RETRO)];
      await press("#import-mode");
      await enterImport(ADDRESS);

      expect(statusText()).toBe(NO_FOLDER_TEXT);

      (document.querySelector("#status") as HTMLElement).textContent = "";
      await press("#import-file");

      expect([statusText(), head.mock.calls.length]).toStrictEqual([
        NO_FOLDER_TEXT,
        0,
      ]);
      expect(request).not.toHaveBeenCalledWith("pick.open", expect.anything());
    });

    it("keeps an imported catalog under a free name when its title's is taken, (2) then (3), never over a file", async () => {
      await launch();

      const other = catalog("Arcade", [
        { source: { address: OTHER }, title: "Lunar Lander" },
      ]);

      picks = [
        pickedFile("arcade.json", other),
        pickedFile(
          "arcade.json",
          catalog("Arcade", [{ source: { address: THIRD }, title: "Iceway" }])
        ),
      ];
      await press("#import-mode");
      await press("#import-file");
      await press("#import-file");

      expect([...files.keys()]).toStrictEqual([
        "Arcade.json",
        "notes.txt",
        "pong.swf",
        "Arcade (2).json",
        "Arcade (3).json",
      ]);
      expect(textOf("Arcade (2).json")).toBe(
        new NodeTextDecoder().decode(other)
      );
      expect([statusText(), headings()]).toStrictEqual([
        "Imported Arcade (1 movie) into your folder.",
        ["Arcade (1)", "Arcade (1)", "Arcade (1)", "Your Flash files (1)"],
      ]);
    });

    it("saves nothing of a catalog the folder holds already, byte for byte, and says where it is", async () => {
      await launch();

      const { download } = serve(files.get("Arcade.json") as Uint8Array);

      await press("#import-mode");
      await enterImport(ADDRESS);

      expect([
        statusText(),
        [...files.keys()],
        download.mock.calls.length,
        importBox().value,
      ]).toStrictEqual([
        "That catalog is in your folder already, as Arcade.json.",
        ["Arcade.json", "notes.txt", "pong.swf"],
        1,
        ADDRESS,
      ]);
    });

    it("names a catalog without a title after its address, or Flash catalog when it came from a file", async () => {
      await launch();
      serve(untitledCatalog([RETRO_MOVIES[0]]));
      await press("#import-mode");
      await enterImport(ADDRESS);

      expect([
        files.has(`${ADDRESS.slice(0, 12)}.json`),
        statusText(),
      ]).toStrictEqual([
        true,
        `Imported ${ADDRESS.slice(0, 12)} (1 movie) into your folder.`,
      ]);

      picks = [pickedFile("x.json", untitledCatalog(RETRO_MOVIES))];
      await press("#import-file");

      expect([files.has("Flash catalog.json"), statusText()]).toStrictEqual([
        true,
        "Imported Flash catalog (2 movies) into your folder.",
      ]);
    });

    it("says no more to choose the Flash folder first once one is chosen", async () => {
      await launch(false);
      await press("#import-mode");
      await enterImport(ADDRESS);

      expect(statusText()).toBe(NO_FOLDER_TEXT);

      await press("#setup-folder");

      expect([statusText(), headings()]).toStrictEqual([
        "",
        ["Arcade (1)", "Your Flash files (1)"],
      ]);
    });

    describe("handed over by the OS", () => {
      it("imports the Flash catalog it is launched with (the Catalog Crafter's Open in Flash Player) as Import Flash catalog does, its shelf shown and brought into view, and gives Ruffle nothing", async () => {
        const box = layOut(640);

        await launch(true, undefined, pickedFile("My Flash.json", RETRO));
        await flush();

        expect([
          message().hidden,
          load.mock.calls.length,
          statusText(),
        ]).toStrictEqual([false, 0, IMPORTED_RETRO_TEXT]);
        expect(textOf("Retro Games.json")).toBe(
          catalogText("Retro Games", RETRO_MOVIES)
        );
        expect(headings()).toStrictEqual([
          "Arcade (1)",
          "Retro Games (2)",
          "Your Flash files (1)",
        ]);
        expect([
          scroller().scrollTop,
          box.mock.contexts.length,
          box.mock.contexts[0] === shelfOf("Retro Games.json"),
        ]).toStrictEqual([540, 1, true]);
      });

      it("saves nothing of one the folder holds already, byte for byte, says where it is, and brings that shelf into view", async () => {
        const box = layOut(300);

        await launch(
          true,
          undefined,
          pickedFile("Arcade.json", files.get("Arcade.json") as Uint8Array)
        );
        await flush();

        expect([
          statusText(),
          [...files.keys()],
          load.mock.calls.length,
        ]).toStrictEqual([
          "That catalog is in your folder already, as Arcade.json.",
          ["Arcade.json", "notes.txt", "pong.swf"],
          0,
        ]);
        expect([
          scroller().scrollTop,
          box.mock.contexts[0] === shelfOf("Arcade.json"),
        ]).toStrictEqual([200, true]);
      });

      it("imports one opened or dropped while a movie plays, the movie stopped for the library, and keeps once the same catalog handed over three times at once", async () => {
        await launch();
        await press("button[title='Play pong']");
        handlers.get("open-file")?.({ file: pickedFile("retro.json", RETRO) });
        handlers.get("drop")?.({ files: [pickedFile("retro.json", RETRO)] });
        handlers.get("drop")?.({
          files: [pickedFile("Retro Games.json", RETRO), file("pong.swf")],
        });
        await flush();
        await flush();

        expect([
          message().hidden,
          (document.querySelector("#playbar") as HTMLElement).hidden,
          document.title,
          load.mock.calls.length,
        ]).toStrictEqual([false, true, "Flash Player", 1]);
        expect([...files.keys()]).toStrictEqual([
          "Arcade.json",
          "notes.txt",
          "pong.swf",
          "Retro Games.json",
        ]);
        expect(statusText()).toBe(
          "That catalog is in your folder already, as Retro Games.json."
        );
      });

      it("keeps one handed over with no folder yet, for as long as the window is open, asks for the folder, and imports it once one is chosen", async () => {
        await launch(false, undefined, pickedFile("My Flash.json", RETRO));

        expect([
          statusText(),
          files.has("Retro Games.json"),
          load.mock.calls.length,
        ]).toStrictEqual([NO_FOLDER_TEXT, false, 0]);

        await press("#setup-folder");
        await flush();

        expect([statusText(), headings()]).toStrictEqual([
          IMPORTED_RETRO_TEXT,
          ["Arcade (1)", "Retro Games (2)", "Your Flash files (1)"],
        ]);
      });

      it("refuses JSON that is no Flash catalog, by its kind, with or without a folder, keeps it for none, and gives Ruffle nothing", async () => {
        await launch(
          false,
          undefined,
          pickedFile("songs.json", json(catalogText("Songs", [], "music")))
        );

        expect(statusText()).toBe(
          "That is a music catalog, not a Flash catalog."
        );

        await press("#setup-folder");
        handlers.get("drop")?.({
          files: [pickedFile("notes.json", json('{ "notes": [] }'))],
        });
        await flush();
        await flush();

        expect([
          statusText(),
          [...files.keys()],
          load.mock.calls.length,
        ]).toStrictEqual([
          "That file is not a Flash catalog.",
          ["Arcade.json", "notes.txt", "pong.swf"],
          0,
        ]);
      });

      it("tells a catalog from a movie by its first character when its name does not say, and still gives Ruffle any other file", async () => {
        await launch();
        handlers.get("open-file")?.({
          file: pickedFile(
            "catalog",
            json(`\n  ${catalogText("Retro Games", RETRO_MOVIES)}`)
          ),
        });
        await flush();
        await flush();

        expect([statusText(), load.mock.calls.length]).toStrictEqual([
          IMPORTED_RETRO_TEXT,
          0,
        ]);

        handlers.get("open-file")?.({
          file: pickedFile("odd.swf", json("not a movie")),
        });

        expect(load).toHaveBeenCalledWith(
          expect.objectContaining({ swfFileName: "odd.swf" })
        );
      });
    });
  });

  describe("a link to a movie, and Share", () => {
    const LINKED = "ab".repeat(32);
    const READY_TEXT =
      "On the Autonomi network: nothing is downloaded until you press Play.";

    it("shows the movie a link names ready to play, named and pictured as a catalog lists it, and asks nothing of the network until Play", async () => {
      await launch(true, fakeCatalogs([openFlash()]), undefined, {
        link: { address: OTHER, title: "Moon game" },
      });

      expect([
        message().hidden,
        loading().hidden,
        loadingTitle(),
        loadingText(),
        coverShown(),
        cardButtons(),
        document.activeElement,
      ]).toStrictEqual([
        true,
        false,
        "Lunar Lander",
        READY_TEXT,
        COVER,
        ["Play", "Share", "◀ Library"],
        playButton(),
      ]);
      expect([
        networkAsked(),
        load.mock.calls.length,
        [...files.keys()],
      ]).toStrictEqual([[0, 0], 0, ["Arcade.json", "notes.txt", "pong.swf"]]);

      await press("#loading-play");

      expect([networkAsked(), loading().hidden, document.title]).toStrictEqual([
        [1, 1],
        true,
        "Flash Player - Lunar Lander",
      ]);
      expect(load).toHaveBeenCalledWith(
        expect.objectContaining({ swfFileName: "Lunar Lander.swf" })
      );
    });

    it("names the movie as the folder's catalog lists it, else as the link does, else by its short address; a link heard later is shown the same way", async () => {
      await launch(true, undefined, undefined, {
        link: { address: ADDRESS, title: "Moon game" },
      });

      expect(loadingTitle()).toBe("Space Game");

      await hearLink({ address: LINKED, title: "Moon game" });

      expect([loading().hidden, loadingTitle(), cardButtons()]).toStrictEqual([
        false,
        "Moon game",
        ["Play", "Share", "◀ Library"],
      ]);

      await hearLink({ address: LINKED });

      expect([loadingTitle(), networkAsked()]).toStrictEqual([
        "abababab…abababab",
        [0, 0],
      ]);
    });

    it("names it as Recently played lists it, but not by a name that is only its address cut short", async () => {
      const DOWNLOADED = "cd".repeat(32);

      localStorage.setItem(
        "flash-recent",
        JSON.stringify([
          { at: 2, source: { address: LINKED }, title: "Played Game" },
          {
            at: 1,
            source: { address: DOWNLOADED },
            title: DOWNLOADED.slice(0, 12),
          },
        ])
      );
      await launch(true, undefined, undefined, { link: { address: LINKED } });

      expect(loadingTitle()).toBe("Played Game");

      await hearLink({ address: DOWNLOADED, title: "Moon game" });

      expect(loadingTitle()).toBe("Moon game");
    });

    it("takes the address among the launch's arguments on an older OS, which sends no link and has no Share", async () => {
      share = undefined;
      await launch(true, fakeCatalogs([openFlash()]), undefined, {
        arguments: [`autonomi://${OTHER}`],
      });

      expect([
        loading().hidden,
        loadingTitle(),
        cardButtons(),
        networkAsked(),
      ]).toStrictEqual([false, "Lunar Lander", ["Play", "◀ Library"], [0, 0]]);

      await press("#loading-play");

      expect([load.mock.calls.length, barButtons()]).toStrictEqual([
        1,
        ["◀ Library"],
      ]);
    });

    it("reads the link first, and the launch's arguments only when there is none", async () => {
      await launch(true, fakeCatalogs([openFlash()]), undefined, {
        arguments: [`autonomi://${OTHER}`],
        link: { address: LINKED },
      });

      expect(loadingTitle()).toBe("abababab…abababab");
    });

    it("shows a link heard while a movie plays in its place, the movie stopped; Cancel, while it is on its way, shows it ready to play again", async () => {
      let signal: AbortSignal | undefined;

      await launch(true, fakeCatalogs([openFlash()]));
      await press("button[title='Play pong']");

      expect([playerShown(), barButtons()]).toStrictEqual([
        true,
        ["◀ Library"],
      ]);

      await hearLink({ address: OTHER });

      expect([
        playerShown(),
        (document.querySelector("#playbar") as HTMLElement).hidden,
        document.title,
        loadingTitle(),
      ]).toStrictEqual([false, true, "Flash Player", "Lunar Lander"]);

      networkDownload.mockImplementation(
        (_address: string, options: AutonomiOptions) => {
          ({ signal } = options);

          return new Promise(() => {
            // empty
          });
        }
      );
      await press("#loading-play");

      expect([loadingText(), cardButtons()]).toStrictEqual([
        "Finding the file on the Autonomi network…",
        ["Cancel"],
      ]);

      await press("#loading-cancel");

      expect([
        signal?.aborted,
        loading().hidden,
        loadingText(),
        cardButtons(),
        document.activeElement,
        load.mock.calls.length,
      ]).toStrictEqual([
        true,
        false,
        READY_TEXT,
        ["Play", "Share", "◀ Library"],
        playButton(),
        1,
      ]);
    });

    it("goes to the library on ◀ Library, from the movie ready to play or once it failed, as from a movie playing", async () => {
      await launch(true, undefined, undefined, { link: { address: LINKED } });
      await press("#loading-cancel");

      expect([loading().hidden, message().hidden, headings()]).toStrictEqual([
        true,
        false,
        ["Arcade (1)", "Your Flash files (1)"],
      ]);

      await hearLink({ address: LINKED });
      networkDownload.mockRejectedValue(
        new Error("The nodes that hold the file were busy")
      );
      await press("#loading-play");

      expect([loadingText(), cardButtons()]).toStrictEqual([
        "The nodes that hold the file were busy",
        ["Try again", "◀ Library"],
      ]);

      await press("#loading-cancel");

      expect([loading().hidden, message().hidden]).toStrictEqual([true, false]);
    });

    it("opens the OS's Share window from Share, on the movie ready to play and beside ◀ Library as it plays, with its address and title", async () => {
      await launch(true, fakeCatalogs([openFlash()]), undefined, {
        link: { address: OTHER },
      });
      await press("#loading-share");

      expect(shared()).toStrictEqual([
        [{ address: OTHER, title: "Lunar Lander" }],
      ]);

      await press("#loading-play");
      await press("#share");

      expect([barButtons(), shared()]).toStrictEqual([
        ["◀ Library", "Share"],
        [
          [{ address: OTHER, title: "Lunar Lander" }],
          [{ address: OTHER, title: "Lunar Lander" }],
        ],
      ]);
    });

    it("shares a movie played by its address from the library too, with no title when it has none but its address, and offers no Share for a file of the folder or one handed over", async () => {
      await launch(true, fakeCatalogs([openFlash()]));
      await press("button[title='Play Iceway']");
      await press("#share");
      await press("#back");
      await press("button[title='Play pong']");

      expect(barButtons()).toStrictEqual(["◀ Library"]);

      handlers.get("open-file")?.({ file: file("a.swf"), type: "open-file" });

      expect(barButtons()).toStrictEqual(["◀ Library"]);

      await press("#back");
      enterAddress(LINKED);
      await flush();
      await flush();
      await press("#share");
      await hearLink({ address: LINKED });

      expect(loadingTitle()).toBe("abababab…abababab");

      await press("#loading-share");

      expect(shared()).toStrictEqual([
        [{ address: THIRD, title: "Iceway" }],
        [{ address: LINKED }],
        [{ address: LINKED }],
      ]);
    });

    it("says on the loading screen why the OS did not open its Share window, and keeps it in the log from the bar", async () => {
      const logged = jest.spyOn(console, "error");

      share?.open.mockRejectedValueOnce({ code: "denied" }).mockRejectedValue(
        Object.assign(new Error("Share wants a click in the app."), {
          code: "denied",
        })
      );
      await launch(true, fakeCatalogs([openFlash()]), undefined, {
        link: { address: OTHER },
      });
      await press("#loading-share");

      expect(loadingText()).toBe("The Share window could not be opened.");

      await press("#loading-share");

      expect(loadingText()).toBe("Share wants a click in the app.");

      await press("#loading-play");
      await press("#share");

      expect(logged).toHaveBeenCalledWith(
        "[ruffle] could not share Lunar Lander: Share wants a click in the app."
      );
    });

    it("opens the file a launch hands over as before, the link aside", async () => {
      await launch(true, undefined, file("Game Demo.swf"), {
        arguments: [`autonomi://${OTHER}`],
        link: { address: OTHER },
      });

      expect([
        loading().hidden,
        load.mock.calls.length,
        document.title,
        networkAsked(),
      ]).toStrictEqual([true, 1, "Flash Player - Game Demo", [0, 0]]);
    });

    it("keeps no copy of a movie played from a link; played again from Recently played, it is kept, behind that tile", async () => {
      await launch(true, undefined, undefined, {
        link: { address: LINKED, title: "Moon game" },
      });
      await press("#loading-play");

      expect([
        networkAsked(),
        [...files.keys()],
        document.querySelector("#loading-hint")?.textContent,
      ]).toStrictEqual([
        [1, 1],
        ["Arcade.json", "notes.txt", "pong.swf"],
        "Files on the Autonomi network can take a minute to arrive.",
      ]);

      await press("#back");
      await press("button[title='Play Moon game']");
      await press("#back");

      expect([
        networkAsked(),
        files.has(`${LINKED.slice(0, 12)}.swf`),
        headings(),
      ]).toStrictEqual([
        [2, 2],
        true,
        ["Recently played (1)", "Arcade (1)", "Your Flash files (1)"],
      ]);
    });
  });

  describe("a link to a catalog, and Share for catalogs", () => {
    const CATALOG_AT = "ef".repeat(32);
    const SHARED_MOVIES = [
      { cover: COVER, source: { address: OTHER }, title: "Lunar Lander" },
      { source: { address: THIRD }, title: "Iceway" },
    ];
    const SHARED = catalogText("Retro Games", SHARED_MOVIES);
    const IMPORTED_TEXT = "Imported Retro Games (2 movies) into your folder.";
    const IMPORT_BUTTON = "section[data-link] .from-link button";
    const READY_TEXT =
      "On the Autonomi network: nothing is downloaded until you press Play.";

    it("shows the Flash catalog a link names first in the library, on a shelf of its own marked as from a link, with Import, and keeps nothing of it", async () => {
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch(true, undefined, undefined, {
        link: { playlist: CATALOG_AT, title: "Road trip" },
      });

      expect([
        message().hidden,
        headings(),
        linkNote(),
        linkButtons(),
        [...files.keys()],
        localStorage.length,
      ]).toStrictEqual([
        false,
        ["Retro Games (2)", "Arcade (1)", "Your Flash files (1)"],
        "From a link: not in your Flash folder",
        ["Import"],
        ["Arcade.json", "notes.txt", "pong.swf"],
        0,
      ]);
      expect([
        networkHead.mock.calls,
        networkDownload.mock.calls,
      ]).toStrictEqual([
        [[CATALOG_AT]],
        [[CATALOG_AT, { maxBytes: 16 * 1024 * 1024 }]],
      ]);
    });

    it("plays a movie of the link's catalog as a catalog's tile does, downloaded on the click, but keeps no copy; the shelf stays", async () => {
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch(true, undefined, undefined, {
        link: { playlist: CATALOG_AT },
      });
      await press("section[data-link] button[title='Play Lunar Lander']");

      expect([
        load.mock.calls.length,
        networkDownload.mock.calls.map((call: unknown[]) => call[0]),
        [...files.keys()],
        document.querySelector("#loading-hint")?.textContent,
      ]).toStrictEqual([
        1,
        [CATALOG_AT, OTHER],
        ["Arcade.json", "notes.txt", "pong.swf"],
        "Files on the Autonomi network can take a minute to arrive.",
      ]);

      await press("#back");

      expect(headings()).toStrictEqual([
        "Retro Games (2)",
        "Recently played (1)",
        "Arcade (1)",
        "Your Flash files (1)",
      ]);
    });

    it("names the shelf as the link does while the catalog is read, saying so, else by the short address; a catalog without a title keeps the link's", async () => {
      const UNTITLED_AT = "1e".repeat(32);

      await launch();
      networkDownload
        .mockReturnValueOnce(
          new Promise(() => {
            // empty
          })
        )
        .mockReturnValueOnce(
          new Promise(() => {
            // empty
          })
        );
      await hearLink({ playlist: CATALOG_AT, title: "Road trip" });

      expect([headings()[0], linkText(), linkButtons()]).toStrictEqual([
        "Road trip",
        "Downloading the catalog…",
        [],
      ]);

      await hearLink({ playlist: CATALOG_AT });

      expect(headings()[0]).toBe("efefefef…efefefef");

      catalogsAt.set(
        UNTITLED_AT,
        json(
          JSON.stringify({ kind: "flash", movies: SHARED_MOVIES, version: 1 })
        )
      );
      await hearLink({ playlist: UNTITLED_AT, title: "Road trip" });

      expect([headings()[0], linkButtons()]).toStrictEqual([
        "Road trip (2)",
        ["Import"],
      ]);
    });

    it("says why the link's catalog could not be read, with Try again, which reads it again", async () => {
      await launch();
      networkDownload.mockRejectedValueOnce(
        new Error("No file was found at that address")
      );
      await hearLink({ playlist: CATALOG_AT, title: "Road trip" });

      expect([headings()[0], linkText(), linkButtons()]).toStrictEqual([
        "Road trip",
        "No file was found at that address",
        ["Try again"],
      ]);

      catalogsAt.set(CATALOG_AT, json(SHARED));
      await press(IMPORT_BUTTON);

      expect([headings()[0], linkButtons()]).toStrictEqual([
        "Retro Games (2)",
        ["Import"],
      ]);
    });

    it("says plainly when what a link names is no Flash catalog, or too large for one", async () => {
      catalogsAt.set(CATALOG_AT, json(catalogText("Songs", [], "music")));
      await launch(true, undefined, undefined, {
        link: { playlist: CATALOG_AT },
      });

      expect([linkText(), linkButtons()]).toStrictEqual([
        "That is a music catalog, not a Flash catalog.",
        ["Try again"],
      ]);

      await hearLink({ playlist: OTHER });

      expect(linkText()).toBe("That file is not a Flash catalog.");

      networkHead.mockResolvedValueOnce({
        contentType: "application/json",
        size: 20 * 1024 * 1024,
      });
      await hearLink({ playlist: CATALOG_AT });

      expect([linkText(), networkDownload.mock.calls.length]).toStrictEqual([
        "The file is 20 MB; a Flash catalog is at most 16 MB.",
        2,
      ]);
    });

    it("imports the link's catalog on Import as Import Flash catalog does: kept under its title, said, its own shelf in the link's place; its row then shares it at the link's address", async () => {
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch(true, undefined, undefined, {
        link: { playlist: CATALOG_AT },
      });
      await press(IMPORT_BUTTON);

      expect([
        textOf("Retro Games.json"),
        statusText(),
        headings(),
        Boolean(linkShelf()),
      ]).toStrictEqual([
        SHARED,
        IMPORTED_TEXT,
        ["Arcade (1)", "Retro Games (2)", "Your Flash files (1)"],
        false,
      ]);

      await press("#catalogs-mode");

      expect(rowsOf()).toStrictEqual([
        ["Arcade", "Arcade.json · 1 movie", ["Remove"]],
        ["Retro Games", "Retro Games.json · 2 movies", ["Share", "Remove"]],
      ]);

      await press("#catalogs button[title='Share Retro Games']");

      expect(shared()).toStrictEqual([
        [{ playlist: CATALOG_AT, title: "Retro Games" }],
      ]);
    });

    it("asks for the folder first on Import when there is none, then imports; with none chosen, says it is needed, keeping the shelf", async () => {
      catalogsAt.set(CATALOG_AT, json(SHARED));
      pick.mockResolvedValueOnce(CANCELLED);
      await launch(false, undefined, undefined, {
        link: { playlist: CATALOG_AT },
      });
      await press(IMPORT_BUTTON);

      expect([
        pick.mock.calls.length,
        statusText(),
        linkButtons(),
        (document.querySelector(IMPORT_BUTTON) as HTMLButtonElement).disabled,
      ]).toStrictEqual([
        1,
        "Choose your Flash folder first: imported catalogs are kept there.",
        ["Import"],
        false,
      ]);

      await press(IMPORT_BUTTON);

      expect([
        pick.mock.calls.length,
        statusText(),
        Boolean(linkShelf()),
        files.has("Retro Games.json"),
      ]).toStrictEqual([2, IMPORTED_TEXT, false, true]);
    });

    it("follows a catalog link heard while a movie plays, the movie stopped for the library; a link that names a movie in it too shows that movie ready to play, named and pictured as the catalog lists it, the shelf behind it", async () => {
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch();
      await press("button[title='Play pong']");
      await hearLink({ playlist: CATALOG_AT });

      expect([playerShown(), message().hidden, headings()[0]]).toStrictEqual([
        false,
        false,
        "Retro Games (2)",
      ]);

      await hearLink({
        address: OTHER,
        playlist: CATALOG_AT,
        start: 30,
        title: "Road trip",
      });

      expect([
        loading().hidden,
        loadingTitle(),
        coverShown(),
        cardButtons(),
        networkAsked(),
      ]).toStrictEqual([
        false,
        "Lunar Lander",
        COVER,
        ["Play", "Share", "◀ Library"],
        [2, 2],
      ]);

      await press("#loading-cancel");

      expect([message().hidden, headings()[0]]).toStrictEqual([
        false,
        "Retro Games (2)",
      ]);
    });

    it("names the movie a link shows ready to play as the link's catalog lists it, once that is read", async () => {
      const bytes = json(SHARED);
      let arrive: ((value: Downloaded) => void) | undefined;

      await launch();
      networkDownload.mockImplementationOnce(
        () =>
          new Promise<Downloaded>((resolve) => {
            arrive = resolve;
          })
      );
      await hearLink({
        address: OTHER,
        playlist: CATALOG_AT,
        title: "Road trip",
      });

      expect([loadingTitle(), coverShown()]).toStrictEqual(["Road trip", ""]);

      arrive?.({
        bytes: Uint8Array.from(bytes).buffer,
        contentType: "application/json",
        size: bytes.length,
      });
      await flush();

      expect([
        loadingTitle(),
        coverShown(),
        loadingText(),
        document.activeElement,
      ]).toStrictEqual(["Lunar Lander", COVER, READY_TEXT, playButton()]);
    });

    it("shares from the Catalogs view a catalog of the folder on Autonomi: one that names its lasting address, one imported by its address while its file is as it came; none for one only on this computer, nor for the OS's own", async () => {
      const catalogs = fakeCatalogs([openFlash()]);

      files.set(
        "Published.json",
        json(
          JSON.stringify({
            kind: "flash",
            lasting: {
              address: THIRD,
              id: "1".repeat(32),
              published: "2026-11-17T18:00:00Z",
            },
            movies: [{ source: { address: OTHER }, title: "Lunar Lander" }],
            title: "Published",
            version: 1,
          })
        )
      );
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch(true, catalogs);
      await press("#import-mode");
      await enterImport(CATALOG_AT);
      await press("#catalogs-mode");

      expect(rowsOf()).toStrictEqual([
        ["Open Flash", "Comes with the OS · 2 movies", ["Hide"]],
        ["Arcade", "Arcade.json · 1 movie", ["Edit", "Remove"]],
        ["Published", "Published.json · 1 movie", ["Edit", "Share", "Remove"]],
        [
          "Retro Games",
          "Retro Games.json · 2 movies",
          ["Edit", "Share", "Remove"],
        ],
      ]);

      await press("#catalogs button[title='Share Published']");
      await press("#catalogs button[title='Share Retro Games']");

      expect(shared()).toStrictEqual([
        [{ playlist: THIRD, title: "Published" }],
        [{ playlist: CATALOG_AT, title: "Retro Games" }],
      ]);

      files.set(
        "Retro Games.json",
        json(catalogText("Retro Gamez", SHARED_MOVIES))
      );
      catalogs.change();
      await flush();

      expect(rowsOf()[3]).toStrictEqual([
        "Retro Gamez",
        "Retro Games.json · 2 movies",
        ["Edit", "Remove"],
      ]);
    });

    it("forgets the address of a catalog removed, and keeps none for one imported from a file", async () => {
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch();
      await press("#import-mode");
      await enterImport(CATALOG_AT);
      await press("#catalogs-mode");
      await press("#catalogs button[title='Remove Retro Games']");
      await press("#catalogs .question button");

      expect(localStorage.getItem("flash-imported")).toBe("[]");

      picks = [pickedFile("retro.json", json(SHARED))];
      await press("#import-file");

      expect(rowsOf()[1]).toStrictEqual([
        "Retro Games",
        "Retro Games.json · 2 movies",
        ["Remove"],
      ]);
    });

    it("says in the footer why the OS did not open its Share window for a catalog, and offers no Share on an OS without one", async () => {
      catalogsAt.set(CATALOG_AT, json(SHARED));
      share?.open.mockRejectedValue(
        Object.assign(new Error("Share wants a click in the app."), {
          code: "denied",
        })
      );
      await launch();
      await press("#import-mode");
      await enterImport(CATALOG_AT);
      await press("#catalogs-mode");
      await press("#catalogs button[title='Share Retro Games']");

      expect(statusText()).toBe("Share wants a click in the app.");

      share = undefined;
      document.body.innerHTML = PAGE_BODY;
      await launch();
      await press("#catalogs-mode");

      expect(rowsOf()[1]).toStrictEqual([
        "Retro Games",
        "Retro Games.json · 2 movies",
        ["Remove"],
      ]);
    });

    describe("one of the OS's default catalogs, at its copy on the Autonomi network", () => {
      const OPEN_FLASH_ROW: [string, string, string[]] = [
        "Open Flash",
        "Comes with the OS · 2 movies",
        ["Hide"],
      ];

      beforeEach(() => {
        catalogsAt.set(OPEN_FLASH_AT, json(openFlash().text));
      });

      it("shares it from its row of the Catalogs view, Share before Hide, straight from the click, at that address under its title; none for one the OS names no copy of, nor for one hidden, which has Show alone", async () => {
        await launch(true, fakeCatalogs([openFlashAt(), moreFlash()]));
        await press("#catalogs-mode");

        expect([
          rowsOf(),
          [
            ...document.querySelectorAll<HTMLButtonElement>(
              "#catalogs li button"
            ),
          ].map(({ title }) => title),
        ]).toStrictEqual([
          [
            ["Open Flash", "Comes with the OS · 2 movies", ["Share", "Hide"]],
            ["More Flash", "Comes with the OS · 1 movie", ["Hide"]],
            ["Arcade", "Arcade.json · 1 movie", ["Edit", "Remove"]],
          ],
          [
            "Share Open Flash",
            "Hide Open Flash",
            "Hide More Flash",
            "Edit Arcade",
            "Remove Arcade",
          ],
        ]);

        (
          document.querySelector(
            "#catalogs button[title='Share Open Flash']"
          ) as HTMLButtonElement
        ).click();

        expect(shared()).toStrictEqual([
          [{ playlist: OPEN_FLASH_AT, title: "Open Flash" }],
        ]);

        await flush();

        expect([statusText(), networkAsked()]).toStrictEqual(["", [0, 0]]);

        await press("#catalogs button[title='Hide Open Flash']");

        expect([rowsOf()[0], rowsOf("Hidden catalogs")]).toStrictEqual([
          ["More Flash", "Comes with the OS · 1 movie", ["Hide"]],
          [["Open Flash", "Comes with the OS · 2 movies", ["Show"]]],
        ]);
      });

      it("says in the footer why the OS did not open its Share window for it, and offers no Share on an OS without one, nor on an older OS, which names no copy", async () => {
        share?.open.mockRejectedValue(
          Object.assign(new Error("Share wants a click in the app."), {
            code: "denied",
          })
        );
        await launch(true, fakeCatalogs([openFlashAt()]));
        await press("#catalogs-mode");
        await press("#catalogs button[title='Share Open Flash']");

        expect(statusText()).toBe("Share wants a click in the app.");

        document.body.innerHTML = PAGE_BODY;
        await launch(true, fakeCatalogs([openFlash()]));
        await press("#catalogs-mode");

        expect(rowsOf()[0]).toStrictEqual(OPEN_FLASH_ROW);

        share = undefined;
        document.body.innerHTML = PAGE_BODY;
        await launch(true, fakeCatalogs([openFlashAt()]));
        await press("#catalogs-mode");

        expect(rowsOf()[0]).toStrictEqual(OPEN_FLASH_ROW);
      });

      it("shows it for a link to it on its own shelf, brought into view: nothing read from the network, no shelf of the link's and no Import, nothing kept", async () => {
        const box = layOut(700);

        await launch(true, fakeCatalogs([openFlashAt()]), undefined, {
          link: { playlist: OPEN_FLASH_AT, title: "Road trip" },
        });

        expect([
          message().hidden,
          headings(),
          Boolean(linkShelf()),
          networkAsked(),
          [...files.keys()],
          localStorage.length,
          statusText(),
        ]).toStrictEqual([
          false,
          ["Open Flash (2)", "Arcade (1)", "Your Flash files (1)"],
          false,
          [0, 0],
          ["Arcade.json", "notes.txt", "pong.swf"],
          0,
          "",
        ]);
        expect([
          scroller().scrollTop,
          box.mock.contexts.length,
          box.mock.contexts[0] === defaultShelfOf("open-flash"),
        ]).toStrictEqual([600, 1, true]);
      });

      it("shows it again first if the user hid it, with no shelf of the link's even for a moment; a link to it heard while a movie plays stops the movie for the library, as a link to any catalog does", async () => {
        const catalogs = fakeCatalogs(
          [openFlashAt(), moreFlash()],
          ["open-flash"]
        );
        const drawn = countLinkShelves();

        await launch(false, catalogs);
        await press("button[title='Play Space Game']");
        await hearLink({ playlist: OPEN_FLASH_AT });
        await flush();

        expect([
          catalogs.show.mock.calls,
          playerShown(),
          message().hidden,
          headings(),
          hiddenLine().hidden,
          drawn(),
          networkAsked(),
        ]).toStrictEqual([
          [["open-flash"]],
          false,
          false,
          ["Recently played (1)", "Open Flash (2)", "More Flash (1)"],
          true,
          0,
          [1, 1],
        ]);
      });

      it("says why the OS did not show it again, as Show says it, and leaves it hidden, with no shelf of the link's", async () => {
        const catalogs = fakeCatalogs([openFlashAt()], ["open-flash"]);

        catalogs.show.mockRejectedValueOnce(
          Object.assign(new Error("No such catalog"), { code: "not-found" })
        );
        await launch(true, catalogs, undefined, {
          link: { playlist: OPEN_FLASH_AT },
        });

        expect([
          statusText(),
          headings(),
          hiddenSummary().textContent,
          Boolean(linkShelf()),
          networkAsked(),
        ]).toStrictEqual([
          "No such catalog",
          ["Arcade (1)", "Your Flash files (1)"],
          "Show hidden catalogs (1)",
          false,
          [0, 0],
        ]);
      });

      it("is overtaken by a newer link heard before it is known to be one, and not shown again for it", async () => {
        const catalogs = fakeCatalogs([openFlashAt()], ["open-flash"]);

        catalogsAt.set(CATALOG_AT, json(SHARED));
        await launch(true, catalogs);
        handlers.get("link")?.({
          link: { playlist: OPEN_FLASH_AT },
          type: "link",
        });
        await hearLink({ playlist: CATALOG_AT });
        await flush();

        expect([
          catalogs.show.mock.calls,
          headings(),
          linkButtons(),
          hiddenSummary().textContent,
        ]).toStrictEqual([
          [],
          ["Retro Games (2)", "Arcade (1)", "Your Flash files (1)"],
          ["Import"],
          "Show hidden catalogs (1)",
        ]);
      });

      it("shows the movie a link names in it ready to play, named and pictured as the catalog lists it, and nothing read from the network; ◀ Library shows the catalog's own shelf, shown again", async () => {
        const catalogs = fakeCatalogs([openFlashAt()], ["open-flash"]);

        await launch(true, catalogs, undefined, {
          link: { address: OTHER, playlist: OPEN_FLASH_AT, title: "Road trip" },
        });

        expect([
          loading().hidden,
          loadingTitle(),
          coverShown(),
          cardButtons(),
          loadingText(),
          networkAsked(),
          catalogs.show.mock.calls,
        ]).toStrictEqual([
          false,
          "Lunar Lander",
          COVER,
          ["Play", "Share", "◀ Library"],
          READY_TEXT,
          [0, 0],
          [["open-flash"]],
        ]);

        await press("#loading-cancel");

        expect([
          message().hidden,
          headings(),
          Boolean(linkShelf()),
          networkAsked(),
        ]).toStrictEqual([
          false,
          ["Open Flash (2)", "Arcade (1)", "Your Flash files (1)"],
          false,
          [0, 0],
        ]);
      });

      it("reads a link's catalog from the network as before when it is none of the default catalogs, and on an older OS, which names no copy of them, one that is", async () => {
        catalogsAt.set(CATALOG_AT, json(SHARED));
        await launch(true, fakeCatalogs([openFlashAt()]), undefined, {
          link: { playlist: CATALOG_AT },
        });

        expect([
          headings(),
          linkNote(),
          linkButtons(),
          networkAsked(),
        ]).toStrictEqual([
          [
            "Retro Games (2)",
            "Open Flash (2)",
            "Arcade (1)",
            "Your Flash files (1)",
          ],
          "From a link: not in your Flash folder",
          ["Import"],
          [1, 1],
        ]);

        document.body.innerHTML = PAGE_BODY;
        await launch(true, fakeCatalogs([openFlash()]), undefined, {
          link: { playlist: OPEN_FLASH_AT },
        });

        expect([
          headings(),
          linkNote(),
          linkButtons(),
          networkAsked(),
        ]).toStrictEqual([
          [
            "Open Flash (2)",
            "Open Flash (2)",
            "Arcade (1)",
            "Your Flash files (1)",
          ],
          "From a link: not in your Flash folder",
          ["Import"],
          [1, 1],
        ]);
      });
    });
  });

  describe("the loading view, while what a link names opens", () => {
    const CATALOG_AT = "ef".repeat(32);
    const SHARED = catalogText("Retro Games", [
      { cover: COVER, source: { address: OTHER }, title: "Lunar Lander" },
      { source: { address: THIRD }, title: "Iceway" },
    ]);
    const LINK_BUTTON = "section[data-link] .from-link button";

    const sharedFile = (): Downloaded => {
      const bytes = json(SHARED);

      return {
        bytes: Uint8Array.from(bytes).buffer,
        contentType: "application/json",
        size: bytes.length,
      };
    };

    it("stands in place of the shelves, under the bar, from a launch with a link to a movie until the movie shows ready to play: a ring and Opening the shared movie…, read out as a status", async () => {
      const catalogs = fakeCatalogs([openFlash()]);
      const release = holdDefaults(catalogs);

      await launch(false, catalogs, undefined, { link: { address: OTHER } });

      expect([
        message().hidden,
        openingView().hidden,
        openingLine().textContent,
        openingLine().getAttribute("role"),
        Boolean(openingView().querySelector(".spinner")),
        shelvesBlock().hidden,
        setupBlock().hidden,
        hiddenLine().hidden,
        loading().hidden,
      ]).toStrictEqual([
        false,
        false,
        "Opening the shared movie…",
        "status",
        true,
        true,
        true,
        true,
        true,
      ]);

      release();
      await flush();

      expect([
        openingView().hidden,
        message().hidden,
        loading().hidden,
        loadingTitle(),
        cardButtons(),
        document.activeElement,
      ]).toStrictEqual([
        true,
        true,
        false,
        "Lunar Lander",
        ["Play", "Share", "◀ Library"],
        playButton(),
      ]);
    });

    it("stands there at once for a link heard while a movie plays, the movie stopped, until the movie the link names shows ready to play", async () => {
      const catalogs = fakeCatalogs([openFlash()]);

      await launch(true, catalogs);
      await press("button[title='Play pong']");

      const release = holdDefaults(catalogs);

      handlers.get("link")?.({ link: { address: OTHER }, type: "link" });

      expect([
        playerShown(),
        document.title,
        message().hidden,
        openingView().hidden,
        openingLine().textContent,
        shelvesBlock().hidden,
      ]).toStrictEqual([
        false,
        "Flash Player",
        false,
        false,
        "Opening the shared movie…",
        true,
      ]);

      release();
      await flush();

      expect([
        openingView().hidden,
        loading().hidden,
        loadingTitle(),
      ]).toStrictEqual([true, false, "Lunar Lander"]);
    });

    it("says Opening the shared catalog… from a launch with a link to a catalog until the catalog is read and its shelf shows, first", async () => {
      let found: ((target: { address: string }) => void) | undefined;

      pointer = {
        resolve: jest.fn(
          () =>
            new Promise<{ address: string }>((resolve) => {
              found = resolve;
            })
        ),
      };
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch(true, undefined, undefined, {
        link: { playlist: CATALOG_AT, title: "Road trip" },
      });

      expect([
        message().hidden,
        openingView().hidden,
        openingLine().textContent,
        openingLine().getAttribute("role"),
        shelvesBlock().hidden,
        networkAsked(),
      ]).toStrictEqual([
        false,
        false,
        "Opening the shared catalog…",
        "status",
        true,
        [0, 0],
      ]);

      found?.({ address: CATALOG_AT });
      await flush();

      expect([
        openingView().hidden,
        shelvesBlock().hidden,
        headings(),
        linkButtons(),
      ]).toStrictEqual([
        true,
        false,
        ["Retro Games (2)", "Arcade (1)", "Your Flash files (1)"],
        ["Import"],
      ]);
    });

    it("gives way to the shelf saying why, for a catalog that cannot be read, with Try again, which reads it again on the shelf itself", async () => {
      let fail: ((error: Error) => void) | undefined;

      await launch();
      networkDownload
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              fail = reject;
            })
        )
        .mockReturnValueOnce(
          new Promise(() => {
            // empty
          })
        );
      await hearLink({ playlist: CATALOG_AT, title: "Road trip" });

      expect([
        openingView().hidden,
        openingLine().textContent,
        shelvesBlock().hidden,
      ]).toStrictEqual([false, "Opening the shared catalog…", true]);

      fail?.(new Error("No file was found at that address"));
      await flush();

      expect([
        openingView().hidden,
        shelvesBlock().hidden,
        headings()[0],
        linkText(),
        linkButtons(),
      ]).toStrictEqual([
        true,
        false,
        "Road trip",
        "No file was found at that address",
        ["Try again"],
      ]);

      await press(LINK_BUTTON);

      expect([
        openingView().hidden,
        shelvesBlock().hidden,
        linkText(),
        networkAsked(),
      ]).toStrictEqual([true, false, "Downloading the catalog…", [2, 2]]);
    });

    it("says Opening the shared movie… for a link that names a movie in the catalog too, until the movie shows ready to play: the catalog read and drawn behind it shows no library", async () => {
      const { list } = fakeFolder;
      const answers: (() => void)[] = [];

      jest.spyOn(fakeFolder, "list").mockImplementation(async () => {
        await new Promise<void>((resolve) => {
          answers.push(() => resolve());
        });

        return list();
      });
      catalogsAt.set(CATALOG_AT, json(SHARED));
      await launch(true, undefined, undefined, {
        link: { address: OTHER, playlist: CATALOG_AT },
      });

      expect([
        openingView().hidden,
        openingLine().textContent,
        shelvesBlock().hidden,
        loading().hidden,
        networkAsked(),
      ]).toStrictEqual([
        false,
        "Opening the shared movie…",
        true,
        true,
        [1, 1],
      ]);

      while (loading().hidden && answers.length > 0) {
        answers.pop()?.();
        // eslint-disable-next-line no-await-in-loop
        await flush();

        expect([loading().hidden, openingView().hidden]).not.toStrictEqual([
          true,
          true,
        ]);
      }

      expect([
        openingView().hidden,
        message().hidden,
        loading().hidden,
        loadingTitle(),
        coverShown(),
        headings()[0],
      ]).toStrictEqual([
        true,
        true,
        false,
        "Lunar Lander",
        COVER,
        "Retro Games (2)",
      ]);
    });

    it("ends on Catalogs, which shows the Catalogs view, and the link's catalog shows on the shelves all the same once read", async () => {
      let arrive: ((value: Downloaded) => void) | undefined;

      await launch();
      networkDownload.mockImplementationOnce(
        () =>
          new Promise<Downloaded>((resolve) => {
            arrive = resolve;
          })
      );
      await hearLink({ playlist: CATALOG_AT });

      expect(openingView().hidden).toBe(false);

      await press("#catalogs-mode");

      expect([
        openingView().hidden,
        catalogsView().hidden,
        document.activeElement,
      ]).toStrictEqual([true, false, catalogsView()]);

      arrive?.(sharedFile());
      await flush();

      expect([openingView().hidden, catalogsView().hidden]).toStrictEqual([
        true,
        false,
      ]);

      await press("#catalogs-mode");

      expect([
        shelvesBlock().hidden,
        headings()[0],
        linkButtons(),
      ]).toStrictEqual([false, "Retro Games (2)", ["Import"]]);
    });

    it("ends for a file handed over meanwhile: a movie dropped plays, a catalog opened is imported, and the link's shelf says its catalog is on its way", async () => {
      await launch();
      networkDownload.mockReturnValue(
        new Promise(() => {
          // empty
        })
      );
      await hearLink({ playlist: CATALOG_AT, title: "Road trip" });

      expect(openingView().hidden).toBe(false);

      handlers.get("drop")?.({ files: [file("a.swf")], type: "drop" });

      expect([openingView().hidden, playerShown()]).toStrictEqual([true, true]);

      await press("#back");

      expect([
        openingView().hidden,
        shelvesBlock().hidden,
        headings()[0],
        linkText(),
      ]).toStrictEqual([true, false, "Road trip", "Downloading the catalog…"]);

      await hearLink({ playlist: CATALOG_AT, title: "Road trip" });

      expect(openingView().hidden).toBe(false);

      handlers.get("open-file")?.({
        file: pickedFile(
          "Arcade 2.json",
          catalog("Arcade 2", [{ source: { address: THIRD }, title: "Iceway" }])
        ),
        type: "open-file",
      });
      await flush();
      await flush();

      expect([
        openingView().hidden,
        shelvesBlock().hidden,
        statusText(),
        headings(),
      ]).toStrictEqual([
        true,
        false,
        "Imported Arcade 2 (1 movie) into your folder.",
        ["Road trip", "Arcade (1)", "Arcade 2 (1)", "Your Flash files (1)"],
      ]);
    });

    it("shows no library before one of the default catalogs a link names: it stands while the default catalogs are read, then gives way to that catalog's own shelf, in view", async () => {
      const catalogs = fakeCatalogs([openFlashAt()]);

      await launch(true, catalogs);
      await press("button[title='Play pong']");

      const release = holdDefaults(catalogs);

      await hearLink({ playlist: OPEN_FLASH_AT });

      expect([
        playerShown(),
        message().hidden,
        openingView().hidden,
        openingLine().textContent,
        shelvesBlock().hidden,
      ]).toStrictEqual([
        false,
        false,
        false,
        "Opening the shared catalog…",
        true,
      ]);

      const box = layOut(700);

      release();
      await flush();

      expect([
        openingView().hidden,
        shelvesBlock().hidden,
        headings(),
        scroller().scrollTop,
        box.mock.contexts.length,
        box.mock.contexts[0] === defaultShelfOf("open-flash"),
        networkAsked(),
      ]).toStrictEqual([
        true,
        false,
        [
          "Recently played (1)",
          "Open Flash (2)",
          "Arcade (1)",
          "Your Flash files (1)",
        ],
        600,
        1,
        true,
        [0, 0],
      ]);
    });

    it("stands while the OS shows again a default catalog the user hid, which a link names, then gives way to its shelf, in view", async () => {
      const catalogs = fakeCatalogs([openFlashAt()], ["open-flash"]);
      let showAgain: (() => void) | undefined;

      catalogs.show.mockImplementationOnce(
        (id: string) =>
          new Promise((resolve) => {
            showAgain = () => {
              catalogs.hidden.delete(id);
              catalogs.change();
              resolve({ ok: true });
            };
          })
      );

      const box = layOut(700);

      await launch(true, catalogs, undefined, {
        link: { playlist: OPEN_FLASH_AT },
      });

      expect([
        message().hidden,
        openingView().hidden,
        shelvesBlock().hidden,
        hiddenLine().hidden,
        catalogs.show.mock.calls,
      ]).toStrictEqual([false, false, true, true, [["open-flash"]]]);

      showAgain?.();
      await flush();

      expect([
        openingView().hidden,
        shelvesBlock().hidden,
        headings(),
        hiddenLine().hidden,
        scroller().scrollTop,
        box.mock.contexts.length,
      ]).toStrictEqual([
        true,
        false,
        ["Open Flash (2)", "Arcade (1)", "Your Flash files (1)"],
        true,
        600,
        1,
      ]);
    });

    it("is never shown on a plain launch, nor on one that hands over a file, a link with it or not", async () => {
      let opened = countOpenings();

      await launch();

      expect([
        opened(),
        openingView().hidden,
        shelvesBlock().hidden,
      ]).toStrictEqual([0, true, false]);

      document.body.innerHTML = PAGE_BODY;
      opened = countOpenings();
      await launch(true, undefined, file("Game Demo.swf"), {
        link: { address: OTHER },
      });

      expect([opened(), document.title]).toStrictEqual([
        0,
        "Flash Player - Game Demo",
      ]);

      document.body.innerHTML = PAGE_BODY;
      opened = countOpenings();
      await launch(
        true,
        undefined,
        pickedFile("Retro Games.json", json(SHARED))
      );

      expect([opened(), openingView().hidden, headings()]).toStrictEqual([
        0,
        true,
        ["Arcade (1)", "Retro Games (2)", "Your Flash files (1)"],
      ]);
    });

    it("turns its ring, and stills it for one who asks for reduced motion", () => {
      const reduced =
        /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/.exec(
          PAGE_STYLE
        )?.[1] ?? "";

      expect([
        /\.spinner\s*\{[^}]*animation:\s*spin\b/.test(PAGE_STYLE),
        /\.spinner\s*\{\s*animation:\s*none;\s*\}/.test(reduced),
      ]).toStrictEqual([true, true]);
    });
  });
});

describe("the Flash Player's manifest", () => {
  it("is version 1.0.0 (reset before the launch; it has the Catalogs view)", () => {
    const manifest = JSON.parse(
      readFileSync(join(PACKS_DIR, "ruffle/manifest.json"), "utf8")
    ) as { id: string; version: string };

    expect([manifest.id, manifest.version]).toStrictEqual(["ruffle", "1.0.4"]);
  });
});
