import { readFileSync } from "fs";
import { join } from "path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  FOLDER,
  installFakeOs,
  osError,
  removeFakeOs,
} from "__tests__/apps/autotube/fakeOs";
import App from "apps/autotube/App";
import { HIDE_LABEL, hideLabel } from "apps/autotube/CatalogLine";
import {
  CATALOGS_TITLE,
  COMES_WITH_OS_TEXT,
  CONFIRM_REMOVE_LABEL,
  EDIT_LABEL,
  editingShownText,
  editingText,
  editLabel,
  HIDDEN_CATALOGS_LABEL,
  notEditedText,
  NOTHING_LISTED_TEXT,
  notOpenedText,
  notRemovedText,
  onShowText,
  OPEN_FILE_LABEL,
  OPENED_FILE_TEXT,
  openLabel,
  REMOVE_LABEL,
  removedText,
  removeLabel,
  removeQuestion,
  SHARE_HELP,
  shareLabel,
  SHOW_LABEL,
  showLabel,
} from "apps/autotube/CatalogsSection";
import { folderChoiceOf } from "apps/autotube/folder";
import { CATALOGS_LABEL } from "apps/autotube/Home";
import { type OsDefaultCatalog } from "apps/autotube/os";
import { FOLDER_CATALOG_KEY } from "apps/autotube/useCatalog";
import {
  LINK_COPIED_TEXT,
  linkNotCopiedText,
  SHARE_LABEL,
} from "apps/autotube/VideoPage";


const TALKS = JSON.stringify({
  title: "Talks",
  version: 1,
  videos: [
    { source: { address: "1".repeat(64) }, title: "One" },
    { source: { address: "2".repeat(64) }, title: "Two" },
  ],
});
const TRIP = JSON.stringify({
  playlists: [{ title: "Days", videos: [] }],
  title: "Trip",
  version: 1,
  videos: [{ source: { address: "3".repeat(64) }, title: "Three" }],
});
const MINE = JSON.stringify({
  title: "My videos",
  version: 1,
  videos: [{ source: { address: "4".repeat(64) }, title: "Four" }],
});
const FREE = JSON.stringify({
  playlists: [{ id: "p-films", title: "Films", videos: ["v-night"] }],
  title: "Free videos",
  version: 1,
  videos: [
    { id: "v-night", source: { address: "a".repeat(64) }, title: "Night" },
  ],
});

const FREE_AT = "f".repeat(64);

const freeVideos = (
  fields: Partial<OsDefaultCatalog> = {}
): OsDefaultCatalog => ({
  from: "os",
  hidden: false,
  id: "free-videos",
  kind: "videos",
  text: FREE,
  title: "Free videos",
  ...fields,
});

let fake: FakeOs;
let container: HTMLDivElement;
let root: Root;
let mounted: boolean;
let openedHandle: string | undefined;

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

const render = async (opened?: {
  name: string;
  text: string;
}): Promise<void> => {
  const file = opened && fake.addFile(opened.name, opened.text);

  openedHandle = file?.handle;
  fake.emit("launch", file ? { file } : {});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
  await settle();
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
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const openSettings = async (): Promise<void> => {
  await click(button("Settings"));
};

const section = (): HTMLElement => {
  const match = [
    ...container.querySelectorAll<HTMLElement>(".settings-section"),
  ].find(
    (element) =>
      element.querySelector(".section-title")?.textContent === CATALOGS_TITLE
  );

  if (!match) throw new Error(`No section ${CATALOGS_TITLE}`);

  return match;
};

const rows = (): (string | string[] | undefined)[][] =>
  [...section().querySelectorAll<HTMLElement>(".setting")].map((row) => [
    row.querySelector(".label")?.textContent ?? undefined,
    row.querySelector(".value")?.textContent ?? undefined,
    row.querySelector(".help")?.textContent ?? undefined,
    [...row.querySelectorAll("button")].map(
      ({ textContent }) => textContent?.trim() ?? ""
    ),
  ]);

const status = (): string | undefined =>
  section().querySelector("[role=status]")?.textContent ?? undefined;

const row = (label: string): HTMLElement => {
  const match = [...container.querySelectorAll<HTMLElement>(".setting")].find(
    (setting) => setting.querySelector(".label")?.textContent === label
  );

  if (!match) throw new Error(`No setting ${label}`);

  return match;
};

const requestsOf = (method: string): unknown[] =>
  fake.requests
    .filter((request) => request.method === method)
    .map(({ params }) => params);

const withFolder = (): void => {
  fake.grants["files.folder"] = true;
  fake.grantFolder();
  fake.addFolderFile("AutoTube.json", MINE);
};

const withOtherCatalogs = (): void => {
  withFolder();
  fake.addFolderFile("Trip.json", TRIP);
  fake.addFolderFile("Talks.json", TALKS);
  fake.addFolderFile("AutoTube.json.bak", MINE);
  fake.addFolderFile("notes.json", '{"a":1}');
  fake.addFolderFile("clip.mp4", new Uint8Array([0, 0, 0, 32]));
  fake.addFolderFile("Second/Deep.json", TALKS);
};

const fileOf = (handle: unknown): [string | undefined, string | undefined] => {
  const file = fake.files.get(String(handle));

  return [file?.folder, file?.inFolder];
};

describe("autoTube's catalogs in its settings", () => {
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
      createObjectURL: () => "blob:null/1",
      revokeObjectURL: jest.fn(),
    });
    Object.assign(Element.prototype, { scrollIntoView: jest.fn() });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    fake = installFakeOs();
    fake.defaults = [freeVideos()];
    openedHandle = undefined;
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

  describe("listed", () => {
    it("lists the catalog on show first, a file opened with what it holds and Edit, then the default catalogs, each saying it comes with the OS, with Hide", async () => {
      await render({ name: "Talks.json", text: TALKS });
      await openSettings();

      expect(rows()).toStrictEqual([
        [
          "Talks.json",
          "2 videos, 0 playlists",
          onShowText(OPENED_FILE_TEXT),
          [EDIT_LABEL],
        ],
        [
          "Free videos",
          "1 video, 1 playlist",
          COMES_WITH_OS_TEXT,
          [HIDE_LABEL],
        ],
      ]);
      expect(
        [...container.querySelectorAll(".settings-section h2")].map(
          ({ textContent }) => textContent
        )
      ).toContain(CATALOGS_TITLE);
    });

    it("lists the other catalog files of AutoTube's folder under the one on show, by name, each with Open, Edit and Remove: not a .bak, a .json that is no catalog, another kind of file, nor one in a folder of it", async () => {
      withOtherCatalogs();
      await render();
      await openSettings();

      expect(rows()).toStrictEqual([
        [
          "AutoTube.json",
          "1 video, 0 playlists",
          onShowText(`${FOLDER}/AutoTube.json`),
          [EDIT_LABEL],
        ],
        [
          "Talks.json",
          "2 videos, 0 playlists",
          `${FOLDER}/Talks.json`,
          [OPEN_FILE_LABEL, EDIT_LABEL, REMOVE_LABEL],
        ],
        [
          "Trip.json",
          "1 video, 1 playlist",
          `${FOLDER}/Trip.json`,
          [OPEN_FILE_LABEL, EDIT_LABEL, REMOVE_LABEL],
        ],
        [
          "Free videos",
          "1 video, 1 playlist",
          COMES_WITH_OS_TEXT,
          [HIDE_LABEL],
        ],
      ]);
      expect(
        (requestsOf("folder.read") as { path: string }[])
          .map(({ path }) => path)
          .sort()
      ).toStrictEqual(["Talks.json", "Trip.json", "notes.json"]);
    });

    it("hides a default catalog, which goes under Hidden catalogs with Show, and shows it again", async () => {
      await render({ name: "Talks.json", text: TALKS });
      await openSettings();
      await click(button(hideLabel("Free videos")));

      const hidden = [
        section().querySelector("details summary")?.textContent,
        rows().at(-1),
      ];

      await click(button(showLabel("Free videos")));

      expect(hidden).toStrictEqual([
        HIDDEN_CATALOGS_LABEL,
        [
          "Free videos",
          "1 video, 1 playlist",
          COMES_WITH_OS_TEXT,
          [SHOW_LABEL],
        ],
      ]);
      expect([
        hasButton(hideLabel("Free videos")),
        query("details") === null,
      ]).toStrictEqual([true, true]);
    });

    it("says briefly that there is nothing to list: no catalog open, no folder, no default catalog", async () => {
      fake.defaults = undefined;
      await render();
      await openSettings();

      expect(rows()).toStrictEqual([]);
      expect(section().textContent).toContain(NOTHING_LISTED_TEXT);
    });

    it("is reached from Catalogs on the home page, where a catalog is asked for, scrolled into view", async () => {
      await render();

      const asked = query("section[aria-label=Catalog]") !== null;

      await click(button(CATALOGS_LABEL));

      expect(asked).toBe(true);
      expect(query("[aria-label=Settings]")).not.toBeNull();
      expect(
        jest.mocked(Element.prototype.scrollIntoView).mock.contexts
      ).toStrictEqual([section()]);
    });
  });

  describe("edit", () => {
    it("hands the catalog on show, a file opened, to the OS's Catalog Crafter by the handle AutoTube reads it through, and says so", async () => {
      await render({ name: "Talks.json", text: TALKS });
      await openSettings();
      await click(button(EDIT_LABEL));

      expect(requestsOf("catalogs.edit")).toStrictEqual([
        { handle: openedHandle },
      ]);
      expect(fake.edited).toStrictEqual([openedHandle]);
      expect(status()).toBe(editingShownText("Talks.json"));
    });

    it("hands the folder's catalog on show by the handle the folder gave for it", async () => {
      withFolder();
      await render();
      await openSettings();
      await click(button(editLabel("AutoTube.json")));

      expect(fake.edited).toHaveLength(1);
      expect(fileOf(fake.edited[0])).toStrictEqual([FOLDER, "AutoTube.json"]);
    });

    it("hands another catalog of the folder by a handle the folder gives for it, asked right before", async () => {
      withOtherCatalogs();
      await render();
      await openSettings();

      const before = requestsOf("folder.fileHandle").length;

      await click(button(editLabel("Talks.json")));

      expect(requestsOf("folder.fileHandle").slice(before)).toStrictEqual([
        { path: "Talks.json" },
      ]);
      expect(fake.edited).toHaveLength(1);
      expect(fileOf(fake.edited[0])).toStrictEqual([FOLDER, "Talks.json"]);
      expect(status()).toBe(editingText("Talks.json"));
    });

    it("says why when the OS refuses", async () => {
      fake.failNext.set(
        "catalogs.edit",
        osError("denied", "catalogs.edit needs a recent user gesture")
      );
      await render({ name: "Talks.json", text: TALKS });
      await openSettings();
      await click(button(EDIT_LABEL));

      expect(status()).toBe(
        notEditedText(
          "Talks.json",
          new Error("catalogs.edit needs a recent user gesture")
        )
      );
      expect(section().querySelector("[role=status]")?.className).toBe(
        "sheet-problem"
      );
    });

    it("offers no Edit on an OS whose Catalog Crafter takes no file from an app, the rest as it is", async () => {
      fake.editOffered = false;
      withOtherCatalogs();
      await render();
      await openSettings();

      expect(rows().map((listed) => listed[3])).toStrictEqual([
        [],
        [OPEN_FILE_LABEL, REMOVE_LABEL],
        [OPEN_FILE_LABEL, REMOVE_LABEL],
        [HIDE_LABEL],
      ]);
      expect(hasButton(EDIT_LABEL)).toBe(false);
    });
  });

  describe("open", () => {
    it("shows a catalog of the folder in place of the one on show, as the folder's catalog, the one chosen there last, and lists the one before among the others", async () => {
      withOtherCatalogs();
      await render();
      await openSettings();
      await click(button(openLabel("Talks.json")));

      expect(row("Catalog file").querySelector(".value")?.textContent).toBe(
        "Talks.json"
      );
      expect(rows().map((listed) => listed.slice(0, 3))).toStrictEqual([
        [
          "Talks.json",
          "2 videos, 0 playlists",
          onShowText(`${FOLDER}/Talks.json`),
        ],
        ["AutoTube.json", "1 video, 0 playlists", `${FOLDER}/AutoTube.json`],
        ["Trip.json", "1 video, 1 playlist", `${FOLDER}/Trip.json`],
        ["Free videos", "1 video, 1 playlist", COMES_WITH_OS_TEXT],
      ]);
      expect(
        folderChoiceOf(
          window.localStorage.getItem(FOLDER_CATALOG_KEY) ?? undefined
        )
      ).toStrictEqual({ folder: FOLDER, path: "Talks.json" });
    });

    it("says why when the OS refuses the file", async () => {
      withOtherCatalogs();
      await render();
      await openSettings();
      fake.failNext.set(
        "folder.fileHandle",
        osError("not-found", "Talks.json does not exist")
      );
      await click(button(openLabel("Talks.json")));

      expect(status()).toBe(
        notOpenedText("Talks.json", new Error("Talks.json does not exist"))
      );
      expect(row("Catalog file").querySelector(".value")?.textContent).toBe(
        "AutoTube.json"
      );
    });
  });

  describe("remove", () => {
    it("asks first, in place, naming the file and the folder, and keeps the file with Cancel", async () => {
      withOtherCatalogs();
      await render();
      await openSettings();
      await click(button(removeLabel("Talks.json")));

      const asked = section().querySelector(".confirm p")?.textContent;

      await click(button("Cancel"));

      expect(asked).toBe(removeQuestion("Talks.json", FOLDER));
      expect(section().querySelector(".confirm")).toBeNull();
      expect(requestsOf("folder.delete")).toStrictEqual([]);
      expect(fake.folderFiles.has("Talks.json")).toBe(true);
      expect(rows().map((listed) => listed[0])).toContain("Talks.json");
    });

    it("deletes the file from the folder with Remove, says so, and lists the folder again", async () => {
      withOtherCatalogs();
      await render();
      await openSettings();
      await click(button(removeLabel("Talks.json")));
      await click(button(CONFIRM_REMOVE_LABEL));

      expect(requestsOf("folder.delete")).toStrictEqual([
        { path: "Talks.json" },
      ]);
      expect(fake.folderFiles.has("Talks.json")).toBe(false);
      expect(rows().map((listed) => listed[0])).toStrictEqual([
        "AutoTube.json",
        "Trip.json",
        "Free videos",
      ]);
      expect(status()).toBe(removedText("Talks.json"));
      expect([
        fake.folderFiles.has("AutoTube.json"),
        fake.folderFiles.has("Trip.json"),
        fake.folderFiles.has("AutoTube.json.bak"),
      ]).toStrictEqual([true, true, true]);
    });

    it("says why when the OS refuses, the file staying listed", async () => {
      withOtherCatalogs();
      await render();
      await openSettings();
      fake.failNext.set(
        "folder.delete",
        osError("denied", "Talks.json may not be deleted")
      );
      await click(button(removeLabel("Talks.json")));
      await click(button(CONFIRM_REMOVE_LABEL));

      expect(status()).toBe(
        notRemovedText("Talks.json", new Error("Talks.json may not be deleted"))
      );
      expect(rows().map((listed) => listed[0])).toContain("Talks.json");
    });
  });

  describe("share", () => {
    it("offers Share before Hide on a default catalog the OS gives at its address on the Autonomi network, saying what it does", async () => {
      fake.defaults = [freeVideos({ address: FREE_AT })];
      await render({ name: "Talks.json", text: TALKS });
      await openSettings();

      expect(rows().at(-1)).toStrictEqual([
        "Free videos",
        "1 video, 1 playlist",
        COMES_WITH_OS_TEXT,
        [SHARE_LABEL, HIDE_LABEL],
      ]);
      expect(button(shareLabel("Free videos")).title).toBe(SHARE_HELP);
    });

    it.each([
      ["from an older OS, which gives it no address", {}],
      [
        "of the pack's own, which has none",
        { from: "pack", id: "pack-videos", title: "Pack videos" },
      ],
      ["at an address in capitals", { address: FREE_AT.toUpperCase() }],
      ["at an address too short", { address: FREE_AT.slice(1) }],
    ])(
      "offers no Share on a default catalog %s: Hide alone",
      async (_case, fields) => {
        fake.defaults = [freeVideos(fields)];
        await render();
        await openSettings();

        expect(rows().at(-1)?.[3]).toStrictEqual([HIDE_LABEL]);
        expect(hasButton(SHARE_LABEL)).toBe(false);
      }
    );

    it("offers Show alone on a hidden default catalog, its address given too, and Share again once it is shown", async () => {
      fake.defaults = [freeVideos({ address: FREE_AT, hidden: true })];
      await render();
      await openSettings();

      const hidden = rows().at(-1)?.[3];

      await click(button(showLabel("Free videos")));

      expect(hidden).toStrictEqual([SHOW_LABEL]);
      expect(rows().at(-1)?.[3]).toStrictEqual([SHARE_LABEL, HIDE_LABEL]);
    });

    it("copies the link the OS makes for the catalog, at its address and by its title, saying so: nothing asked of the network", async () => {
      const url = `/autonomi-os/?app=autotube&playlist=${FREE_AT}&title=Free+videos`;

      fake.shareOffered = true;
      fake.share.link.mockResolvedValue({ url });
      fake.defaults = [freeVideos({ address: FREE_AT })];
      await render();
      await openSettings();
      await click(button(shareLabel("Free videos")));

      expect(fake.share.link.mock.calls).toStrictEqual([
        [{ playlist: FREE_AT, title: "Free videos" }],
      ]);
      expect(fake.copied).toStrictEqual([url]);
      expect([
        status(),
        section().querySelector("[role=status]")?.className,
      ]).toStrictEqual([LINK_COPIED_TEXT, "note"]);
      expect(fake.share.open).not.toHaveBeenCalled();
      expect(
        [fake.autonomi.head, fake.autonomi.download, fake.autonomi.upload].map(
          ({ mock }) => mock.calls.length
        )
      ).toStrictEqual([0, 0, 0]);
    });

    it.each([
      [
        "the OS makes no link of it",
        osError("bad-request", "That is not an Autonomi address"),
        (refusal: Error): void => {
          fake.share.link.mockRejectedValueOnce(refusal);
        },
      ],
      [
        "the clipboard is refused",
        osError("denied", "Copying needs a click in the app"),
        (refusal: Error): void => {
          fake.failNext.set("clipboard.write", refusal);
        },
      ],
      [
        "the OS makes no links at all",
        osError("unsupported", "This version of the OS makes no links"),
        (): void => {
          fake.shareOffered = false;
        },
      ],
    ])(
      "says why the link could not be copied (%s)",
      async (_case, refusal, refuse) => {
        fake.shareOffered = true;
        fake.defaults = [freeVideos({ address: FREE_AT })];
        refuse(refusal);
        await render();
        await openSettings();
        await click(button(shareLabel("Free videos")));

        expect([
          status(),
          section().querySelector("[role=status]")?.className,
        ]).toStrictEqual([linkNotCopiedText(refusal), "sheet-problem"]);
        expect(fake.copied).toStrictEqual([]);
      }
    );
  });

  it("is in AutoTube 1.0.7 (1.0.0 reset before the launch; 1.0.1 sends a video of the device as it is; 1.0.2 share links; 1.0.3 a link's video plays at once; 1.0.4 Share copies the link; 1.0.5 Share on a default catalog, and a link to one shows it; 1.0.6 what a link opens is said in Home's place until its page shows; 1.0.7 the folder's videos uploaded together for one price, and a video saved by the OS, where it does so): the pack's manifest says so", () => {
    const manifest = JSON.parse(
      readFileSync(join(process.cwd(), "packs/autotube/manifest.json"), "utf8")
    ) as { version: string };

    expect(manifest.version).toBe("1.0.7");
  });
});
