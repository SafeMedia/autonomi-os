import {
  createFolderHandleTable,
  FOLDER_PATH_MAX_SEGMENTS,
  isGrantableFolder,
  isMountedPath,
  isOffLimits,
  MAX_FOLDER_GRANTS,
  pathInFolder,
  relativeToFolder,
  toFolderGrants,
} from "utils/apps/folderGrants";


const VIDEOS = "/Users/Public/Videos";

describe("isGrantableFolder", () => {
  it.each([
    [VIDEOS, true],
    ["/Users/Public/Documents/Projects", true],
    ["/Users/Public/Videos/Trips 2026", true],
    ["/Users/Public", false],
    ["/Users", false],
    ["/", false],
    ["/AppData/demo-app", false],
    ["/System", false],
    ["/System/Icons/Cache", false],
    ["/Users/Public/Start Menu", false],
    ["/Users/Public/Start Menu/Programs", false],
    ["/Users/Public/Icons/Cache", false],
    ["/Users/Public/Videos/.autotube", false],
    ["/Users/Public/Videos/", false],
    ["/Users/Public/Videos/../Music", false],
    ["/Users/Public//Videos", false],
    ["Users/Public/Videos", false],
    ["/Users/Public/Videos/photos.zip", false],
    ["/Users/Public/Desktop/Home.url", false],
    [`/Users/Public/${"x/".repeat(600)}x`, false],
    [42, false],
  ])("%p -> %p", (folder, expected) => {
    expect(isGrantableFolder(folder)).toBe(expected);
  });
});

describe("pathInFolder", () => {
  it("joins plain names inside the folder, and gives the folder for no path", () => {
    expect(pathInFolder(VIDEOS, "Trips/beach.mp4")).toBe(
      `${VIDEOS}/Trips/beach.mp4`
    );
    expect(pathInFolder(VIDEOS, "")).toBe(VIDEOS);
    expect(pathInFolder(VIDEOS, undefined)).toBe(VIDEOS);
  });

  it.each([
    [".."],
    ["../Music"],
    ["Trips/../.."],
    ["/Users/Public/Music"],
    ["./a.mp4"],
    ["a//b.mp4"],
    ["Trips/"],
    [".autotube/state.json"],
    ["desktop.ini"],
    ["Home.url"],
    ["link.lnk"],
    ["con"],
    [String.raw`a\b.mp4`],
    ["\u202Eclip.mp4"],
    ["clip.mp4 "],
    [Array.from({ length: FOLDER_PATH_MAX_SEGMENTS + 1 }, () => "a").join("/")],
    ["x".repeat(1025)],
    [7],
  ])("refuses %p", (relative) => {
    expect(pathInFolder(VIDEOS, relative)).toBeUndefined();
  });

  it("keeps the OS's records out of a granted Documents", () => {
    const documents = "/Users/Public/Documents";

    expect(pathInFolder(documents, "Autonomi sync.json")).toBeUndefined();
    expect(
      pathInFolder(documents, "Autonomi uploads.json.2.bad")
    ).toBeUndefined();
    expect(pathInFolder(documents, "Autonomi uploads.md")).toBeUndefined();
    expect(pathInFolder(documents, "My notes.md")).toBe(
      `${documents}/My notes.md`
    );
  });

  it("turns a path back into one relative to its folder", () => {
    expect(relativeToFolder(VIDEOS, `${VIDEOS}/Trips/a.mp4`)).toBe(
      "Trips/a.mp4"
    );
    expect(relativeToFolder(VIDEOS, VIDEOS)).toBe("");
  });
});

describe("isOffLimits", () => {
  it.each([
    ["/Users/Public/Documents/Autonomi sync.json", true],
    ["/Users/Public/Documents/Autonomi uploads.md", true],
    ["/Users/Public/Documents/Autonomi uploads.md.bad", true],
    ["/Users/Public/Start Menu/Paint.url", true],
    ["/Users/Public/Icons/Cache/x.png", true],
    ["/Users/Public/Videos/desktop.ini", true],
    ["/Users/Public/Documents/notes.md", false],
    ["/Users/Public/Snapshots", true],
    ["/Users/Public/Snapshots/webampSkinData.json", true],
    ["/Users/Public/Snapshots/dos/save.bin", true],
    ["/Users/Public/Pictures/slideshow.json", true],
    ["/Users/Public/Pictures/prompts.json", true],
    ["/Users/Public/Pictures/holiday.jpg", false],
  ])("%p -> %p", (path, expected) => {
    expect(isOffLimits(path)).toBe(expected);
  });

  it("gives no app Snapshots, or a folder in it, while Pictures may be given", () => {
    expect(
      [
        "/Users/Public/Snapshots",
        "/Users/Public/Snapshots/dos",
        "/Users/Public/Pictures",
      ].map((folder) => isGrantableFolder(folder))
    ).toStrictEqual([false, false, true]);
    expect(
      pathInFolder("/Users/Public/Pictures", "slideshow.json")
    ).toBeUndefined();
  });
});

describe("isMountedPath", () => {
  const mounts = { "/": {}, [`${VIDEOS}/archive.zip`]: {} };

  it.each([
    [`${VIDEOS}/archive.zip`, true],
    [`${VIDEOS}/archive.zip/inner.txt`, true],
    [`${VIDEOS}/other.zip/inner.txt`, true],
    [`${VIDEOS}/other.zip`, false],
    [`${VIDEOS}/clip.mp4`, false],
    [VIDEOS, false],
  ])("%p -> %p", (path, expected) => {
    expect(isMountedPath(path, mounts)).toBe(expected);
  });

  it("counts a folder of the computer mapped in, and what is under it", () => {
    const mapped = { [`${VIDEOS}/Disk`]: {} };

    expect(isMountedPath(`${VIDEOS}/Disk/film.mp4`, mapped)).toBe(true);
    expect(isMountedPath(VIDEOS, mapped)).toBe(false);
  });
});

describe("toFolderGrants", () => {
  it("keeps grants that may be granted, each folder once, four at most", () => {
    expect(
      toFolderGrants([
        { at: 1, folder: VIDEOS },
        { at: 2, folder: VIDEOS },
        { at: 3, folder: "/AppData/x" },
        { at: -1, folder: "/Users/Public/Music" },
        { at: 4, folder: "/Users/Public/Music" },
        { folder: "/Users/Public/Pictures" },
        "/Users/Public/Desktop",
        { at: 5, folder: "/Users/Public/Desktop" },
        { at: 6, folder: "/Users/Public/Documents" },
        { at: 7, folder: "/Users/Public/Downloads" },
      ])
    ).toStrictEqual([
      { at: 1, folder: VIDEOS },
      { at: 4, folder: "/Users/Public/Music" },
      { at: 5, folder: "/Users/Public/Desktop" },
      { at: 6, folder: "/Users/Public/Documents" },
    ]);
    expect(MAX_FOLDER_GRANTS).toBe(4);
  });

  it("finds none in what is not a list", () => {
    expect(toFolderGrants({ folder: VIDEOS })).toStrictEqual([]);
    expect(toFolderGrants(undefined)).toStrictEqual([]);
  });
});

describe("createFolderHandleTable", () => {
  it("gives a folder one opaque handle, and resolves only its own", () => {
    const table = createFolderHandleTable();
    const handle = table.handleFor(VIDEOS);

    expect(handle).toMatch(/^[0-9a-f]{32}$/);
    expect(table.handleFor(VIDEOS)).toBe(handle);
    expect(table.resolve(handle)).toBe(VIDEOS);
    expect(table.resolve(VIDEOS)).toBeUndefined();
  });

  it("forgets the handles of folders no longer granted, and all on close", () => {
    const table = createFolderHandleTable();
    const videos = table.handleFor(VIDEOS);
    const music = table.handleFor("/Users/Public/Music");

    table.keepOnly(["/Users/Public/Music"]);

    expect(table.resolve(videos)).toBeUndefined();
    expect(table.resolve(music)).toBe("/Users/Public/Music");

    table.revokeAll();

    expect(table.resolve(music)).toBeUndefined();
  });
});
