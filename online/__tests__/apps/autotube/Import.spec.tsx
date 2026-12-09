import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
  shippedVideosText,
} from "__tests__/apps/autotube/fakeOs";
import App, {
  ADDED_TEXT,
  addedCatalogText,
  UPDATED_TEXT,
} from "apps/autotube/App";
import {
  MAX_CATALOG_BYTES,
  NOT_JSON_TEXT,
  parseCatalog,
  WRONG_VERSION_TEXT,
} from "apps/autotube/catalog";
import { KEPT_AS_IT_WAS_TEXT } from "apps/autotube/catalogFile";
import { getFormattedSize } from "apps/autotube/format";
import { ADDED_RING_MS } from "apps/autotube/Home";
import {
  addCatalogLabel,
  alreadyThereText,
  CATALOG_FILE_INPUT_LABEL,
  CATALOG_TAB_LABEL,
  CHANGED_TEXT,
  CHECK_BUSY_TEXT,
  CHECK_DENIED_TEXT,
  COMPUTER_FILE_LABEL,
  FROM_AUTONOMI_TAB_LABEL,
  INVALID_ADDRESS_TEXT,
  LOAD_CATALOG_LABEL,
  LOCAL_TAB_LABEL,
  NO_CATALOG_OPEN_TEXT,
  nothingNewText,
  OS_FILE_LABEL,
  PICTURE_PROBLEM_TEXT,
  skippedText,
  UPLOAD_TO_LIST_TEXT,
  VIDEO_TAB_LABEL,
} from "apps/autotube/ImportSheet";
import { forgetChosenFiles } from "apps/autotube/localFiles";
import {
  type AutonomiOptions,
  type AutonomiUpload,
  type Os,
  type OsWindow,
} from "apps/autotube/os";
import { loadSettings, setSetting } from "apps/autotube/settings";
import {
  EMPTY_FILE_TEXT,
  OS_FILE_TOO_LARGE_TEXT,
  PICTURE_TYPES,
  VIDEO_TYPES,
} from "apps/autotube/upload";
import { notAddedText, WRITING_TEXT } from "apps/autotube/UploadState";
import {
  UPLOAD_TOO_LARGE_TEXT,
  UPLOADED_VIDEO_TEXT,
} from "apps/autotube/UploadVideo";
import {
  NOT_A_CATALOG_FILE_TEXT,
  tooLargeText,
} from "apps/autotube/useLoadCatalog";
import {
  BUSY_UPLOAD_TEXT,
  CANCELLED_TEXT,
  CONFIRM_IN_OS_TEXT,
  DENIED_UPLOAD_TEXT,
} from "apps/autotube/useUpload";
import { serializeCatalog as craftedText } from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import { AUTONOMI_OFF_TEXT } from "utils/connections";


type PendingUpload = {
  file: AutonomiUpload;
  options: AutonomiOptions;
  reject: (error: unknown) => void;
  resolve: (uploaded: { address: string; size: number }) => void;
};

const ADDRESS = `${"c0ffee".repeat(10)}abcd`;
const TYPED = "ab".repeat(32);
const LEGO = "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const LEGO_TITLE = "LEGO (sample from try.autonomi.com)";
const NAME = "AutoTube.json";
const ONE = "1".repeat(64);
const TWO = "2".repeat(64);
const TARGET = "3".repeat(64);
const OS_VIDEO = "/Users/Public/Videos/clip.mp4";
const FRAME = "data:image/jpeg;base64,/9j/frame";
const SHIPPED = shippedVideosText();
const SHIPPED_VIDEOS = (JSON.parse(SHIPPED) as { videos: unknown[] }).videos
  .length;

const fileOf = (head: string, size = 8000): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const MP4 = fileOf(
  "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174"
);
const PDF = fileOf("255044462d312e370a25e2e3cfd30a");

const mockScrollIntoView = jest.fn();

let fake: FakeOs;
const uploads: PendingUpload[] = [];
let catalogHandle: string;
let container: HTMLDivElement;
let root: Root;
let mounted: boolean;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 10; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const catalogText = (videos: Record<string, unknown>[]): string =>
  JSON.stringify({ version: 1, videos });

const render = async (catalog: false | string = SHIPPED): Promise<void> => {
  if (catalog === false) {
    fake.emit("launch", {});
  } else {
    const file = fake.addFile(NAME, catalog);

    catalogHandle = file.handle;
    fake.emit("launch", { file });
  }
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
  await settle();
};

const closeWindow = (): void => {
  act(() => root.unmount());
  mounted = false;
};

const query = (selector: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(selector);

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

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const link = (title: string): HTMLElement => {
  const match = [
    ...container.querySelectorAll<HTMLElement>("[role=link][data-video]"),
  ].find((element) => element.getAttribute("aria-label") === title);

  if (!match) throw new Error(`No link "${title}"`);

  return match;
};

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const field = (text: string): Field => {
  const label = [
    ...container.querySelectorAll<HTMLLabelElement>(
      ".sheet-panel:not([hidden]) label"
    ),
  ].find((element) => element.textContent === text);
  const input = label
    ? container.querySelector<Field>(`[id="${label.htmlFor}"]`)
    : undefined;

  if (!input) throw new Error(`No field ${text}`);

  return input;
};

const setValue = async (element: Field, value: string): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(element) as object,
      "value"
    )?.set?.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      })
    );
  });
  await settle();
};

const press = async (element: Element, key: string): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
  });
  await settle();
};

type Written = {
  playlists: { id: string; title: string; videos: string[] }[];
  videos: Record<string, unknown>[];
};

const writtenCatalog = (): Written =>
  JSON.parse(fake.textOf(catalogHandle)) as Written;

const lastVideo = (): Record<string, unknown> | undefined =>
  writtenCatalog().videos.at(-1);

const problemText = (): string | undefined =>
  query(".sheet-panel:not([hidden]) .sheet-problem")?.textContent ?? undefined;

const statusText = (): string =>
  query(".sheet-panel:not([hidden]) .sheet-status")?.textContent ?? "";

const openImport = async (catalog?: false | string): Promise<void> => {
  await render(catalog);
  await click(button("Import"));
};

const chooseOnComputer = async (file: File, label: string): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>(
    `input[aria-label='${label}']`
  );

  if (!input) throw new Error(`No chooser ${label}`);

  act(() => {
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [file],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const previewLoads = async (duration = 200): Promise<HTMLVideoElement> => {
  const preview = container.querySelector<HTMLVideoElement>(
    ".chosen-video video"
  );

  if (!preview) throw new Error("No preview");

  Object.defineProperties(preview, {
    currentTime: { configurable: true, value: 0, writable: true },
    duration: { configurable: true, value: duration },
    videoHeight: { configurable: true, value: 360 },
    videoWidth: { configurable: true, value: 640 },
  });
  act(() => {
    preview.dispatchEvent(new Event("loadedmetadata"));
  });
  act(() => {
    preview.dispatchEvent(new Event("seeked"));
  });
  await settle();

  return preview;
};

const chooseComputerVideo = async (catalog?: string): Promise<void> => {
  await openImport(catalog);
  await click(button("Upload a video file"));
  await chooseOnComputer(
    new File([new Uint8Array(MP4)], "holiday.mp4", { type: "video/mp4" }),
    "A video on this computer"
  );
  await previewLoads();
};

const chooseOsVideo = async (catalog?: string): Promise<string> => {
  const picked = fake.addFile("clip.mp4", MP4);

  fake.picks.push(picked);
  await openImport(catalog);
  await click(button("Upload a video file"));
  await click(button("Choose a file in this OS"));
  await previewLoads();

  return picked.handle;
};

const uploadStep = async (
  phase: string,
  loaded?: number,
  total?: number
): Promise<void> => {
  act(() => uploads.at(-1)?.options.onProgress?.({ loaded, phase, total }));
  await settle();
};

const uploaded = async (
  address = ADDRESS,
  size = MP4.length
): Promise<void> => {
  const pending = uploads.at(-1);

  if (!pending) throw new Error("No upload");

  act(() => pending.resolve({ address, size }));
  await settle();
};

const paid = async (): Promise<void> => {
  await uploadStep("awaitingConfirmation");
  await uploadStep("paying");
  await uploadStep("uploading", 1, 2);
};

const LOCAL = catalogText([
  { id: "v-local", source: { path: OS_VIDEO }, title: "Clip" },
]);

const TALKS = JSON.stringify({
  playlists: [
    { id: "p-talks", title: "All talks", videos: ["v-one", "v-two", "v-lego"] },
  ],
  title: "Talks",
  version: 1,
  videos: [
    {
      contentType: "video/mp4",
      description: "The first",
      duration: 61,
      id: "v-one",
      size: 1234,
      source: { address: ONE },
      tags: ["Talk"],
      thumbnail: FRAME,
      title: "One",
    },
    { id: "v-two", source: { address: TWO }, title: "Two" },
    { id: "v-lego", source: { address: LEGO }, title: "Lego again" },
  ],
});
const openCatalogTab = async (catalog?: false | string): Promise<void> => {
  await openImport(catalog);
  await click(button(CATALOG_TAB_LABEL));
};

const catalogArrives = (text: string): void => {
  const bytes = new TextEncoder().encode(text);

  fake.autonomi.head.mockResolvedValueOnce({
    contentType: "application/json",
    size: bytes.length,
  });
  fake.autonomi.download.mockResolvedValueOnce({
    bytes: new Uint8Array(bytes).buffer,
    contentType: "application/json",
    size: bytes.length,
  });
};

const loadCatalogAt = async (address: string): Promise<void> => {
  await setValue(field("Address"), address);
  await click(button(LOAD_CATALOG_LABEL));
};

const summary = (): string | undefined =>
  query(".sheet-panel:not([hidden]) .confirm")?.textContent ?? undefined;

const requestsOf = (method: string): unknown[] =>
  fake.requests
    .filter((request) => request.method === method)
    .map(({ params }) => params);

const tabsOf = (row: HTMLElement): string[] =>
  [...row.querySelectorAll("[role=tab]")].map(
    ({ textContent }) => textContent ?? ""
  );

const selectedOf = (row: HTMLElement): string | undefined =>
  row.querySelector("[role=tab][aria-selected=true]")?.textContent ?? undefined;

const labelledBy = (element: HTMLElement): string | undefined =>
  container.querySelector(
    `[id="${element.getAttribute("aria-labelledby") ?? ""}"]`
  )?.textContent ?? undefined;

const shownPanels = (): (string | undefined)[] =>
  [...container.querySelectorAll<HTMLElement>("[role=tabpanel]")]
    .filter((panel) => !panel.hidden)
    .map(labelledBy);

const uploadClip = async (): Promise<string> => {
  const picked = fake.addFile("clip.mp4", MP4);

  fake.picks.push(picked);
  await render(LOCAL);
  await click(link("Clip"));
  await click(button("Upload to Autonomi"));

  return picked.handle;
};

describe("autoTube's Import in its pack", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      IntersectionObserver: undefined,
      matchMedia: undefined,
      ResizeObserver: undefined,
    });
    Object.assign(URL, {
      createObjectURL: jest.fn(() => "blob:null/preview"),
      revokeObjectURL: jest.fn(),
    });
    Object.assign(HTMLCanvasElement.prototype, {
      getContext: jest.fn(() => ({ drawImage: jest.fn() })),
      toDataURL: jest.fn(() => FRAME),
    });
    Object.assign(HTMLMediaElement.prototype, {
      load: jest.fn(),
      pause: jest.fn(),
      play: jest.fn(() => Promise.resolve()),
    });
    Object.assign(Element.prototype, { scrollIntoView: mockScrollIntoView });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    act(() => loadSettings());
    forgetChosenFiles();
    fake = installFakeOs();
    uploads.length = 0;
    Object.assign(globalThis, {
      createImageBitmap: jest.fn(() =>
        Promise.resolve({ close: jest.fn(), height: 480, width: 640 })
      ),
    });
    fake.autonomi.head.mockResolvedValue({
      contentType: "video/mp4",
      size: 54_935_849,
    });
    fake.autonomi.upload.mockImplementation(
      (file, options = {}) =>
        new Promise((resolve, reject) => {
          uploads.push({ file, options, reject, resolve });
          options.signal?.addEventListener(
            "abort",
            () => reject(osError("cancelled", "Upload cancelled")),
            { once: true }
          );
        })
    );
  });

  afterEach(async () => {
    if (mounted) closeWindow();
    container.remove();
    removeFakeOs();
    await settle();
  });

  describe("the sheet", () => {
    it("opens over the page, which is set aside, its address field focused", async () => {
      await openImport();

      expect(query("[role=dialog][aria-modal=true] h2")?.textContent).toBe(
        "Import"
      );
      expect(query(".layer")?.hasAttribute("inert")).toBe(true);
      expect(document.activeElement).toBe(field("Address"));
    });

    it("has two rows of tabs, A video (Already on Autonomi, Upload a video file) and A catalog (From Autonomi, Local), each row a tablist, the second row's labelled by the first's tab; it opens at A video, Already on Autonomi", async () => {
      await openImport();

      const rows = [
        ...container.querySelectorAll<HTMLElement>("[role=tablist]"),
      ];
      const tabs = [...container.querySelectorAll<HTMLElement>("[role=tab]")];
      const controlled = tabs.every((tab) => {
        const panel = container.querySelector(
          `[id="${tab.getAttribute("aria-controls") ?? ""}"]`
        );

        return (
          panel?.getAttribute("role") === "tabpanel" &&
          panel.getAttribute("aria-labelledby") === tab.id
        );
      });
      const before = [
        rows.map(selectedOf),
        shownPanels(),
        field("Address").id.endsWith("-catalog-address"),
      ];

      await click(button(CATALOG_TAB_LABEL));

      const atCatalog = [rows.map(selectedOf), shownPanels()];

      await click(button(LOCAL_TAB_LABEL));

      expect(rows.map(tabsOf)).toStrictEqual([
        [VIDEO_TAB_LABEL, CATALOG_TAB_LABEL],
        ["Already on Autonomi", "Upload a video file"],
        [FROM_AUTONOMI_TAB_LABEL, LOCAL_TAB_LABEL],
      ]);
      expect([
        rows[0].getAttribute("aria-label"),
        labelledBy(rows[1]),
        labelledBy(rows[2]),
        controlled,
      ]).toStrictEqual(["Import", VIDEO_TAB_LABEL, CATALOG_TAB_LABEL, true]);
      expect(before).toStrictEqual([
        [VIDEO_TAB_LABEL, "Already on Autonomi", FROM_AUTONOMI_TAB_LABEL],
        [VIDEO_TAB_LABEL, "Already on Autonomi"],
        false,
      ]);
      expect(atCatalog).toStrictEqual([
        [CATALOG_TAB_LABEL, "Already on Autonomi", FROM_AUTONOMI_TAB_LABEL],
        [CATALOG_TAB_LABEL, FROM_AUTONOMI_TAB_LABEL],
      ]);
      expect([shownPanels(), hasButton(LOAD_CATALOG_LABEL)]).toStrictEqual([
        [CATALOG_TAB_LABEL, LOCAL_TAB_LABEL],
        true,
      ]);
    });

    it("leaves / to the sheet: the search, set aside under it, does not open", async () => {
      await openImport();
      await press(button("Already on Autonomi"), "/");

      expect(query("[data-theme]")?.dataset.searching).toBeUndefined();
      expect(query("[role=dialog]")).not.toBeNull();
    });

    it("closes with its Close button, and with Esc", async () => {
      await openImport();
      await click(button("Close"));

      const closed = query("[role=dialog]");

      await click(button("Import"));
      await press(field("Address"), "Escape");

      expect(closed).toBeNull();
      expect(query("[role=dialog]")).toBeNull();
      expect(query(".layer")?.hasAttribute("inert")).toBe(false);
    });

    it("says, with no catalog open, that nothing can be added, before anything is uploaded", async () => {
      await openImport(false);
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A talk");

      const addressTab = [problemText(), button("Add").disabled];

      await click(button("Upload a video file"));
      await chooseOnComputer(
        new File([new Uint8Array(MP4)], "holiday.mp4", { type: "video/mp4" }),
        "A video on this computer"
      );

      expect(addressTab).toStrictEqual([
        "No catalog is open: choose a folder or open a catalog first.",
        true,
      ]);
      expect([problemText(), button("Upload and add").disabled]).toStrictEqual([
        NO_CATALOG_OPEN_TEXT,
        true,
      ]);
    });

    it("says, once the catalog was kept as it was at the OS's question, that nothing can be uploaded to it", async () => {
      fake.replaceAnswer = false;
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A talk");
      await click(button("Add"));

      const refused = problemText();

      await click(button("Upload a video file"));
      await chooseOnComputer(
        new File([new Uint8Array(MP4)], "holiday.mp4", { type: "video/mp4" }),
        "A video on this computer"
      );

      expect(refused).toBe(KEPT_AS_IT_WAS_TEXT);
      expect(problemText()).toBe(KEPT_AS_IT_WAS_TEXT);
      expect(button("Upload and add").disabled).toBe(true);
    });
  });

  describe("already on Autonomi", () => {
    it("checks the address as it is typed", async () => {
      await openImport();
      await setValue(field("Address"), "not an address");

      const refused = [
        query("[role=alert]")?.textContent,
        button("Check").disabled,
      ];

      await setValue(field("Address"), TYPED.toUpperCase());

      expect(refused).toStrictEqual([INVALID_ADDRESS_TEXT, true]);
      expect(query("[role=alert]")).toBeNull();
      expect(button("Check").disabled).toBe(false);
    });

    it("reads an Autonomi link as its address", async () => {
      await openImport();
      await setValue(field("Address"), ` autonomi://${TYPED.toUpperCase()}/ `);
      await click(button("Check"));

      expect(fake.autonomi.head).toHaveBeenCalledWith(TYPED, expect.anything());
    });

    it("checks the file at the address only when asked, through the OS, which reads its first bytes alone, downloading nothing", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);

      const before = fake.autonomi.head.mock.calls.length;

      await click(button("Check"));

      expect(before).toBe(0);
      expect(fake.autonomi.head).toHaveBeenCalledWith(TYPED, expect.anything());
      expect(fake.autonomi.download).not.toHaveBeenCalled();
      expect(query(".sheet-checked")?.textContent).toBe(
        `An MP4 video · ${getFormattedSize(54_935_849)}`
      );
    });

    it("stops a Check under way when the address changes, its request cancelled, saying nothing of it", async () => {
      let arrive:
        ((head: { contentType: string; size: number }) => void) | undefined;
      let signal: AbortSignal | undefined;

      fake.autonomi.head.mockImplementationOnce(
        (_address, options) =>
          new Promise((resolve) => {
            arrive = resolve;
            signal = options?.signal;
          })
      );
      await openImport();
      await setValue(field("Address"), TYPED);
      await click(button("Check"));
      await setValue(field("Address"), "cd".repeat(32));
      act(() => arrive?.({ contentType: "video/mp4", size: 54_935_849 }));
      await settle();

      expect(signal?.aborted).toBe(true);
      expect(query(".sheet-checked")).toBeNull();
      expect(button("Check").disabled).toBe(false);
    });

    it("refuses a file that is no video, by the type the OS read in its first bytes", async () => {
      fake.autonomi.head.mockResolvedValueOnce({
        contentType: "application/pdf",
        size: 9000,
      });
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A paper");
      await click(button("Check"));

      expect(problemText()).toBe(
        "The file at that address is a PDF document, not a video."
      );
      expect(button("Add").disabled).toBe(true);
    });

    it("refuses a file of a type the OS does not know", async () => {
      fake.autonomi.head.mockResolvedValueOnce({
        contentType: "application/octet-stream",
        size: 9000,
      });
      await openImport();
      await setValue(field("Address"), TYPED);
      await click(button("Check"));

      expect(problemText()).toBe(
        "The file at that address is a file of a kind this browser does not know, not a video."
      );
    });

    it("says why Check could not read the address, and still adds the video with Add", async () => {
      fake.autonomi.head.mockRejectedValueOnce(
        osError("unreachable", "Could not reach the Autonomi network")
      );
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A talk");
      await click(button("Check"));

      const failed = [problemText(), button("Add").disabled];

      await click(button("Add"));

      expect(failed).toStrictEqual([
        "Could not reach the Autonomi network.",
        false,
      ]);
      expect(lastVideo()).toMatchObject({
        source: { address: TYPED },
        title: "A talk",
      });
    });

    it.each([
      ["busy", "busy", CHECK_BUSY_TEXT],
      [
        "denied",
        'autonomi.head needs the "autonomi.read" permission',
        CHECK_DENIED_TEXT,
      ],
      ["denied", "denied", CHECK_DENIED_TEXT],
      ["denied", AUTONOMI_OFF_TEXT, AUTONOMI_OFF_TEXT],
    ])(
      "says why the OS refused Check, in the OS's own sentence where it gives one, else in its own words (%s: %s)",
      async (code, message, text) => {
        fake.autonomi.head.mockRejectedValueOnce(osError(code, message));
        await openImport();
        await setValue(field("Address"), TYPED);
        await click(button("Check"));

        expect(problemText()).toBe(text);
      }
    );

    it("adds the video with its details, type and size", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);
      await click(button("Check"));
      await setValue(field("Title"), " A talk ");
      await setValue(field("Description"), "About\nit");
      await click(button("Add"));

      expect(lastVideo()).toMatchObject({
        contentType: "video/mp4",
        description: "About\nit",
        size: 54_935_849,
        source: { address: TYPED },
        title: "A talk",
      });
      expect(lastVideo()?.id).toMatch(/^v-[2-7a-z]{12}$/);
    });

    it("shows the video added on the home page, its card in view, focused and ringed, with a toast; nothing plays", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A talk");
      await click(button("Add"));

      expect(query("[role=dialog]")).toBeNull();
      expect(link("A talk").dataset.added).toBe("true");
      expect([
        mockScrollIntoView.mock.contexts.at(-1),
        document.activeElement,
      ]).toStrictEqual([link("A talk"), link("A talk")]);
      expect(query(".added-toast")?.textContent).toBe(`${ADDED_TEXT}Play`);
      expect([
        fake.autonomi.download.mock.calls.length,
        query(".video-page") ?? undefined,
      ]).toStrictEqual([0, undefined]);
    });

    it("plays the video added only when the toast's Play is pressed", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A talk");
      await click(button("Add"));
      await click(button("Play"));

      expect(query("h1")?.textContent).toBe("A talk");
      expect(fake.autonomi.download).toHaveBeenCalledWith(
        TYPED,
        expect.anything()
      );
      expect(query(".added-toast")).toBeNull();
    });

    it("shows the card of a video added past the cards on show, in the order chosen", async () => {
      act(() => setSetting("autoTubeSort", "title"));
      await openImport(
        catalogText(
          Array.from({ length: 61 }, (_, index) => ({
            source: { address: index.toString(16).padStart(64, "0") },
            title: `Video ${index + 1}`,
          }))
        )
      );
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "Zebra");
      await click(button("Add"));

      expect(link("Zebra").dataset.added).toBe("true");
      expect(document.activeElement).toBe(link("Zebra"));
    });

    it("clears a search that would hide the video added", async () => {
      await render();
      await setValue(
        container.querySelector(
          "input[aria-label='Search videos']"
        ) as HTMLInputElement,
        "lego"
      );
      await click(button("Import"));
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A talk");
      await click(button("Add"));

      expect(
        container.querySelector<HTMLInputElement>(
          "input[aria-label='Search videos']"
        )?.value
      ).toBe("");
      expect(link("A talk").dataset.added).toBe("true");
    });

    it("rings the card a moment only, and Back goes to what was before Import", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A talk");
      await click(button("Add"));

      const ringed = link("A talk").dataset.added;

      await act(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, ADDED_RING_MS + 50);
          })
      );

      expect(ringed).toBe("true");
      expect(link("A talk").dataset.added).toBeUndefined();
      expect(button("Back").disabled).toBe(true);
    });

    it("adds the video to a playlist, or to a new one", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "In samples");
      await setValue(field("Playlist"), "p-j4hljkfpcsl2");
      await click(button("Add"));
      await click(button("Import"));
      await setValue(field("Address"), "cd".repeat(32));
      await setValue(field("Title"), "In a new one");
      await setValue(field("Playlist"), "new");
      await setValue(field("New playlist's title"), "Talks");
      await click(button("Add"));

      const { playlists, videos } = writtenCatalog();
      const [samples] = playlists;
      const talks = playlists.at(-1);
      const [inSamples, inANewOne] = videos.slice(-2).map(({ id }) => id);

      expect(videos).toHaveLength(SHIPPED_VIDEOS + 2);
      expect(samples.videos).toStrictEqual([videos[0].id, inSamples]);
      expect([talks?.title, talks?.videos]).toStrictEqual([
        "Talks",
        [inANewOne],
      ]);
    });

    it("adds what is typed as the catalog reads it back: a form feed, a control character, a long tag", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "A\u0007talk");
      await setValue(field("Description"), "Page one\fPage two");
      await setValue(field("Tags"), "x".repeat(40));
      await press(field("Tags"), "Enter");
      await click(button("Add"));

      expect(lastVideo()).toMatchObject({
        description: "Page one\nPage two",
        tags: ["x".repeat(32)],
        title: "Atalk",
      });
      expect(parseCatalog(fake.textOf(catalogHandle))).not.toHaveProperty(
        "problem"
      );
      expect(link("Atalk")).toBeDefined();
    });

    it("takes tags with Enter or a comma, in lower case, each once; × and Backspace take them away", async () => {
      await openImport();

      const tags = field("Tags");

      await setValue(tags, "Lego");
      await press(tags, "Enter");
      await setValue(tags, "talk,");
      await setValue(tags, "LEGO");
      await press(tags, "Enter");

      const added = [...container.querySelectorAll(".tag-chip")].map(
        (chip) => chip.textContent
      );

      await click(button("Remove the tag lego"));
      await press(tags, "Backspace");

      expect(added).toStrictEqual(["lego", "talk"]);
      expect(container.querySelectorAll(".tag-chip")).toHaveLength(0);
    });

    it("refuses an address the catalog has already", async () => {
      await openImport();
      await setValue(field("Address"), LEGO);
      await setValue(field("Title"), "Again");

      expect(problemText()).toBe(alreadyThereText(LEGO_TITLE));
      expect(button("Add").disabled).toBe(true);
    });

    it("makes a thumbnail of 320 by 180 from a picture of this computer", async () => {
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "Pictured");
      await chooseOnComputer(
        new File([new Uint8Array(8)], "cover.png", { type: "image/png" }),
        "A picture on this computer"
      );
      await click(button("Add"));

      expect(globalThis.createImageBitmap).toHaveBeenCalledTimes(1);
      expect(lastVideo()?.thumbnail).toBe(FRAME);
      expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledWith(
        "image/jpeg",
        expect.any(Number)
      );
    });

    it("makes a thumbnail from a picture of the OS, chosen in the OS's dialog", async () => {
      fake.picks.push(fake.addFile("cover.png", new Uint8Array(8)));
      await openImport();
      await setValue(field("Address"), TYPED);
      await setValue(field("Title"), "Pictured");
      await click(button("Picture in this OS"));
      await click(button("Add"));

      expect(
        fake.requests.find(({ method }) => method === "pick.open")?.params
      ).toStrictEqual({ types: PICTURE_TYPES });
      expect(lastVideo()?.thumbnail).toBe(FRAME);
    });

    it("says so when the OS refuses the picture", async () => {
      fake.failNext.set("pick.open", osError("denied"));
      await openImport();
      await click(button("Picture in this OS"));

      expect(problemText()).toBe(PICTURE_PROBLEM_TEXT);
    });
  });

  describe("upload a video file", () => {
    it("previews a video of this computer, a frame at 10% its thumbnail, its length read", async () => {
      await chooseComputerVideo();

      const preview = container.querySelector<HTMLVideoElement>(
        ".chosen-video video"
      );

      expect(preview?.currentTime).toBe(20);
      expect(query(".chosen-video img")?.getAttribute("src")).toBe(FRAME);
      expect(field("Title").value).toBe("holiday");
    });

    it("takes another frame with the slider", async () => {
      await chooseComputerVideo();
      await setValue(field("Thumbnail: the frame at 10%"), "50");

      expect(
        container.querySelector<HTMLVideoElement>(".chosen-video video")
          ?.currentTime
      ).toBe(100);
    });

    it("refuses a file that is no video", async () => {
      await openImport();
      await click(button("Upload a video file"));
      await chooseOnComputer(
        new File([new Uint8Array(PDF)], "paper.pdf", {
          type: "application/pdf",
        }),
        "A video on this computer"
      );

      expect(problemText()).toBe("paper.pdf is a PDF document, not a video.");
      expect(button("Upload and add").disabled).toBe(true);
    });

    it("hands the file to the OS as it is, never reading it whole, the OS asking the price in its own window, then adds the video at its address", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      await uploadStep("awaitingConfirmation");

      const asked = statusText();

      await paid();
      await uploaded();

      expect(asked).toBe(`${CONFIRM_IN_OS_TEXT}Cancel`);

      const { bytes, contentType, file, name } = uploads[0].file;

      expect([
        contentType,
        name,
        bytes,
        new Uint8Array((await file?.arrayBuffer()) ?? []),
      ]).toStrictEqual(["video/mp4", "holiday.mp4", undefined, MP4]);
      expect(lastVideo()).toMatchObject({
        contentType: "video/mp4",
        duration: 200,
        size: MP4.length,
        source: { address: ADDRESS },
        thumbnail: FRAME,
        title: "holiday",
      });
      expect([
        query("[role=dialog]") ?? undefined,
        link("holiday").dataset.added,
        query(".added-toast")?.textContent,
      ]).toStrictEqual([undefined, "true", `${ADDED_TEXT}Play`]);
    });

    it("sends the file's bytes to an OS from before files, which refuses a file, under the same requestId", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));

      expect(uploads).toHaveLength(1);

      act(() =>
        uploads[0].reject(
          osError(
            "bad-request",
            "autonomi.upload needs either bytes or a handle"
          )
        )
      );
      await settle();

      expect([
        uploads.length,
        uploads[1]?.file.file,
        new Uint8Array(uploads[1]?.file.bytes ?? []),
        uploads[1]?.options.requestId,
      ]).toStrictEqual([2, undefined, MP4, uploads[0].options.requestId]);

      act(() => uploads[1].resolve({ address: ADDRESS, size: MP4.length }));
      await settle();

      expect(lastVideo()).toMatchObject({ source: { address: ADDRESS } });
    });

    it("adds nothing when the price is cancelled in the OS's window", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      await uploadStep("awaitingConfirmation");
      act(() => uploads[0].reject(osError("cancelled", "Upload cancelled")));
      await settle();

      expect(writtenCatalog().videos).toHaveLength(SHIPPED_VIDEOS);
      expect(statusText()).toBe(CANCELLED_TEXT);
    });

    it("stops the upload with Cancel until the price is agreed, and offers no Cancel after", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      await uploadStep("quoting");

      const { signal } = uploads[0].options;

      await click(button("Cancel"));

      const cancelled = [signal?.aborted, statusText()];

      await click(button("Upload and add"));
      await paid();

      expect(cancelled).toStrictEqual([true, CANCELLED_TEXT]);
      expect(hasButton("Cancel")).toBe(false);
    });

    it("shows how far the upload has got, with a bar", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      await paid();

      const bar = query("progress");

      expect(statusText()).toBe("Uploading…");
      expect([
        bar?.getAttribute("max"),
        bar?.getAttribute("value"),
      ]).toStrictEqual(["2", "1"]);
    });

    it("offers no other upload, nor another file, while one runs", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));

      expect(
        [
          "Upload and add",
          "Choose a file on this computer",
          "Choose a file in this OS",
        ].map((name) => button(name).disabled)
      ).toStrictEqual([true, true, true]);
    });

    it.each([
      ["busy", "", BUSY_UPLOAD_TEXT],
      [
        "denied",
        'autonomi.upload needs the "autonomi.upload" permission',
        DENIED_UPLOAD_TEXT,
      ],
      ["denied", "denied", DENIED_UPLOAD_TEXT],
      ["denied", AUTONOMI_OFF_TEXT, AUTONOMI_OFF_TEXT],
      [
        "retained",
        "The upload was paid for but did not finish: Resume it in the Uploads window",
        "The upload was paid for but did not finish: Resume it in the Uploads window.",
      ],
    ])(
      "says why the OS did not upload it (%s)",
      async (code, message, text) => {
        await chooseComputerVideo();
        await click(button("Upload and add"));
        act(() => uploads[0].reject(osError(code, message || undefined)));
        await settle();

        expect(statusText()).toBe(text);
        expect(writtenCatalog().videos).toHaveLength(SHIPPED_VIDEOS);
      }
    );

    it("keeps Upload and add off once a paid upload waits for Resume, saying so, until another file is chosen", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      act(() =>
        uploads[0].reject(
          osError(
            "retained",
            "It was paid for: Resume it in the Uploads window"
          )
        )
      );
      await settle();

      const held = [statusText(), button("Upload and add").disabled];

      await chooseOnComputer(
        new File([new Uint8Array(MP4)], "other.mp4", { type: "video/mp4" }),
        "A video on this computer"
      );
      await previewLoads();

      expect(held).toStrictEqual([
        "It was paid for: Resume it in the Uploads window.",
        true,
      ]);
      expect(button("Upload and add").disabled).toBe(false);
    });

    it("says the video uploaded is being added while the catalog is written, and no more", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      await paid();

      const frame = window as OsWindow;
      const os = frame.os as Os;
      let release: (() => void) | undefined;

      frame.os = {
        ...os,
        request: (method, params, transfer) =>
          method === "fs.write"
            ? new Promise((resolve, reject) => {
                release = () => {
                  os.request(method, params, transfer)
                    .then(resolve)
                    .catch(reject);
                };
              })
            : os.request(method, params, transfer),
      };
      await uploaded();

      const writing = statusText();

      frame.os = os;
      act(() => release?.());
      await settle();

      expect(writing).toBe(WRITING_TEXT);
      expect(link("holiday").dataset.added).toBe("true");
    });

    it("says why the video uploaded could not be added, keeping its details, and Add again adds it, uploading nothing more", async () => {
      await chooseComputerVideo();
      await setValue(field("Title"), "Holiday at sea");
      await click(button("Upload and add"));
      await paid();

      const written = fake.files.get(catalogHandle);

      if (!written) throw new Error("No catalog");

      fake.files.set(catalogHandle, {
        ...written,
        bytes: new TextEncoder().encode("{ broken"),
        modified: written.modified + 1,
      });
      await uploaded();

      const failed = [
        statusText(),
        field("Title").value,
        button("Upload and add").disabled,
        [...fake.acked],
      ];

      fake.files.set(catalogHandle, { ...written, modified: 1 });
      await click(button("Add again"));

      expect(failed).toStrictEqual([
        `${notAddedText(ADDRESS, NOT_JSON_TEXT)}Add again`,
        "Holiday at sea",
        true,
        [],
      ]);
      expect(link("Holiday at sea").dataset.added).toBe("true");
      expect(lastVideo()).toMatchObject({
        source: { address: ADDRESS },
        title: "Holiday at sea",
      });
      expect(fake.autonomi.upload).toHaveBeenCalledTimes(1);
      expect(fake.acked).toStrictEqual([
        fake.autonomi.upload.mock.calls[0][1]?.requestId,
      ]);
    });

    it("gives the entry at the address an upload ends at its details, when the catalog lists it already, adding none", async () => {
      await chooseComputerVideo(
        catalogText([
          {
            addedAt: "2026-10-01T00:00:00Z",
            id: "v-there",
            source: { address: ADDRESS },
            tags: ["old"],
            title: "Old title",
          },
        ])
      );
      await click(button("Upload and add"));
      await paid();
      await uploaded();

      expect(writtenCatalog().videos).toHaveLength(1);
      expect(lastVideo()).toMatchObject({
        addedAt: "2026-10-01T00:00:00Z",
        duration: 200,
        id: "v-there",
        tags: ["old"],
        title: "holiday",
      });
      expect(query(".added-toast")?.textContent).toBe(`${UPDATED_TEXT}Play`);
      expect(link("holiday").dataset.added).toBe("true");
    });

    it("shows the video on the home page once it is uploaded, the sheet closed meanwhile, its upload agreed to", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      await paid();
      await click(button("Close"));

      const before = [
        query("[role=link][aria-label=holiday]") ?? undefined,
        uploads[0].options.signal?.aborted,
      ];

      await uploaded();

      expect(before).toStrictEqual([undefined, false]);
      expect(link("holiday")).toBeDefined();
      expect(lastVideo()?.source).toStrictEqual({ address: ADDRESS });
    });

    it("stops an upload not agreed to when the sheet closes", async () => {
      await chooseComputerVideo();
      await click(button("Upload and add"));
      await uploadStep("awaitingConfirmation");
      await click(button("Close"));

      expect(uploads[0].options.signal?.aborted).toBe(true);
      expect(writtenCatalog().videos).toHaveLength(SHIPPED_VIDEOS);
    });

    it("uploads a video of the OS by its handle, which the OS reads itself, and adds it at its address", async () => {
      const handle = await chooseOsVideo();

      await click(button("Upload and add"));
      await paid();
      await uploaded();

      expect(
        fake.requests.find(({ method }) => method === "pick.open")?.params
      ).toStrictEqual({ types: VIDEO_TYPES });
      expect(uploads[0].file).toStrictEqual({
        contentType: "video/mp4",
        handle,
        name: "clip.mp4",
      });
      expect(lastVideo()).toMatchObject({
        size: MP4.length,
        source: { address: ADDRESS },
        title: "clip",
      });
    });

    it("says a video of the OS is listed at its address once uploaded, a pack seeing no paths", async () => {
      await chooseOsVideo();

      expect(container.textContent).toContain(UPLOAD_TO_LIST_TEXT);
      expect(hasButton("Add without uploading")).toBe(false);
    });

    it.each([
      ["written again, as long as it was", false],
      ["of another length, its time the same", true],
    ])(
      "refuses a video of the OS changed since it was chosen: %s",
      async (_how, sameTime) => {
        const handle = await chooseOsVideo();
        const file = fake.files.get(handle);

        if (!file) throw new Error("No file");

        fake.files.set(
          handle,
          sameTime
            ? { ...file, bytes: new Uint8Array(MP4.length + 4) }
            : { ...file, modified: file.modified + 1000 }
        );
        await click(button("Upload and add"));

        expect(problemText()).toBe(CHANGED_TEXT);
        expect(fake.autonomi.upload).not.toHaveBeenCalled();
      }
    );

    it("refuses a video of the OS that changed as the OS handed it over", async () => {
      const picked = fake.addFile("clip.mp4", MP4);

      fake.picks.push({ ...picked, bytes: MP4.slice(0, 4000).buffer });
      await openImport();
      await click(button("Upload a video file"));
      await click(button("Choose a file in this OS"));

      expect(problemText()).toBe(CHANGED_TEXT);
      expect(query(".chosen-video")).toBeNull();
    });

    it("refuses a video of the OS larger than the OS hands an app", async () => {
      fake.failNext.set(
        "pick.open",
        osError("quota", "files over 1 GB cannot be read")
      );
      await openImport();
      await click(button("Upload a video file"));
      await click(button("Choose a file in this OS"));

      expect(problemText()).toBe(OS_FILE_TOO_LARGE_TEXT);
      expect(query(".chosen-video")).toBeNull();
    });
  });

  describe("a catalog", () => {
    it("reads the catalog at an address through the OS, its size first, then sums it up before anything is written: its title, what it lists, the videos skipped as listed already, and Add", async () => {
      catalogArrives(TALKS);
      await openCatalogTab();
      await loadCatalogAt(` autonomi://${TYPED} `);

      const [downloadedAt, options] = fake.autonomi.download.mock.calls[0];

      expect([
        fake.autonomi.head.mock.calls[0][0],
        downloadedAt,
        options?.maxBytes,
        options?.signal instanceof AbortSignal,
      ]).toStrictEqual([TYPED, TYPED, MAX_CATALOG_BYTES, true]);
      expect(summary()).toBe(
        `Talks · 3 videos, 1 playlist${skippedText(1)}${addCatalogLabel(2, 1)}`
      );
      expect(requestsOf("fs.write")).toStrictEqual([]);
      expect([skippedText(1), addCatalogLabel(2, 1)]).toStrictEqual([
        "1 of its videos is in the catalog already, and is skipped.",
        "Add 2 videos and 1 playlist",
      ]);
    });

    it("adds the videos not listed yet with their details, tags, thumbnail and length, and the playlist naming the catalog's entries, a video listed already by its entry there; the home page then says what came", async () => {
      catalogArrives(TALKS);
      await openCatalogTab();
      await loadCatalogAt(TYPED);
      await click(button(addCatalogLabel(2, 1)));

      const { playlists, videos } = writtenCatalog();
      const lego = videos.filter(
        ({ source }) => (source as { address?: string }).address === LEGO
      );

      expect(videos).toHaveLength(SHIPPED_VIDEOS + 2);
      expect(videos.slice(-2)).toMatchObject([
        {
          contentType: "video/mp4",
          description: "The first",
          duration: 61,
          id: "v-one",
          size: 1234,
          source: { address: ONE },
          tags: ["talk"],
          thumbnail: FRAME,
          title: "One",
        },
        { id: "v-two", source: { address: TWO }, title: "Two" },
      ]);
      expect([
        typeof videos.at(-1)?.addedAt,
        lego.map(({ title }) => title),
        playlists.at(-1),
      ]).toStrictEqual([
        "string",
        [LEGO_TITLE],
        {
          id: "p-talks",
          title: "All talks",
          videos: ["v-one", "v-two", lego[0].id],
        },
      ]);
      expect([
        query("[role=dialog]") ?? undefined,
        query(".added-toast")?.textContent,
        link("One").dataset.video,
        link("Two").dataset.video,
      ]).toStrictEqual([
        undefined,
        addedCatalogText(2, 1, "Talks"),
        "v-one",
        "v-two",
      ]);
      expect(addedCatalogText(2, 1, "Talks")).toBe(
        "Added 2 videos and 1 playlist from Talks"
      );
    });

    it("keeps the ids of what it adds where they are free, else makes them; skips a playlist the catalog has as it is, and adds one changed under a made id", async () => {
      const mine = JSON.stringify({
        playlists: [
          { id: "p-1", title: "Same", videos: ["v-1"] },
          { id: "p-2", title: "Changed", videos: ["v-1"] },
        ],
        version: 1,
        videos: [
          { id: "v-1", source: { address: ONE }, title: "Mine" },
          { id: "v-2", source: { address: TWO }, title: "Mine too" },
        ],
      });
      const theirs = JSON.stringify({
        playlists: [
          { id: "p-1", title: "Same", videos: ["v-9"] },
          { id: "p-2", title: "Changed", videos: ["v-1", "v-9"] },
          { id: "p-3", title: "New", videos: ["v-1"] },
        ],
        title: "Theirs",
        version: 1,
        videos: [
          { id: "v-1", source: { address: TARGET }, title: "Clash" },
          { id: "v-9", source: { address: ONE }, title: "Mine, again" },
        ],
      });

      catalogArrives(theirs);
      await openCatalogTab(mine);
      await loadCatalogAt(TYPED);

      const summed = summary();

      await click(button(addCatalogLabel(1, 2)));

      const { playlists, videos } = writtenCatalog();
      const clash = videos.at(-1);

      expect(summed).toBe(
        `Theirs · 2 videos, 3 playlists${skippedText(1)}${addCatalogLabel(1, 2)}`
      );
      expect([videos.length, playlists.length]).toStrictEqual([3, 4]);
      expect(clash).toMatchObject({
        source: { address: TARGET },
        title: "Clash",
      });
      expect([...playlists.slice(0, 2), playlists[3]]).toStrictEqual([
        { id: "p-1", title: "Same", videos: ["v-1"] },
        { id: "p-2", title: "Changed", videos: ["v-1"] },
        { id: "p-3", title: "New", videos: [clash?.id] },
      ]);
      expect([
        clash?.id,
        playlists[2].id,
        playlists[2].title,
        playlists[2].videos,
      ]).toStrictEqual([
        expect.stringMatching(/^v-[2-7a-z]{12}$/),
        expect.stringMatching(/^p-[2-7a-z]{12}$/),
        "Changed",
        [clash?.id, "v-1"],
      ]);
    });

    it.each([
      [
        "follows a lasting address to the catalog it leads to now",
        true,
        TARGET,
      ],
      ["reads a plain address as it is: no pointer is there", true, undefined],
      [
        "reads the address as it is on an OS that resolves no pointers",
        false,
        undefined,
      ],
    ])("%s", async (_how, offered, leadsTo) => {
      fake.pointersOffered = offered;
      if (leadsTo) {
        fake.autonomi.pointer.resolve.mockResolvedValueOnce({
          address: leadsTo,
        });
      }
      catalogArrives(TALKS);
      await openCatalogTab();
      await loadCatalogAt(TYPED);

      expect(
        fake.autonomi.pointer.resolve.mock.calls.map(([at]) => at)
      ).toStrictEqual(offered ? [TYPED] : []);
      expect(fake.autonomi.head.mock.calls[0][0]).toBe(leadsTo ?? TYPED);
      expect(fake.autonomi.download.mock.calls[0][0]).toBe(leadsTo ?? TYPED);
      expect(summary()).toContain("Talks · 3 videos, 1 playlist");
    });

    it("reads a catalog file of the OS, chosen in the OS's dialog, named after its file when it has no title", async () => {
      fake.picks.push(
        fake.addFile(
          "Trip.json",
          catalogText([{ source: { address: ONE }, title: "Sea" }])
        )
      );
      await openCatalogTab();
      await click(button(LOCAL_TAB_LABEL));
      await click(button(OS_FILE_LABEL));

      const summed = summary();

      await click(button(addCatalogLabel(1, 0)));

      expect(requestsOf("pick.open")).toStrictEqual([{ types: [".json"] }]);
      expect(summed).toBe(
        `Trip.json · 1 video, 0 playlists${skippedText(0)}${addCatalogLabel(1, 0)}`
      );
      expect(skippedText(0)).toBe("None of its videos is in the catalog yet.");
      expect(lastVideo()).toMatchObject({
        source: { address: ONE },
        title: "Sea",
      });
      expect(query(".added-toast")?.textContent).toBe(
        addedCatalogText(1, 0, "Trip.json")
      );
    });

    it("reads a catalog file of this computer", async () => {
      await openCatalogTab();
      await click(button(LOCAL_TAB_LABEL));
      await chooseOnComputer(
        new File([TALKS], "talks.json", { type: "application/json" }),
        CATALOG_FILE_INPUT_LABEL
      );

      const summed = summary();
      const accepts = container
        .querySelector(`input[aria-label='${CATALOG_FILE_INPUT_LABEL}']`)
        ?.getAttribute("accept");

      await click(button(addCatalogLabel(2, 1)));

      expect(summed).toBe(
        `Talks · 3 videos, 1 playlist${skippedText(1)}${addCatalogLabel(2, 1)}`
      );
      expect(accepts).toBe(".json,application/json");
      expect(writtenCatalog().videos).toHaveLength(SHIPPED_VIDEOS + 2);
      expect(hasButton(COMPUTER_FILE_LABEL)).toBe(false);
    });

    it("says when everything in the catalog is in the catalog already, and writes nothing", async () => {
      const { title } = JSON.parse(SHIPPED) as { title: string };

      fake.picks.push(fake.addFile("Free videos.json", SHIPPED));
      await openCatalogTab();
      await click(button(LOCAL_TAB_LABEL));
      await click(button(OS_FILE_LABEL));

      expect(summary()).toBe(
        `${title} · ${SHIPPED_VIDEOS} videos, 4 playlists${nothingNewText(title)}`
      );
      expect(query(".confirm button")).toBeNull();
      expect(requestsOf("fs.write")).toStrictEqual([]);
      expect(query("[role=dialog]")).not.toBeNull();
    });

    it("refuses a file that is no catalog, saying what is wrong with it: a file of this computer, and one downloaded", async () => {
      await openCatalogTab();
      await click(button(LOCAL_TAB_LABEL));
      await chooseOnComputer(
        new File(['{"version":2}'], "old.json", { type: "application/json" }),
        CATALOG_FILE_INPUT_LABEL
      );

      const file = problemText();

      catalogArrives("{ broken");
      await click(button(FROM_AUTONOMI_TAB_LABEL));
      await loadCatalogAt(TYPED);

      expect(file).toBe(NOT_A_CATALOG_FILE_TEXT(WRONG_VERSION_TEXT));
      expect(problemText()).toBe(NOT_A_CATALOG_FILE_TEXT(NOT_JSON_TEXT));
      expect(summary()).toBeUndefined();
    });

    it("refuses a catalog over 16 MB, saying its size: by the size the OS reads first, downloading nothing; by a download the OS cut short; by a file of this computer", async () => {
      fake.autonomi.head.mockResolvedValueOnce({
        contentType: "application/json",
        size: MAX_CATALOG_BYTES + 1,
      });
      await openCatalogTab();
      await loadCatalogAt(TYPED);

      const bySize = [problemText(), fake.autonomi.download.mock.calls.length];

      fake.autonomi.head.mockResolvedValueOnce({
        contentType: "application/json",
        size: 1234,
      });
      fake.autonomi.download.mockRejectedValueOnce(
        osError(
          "too-large",
          "the file is larger than allowed",
          MAX_CATALOG_BYTES + 5
        )
      );
      await loadCatalogAt("cd".repeat(32));

      const cutShort = problemText();
      const large = new File(["{}"], "big.json", { type: "application/json" });

      Object.defineProperty(large, "size", { value: MAX_CATALOG_BYTES + 2 });
      await click(button(LOCAL_TAB_LABEL));
      await chooseOnComputer(large, CATALOG_FILE_INPUT_LABEL);

      expect(bySize).toStrictEqual([tooLargeText(MAX_CATALOG_BYTES + 1), 0]);
      expect(cutShort).toBe(tooLargeText(MAX_CATALOG_BYTES + 5));
      expect(problemText()).toBe(tooLargeText(MAX_CATALOG_BYTES + 2));
      expect(tooLargeText(MAX_CATALOG_BYTES + 1)).toBe(
        `That file is ${getFormattedSize(MAX_CATALOG_BYTES + 1)}, more than a catalog may be (16 MB).`
      );
    });

    it.each([
      [
        "not-found",
        "The file could not be found on the Autonomi network",
        "The file could not be found on the Autonomi network.",
      ],
      ["denied", AUTONOMI_OFF_TEXT, AUTONOMI_OFF_TEXT],
    ])(
      "says why the OS read nothing at the address, in its own sentence (%s)",
      async (code, message, text) => {
        fake.autonomi.head.mockRejectedValueOnce(osError(code, message));
        await openCatalogTab();
        await loadCatalogAt(TYPED);

        expect(problemText()).toBe(text);
        expect(fake.autonomi.download).not.toHaveBeenCalled();
      }
    );

    it("says, with no catalog open, that nothing can be added, and loads none", async () => {
      await openCatalogTab(false);

      expect(problemText()).toBe(NO_CATALOG_OPEN_TEXT);
      expect(
        [LOAD_CATALOG_LABEL, OS_FILE_LABEL, COMPUTER_FILE_LABEL].map(
          (name) => button(name).disabled
        )
      ).toStrictEqual([true, true, true]);
    });

    it("reads a catalog of videos the Catalog Crafter made, the same format as its own", async () => {
      fake.picks.push(
        fake.addFile(
          "Crafted.json",
          craftedText(sampleCatalog("videos", "Crafted"))
        )
      );
      await openCatalogTab(catalogText([]));
      await click(button(LOCAL_TAB_LABEL));
      await click(button(OS_FILE_LABEL));

      const summed = summary();

      await click(button(addCatalogLabel(1, 0)));

      expect(summed).toBe(
        `Crafted · 1 video, 0 playlists${skippedText(0)}${addCatalogLabel(1, 0)}`
      );
      expect(lastVideo()).toMatchObject({
        contentType: "video/mp4",
        duration: 231.34,
        size: 54_903_201,
        source: { address: LEGO },
        tags: ["sample", "lego"],
        title: LEGO_TITLE,
      });
    });
  });

  describe("upload to Autonomi, on a video's page", () => {
    it("uploads the file chosen for the video by its handle, and has its entry play from its address", async () => {
      const handle = await uploadClip();

      await paid();
      await uploaded(ADDRESS, MP4.length);

      expect(uploads[0].file).toStrictEqual({
        contentType: "video/mp4",
        handle,
        name: "clip.mp4",
      });
      expect(
        fake.requests.find(({ method }) => method === "pick.open")?.params
      ).toStrictEqual({ types: [".mp4"] });
      expect(lastVideo()).toMatchObject({
        contentType: "video/mp4",
        id: "v-local",
        size: MP4.length,
        source: { address: ADDRESS },
      });
      expect(query(".upload-status")?.textContent).toBe(UPLOADED_VIDEO_TEXT);
    });

    it("uploads the file chosen to play it, asking for none again", async () => {
      const picked = fake.addFile("clip.mp4", MP4);

      fake.picks.push(picked);
      await render(LOCAL);
      await click(link("Clip"));
      await click(button("Choose clip.mp4…"));
      await click(button("Upload to Autonomi"));

      expect(
        fake.requests.filter(({ method }) => method === "pick.open")
      ).toHaveLength(1);
      expect(uploads[0].file.handle).toBe(picked.handle);
    });

    it("refuses a file too small to upload, uploading nothing", async () => {
      fake.picks.push(fake.addFile("clip.mp4", ""));
      await render(LOCAL);
      await click(link("Clip"));
      await click(button("Upload to Autonomi"));

      expect(query(".upload-video [role=alert]")?.textContent).toBe(
        EMPTY_FILE_TEXT
      );
      expect(fake.autonomi.upload).not.toHaveBeenCalled();
    });

    it("uploads nothing when the OS's dialog is cancelled", async () => {
      await render(LOCAL);
      await click(link("Clip"));
      await click(button("Upload to Autonomi"));

      expect(fake.autonomi.upload).not.toHaveBeenCalled();
      expect(query(".upload-video [role=alert]")).toBeNull();
    });

    it("refuses a file larger than the OS hands an app", async () => {
      fake.failNext.set(
        "pick.open",
        osError("quota", "files over 1 GB cannot be read")
      );
      await render(LOCAL);
      await click(link("Clip"));
      await click(button("Upload to Autonomi"));

      expect(query(".upload-video [role=alert]")?.textContent).toBe(
        UPLOAD_TOO_LARGE_TEXT
      );
      expect(fake.autonomi.upload).not.toHaveBeenCalled();
    });

    it("shows the entry at its address once the upload ends, its page left meanwhile, and offers no second upload", async () => {
      await uploadClip();
      await paid();
      await click(button("Back"));
      await uploaded();

      const localChip = link("Clip").querySelector(".local");

      await click(link("Clip"));

      expect(localChip).toBeNull();
      expect(lastVideo()?.source).toStrictEqual({ address: ADDRESS });
      expect(hasButton("Upload to Autonomi")).toBe(false);
      expect(fake.autonomi.upload).toHaveBeenCalledTimes(1);
    });

    it("says why its entry could not be moved to its address, and Add again moves it, uploading nothing more", async () => {
      await uploadClip();
      await paid();

      const written = fake.files.get(catalogHandle);

      if (!written) throw new Error("No catalog");

      fake.files.set(catalogHandle, {
        ...written,
        bytes: new TextEncoder().encode("{ broken"),
        modified: written.modified + 1,
      });
      await uploaded();

      const failed = [
        query(".upload-status")?.textContent,
        button("Upload to Autonomi").disabled,
        [...fake.acked],
      ];

      fake.files.set(catalogHandle, { ...written, modified: 1 });
      await click(button("Add again"));

      expect(failed).toStrictEqual([
        `${notAddedText(ADDRESS, NOT_JSON_TEXT)}Add again`,
        true,
        [],
      ]);
      expect(query(".upload-status")?.textContent).toBe(UPLOADED_VIDEO_TEXT);
      expect(lastVideo()?.source).toStrictEqual({ address: ADDRESS });
      expect(fake.autonomi.upload).toHaveBeenCalledTimes(1);
      expect(fake.acked).toStrictEqual([
        fake.autonomi.upload.mock.calls[0][1]?.requestId,
      ]);
    });

    it("is not offered for a video on Autonomi", async () => {
      await render();
      await click(link(LEGO_TITLE));

      expect(hasButton("Upload to Autonomi")).toBe(false);
    });
  });
});
