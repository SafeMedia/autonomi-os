import { type CatalogApp, parseAppCatalog } from "utils/apps/appCatalog";
import {
  addImportedCatalog,
  type CatalogOrigin,
  fitsKept,
  FULL_TEXT,
  IMPORTED_CATALOGS_EVENT,
  IMPORTED_CATALOGS_KEY,
  importedCatalogs,
  MAX_IMPORTED_CATALOGS,
  MAX_KEPT_BYTES,
  NO_ROOM_TEXT,
  removeImportedCatalog,
  subscribeImportedCatalogs,
  TOO_LARGE_TO_KEEP_TEXT,
  TOO_MUCH_TEXT,
} from "utils/apps/importedCatalogs";


const ADDRESS = "c".repeat(64);
const PATH = "/Users/Public/Documents/Catalogs/Apps.json";
const KEY = Buffer.alloc(32, 2).toString("base64url");
const ICON = "data:image/png;base64,iVBORw0KGgo=";
const NOW = Date.UTC(2026, 10, 14);
const ORIGINS: [string, CatalogOrigin][] = [
  ["an Autonomi address", { address: ADDRESS }],
  ["a file of the Catalog Crafter's folder", { path: PATH }],
];

const catalogOf = (
  title: string,
  ids: string[],
  fields: Record<string, unknown> = {}
): { apps: CatalogApp[]; skipped: number; title: string } => {
  const parsed = parseAppCatalog(
    JSON.stringify({
      apps: ids.map((appId, index) => ({
        appId,
        id: `a-${index}`,
        source: { address: String(index).repeat(64).slice(0, 64) },
        title: `App ${appId}`,
        version: "1.0.0",
        ...fields,
      })),
      kind: "apps",
      title,
      version: 1,
    })
  );

  if ("problem" in parsed) throw new Error(parsed.problem);

  return parsed;
};

const idsOf = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `app-${index}`);

const stored = (): unknown =>
  JSON.parse(window.localStorage.getItem(IMPORTED_CATALOGS_KEY) ?? "[]");

const keptLength = (): number =>
  window.localStorage.getItem(IMPORTED_CATALOGS_KEY)?.length ?? 0;

const longerBy = (
  catalog: ReturnType<typeof catalogOf>,
  more: number
): ReturnType<typeof catalogOf> => ({
  ...catalog,
  apps: catalog.apps.map((app, index) =>
    index === 0
      ? { ...app, description: `${app.description ?? ""}${"d".repeat(more)}` }
      : app
  ),
});

const roomLeftBy = (
  catalog: ReturnType<typeof catalogOf>,
  origin: CatalogOrigin,
  now: number
): number => {
  window.localStorage.clear();
  addImportedCatalog(catalog, origin, now);

  const room = MAX_KEPT_BYTES - keptLength();

  window.localStorage.clear();

  return room;
};

const justTooLargeFrom = (
  origin: CatalogOrigin
): ReturnType<typeof catalogOf> => {
  const catalog = catalogOf("Boundary", ["one", "two"], { description: "d" });

  return longerBy(catalog, roomLeftBy(catalog, origin, NOW) + 1);
};

describe("the app catalogs kept", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps a catalog with its apps and where it came from, in the order added", () => {
    addImportedCatalog(catalogOf("First", ["one"]), { address: ADDRESS }, 1);
    addImportedCatalog(
      catalogOf("Second", ["two", "three"]),
      { path: PATH },
      2
    );

    expect(
      importedCatalogs().map(({ apps, key, title }) => [
        title,
        key,
        apps.map(({ id }) => id),
      ])
    ).toStrictEqual([
      ["First", `address:${ADDRESS}`, ["one"]],
      ["Second", `path:${PATH}`, ["two", "three"]],
    ]);
  });

  it("reads back every field it keeps of an app", () => {
    const catalog = catalogOf("Full", ["full"], {
      description: "Line one\nline two",
      icon: ICON,
      permissions: [{ key: "storage", reason: "Keeps your notes." }],
      publicKey: KEY,
      publisher: "Jane",
      sha256: "b".repeat(64),
      size: 1234,
    });

    addImportedCatalog(catalog, { address: ADDRESS });

    expect(catalog.apps).toStrictEqual([
      expect.objectContaining({
        description: "Line one\nline two",
        icon: ICON,
        manifest: expect.objectContaining({
          permissions: [{ key: "storage", reason: "Keeps your notes." }],
        }) as unknown,
        publicKey: KEY,
        sha256: "b".repeat(64),
        size: 1234,
      }),
    ]);
    expect(importedCatalogs()[0].apps).toStrictEqual(catalog.apps);
  });

  it("replaces the copy of a catalog added again from the same place", () => {
    addImportedCatalog(catalogOf("Old", ["one"]), { address: ADDRESS });

    expect(
      addImportedCatalog(catalogOf("New", ["one", "two"]), { address: ADDRESS })
    ).toMatchObject({ replaced: true });
    expect(importedCatalogs().map(({ title }) => title)).toStrictEqual(["New"]);
  });

  it("keeps a catalog added again in its place, and when it was first added", () => {
    addImportedCatalog(catalogOf("First", ["one"]), { address: ADDRESS }, 1);
    addImportedCatalog(catalogOf("Second", ["two"]), { path: PATH }, 2);

    expect(
      addImportedCatalog(
        catalogOf("First again", ["one", "three"]),
        { address: ADDRESS },
        3
      )
    ).toMatchObject({ replaced: true });
    expect(
      importedCatalogs().map(({ addedAt, title }) => [title, addedAt])
    ).toStrictEqual([
      ["First again", 1],
      ["Second", 2],
    ]);
  });

  it(`keeps at most ${MAX_IMPORTED_CATALOGS}, and forgets one removed`, () => {
    for (let index = 0; index < MAX_IMPORTED_CATALOGS; index += 1) {
      addImportedCatalog(catalogOf(`C${index}`, ["one"]), {
        path: `/c${index}.json`,
      });
    }

    expect(
      addImportedCatalog(catalogOf("One more", ["one"]), { path: "/more.json" })
    ).toStrictEqual({ problem: FULL_TEXT });

    removeImportedCatalog("path:/c0.json");

    expect(importedCatalogs()).toHaveLength(MAX_IMPORTED_CATALOGS - 1);
  });

  it("keeps a catalog too large for its room without its apps' icons, and says so", () => {
    const icon = `data:image/png;base64,${"A".repeat(60 * 1024)}`;

    expect(
      addImportedCatalog(catalogOf("Pictures", idsOf(20), { icon }), {
        address: ADDRESS,
      })
    ).toMatchObject({ replaced: false, withoutIcons: true });
    expect(importedCatalogs()[0].apps).toHaveLength(20);
    expect(
      importedCatalogs()[0].apps.filter((app) => "icon" in app)
    ).toStrictEqual([]);
    expect(
      window.localStorage.getItem(IMPORTED_CATALOGS_KEY)?.length
    ).toBeLessThanOrEqual(MAX_KEPT_BYTES);
  });

  it("refuses a catalog that does not fit even without its apps' icons, and keeps the others", () => {
    const description = "d".repeat(1000);

    addImportedCatalog(catalogOf("First", idsOf(500), { description }), {
      address: ADDRESS,
    });

    expect(
      addImportedCatalog(
        catalogOf("Second", idsOf(500), { description, icon: ICON }),
        { path: PATH }
      )
    ).toStrictEqual({ problem: TOO_MUCH_TEXT });
    expect(importedCatalogs().map(({ title }) => title)).toStrictEqual([
      "First",
    ]);
  });

  it("checks what it reads back: an app changed in storage to one that does not pass is left out", () => {
    addImportedCatalog(catalogOf("Kept", ["good", "fine"]), {
      address: ADDRESS,
    });

    const kept = stored() as { apps: { autonomi: string }[] }[];

    kept[0].apps[1].autonomi = "not an address";
    window.localStorage.setItem(IMPORTED_CATALOGS_KEY, JSON.stringify(kept));

    expect(importedCatalogs()[0].apps.map(({ id }) => id)).toStrictEqual([
      "good",
    ]);
  });

  it("drops from storage a catalog that no longer reads, so that it takes no room unlisted", () => {
    addImportedCatalog(catalogOf("Kept", ["good"]), { address: ADDRESS });

    const kept = stored() as unknown[];

    window.localStorage.setItem(
      IMPORTED_CATALOGS_KEY,
      JSON.stringify([
        ...kept,
        {
          addedAt: 2,
          apps: [{ autonomi: "not an address", id: "broken" }],
          origin: { path: PATH },
          skipped: 0,
          title: "Broken",
        },
      ])
    );

    expect(importedCatalogs().map(({ title }) => title)).toStrictEqual([
      "Kept",
    ]);
    expect(stored()).toStrictEqual(kept);
  });

  it("says so when the storage has no room, and tells listeners of each change", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeImportedCatalogs(listener);

    addImportedCatalog(catalogOf("Fits", ["one"]), { address: ADDRESS });

    const heard = listener.mock.calls.length;
    const setItem = jest
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
    let result: ReturnType<typeof addImportedCatalog> | undefined;

    try {
      result = addImportedCatalog(catalogOf("Too big", ["two"]), {
        path: "/big.json",
      });
    } finally {
      setItem.mockRestore();
    }

    unsubscribe();
    window.dispatchEvent(new Event(IMPORTED_CATALOGS_EVENT));

    expect(result).toStrictEqual({ problem: NO_ROOM_TEXT });
    expect([heard, listener.mock.calls.length]).toStrictEqual([1, 1]);
    expect(importedCatalogs().map(({ title }) => title)).toStrictEqual([
      "Fits",
    ]);
  });
});

describe("the room the catalogs kept take", () => {
  beforeEach(() => window.localStorage.clear());

  it("refuses a catalog too large to keep on its own even without its apps' icons, alone or beside others, and changes nothing kept", () => {
    const tooLarge = catalogOf("Too large", idsOf(500), {
      description: '"'.repeat(1000),
      icon: ICON,
    });

    expect(addImportedCatalog(tooLarge, { address: ADDRESS })).toStrictEqual({
      problem: TOO_LARGE_TO_KEEP_TEXT,
    });
    expect(window.localStorage.getItem(IMPORTED_CATALOGS_KEY)).toBeNull();

    addImportedCatalog(catalogOf("Kept", ["one"]), { path: PATH });

    const kept = stored();

    expect(addImportedCatalog(tooLarge, { address: ADDRESS })).toStrictEqual({
      problem: TOO_LARGE_TO_KEEP_TEXT,
    });
    expect(stored()).toStrictEqual(kept);
  });

  it("keeps a catalog that fits on its own but not beside the others without its apps' icons, when that makes it fit, and leaves the others' icons", () => {
    addImportedCatalog(
      catalogOf("First", idsOf(500), {
        description: "d".repeat(1000),
        icon: ICON,
      }),
      { address: ADDRESS },
      1
    );

    expect(
      addImportedCatalog(
        catalogOf("Pictures", idsOf(10), {
          icon: `data:image/png;base64,${"A".repeat(60 * 1024)}`,
        }),
        { path: PATH },
        2
      )
    ).toMatchObject({ replaced: false, withoutIcons: true });
    expect(
      importedCatalogs().map(({ apps, title }) => [
        title,
        apps.filter((app) => "icon" in app).length,
      ])
    ).toStrictEqual([
      ["First", 500],
      ["Pictures", 0],
    ]);
  });

  it("refuses a catalog that fits on its own but not beside the others even without its apps' icons, and changes nothing kept", () => {
    addImportedCatalog(
      catalogOf("First", idsOf(500), {
        description: "d".repeat(1000),
        icon: ICON,
      }),
      { address: ADDRESS },
      1
    );

    const kept = stored();

    expect(
      addImportedCatalog(
        catalogOf("Second", idsOf(500), { description: "d".repeat(1000) }),
        { path: PATH },
        2
      )
    ).toStrictEqual({ problem: TOO_MUCH_TEXT });
    expect(stored()).toStrictEqual(kept);
  });

  it("keeps a catalog that takes all the room: with its apps' icons when they fit in it, else without them", () => {
    const pictured = catalogOf("Boundary", ["one", "two"], {
      description: "d",
      icon: ICON,
    });
    const plain = catalogOf("Boundary", ["one", "two"], { description: "d" });
    const fullWithIcons = longerBy(
      pictured,
      roomLeftBy(pictured, { address: ADDRESS }, NOW)
    );
    const fullWithoutIcons = longerBy(
      pictured,
      roomLeftBy(plain, { address: ADDRESS }, NOW)
    );

    expect(
      addImportedCatalog(fullWithIcons, { address: ADDRESS }, NOW)
    ).toMatchObject({ withoutIcons: false });
    expect(keptLength()).toBe(MAX_KEPT_BYTES);

    window.localStorage.clear();

    expect(
      addImportedCatalog(fullWithoutIcons, { address: ADDRESS }, NOW)
    ).toMatchObject({ withoutIcons: true });
    expect(keptLength()).toBe(MAX_KEPT_BYTES);
  });

  it.each(ORIGINS)(
    "says a catalog added from %s is too large to keep, not too much beside others, when it does not fit on its own and no other is kept",
    (_, origin) => {
      expect(
        addImportedCatalog(justTooLargeFrom(origin), origin, NOW)
      ).toStrictEqual({ problem: TOO_LARGE_TO_KEEP_TEXT });
    }
  );
});

describe("fitsKept, whether a catalog fits on its own", () => {
  beforeEach(() => window.localStorage.clear());

  it("is true when its kept form without its apps' icons takes all the room, false when it takes a character more", () => {
    const catalog = catalogOf("Boundary", ["one", "two"], { description: "d" });
    const room = roomLeftBy(
      catalog,
      { address: ADDRESS },
      Number.MAX_SAFE_INTEGER
    );

    expect(fitsKept(longerBy(catalog, room))).toBe(true);
    expect(fitsKept(longerBy(catalog, room + 1))).toBe(false);
    expect(
      fitsKept(
        longerBy(
          catalogOf("Boundary", ["one", "two"], {
            description: "d",
            icon: ICON,
          }),
          room
        )
      )
    ).toBe(true);
  });

  it.each(ORIGINS)(
    "is false for a catalog the App Store could not keep on its own, added from %s",
    (_, origin) => {
      const tooLarge = justTooLargeFrom(origin);

      expect(addImportedCatalog(tooLarge, origin, NOW)).toHaveProperty(
        "problem"
      );
      expect(fitsKept(tooLarge)).toBe(false);
    }
  );
});

describe("fitsKept, given the file a catalog is saved as", () => {
  beforeEach(() => window.localStorage.clear());

  it("counts the file's path when it takes more room than an address, as the catalog may be added from it", () => {
    const path = `/Users/Public/Documents/Catalogs/${"Long name ".repeat(12)}.json`;
    const catalog = catalogOf("Boundary", ["one", "two"], { description: "d" });
    const room = roomLeftBy(catalog, { path }, Number.MAX_SAFE_INTEGER);

    expect(fitsKept(longerBy(catalog, room), path)).toBe(true);
    expect(fitsKept(longerBy(catalog, room + 1), path)).toBe(false);
    expect(fitsKept(longerBy(catalog, room + 1))).toBe(true);
  });
});

describe("the listeners of the catalogs kept", () => {
  it("hear of another tab's change to the catalogs and of its clear() of the whole storage, not of a change to another key", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeImportedCatalogs(listener);
    const heard = [
      IMPORTED_CATALOGS_KEY,
      undefined,
      "autonomi-os-settings",
    ].map((key) => {
      window.dispatchEvent(new StorageEvent("storage", { key }));

      return listener.mock.calls.length;
    });

    unsubscribe();

    expect(heard).toStrictEqual([1, 2, 2]);
  });

  it("hear of this tab's changes, and of none from this tab or another once unsubscribed", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeImportedCatalogs(listener);

    window.dispatchEvent(new Event(IMPORTED_CATALOGS_EVENT));

    const heard = listener.mock.calls.length;

    unsubscribe();
    window.dispatchEvent(new Event(IMPORTED_CATALOGS_EVENT));
    window.dispatchEvent(
      new StorageEvent("storage", { key: IMPORTED_CATALOGS_KEY })
    );
    window.dispatchEvent(new StorageEvent("storage", { key: undefined }));

    expect([heard, listener.mock.calls.length]).toStrictEqual([1, 1]);
  });
});
