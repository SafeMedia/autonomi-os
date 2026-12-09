import { formatStorageSize as appStoreSize } from "components/apps/AppStore/functions";
import {
  type AppManifest,
  DEFAULT_STORAGE_QUOTA,
  MAX_STORAGE_QUOTA,
  validateManifest,
} from "utils/apps/manifest";
import {
  confirmsStorageFull,
  effectiveStorageLimit,
  formatStorageSize,
  isSettableStorageLimit,
  isStorageLimit,
  MAX_STORAGE_LIMIT,
  MIN_STORAGE_LIMIT,
  readBrowserFreeSpace,
  STORAGE_FULL_CLAIM_MIN,
  STORAGE_LIMIT_STEP,
  storageFullClaimAllowance,
  storageLimitAt,
  storageLimitBounds,
  storageSlider,
  storageSliderLimit,
  storageSliderPosition,
  storageSliderPositionOf,
  storageSliderRange,
} from "utils/apps/storageLimit";

const MB = 1024 * 1024;
const GB = 1024 * MB;
const ROOM = 10 * MB + 600_000;

const shape = (
  bounds: ReturnType<typeof storageLimitBounds>,
  current: number
): Record<string, unknown> => {
  const { current: own, first, limits } = storageSlider(bounds, current);

  return {
    current: own,
    first,
    last: first + limits.length - 1,
    start: limits.slice(0, 3).map((limit) => limit / MB),
  };
};

const manifestWith = (permissions: unknown[]): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "demo-app",
    name: "Demo App",
    permissions,
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

describe("storage limit rules", () => {
  it("moves in 10 MB steps from 10 MB to 1 GB, the most a manifest may ask for", () => {
    expect({
      max: MAX_STORAGE_LIMIT,
      min: MIN_STORAGE_LIMIT,
      step: STORAGE_LIMIT_STEP,
    }).toStrictEqual({ max: MAX_STORAGE_QUOTA, min: 10 * MB, step: 10 * MB });
    expect(MAX_STORAGE_LIMIT).toBe(GB);
  });

  it.each([
    [10 * MB, true],
    [200 * MB, true],
    [GB, true],
    [345 * MB + 7, true],
    [10 * MB - 1, false],
    [GB + 1, false],
    [0, false],
    [-10 * MB, false],
    [20.5 * MB + 0.5, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
    ["20971520", false],
    [undefined, false],
  ])("%p is a limit the user may set: %p", (value, expected) => {
    expect(isStorageLimit(value)).toBe(expected);
  });
});

describe("effectiveStorageLimit", () => {
  const plain = manifestWith([{ key: "storage" }]);
  const quoted = manifestWith([{ key: "storage", quota: 5 * MB }]);

  it("is the user's own limit when there is one", () => {
    expect(
      effectiveStorageLimit({ manifest: quoted, storageLimitBytes: 300 * MB })
    ).toBe(300 * MB);
    expect(
      effectiveStorageLimit({ manifest: plain, storageLimitBytes: 10 * MB })
    ).toBe(10 * MB);
  });

  it("is the manifest's quota, else 50 MB, without one", () => {
    expect(effectiveStorageLimit({ manifest: quoted })).toBe(5 * MB);
    expect(effectiveStorageLimit({ manifest: plain })).toBe(
      DEFAULT_STORAGE_QUOTA
    );
    expect(effectiveStorageLimit({ manifest: manifestWith([]) })).toBe(
      DEFAULT_STORAGE_QUOTA
    );
  });

  it.each([[MIN_STORAGE_LIMIT - 1], [GB + 1], [Number.NaN], [1.5 * MB + 0.5]])(
    "ignores a stored limit of %p that could not have been set",
    (storageLimitBytes) => {
      expect(
        effectiveStorageLimit({ manifest: quoted, storageLimitBytes })
      ).toBe(5 * MB);
    }
  );
});

describe("storageLimitBounds", () => {
  it.each([
    [0, undefined, 10 * MB, GB, false],
    [4 * MB, undefined, 10 * MB, GB, false],
    [10 * MB, undefined, 10 * MB, GB, false],
    [10 * MB + 1, undefined, 20 * MB, GB, false],
    [123 * MB + 400_000, undefined, 130 * MB, GB, false],
    [30 * MB, 100 * MB, 30 * MB, 130 * MB, true],
    [30 * MB, 64 * GB, 30 * MB, GB, false],
    [30 * MB, GB - 30 * MB, 30 * MB, GB, false],
    [30 * MB, 100 * MB + 0.75, 30 * MB, 130 * MB, true],
    [335 * MB, ROOM, 340 * MB, 345 * MB + 600_000, true],
    [1021 * MB, undefined, GB, GB, false],
    [4 * MB, MB, 5 * MB, 5 * MB, true],
  ])(
    "keeps %p bytes with %p bytes free: from %p to %p (browser limited: %p)",
    (used, free, min, max, browserLimited) => {
      expect(storageLimitBounds(used, free)).toStrictEqual({
        browserLimited,
        max,
        min,
      });
    }
  );

  it("ignores counts that are not byte counts", () => {
    expect(storageLimitBounds(Number.NaN, -5)).toStrictEqual({
      browserLimited: false,
      max: GB,
      min: 10 * MB,
    });
  });

  it("lets a limit be set within the bounds and from 10 MB to 1 GB only", () => {
    const bounds = storageLimitBounds(30 * MB, 100 * MB);

    expect(
      [20 * MB, 30 * MB, 130 * MB, 130 * MB + 1, 60 * MB + 0.5].map((limit) =>
        isSettableStorageLimit(limit, bounds)
      )
    ).toStrictEqual([false, true, true, false, false]);
    expect(isSettableStorageLimit(5 * MB, storageLimitBounds(4 * MB, MB))).toBe(
      false
    );
  });
});

describe("the storage slider", () => {
  const full = storageLimitBounds(0);

  it("has one position per 10 MB, the last one exactly 1 GB", () => {
    expect(storageSliderRange(full)).toStrictEqual({ first: 1, last: 103 });
    expect(
      [0, 1, 5, 102, 103, 200].map((position) => storageLimitAt(position, full))
    ).toStrictEqual([10 * MB, 10 * MB, 50 * MB, 1020 * MB, GB, GB]);
  });

  it("shows a limit at its step, rounded up, within the slider", () => {
    expect(
      [1.5 * MB, 50 * MB, 55 * MB, GB, 2 * GB, Number.NaN].map((limit) =>
        storageSliderPosition(limit, full)
      )
    ).toStrictEqual([1, 5, 6, 103, 103, 1]);
  });

  it("starts at what the app keeps and ends at the browser's room", () => {
    const bounds = storageLimitBounds(335 * MB, ROOM);

    expect(storageSliderRange(bounds)).toStrictEqual({ first: 34, last: 35 });
    expect(
      [34, 35].map((position) => storageLimitAt(position, bounds))
    ).toStrictEqual([340 * MB, 345 * MB + 600_000]);
    expect(storageSliderPosition(50 * MB, bounds)).toBe(34);
  });
});

describe("the storage slider with the limit in force", () => {
  const full = storageLimitBounds(0);

  it("keeps the step positions as they are when the limit in force is a step", () => {
    expect(shape(full, 50 * MB)).toStrictEqual({
      current: undefined,
      first: 1,
      last: 103,
      start: [10, 20, 30],
    });
    expect(storageSlider(full, 50 * MB).limits).toStrictEqual(
      Array.from({ length: 103 }, (_limit, index) =>
        storageLimitAt(index + 1, full)
      )
    );
  });

  it("gives a default under 10 MB a position of its own before the first step", () => {
    const slider = storageSlider(full, MB);

    expect(shape(full, MB)).toStrictEqual({
      current: 0,
      first: 0,
      last: 103,
      start: [1, 10, 20],
    });
    expect(
      [0, 1, 2, 103].map((position) => storageSliderLimit(slider, position))
    ).toStrictEqual([MB, 10 * MB, 20 * MB, GB]);
    expect(
      [MB, 10 * MB, GB].map((limit) => storageSliderPositionOf(slider, limit))
    ).toStrictEqual([0, 1, 103]);
  });

  it("puts a limit under what the app keeps before the steps it may take", () => {
    const bounds = storageLimitBounds(Math.round(22.9 * MB));

    expect(shape(bounds, MB)).toStrictEqual({
      current: 2,
      first: 2,
      last: 103,
      start: [1, 30, 40],
    });
  });

  it("puts a limit between two steps between them, and one over the browser's room after them", () => {
    expect(shape(full, 15 * MB)).toStrictEqual({
      current: 2,
      first: 1,
      last: 104,
      start: [10, 15, 20],
    });

    const roomy = storageLimitBounds(0, 150 * MB);
    const slider = storageSlider(roomy, GB);

    expect({
      current: slider.current,
      last: slider.limits[slider.limits.length - 1],
      max: storageSliderLimit(slider, 16),
      room: storageSliderLimit(slider, 15),
    }).toStrictEqual({ current: 16, last: GB, max: GB, room: 150 * MB });
  });

  it("reads the nearest end for a position outside the slider, and ignores a limit that is no byte count", () => {
    const slider = storageSlider(full, Number.NaN);

    expect(slider.current).toBeUndefined();
    expect(
      [-5, 0, 200, Number.NaN].map((position) =>
        storageSliderLimit(slider, position)
      )
    ).toStrictEqual([10 * MB, 10 * MB, GB, 10 * MB]);
    expect(storageSlider(full, 0).current).toBeUndefined();
  });
});

describe("storage sizes", () => {
  it.each([
    [0, "0 bytes"],
    [1, "1 byte"],
    [1000, "1000 bytes"],
    [1024, "1 KB"],
    [802 * 1024, "802 KB"],
    [MB, "1 MB"],
    [1.25 * MB, "1.3 MB"],
    [50 * MB, "50 MB"],
    [345 * MB + 600_000, "346 MB"],
    [GB, "1 GB"],
  ])("reads %p bytes as %p", (bytes, text) => {
    expect(formatStorageSize(bytes)).toBe(text);
  });

  it("is the App Store's own format", () => {
    expect(appStoreSize).toBe(formatStorageSize);
  });
});

describe("confirmsStorageFull", () => {
  it("believes the item a frame names up to a tenth of the limit, and at least 256 KB", () => {
    expect([
      STORAGE_FULL_CLAIM_MIN,
      storageFullClaimAllowance(MB),
      storageFullClaimAllowance(50 * MB),
      storageFullClaimAllowance(GB),
      storageFullClaimAllowance(Number.NaN),
    ]).toStrictEqual([
      256 * 1024,
      256 * 1024,
      5 * MB,
      Math.floor(GB / 10),
      256 * 1024,
    ]);
  });

  it.each([
    [400, 100, 600, 1000, false],
    [401, 100, 600, 1000, true],
    [1e9, 100, 600, 50 * MB, false],
    [50 * MB + 1, 0, 0, 50 * MB, false],
    [1e9, 0, 45 * MB + 1, 50 * MB, true],
    [1e9, 0, 45 * MB, 50 * MB, false],
    [1_228_824, 819_224, 0, MB, true],
    [1e9, 2048, 0, MB, false],
    [0, 1001, 0, 1000, true],
    [0, 999, 0, 1000, false],
  ])(
    "a claim of %p bytes with %p of settings and %p of files at %p: full %p",
    (claimed, settings, files, limit, full) => {
      expect(confirmsStorageFull({ claimed, files, limit, settings })).toBe(
        full
      );
    }
  );

  it.each([
    [{ claimed: -1, files: 0, limit: 1000, settings: 2000 }],
    [{ claimed: 1.5, files: 0, limit: 1000, settings: 2000 }],
    [{ claimed: 1e9, files: Number.NaN, limit: 1000, settings: 0 }],
    [{ claimed: 1e9, files: 0, limit: Number.POSITIVE_INFINITY, settings: 0 }],
  ])("believes nothing that is not a byte count: %j", (claim) => {
    expect(confirmsStorageFull(claim)).toBe(false);
  });
});

const withEstimate = (estimate?: () => Promise<unknown>): void => {
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: estimate ? { estimate } : {},
  });
};

describe("readBrowserFreeSpace", () => {
  afterEach(() => {
    delete (navigator as { storage?: unknown }).storage;
  });

  it("is the browser's quota less what this site uses", async () => {
    withEstimate(() => Promise.resolve({ quota: 500 * MB, usage: 120.5 * MB }));
    await expect(readBrowserFreeSpace()).resolves.toBe(379.5 * MB);
  });

  it("is never less than nothing", async () => {
    withEstimate(() => Promise.resolve({ quota: 10 * MB, usage: 12 * MB }));
    await expect(readBrowserFreeSpace()).resolves.toBe(0);
  });

  it.each([
    ["no estimate", undefined],
    ["a failing estimate", () => Promise.reject(new Error("denied"))],
    ["no quota", () => Promise.resolve({ usage: 1 })],
    ["a zero quota", () => Promise.resolve({ quota: 0, usage: 0 })],
    ["an endless quota", () => Promise.resolve({ quota: Infinity })],
    [
      "a usage that is not a number",
      () => Promise.resolve({ quota: 9, usage: Number.NaN }),
    ],
  ])("is unknown with %s", async (_case, estimate) => {
    withEstimate(estimate);
    await expect(readBrowserFreeSpace()).resolves.toBeUndefined();
  });

  it("is unknown without navigator.storage", async () => {
    await expect(readBrowserFreeSpace()).resolves.toBeUndefined();
  });
});
