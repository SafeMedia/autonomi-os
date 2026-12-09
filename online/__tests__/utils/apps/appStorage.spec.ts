import {
  APP_STORAGE_KEY_MAX_LENGTH,
  appStorageQuota,
  appStorageSize,
  cleanAppStorage,
  clearAppStorage,
  DEFAULT_APP_STORAGE_QUOTA,
  getAppStorage,
  getAppStorageItem,
  getAppStorageKeys,
  getAppStorageSize,
  isAppStorageKey,
  QUOTA_EXCEEDED_ERROR_NAME,
  removeAppStorageItem,
  setAppStorageItem,
  withAppStorageItem,
  withoutAppStorageItem,
} from "utils/apps/appStorage";
import { type AppManifest, validateManifest } from "utils/apps/manifest";

const manifestWith = (permissions: unknown[]): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "demo",
    name: "Demo",
    permissions,
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const NO_INDEXEDDB = /IndexedDB is not available/;

describe("appStorageQuota", () => {
  it("is 50 MB unless the manifest's storage permission names a quota", () => {
    expect(DEFAULT_APP_STORAGE_QUOTA).toBe(50 * 1024 * 1024);
    expect(appStorageQuota()).toBe(DEFAULT_APP_STORAGE_QUOTA);
    expect(appStorageQuota(manifestWith([]))).toBe(DEFAULT_APP_STORAGE_QUOTA);
    expect(appStorageQuota(manifestWith([{ key: "storage" }]))).toBe(
      DEFAULT_APP_STORAGE_QUOTA
    );
    expect(
      appStorageQuota(manifestWith([{ key: "storage", quota: 1_000_000 }]))
    ).toBe(1_000_000);
  });
});

describe("appStorageSize", () => {
  it("counts two bytes per UTF-16 code unit of keys and values", () => {
    expect(appStorageSize({})).toBe(0);
    expect(appStorageSize({ a: "b" })).toBe(4);
    expect(appStorageSize({ é: "😀" })).toBe(6);
    expect(appStorageSize({ key: "", other: "12345" })).toBe(26);
  });
});

describe("isAppStorageKey", () => {
  it.each([
    ["a", true],
    ["x".repeat(APP_STORAGE_KEY_MAX_LENGTH), true],
    ["x".repeat(APP_STORAGE_KEY_MAX_LENGTH + 1), false],
    ["", false],
    [1, false],
    [undefined, false],
  ])("isAppStorageKey(%p) -> %p", (value, expected) => {
    expect(isAppStorageKey(value)).toBe(expected);
  });
});

describe("cleanAppStorage", () => {
  it("keeps only text under valid keys", () => {
    expect(
      cleanAppStorage({
        "": "empty key",
        ["k".repeat(APP_STORAGE_KEY_MAX_LENGTH + 1)]: "long key",
        a: "1",
        b: 2,
        c: undefined,
        d: { nested: true },
        e: "",
      })
    ).toStrictEqual({ a: "1", e: "" });
  });

  it.each([
    ["text", "{}"],
    ["an array", [["a", "b"]]],
    ["nothing", undefined],
    ["a number", 3],
  ])("is empty for %s", (_label, value) => {
    expect(cleanAppStorage(value)).toStrictEqual({});
  });

  it("stores a __proto__ key as an own property, not as a prototype", () => {
    const cleaned = cleanAppStorage(
      Object.fromEntries([
        ["__proto__", "x"],
        ["a", "1"],
      ])
    );

    expect(Object.hasOwn(cleaned, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(cleaned)).toBe(Object.prototype);
    expect(Object.keys(cleaned)).toStrictEqual(["__proto__", "a"]);
  });
});

describe("withAppStorageItem and withoutAppStorageItem", () => {
  const storage = { a: "1", b: "22" };

  it("adds or replaces an item without touching the input", () => {
    expect(withAppStorageItem(storage, "c", "333", 100)).toStrictEqual({
      a: "1",
      b: "22",
      c: "333",
    });
    expect(withAppStorageItem(storage, "a", "replaced", 100)).toStrictEqual({
      a: "replaced",
      b: "22",
    });
    expect(storage).toStrictEqual({ a: "1", b: "22" });
  });

  it("allows a record exactly at the quota and refuses one byte more", () => {
    const quota = appStorageSize({ a: "1", b: "22", c: "333" });

    expect(appStorageSize(withAppStorageItem(storage, "c", "333", quota))).toBe(
      quota
    );
    expect(() => withAppStorageItem(storage, "c", "3334", quota)).toThrow(
      expect.objectContaining({ name: QUOTA_EXCEEDED_ERROR_NAME }) as Error
    );
  });

  it("counts a replaced value once", () => {
    const quota = appStorageSize({ a: "1234", b: "22" });

    expect(withAppStorageItem(storage, "a", "1234", quota)).toStrictEqual({
      a: "1234",
      b: "22",
    });
  });

  it("counts the app's files against the same quota", () => {
    const quota = 30;

    expect(
      appStorageSize(withAppStorageItem(storage, "c", "333", quota, 12))
    ).toBe(18);
    expect(() => withAppStorageItem(storage, "c", "333", quota, 13)).toThrow(
      expect.objectContaining({ name: QUOTA_EXCEEDED_ERROR_NAME }) as Error
    );
    expect(() =>
      withAppStorageItem(storage, "c", "", quota, Number.POSITIVE_INFINITY)
    ).toThrow(
      expect.objectContaining({ name: QUOTA_EXCEEDED_ERROR_NAME }) as Error
    );
  });

  it("lets a change that does not make the record larger through, even over the quota", () => {
    expect(withAppStorageItem(storage, "b", "2", 4, 100)).toStrictEqual({
      a: "1",
      b: "2",
    });
    expect(
      withAppStorageItem(storage, "b", "22", 4, Number.POSITIVE_INFINITY)
    ).toStrictEqual(storage);
    expect(() => withAppStorageItem(storage, "b", "222", 4, 0)).toThrow(
      expect.objectContaining({ name: QUOTA_EXCEEDED_ERROR_NAME }) as Error
    );
  });

  it("names the error so the bridge can map it to its quota code", () => {
    let caught: unknown;

    try {
      withAppStorageItem({}, "k", "v", 0);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).name).toBe("QuotaExceededError");
  });

  it("removes one key and leaves the rest", () => {
    expect(withoutAppStorageItem(storage, "a")).toStrictEqual({ b: "22" });
    expect(withoutAppStorageItem(storage, "missing")).toStrictEqual(storage);
  });
});

describe("without IndexedDB (jsdom)", () => {
  it("answers a bad identity or key without a database", async () => {
    await expect(getAppStorage("")).resolves.toStrictEqual({});
    await expect(getAppStorageKeys("")).resolves.toStrictEqual([]);
    await expect(getAppStorageItem("demo", "")).resolves.toBeUndefined();
    await expect(removeAppStorageItem("demo", "")).resolves.toBeUndefined();
    await expect(clearAppStorage("")).resolves.toBeUndefined();
  });

  it("counts nothing for a bad identity, without a database", async () => {
    await expect(getAppStorageSize("")).resolves.toBe(0);
  });

  it("refuses a bad key, value or byte count before anything else", async () => {
    await expect(setAppStorageItem("demo", "", "v", 0)).rejects.toBeInstanceOf(
      TypeError
    );
    await expect(
      setAppStorageItem("demo", "k", 1 as unknown as string, 0)
    ).rejects.toBeInstanceOf(TypeError);
    await expect(setAppStorageItem("", "k", "v", 0)).rejects.toMatchObject({
      name: "NotInstalledError",
    });
  });

  it.each([
    ["negative", -1],
    ["fractional", 1.5],
    ["not a number", Number.NaN],
    ["text", "12" as unknown as number],
    ["missing", undefined as unknown as number],
    ["minus Infinity", Number.NEGATIVE_INFINITY],
  ])("refuses a %s byte count for the files", async (_label, otherBytes) => {
    await expect(
      setAppStorageItem("demo", "k", "v", otherBytes)
    ).rejects.toThrow(
      new TypeError("otherBytes must be a whole number of bytes")
    );
  });

  it("fails closed when the database cannot be opened", async () => {
    await expect(getAppStorage("demo")).rejects.toThrow(NO_INDEXEDDB);
    await expect(getAppStorageSize("demo")).rejects.toThrow(NO_INDEXEDDB);
    await expect(removeAppStorageItem("demo", "k")).rejects.toThrow(
      NO_INDEXEDDB
    );
    await expect(clearAppStorage("demo")).rejects.toThrow(NO_INDEXEDDB);
  });

  it("fails closed for a write when the database cannot be opened", async () => {
    await expect(setAppStorageItem("demo", "k", "v", 0)).rejects.toThrow(
      NO_INDEXEDDB
    );
    await expect(
      setAppStorageItem("demo", "k", "v", Number.POSITIVE_INFINITY)
    ).rejects.toThrow(NO_INDEXEDDB);
  });
});
