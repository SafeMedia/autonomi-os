import { createHash } from "crypto";
import {
  CATALOG_CONNECT_TIMEOUT_MS,
  type CatalogFetchServices,
  catalogSourcePlan,
  checkCatalogHash,
  fetchCatalogBytes,
  fetchCatalogPack,
  localInstallOptions,
  networkInstallOptions,
  UNPUBLISHED_REASON,
} from "components/apps/AppStore/catalogSource";
import {
  type CatalogEntry,
  parseCatalogEntry,
} from "components/apps/AppStore/functions";
import { type AutonomiDownloadFailure } from "utils/apps/autonomiSource";


const PACK = Uint8Array.from([80, 75, 3, 4, 9, 8, 7]);
const OTHER_BYTES = Uint8Array.from([80, 75, 3, 4, 0]);
const KEY = Buffer.alloc(32, 7).toString("base64url");
const OTHER_KEY = Buffer.alloc(32, 8).toString("base64url");
const ADDRESS = "a1".repeat(32);

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const entryWith = (fields: Record<string, unknown> = {}): CatalogEntry => {
  const entry = parseCatalogEntry({
    autonomi: ADDRESS,
    file: "/packs/paint.zip",
    id: "paint",
    name: "Paint",
    permissions: [],
    publicKey: KEY,
    publisher: "Tests",
    sha256: sha256(PACK),
    size: PACK.length,
    version: "1.0.0",
    ...fields,
  });

  if (!entry) throw new Error("catalog entry refused");

  return entry;
};

const ENTRY = entryWith();
const LOCAL_ENTRY = entryWith({ autonomi: undefined });

const downloadError = (
  reason: AutonomiDownloadFailure,
  message = `failed: ${reason}`
): Error =>
  Object.assign(new Error(message), {
    name: "AutonomiDownloadError",
    reason,
  });

const UNREACHABLE = downloadError(
  "unreachable",
  "Could not reach the Autonomi network"
);

type FakeServices = Required<CatalogFetchServices> & {
  download: jest.Mock;
  fetchLocal: jest.Mock;
  log: jest.Mock<void, [string]>;
};

const servicesWith = (
  download: (address: string) => Promise<Uint8Array> = () =>
    Promise.resolve(PACK)
): FakeServices => ({
  download: jest.fn(download),
  fetchLocal: jest.fn(() => Promise.resolve(PACK)),
  log: jest.fn<void, [string]>(),
});

const response = (bytes: Uint8Array, status = 200): Response =>
  ({
    arrayBuffer: () =>
      Promise.resolve(
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength
        ) as ArrayBuffer
      ),
    ok: status >= 200 && status < 300,
    status,
  }) as Response;

describe("catalogSourcePlan", () => {
  it("plans an app the OS does not ship for its address alone", () => {
    expect(catalogSourcePlan(ENTRY, { builtIn: false })).toStrictEqual({
      address: ADDRESS,
      kind: "autonomi",
      shipped: false,
    });
  });

  it("plans an app the OS ships for its own copy first, the address standing in", () => {
    expect(catalogSourcePlan(ENTRY, { builtIn: true })).toStrictEqual({
      address: ADDRESS,
      kind: "autonomi",
      shipped: true,
    });
    expect(
      catalogSourcePlan(ENTRY, { builtIn: true, pinnedKey: KEY })
    ).toStrictEqual({ address: ADDRESS, kind: "autonomi", shipped: true });
  });

  it("uses the OS's own copy for an entry without an address", () => {
    expect(catalogSourcePlan(LOCAL_ENTRY, { builtIn: true })).toStrictEqual({
      kind: "local",
    });
    expect(catalogSourcePlan(LOCAL_ENTRY, { builtIn: false })).toStrictEqual({
      kind: "local",
    });
  });

  it("skips the network for a shipped app the pack store would refuse it for", () => {
    expect(
      catalogSourcePlan(ENTRY, { builtIn: true, pinnedKey: OTHER_KEY })
    ).toStrictEqual({ kind: "local" });
    expect(
      catalogSourcePlan(entryWith({ publicKey: undefined }), {
        builtIn: true,
      })
    ).toStrictEqual({ kind: "local" });
  });

  it("has nothing to fetch for an app the OS does not ship before it is on the network", () => {
    const listed = entryWith({
      autonomi: undefined,
      file: undefined,
      shipped: false,
    });

    expect(catalogSourcePlan(listed, { builtIn: false })).toStrictEqual({
      kind: "unpublished",
    });
    expect(
      catalogSourcePlan({ ...listed, autonomi: ADDRESS }, { builtIn: false })
    ).toStrictEqual({ address: ADDRESS, kind: "autonomi", shipped: false });
  });

  it("keeps the network for an app the OS does not ship, whatever is pinned", () => {
    expect(
      catalogSourcePlan(ENTRY, { builtIn: false, pinnedKey: OTHER_KEY })
    ).toMatchObject({ kind: "autonomi", shipped: false });
  });
});

describe("fetchCatalogBytes", () => {
  it("downloads an app the OS does not ship from its address, with the connect limit, and installs from there", async () => {
    const services = servicesWith();

    await expect(
      fetchCatalogBytes(
        ENTRY,
        catalogSourcePlan(ENTRY, { builtIn: false }),
        services
      )
    ).resolves.toStrictEqual({
      bytes: PACK,
      options: {
        expectedPublisherKey: KEY,
        source: "autonomi",
        sourceRef: ADDRESS,
      },
    });
    expect(services.download).toHaveBeenCalledWith(ADDRESS, {
      connectTimeoutMs: CATALOG_CONNECT_TIMEOUT_MS,
    });
    expect(CATALOG_CONNECT_TIMEOUT_MS).toBe(20_000);
    expect(services.fetchLocal).not.toHaveBeenCalled();
  });

  it("takes the OS's own copy of a shipped app first, without asking the network", async () => {
    const services = servicesWith();

    await expect(
      fetchCatalogBytes(
        ENTRY,
        catalogSourcePlan(ENTRY, { builtIn: true }),
        services
      )
    ).resolves.toStrictEqual({
      bytes: PACK,
      options: {
        expectedPublisherKey: KEY,
        source: "bundled",
        sourceRef: "/packs/paint.zip",
      },
    });
    expect(services.fetchLocal).toHaveBeenCalledWith(ENTRY);
    expect(services.download).not.toHaveBeenCalled();
    expect(services.log).not.toHaveBeenCalled();
  });

  it("fetches a shipped app from its address when the OS's own copy cannot be used, and says so", async () => {
    const services = servicesWith();

    services.fetchLocal.mockRejectedValueOnce(new Error("503"));

    await expect(
      fetchCatalogBytes(
        ENTRY,
        catalogSourcePlan(ENTRY, { builtIn: true }),
        services
      )
    ).resolves.toStrictEqual({
      bytes: PACK,
      options: {
        expectedPublisherKey: KEY,
        source: "autonomi",
        sourceRef: ADDRESS,
      },
    });
    expect(services.download).toHaveBeenCalledWith(ADDRESS, {
      connectTimeoutMs: CATALOG_CONNECT_TIMEOUT_MS,
    });
    expect(services.log).toHaveBeenCalledWith(
      "Paint: the OS's own copy could not be used (503), so it is fetched from its address"
    );
  });

  it("writes that to the console by default", async () => {
    const info = jest.spyOn(console, "info").mockImplementation(() => {
      // empty
    });

    try {
      await fetchCatalogBytes(
        ENTRY,
        catalogSourcePlan(ENTRY, { builtIn: true }),
        {
          download: () => Promise.resolve(PACK),
          fetchLocal: () => Promise.reject(new Error("503")),
        }
      );

      expect(info).toHaveBeenCalledWith(
        expect.stringContaining("the OS's own copy could not be used (503)")
      );
    } finally {
      info.mockRestore();
    }
  });

  it("uses the address too when the OS's own copy does not match the catalog's sha256", async () => {
    const services = servicesWith();

    services.fetchLocal.mockRejectedValueOnce(
      new Error("the downloaded pack does not match the catalog's checksum")
    );

    await expect(
      fetchCatalogBytes(
        ENTRY,
        catalogSourcePlan(ENTRY, { builtIn: true }),
        services
      )
    ).resolves.toMatchObject({ bytes: PACK, options: { source: "autonomi" } });
    expect(services.log).toHaveBeenCalledWith(
      expect.stringContaining("does not match the catalog's checksum")
    );
  });

  it.each([false, true])(
    "refuses network bytes that do not match the catalog's sha256 (shipped %p)",
    async (builtIn) => {
      const services = servicesWith(() => Promise.resolve(OTHER_BYTES));

      if (builtIn) services.fetchLocal.mockRejectedValueOnce(new Error("503"));

      await expect(
        fetchCatalogBytes(
          ENTRY,
          catalogSourcePlan(ENTRY, { builtIn }),
          services
        )
      ).rejects.toThrow(
        "the pack from the Autonomi network does not match the catalog's checksum"
      );
      expect(services.fetchLocal).toHaveBeenCalledTimes(builtIn ? 1 : 0);
    }
  );

  it.each([
    ["the network cannot be reached", UNREACHABLE],
    ["nothing is at the address", downloadError("not-found")],
    ["a cancel", Object.assign(new Error("cancelled"), { name: "AbortError" })],
    ["another failure", new Error("boom")],
  ])(
    "lets the network's failure stand for a shipped app whose own copy cannot be used: %s",
    async (_label, failure) => {
      const services = servicesWith(() => Promise.reject(failure));

      services.fetchLocal.mockRejectedValueOnce(new Error("503"));

      await expect(
        fetchCatalogBytes(
          ENTRY,
          catalogSourcePlan(ENTRY, { builtIn: true }),
          services
        )
      ).rejects.toBe(failure);
      expect(services.fetchLocal).toHaveBeenCalledTimes(1);
    }
  );

  it("shows the network's error for an app the OS does not ship", async () => {
    const services = servicesWith(() => Promise.reject(UNREACHABLE));

    await expect(
      fetchCatalogBytes(
        ENTRY,
        catalogSourcePlan(ENTRY, { builtIn: false }),
        services
      )
    ).rejects.toBe(UNREACHABLE);
    expect(services.fetchLocal).not.toHaveBeenCalled();
  });

  it("uses only the OS's own copy when that is the plan", async () => {
    const services = servicesWith();

    await expect(
      fetchCatalogBytes(LOCAL_ENTRY, { kind: "local" }, services)
    ).resolves.toStrictEqual({
      bytes: PACK,
      options: {
        expectedPublisherKey: KEY,
        source: "bundled",
        sourceRef: "/packs/paint.zip",
      },
    });
    expect(services.download).not.toHaveBeenCalled();
  });

  it("fetches nothing for an app that is not on the network yet", async () => {
    const services = servicesWith();

    await expect(
      fetchCatalogBytes(LOCAL_ENTRY, { kind: "unpublished" }, services)
    ).rejects.toThrow(UNPUBLISHED_REASON);
    expect(services.download).not.toHaveBeenCalled();
    expect(services.fetchLocal).not.toHaveBeenCalled();
  });
});

describe("checkCatalogHash", () => {
  it("passes bytes with the catalog's sha256", async () => {
    await expect(checkCatalogHash(ENTRY, PACK)).resolves.toBeUndefined();
  });

  it("refuses empty bytes and other bytes", async () => {
    await expect(checkCatalogHash(ENTRY, new Uint8Array(0))).rejects.toThrow(
      "the pack is empty"
    );
    await expect(checkCatalogHash(ENTRY, OTHER_BYTES)).rejects.toThrow(
      "the downloaded pack does not match the catalog's checksum"
    );
  });
});

describe("fetchCatalogPack", () => {
  it("returns the bytes when they match the catalog's sha256", async () => {
    const fetchPack = jest.fn((_url: string) =>
      Promise.resolve(response(PACK))
    );

    await expect(fetchCatalogPack(ENTRY, fetchPack)).resolves.toStrictEqual(
      PACK
    );
    expect(fetchPack).toHaveBeenCalledWith("/packs/paint.zip");
  });

  it("tells how much has arrived as it reads, and still checks the bytes", async () => {
    const chunks = [PACK.slice(0, 3), PACK.slice(3)];
    const body = {
      getReader: () => ({
        read: () =>
          Promise.resolve(
            chunks.length > 0
              ? { done: false, value: chunks.shift() }
              : { done: true, value: undefined }
          ),
      }),
    };
    const steps: [number, number][] = [];
    const fetchPack = jest.fn((_url: string) =>
      Promise.resolve({
        body,
        headers: new Headers({ "content-length": String(PACK.length) }),
        ok: true,
        status: 200,
      } as unknown as Response)
    );

    await expect(
      fetchCatalogPack(ENTRY, fetchPack, (loaded, total) =>
        steps.push([loaded, total])
      )
    ).resolves.toStrictEqual(PACK);
    expect(steps).toStrictEqual([
      [0, PACK.length],
      [3, PACK.length],
      [PACK.length, PACK.length],
    ]);
  });

  it("revalidates the zip by default, so an older build's copy is not used", async () => {
    const realFetch = window.fetch;
    const fetchPack = jest.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(response(PACK))
    );

    window.fetch = fetchPack as unknown as typeof fetch;

    try {
      await fetchCatalogPack(ENTRY);
    } finally {
      window.fetch = realFetch;
    }

    expect(fetchPack).toHaveBeenCalledWith("/packs/paint.zip", {
      cache: "no-cache",
    });
  });

  it.each([
    [response(PACK, 404), "the pack could not be downloaded (HTTP 404)"],
    [response(new Uint8Array(0)), "the pack is empty"],
    [
      response(Uint8Array.from([...PACK, 0])),
      "the downloaded pack does not match the catalog's checksum",
    ],
  ])("refuses a bad download (%#)", async (reply, message) => {
    await expect(
      fetchCatalogPack(ENTRY, () => Promise.resolve(reply))
    ).rejects.toThrow(message);
  });
});

describe("install options", () => {
  it("installs the OS's own copy as bundled, signed by the catalog's key", () => {
    expect(localInstallOptions(ENTRY)).toStrictEqual({
      expectedPublisherKey: KEY,
      source: "bundled",
      sourceRef: "/packs/paint.zip",
    });
    expect(localInstallOptions({ packUrl: "/packs/x.zip" })).not.toHaveProperty(
      "expectedPublisherKey"
    );
  });

  it("installs the network copy as autonomi with its address, signed by the catalog's key", () => {
    expect(networkInstallOptions(ENTRY, ADDRESS)).toStrictEqual({
      expectedPublisherKey: KEY,
      source: "autonomi",
      sourceRef: ADDRESS,
    });
  });
});
