import { parseCatalogText } from "components/apps/CatalogCrafter/kinds";
import type * as FileSync from "utils/apps/fileSync";
import type * as FileSyncState from "utils/apps/fileSyncState";
import {
  acceptChanges,
  checkFollowedCatalog,
  checkFollowedCatalogs,
  followAgain,
  followCatalog,
  followedCatalogAt,
  type FollowedStorage,
  type FollowerIo,
  moveFollowedCatalog,
  olderVersions,
  removeFollowedCatalog,
  resetFollowedCatalogs,
  resolveChangedHere,
  stayOnVersion,
} from "utils/apps/followedCatalogs";
import type * as ListPointer from "utils/apps/listPointer";
import type * as Connections from "utils/connections";


const POINTER = "f".repeat(64);
const PATH = "/Users/Public/Documents/Catalogs/Open library.json";
const DAY = 24 * 60 * 60 * 1000;

const mockRecordUploaded = jest.fn(() => Promise.resolve(true));
const mockRemoveSyncRecord = jest.fn(() => Promise.resolve(true));
let mockAllowed: boolean;

jest.mock<Partial<typeof FileSync>>("utils/apps/fileSync", () => ({
  recordUploaded: (record) =>
    (mockRecordUploaded as (value: unknown) => Promise<boolean>)(record),
  refreshSyncRecord: () => Promise.resolve(true),
  removeSyncRecord: (path) =>
    (mockRemoveSyncRecord as (value: unknown) => Promise<boolean>)(path),
}));

jest.mock<Partial<typeof FileSyncState>>("utils/apps/fileSyncState", () => ({
  blake3Hex: () => Promise.resolve("e".repeat(64)),
}));

jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  readPointerState: () => Promise.resolve(undefined),
}));

jest.mock<Partial<typeof Connections>>("utils/connections", () => ({
  ...jest.requireActual<typeof Connections>("utils/connections"),
  autonomiAllowed: () => mockAllowed,
}));

type Doc = { address: string; id: string; title: string };
type Version = { address: string; bytes: Uint8Array };

let files: Map<string, Buffer>;
let network: Map<string, Uint8Array>;
let served: { counter: string; target: string } | undefined;
let clock: number;
let made: number;

const storage: FollowedStorage = {
  exists: (path) => Promise.resolve(files.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readFile: (path) => {
    const bytes = files.get(path);

    return bytes ? Promise.resolve(bytes) : Promise.reject(new Error("ENOENT"));
  },
  stat: (path) =>
    Promise.resolve({ mtimeMs: clock, size: files.get(path)?.length ?? 0 }),
  updateFolder: () => Promise.resolve(),
  writeFile: (path, data) => {
    files.set(path, Buffer.from(data));

    return Promise.resolve(true);
  },
};

const io: FollowerIo = {
  download: (address) => {
    const bytes = network.get(address);

    return bytes
      ? Promise.resolve(bytes)
      : Promise.reject(new Error("Not on the network"));
  },
  now: () => clock,
  readPointer: () => Promise.resolve(served),
  storage,
};

const publish = (docs: Doc[], previous?: string): Version => {
  made += 1;

  const address = made.toString(16).padStart(64, "0");
  const bytes = Buffer.from(
    JSON.stringify({
      documents: docs.map(({ address: at, id, title }) => ({
        id,
        source: { address: at },
        title,
      })),
      kind: "documents",
      lasting: { address: POINTER, ...(previous && { previous }) },
      title: "Open library",
      version: 1,
    })
  );

  network.set(address, bytes);

  return { address, bytes };
};

const DRACULA = { address: "a".repeat(64), id: "dracula", title: "Dracula" };
const EMMA = { address: "b".repeat(64), id: "emma", title: "Emma" };
const SWAPPED = { ...DRACULA, address: "d".repeat(64) };

const point = (version: Version, counter: number): void => {
  served = { counter: String(counter), target: version.address };
};

const startFollowing = async (version: Version): Promise<void> => {
  const parsed = parseCatalogText(Buffer.from(version.bytes).toString("utf8"));

  if ("problem" in parsed) throw new Error(parsed.problem);

  files.set(PATH, Buffer.from(version.bytes));
  point(version, 1);
  await followCatalog({
    bytes: version.bytes,
    catalog: parsed.catalog,
    now: clock,
    path: PATH,
    pointer: POINTER,
    state: { counter: "1", target: version.address },
  });
};

const fileText = (path = PATH): string => files.get(path)?.toString() ?? "";

const sourcesInFile = (path = PATH): unknown => {
  const parsed = parseCatalogText(fileText(path));

  return "problem" in parsed
    ? parsed.problem
    : parsed.catalog.items.map(({ id, source }) => [id, source]);
};

describe("a followed catalog", () => {
  beforeEach(() => {
    localStorage.clear();
    resetFollowedCatalogs();
    jest.clearAllMocks();
    files = new Map();
    network = new Map();
    served = undefined;
    clock = Date.UTC(2026, 10, 17);
    made = 0;
    mockAllowed = true;
  });

  it("takes a version that adds an item: the file holds its exact bytes, recorded at its address", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);

    await startFollowing(v1);
    point(v2, 2);

    await expect(checkFollowedCatalog(PATH, { io })).resolves.toBe("applied");
    expect(fileText()).toBe(Buffer.from(v2.bytes).toString("utf8"));
    expect(mockRecordUploaded).toHaveBeenCalledWith(
      expect.objectContaining({ address: v2.address, path: PATH })
    );
    expect(followedCatalogAt(PATH)).toMatchObject({
      address: v2.address,
      changes: [],
      counter: "2",
      newIds: ["emma"],
    });
  });

  it("keeps an item whose file is another as it was, the change waiting", async () => {
    const v1 = publish([DRACULA, EMMA]);
    const v2 = publish([SWAPPED, EMMA], v1.address);

    await startFollowing(v1);
    point(v2, 2);

    await expect(checkFollowedCatalog(PATH, { io })).resolves.toBe("held");
    expect(sourcesInFile()).toStrictEqual([
      ["dracula", { address: DRACULA.address }],
      ["emma", { address: EMMA.address }],
    ]);
    expect(mockRemoveSyncRecord).toHaveBeenCalledWith(PATH);
    expect(followedCatalogAt(PATH)?.changes).toStrictEqual([
      {
        after: {
          id: "dracula",
          source: { address: SWAPPED.address },
          title: "Dracula",
        },
        before: {
          id: "dracula",
          source: { address: DRACULA.address },
          title: "Dracula",
        },
        kind: "file",
      },
    ]);
  });

  it("takes the version's exact bytes once its change is accepted", async () => {
    const v1 = publish([DRACULA, EMMA]);
    const v2 = publish([SWAPPED, EMMA], v1.address);

    await startFollowing(v1);
    point(v2, 2);
    await checkFollowedCatalog(PATH, { io });

    await acceptChanges(PATH, { io });

    expect(fileText()).toBe(Buffer.from(v2.bytes).toString("utf8"));
    expect(followedCatalogAt(PATH)?.changes).toStrictEqual([]);
    expect(mockRecordUploaded).toHaveBeenLastCalledWith(
      expect.objectContaining({ address: v2.address, path: PATH })
    );
  });

  it("never goes back on its own: a lower counter is a stale node's", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);

    await startFollowing(v1);
    point(v2, 5);
    await checkFollowedCatalog(PATH, { io });
    point(v1, 4);

    await expect(checkFollowedCatalog(PATH, { io })).resolves.toBe("current");
    expect(fileText()).toBe(Buffer.from(v2.bytes).toString("utf8"));
    expect(followedCatalogAt(PATH)).toMatchObject({
      address: v2.address,
      counter: "5",
    });
  });

  it("never overwrites a file changed here: the version waits, and Keep mine passes it over", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);
    const v3 = publish([EMMA], v2.address);

    await startFollowing(v1);
    files.set(PATH, Buffer.from(`${fileText()}\n`));
    point(v2, 2);

    await expect(checkFollowedCatalog(PATH, { io })).resolves.toBe(
      "changedHere"
    );
    expect(fileText()).toBe(`${Buffer.from(v1.bytes).toString("utf8")}\n`);

    await resolveChangedHere(PATH, { kind: "keep" }, { io });

    expect(followedCatalogAt(PATH)).toMatchObject({ address: v2.address });

    point(v3, 3);

    await expect(checkFollowedCatalog(PATH, { io })).resolves.toBe(
      "changedHere"
    );
  });

  it("replaces a file changed here with the waiting version when asked to", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);

    await startFollowing(v1);
    files.set(PATH, Buffer.from(`${fileText()}\n`));
    point(v2, 2);
    await checkFollowedCatalog(PATH, { io });

    await resolveChangedHere(PATH, { kind: "replace" }, { io });

    expect(fileText()).toBe(Buffer.from(v2.bytes).toString("utf8"));
    expect(followedCatalogAt(PATH)?.changedHere).toBeUndefined();
  });

  it("saves a version waiting on a file changed here as another file, and follows that one", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);
    const other = "/Users/Public/Documents/Catalogs/Open library (new).json";

    await startFollowing(v1);
    files.set(PATH, Buffer.from(`${fileText()} `));
    point(v2, 2);
    await checkFollowedCatalog(PATH, { io });

    await resolveChangedHere(PATH, { kind: "saveAs", path: other }, { io });

    expect(fileText(other)).toBe(Buffer.from(v2.bytes).toString("utf8"));
    expect(followedCatalogAt(PATH)).toBeUndefined();
    expect(followedCatalogAt(other)).toMatchObject({ address: v2.address });
  });

  it("stays on a version chosen by hand, and only notes a newer one", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);
    const v3 = publish([EMMA], v2.address);

    await startFollowing(v1);
    point(v2, 2);
    await checkFollowedCatalog(PATH, { io });

    await stayOnVersion(PATH, v1.address, { io });

    expect(fileText()).toBe(Buffer.from(v1.bytes).toString("utf8"));
    expect(followedCatalogAt(PATH)).toMatchObject({
      address: v1.address,
      mode: "stay",
    });

    point(v3, 3);

    await expect(checkFollowedCatalog(PATH, { io })).resolves.toBe("newer");
    expect(fileText()).toBe(Buffer.from(v1.bytes).toString("utf8"));
    expect(followedCatalogAt(PATH)?.newer).toStrictEqual({
      address: v3.address,
      counter: "3",
    });
  });

  it("moves on to the newest version when followed again", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);

    await startFollowing(v1);
    point(v2, 2);
    await checkFollowedCatalog(PATH, { io });
    await stayOnVersion(PATH, v1.address, { io });

    await expect(followAgain(PATH, { io })).resolves.toBe("applied");
    expect(fileText()).toBe(Buffer.from(v2.bytes).toString("utf8"));
    expect(followedCatalogAt(PATH)).toMatchObject({ mode: "follow" });
  });

  it("goes back through the versions before, each naming the one before it", async () => {
    const v1 = publish([DRACULA]);
    const v2 = publish([DRACULA, EMMA], v1.address);
    const v3 = publish([EMMA], v2.address);

    await startFollowing(v3);

    await expect(
      olderVersions(PATH, { io }).then((found) =>
        found.map(({ address, items }) => [address, items])
      )
    ).resolves.toStrictEqual([
      [v2.address, 2],
      [v1.address, 1],
    ]);
    expect(
      followedCatalogAt(PATH)?.versions.map(({ address }) => address)
    ).toStrictEqual([v3.address, v2.address, v1.address]);
  });

  it("follows its file when it moves, and forgets it when it is deleted", async () => {
    const moved = "/Users/Public/Documents/Library/Open library.json";

    await startFollowing(publish([DRACULA]));
    moveFollowedCatalog(
      "/Users/Public/Documents/Catalogs",
      "/Users/Public/Documents/Library"
    );

    expect(followedCatalogAt(PATH)).toBeUndefined();
    expect(followedCatalogAt(moved)).toBeDefined();

    removeFollowedCatalog(moved);

    expect(followedCatalogAt(moved)).toBeUndefined();
  });

  it("checks in the background once a day at most", async () => {
    const v1 = publish([DRACULA]);

    await startFollowing(v1);

    await expect(checkFollowedCatalogs({ io })).resolves.toStrictEqual(
      new Map()
    );

    clock += DAY;

    await expect(checkFollowedCatalogs({ io })).resolves.toStrictEqual(
      new Map([[PATH, "current"]])
    );
  });

  it("asks nothing while connections are off", async () => {
    const read = jest.spyOn(io, "readPointer");

    await startFollowing(publish([DRACULA]));
    mockAllowed = false;

    await expect(checkFollowedCatalog(PATH, { io })).resolves.toBe("off");
    expect(read).not.toHaveBeenCalled();
  });
});
