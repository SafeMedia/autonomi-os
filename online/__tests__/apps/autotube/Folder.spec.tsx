import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  DOCUMENTS,
  type FakeOs,
  FOLDER,
  installFakeOs,
  osError,
  removeFakeOs,
} from "__tests__/apps/autotube/fakeOs";
import App from "apps/autotube/App";
import { emptyCatalog, NOT_WRITTEN_TEXT } from "apps/autotube/catalog";
import { KEPT_AS_IT_WAS_TEXT } from "apps/autotube/catalogFile";
import {
  FOLDER_REASON,
  folderChoiceOf,
  OWN_CATALOG_TITLE,
  SUGGESTED_FOLDER,
} from "apps/autotube/folder";
import {
  CHOOSE_FOLDER_LABEL,
  FOLDER_TITLE,
  lastCatalogText,
  NO_FOLDER_CATALOG_HELP,
  NO_VIDEOS_TEXT,
} from "apps/autotube/Home";
import {
  FOLDER_VIDEOS_LABEL,
  MAX_FOLDER_VIDEOS,
  moreVideosText,
  NO_FOLDER_VIDEOS_TEXT,
  NOT_SHOWN_TEXT,
} from "apps/autotube/ImportSheet";
import { OPEN_CATALOG_LABEL } from "apps/autotube/OpenCatalog";
import {
  type FileUploaded,
  type Os,
  type UploadOutcome,
} from "apps/autotube/os";
import { keepPending, pendingOf } from "apps/autotube/pendingUploads";
import {
  FOLDER_ROW_HELP,
  NEW_FOLDER_CATALOG_HELP,
} from "apps/autotube/SettingsPage";
import {
  cancelledFirstText,
  cancelledTogetherText,
  fromPageText,
  inFolderText,
  notMovedFirstText,
  notReadFirstText,
  SHARED_TEXT,
  uploadedFirstText,
  uploadingFirstText,
} from "apps/autotube/ShareSheet";
import { OS_FILE_TOO_LARGE_TEXT, TOO_LARGE_TEXT } from "apps/autotube/upload";
import { UPLOAD_TOO_LARGE_TEXT } from "apps/autotube/UploadVideo";
import {
  FOLDER_CATALOG_KEY,
  FOLDER_FORGOTTEN_TEXT,
  folderChangedText,
} from "apps/autotube/useCatalog";
import { LOCAL_TOO_LARGE_TEXT } from "apps/autotube/usePlayer";
import { CANCELLED_TEXT, KNOWN_TEXT } from "apps/autotube/useUpload";


const ADDRESS = `${"c0ffee".repeat(10)}abcd`;
const SECOND = `${FOLDER}/Second`;
const OTHER = "d".repeat(64);
const MP4 = ((): Uint8Array => {
  const bytes = new Uint8Array(4000);

  bytes.set(
    Buffer.from(
      "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174",
      "hex"
    )
  );

  return bytes;
})();
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

const catalogText = (
  videos: Record<string, unknown>[],
  title = "My videos"
): string => JSON.stringify({ title, version: 1, videos });

let fake: FakeOs;
let container: HTMLDivElement;
let root: Root;
let objectUrls: number;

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

const render = async (): Promise<void> => {
  fake.emit("launch", {});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  await settle();
};

const reopen = async (): Promise<void> => {
  act(() => root.unmount());
  container.remove();
  await render();
};

const button = (name: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const click = async (element: HTMLElement): Promise<void> => {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
};

const type = async (
  element: HTMLInputElement | HTMLSelectElement,
  value: string
): Promise<void> => {
  await act(async () => {
    const proto =
      element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;

    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      })
    );
    await Promise.resolve();
  });
  await settle();
};

const input = (label: string): HTMLInputElement => {
  const element = container.querySelector<HTMLInputElement>(
    `[aria-label="${label}"]`
  );

  if (!element) throw new Error(`No field "${label}"`);

  return element;
};

const card = (title: string): HTMLElement => {
  const match = [
    ...container.querySelectorAll<HTMLElement>("[data-video]"),
  ].find((element) => element.textContent?.includes(title));

  if (!match) throw new Error(`No card "${title}"`);

  return match;
};

const requested = (method: string): unknown[] =>
  fake.requests
    .filter((request) => request.method === method)
    .map(({ params }) => params);

const NEW_CATALOG = {
  ...emptyCatalog(),
  title: OWN_CATALOG_TITLE,
};

const folderCatalog = (
  path = "AutoTube.json",
  folder = FOLDER
): { title?: string; videos: Record<string, unknown>[] } =>
  JSON.parse(fake.folderText(path, folder)) as {
    title?: string;
    videos: Record<string, unknown>[];
  };

const keptChoice = (): ReturnType<typeof folderChoiceOf> =>
  folderChoiceOf(localStorage.getItem(FOLDER_CATALOG_KEY) ?? undefined);

const uploadedAt = (
  requestId: string,
  address: string,
  name: string
): UploadOutcome => ({ address, at: Date.now(), name, requestId, size: 4000 });

const folderVideosListed = (): string[] =>
  [
    ...container.querySelectorAll<HTMLOptionElement>(
      `[aria-label="${FOLDER_VIDEOS_LABEL}"] option`
    ),
  ].map(({ value }) => value);

const withFolder = (catalog?: string): void => {
  fake.grants["files.folder"] = true;
  fake.grantFolder();
  if (catalog) fake.addFolderFile("AutoTube.json", catalog);
};

const twoInFolder = (): void => {
  withFolder(
    catalogText([
      { source: { address: ADDRESS }, title: "Moon" },
      { source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" },
      { source: { path: `${FOLDER}/trip.mp4` }, title: "Trip" },
    ])
  );
  fake.addFolderFile("clip.mp4", MP4);
  fake.addFolderFile("trip.mp4", MP4);
};

type UploadFiles = NonNullable<Os["autonomi"]["uploadFiles"]>;

const giveUploadFiles = (
  files: FileUploaded[]
): jest.Mock<ReturnType<UploadFiles>, Parameters<UploadFiles>> => {
  const uploadFiles = jest.fn<ReturnType<UploadFiles>, Parameters<UploadFiles>>(
    () => Promise.resolve({ files })
  );

  fake.autonomi.uploadFiles = uploadFiles;

  return uploadFiles;
};

const firstText = (): string =>
  container.querySelector("[aria-label='Upload them first']")?.textContent ??
  "";

describe("autoTube's pack on the folder the user gives it", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(URL, {
      createObjectURL: () => {
        objectUrls += 1;

        return `blob:null/${objectUrls}`;
      },
      revokeObjectURL: jest.fn(),
    });
    Object.assign(HTMLMediaElement.prototype, {
      load: jest.fn(),
      pause: jest.fn(),
      play: () => Promise.resolve(),
    });
  });

  beforeEach(() => {
    localStorage.clear();
    objectUrls = 0;
    fake = installFakeOs();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    removeFakeOs();
  });

  describe("its folder", () => {
    it("asks for one at the first launch, at Videos, and opens its catalog there, made empty", async () => {
      fake.grants["files.folder"] = true;
      await render();

      expect(container.textContent).toContain(FOLDER_TITLE);

      await click(button(CHOOSE_FOLDER_LABEL));

      expect(requested("pick.folder")).toStrictEqual([
        { reason: FOLDER_REASON, suggested: SUGGESTED_FOLDER },
      ]);
      expect(folderCatalog()).toStrictEqual(NEW_CATALOG);
      expect(requested("files.text")).toStrictEqual([]);
      expect([
        container.textContent?.includes(FOLDER_TITLE),
        container.textContent?.includes(NO_VIDEOS_TEXT),
      ]).toStrictEqual([false, true]);
    });

    it("leaves the screen as it was when the picker is cancelled, and offers a catalog file still", async () => {
      fake.grants["files.folder"] = true;
      // eslint-disable-next-line unicorn/no-null
      fake.pickFolderAnswer = null;
      await render();
      await click(button(CHOOSE_FOLDER_LABEL));

      expect(container.textContent).toContain(FOLDER_TITLE);
      expect(button(OPEN_CATALOG_LABEL)).toBeDefined();
      expect(fake.folderFiles.size).toBe(0);
    });

    it("asks for no folder while AutoTube may not have one", async () => {
      await render();

      expect(container.textContent).not.toContain(FOLDER_TITLE);
      expect(button(OPEN_CATALOG_LABEL)).toBeDefined();
    });

    it("opens the folder's catalog at the next launch, with no click", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      await render();

      expect(card("Moon")).toBeDefined();
      expect(requested("pick.folder")).toStrictEqual([]);
      expect(requested("pick.open")).toStrictEqual([]);
    });

    it("opens the catalog chosen in the folder last", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      fake.addFolderFile(
        "Trip.json",
        catalogText([{ source: { address: OTHER }, title: "Sea" }])
      );
      localStorage.setItem(FOLDER_CATALOG_KEY, "Trip.json");
      await render();

      expect(card("Sea")).toBeDefined();
    });

    it("opens the catalog chosen in Videos last only while Videos is its folder", async () => {
      fake.grants["files.folder"] = true;
      fake.grantFolder(DOCUMENTS);
      fake.addFolderFile(
        "AutoTube.json",
        catalogText([{ source: { address: ADDRESS }, title: "Notes" }]),
        DOCUMENTS
      );
      fake.addFolderFile(
        "Trip.json",
        catalogText([{ source: { address: OTHER }, title: "Sea" }]),
        DOCUMENTS
      );
      localStorage.setItem(FOLDER_CATALOG_KEY, `${FOLDER}/Trip.json`);
      await render();

      expect(card("Notes")).toBeDefined();
      expect(keptChoice()).toStrictEqual({
        folder: DOCUMENTS,
        path: "AutoTube.json",
      });
    });

    it("makes AutoTube.json, empty, in a folder given before that has none, and opens it", async () => {
      withFolder();
      await render();

      expect(folderCatalog()).toStrictEqual(NEW_CATALOG);
      expect(requested("files.text")).toStrictEqual([]);
      expect(container.textContent).toContain(NO_VIDEOS_TEXT);
      expect(container.textContent).not.toContain("could not");
    });

    it("opens AutoTube.json when the catalog chosen there last is not there any more, and keeps that", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      localStorage.setItem(FOLDER_CATALOG_KEY, "Gone.json");
      await render();

      expect(card("Moon")).toBeDefined();
      expect(keptChoice()).toStrictEqual({
        folder: FOLDER,
        path: "AutoTube.json",
      });
      expect(fake.folderFiles.has("Gone.json")).toBe(false);
    });

    it("asks for a folder again, saying why, once the App Store forgets its folder while it runs", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      await render();
      fake.forgetFolders();
      await click(button("Settings"));
      await click(button("Home"));

      expect(container.textContent).toContain(FOLDER_TITLE);
      expect(container.textContent).toContain(FOLDER_FORGOTTEN_TEXT);
      expect(button(CHOOSE_FOLDER_LABEL)).toBeDefined();
    });

    it("asks the OS which folder it gives once a video of its folder is refused, its folder forgotten", async () => {
      withFolder(
        catalogText([{ source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" }])
      );
      fake.addFolderFile("clip.mp4", MP4);
      await render();
      fake.forgetFolders();
      await click(card("Clip"));
      await click(button("Home"));

      expect(container.textContent).toContain(FOLDER_FORGOTTEN_TEXT);
    });

    it("opens the folder the App Store changed it to while it runs, its catalog made empty, saying the catalog before stays where it is", async () => {
      const before = catalogText([
        { source: { address: ADDRESS }, title: "Moon" },
      ]);

      withFolder(before);
      await render();

      const shownBefore = card("Moon").textContent;

      fake.grantFolder(DOCUMENTS);
      await click(button("Settings"));

      const row = container.textContent?.includes(DOCUMENTS);

      await click(button("Home"));

      expect([shownBefore?.includes("Moon"), row]).toStrictEqual([true, true]);
      expect([
        container.textContent?.includes(NO_VIDEOS_TEXT),
        container.textContent?.includes("Moon"),
        container.textContent?.includes(folderChangedText(DOCUMENTS, FOLDER)),
      ]).toStrictEqual([true, false, true]);
      expect(folderCatalog("AutoTube.json", DOCUMENTS)).toStrictEqual(
        NEW_CATALOG
      );
      expect(fake.folderText("AutoTube.json")).toBe(before);
    });

    it("opens its folder's own catalog once changed back from a folder in it, at every launch, not the one made in that folder (H1, RESULTS-45)", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      fake.folderDirs.add("Second");
      await render();
      fake.grantFolder(SECOND);
      await click(button("Settings"));
      await type(input("Title of a new catalog"), "Round36");
      await click(button("Create"));

      const made = keptChoice();

      fake.grantFolder();
      await click(button("Home"));
      await click(button("Settings"));
      await click(button("Home"));

      const shown = [card("Moon").textContent, container.textContent];

      await reopen();

      expect(made).toStrictEqual({ folder: SECOND, path: "Round36.json" });
      expect(folderCatalog("Second/Round36.json").title).toBe("Round36");
      expect(shown[1]).toContain(folderChangedText(FOLDER, SECOND));
      expect(card("Moon")).toBeDefined();
      expect(keptChoice()).toStrictEqual({
        folder: FOLDER,
        path: "AutoTube.json",
      });
    });

    it("opens Videos' own catalog, not one kept while a folder in Videos was its folder (as kept before)", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      fake.addFolderFile(
        "Second/AutoTube-6b6b6b6b.json",
        catalogText([{ source: { address: OTHER }, title: "H1 loaded video" }])
      );
      localStorage.setItem(
        FOLDER_CATALOG_KEY,
        `${SECOND}/AutoTube-6b6b6b6b.json`
      );
      await render();

      expect(card("Moon")).toBeDefined();
      expect(container.textContent).not.toContain("H1 loaded video");
    });

    it("opens the catalog chosen in a folder of its folder while that folder is its folder", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      fake.addFolderFile(
        "Trips/Lisbon.json",
        catalogText([{ source: { address: OTHER }, title: "Tram" }])
      );
      localStorage.setItem(
        FOLDER_CATALOG_KEY,
        JSON.stringify({ folder: FOLDER, path: "Trips/Lisbon.json" })
      );
      await render();

      expect(card("Tram")).toBeDefined();
    });

    it("keeps a catalog of its folder opened in Choose… as the one chosen there, for the next launches", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      fake.addFolderFile(
        "Trip.json",
        catalogText([{ source: { address: OTHER }, title: "Sea" }])
      );
      localStorage.setItem(
        FOLDER_CATALOG_KEY,
        JSON.stringify({ folder: FOLDER, path: "Trip.json" })
      );
      await render();

      const before = card("Sea").textContent;

      fake.picks = [fake.pickedInFolder("AutoTube.json")];
      await click(button("Settings"));
      await click(button("Choose…"));
      await reopen();

      expect(before).toContain("Sea");
      expect(keptChoice()).toStrictEqual({
        folder: FOLDER,
        path: "AutoTube.json",
      });
      expect(card("Moon")).toBeDefined();
    });

    it("writes a catalog of its folder opened in Choose… as the folder's: no question, its version before kept beside it", async () => {
      const before = catalogText([], "Old title");

      withFolder(before);
      fake.replaceAnswer = false;
      fake.picks = [fake.pickedInFolder("AutoTube.json")];
      await render();
      await click(button("Settings"));
      await click(button("Choose…"));
      await type(input("Title of the catalog"), "New title");
      await click(button("Save"));

      expect(folderCatalog().title).toBe("New title");
      expect(fake.folderText("AutoTube.json.bak")).toBe(before);
    });

    it("leaves the catalog chosen in its folder as it was after Choose… of a file outside it, for that window only", async () => {
      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      await render();
      fake.picks = [
        fake.addFile(
          "talks.json",
          catalogText([{ source: { address: OTHER }, title: "Talk" }])
        ),
      ];
      await click(button("Settings"));
      await click(button("Choose…"));
      await click(button("Home"));

      const shown = card("Talk").textContent;

      await reopen();

      expect(shown).toContain("Talk");
      expect(keptChoice()).toStrictEqual({
        folder: FOLDER,
        path: "AutoTube.json",
      });
      expect(card("Moon")).toBeDefined();
    });

    it("says why a change could not be saved in the OS's words once the folder is forgotten, never that it was kept as it was", async () => {
      withFolder(catalogText([], "Old title"));
      await render();
      await click(button("Settings"));
      fake.forgetFolders();
      await type(input("Title of the catalog"), "New title");
      await click(button("Save"));

      expect(container.textContent).toContain(
        "that folder is no longer given to the app"
      );
      expect(container.textContent).not.toContain(KEPT_AS_IT_WAS_TEXT);
      expect(folderCatalog().title).toBe("Old title");

      await click(button("Home"));

      expect(container.textContent).toContain(FOLDER_FORGOTTEN_TEXT);
    });

    it("shows its folder in Settings, where it keeps its catalogs", async () => {
      withFolder(catalogText([]));
      await render();
      await click(button("Settings"));

      expect(container.textContent).toContain(
        `Folder${FOLDER}${FOLDER_ROW_HELP}`
      );
    });

    it("says why its catalog could not be opened in the folder, in the OS's words", async () => {
      withFolder(catalogText([]));
      fake.failNext.set(
        "folder.fileHandle",
        osError("denied", "that path is outside the folder")
      );
      await render();

      expect(container.textContent).toContain(
        "AutoTube could not open its catalog in the folder: that path is outside the folder."
      );
      expect(container.textContent).toContain(NO_FOLDER_CATALOG_HELP);
    });

    it("names the catalog opened last on its folder screen when no folder opens it again", async () => {
      fake.grants["files.folder"] = true;
      localStorage.setItem("lastCatalogue", "talks.json");
      await render();

      const named = container.textContent?.includes(
        lastCatalogText("talks.json")
      );

      act(() => root.unmount());
      container.remove();
      localStorage.setItem("folderCatalogue", `${FOLDER}/talks.json`);
      await render();

      expect(named).toBe(true);
      expect(container.textContent).not.toContain(
        lastCatalogText("talks.json")
      );
      expect(button(OPEN_CATALOG_LABEL)).toBeDefined();
    });

    it("says that a new catalog is saved in its folder", async () => {
      withFolder(catalogText([]));
      await render();
      await click(button("Settings"));

      expect(container.textContent).toContain(NEW_FOLDER_CATALOG_HELP);
    });

    it("lists the videos of its folder for Import a few folders deep, no deeper", async () => {
      withFolder(catalogText([]));
      fake.addFolderFile("top.mp4", MP4);
      fake.addFolderFile("a/b/c/d/deep.mp4", MP4);
      fake.addFolderFile("a/b/c/d/e/too-deep.mp4", MP4);
      await render();
      await click(button("Import"));
      await click(button("Upload a video file"));

      expect(folderVideosListed()).toStrictEqual([
        "top.mp4",
        "a/b/c/d/deep.mp4",
      ]);
    });

    it(`lists ${MAX_FOLDER_VIDEOS} videos of its folder for Import at most, and says how many more there are`, async () => {
      withFolder(catalogText([]));
      Array.from({ length: MAX_FOLDER_VIDEOS + 2 }, (_, index) =>
        fake.addFolderFile(`many/${String(index).padStart(4, "0")}.mp4`, MP4)
      );
      await render();
      await click(button("Import"));
      await click(button("Upload a video file"));

      expect(folderVideosListed()).toHaveLength(MAX_FOLDER_VIDEOS);
      expect(container.textContent).toContain(moreVideosText(2));
    });

    it("says why no folder could be chosen, in the OS's words", async () => {
      fake.grants["files.folder"] = true;
      fake.failNext.set(
        "pick.folder",
        osError("busy", "another folder picker is open")
      );
      await render();
      await click(button(CHOOSE_FOLDER_LABEL));

      expect(container.textContent).toContain(
        "No folder could be chosen: another folder picker is open."
      );
    });

    it("says when the folder has no videos to choose from", async () => {
      withFolder(catalogText([]));
      await render();
      await click(button("Import"));
      await click(button("Upload a video file"));

      expect(container.textContent).toContain(NO_FOLDER_VIDEOS_TEXT);
    });

    it("writes the folder's catalog with no question, its version before kept beside it", async () => {
      const before = catalogText([], "Old title");

      withFolder(before);
      await render();
      await click(button("Settings"));
      await type(input("Title of the catalog"), "New title");
      await click(button("Save"));

      expect(folderCatalog().title).toBe("New title");
      expect(fake.folderText("AutoTube.json.bak")).toBe(before);
      expect(requested("fs.create")).toStrictEqual([]);
    });
  });

  describe("its files by their paths", () => {
    it("plays a video file of the folder at once, with no dialog", async () => {
      withFolder(
        catalogText([{ source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" }])
      );
      fake.addFolderFile("clip.mp4", MP4);
      await render();
      await click(card("Clip"));

      expect(requested("folder.read")).toContainEqual({ path: "clip.mp4" });
      expect(requested("pick.open")).toStrictEqual([]);
      expect(container.querySelector("video")?.getAttribute("src")).toMatch(
        /^blob:/
      );
    });

    it("shows a thumbnail that is a picture file of the folder", async () => {
      withFolder(
        catalogText([
          {
            source: { address: ADDRESS },
            thumbnail: { path: `${FOLDER}/moon.png` },
            title: "Moon",
          },
        ])
      );
      fake.addFolderFile("moon.png", PNG);
      await render();

      expect(card("Moon").querySelector("img")?.getAttribute("src")).toMatch(
        /^blob:/
      );
    });

    it("lists a video of the folder at its place, without uploading it", async () => {
      withFolder(catalogText([]));
      fake.addFolderFile("Trips/beach.mp4", MP4);
      fake.folderDirs.add("Trips");
      await render();
      await click(button("Import"));
      await click(button("Upload a video file"));
      await click(button("Choose from the folder"));
      await click(button("Add without uploading"));

      expect(folderCatalog().videos).toStrictEqual([
        expect.objectContaining({
          source: { path: `${FOLDER}/Trips/beach.mp4` },
          title: "beach",
        }),
      ]);
      expect(fake.autonomi.upload).not.toHaveBeenCalled();
    });
  });

  describe("its videos over 1 GB", () => {
    const LARGE = 1.5 * 1024 ** 3;

    const chooseLarge = async (): Promise<void> => {
      withFolder(catalogText([]));
      fake.addFolderFile("film.mp4", MP4);
      fake.folderSizes.set("film.mp4", LARGE);
      await render();
      await click(button("Import"));
      await click(button("Upload a video file"));
      await click(button("Choose from the folder"));
    };

    it("lists one at its place, its type by its name, neither read nor shown", async () => {
      await chooseLarge();

      const said = container.textContent?.includes(NOT_SHOWN_TEXT);

      await click(button("Add without uploading"));

      expect(said).toBe(true);
      expect(requested("folder.read")).toStrictEqual([]);
      expect(folderCatalog().videos).toStrictEqual([
        expect.objectContaining({
          contentType: "video/mp4",
          size: LARGE,
          source: { path: `${FOLDER}/film.mp4` },
          title: "film",
        }),
      ]);
    });

    it("uploads none: over what the OS reads for an app is over what can be uploaded too, and it says so", async () => {
      await chooseLarge();

      const upload = button("Upload and add");

      await click(upload);

      expect(container.textContent).toContain(TOO_LARGE_TEXT);
      expect(upload.disabled).toBe(true);
      expect(fake.autonomi.upload).not.toHaveBeenCalled();
    });

    it("says it cannot play one", async () => {
      withFolder(
        catalogText([{ source: { path: `${FOLDER}/film.mp4` }, title: "Film" }])
      );
      fake.addFolderFile("film.mp4", MP4);
      fake.folderSizes.set("film.mp4", LARGE);
      await render();
      await click(card("Film"));

      expect(container.textContent).toContain(LOCAL_TOO_LARGE_TEXT);
    });

    it("states the OS's bound for such a file and advises nothing that cannot be done: it can be neither read from a folder nor uploaded", () => {
      expect([
        NOT_SHOWN_TEXT,
        LOCAL_TOO_LARGE_TEXT,
        OS_FILE_TOO_LARGE_TEXT,
        UPLOAD_TOO_LARGE_TEXT,
      ]).toStrictEqual([
        "This video is larger than 1 GB, more than the OS hands an app: it can be added, but AutoTube cannot show, play or upload it.",
        "This video file is larger than 1 GB, more than the OS hands an app: AutoTube cannot play it.",
        "This file is larger than 1 GB, more than the OS hands an app.",
        "This file is larger than 1 GB, more than the OS hands an app.",
      ]);
    });
  });

  describe("the catalogs it makes", () => {
    it("writes a new catalog in the folder under a free name, with no dialog, and uses it", async () => {
      withFolder(catalogText([]));
      fake.addFolderFile("Trip.json", catalogText([]));
      await render();
      await click(button("Settings"));
      await type(input("Title of a new catalog"), "Trip");
      await click(button("Create"));

      expect(folderCatalog("Trip (2).json").title).toBe("Trip");
      expect(requested("pick.save")).toStrictEqual([]);
      expect(keptChoice()).toStrictEqual({
        folder: FOLDER,
        path: "Trip (2).json",
      });
    });

    it("exports a copy into the folder under a free name", async () => {
      const text = catalogText([], "Mine");

      withFolder(text);
      await render();
      await click(button("Settings"));
      await click(button("Export…"));

      expect(fake.folderText("AutoTube (2).json")).toBe(text);
      expect(requested("pick.save")).toStrictEqual([]);
    });

    it("saves a catalog loaded from an address into the folder under a free name, and uses it", async () => {
      const loaded = catalogText(
        [{ source: { address: OTHER }, title: "Sea" }],
        "Loaded"
      );
      const bytes = new Uint8Array(Buffer.from(loaded));

      withFolder(catalogText([]));
      fake.addFolderFile("AutoTube-c0ffeec0.json", catalogText([]));
      fake.autonomi.head.mockResolvedValueOnce({
        contentType: "application/json",
        size: bytes.length,
      });
      fake.autonomi.download.mockResolvedValueOnce({
        bytes: bytes.buffer,
        contentType: "application/json",
        size: bytes.length,
      });
      await render();
      await click(button("Settings"));
      await type(input("Address of a catalog"), ADDRESS);
      await click(button("Load…"));
      await click(button("Download"));
      await click(button("Save…"));

      expect(fake.folderText("AutoTube-c0ffeec0 (2).json")).toBe(loaded);
      expect(keptChoice()).toStrictEqual({
        folder: FOLDER,
        path: "AutoTube-c0ffeec0 (2).json",
      });
      expect(requested("pick.save")).toStrictEqual([]);
    });
  });

  describe("its uploads", () => {
    it("uploads the folder's videos first when sharing, by their handles, then they are on Autonomi", async () => {
      withFolder(
        catalogText([
          { source: { address: ADDRESS }, title: "Moon" },
          { source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" },
        ])
      );
      fake.addFolderFile("clip.mp4", MP4);
      fake.autonomi.upload.mockResolvedValueOnce({
        address: OTHER,
        size: 4000,
      });
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      await click(button("Upload it first"));

      const [[file]] = fake.autonomi.upload.mock.calls;

      expect(fake.files.get(file.handle ?? "")?.inFolder).toBe("clip.mp4");
      expect(folderCatalog().videos[1]).toMatchObject({
        source: { address: OTHER },
        title: "Clip",
      });
    });

    it("stops uploading first at an entry that could not be moved, unacknowledged, and Add again moves it", async () => {
      withFolder(
        catalogText([
          { source: { address: ADDRESS }, title: "Moon" },
          { source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" },
        ])
      );
      fake.addFolderFile("clip.mp4", MP4);
      fake.autonomi.upload.mockResolvedValueOnce({
        address: OTHER,
        size: 4000,
      });
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      fake.failNext.set(
        "fs.write",
        osError("internal", "AutoTube.json could not be written")
      );
      await click(button("Upload it first"));

      const requestId = fake.autonomi.upload.mock.calls[0][1]?.requestId ?? "";
      const failed = {
        acked: [...fake.acked],
        said: container.textContent?.includes(
          notMovedFirstText("Clip", NOT_WRITTEN_TEXT)
        ),
        source: folderCatalog().videos[1].source,
      };

      await click(button("Add again"));

      expect(failed).toStrictEqual({
        acked: [],
        said: true,
        source: { path: `${FOLDER}/clip.mp4` },
      });
      expect(folderCatalog().videos[1]).toMatchObject({
        source: { address: OTHER },
      });
      expect(fake.acked).toStrictEqual([requestId]);
    });

    it("uploads the folder's videos first one after another in a state of their own, saying k of n, then how many were uploaded", async () => {
      const ends: ((uploaded: { address: string; size: number }) => void)[] =
        [];

      twoInFolder();
      const later = (): Promise<{ address: string; size: number }> =>
        new Promise((resolve) => {
          ends.push(resolve);
        });

      fake.autonomi.upload
        .mockReturnValueOnce(later())
        .mockReturnValueOnce(later());
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      await click(button("Upload them first"));

      const atFirst = firstText().includes(uploadingFirstText(1, 2));

      await act(async () => {
        ends[0]({ address: OTHER, size: 4000 });
        await Promise.resolve();
      });
      await settle();

      const atSecond = firstText().includes(uploadingFirstText(2, 2));

      await act(async () => {
        ends[1]({ address: "e".repeat(64), size: 4000 });
        await Promise.resolve();
      });
      await settle();

      expect([atFirst, atSecond]).toStrictEqual([true, true]);
      expect(firstText()).toContain(uploadedFirstText(2, 2));
      expect(container.textContent).not.toContain(SHARED_TEXT);
      expect(folderCatalog().videos.map(({ source }) => source)).toStrictEqual([
        { address: ADDRESS },
        { address: OTHER },
        { address: "e".repeat(64) },
      ]);
    });

    it("uploads the folder's videos together for one price where the OS uploads several files at once, each entry moved to its address", async () => {
      twoInFolder();

      const uploadFiles = giveUploadFiles([
        { address: OTHER, size: 4000 },
        { address: "e".repeat(64), known: true, size: 4000 },
      ]);

      await render();
      await click(button("Settings"));
      await click(button("Share…"));

      expect(container.textContent).toContain(inFolderText(2, true));

      await click(button("Upload them first"));

      const [[files]] = uploadFiles.mock.calls;

      expect(
        files.map(({ contentType, handle, name, requestId }) => ({
          contentType,
          handle: typeof handle,
          name,
          requestId: /^autotube-[\da-f]{16}$/.test(requestId),
        }))
      ).toStrictEqual([
        {
          contentType: "video/mp4",
          handle: "string",
          name: "clip.mp4",
          requestId: true,
        },
        {
          contentType: "video/mp4",
          handle: "string",
          name: "trip.mp4",
          requestId: true,
        },
      ]);
      expect([
        fake.autonomi.upload.mock.calls.length,
        firstText().includes(uploadedFirstText(2, 2)),
      ]).toStrictEqual([0, true]);
      expect(folderCatalog().videos.map(({ source }) => source)).toStrictEqual([
        { address: ADDRESS },
        { address: OTHER },
        { address: "e".repeat(64) },
      ]);
      expect([
        fake.acked,
        localStorage.getItem("pendingUploads") ?? "{}",
      ]).toStrictEqual([files.map(({ requestId }) => requestId), "{}"]);
    });

    it("says why a video was not uploaded when the others went up together, and moves only those", async () => {
      twoInFolder();
      giveUploadFiles([
        {
          failure: {
            code: "failed",
            message: "Could not reach the Autonomi network.",
          },
        },
        { address: OTHER, size: 4000 },
      ]);
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      await click(button("Upload them first"));

      expect(firstText()).toContain(
        `${uploadedFirstText(1, 2)} Could not reach the Autonomi network.`
      );
      expect(folderCatalog().videos.map(({ source }) => source)).toStrictEqual([
        { address: ADDRESS },
        { path: `${FOLDER}/clip.mp4` },
        { address: OTHER },
      ]);
    });

    it("says the price was cancelled when the folder's videos went up together, and moves none", async () => {
      twoInFolder();

      const cancelled: FileUploaded = {
        failure: { code: "cancelled", message: "Cancelled. Nothing was paid." },
      };

      giveUploadFiles([cancelled, cancelled]);
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      await click(button("Upload them first"));

      expect(firstText()).toContain(cancelledTogetherText(2));
      expect(folderCatalog().videos[1]).toMatchObject({
        source: { path: `${FOLDER}/clip.mp4` },
      });
      expect(fake.acked).toHaveLength(2);
    });

    it("says what was uploaded and paid when the second is cancelled at its price, never that nothing was paid", async () => {
      twoInFolder();
      fake.autonomi.upload
        .mockResolvedValueOnce({ address: OTHER, size: 4000 })
        .mockRejectedValueOnce(osError("cancelled", "Upload cancelled"));
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      await click(button("Upload them first"));

      expect(firstText()).toContain(cancelledFirstText(1, 1, 2, 2));
      expect(cancelledFirstText(1, 1, 2, 2)).toBe(
        "1 of 2 uploaded and paid; the second was cancelled."
      );
      expect(container.textContent).not.toContain(CANCELLED_TEXT);
      expect(container.textContent).not.toContain(SHARED_TEXT);
    });

    it("stops at a video of the folder that cannot be read, or whose entry could not be moved, uploading no more", async () => {
      twoInFolder();
      fake.folderFiles.delete("clip.mp4");
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      await click(button("Upload them first"));

      const unread = firstText();

      fake.addFolderFile("clip.mp4", MP4);
      fake.autonomi.upload.mockResolvedValueOnce({
        address: OTHER,
        size: 4000,
      });
      fake.failNext.set(
        "fs.write",
        osError("internal", "AutoTube.json could not be written")
      );
      await click(button("Upload them first"));

      expect(unread).toContain(
        `${uploadedFirstText(0, 2)} ${notReadFirstText("Clip")}`
      );
      expect(firstText()).toContain(uploadedFirstText(1, 2));
      expect(firstText()).toContain(
        notMovedFirstText("Clip", NOT_WRITTEN_TEXT)
      );
      expect(fake.autonomi.upload).toHaveBeenCalledTimes(1);
    });

    it("says how its videos of the folder are shared, and the others, in sentences that agree", async () => {
      withFolder(
        catalogText([
          { source: { address: ADDRESS }, title: "Moon" },
          { source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" },
          {
            source: { path: "/Users/Public/Documents/talk.mp4" },
            title: "Talk",
          },
        ])
      );
      fake.addFolderFile("clip.mp4", MP4);
      await render();
      await click(button("Settings"));
      await click(button("Share…"));

      const group =
        container.querySelector("[aria-label='Files of this OS']")
          ?.textContent ?? "";

      expect(group).toContain(fromPageText(1, false));
      expect(fromPageText(1, false)).toBe(
        "The one not in AutoTube's folder: upload it from its page first (Upload to Autonomi) to share it."
      );
      expect(group).toContain(inFolderText(1));
    });

    it("embeds a picture file of the folder in a catalog shared, as a data URL", async () => {
      withFolder(
        catalogText([
          {
            source: { address: ADDRESS },
            thumbnail: { path: `${FOLDER}/moon.png` },
            title: "Moon",
          },
        ])
      );
      fake.addFolderFile("moon.png", PNG);
      fake.autonomi.upload.mockResolvedValueOnce({ address: OTHER, size: 100 });
      await render();
      await click(button("Settings"));
      await click(button("Share…"));
      await click(button("Share"));

      const [[shared]] = fake.autonomi.upload.mock.calls;
      const text = Buffer.from(shared.bytes ?? new ArrayBuffer(0)).toString();

      expect(JSON.parse(text)).toMatchObject({
        videos: [
          {
            thumbnail: `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`,
          },
        ],
      });
    });

    it("writes the entry an upload that ended after the window closed was for, at the next launch", async () => {
      withFolder(catalogText([]));
      keepPending("autotube-1", {
        at: Date.now(),
        catalogue: "AutoTube.json",
        details: {
          description: "",
          playlist: "",
          playlistTitle: "",
          tags: [],
          title: "Late",
        },
        fields: { id: "v-late00000000" },
        folder: FOLDER,
        kind: "add",
      });
      fake.outcomes = [
        {
          address: OTHER,
          at: Date.now(),
          name: "late.mp4",
          requestId: "autotube-1",
          size: 4000,
        },
      ];
      await render();

      expect(folderCatalog().videos).toStrictEqual([
        expect.objectContaining({ source: { address: OTHER }, title: "Late" }),
      ]);
      expect(fake.acked).toStrictEqual(["autotube-1"]);
      expect(pendingOf("autotube-1")).toBeUndefined();
    });

    it("writes nothing of an upload for Videos' catalog into another folder's: it waits for Videos", async () => {
      fake.grants["files.folder"] = true;
      fake.grantFolder(DOCUMENTS);
      fake.addFolderFile("AutoTube.json", catalogText([]), DOCUMENTS);
      keepPending("autotube-7", {
        at: Date.now(),
        catalogue: "AutoTube.json",
        details: {
          description: "",
          playlist: "",
          playlistTitle: "",
          tags: [],
          title: "In Videos",
        },
        fields: { id: "v-videos000000" },
        folder: FOLDER,
        kind: "add",
      });
      localStorage.setItem(
        "pendingUploads",
        JSON.stringify({
          ...(JSON.parse(
            localStorage.getItem("pendingUploads") ?? "{}"
          ) as object),
          "autotube-8": {
            at: Date.now(),
            catalogue: "AutoTube.json",
            contentType: "video/mp4",
            key: `path:${FOLDER}/clip.mp4`,
            kind: "move",
          },
        })
      );
      fake.outcomes = [
        uploadedAt("autotube-7", OTHER, "trip.mp4"),
        uploadedAt("autotube-8", ADDRESS, "clip.mp4"),
      ];
      await render();

      expect(fake.folderText("AutoTube.json", DOCUMENTS)).toBe(catalogText([]));
      expect(fake.acked).toStrictEqual([]);
      expect(pendingOf("autotube-8")).toMatchObject({ folder: FOLDER });
    });

    it("forgets an upload that waited a week for its catalog, saying so in the console", async () => {
      const info = jest.spyOn(console, "info").mockImplementation(() => {
        // empty
      });

      withFolder(catalogText([]));
      keepPending("autotube-9", {
        at: Date.now() - 8 * 24 * 60 * 60 * 1000,
        catalogue: "Trip.json",
        folder: DOCUMENTS,
        kind: "share",
      });
      await render();

      const said = info.mock.calls.flat();

      info.mockRestore();

      expect(said).toContainEqual(
        expect.stringContaining(`${DOCUMENTS}/Trip.json`)
      );
      expect(localStorage.getItem("pendingUploads")).not.toContain(
        "autotube-9"
      );
    });

    it("keeps what an upload for another catalog was for, until that one is open", async () => {
      withFolder(catalogText([]));
      keepPending("autotube-2", {
        at: Date.now(),
        catalogue: "Trip.json",
        contentType: "video/mp4",
        folder: FOLDER,
        key: `path:${FOLDER}/clip.mp4`,
        kind: "move",
      });
      fake.outcomes = [
        {
          address: OTHER,
          at: Date.now(),
          name: "clip.mp4",
          requestId: "autotube-2",
          size: 4000,
        },
      ];
      await render();

      expect(fake.acked).toStrictEqual([]);
      expect(pendingOf("autotube-2")).toBeDefined();
    });

    it("keeps what an upload is for under its own requestId until it ends, then acknowledges it", async () => {
      withFolder(
        catalogText([{ source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" }])
      );
      fake.addFolderFile("clip.mp4", MP4);

      let finish:
        ((uploaded: { address: string; size: number }) => void) | undefined;

      fake.autonomi.upload.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      await render();
      await click(card("Clip"));
      await click(button("Upload to Autonomi"));

      const requestId = fake.autonomi.upload.mock.calls[0][1]?.requestId ?? "";
      const kept = pendingOf(requestId);

      await act(async () => {
        finish?.({ address: OTHER, size: 4000 });
        await Promise.resolve();
      });
      await settle();

      expect(requestId).toMatch(/^autotube-[\da-f]{16}$/);
      expect(kept).toMatchObject({ catalogue: "AutoTube.json", kind: "move" });
      expect(pendingOf(requestId)).toBeUndefined();
      expect(fake.acked).toStrictEqual([requestId]);
    });

    it("keeps what a paid upload kept for Resume is for, unacknowledged, for a later launch", async () => {
      withFolder(
        catalogText([{ source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" }])
      );
      fake.addFolderFile("clip.mp4", MP4);
      fake.autonomi.upload.mockRejectedValueOnce(
        Object.assign(
          new Error("It was paid for: Resume it in the Uploads window."),
          {
            code: "retained",
          }
        )
      );
      await render();
      await click(card("Clip"));
      await click(button("Upload to Autonomi"));

      const requestId = fake.autonomi.upload.mock.calls[0][1]?.requestId ?? "";

      expect(pendingOf(requestId)).toBeDefined();
      expect(fake.acked).toStrictEqual([]);
      expect(button("Upload to Autonomi").disabled).toBe(true);
      expect(container.textContent).toContain(
        "It was paid for: Resume it in the Uploads window."
      );
    });

    it("leaves a paid upload kept for Resume as it is at a launch, then writes its entry once the OS gives its address", async () => {
      withFolder(catalogText([]));
      keepPending("autotube-3", {
        at: Date.now(),
        catalogue: "AutoTube.json",
        details: {
          description: "Kept for Resume",
          playlist: "",
          playlistTitle: "",
          tags: ["trip"],
          title: "Resumed",
        },
        fields: { id: "v-resumed00000" },
        folder: FOLDER,
        kind: "add",
      });
      fake.outcomes = [
        {
          at: Date.now(),
          failure: {
            code: "retained",
            message: "It was paid for: Resume it in the Uploads window.",
          },
          name: "trip.mp4",
          requestId: "autotube-3",
          size: 4000,
        },
      ];
      await render();

      const atFirst = {
        acked: [...fake.acked],
        kept: pendingOf("autotube-3") !== undefined,
        videos: folderCatalog().videos.length,
      };

      fake.outcomes = [
        {
          address: OTHER,
          at: Date.now(),
          name: "trip.mp4",
          requestId: "autotube-3",
          size: 4000,
        },
      ];
      await reopen();

      expect(atFirst).toStrictEqual({ acked: [], kept: true, videos: 0 });
      expect(folderCatalog().videos).toStrictEqual([
        expect.objectContaining({
          description: "Kept for Resume",
          source: { address: OTHER },
          tags: ["trip"],
          title: "Resumed",
        }),
      ]);
      expect(fake.acked).toStrictEqual(["autotube-3"]);
      expect(pendingOf("autotube-3")).toBeUndefined();
    });

    it("adds an entry for a video uploaded with nothing kept of what it was for, and says so in the console", async () => {
      const info = jest.spyOn(console, "info").mockImplementation(() => {
        // empty
      });

      withFolder(
        catalogText([{ source: { address: ADDRESS }, title: "Moon" }])
      );
      fake.outcomes = [
        uploadedAt("autotube-4", OTHER, "Late trip.mp4"),
        uploadedAt("autotube-5", ADDRESS, "moon.mp4"),
        uploadedAt("autotube-6", "e".repeat(64), "AutoTube.json"),
      ];
      await render();

      const said = info.mock.calls.flat();

      info.mockRestore();

      expect(folderCatalog().videos).toStrictEqual([
        expect.objectContaining({ title: "Moon" }),
        expect.objectContaining({
          contentType: "video/mp4",
          size: 4000,
          source: { address: OTHER },
          title: "Late trip",
        }),
      ]);
      expect(fake.acked).toStrictEqual([
        "autotube-4",
        "autotube-5",
        "autotube-6",
      ]);
      expect(said).toContainEqual(expect.stringContaining(OTHER));
    });

    it("keeps an upload whose entry could not be written for the next launch, unacknowledged, which writes it", async () => {
      withFolder(
        catalogText([{ source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" }])
      );
      fake.addFolderFile("clip.mp4", MP4);
      fake.autonomi.upload.mockResolvedValueOnce({
        address: OTHER,
        size: 4000,
      });
      await render();
      await click(card("Clip"));
      fake.failNext.set(
        "fs.write",
        osError("internal", "AutoTube.json could not be written")
      );
      await click(button("Upload to Autonomi"));

      const requestId = fake.autonomi.upload.mock.calls[0][1]?.requestId ?? "";
      const atFirst = {
        acked: [...fake.acked],
        kept: pendingOf(requestId) !== undefined,
        source: folderCatalog().videos[0].source,
      };

      fake.outcomes = [uploadedAt(requestId, OTHER, "clip.mp4")];
      await reopen();

      expect(atFirst).toStrictEqual({
        acked: [],
        kept: true,
        source: { path: `${FOLDER}/clip.mp4` },
      });
      expect(folderCatalog().videos[0]).toMatchObject({
        source: { address: OTHER },
        title: "Clip",
      });
      expect(fake.acked).toStrictEqual([requestId]);
      expect(pendingOf(requestId)).toBeUndefined();
    });

    it("takes the address of a file uploaded before, saying nothing was paid", async () => {
      withFolder(
        catalogText([{ source: { path: `${FOLDER}/clip.mp4` }, title: "Clip" }])
      );
      fake.addFolderFile("clip.mp4", MP4);
      fake.autonomi.upload.mockResolvedValueOnce({
        address: OTHER,
        known: true,
        size: 4000,
      });
      await render();
      await click(card("Clip"));
      await click(button("Upload to Autonomi"));

      expect(container.textContent).toContain(KNOWN_TEXT);
      expect(folderCatalog().videos[0]).toMatchObject({
        source: { address: OTHER },
      });
    });
  });
});
