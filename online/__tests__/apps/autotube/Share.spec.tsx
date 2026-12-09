import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
} from "__tests__/apps/autotube/fakeOs";
import App from "apps/autotube/App";
import { NOT_WRITTEN_TEXT } from "apps/autotube/catalog";
import { forgetChosenFiles } from "apps/autotube/localFiles";
import {
  type AutonomiOptions,
  type AutonomiUpload,
  notSharedText,
} from "apps/autotube/os";
import { loadSettings } from "apps/autotube/settings";
import {
  ANT_NOT_SAVED_TEXT,
  localText,
  SHARE_TITLE,
  SHARED_TEXT,
  shareNotKeptText,
  sizeText,
} from "apps/autotube/ShareSheet";
import {
  CANCELLED_TEXT,
  CONFIRM_IN_OS_TEXT,
  DENIED_UPLOAD_TEXT,
} from "apps/autotube/useUpload";
import { AUTONOMI_OFF_TEXT } from "utils/connections";


type PendingUpload = {
  file: AutonomiUpload;
  options: AutonomiOptions;
  reject: (error: unknown) => void;
  resolve: (uploaded: { address: string; size: number }) => void;
};

const A = "a".repeat(64);
const B = "b".repeat(64);
const SHARED_AT = "c".repeat(64);
const VIDEOS = "/Users/Public/Videos";
const NAME = "Lisbon trip.json";
const LISBON = {
  playlists: [{ id: "p-1", title: "Trip", videos: ["v-a", "v-beach", "v-b"] }],
  title: "Lisbon trip",
  version: 1,
  videos: [
    { id: "v-a", source: { address: A }, title: "Tram 28" },
    {
      id: "v-beach",
      source: { path: `${VIDEOS}/beach.mp4` },
      title: "Beach",
    },
    { id: "v-b", source: { address: B }, title: "Castle" },
  ],
};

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

const query = (selector: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(selector);

const button = (
  name: string,
  within: Element = container
): HTMLButtonElement => {
  const match = [...within.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const sheet = (): HTMLElement => {
  const element = query("[role=dialog][aria-modal=true]");

  if (!element) throw new Error("No sheet");

  return element;
};

const catalogNow = (): Record<string, unknown> =>
  JSON.parse(fake.textOf(catalogHandle)) as Record<string, unknown>;

const savedText = (name: string): string =>
  new TextDecoder().decode(
    [...fake.files.values()].find((file) => file.name === name)?.bytes
  );

const requestsOf = (method: string): unknown[] =>
  fake.requests
    .filter((request) => request.method === method)
    .map(({ params }) => params);

const openShare = async (
  catalog: Record<string, unknown> = LISBON
): Promise<void> => {
  const file = fake.addFile(NAME, JSON.stringify(catalog));

  catalogHandle = file.handle;
  fake.emit("launch", { file });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
  await settle();
  await click(button("Settings"));
  await click(button("Share…"));
};

const uploadStep = async (phase: string): Promise<void> => {
  act(() => uploads.at(-1)?.options.onProgress?.({ phase }));
  await settle();
};

const shareButtons = (): HTMLButtonElement[] =>
  [...sheet().querySelectorAll("button")].filter(
    ({ textContent }) => textContent === "Share"
  );

const uploadedButtons = (): HTMLElement => {
  const status = sheet().querySelector<HTMLElement>(".upload-status");

  if (!status) throw new Error("No upload status");

  return status;
};

const shared = async (): Promise<void> => {
  await click(button("Share", sheet()));
  await uploadStep("awaitingConfirmation");
  await uploadStep("paying");
  act(() => uploads[0].resolve({ address: SHARED_AT, size: 100 }));
  await settle();
};

describe("autoTube's Share on Autonomi in its pack", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      IntersectionObserver: undefined,
      matchMedia: undefined,
      ResizeObserver: undefined,
    });
  });

  beforeEach(() => {
    window.localStorage.clear();
    act(() => loadSettings());
    forgetChosenFiles();
    fake = installFakeOs();
    uploads.length = 0;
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
    if (mounted) {
      act(() => root.unmount());
      mounted = false;
    }
    container.remove();
    removeFakeOs();
    await settle();
  });

  it("opens over Settings from the library, saying what is shared and which videos are files of this OS, left out", async () => {
    await openShare();

    expect(sheet().querySelector("h2")?.textContent).toBe(SHARE_TITLE);
    expect(sheet().querySelector(".share-list")?.textContent).toBe(
      "TitleLisbon tripVideos2 videosPlaylists1 playlist"
    );
    expect(
      sheet().querySelector(".share-local [role=alert]")?.textContent
    ).toBe(localText(1));
    expect(sheet().querySelector(".share-local li")?.textContent).toBe("Beach");
    expect(query(".layer")?.hasAttribute("inert")).toBe(true);
  });

  it("offers no upload of the files of this OS for one price, a pack seeing no paths", async () => {
    await openShare();

    expect(
      [...sheet().querySelectorAll("button")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual(["", "Share"]);
  });

  it("closes with Esc, back to Settings", async () => {
    await openShare();
    act(() => {
      sheet().dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );
    });
    await settle();

    expect(query("[role=dialog]")).toBeNull();
    expect(query(".settings-page")).not.toBeNull();
  });

  it("hands the catalog's shared form to the OS, which asks the price in its own window: its name, its type, its size said first", async () => {
    await openShare();
    await click(button("Share", sheet()));
    await uploadStep("awaitingConfirmation");

    const [{ file }] = uploads;
    const text = new TextDecoder().decode(file.bytes);

    expect([file.name, file.contentType]).toStrictEqual([
      "Lisbon trip.autotube.json",
      "application/json",
    ]);
    expect(JSON.parse(text)).toStrictEqual({
      playlists: [{ id: "p-1", title: "Trip", videos: ["v-a", "v-b"] }],
      title: "Lisbon trip",
      version: 1,
      videos: [
        { id: "v-a", source: { address: A }, title: "Tram 28" },
        { id: "v-b", source: { address: B }, title: "Castle" },
      ],
    });
    expect(sheet().textContent).toContain(
      sizeText(new TextEncoder().encode(text).length, 2)
    );
    expect(sheet().querySelector(".upload-status")?.textContent).toBe(
      `${CONFIRM_IN_OS_TEXT}Cancel`
    );
  });

  it("leaves out a thumbnail that is a picture file of the OS, a pack reading no path", async () => {
    await openShare({
      version: 1,
      videos: [
        {
          id: "v-a",
          source: { address: A },
          thumbnail: { path: "/Users/Public/Pictures/a.png" },
          title: "Tram 28",
        },
      ],
    });
    await click(button("Share", sheet()));

    expect(
      JSON.parse(new TextDecoder().decode(uploads[0].file.bytes))
    ).toStrictEqual({
      playlists: [],
      version: 1,
      videos: [{ id: "v-a", source: { address: A }, title: "Tram 28" }],
    });
  });

  it("keeps no share when the price is cancelled in the OS's window", async () => {
    await openShare();
    await click(button("Share", sheet()));
    await uploadStep("awaitingConfirmation");
    act(() => uploads[0].reject(osError("cancelled", "Upload cancelled")));
    await settle();

    expect(sheet().textContent).toContain(CANCELLED_TEXT);
    expect("shared" in catalogNow()).toBe(false);
  });

  it.each([
    [AUTONOMI_OFF_TEXT, AUTONOMI_OFF_TEXT],
    [
      'autonomi.upload needs the "autonomi.upload" permission',
      DENIED_UPLOAD_TEXT,
    ],
  ])(
    "says why the OS refused to share it, in the OS's own sentence where it gives one, keeping no share (%s)",
    async (message, text) => {
      await openShare();
      await click(button("Share", sheet()));
      act(() => uploads[0].reject(osError("denied", message)));
      await settle();

      expect(sheet().querySelector(".upload-state p")?.textContent).toBe(text);
      expect("shared" in catalogNow()).toBe(false);
    }
  );

  it("says the address once shared, keeps the share in the catalog, and copies the address or the share link", async () => {
    await openShare();
    await shared();
    await click(button("Copy", sheet()));
    await click(button("Copy share link", sheet()));

    expect(sheet().textContent).toContain(SHARED_TEXT);
    expect(sheet().querySelector(".share-address")?.textContent).toBe(
      SHARED_AT
    );
    expect(catalogNow().shared).toStrictEqual([
      { address: SHARED_AT, at: expect.any(String) as string },
    ]);
    expect(fake.copied).toStrictEqual([SHARED_AT, `autonomi://${SHARED_AT}`]);
  });

  it("keeps Copy share link, the autonomi:// one, on an older OS, which makes no share link, and the Share that uploads", async () => {
    await openShare();
    await shared();

    expect(
      [...uploadedButtons().querySelectorAll("button")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual(["Copy", "Copy share link", "Save Autonomi file"]);
    expect(
      shareButtons().map((shown) => shown.closest(".sheet-buttons") !== null)
    ).toStrictEqual([true]);
  });

  it("leaves one Share once the catalog is shared where the OS makes links: the Share that uploads makes way for its link's, until the sheet is opened again", async () => {
    fake.shareOffered = true;
    await openShare();
    await shared();

    const afterShare = shareButtons().map((shown) =>
      uploadedButtons().contains(shown)
    );

    await click(button("Close", sheet()));
    await click(button("Share…"));

    const reopened = shareButtons();

    expect(afterShare).toStrictEqual([true]);
    expect(
      reopened.map((shown) => [
        shown.closest(".sheet-buttons") !== null,
        shown.disabled,
      ])
    ).toStrictEqual([[true, false]]);
  });

  it("shares a link that opens the catalog shared in AutoTube, by its title, in the OS's Share window, where the OS makes such links", async () => {
    fake.shareOffered = true;
    await openShare();
    await shared();

    const offered = [...uploadedButtons().querySelectorAll("button")].map(
      ({ textContent }) => textContent
    );

    await click(button("Share", uploadedButtons()));

    expect(offered).toStrictEqual(["Copy", "Share", "Save Autonomi file"]);
    expect(sheet().textContent).toContain(SHARED_TEXT);
    expect(fake.share.open.mock.calls).toStrictEqual([
      [{ playlist: SHARED_AT, title: "Lisbon trip" }],
    ]);
    expect(fake.copied).toStrictEqual([]);
  });

  it("names no title in the link of a catalog that has none", async () => {
    fake.shareOffered = true;
    await openShare({
      version: 1,
      videos: [{ id: "v-a", source: { address: A }, title: "Tram 28" }],
    });
    await shared();
    await click(button("Share", uploadedButtons()));

    expect(fake.share.open.mock.calls).toStrictEqual([
      [{ playlist: SHARED_AT }],
    ]);
  });

  it("says so when the OS's Share window did not open", async () => {
    const refusal = osError("denied", "Sharing needs a click in the app");

    fake.shareOffered = true;
    fake.share.open.mockRejectedValueOnce(refusal);
    await openShare();
    await shared();
    await click(button("Share", uploadedButtons()));

    expect(uploadedButtons().querySelector(".note")?.textContent).toBe(
      notSharedText(refusal)
    );
  });

  it("keeps the share in the catalog once uploaded, the sheet closed meanwhile", async () => {
    await openShare();
    await click(button("Share", sheet()));
    await uploadStep("awaitingConfirmation");
    await uploadStep("paying");
    await click(button("Close", sheet()));
    act(() => uploads[0].resolve({ address: SHARED_AT, size: 100 }));
    await settle();

    expect(catalogNow().shared).toStrictEqual([
      { address: SHARED_AT, at: expect.any(String) as string },
    ]);
  });

  it("says so when the catalog could not keep the share, leaves the upload unacknowledged, and Add again keeps it", async () => {
    await openShare();
    await click(button("Share", sheet()));
    await uploadStep("awaitingConfirmation");
    await uploadStep("paying");
    fake.failNext.set(
      "fs.write",
      osError("internal", `${NAME} could not be written`)
    );
    act(() => uploads[0].resolve({ address: SHARED_AT, size: 100 }));
    await settle();

    const { requestId } = uploads[0].options;
    const failed = [
      sheet().textContent?.includes(shareNotKeptText(NOT_WRITTEN_TEXT)),
      [...fake.acked],
      "shared" in catalogNow(),
    ];

    await click(button("Add again", sheet()));

    expect(failed).toStrictEqual([true, [], false]);
    expect(catalogNow().shared).toStrictEqual([
      { address: SHARED_AT, at: expect.any(String) as string },
    ]);
    expect(fake.acked).toStrictEqual([requestId]);
  });

  it("offers no other share while a paid one waits for Resume, saying so", async () => {
    await openShare();
    await click(button("Share", sheet()));
    act(() =>
      uploads[0].reject(
        osError("retained", "It was paid for: Resume it in the Uploads window")
      )
    );
    await settle();

    expect(sheet().textContent).toContain(
      "It was paid for: Resume it in the Uploads window."
    );
    expect(button("Share", sheet()).disabled).toBe(true);
  });

  it("saves the Autonomi file the OS writes for the catalog shared, where the user chooses", async () => {
    await openShare();
    await shared();

    const size = (catalogNow().videos as unknown[]).length;

    await click(button("Save Autonomi file", sheet()));

    const [asked] = requestsOf("autonomi.antFile") as {
      address: string;
      name: string;
      size: number;
    }[];
    const [saved] = requestsOf("pick.save") as {
      bytes: ArrayBuffer;
      name: string;
    }[];

    expect([asked.address, asked.name, size]).toStrictEqual([
      SHARED_AT,
      "Lisbon trip.autotube.json",
      3,
    ]);
    expect(asked.size).toBe(
      new TextEncoder().encode(new TextDecoder().decode(uploads[0].file.bytes))
        .length
    );
    expect([
      saved.name,
      savedText("Lisbon trip.autotube.json.ant"),
    ]).toStrictEqual([
      "Lisbon trip.autotube.json.ant",
      `ant ${JSON.stringify(asked)}`,
    ]);
    expect(sheet().textContent).toContain(
      "Saved Lisbon trip.autotube.json.ant."
    );
  });

  it("says so when the Autonomi file could not be saved", async () => {
    fake.failNext.set("autonomi.antFile", osError("denied"));
    await openShare();
    await shared();
    await click(button("Save Autonomi file", sheet()));

    expect(sheet().textContent).toContain(ANT_NOT_SAVED_TEXT);
    expect(requestsOf("pick.save")).toHaveLength(0);
  });

  it("has nothing to share while no video is on Autonomi", async () => {
    await openShare({
      version: 1,
      videos: [{ source: { path: `${VIDEOS}/beach.mp4` }, title: "Beach" }],
    });

    expect(button("Share", sheet()).disabled).toBe(true);
    expect(sheet().querySelector(".share-list")?.textContent).toBe(
      "TitleNo titleVideos0 videosPlaylists0 playlists"
    );
  });
});
