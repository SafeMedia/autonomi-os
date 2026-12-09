/**
 * @jest-environment node
 */
import { createHash, generateKeyPairSync, sign, webcrypto } from "crypto";
import { zipSync } from "fflate";
import { autonomiDownloadError } from "utils/apps/autonomiSource";
import { MODEL_ORIGIN } from "utils/apps/modelConfig";
import {
  createModelInstaller,
  MODEL_INSTALL_ERROR_NAME,
  MODEL_SHA256_HEADER,
  type ModelInstaller,
  type ModelInstallServices,
  type ModelInstallSnapshot,
  noRoomText,
  PERSIST_WAIT_MS,
} from "utils/apps/modelInstall";
import {
  type ModelManifest,
  parseModelManifest,
  type VerifiedModelPack,
} from "utils/apps/modelPack";
import {
  type InstalledModel,
  listInstalledModels,
  type ModelRecords,
  toInstalledModel,
} from "utils/apps/modelStore";
import { canonicalJson } from "utils/apps/signature";


type Download = ModelInstallServices["download"];
type DownloadCall = { address: string; options: Parameters<Download>[1] };

const BASE = `${MODEL_ORIGIN}/standin-model/resolve/1/`;

const bytesOf = (text: string): Uint8Array =>
  new Uint8Array(Buffer.from(text, "utf8"));

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const address = (index: number): string =>
  createHash("sha256").update(`address ${index}`).digest("hex");

const CONTENTS: { bytes: Uint8Array; path: string; role?: "model_lib" }[] = [
  {
    bytes: bytesOf('{"tokenizer_files":["tokenizer.json"]}'),
    path: "mlc-chat-config.json",
  },
  { bytes: bytesOf('{"records":[]}'), path: "tensor-cache.json" },
  { bytes: bytesOf('{"model":"stand-in"}'), path: "tokenizer.json" },
  { bytes: new Uint8Array(4096).fill(7), path: "params_shard_0.bin" },
  {
    bytes: Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]),
    path: "lib/standin-webgpu.wasm",
    role: "model_lib",
  },
  { bytes: bytesOf("Apache License, Version 2.0 (stand-in)"), path: "LICENSE" },
];

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const PUBLISHER_KEY = publicKey.export({ format: "jwk" }).x as string;

const keptOf = (index: number): Record<string, unknown> => {
  const { bytes, path, role } = CONTENTS[index];

  return {
    path,
    ...(role && { role }),
    sha256: sha256(bytes),
    size: bytes.length,
  };
};

const standInPack = (
  version = "1",
  files: Record<string, unknown>[] = CONTENTS.map((_, index) => ({
    address: address(index),
    ...keptOf(index),
  }))
): VerifiedModelPack => {
  const kept = files.flatMap((entry) =>
    Array.isArray(entry.members)
      ? (entry.members as { size: number }[])
      : [entry as { size: number }]
  );
  const unsigned = {
    engine: {
      contextWindow: 4096,
      lowResource: true,
      modelId: "StandIn-q4f16_1-MLC",
      type: "web-llm",
      vramMB: 100,
      webLlm: "0.2.85",
    },
    files,
    id: "standin-model",
    kind: "model",
    licence: "Apache-2.0",
    licenceFile: "LICENSE",
    name: "Stand-in Model",
    publisher: "Tests",
    totalBytes: kept.reduce((total, { size }) => total + size, 0),
    version,
  };
  const manifest = parseModelManifest({
    ...unsigned,
    signature: {
      algorithm: "ed25519",
      publicKey: PUBLISHER_KEY,
      signature: sign(
        undefined,
        Buffer.from(canonicalJson(unsigned)),
        privateKey
      ).toString("base64url"),
    },
  });

  return { fingerprint: "", manifest, publisherKey: PUBLISHER_KEY };
};

const network = new Map<string, Uint8Array>();
const held = new Map<string, () => void>();
const waiting = new Set<string>();
const failures = new Map<string, Error[]>();
const calls: DownloadCall[] = [];

const abortError = (): Error =>
  Object.assign(new Error("The download was cancelled"), {
    name: "AbortError",
  });

const download: Download = async (where, options) => {
  calls.push({ address: where, options });
  options.onProgress?.({ phase: "connecting" });

  const release = new Promise<void>((resolve, reject) => {
    if (!held.has(where)) {
      resolve();
      return;
    }

    held.set(where, resolve);
    waiting.add(where);
    options.signal?.addEventListener("abort", () => reject(abortError()), {
      once: true,
    });
  });

  await release;

  const failure = failures.get(where)?.shift();

  if (failure) throw failure;

  const bytes = network.get(where);

  if (!bytes) throw autonomiDownloadError("not-found");

  options.onProgress?.({
    loaded: Math.floor(bytes.length / 2),
    phase: "downloading",
    total: bytes.length,
  });

  return new Uint8Array(bytes);
};

type Kept = { body: Uint8Array; headers: Headers };

const buckets = new Map<string, Map<string, Kept>>();

const fakeCaches: Pick<CacheStorage, "open"> = {
  open: (name) => {
    const bucket = buckets.get(name) ?? new Map<string, Kept>();

    buckets.set(name, bucket);

    const cache = {
      delete: (url: string) => Promise.resolve(bucket.delete(url)),
      match: (url: string) => {
        const entry = bucket.get(url);

        return Promise.resolve(
          entry
            ? new Response(entry.body as Uint8Array<ArrayBuffer>, {
                headers: entry.headers,
              })
            : undefined
        );
      },
      put: async (url: string, response: Response) => {
        bucket.set(url, {
          body: new Uint8Array(await response.arrayBuffer()),
          headers: new Headers(response.headers),
        });
      },
    };

    return Promise.resolve(cache as unknown as Cache);
  },
};

const recordsTable = new Map<string, InstalledModel>();

const records: ModelRecords = {
  delete: (id) => {
    recordsTable.delete(id);

    return Promise.resolve();
  },
  get: (id) => Promise.resolve(recordsTable.get(id)),
  list: () => Promise.resolve([...recordsTable.values()]),
  put: (record) => {
    const checked = toInstalledModel(structuredClone(record));

    if (!checked) return Promise.reject(new Error("not a model's record"));

    recordsTable.set(checked.id, checked);

    return Promise.resolve();
  },
};

const clock = { now: 0 };
const wait = jest.fn((_ms: number) => Promise.resolve());

const installerWith = (
  services: Partial<ModelInstallServices> = {}
): ModelInstaller =>
  createModelInstaller({
    caches: fakeCaches,
    download,
    now: () => clock.now,
    persist: jest.fn(),
    records,
    subtle: webcrypto.subtle,
    wait,
    ...services,
  });

const kept = (
  bucket: string,
  path: string
): { body: Uint8Array; headers: Headers } | undefined =>
  buckets.get(bucket)?.get(`${BASE}${path}`);

const keptUrls = (): string[] =>
  [...buckets.values()].flatMap((bucket) => [...bucket.keys()]);

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const hold = (index: number): (() => void) => {
  const where = address(index);

  held.set(where, () => {
    // empty
  });

  return () => {
    const release = held.get(where);

    held.delete(where);
    waiting.delete(where);
    release?.();
  };
};

const reach = async (index: number): Promise<void> => {
  for (let round = 0; round < 200 && !waiting.has(address(index)); round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await tick();
  }

  if (!waiting.has(address(index))) {
    throw new Error(`file ${index} was never asked for`);
  }
};

const reset = (): void => {
  network.clear();
  held.clear();
  waiting.clear();
  failures.clear();
  buckets.clear();
  recordsTable.clear();
  calls.length = 0;
  clock.now = 0;
  wait.mockClear();
  CONTENTS.forEach(({ bytes }, index) => network.set(address(index), bytes));
};

const pausedRecord = (): InstalledModel => ({
  done: ["mlc-chat-config.json"],
  id: "standin-model",
  kind: "model",
  manifest: standInPack().manifest,
  publisherKey: PUBLISHER_KEY,
  startedAt: 1,
  updatedAt: 2,
});

describe("installing a model pack", () => {
  beforeEach(reset);

  it("keeps each file in web-llm's bucket under the model's URL", async () => {
    const outcome = await installerWith().install(standInPack());

    expect(outcome).toBe("installed");
    expect([...(buckets.get("webllm/config")?.keys() ?? [])]).toStrictEqual([
      `${BASE}mlc-chat-config.json`,
    ]);
    expect([...(buckets.get("webllm/wasm")?.keys() ?? [])]).toStrictEqual([
      `${BASE}lib/standin-webgpu.wasm`,
    ]);
    expect([...(buckets.get("webllm/model")?.keys() ?? [])]).toStrictEqual(
      [
        "tensor-cache.json",
        "tokenizer.json",
        "params_shard_0.bin",
        "LICENSE",
      ].map((path) => `${BASE}${path}`)
    );
  });

  it("keeps each file's bytes with its type, length and checksum", async () => {
    await installerWith().install(standInPack());

    const shard = kept("webllm/model", "params_shard_0.bin");

    expect(shard?.body).toStrictEqual(CONTENTS[3].bytes);
    expect(Object.fromEntries(shard?.headers ?? [])).toStrictEqual({
      "content-length": "4096",
      "content-type": "application/octet-stream",
      "x-autonomi-address": address(3),
      "x-model-sha256": sha256(CONTENTS[3].bytes),
    });
    expect(
      kept("webllm/wasm", "lib/standin-webgpu.wasm")?.headers.get(
        "Content-Type"
      )
    ).toBe("application/wasm");
    expect(
      kept("webllm/config", "mlc-chat-config.json")?.headers.get("Content-Type")
    ).toBe("application/json");
    expect(kept("webllm/model", "LICENSE")?.headers.get("Content-Type")).toBe(
      "text/plain; charset=utf-8"
    );
  });

  it("downloads each file once from its address, capped at its size", async () => {
    await installerWith().install(standInPack());

    expect(
      calls.map(({ address: where, options }) => [where, options.maxBytes])
    ).toStrictEqual(
      CONTENTS.map(({ bytes }, index) => [address(index), bytes.length])
    );
  });

  it("writes the record the pack store keeps", async () => {
    clock.now = 1000;
    await installerWith().install(standInPack());

    expect(recordsTable.get("standin-model")).toStrictEqual({
      done: CONTENTS.map(({ path }) => path),
      id: "standin-model",
      installedAt: 1000,
      kind: "model",
      manifest: standInPack().manifest,
      publisherKey: PUBLISHER_KEY,
      startedAt: 1000,
      updatedAt: 1000,
    });
    await expect(listInstalledModels(records)).resolves.toHaveLength(1);
  });

  it("refuses a file whose bytes do not match its checksum, keeping nothing of it", async () => {
    network.set(address(3), new Uint8Array(4096).fill(8));

    const installer = installerWith();
    const outcome = await installer.install(standInPack());

    expect(outcome).toBe("failed");
    expect(installer.getSnapshot().failure).toStrictEqual({
      file: "params_shard_0.bin",
      id: "standin-model",
      message:
        "params_shard_0.bin does not match its checksum, so it was not kept",
    });
    expect(kept("webllm/model", "params_shard_0.bin")).toBeUndefined();
    expect(recordsTable.get("standin-model")?.done).toStrictEqual([
      "mlc-chat-config.json",
      "tensor-cache.json",
      "tokenizer.json",
    ]);
    expect(
      calls.filter(({ address: where }) => where === address(3))
    ).toHaveLength(1);
  });

  it("tries a failed file twice more, then stops with the file named", async () => {
    failures.set(address(2), [
      autonomiDownloadError("busy"),
      autonomiDownloadError("unreachable"),
      autonomiDownloadError("timeout"),
    ]);

    const installer = installerWith();

    await expect(installer.install(standInPack())).resolves.toBe("failed");
    expect(
      calls.filter(({ address: where }) => where === address(2))
    ).toHaveLength(3);
    expect(
      wait.mock.calls.filter(([ms]) => ms !== PERSIST_WAIT_MS)
    ).toStrictEqual([[2000], [5000]]);
    expect(installer.getSnapshot().failure).toMatchObject({
      file: "tokenizer.json",
      message:
        "tokenizer.json could not be downloaded: The Autonomi network took too long to answer",
    });
    expect(recordsTable.get("standin-model")?.installedAt).toBeUndefined();
  });

  it("keeps going when a later attempt succeeds", async () => {
    failures.set(address(2), [autonomiDownloadError("busy")]);

    await expect(installerWith().install(standInPack())).resolves.toBe(
      "installed"
    );
    expect(
      calls.filter(({ address: where }) => where === address(2))
    ).toHaveLength(2);
  });

  it("ends the wait between attempts at once when cancelled", async () => {
    failures.set(address(0), [autonomiDownloadError("busy")]);

    const waitedFor: number[] = [];
    const installer = installerWith({
      wait: (ms) => {
        if (ms === PERSIST_WAIT_MS) return Promise.resolve();

        waitedFor.push(ms);

        return new Promise(() => {
          // empty
        });
      },
    });
    const installing = installer.install(standInPack());

    for (let round = 0; round < 50 && waitedFor.length === 0; round += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();
    }

    await installer.cancel("standin-model");

    await expect(installing).resolves.toBe("cancelled");
    expect(waitedFor).toStrictEqual([2000]);
  });

  it("does not try again what cannot succeed", async () => {
    failures.set(address(0), [autonomiDownloadError("off")]);

    const installer = installerWith();

    await expect(installer.install(standInPack())).resolves.toBe("failed");
    expect(calls).toHaveLength(1);
    expect(installer.getSnapshot().failure?.message).toBe(
      "mlc-chat-config.json could not be downloaded: Connections to the Autonomi network are off in Settings › Network"
    );
  });
});

describe("resuming a model's install", () => {
  beforeEach(reset);

  it("skips the files already kept", async () => {
    failures.set(address(3), [
      autonomiDownloadError("busy"),
      autonomiDownloadError("busy"),
      autonomiDownloadError("busy"),
    ]);

    const installer = installerWith();

    await installer.install(standInPack());
    calls.length = 0;

    await expect(installer.install(standInPack())).resolves.toBe("installed");
    expect(calls.map(({ address: where }) => where)).toStrictEqual([
      address(3),
      address(4),
      address(5),
    ]);
  });

  it("takes a file kept before a reload that the record does not list yet", async () => {
    const { manifest } = standInPack();
    const cache = await fakeCaches.open("webllm/config");

    await cache.put(
      `${BASE}mlc-chat-config.json`,
      new Response(CONTENTS[0].bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          "Content-Length": String(CONTENTS[0].bytes.length),
          [MODEL_SHA256_HEADER]: manifest.files[0].sha256,
        },
      })
    );
    await installerWith().install(standInPack());

    expect(calls.map(({ address: where }) => where)).not.toContain(address(0));
    expect(recordsTable.get("standin-model")?.done).toContain(
      "mlc-chat-config.json"
    );
  });

  it("fetches again a kept entry that is not the file (another checksum)", async () => {
    const cache = await fakeCaches.open("webllm/config");

    await cache.put(
      `${BASE}mlc-chat-config.json`,
      new Response(CONTENTS[0].bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          "Content-Length": String(CONTENTS[0].bytes.length),
          [MODEL_SHA256_HEADER]: "0".repeat(64),
        },
      })
    );
    await installerWith().install(standInPack());

    expect(calls.map(({ address: where }) => where)).toContain(address(0));
    expect(
      kept("webllm/config", "mlc-chat-config.json")?.headers.get(
        MODEL_SHA256_HEADER
      )
    ).toBe(sha256(CONTENTS[0].bytes));
  });

  it("counts the files of an installed model the browser cleared", async () => {
    const installer = installerWith();
    const { manifest } = standInPack();

    await expect(installer.missingFiles(manifest)).resolves.toBe(6);

    await installer.install(standInPack());
    buckets.get("webllm/model")?.delete(`${BASE}tokenizer.json`);

    await expect(installer.missingFiles(manifest)).resolves.toBe(1);
  });

  it("fetches again a file the record lists that the browser cleared", async () => {
    const installer = installerWith();

    await installer.install(standInPack());
    buckets.get("webllm/model")?.delete(`${BASE}tokenizer.json`);
    calls.length = 0;

    await expect(installer.install(standInPack())).resolves.toBe("installed");
    expect(calls.map(({ address: where }) => where)).toStrictEqual([
      address(2),
    ]);
  });

  it("replaces what another version of the model kept", async () => {
    const installer = installerWith();

    await installer.install(standInPack("1"));
    await installer.install(standInPack("2"));

    expect(
      keptUrls().filter((url) => url.includes("/resolve/1/"))
    ).toStrictEqual([]);
    expect(
      keptUrls().filter((url) => url.includes("/resolve/2/"))
    ).toHaveLength(6);
    expect(recordsTable.get("standin-model")?.manifest.version).toBe("2");
  });
});

describe("pausing, cancelling and removing a model", () => {
  beforeEach(reset);

  it("says which model it has just kept every file of, until another install starts", async () => {
    const installer = installerWith();

    await expect(installer.install(standInPack())).resolves.toBe("installed");

    const after = installer.getSnapshot();
    const installing = installer.install(standInPack());
    const during = installer.getSnapshot();

    await installing;

    expect(after).toStrictEqual({ installed: "standin-model" });
    expect(during.installed).toBeUndefined();
    expect(during.active?.id).toBe("standin-model");
  });

  it("pauses after the file being fetched, keeping what is done", async () => {
    const letGo = hold(1);
    const installer = installerWith();
    const installing = installer.install(standInPack());

    await reach(1);
    installer.pause();

    expect(installer.getSnapshot().active?.pausing).toBe(true);

    letGo();

    await expect(installing).resolves.toBe("paused");
    expect(recordsTable.get("standin-model")?.done).toStrictEqual([
      "mlc-chat-config.json",
      "tensor-cache.json",
    ]);
    expect(calls).toHaveLength(2);
    expect(installer.getSnapshot()).toStrictEqual({});
  });

  it("cancels at once and removes what it kept, and its record", async () => {
    hold(2);

    const installer = installerWith();
    const installing = installer.install(standInPack());

    await reach(2);

    const removed = installer.cancel("standin-model");

    await expect(installing).resolves.toBe("cancelled");
    await expect(removed).resolves.toBe(
      CONTENTS[0].bytes.length + CONTENTS[1].bytes.length
    );
    expect(calls[2].options.signal?.aborted).toBe(true);
    expect(keptUrls()).toStrictEqual([]);
    expect(recordsTable.has("standin-model")).toBe(false);
  });

  it("cancels a paused install, removing what it kept", async () => {
    failures.set(address(4), [autonomiDownloadError("off")]);

    const installer = installerWith();

    await installer.install(standInPack());
    await expect(installer.cancel("standin-model")).resolves.toBe(
      CONTENTS.slice(0, 4).reduce((total, { bytes }) => total + bytes.length, 0)
    );
    expect(keptUrls()).toStrictEqual([]);
    expect(recordsTable.has("standin-model")).toBe(false);
  });

  it("removes exactly the entries the record lists, and the record", async () => {
    const installer = installerWith();

    await installer.install(standInPack());

    const model = await fakeCaches.open("webllm/model");

    await model.put(
      `${MODEL_ORIGIN}/other/resolve/1/tokenizer.json`,
      new Response("x")
    );
    await model.put(`${BASE}unlisted.bin`, new Response("y"));

    await expect(installer.remove("standin-model")).resolves.toBe(
      CONTENTS.reduce((total, { bytes }) => total + bytes.length, 0)
    );
    expect(keptUrls().toSorted()).toStrictEqual([
      `${MODEL_ORIGIN}/other/resolve/1/tokenizer.json`,
      `${BASE}unlisted.bin`,
    ]);
    expect(recordsTable.has("standin-model")).toBe(false);
  });

  it("will not remove a model while it is being installed", async () => {
    const letGo = hold(0);
    const installer = installerWith();
    const installing = installer.install(standInPack());

    await reach(0);

    await expect(installer.remove("standin-model")).rejects.toMatchObject({
      name: MODEL_INSTALL_ERROR_NAME,
    });

    letGo();
    await installing;
  });
});

describe("a model install's progress", () => {
  beforeEach(reset);

  it("says the file, the bytes, the rate and the time left", async () => {
    const letGo = hold(3);
    const snapshots: ModelInstallSnapshot[] = [];
    const installer = installerWith();
    const unsubscribe = installer.subscribe(() =>
      snapshots.push(installer.getSnapshot())
    );
    const installing = installer.install(standInPack());

    await reach(3);
    clock.now = 4000;
    letGo();
    await installing;
    unsubscribe();

    const before = CONTENTS.slice(0, 3).reduce(
      (total, { bytes }) => total + bytes.length,
      0
    );
    const total = CONTENTS.reduce((sum, { bytes }) => sum + bytes.length, 0);
    const arrived = before + 2048;
    const halfway = snapshots.find(
      ({ active }) =>
        active?.progress.fileIndex === 4 &&
        active.progress.bytesDone === arrived
    );

    expect(halfway?.active?.progress).toStrictEqual({
      bytesDone: arrived,
      connecting: false,
      file: "params_shard_0.bin",
      fileCount: 6,
      fileIndex: 4,
      rate: arrived / 4,
      secondsLeft: Math.ceil((total - arrived) / (arrived / 4)),
      totalBytes: total,
    });
  });

  it("says it is waiting for the network while a file is found", async () => {
    hold(0);

    const installer = installerWith();
    const installing = installer.install(standInPack());

    await reach(0);

    expect(installer.getSnapshot().active).toMatchObject({
      id: "standin-model",
      name: "Stand-in Model",
      progress: { bytesDone: 0, connecting: true, fileIndex: 1 },
    });

    await installer.cancel("standin-model");
    await installing;
  });

  it("runs one install at a time", async () => {
    const letGo = hold(0);
    const installer = installerWith();
    const first = installer.install(standInPack());

    await expect(installer.install(standInPack("2"))).rejects.toMatchObject({
      message: "Another model is being installed; one install runs at a time",
      name: MODEL_INSTALL_ERROR_NAME,
    });

    await reach(0);
    letGo();
    await first;

    await expect(installer.install(standInPack("2"))).resolves.toBe(
      "installed"
    );
  });
});

describe("what a model install needs", () => {
  beforeEach(reset);

  it("refuses without the browser's Cache Storage", async () => {
    await expect(
      installerWith({ caches: undefined }).install(standInPack())
    ).rejects.toMatchObject({
      message: expect.stringMatching(/no Cache Storage here/) as string,
    });
    expect(calls).toHaveLength(0);
  });

  it("asks the browser to keep its storage", async () => {
    const persist = jest.fn();

    await installerWith({ persist }).install(standInPack());

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("asks the browser to keep its storage, then for the room it allows, before anything is downloaded", async () => {
    const order: string[] = [];

    await expect(
      installerWith({
        download: (where, options) => {
          order.push("download");

          return download(where, options);
        },
        estimate: () => {
          order.push("estimate");

          return Promise.resolve({ quota: 10 ** 12, usage: 0 });
        },
        persist: () => {
          order.push("persist");

          return Promise.resolve(true);
        },
      }).install(standInPack())
    ).resolves.toBe("installed");
    expect(order.slice(0, 3)).toStrictEqual([
      "persist",
      "estimate",
      "download",
    ]);
  });

  it("waits for the browser's answer about its storage a while at most", async () => {
    const waitedFor: number[] = [];

    await expect(
      installerWith({
        persist: () =>
          new Promise(() => {
            // empty
          }),
        wait: (ms) => {
          waitedFor.push(ms);

          return Promise.resolve();
        },
      }).install(standInPack())
    ).resolves.toBe("installed");
    expect(waitedFor).toStrictEqual([PERSIST_WAIT_MS]);
  });

  it("refuses a model the browser has no room for, before anything is downloaded or recorded", async () => {
    const needed = standInPack().manifest.totalBytes;
    const installer = installerWith({
      estimate: () => Promise.resolve({ quota: needed - 1, usage: 0 }),
    });

    await expect(installer.install(standInPack())).resolves.toBe("failed");
    expect(installer.getSnapshot().failure).toStrictEqual({
      id: "standin-model",
      message: noRoomText({
        inUse: 0,
        needed,
        quota: needed - 1,
        resuming: false,
      }),
      room: true,
    });
    expect(calls).toHaveLength(0);
    expect(recordsTable.size).toBe(0);
  });

  it("says the browser's quota, what is in use when that leaves no room, and what the model needs", () => {
    const GB = 1024 ** 3;

    expect(
      noRoomText({
        inUse: 0.01 * GB,
        needed: 2.2 * GB,
        quota: 2 * GB,
        resuming: false,
      })
    ).toBe("This browser allows about 2 GB for the OS; the model needs 2.2 GB");
    expect(
      noRoomText({
        inUse: 0.5 * GB,
        needed: 1.9 * GB,
        quota: 2 * GB,
        resuming: false,
      })
    ).toBe(
      "This browser allows about 2 GB for the OS, 512 MB of it in use; the model needs 1.9 GB"
    );
    expect(
      noRoomText({
        inUse: 1.5 * GB,
        needed: 0.75 * GB,
        quota: 2 * GB,
        resuming: true,
      })
    ).toBe(
      "This browser allows about 2 GB for the OS, 1.5 GB of it in use; the rest of the model needs 768 MB"
    );
  });

  it("counts only what a resume still needs", async () => {
    const rest = standInPack().manifest.totalBytes - CONTENTS[0].bytes.length;
    const room = { quota: 0, usage: 0 };
    const installer = installerWith({
      estimate: () => Promise.resolve({ ...room }),
    });

    failures.set(address(1), [autonomiDownloadError("off")]);
    await installer.install(standInPack());
    room.quota = rest - 1;

    const refused = await installer.install(standInPack());
    const { failure } = installer.getSnapshot();

    room.quota = rest;

    expect(refused).toBe("failed");
    expect(failure?.message).toBe(
      noRoomText({ inUse: 0, needed: rest, quota: rest - 1, resuming: true })
    );
    await expect(installer.install(standInPack())).resolves.toBe("installed");
  });

  it("counts what another version of the model kept as freed first, and keeps that version when refused", async () => {
    const needed = standInPack("2").manifest.totalBytes;
    const room = { quota: 0, usage: 0 };
    const installer = installerWith({
      estimate: () => Promise.resolve({ ...room }),
    });

    await installer.install(standInPack("1"));
    room.usage = needed;
    room.quota = needed - 1;

    const refused = await installer.install(standInPack("2"));
    const keptOfOne = keptUrls().filter((url) =>
      url.includes("/resolve/1/")
    ).length;
    const recorded = recordsTable.get("standin-model")?.manifest.version;

    room.quota = needed;

    expect(refused).toBe("failed");
    expect([keptOfOne, recorded]).toStrictEqual([6, "1"]);
    await expect(installer.install(standInPack("2"))).resolves.toBe(
      "installed"
    );
  });

  it.each<[string, NonNullable<ModelInstallServices["estimate"]>]>([
    ["gives no estimate", () => Promise.resolve(undefined)],
    ["gives no quota", () => Promise.resolve({ usage: 5 })],
    ["cannot estimate", () => Promise.reject(new Error("unavailable"))],
  ])("installs where the browser %s", async (_label, estimate) => {
    await expect(
      installerWith({ estimate }).install(standInPack())
    ).resolves.toBe("installed");
  });
});

describe("a model's licence", () => {
  beforeEach(reset);

  it("is downloaded on demand and checked, before the model is installed", async () => {
    const installer = installerWith();
    const { manifest } = standInPack();

    await expect(installer.readLicence(manifest)).resolves.toBe(
      "Apache License, Version 2.0 (stand-in)"
    );
    expect(calls).toStrictEqual([
      { address: address(5), options: { maxBytes: CONTENTS[5].bytes.length } },
    ]);
  });

  it("is read from the cache once the model is installed", async () => {
    const installer = installerWith();

    await installer.install(standInPack());
    calls.length = 0;

    await expect(
      installer.readLicence(standInPack().manifest)
    ).resolves.toMatch(/^Apache License/);
    expect(calls).toHaveLength(0);
  });

  it("is not shown when its bytes do not match", async () => {
    network.set(address(5), bytesOf("Some other licence text, same length!!"));

    await expect(
      installerWith().readLicence(standInPack().manifest)
    ).rejects.toMatchObject({
      message:
        "The licence file does not match its checksum, so it is not shown",
    });
  });
});

const PART_ADDRESS = address(100);

const partBytes = (): Uint8Array =>
  zipSync(
    Object.fromEntries(
      CONTENTS.slice(0, 5).map(({ bytes, path }) => [
        path,
        [bytes, { level: 0 }],
      ])
    )
  );

const partPack = (
  member: (
    file: Record<string, unknown>,
    index: number
  ) => Record<string, unknown> = (file) => file,
  extra: Record<string, unknown>[] = []
): VerifiedModelPack => {
  const zip = partBytes();

  return standInPack("1", [
    {
      address: PART_ADDRESS,
      kind: "archive",
      members: [
        ...CONTENTS.slice(0, 5).map((_, index) => member(keptOf(index), index)),
        ...extra,
      ],
      path: "parts/part-1.zip",
      sha256: sha256(zip),
      size: zip.length,
    },
    { address: address(5), ...keptOf(5) },
  ]);
};

describe("installing a model pack's archive parts", () => {
  beforeEach(() => {
    reset();
    network.set(PART_ADDRESS, partBytes());
  });

  it("downloads the part once, unpacks it, and keeps each member as a plain file", async () => {
    await expect(installerWith().install(partPack())).resolves.toBe(
      "installed"
    );

    expect(
      calls.map(({ address: where, options }) => [where, options.maxBytes])
    ).toStrictEqual([
      [PART_ADDRESS, partBytes().length],
      [address(5), CONTENTS[5].bytes.length],
    ]);
    expect(keptUrls().toSorted()).toStrictEqual(
      CONTENTS.map(({ path }) => `${BASE}${path}`).toSorted()
    );
    expect(kept("webllm/model", "params_shard_0.bin")?.body).toStrictEqual(
      CONTENTS[3].bytes
    );
    expect(
      Object.fromEntries(
        kept("webllm/wasm", "lib/standin-webgpu.wasm")?.headers ?? []
      )
    ).toStrictEqual({
      "content-length": String(CONTENTS[4].bytes.length),
      "content-type": "application/wasm",
      "x-autonomi-address": PART_ADDRESS,
      "x-model-sha256": sha256(CONTENTS[4].bytes),
    });
  });

  it("lists the members as the files kept, never the part", async () => {
    await installerWith().install(partPack());

    expect(recordsTable.get("standin-model")?.done).toStrictEqual(
      CONTENTS.map(({ path }) => path)
    );
  });

  it("refuses a member whose bytes do not match its checksum, keeping the members before it", async () => {
    const installer = installerWith();
    const pack = partPack((file, index) =>
      index === 3 ? { ...file, sha256: "0".repeat(64) } : file
    );

    await expect(installer.install(pack)).resolves.toBe("failed");
    expect(installer.getSnapshot().failure).toStrictEqual({
      file: "params_shard_0.bin",
      id: "standin-model",
      message:
        "params_shard_0.bin (in parts/part-1.zip) does not match its checksum, so it was not kept",
    });
    expect(keptUrls().toSorted()).toStrictEqual(
      ["mlc-chat-config.json", "tensor-cache.json", "tokenizer.json"]
        .map((path) => `${BASE}${path}`)
        .toSorted()
    );
    expect(recordsTable.get("standin-model")?.done).toStrictEqual([
      "mlc-chat-config.json",
      "tensor-cache.json",
      "tokenizer.json",
    ]);
  });

  it("refuses a part whose bytes do not match its checksum, keeping nothing of it", async () => {
    const zip = partBytes();
    const changed = new Uint8Array(zip);

    changed[zip.length - 200] = 255 - changed[zip.length - 200];
    network.set(PART_ADDRESS, changed);

    const installer = installerWith();

    await expect(installer.install(partPack())).resolves.toBe("failed");
    expect(installer.getSnapshot().failure).toMatchObject({
      file: "parts/part-1.zip",
      message:
        "parts/part-1.zip does not match its checksum, so nothing of it was kept",
    });
    expect(keptUrls()).toStrictEqual([]);
  });

  it("refuses a part that does not hold a member it lists", async () => {
    const installer = installerWith();
    const pack = partPack(undefined, [
      { path: "tokenizer_config.json", sha256: "1".repeat(64), size: 2 },
    ]);

    await expect(installer.install(pack)).resolves.toBe("failed");
    expect(installer.getSnapshot().failure?.message).toBe(
      "tokenizer_config.json is not in parts/part-1.zip, so it was not kept"
    );
  });

  it("refuses a part that is not a zip", async () => {
    const notZip = new Uint8Array(partBytes().length).fill(9);

    network.set(PART_ADDRESS, notZip);

    const installer = installerWith();
    const pack = standInPack("1", [
      {
        ...(partPack().manifest.files[0] as unknown as Record<string, unknown>),
        sha256: sha256(notZip),
      },
      { address: address(5), ...keptOf(5) },
    ]);

    await expect(installer.install(pack)).resolves.toBe("failed");
    expect(installer.getSnapshot().failure?.message).toMatch(
      /^parts\/part-1\.zip could not be unpacked: /
    );
  });
});

describe("resuming an install of archive parts", () => {
  beforeEach(() => {
    reset();
    network.set(PART_ADDRESS, partBytes());
  });

  it("does not download again a part whose members are all kept", async () => {
    failures.set(address(5), [autonomiDownloadError("off")]);

    const installer = installerWith();

    await expect(installer.install(partPack())).resolves.toBe("failed");
    calls.length = 0;

    await expect(installer.install(partPack())).resolves.toBe("installed");
    expect(calls.map(({ address: where }) => where)).toStrictEqual([
      address(5),
    ]);
  });

  it("downloads a part again when a member is gone, and keeps only that one", async () => {
    const installer = installerWith();

    await installer.install(partPack());

    const keptConfig = buckets
      .get("webllm/config")
      ?.get(`${BASE}mlc-chat-config.json`);

    buckets.get("webllm/model")?.delete(`${BASE}tokenizer.json`);
    calls.length = 0;

    await expect(installer.install(partPack())).resolves.toBe("installed");
    expect(calls.map(({ address: where }) => where)).toStrictEqual([
      PART_ADDRESS,
    ]);
    expect(kept("webllm/model", "tokenizer.json")?.body).toStrictEqual(
      CONTENTS[2].bytes
    );
    expect(
      buckets.get("webllm/config")?.get(`${BASE}mlc-chat-config.json`)
    ).toBe(keptConfig);
  });

  it("counts the members in its progress, and the part in its bytes", async () => {
    const snapshots: ModelInstallSnapshot[] = [];
    const installer = installerWith();
    const unsubscribe = installer.subscribe(() =>
      snapshots.push(installer.getSnapshot())
    );

    await installer.install(partPack());
    unsubscribe();

    const progress = snapshots.flatMap(({ active }) =>
      active ? [active.progress] : []
    );
    const fetchingLicence = progress.find(({ file }) => file === "LICENSE");

    expect(progress[0]).toMatchObject({ fileCount: 6, fileIndex: 1 });
    expect(fetchingLicence).toMatchObject({
      bytesDone: partBytes().length,
      fileCount: 6,
      fileIndex: 6,
      totalBytes: partBytes().length + CONTENTS[5].bytes.length,
    });
  });

  it("says which part downloads, then counts its files as each is kept", async () => {
    const snapshots: ModelInstallSnapshot[] = [];
    const installer = installerWith();
    const unsubscribe = installer.subscribe(() =>
      snapshots.push(installer.getSnapshot())
    );

    await installer.install(partPack());
    unsubscribe();

    const progress = snapshots.flatMap(({ active }) =>
      active ? [active.progress] : []
    );
    const downloading = progress.filter(({ part }) => part !== undefined);
    const storing = progress.filter(
      ({ file, part }) => file === "parts/part-1.zip" && part === undefined
    );

    expect(downloading.length).toBeGreaterThan(1);
    expect(
      downloading.every(
        ({ file, part }) =>
          file === "parts/part-1.zip" && part?.index === 1 && part.count === 1
      )
    ).toBe(true);
    expect(storing.map(({ fileIndex }) => fileIndex)).toStrictEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(
      progress.find(({ file }) => file === "LICENSE")?.part
    ).toBeUndefined();
  });

  it("removes exactly the members and files the record lists", async () => {
    const installer = installerWith();

    await installer.install(partPack());

    await expect(installer.remove("standin-model")).resolves.toBe(
      CONTENTS.reduce((total, { bytes }) => total + bytes.length, 0)
    );
    expect(keptUrls()).toStrictEqual([]);
  });

  it("counts the members of an installed model the browser cleared", async () => {
    const installer = installerWith();
    const { manifest } = partPack();

    await installer.install(partPack());
    buckets.get("webllm/wasm")?.delete(`${BASE}lib/standin-webgpu.wasm`);

    await expect(installer.missingFiles(manifest)).resolves.toBe(1);
  });
});

describe("a model's record as read back", () => {
  beforeEach(reset);

  it("is kept when it is one", () => {
    expect(toInstalledModel(pausedRecord())).toStrictEqual(pausedRecord());
  });

  it.each<[string, Record<string, unknown>]>([
    ["a file done that the manifest does not list", { done: ["other.bin"] }],
    ["a file done twice", { done: ["LICENSE", "LICENSE"] }],
    ["installed with files missing", { installedAt: 3 }],
    [
      "another key than the manifest's",
      { publisherKey: Buffer.alloc(32, 9).toString("base64url") },
    ],
    ["another id than the manifest's", { id: "other-model" }],
    [
      "a manifest that is not one",
      { manifest: { ...standInPack().manifest, kind: "app" } },
    ],
  ])("is dropped with %s", (_label, change) => {
    expect(toInstalledModel({ ...pausedRecord(), ...change })).toBeUndefined();
  });

  it("is not counted as installed until every file is kept", async () => {
    recordsTable.set("standin-model", pausedRecord());

    await expect(listInstalledModels(records)).resolves.toStrictEqual([]);
    await expect(
      listInstalledModels({
        list: () => Promise.reject(new Error("no IndexedDB")),
      })
    ).resolves.toStrictEqual([]);
  });
});

describe("the stand-in model", () => {
  beforeEach(reset);

  it("is a manifest the OS accepts", () => {
    const { manifest } = standInPack();

    expect(parseModelManifest(manifest)).toStrictEqual<ModelManifest>(manifest);
  });
});
