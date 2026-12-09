import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
  shippedVideosText,
} from "__tests__/apps/autotube/fakeOs";
import App from "apps/autotube/App";
import { MAX_CATALOG_BYTES, WRONG_VERSION_TEXT } from "apps/autotube/catalog";
import { getFormattedSize } from "apps/autotube/format";
import { UP_NEXT_COUNT } from "apps/autotube/functions";
import {
  columnsFor,
  lastCatalogText,
  NO_CATALOG_TITLE,
  nothingMatchesText,
} from "apps/autotube/Home";
import {
  CATALOG_FILE_INPUT_LABEL,
  COMPUTER_FILE_LABEL,
  OS_FILE_LABEL,
} from "apps/autotube/ImportSheet";
import {
  BY_ADDRESS_LABEL,
  CATALOG_ADDRESS_LABEL,
  OPEN_CATALOG_LABEL,
  OPEN_LABEL,
  OPEN_WAYS_LABEL,
} from "apps/autotube/OpenCatalog";
import {
  getSettings,
  loadSettings,
  SETTINGS_KEY,
} from "apps/autotube/settings";
import { THEME_TOKENS } from "apps/autotube/theme";
import { keepPicture } from "apps/autotube/thumbnailCache";
import { LONG_PRESS_MS } from "apps/autotube/TopBar";
import { LAST_CATALOG_KEY } from "apps/autotube/useCatalog";
import {
  loadQuestionText,
  NOT_A_CATALOG_FILE_TEXT,
  SAVE_LOADED_TEXT,
  TOO_LARGE_FILE_TEXT,
} from "apps/autotube/useLoadCatalog";


const LEGO = "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const LEGO_TITLE = "LEGO (sample from try.autonomi.com)";
const ADDRESS = "ab".repeat(32);
const LOADED_NAME = "AutoTube-abababab.json";
const SHIPPED = shippedVideosText();
const SHIPPED_TITLES = (
  JSON.parse(SHIPPED) as { videos: { title: string }[] }
).videos.map(({ title }) => title);
const NAME = "AutoTube.json";

let systemDark: boolean;
const observed = new Map<Element, ResizeObserverCallback>();

class FakeResizeObserver {
  private readonly callback: ResizeObserverCallback;

  public constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  public disconnect(): void {
    observed.forEach((callback, element) => {
      if (callback === this.callback) observed.delete(element);
    });
  }

  public observe(element: Element): void {
    observed.set(element, this.callback);
  }
}

let container: HTMLDivElement;
let root: Root;
let fake: FakeOs;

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

const catalogText = (
  videos: Record<string, unknown>[],
  playlists: Record<string, unknown>[] = []
): string => JSON.stringify({ playlists, version: 1, videos });

const video = (
  n: number,
  fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
  id: `v-${n}`,
  source: { address: n.toString(16).padStart(64, "0") },
  title: `Video ${n}`,
  ...fields,
});

const render = async (catalog: false | string = SHIPPED): Promise<void> => {
  fake.emit(
    "launch",
    catalog === false ? {} : { file: fake.addFile(NAME, catalog) }
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  await settle();
};

const app = (): HTMLElement => {
  const element = container.querySelector<HTMLElement>("[data-theme]");

  if (!element) throw new Error("No app");

  return element;
};

const resize = (width: number): void => {
  act(() => {
    observed.forEach((callback, element) =>
      callback(
        [
          {
            contentRect: {
              width: element.tagName === "MAIN" ? width - 120 : width,
            },
          } as ResizeObserverEntry,
        ],
        {} as ResizeObserver
      )
    );
  });
};

const cards = (): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>("[role=link][data-video]"),
];

const cardTitles = (): string[] =>
  cards().map((card) => card.querySelector(".card-title")?.textContent ?? "");

const cardOf = (title: string): HTMLElement => {
  const match = cards().find(
    (card) => card.getAttribute("aria-label") === title
  );

  if (!match) throw new Error(`No card "${title}"`);

  return match;
};

const metaOf = (title: string): string =>
  cardOf(title).querySelector(".meta")?.textContent ?? "";

const button = (name: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const hasButton = (name: string): boolean =>
  [...container.querySelectorAll("button")].some(
    ({ textContent }) => textContent?.trim() === name
  );

const addressField = (): HTMLInputElement | null =>
  container.querySelector<HTMLInputElement>(
    `input[aria-label='${CATALOG_ADDRESS_LABEL}']`
  );

const confirmText = (): string | undefined =>
  container.querySelector(".confirm p")?.textContent ?? undefined;

const requestsOf = (method: string): unknown[] =>
  fake.requests
    .filter((request) => request.method === method)
    .map(({ params }) => params);

const chooseOnComputer = async (file: File): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>(
    `input[aria-label='${CATALOG_FILE_INPUT_LABEL}']`
  );

  if (!input) throw new Error("No chooser of a catalog file");

  act(() => {
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [file],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
  await settle();
};

const chips = (): string[] =>
  [...container.querySelectorAll(".tags .chip")].map(
    (chip) =>
      `${chip.textContent ?? ""}${chip.getAttribute("aria-pressed") === "true" ? "*" : ""}`
  );

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const press = async (element: Element, key: string): Promise<boolean> => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
  });

  act(() => {
    element.dispatchEvent(event);
  });
  await settle();

  return event.defaultPrevented;
};

const searchField = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>(
    "input[aria-label='Search videos']"
  );

  if (!input) throw new Error("No search");

  return input;
};

const type = async (input: HTMLInputElement, value: string): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};

const choose = async (
  select: HTMLSelectElement,
  value: string
): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      "value"
    )?.set?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const sortSelect = (): HTMLSelectElement => {
  const select = container.querySelector<HTMLSelectElement>(
    "select[aria-label='Sort videos']"
  );

  if (!select) throw new Error("No sort");

  return select;
};

const THREE = catalogText([
  video(1, {
    addedAt: "2026-10-01",
    duration: 600,
    tags: ["lego"],
    title: "Bricks",
  }),
  video(2, {
    addedAt: "2026-10-20",
    duration: 125,
    tags: ["talk", "lego"],
    title: "A talk",
  }),
  video(3, { addedAt: "2026-10-10", duration: 30, title: "Clouds" }),
]);

describe("autoTube's pack", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      IntersectionObserver: undefined,
      matchMedia: jest.fn((query: string) => ({
        addEventListener: jest.fn(),
        matches: query === "(prefers-color-scheme: dark)" && systemDark,
        removeEventListener: jest.fn(),
      })),
      ResizeObserver: FakeResizeObserver,
    });
  });

  beforeEach(() => {
    window.localStorage.clear();
    act(() => loadSettings());
    fake = installFakeOs();
    systemDark = false;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    removeFakeOs();
    observed.clear();
  });

  describe("its catalog", () => {
    it("is the file the window was launched with, read from what came with it", async () => {
      await render();

      expect(cardTitles()).toStrictEqual([
        ...SHIPPED_TITLES.slice(1),
        LEGO_TITLE,
      ]);
      expect(fake.requests).toStrictEqual([]);
      expect(window.localStorage.getItem(LAST_CATALOG_KEY)).toBe(NAME);
    });

    it("shows cards of shimmer until the OS has launched the window", async () => {
      container = document.createElement("div");
      document.body.append(container);
      root = createRoot(container);
      act(() => root.render(<App />));
      await settle();

      const skeleton = container.querySelectorAll(".skeleton").length;

      act(() => fake.emit("launch", { file: fake.addFile(NAME, THREE) }));
      await settle();

      expect(skeleton).toBe(8);
      expect(cards()).toHaveLength(3);
    });

    it("asks for one when the window opened with none, naming the one opened last", async () => {
      window.localStorage.setItem(LAST_CATALOG_KEY, "Trip.json");
      await render(false);

      expect(container.querySelector("h2")?.textContent).toBe(NO_CATALOG_TITLE);
      expect(container.textContent).toContain(lastCatalogText("Trip.json"));
      expect(button(OPEN_CATALOG_LABEL).className).toBe("pill primary");
    });

    it("offers three ways once Open a catalog… is pressed: a file of the OS, an Autonomi address (its box shown when pressed), a file of this computer", async () => {
      await render(false);

      const before = [
        hasButton(OS_FILE_LABEL),
        button(OPEN_CATALOG_LABEL).getAttribute("aria-expanded"),
      ];

      await click(button(OPEN_CATALOG_LABEL));

      const ways = [
        ...container.querySelectorAll(
          `[aria-label='${OPEN_WAYS_LABEL}'] .actions button`
        ),
      ].map(({ textContent }) => textContent);
      const boxBefore = addressField() ?? undefined;

      await click(button(BY_ADDRESS_LABEL));

      expect(before).toStrictEqual([false, "false"]);
      expect(ways).toStrictEqual([
        OS_FILE_LABEL,
        BY_ADDRESS_LABEL,
        COMPUTER_FILE_LABEL,
      ]);
      expect([
        boxBefore,
        addressField()?.placeholder,
        button(OPEN_LABEL).disabled,
      ]).toStrictEqual([undefined, "Autonomi Address", true]);
      expect(fake.requests).toStrictEqual([]);
    });

    it("opens the file of the OS the user chooses in the OS's dialog, a catalog file", async () => {
      await render(false);
      fake.picks.push(fake.addFile("Trip.json", THREE));
      await click(button(OPEN_CATALOG_LABEL));
      await click(button(OS_FILE_LABEL));

      expect(fake.requests).toContainEqual({
        method: "pick.open",
        params: { types: [".json"] },
      });
      expect(cards()).toHaveLength(3);
      expect(window.localStorage.getItem(LAST_CATALOG_KEY)).toBe("Trip.json");
    });

    it("stays as it was when the user cancels the dialog, and says why when the OS refuses it", async () => {
      await render(false);
      await click(button(OPEN_CATALOG_LABEL));
      await click(button(OS_FILE_LABEL));

      const cancelled = container.querySelector("h2")?.textContent;

      fake.failNext.set(
        "pick.open",
        osError("denied", "a file dialog is already open for this app")
      );
      await click(button(OS_FILE_LABEL));

      expect(cancelled).toBe(NO_CATALOG_TITLE);
      expect(container.querySelector("[role=alert]")?.textContent).toBe(
        "The catalog could not be opened: a file dialog is already open for this app."
      );
    });

    it("opens a catalog by its Autonomi address: its size said and agreed to, downloaded (16 MB at most), saved where the user chooses after a click of its own, then used", async () => {
      const bytes = new TextEncoder().encode(THREE);

      fake.autonomi.head.mockResolvedValueOnce({
        contentType: "application/json",
        size: bytes.length,
      });
      fake.autonomi.download.mockResolvedValueOnce({
        bytes: new Uint8Array(bytes).buffer,
        contentType: "application/json",
        size: bytes.length,
      });
      await render(false);
      await click(button(OPEN_CATALOG_LABEL));
      await click(button(BY_ADDRESS_LABEL));
      await type(addressField() as HTMLInputElement, ` ant://${ADDRESS} `);
      await click(button(OPEN_LABEL));

      const asked = [confirmText(), fake.autonomi.download.mock.calls.length];

      await click(button("Download"));

      const downloaded = [confirmText(), fake.autonomi.download.mock.calls[0]];

      await click(button("Save…"));

      expect(asked).toStrictEqual([
        loadQuestionText(LOADED_NAME, bytes.length),
        0,
      ]);
      expect(downloaded).toStrictEqual([
        SAVE_LOADED_TEXT,
        [ADDRESS, { maxBytes: MAX_CATALOG_BYTES }],
      ]);
      expect(fake.autonomi.head.mock.calls[0][0]).toBe(ADDRESS);
      expect(requestsOf("pick.save")).toStrictEqual([
        expect.objectContaining({
          name: LOADED_NAME,
          type: "application/json",
        }),
      ]);
      expect([
        cards().length,
        window.localStorage.getItem(LAST_CATALOG_KEY),
      ]).toStrictEqual([3, LOADED_NAME]);
    });

    it("downloads nothing when Cancel is pressed at the size, and says why the OS read nothing at the address", async () => {
      fake.autonomi.head.mockResolvedValueOnce({
        contentType: "application/json",
        size: 1234,
      });
      await render(false);
      await click(button(OPEN_CATALOG_LABEL));
      await click(button(BY_ADDRESS_LABEL));
      await type(addressField() as HTMLInputElement, ADDRESS);
      await click(button(OPEN_LABEL));
      await click(button("Cancel"));

      const cancelled = [
        confirmText(),
        fake.autonomi.download.mock.calls.length,
      ];

      fake.autonomi.head.mockRejectedValueOnce(
        osError(
          "not-found",
          "The file could not be found on the Autonomi network"
        )
      );
      await click(button(OPEN_LABEL));

      expect(cancelled).toStrictEqual([undefined, 0]);
      expect(container.querySelector("[role=status]")?.textContent).toBe(
        "The file could not be found on the Autonomi network."
      );
      expect(container.querySelector("h2")?.textContent).toBe(NO_CATALOG_TITLE);
    });

    it("opens a catalog file of this computer: checked as a catalog, saved where the user chooses after a click of its own, then used", async () => {
      await render(false);
      await click(button(OPEN_CATALOG_LABEL));
      await chooseOnComputer(
        new File([THREE], "Trip.json", { type: "application/json" })
      );

      const checked = [confirmText(), requestsOf("pick.save").length];

      await click(button("Save…"));

      expect(checked).toStrictEqual([
        "Trip.json is a catalog of 3 videos, 0 playlists. Save it, and AutoTube uses it as the catalog.",
        0,
      ]);
      expect(requestsOf("pick.save")).toStrictEqual([
        expect.objectContaining({
          name: "Trip.json",
          type: "application/json",
        }),
      ]);
      expect(cards()).toHaveLength(3);
      expect(window.localStorage.getItem(LAST_CATALOG_KEY)).toBe("Trip.json");
    });

    it("refuses a file of this computer that is no catalog, or over 16 MB, saving neither", async () => {
      await render(false);
      await click(button(OPEN_CATALOG_LABEL));
      await chooseOnComputer(
        new File(['{"version":2}'], "old.json", { type: "application/json" })
      );

      const refused = container.querySelector("[role=status]")?.textContent;
      const large = new File(["{}"], "big.json", { type: "application/json" });

      Object.defineProperty(large, "size", { value: MAX_CATALOG_BYTES + 1 });
      await chooseOnComputer(large);

      expect(refused).toBe(NOT_A_CATALOG_FILE_TEXT(WRONG_VERSION_TEXT));
      expect(container.querySelector("[role=status]")?.textContent).toBe(
        TOO_LARGE_FILE_TEXT
      );
      expect(requestsOf("pick.save")).toStrictEqual([]);
      expect(container.querySelector("h2")?.textContent).toBe(NO_CATALOG_TITLE);
    });

    it("offers the same ways on the folder screen, after Choose folder", async () => {
      fake.grants["files.folder"] = true;
      await render(false);

      const pill = button(OPEN_CATALOG_LABEL).className;

      await click(button(OPEN_CATALOG_LABEL));
      fake.picks.push(fake.addFile("Trip.json", THREE));
      await click(button(OS_FILE_LABEL));

      expect(pill).toBe("pill");
      expect(cards()).toHaveLength(3);
    });

    it("is another file the OS gives the window once it is open", async () => {
      await render();
      act(() =>
        fake.emit("open-file", { file: fake.addFile("Trip.json", THREE) })
      );
      await settle();

      expect(cardTitles()).toStrictEqual(["A talk", "Clouds", "Bricks"]);
    });
  });

  describe("the home page", () => {
    it("shows the videos of the catalog the OS ships as cards", async () => {
      await render();

      expect(metaOf(LEGO_TITLE)).toContain(
        `${getFormattedSize(54_903_201)} · sample · autonomi`
      );
      expect(
        ["Night of the Living Dead (1968)", "The Trust Spectrum"].map((title) =>
          metaOf(title).split(" · ").slice(1)
        )
      ).toStrictEqual([
        [getFormattedSize(1_902_907_166), "film", "public domain"],
        [getFormattedSize(34_908_901), "documentary"],
      ]);
      expect(chips()).toStrictEqual([
        "All*",
        "documentary",
        "autonomi",
        "film",
        "public domain",
        "sample",
      ]);
    });

    it("shows every video the OS ships with its thumbnail, from the catalog itself, none with a placeholder", async () => {
      await render();

      const { videos: shipped } = JSON.parse(SHIPPED) as {
        videos: { thumbnail: string; title: string }[];
      };

      expect(
        shipped.map(
          ({ thumbnail, title }) =>
            cardOf(title).querySelector("img")?.getAttribute("src") ===
            thumbnail
        )
      ).toStrictEqual(Array.from({ length: 14 }, () => true));
      expect(
        cards().filter((card) => card.querySelector("[data-placeholder]"))
      ).toHaveLength(0);
    });

    it("shows a placeholder for a video with no thumbnail, and no local chip for one on Autonomi", async () => {
      await render(catalogText([video(1)]));

      expect(cards()[0].querySelector("[data-placeholder]")).not.toBeNull();
      expect(cards()[0].querySelector(".local")).toBeNull();
      expect(cards()[0].querySelector(".duration")).toBeNull();
    });

    it("says there are no videos yet, with Import, when the catalog has none", async () => {
      await render(catalogText([]));

      expect(container.querySelector("h2")?.textContent).toBe("No videos yet");
      expect(
        container.querySelector("section[aria-label='No videos'] button")
          ?.textContent
      ).toBe("Import");
    });

    it("says why a catalog cannot be used, with Reload, which reads its file again", async () => {
      await render('{"version":2}');

      expect(container.querySelector("[role=alert]")?.textContent).toBe(
        WRONG_VERSION_TEXT
      );

      const [handle] = fake.files.keys();

      fake.files.set(handle, {
        ...(fake.files.get(handle) as NonNullable<
          ReturnType<typeof fake.files.get>
        >),
        bytes: new Uint8Array(new TextEncoder().encode(SHIPPED)),
      });
      await click(button("Reload"));

      expect(cards()).toHaveLength(SHIPPED_TITLES.length);
    });

    it("shows a video's length on its badge, and a local chip for a file of the OS", async () => {
      await render(
        catalogText([
          video(1, { duration: 3723.4 }),
          video(2, {
            duration: 75,
            source: { path: "/Users/Public/Videos/clip.mp4" },
          }),
        ])
      );

      expect(
        cards().map((card) => card.querySelector(".duration")?.textContent)
      ).toStrictEqual(["1:02:03", "1:15"]);
      expect(
        cards().map((card) => card.querySelector(".local") !== null)
      ).toStrictEqual([false, true]);
    });

    it("shows more cards when asked, a page at a time", async () => {
      await render(
        catalogText(Array.from({ length: 61 }, (_, index) => video(index + 1)))
      );

      const first = cards().length;

      await click(button("Show more"));

      expect([first, cards().length]).toStrictEqual([60, 61]);
      expect(container.querySelector(".more")).toBeNull();
    });
  });

  describe("thumbnails", () => {
    it("shows one the catalog holds, as it is", async () => {
      const dataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

      await render(catalogText([video(1, { thumbnail: dataUrl })]));

      expect(cards()[0].querySelector("img")?.getAttribute("src")).toBe(
        dataUrl
      );
    });

    it("shows one at an Autonomi address from the thumbnails downloaded before, asking nothing of the network while its card is not seen", async () => {
      keepPicture(LEGO, new Uint8Array([0xff, 0xd8, 0xff, 0]), "image/jpeg");
      await render(
        catalogText([
          video(1, { thumbnail: { address: LEGO } }),
          video(2, { thumbnail: { address: "ab".repeat(32) } }),
        ])
      );

      expect(
        cards().map((card) => card.querySelector("img")?.getAttribute("src"))
      ).toStrictEqual(["data:image/jpeg;base64,/9j/AA==", undefined]);
      expect(fake.autonomi.download).not.toHaveBeenCalled();
    });

    it("shows one at an address once it is kept, as it is downloaded", async () => {
      await render(catalogText([video(1, { thumbnail: { address: LEGO } })]));
      act(() => {
        keepPicture(
          LEGO,
          new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          "image/png"
        );
      });
      await settle();

      expect(cards()[0].querySelector("img")?.getAttribute("src")).toBe(
        "data:image/png;base64,iVBORw=="
      );
    });

    it("never shows a picture file of the OS: a pack reads only the files the user opens with it", async () => {
      await render(
        catalogText([
          video(1, { thumbnail: { path: "/Users/Public/Pictures/a.jpg" } }),
        ])
      );

      expect(cards()[0].querySelector("img")).toBeNull();
      expect(fake.requests).toStrictEqual([]);
    });
  });

  describe("sorting, searching and tags", () => {
    it("shows the latest first, then sorts as chosen, keeping the choice in its setting", async () => {
      await render(THREE);

      const latest = cardTitles();

      await choose(sortSelect(), "shortest");

      expect(latest).toStrictEqual(["A talk", "Clouds", "Bricks"]);
      expect(cardTitles()).toStrictEqual(["Clouds", "A talk", "Bricks"]);
      expect(getSettings().autoTubeSort).toBe("shortest");
      expect(
        JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}")
      ).toStrictEqual({ autoTubeSort: "shortest" });
    });

    it("sorts by the order its setting holds", async () => {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeSort: "longest" })
      );
      act(() => loadSettings());
      await render(THREE);

      expect(cardTitles()).toStrictEqual(["Bricks", "A talk", "Clouds"]);
      expect(sortSelect().value).toBe("longest");
    });

    it("sorts by title, and the oldest first", async () => {
      await render(THREE);
      await choose(sortSelect(), "title");

      const byTitle = cardTitles();

      await choose(sortSelect(), "oldest");

      expect(byTitle).toStrictEqual(["A talk", "Bricks", "Clouds"]);
      expect(cardTitles()).toStrictEqual(["Bricks", "Clouds", "A talk"]);
    });

    it("finds the videos with every word searched, and says when none has them", async () => {
      await render(THREE);
      await type(searchField(), "lego talk");

      const found = cardTitles();

      await type(searchField(), "zebra");

      expect(found).toStrictEqual(["A talk"]);
      expect(container.querySelector("h2")?.textContent).toBe(
        nothingMatchesText("zebra")
      );
    });

    it("clears the search with Clear search, or Esc in the field", async () => {
      await render(THREE);
      await type(searchField(), "zebra");
      await click(button("Clear search"));

      const cleared = [searchField().value, cards().length];

      await type(searchField(), "bricks");
      await press(searchField(), "Escape");

      expect(cleared).toStrictEqual(["", 3]);
      expect([searchField().value, cards().length]).toStrictEqual(["", 3]);
    });

    it("goes to the search with / under 520 px too, focusing it once it is drawn", async () => {
      await render(THREE);
      resize(500);

      const field = searchField();
      const focus = field.focus.bind(field);
      let drawn: string | undefined = "never focused";

      jest.spyOn(field, "focus").mockImplementation((options) => {
        drawn = app().dataset.searching;
        focus(options);
      });

      const taken = await press(cards()[0], "/");

      expect([taken, drawn]).toStrictEqual([true, "true"]);
      expect(document.activeElement).toBe(field);
    });

    it("goes to the search with / pressed on the frame's page itself, where a click on empty space leaves the focus", async () => {
      await render(THREE);

      const taken = await press(document.body, "/");

      expect([taken, app().dataset.searching]).toStrictEqual([true, "true"]);
      expect(document.activeElement).toBe(searchField());
    });

    it("goes to the search with /, but not while typing in a field", async () => {
      await render(THREE);
      const taken = await press(cards()[0], "/");
      const focused = document.activeElement === searchField();

      expect([taken, focused]).toStrictEqual([true, true]);
      await expect(press(searchField(), "/")).resolves.toBe(false);
    });

    it("shows the videos of one tag at a time, the most common tags first", async () => {
      await render(THREE);

      const tags = chips();

      await click(button("lego"));

      const lego = [cardTitles(), chips()];

      await click(button("All"));

      expect(tags).toStrictEqual(["All*", "lego", "talk"]);
      expect(lego).toStrictEqual([
        ["A talk", "Bricks"],
        ["All", "lego*", "talk"],
      ]);
      expect(cards()).toHaveLength(3);
    });
  });

  describe("the theme", () => {
    it("follows the system's at first", async () => {
      systemDark = true;
      await render();

      expect(app().dataset.theme).toBe("dark");
    });

    it("goes to the other theme with the sun or moon, keeping it in its setting", async () => {
      await render();
      await click(button("Use the dark theme (hold for the system's)"));

      const dark = [app().dataset.theme, getSettings().autoTubeTheme];

      await click(button("Use the light theme (hold for the system's)"));

      expect(dark).toStrictEqual(["dark", "dark"]);
      expect([app().dataset.theme, getSettings().autoTubeTheme]).toStrictEqual([
        "light",
        "light",
      ]);
    });

    it("goes back to the system's theme with a long press", async () => {
      systemDark = true;
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeTheme: "light" })
      );
      act(() => loadSettings());
      await render();
      jest.useFakeTimers();

      const toggle = button("Use the dark theme (hold for the system's)");

      act(() => {
        toggle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        jest.advanceTimersByTime(LONG_PRESS_MS);
        toggle.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
        toggle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      jest.useRealTimers();
      await settle();

      expect(getSettings().autoTubeTheme).toBe("system");
      expect(app().dataset.theme).toBe("dark");
    });

    it("has the design's tokens for both themes", () => {
      expect(THEME_TOKENS.light).toMatchObject({
        "--at-accent": "#2FB7C9",
        "--at-bg": "#F6F7F9",
        "--at-text": "#14171C",
      });
      expect(THEME_TOKENS.dark).toMatchObject({
        "--at-accent": "#3CC5D6",
        "--at-bg": "#0F1115",
        "--at-text": "#E8EAF0",
      });
    });
  });

  describe("the layout", () => {
    it("has the rail at the side, and a bar at the bottom under 640 px of window", async () => {
      await render();
      resize(1040);

      const wide = app().dataset.narrow;

      resize(600);

      expect(wide).toBeUndefined();
      expect(app().dataset.narrow).toBe("true");
      expect(
        container.querySelector("nav[aria-label=AutoTube]")
      ).not.toBeNull();
    });

    it("hides the Sort label under 720 px, and the search under 520 px until it is pressed", async () => {
      await render();
      resize(700);

      const compact = [app().dataset.compact, app().dataset.tiny];

      resize(500);
      await click(button("Search videos"));

      expect(compact).toStrictEqual(["true", undefined]);
      expect(app().dataset.tiny).toBe("true");
      expect(app().dataset.searching).toBe("true");
    });

    it("lays the videos out in 1 to 4 columns by the width they have", async () => {
      await render(THREE);
      resize(1200);

      const four = container
        .querySelector<HTMLElement>(".grid")
        ?.style.getPropertyValue("--columns");

      resize(500);

      expect(four).toBe("4");
      expect(
        container
          .querySelector<HTMLElement>(".grid")
          ?.style.getPropertyValue("--columns")
      ).toBe("1");
      expect([459, 460, 719, 720, 979, 980].map(columnsFor)).toStrictEqual([
        1, 2, 2, 3, 3, 4,
      ]);
    });

    it("hides and shows the rail with the menu button", async () => {
      await render();
      await click(button("Hide the menu"));

      const hidden = app().dataset.rail;

      await click(button("Show the menu"));

      expect(hidden).toBe("hidden");
      expect(app().dataset.rail).toBeUndefined();
    });

    it("marks the page on show in the rail", async () => {
      await render();

      const home = container.querySelector("[aria-current=page]")?.textContent;

      await click(button("Playlists"));

      expect(home).toBe("Home");
      expect(container.querySelector("[aria-current=page]")?.textContent).toBe(
        "Playlists"
      );
    });
  });

  describe("the history", () => {
    it("opens a video by its card, with a click or Enter, and goes back and forward", async () => {
      await render();
      await press(cards()[0], "Enter");

      const opened = cards().length;

      await click(button("Back"));

      const back = cards().length;

      await click(button("Forward"));

      expect([opened, back]).toStrictEqual([
        UP_NEXT_COUNT,
        SHIPPED_TITLES.length,
      ]);
      expect(cards()).toHaveLength(UP_NEXT_COUNT);
      expect(button("Forward").disabled).toBe(true);
    });

    it("goes back from a video with Esc, the focus on its card again", async () => {
      await render();
      await click(cards()[0]);
      await press(app(), "Escape");

      expect(cards()).toHaveLength(SHIPPED_TITLES.length);
      expect(document.activeElement).toBe(cards()[0]);
    });

    it("goes back from a video past the first 60 cards, its card focused, Home as many cards and scrolled as it was", async () => {
      await render(
        catalogText(Array.from({ length: 130 }, (_, index) => video(index + 1)))
      );
      await click(button("Show more"));
      await click(button("Show more"));

      const main = container.querySelector("main") as HTMLElement;

      act(() => {
        main.scrollTop = 1500;
        main.dispatchEvent(new Event("scroll"));
      });
      await click(cards()[64]);

      const onItsPage = main.scrollTop;

      await press(app(), "Escape");

      expect(cards()).toHaveLength(130);
      expect((document.activeElement as HTMLElement).dataset.video).toBe(
        "v-65"
      );
      expect([onItsPage, main.scrollTop]).toStrictEqual([0, 1500]);
    });

    it("keeps a video's Up next under its player on a page under 900 px, saying there is nothing more; wider, with nothing more, no column", async () => {
      await render(catalogText([video(1)]));
      resize(1000);
      await click(cards()[0]);

      const narrow = container.querySelector(".up-next")?.textContent;

      resize(1100);

      const { dataset } = container.querySelector(".video-page") as HTMLElement;

      expect(narrow).toBe("Up nextNothing more to play.");
      expect([dataset.narrow, dataset.alone]).toStrictEqual([
        undefined,
        "true",
      ]);
      expect(container.querySelector(".up-next")).toBeNull();
    });

    it("gives the focus to the card of a video whose page went with it, as a tag of the page pressed does", async () => {
      await render(THREE);
      await click(cards()[0]);
      act(() => button("talk").focus());
      await click(button("talk"));

      expect(cardTitles()).toStrictEqual(["A talk"]);
      expect(document.activeElement).toBe(cards()[0]);
    });

    it("leaves the focus on the rail's Home when a video's page is left by it", async () => {
      await render(THREE);
      await click(cards()[0]);

      const home = button("Home");

      act(() => home.focus());
      await click(home);

      expect(cards()).toHaveLength(3);
      expect(document.activeElement).toBe(home);
    });

    it("goes home with the wordmark", async () => {
      await render();
      await click(button("Settings"));
      await click(button("AutoTube home"));

      expect(cards()).toHaveLength(SHIPPED_TITLES.length);
      expect(button("Back").disabled).toBe(false);
    });
  });
});
