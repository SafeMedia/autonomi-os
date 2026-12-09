import { join } from "path";
import {
  CATALOGS_FOLDER,
  MAX_CATALOG_BYTES,
  NOT_A_CATALOG_TEXT,
  NOT_JSON_TEXT,
  serializeCatalog,
  TOO_LARGE_TEXT,
} from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  type CatalogImportFileSystem,
  importCatalogFromAddress,
  importCatalogFromFile,
  importedText,
  listedText,
  NOT_CATALOG_TEXT,
  otherKindText,
} from "utils/apps/catalogImport";
import type * as FileSync from "utils/apps/fileSync";
import type * as FileSyncState from "utils/apps/fileSyncState";
import {
  followedCatalogAt,
  resetFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import type * as ListPointer from "utils/apps/listPointer";


const ADDRESS = "a".repeat(64);
const POINTER = "b".repeat(64);
const TARGET = "c".repeat(64);

type HeldRecord = { address?: string; path: string };

const mockRecords = new Map<string, HeldRecord>();
const mockNetwork = new Map<string, Uint8Array>();
let mockServed: { counter: string; target: string } | undefined;
const mockDownload = jest.fn<Promise<Uint8Array>, [string]>((address) => {
  const bytes = mockNetwork.get(address);

  return bytes
    ? Promise.resolve(bytes)
    : Promise.reject(new Error("The file could not be found"));
});

jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  readPointerState: (address: string) =>
    Promise.resolve(address === POINTER ? mockServed : undefined),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (file: AutonomiSource.AutonomiFileRef) =>
    mockDownload(file as string),
}));
jest.mock<Partial<typeof FileSync>>("utils/apps/fileSync", () => ({
  recordUploaded: (record: unknown) => {
    const held = record as HeldRecord;

    mockRecords.set(held.path, held);

    return Promise.resolve(true);
  },
  refreshSyncRecord: () => Promise.resolve(true),
  removeSyncRecord: (path: string) => {
    mockRecords.delete(path);

    return Promise.resolve(true);
  },
  syncRecordOf: (path: string) =>
    mockRecords.get(path) as ReturnType<typeof FileSync.syncRecordOf>,
}));
jest.mock<Partial<typeof FileSyncState>>("utils/apps/fileSyncState", () => ({
  blake3Hex: () => Promise.resolve("e".repeat(64)),
}));

let files: Map<string, Buffer>;

const fs: CatalogImportFileSystem = {
  exists: (path) => Promise.resolve(files.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readdir: (folder) =>
    Promise.resolve(
      [...files.keys()]
        .filter(
          (path) =>
            path.startsWith(`${folder}/`) &&
            !path.slice(folder.length + 1).includes("/")
        )
        .map((path) => path.slice(folder.length + 1))
    ),
  readFile: (path) => {
    const bytes = files.get(path);

    return bytes ? Promise.resolve(bytes) : Promise.reject(new Error("ENOENT"));
  },
  stat: (path) =>
    Promise.resolve({ mtimeMs: 1000, size: files.get(path)?.length ?? 0 }),
  updateFolder: () => Promise.resolve(),
  writeFile: (path, data, overwrite = false) => {
    if (files.has(path) && !overwrite) return Promise.resolve(false);

    files.set(path, Buffer.from(data));

    return Promise.resolve(true);
  },
};

const games = sampleCatalog("games", "Jane's games");
const programs = sampleCatalog("programs", "Tools");
const bytesOf = (catalog: typeof games): Uint8Array =>
  Uint8Array.from(Buffer.from(serializeCatalog(catalog)));
const SAVED = join(CATALOGS_FOLDER, "Jane's games.json");

describe("a catalog imported from an Autonomi address", () => {
  beforeEach(() => {
    files = new Map();
    mockNetwork.clear();
    mockRecords.clear();
    mockServed = undefined;
    mockDownload.mockClear();
    localStorage.clear();
    resetFollowedCatalogs();
  });

  it("goes into Documents/Catalogs under its title, with its sync record, from a file's address", async () => {
    mockNetwork.set(ADDRESS, bytesOf(games));

    const done = await importCatalogFromAddress(fs, ADDRESS, "games");

    expect(done).toMatchObject({
      followed: false,
      path: SAVED,
      state: "imported",
    });
    expect(files.get(SAVED)?.toString()).toBe(serializeCatalog(games));
    expect(mockRecords.get(SAVED)).toMatchObject({ address: ADDRESS });
    expect(done.state === "imported" && importedText(done)).toBe(
      "Imported Jane's games (1 game) into Documents/Catalogs."
    );
  });

  it("takes a free name when a file has its title's name already", async () => {
    files.set(SAVED, Buffer.from("another"));
    mockNetwork.set(ADDRESS, bytesOf(games));

    const done = await importCatalogFromAddress(fs, ADDRESS, "games");
    const free = join(CATALOGS_FOLDER, "Jane's games (1).json");

    expect(done).toMatchObject({ path: free, state: "imported" });
    expect(files.get(SAVED)?.toString()).toBe("another");
    expect(files.get(free)?.toString()).toBe(serializeCatalog(games));
  });

  it("saves the version a lasting address leads to, and follows it", async () => {
    mockServed = { counter: "3", target: TARGET };
    mockNetwork.set(TARGET, bytesOf(games));

    const done = await importCatalogFromAddress(fs, POINTER, "games");

    expect(done).toMatchObject({
      followed: true,
      path: SAVED,
      state: "imported",
    });
    expect(mockDownload).toHaveBeenCalledWith(TARGET);
    expect(followedCatalogAt(SAVED)).toMatchObject({
      address: TARGET,
      counter: "3",
      pointer: POINTER,
    });
    expect(mockRecords.get(SAVED)).toMatchObject({ address: TARGET });
    expect(done.state === "imported" && importedText(done)).toBe(
      "Imported Jane's games (1 game) into Documents/Catalogs. Its lasting address is followed: newer versions come by themselves."
    );
  });

  it("lists a catalog followed already as it is, and downloads nothing", async () => {
    mockServed = { counter: "3", target: TARGET };
    mockNetwork.set(TARGET, bytesOf(games));
    await importCatalogFromAddress(fs, POINTER, "games");

    const again = await importCatalogFromAddress(fs, POINTER, "games");

    expect(again).toStrictEqual({ path: SAVED, state: "listed" });
    expect(mockDownload).toHaveBeenCalledTimes(1);
  });

  it("lists a catalog the OS holds already as it is, and downloads nothing", async () => {
    const held = "/Users/Public/Desktop/Arcade.json";

    files.set(held, Buffer.from(serializeCatalog(games)));
    mockRecords.set(held, { address: ADDRESS, path: held });

    const done = await importCatalogFromAddress(fs, ADDRESS, "games");

    expect(done).toStrictEqual({ path: held, state: "listed" });
    expect(mockDownload).not.toHaveBeenCalled();
    expect(listedText(held)).toBe(
      "Arcade.json is in the OS already, in /Users/Public/Desktop: the library lists it."
    );
  });

  it("refuses a catalog of another kind, and saves nothing", async () => {
    mockNetwork.set(ADDRESS, bytesOf(programs));

    const done = await importCatalogFromAddress(fs, ADDRESS, "games");

    expect(done).toStrictEqual({
      problem: otherKindText("programs", "games"),
      state: "refused",
    });
    expect(otherKindText("programs", "games")).toBe(
      "That is a programs catalog, not a games catalog: BoxedWine shows those."
    );
    expect([files.size, mockRecords.size]).toStrictEqual([0, 0]);
  });

  it("refuses what is no catalog, and rejects as the network does", async () => {
    mockNetwork.set(ADDRESS, Uint8Array.from(Buffer.from("not a catalog")));

    await expect(
      importCatalogFromAddress(fs, ADDRESS, "games")
    ).resolves.toStrictEqual({
      problem: NOT_CATALOG_TEXT(NOT_JSON_TEXT),
      state: "refused",
    });
    await expect(importCatalogFromAddress(fs, TARGET, "games")).rejects.toThrow(
      "The file could not be found"
    );
    expect(files.size).toBe(0);
  });
});

describe("a file refused as no catalog", () => {
  it("is said so with the check's problem after a colon as a clause of the sentence: the file is it, and not said twice to be no catalog", () => {
    expect(
      [NOT_JSON_TEXT, TOO_LARGE_TEXT, NOT_A_CATALOG_TEXT].map(NOT_CATALOG_TEXT)
    ).toStrictEqual([
      "That file is not a catalog: it is not a JSON file.",
      "That file is not a catalog: it is larger than 16 MB.",
      "That file is not a catalog: it has no videos, tracks, games, apps, programs, systems, documents, movies, addresses or files, and names no kind of its own.",
    ]);
  });
});

describe("a catalog imported from a file of the OS", () => {
  beforeEach(() => {
    files = new Map();
    mockRecords.clear();
    localStorage.clear();
    resetFollowedCatalogs();
  });

  it("is listed as it is when it is in a folder the libraries look in", async () => {
    const path = "/Users/Public/Desktop/Arcade.json";

    files.set(path, Buffer.from(serializeCatalog(games)));

    const done = await importCatalogFromFile(fs, path, "games");

    expect(done).toMatchObject({ path, state: "listed" });
    expect(files.size).toBe(1);
  });

  it("is copied from anywhere else into Documents/Catalogs under its own name, a free one, with no sync record", async () => {
    const path = "/Users/Public/Documents/Old/Arcade.json";
    const copy = join(CATALOGS_FOLDER, "Arcade.json");

    files.set(path, Buffer.from(serializeCatalog(games)));

    const done = await importCatalogFromFile(fs, path, "games");
    const again = await importCatalogFromFile(fs, path, "games");

    expect(done).toMatchObject({
      followed: false,
      path: copy,
      state: "imported",
    });
    expect(files.get(copy)?.toString()).toBe(serializeCatalog(games));
    expect(again).toMatchObject({
      path: join(CATALOGS_FOLDER, "Arcade (1).json"),
      state: "imported",
    });
    expect(mockRecords.size).toBe(0);
  });

  it("refuses a catalog of another kind, and a file too large to be one", async () => {
    files.set(
      "/Users/Public/Documents/Old/Tools.json",
      Buffer.from(serializeCatalog(programs))
    );
    files.set(
      "/Users/Public/Documents/Old/Big.json",
      Buffer.alloc(MAX_CATALOG_BYTES + 1)
    );

    await expect(
      importCatalogFromFile(
        fs,
        "/Users/Public/Documents/Old/Tools.json",
        "games"
      )
    ).resolves.toStrictEqual({
      problem: otherKindText("programs", "games"),
      state: "refused",
    });
    await expect(
      importCatalogFromFile(fs, "/Users/Public/Documents/Old/Big.json", "games")
    ).resolves.toStrictEqual({
      problem: NOT_CATALOG_TEXT(TOO_LARGE_TEXT),
      state: "refused",
    });
    expect(files.size).toBe(2);
  });
});
