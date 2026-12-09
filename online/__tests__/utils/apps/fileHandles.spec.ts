import {
  APP_DATA_ROOT,
  appDataFolder,
  createFileHandleTable,
  createHandleId,
  isAppDataPath,
  isFileHandle,
  isProtectedPath,
  isUnderFolder,
  MAX_HANDLES,
} from "utils/apps/fileHandles";

describe("createHandleId", () => {
  it("makes 32 hex characters that differ each time", () => {
    const first = createHandleId();
    const second = createHandleId();

    expect(isFileHandle(first)).toBe(true);
    expect(isFileHandle(second)).toBe(true);
    expect(first).not.toBe(second);
  });
});

describe("isFileHandle", () => {
  it.each([
    ["0123456789abcdef0123456789abcdef", true],
    ["0123456789ABCDEF0123456789abcdef", false],
    ["0123456789abcdef0123456789abcde", false],
    ["/Users/Public/Documents/a.txt", false],
    [42, false],
    [undefined, false],
  ])("judges %p as %p", (value, expected) => {
    expect(isFileHandle(value)).toBe(expected);
  });
});

describe("isAppDataPath", () => {
  it.each([
    "/AppData",
    "/AppData/paint/notes.txt",
    "/Users/Public/AppData",
    "/Users/Public/AppData/Ant/index.sqlite",
    "//Users/Public/AppData/Ant/",
    "/Users/Public/Documents/../AppData/Ant/index.sqlite",
  ])("holds %s to be the OS's own, never uploaded", (path) => {
    expect(isAppDataPath(path)).toBe(true);
  });

  it.each([
    "/AppDataX/y",
    "/Users/Public/AppDataX/index.sqlite",
    "/Users/Public/Documents/AppData/notes.txt",
    "Users/Public/AppData/Ant/index.sqlite",
    "",
  ])("leaves %s to the user", (path) => {
    expect(isAppDataPath(path)).toBe(false);
  });

  it("takes nothing but text", () => {
    expect(isAppDataPath(undefined)).toBe(false);
    expect(isAppDataPath(42)).toBe(false);
  });
});

describe("isProtectedPath", () => {
  it.each([
    "/session.json",
    "/.deletedFiles.log",
    "/.grants.json",
    "/Users/Public/Start Menu",
    "/Users/Public/Start Menu/Paint.url",
    "/AppData",
    "/AppData/paint/notes.txt",
    "/Users/Public/AppData",
    "/Users/Public/AppData/Ant/index.sqlite",
    "/Users/Public/desktop.ini",
    "/Users/Public/Documents/Autonomi sync.json",
    "/Users/Public/Documents/Autonomi sync.json.bad",
    "/Users/Public/Documents/Autonomi sync.json.3.bad",
    "/Users/Public/Documents//Autonomi sync.json",
    "/Users/Public/Documents/Autonomi uploads.json",
    "/Users/Public/Documents/Autonomi uploads.json.bad",
    "//session.json",
    "/Users/Public/Start Menu/",
    "",
    "relative.txt",
  ])("protects %s", (path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it.each([
    "/",
    "/Users",
    "/Users/Public/Documents/notes.txt",
    "/Users/Public/.hidden-but-not-root",
    "/Users/Public/Start Menu Backup/x.txt",
    "/Users/Public/Documents/Autonomi uploads.md",
    "/Users/Public/Documents/Autonomi sync.json.txt",
    "/Users/Public/Desktop/Autonomi sync.json",
    "/AppDataX/y",
    "/System/Icons/folder.webp",
  ])("allows %s", (path) => {
    expect(isProtectedPath(path)).toBe(false);
  });

  it("refuses values that are not text", () => {
    expect(isProtectedPath(undefined)).toBe(true);
    expect(isProtectedPath({})).toBe(true);
  });
});

describe("appDataFolder", () => {
  it("builds the folder for a plain id", () => {
    expect(appDataFolder("paint")).toBe(`${APP_DATA_ROOT}/paint`);
    expect(appDataFolder("my.app-2")).toBe(`${APP_DATA_ROOT}/my.app-2`);
  });

  it.each(["..", "Paint", "a/b", ""])("has none for %p", (identity) => {
    expect(appDataFolder(identity)).toBeUndefined();
  });
});

describe("isUnderFolder", () => {
  it("needs a path strictly inside the folder", () => {
    expect(isUnderFolder("/AppData/paint/a.txt", "/AppData/paint")).toBe(true);
    expect(isUnderFolder("/AppData/paint", "/AppData/paint")).toBe(false);
    expect(isUnderFolder("/AppData/paint/", "/AppData/paint")).toBe(false);
    expect(isUnderFolder("/AppData/painter/a", "/AppData/paint")).toBe(false);
  });
});

describe("createFileHandleTable", () => {
  it("hands out opaque ids and resolves them to copies of the entry", () => {
    const table = createFileHandleTable("paint");
    const handle = table.create("/Users/Public/Pictures/a.png", {
      writable: false,
    });
    const entry = table.resolve(handle);

    expect(isFileHandle(handle)).toBe(true);
    expect(entry).toStrictEqual({
      path: "/Users/Public/Pictures/a.png",
      writable: false,
    });
    expect(table.size).toBe(1);

    (entry as { writable: boolean }).writable = true;
    expect(table.resolve(handle)?.writable).toBe(false);
  });

  it("never resolves a path, a foreign id or a revoked handle", () => {
    const table = createFileHandleTable("paint");
    const handle = table.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    expect(table.resolve("/Users/Public/Documents/a.txt")).toBeUndefined();
    expect(table.resolve(createHandleId())).toBeUndefined();
    expect(table.resolve(undefined)).toBeUndefined();
    table.revoke(handle);
    expect(table.resolve(handle)).toBeUndefined();
    expect(table.size).toBe(0);
  });

  it("can make a read-only handle writable, and forgets everything on revokeAll", () => {
    const table = createFileHandleTable("paint");
    const first = table.create("/Users/Public/Documents/a.txt", {
      writable: false,
    });
    const second = table.create("/Users/Public/Documents/b.txt", {
      writable: false,
    });

    table.grantWrite(first);
    table.grantWrite("not-a-handle");
    expect(table.resolve(first)?.writable).toBe(true);
    expect(table.resolve(second)?.writable).toBe(false);
    table.revokeAll();
    expect(table.size).toBe(0);
    expect(table.resolve(first)).toBeUndefined();
  });

  it("gives the same path a new handle each time", () => {
    const table = createFileHandleTable("paint");
    const first = table.create("/Users/Public/Documents/a.txt", {
      writable: false,
    });
    const second = table.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    expect(first).not.toBe(second);
    expect(table.resolve(first)?.writable).toBe(false);
    expect(table.resolve(second)?.writable).toBe(true);
  });

  it("refuses a relative path", () => {
    const table = createFileHandleTable("paint");

    expect(() => table.create("relative.txt", { writable: true })).toThrow(
      "absolute path"
    );
  });

  it.each([
    "/session.json",
    "/Users/Public/Start Menu/Paint.url",
    "/AppData/other/x.bin",
    "/AppData/paint",
  ])("refuses the protected path %s", (path) => {
    const table = createFileHandleTable("paint");

    expect(() => table.create(path, { writable: true })).toThrow(
      "cannot be handed"
    );
    expect(table.size).toBe(0);
  });

  it("allows the app's own data folder", () => {
    const table = createFileHandleTable("paint");
    const options = { writable: true };

    expect(
      table.resolve(table.create("/AppData/paint/x.bin", options))?.path
    ).toBe("/AppData/paint/x.bin");
    expect(table.size).toBe(1);
  });

  it("has no own folder without an identity", () => {
    const table = createFileHandleTable();

    expect(() =>
      table.create("/AppData/paint/x.bin", { writable: true })
    ).toThrow("cannot be handed");
  });

  it("normalises the path it keeps", () => {
    const table = createFileHandleTable("paint");
    const handle = table.create("/Users//Public/Documents/../a.txt/", {
      writable: false,
    });

    expect(table.resolve(handle)?.path).toBe("/Users/Public/a.txt");
  });

  it("drops the oldest handles past the cap", () => {
    const table = createFileHandleTable("paint");
    const first = table.create("/Users/Public/Documents/0.txt", {
      writable: false,
    });

    for (let index = 1; index <= MAX_HANDLES; index += 1) {
      table.create(`/Users/Public/Documents/${index}.txt`, {
        writable: false,
      });
    }

    expect(table.size).toBe(MAX_HANDLES);
    expect(table.resolve(first)).toBeUndefined();
  });
});
