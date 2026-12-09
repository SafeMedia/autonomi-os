import {
  carriesFiles,
  DROP_MAX_FILES,
  droppedPaths,
} from "components/system/Apps/SandboxedApp/useFileDropTarget";
import {
  canChooseFolder,
  checkFolderName,
  checkSaveName,
  DEFAULT_TITLES,
  describeTypes,
  DOCUMENTS_PATH,
  filterEntries,
  isHiddenPath,
  matchesTypes,
  normalizeTypes,
  parentFolder,
  PICKER_SHORTCUTS,
  pickStartFolder,
} from "components/system/Dialogs/FilePicker/functions";
import { type PickerEntry } from "components/system/Dialogs/FilePicker/types";
import { installedAppsFor } from "components/system/Dialogs/OpenWith";
import extensions from "components/system/Files/FileEntry/extensions";
import { DESKTOP_PATH, HOME, PICUTRES_PATH } from "utils/constants";

const entry = (
  path: string,
  overrides: Partial<PickerEntry> = {}
): PickerEntry => ({
  isDirectory: false,
  modified: 0,
  name: path.split("/").pop() ?? "",
  path,
  size: 10,
  ...overrides,
});

describe("isHiddenPath", () => {
  it.each([
    "/session.json",
    "/.deletedFiles.log",
    "/Users/Public/Start Menu",
    "/Users/Public/Start Menu/App Store.url",
    "/AppData",
    "/AppData/paint/x.png",
    "/Users/Public/AppData",
    "/Users/Public/AppData/Ant/index.sqlite",
    "/Users/Public/Desktop/desktop.ini",
    "/.anything",
  ])("hides %s", (path) => {
    expect(isHiddenPath(path)).toBe(true);
  });

  it.each([
    "/",
    "/Users/Public/Documents",
    "/Users/Public/Documents/notes.txt",
    "/Users/Public/.config",
    "/System/Icons/folder.webp",
  ])("shows %s", (path) => {
    expect(isHiddenPath(path)).toBe(false);
  });
});

describe("normalizeTypes and matchesTypes", () => {
  it("keeps plain lower-case extensions once each", () => {
    expect(
      normalizeTypes([".PNG", " .jpg ", ".png", "gif", ".x!", 3])
    ).toStrictEqual([".png", ".jpg"]);
    expect(normalizeTypes(undefined)).toStrictEqual([]);
    expect(normalizeTypes(".png")).toStrictEqual([]);
  });

  it("matches by extension, or everything without a filter", () => {
    expect(matchesTypes("Photo.PNG", [".png"])).toBe(true);
    expect(matchesTypes("notes.txt", [".png"])).toBe(false);
    expect(matchesTypes("notes.txt", [])).toBe(true);
  });

  it("describes the filter", () => {
    expect(describeTypes([".png", ".jpg"])).toBe("PNG, JPG files");
    expect(describeTypes([])).toBe("All files");
  });
});

describe("filterEntries", () => {
  it("removes hidden paths and non-matching files, folders first, natural order", () => {
    const listed = filterEntries(
      [
        entry("/Users/Public/notes10.txt"),
        entry("/Users/Public/Start Menu", { isDirectory: true }),
        entry("/Users/Public/notes2.txt"),
        entry("/Users/Public/photo.png"),
        entry("/Users/Public/desktop.ini"),
        entry("/Users/Public/Documents", { isDirectory: true }),
        entry("/Users/Public/Desktop", { isDirectory: true }),
      ],
      [".txt"]
    );

    expect(listed.map(({ name }) => name)).toStrictEqual([
      "Desktop",
      "Documents",
      "notes2.txt",
      "notes10.txt",
    ]);
  });

  it("shows every file when asked, still without hidden paths", () => {
    const listed = filterEntries(
      [entry("/Users/Public/photo.png"), entry("/session.json")],
      [".txt"],
      true
    );

    expect(listed.map(({ name }) => name)).toStrictEqual(["photo.png"]);
  });
});

const isFolder = (path: string): Promise<boolean> =>
  Promise.resolve(
    [DESKTOP_PATH, DOCUMENTS_PATH, HOME, PICUTRES_PATH].includes(path)
  );

describe("pickStartFolder", () => {
  it("never starts in the OS's AppData, Ant's index's folder among it", async () => {
    await expect(
      pickStartFolder("/Users/Public/AppData/Ant", isFolder)
    ).resolves.toBe(DOCUMENTS_PATH);
  });

  it("prefers the requested folder, then Documents, Desktop, home, root", async () => {
    await expect(pickStartFolder(PICUTRES_PATH, isFolder)).resolves.toBe(
      PICUTRES_PATH
    );
    await expect(pickStartFolder("/nowhere", isFolder)).resolves.toBe(
      DOCUMENTS_PATH
    );
    await expect(pickStartFolder("/AppData", isFolder)).resolves.toBe(
      DOCUMENTS_PATH
    );
    await expect(
      pickStartFolder(undefined, (path) => Promise.resolve(path === HOME))
    ).resolves.toBe(HOME);
    await expect(
      pickStartFolder(undefined, () => Promise.resolve(false))
    ).resolves.toBe("/");
  });

  it("offers the three shortcuts and default titles", () => {
    expect(PICKER_SHORTCUTS.map(({ path }) => path)).toStrictEqual([
      DESKTOP_PATH,
      DOCUMENTS_PATH,
      PICUTRES_PATH,
    ]);
    expect(DEFAULT_TITLES).toStrictEqual({
      folder: "Choose a folder",
      open: "Open",
      save: "Save As",
    });
  });
});

describe("canChooseFolder", () => {
  it.each([
    ["/Users/Public/Videos", true],
    ["/Users/Public/Videos/Trips", true],
    ["/Users/Public", false],
    ["/Users/Public/Start Menu", false],
    ["/AppData/demo-app", false],
    ["/Users/Public/Documents/disk", false],
    ["/Users/Public/Documents/disk/sub", false],
  ])("%p -> %p", (folder, expected) => {
    expect(
      canChooseFolder(folder, { "/Users/Public/Documents/disk": {} })
    ).toBe(expected);
  });
});

describe("checkSaveName", () => {
  it("places a clean name in the folder and adds the first type", () => {
    expect(checkSaveName(" drawing ", DOCUMENTS_PATH, [".png"])).toStrictEqual({
      name: "drawing.png",
      ok: true,
      path: `${DOCUMENTS_PATH}/drawing.png`,
    });
    expect(checkSaveName("notes.txt", DOCUMENTS_PATH, [])).toStrictEqual({
      name: "notes.txt",
      ok: true,
      path: `${DOCUMENTS_PATH}/notes.txt`,
    });
  });

  it.each([
    "",
    "   ",
    "../escape.txt",
    "sub/dir.txt",
    String.raw`back\slash.txt`,
    ".hidden",
    "shortcut.url",
    "settings.ini",
    "con",
    "name?.txt",
    "trailing.",
  ])("refuses %p", (typed) => {
    expect(checkSaveName(typed, DOCUMENTS_PATH, []).ok).toBe(false);
  });

  it("refuses names that would land on OS state", () => {
    expect(checkSaveName("session.json", "/", []).ok).toBe(false);
    expect(checkSaveName("Paint.url", "/Users/Public/Start Menu", []).ok).toBe(
      false
    );
    expect(checkSaveName("x.txt", "/Users/Public/Start Menu", []).ok).toBe(
      false
    );
  });
});

describe("checkFolderName", () => {
  it("places a plain name in the folder", () => {
    expect(checkFolderName(" Trips ", DOCUMENTS_PATH)).toStrictEqual({
      name: "Trips",
      ok: true,
      path: `${DOCUMENTS_PATH}/Trips`,
    });
  });

  it.each([
    "",
    "   ",
    "../up",
    "sub/dir",
    String.raw`back\slash`,
    ".hidden",
    "con",
    "name?",
    "trailing.",
    "Films.zip",
    "disk.iso",
  ])("refuses %p", (typed) => {
    expect(checkFolderName(typed, DOCUMENTS_PATH).ok).toBe(false);
  });

  it("says why, in plain words", () => {
    expect([
      checkFolderName("a/b", DOCUMENTS_PATH),
      checkFolderName("Films.zip", DOCUMENTS_PATH),
      checkFolderName("name?", DOCUMENTS_PATH),
      checkFolderName("Paint", "/Users/Public/Start Menu"),
    ]).toStrictEqual([
      { ok: false, reason: "A folder name cannot contain slashes." },
      { ok: false, reason: "A folder cannot be named like an archive (.zip)." },
      { ok: false, reason: "That name cannot be used for a folder." },
      { ok: false, reason: "That name cannot be used here." },
    ]);
  });
});

describe("parentFolder", () => {
  it("goes up one level and stays at the root", () => {
    expect(parentFolder("/Users/Public/Documents")).toBe("/Users/Public");
    expect(parentFolder("/Users/Public/Documents/")).toBe("/Users/Public");
    expect(parentFolder("/")).toBe("/");
  });
});

describe("droppedPaths", () => {
  it("reads the OS drag payload and keeps absolute paths once", () => {
    expect(
      droppedPaths(
        JSON.stringify([
          "/Users/Public/Desktop/a.txt",
          "/Users/Public/Desktop/a.txt",
          "relative.txt",
          5,
          "/Users/Public/Desktop/b.txt",
        ])
      )
    ).toStrictEqual([
      "/Users/Public/Desktop/a.txt",
      "/Users/Public/Desktop/b.txt",
    ]);
    expect(droppedPaths("not json")).toStrictEqual([]);
    expect(droppedPaths(JSON.stringify({ path: "/a" }))).toStrictEqual([]);
    expect(
      droppedPaths(
        JSON.stringify(
          Array.from({ length: 50 }, (_item, index) => `/Desktop/${index}`)
        )
      )
    ).toHaveLength(DROP_MAX_FILES);
  });
});

const transfer = (types: string[]): DataTransfer =>
  ({ types }) as unknown as DataTransfer;
// eslint-disable-next-line unicorn/no-null
const NO_TRANSFER = null;

describe("carriesFiles", () => {
  it("is true for outside files and OS entries, not for text", () => {
    expect(carriesFiles(transfer(["Files"]))).toBe(true);
    expect(carriesFiles(transfer(["application/json"]))).toBe(true);
    expect(carriesFiles(transfer(["text/plain"]))).toBe(false);
    expect(carriesFiles(NO_TRANSFER)).toBe(false);
  });
});

describe("installedAppsFor", () => {
  it("lists the installed apps the extension map names, and only those", () => {
    extensions[".demo"] = { process: ["Photos", "app-demo", "app-other"] };

    expect(installedAppsFor(".demo")).toStrictEqual(["app-demo", "app-other"]);
    expect(installedAppsFor(".pdf")).toStrictEqual([]);
    expect(installedAppsFor("")).toStrictEqual([]);
    delete extensions[".demo"];
  });

  it("lists the packs the OS itself names for a type", () => {
    expect(installedAppsFor(".png")).toStrictEqual(["app-paint"]);
  });
});
