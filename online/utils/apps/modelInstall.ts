import {
  type AutonomiDownloadOptions,
  downloadFromAutonomi,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import {
  cachedModelFiles,
  modelFileBucket,
  modelFileUrl,
} from "utils/apps/modelConfig";
import {
  downloadBytes,
  isArchiveEntry,
  type ModelArchiveEntry,
  type ModelEntry,
  type ModelFile,
  modelLicenceFile,
  type ModelManifest,
  unsignedModelManifest,
  type VerifiedModelPack,
} from "utils/apps/modelPack";
import {
  type InstalledModel,
  keptBytes,
  type ModelRecords,
  modelRecords,
} from "utils/apps/modelStore";
import { canonicalJson } from "utils/apps/signature";
import { formatStorageSize } from "utils/apps/storageLimit";
import { readZipFiles } from "utils/zipFunctions";


export const MODEL_INSTALL_ERROR_NAME = "ModelInstallError";
export const MODEL_LICENCE_IN_PART_ERROR_NAME = "ModelLicenceInPartError";
export const MODEL_SHA256_HEADER = "X-Model-SHA256";
export const MODEL_FILE_ATTEMPTS = 3;
export const MODEL_RETRY_DELAYS_MS: readonly number[] = [2000, 5000];
const ESTIMATE_AFTER_MS = 3000;
export const PERSIST_WAIT_MS = 10_000;
const NOT_RETRIED: ReadonlySet<string> = new Set([
  "invalid-address",
  "off",
  "too-large",
  "unsupported",
]);

const NO_CACHE_TEXT =
  "This browser does not let the OS keep a model: it has no Cache Storage here (the OS must be opened over HTTPS or from localhost)";
const NO_CRYPTO_TEXT =
  "This browser cannot check the model's files here: it has no Web Crypto (the OS must be opened over HTTPS or from localhost)";
const BUSY_TEXT =
  "Another model is being installed; one install runs at a time";

export type ModelInstallServices = {
  caches?: Pick<CacheStorage, "open">;
  download: (
    address: string,
    options: Pick<AutonomiDownloadOptions, "maxBytes" | "onProgress" | "signal">
  ) => Promise<Uint8Array>;
  estimate?: () => Promise<
    Partial<Pick<StorageEstimate, "quota" | "usage">> | undefined
  >;
  now: () => number;
  persist: () => Promise<unknown> | void;
  records: ModelRecords;
  subtle?: Pick<SubtleCrypto, "digest">;
  unzip?: (part: Uint8Array) => Promise<Map<string, Uint8Array>>;
  wait: (ms: number) => Promise<void>;
};

export type ModelInstallProgress = {
  bytesDone: number;
  connecting: boolean;
  file: string;
  fileCount: number;
  fileIndex: number;
  part?: { count: number; index: number };
  rate: number;
  secondsLeft?: number;
  totalBytes: number;
};

export type ModelInstallFailure = {
  file?: string;
  id: string;
  message: string;
  room?: boolean;
};

export type ModelInstallSnapshot = {
  active?: {
    cancelling: boolean;
    id: string;
    name: string;
    pausing: boolean;
    progress: ModelInstallProgress;
  };
  failure?: ModelInstallFailure;
  installed?: string;
};

export type ModelInstallOutcome =
  "cancelled" | "failed" | "installed" | "paused";

export type ModelInstaller = {
  cancel: (id: string) => Promise<number>;
  getSnapshot: () => ModelInstallSnapshot;
  install: (pack: VerifiedModelPack) => Promise<ModelInstallOutcome>;
  missingFiles: (manifest: ModelManifest) => Promise<number>;
  pause: () => void;
  readLicence: (manifest: ModelManifest) => Promise<string>;
  remove: (id: string) => Promise<number>;
  subscribe: (listener: () => void) => () => void;
};

export const modelInstallError = (
  message: string,
  cause?: unknown,
  file?: string
): Error & { file?: string } =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { name: MODEL_INSTALL_ERROR_NAME, ...(file !== undefined && { file }) }
  );

export type ModelRoom = {
  inUse: number;
  needed: number;
  quota: number;
  resuming: boolean;
};

export const noRoomText = ({
  inUse,
  needed,
  quota,
  resuming,
}: ModelRoom): string =>
  `This browser allows about ${formatStorageSize(quota)} for the OS${
    quota >= needed ? `, ${formatStorageSize(inUse)} of it in use` : ""
  }; ${resuming ? "the rest of the model needs" : "the model needs"} ${formatStorageSize(needed)}`;

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === "AbortError";

const cancelledError = (): Error =>
  Object.assign(new Error("The install was cancelled"), {
    name: "AbortError",
  });

export const modelContentType = (path: string): string => {
  const name = path.slice(path.lastIndexOf("/") + 1);

  if (name.endsWith(".json")) return "application/json";
  if (name.endsWith(".wasm")) return "application/wasm";
  if (!name.includes(".") || name.endsWith(".txt")) {
    return "text/plain; charset=utf-8";
  }

  return "application/octet-stream";
};

export const modelFileResponse = (
  file: ModelFile,
  bytes: Uint8Array,
  address: string
): Response =>
  new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "Content-Length": String(file.size),
      "Content-Type": modelContentType(file.path),
      [MODEL_SHA256_HEADER]: file.sha256,
      "X-Autonomi-Address": address,
    },
  });

export const isKeptResponse = (
  response: Response | undefined,
  file: Pick<ModelFile, "sha256" | "size">
): response is Response =>
  response !== undefined &&
  response.headers.get("Content-Length") === String(file.size) &&
  response.headers.get(MODEL_SHA256_HEADER) === file.sha256;

const toHex = (buffer: ArrayBuffer): string =>
  [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

const sameModel = (a: ModelManifest, b: ModelManifest): boolean =>
  canonicalJson(unsignedModelManifest(a)) ===
  canonicalJson(unsignedModelManifest(b));

const reasonOf = (error: unknown): string => {
  const message = error instanceof Error ? error.message : "";

  return message ? message.replace(/\.$/, "") : "unknown error";
};

type Run = {
  cancelling: boolean;
  controller: AbortController;
  finished?: Promise<ModelInstallOutcome>;
  id: string;
  name: string;
  pausing: boolean;
  removed: number;
};

export const createModelInstaller = ({
  caches: cacheStorage,
  download,
  estimate,
  now,
  persist,
  records,
  subtle,
  unzip = readZipFiles,
  wait,
}: ModelInstallServices): ModelInstaller => {
  const listeners = new Set<() => void>();
  let snapshot: ModelInstallSnapshot = {};
  let current: Run | undefined;

  const emit = (next: ModelInstallSnapshot): void => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  const bucketOf = (file: ModelFile): Promise<Cache> => {
    if (!cacheStorage) throw modelInstallError(NO_CACHE_TEXT);

    return cacheStorage.open(modelFileBucket(file));
  };

  const sha256Of = async (bytes: Uint8Array): Promise<string> => {
    if (!subtle) throw modelInstallError(NO_CRYPTO_TEXT);

    return toHex(
      await subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>)
    );
  };

  const isKept = async (
    manifest: ModelManifest,
    file: ModelFile
  ): Promise<boolean> =>
    isKeptResponse(
      await (await bucketOf(file)).match(modelFileUrl(manifest, file.path)),
      file
    );

  const deleteFiles = async (
    manifest: ModelManifest,
    paths: Iterable<string>
  ): Promise<number> => {
    const wanted = new Set(paths);
    let freed = 0;

    for (const file of cachedModelFiles(manifest)) {
      if (wanted.has(file.path)) {
        // eslint-disable-next-line no-await-in-loop
        const cache = await bucketOf(file);

        // eslint-disable-next-line no-await-in-loop
        if (await cache.delete(modelFileUrl(manifest, file.path))) {
          freed += file.size;
        }
      }
    }

    return freed;
  };

  const fetchEntry = async (
    file: ModelEntry,
    signal: AbortSignal,
    onProgress: AutonomiDownloadOptions["onProgress"]
  ): Promise<Uint8Array> => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        return await download(file.address, {
          maxBytes: file.size,
          onProgress,
          signal,
        });
      } catch (error) {
        if (signal.aborted || isAbortError(error)) throw cancelledError();

        const mendable =
          !isAutonomiDownloadError(error) || !NOT_RETRIED.has(error.reason);

        if (attempt >= MODEL_FILE_ATTEMPTS || !mendable) {
          throw modelInstallError(
            `${file.path} could not be downloaded: ${reasonOf(error)}`,
            error,
            file.path
          );
        }

        // eslint-disable-next-line no-await-in-loop
        await new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => resolve(), { once: true });
          wait(MODEL_RETRY_DELAYS_MS[attempt - 1] ?? 0).then(() => resolve());
        });

        if (signal.aborted) throw cancelledError();
      }
    }
  };

  const askToPersist = async (): Promise<void> => {
    try {
      await Promise.race([persist(), wait(PERSIST_WAIT_MS)]);
    } catch {
      // empty
    }
  };

  const checkRoom = async (
    needed: number,
    freed: number,
    resuming: boolean
  ): Promise<void> => {
    let room: Awaited<ReturnType<NonNullable<typeof estimate>>>;

    try {
      room = await estimate?.();
    } catch {
      return;
    }

    const quota = room?.quota;
    const usage = room?.usage ?? 0;

    if (
      typeof quota !== "number" ||
      !Number.isFinite(quota) ||
      quota <= 0 ||
      !Number.isFinite(usage)
    ) {
      return;
    }

    const inUse = Math.max(0, usage - freed);

    if (quota - inUse >= needed) return;

    throw Object.assign(
      modelInstallError(noRoomText({ inUse, needed, quota, resuming })),
      { room: true }
    );
  };

  const unpack = async (
    part: ModelArchiveEntry,
    bytes: Uint8Array
  ): Promise<Map<string, Uint8Array>> => {
    let files: Map<string, Uint8Array>;

    try {
      files = await unzip(bytes);
    } catch (error) {
      throw modelInstallError(
        `${part.path} could not be unpacked: ${reasonOf(error)}`,
        error,
        part.path
      );
    }

    if (files.size === 0) {
      throw modelInstallError(
        `${part.path} could not be unpacked: it holds no files`,
        undefined,
        part.path
      );
    }

    return files;
  };

  const runInstall = async (
    { manifest, publisherKey }: VerifiedModelPack,
    run: Readonly<Run>
  ): Promise<{ outcome: ModelInstallOutcome; removed?: number }> => {
    const runStarted = now();
    const kept = cachedModelFiles(manifest);
    const totalBytes = downloadBytes(manifest);
    let record: InstalledModel | undefined = await records.get(manifest.id);
    const replaced =
      record && !sameModel(record.manifest, manifest) ? record : undefined;

    if (replaced) record = undefined;

    const keptBefore = new Set(record?.done);

    await askToPersist();
    await checkRoom(
      kept.reduce(
        (total, { path, size }) =>
          keptBefore.has(path) ? total : total + size,
        0
      ),
      replaced ? keptBytes(replaced) : 0,
      keptBefore.size > 0
    );

    if (replaced) {
      await deleteFiles(replaced.manifest, replaced.done);
      await records.delete(replaced.id);
    }

    const startedAt = record?.startedAt ?? runStarted;
    const installedBefore = record?.installedAt;
    const done = new Set(record?.done);
    const parts = manifest.files.filter(isArchiveEntry);
    let doneBytes = 0;
    let received = 0;
    const save = async (complete = false): Promise<void> => {
      const at = now();

      record = {
        done: kept.map(({ path }) => path).filter((path) => done.has(path)),
        id: manifest.id,
        ...(complete && { installedAt: installedBefore ?? at }),
        kind: "model",
        manifest,
        publisherKey,
        startedAt,
        updatedAt: at,
      };
      await records.put(record);
    };
    const report = (
      entry: ModelEntry,
      entryLoaded: number,
      connecting: boolean,
      storing = false
    ): void => {
      const elapsed = now() - runStarted;
      const arrived = received + entryLoaded;
      const rate = elapsed > 0 ? (arrived * 1000) / elapsed : 0;
      const bytesDone = Math.min(totalBytes, doneBytes + entryLoaded);
      const partIndex =
        isArchiveEntry(entry) && !storing ? parts.indexOf(entry) + 1 : 0;

      emit({
        active: {
          cancelling: run.cancelling,
          id: run.id,
          name: run.name,
          pausing: run.pausing,
          progress: {
            bytesDone,
            connecting,
            file: entry.path,
            fileCount: kept.length,
            fileIndex: Math.min(kept.length, done.size + 1),
            ...(partIndex > 0 && {
              part: { count: parts.length, index: partIndex },
            }),
            rate,
            ...(rate > 0 &&
              elapsed >= ESTIMATE_AFTER_MS && {
                secondsLeft: Math.ceil((totalBytes - bytesDone) / rate),
              }),
            totalBytes,
          },
        },
      });
    };
    const keep = async (
      file: ModelFile,
      bytes: Uint8Array,
      address: string,
      named: string
    ): Promise<void> => {
      if (bytes.length !== file.size) {
        throw modelInstallError(
          `${named} is not the size its model pack gives, so it was not kept`,
          undefined,
          file.path
        );
      }
      if ((await sha256Of(bytes)) !== file.sha256) {
        throw modelInstallError(
          `${named} does not match its checksum, so it was not kept`,
          undefined,
          file.path
        );
      }

      try {
        const bucket = await bucketOf(file);

        await bucket.put(
          modelFileUrl(manifest, file.path),
          modelFileResponse(file, bytes, address)
        );
      } catch (error) {
        throw modelInstallError(
          (error as Error | undefined)?.name === "QuotaExceededError"
            ? `There is not enough room in this browser's storage for ${file.path}`
            : `${file.path} could not be kept in this browser's storage`,
          error,
          file.path
        );
      }

      done.add(file.path);
      await save();
    };

    await save();

    try {
      for (const entry of manifest.files) {
        if (run.cancelling) throw cancelledError();
        if (run.pausing) return { outcome: "paused" };

        report(entry, 0, false);

        const files = isArchiveEntry(entry) ? entry.members : [entry];
        // eslint-disable-next-line no-await-in-loop
        const keptNow = await Promise.all(
          files.map((file) => isKept(manifest, file))
        );
        const missing = files.filter((_, at) => !keptNow[at]);
        const known = done.size;

        files.forEach(({ path }, at) => {
          if (keptNow[at]) done.add(path);
          else done.delete(path);
        });
        // eslint-disable-next-line no-await-in-loop
        if (done.size !== known) await save();

        if (missing.length > 0) {
          report(entry, 0, true);

          // eslint-disable-next-line no-await-in-loop
          const bytes = await fetchEntry(
            entry,
            run.controller.signal,
            (progress) => {
              if (progress.phase === "downloading") {
                report(entry, progress.loaded, false);
              } else {
                report(entry, 0, true);
              }
            }
          );

          if (isArchiveEntry(entry)) {
            if (bytes.length !== entry.size) {
              throw modelInstallError(
                `${entry.path} is not the size its model pack gives, so nothing of it was kept`,
                undefined,
                entry.path
              );
            }
            // eslint-disable-next-line no-await-in-loop
            if ((await sha256Of(bytes)) !== entry.sha256) {
              throw modelInstallError(
                `${entry.path} does not match its checksum, so nothing of it was kept`,
                undefined,
                entry.path
              );
            }

            // eslint-disable-next-line no-await-in-loop
            const members = await unpack(entry, bytes);

            report(entry, entry.size, false, true);

            for (const member of missing) {
              if (run.cancelling) throw cancelledError();

              const data = members.get(member.path);

              if (!data) {
                throw modelInstallError(
                  `${member.path} is not in ${entry.path}, so it was not kept`,
                  undefined,
                  member.path
                );
              }

              // eslint-disable-next-line no-await-in-loop
              await keep(
                member,
                data,
                entry.address,
                `${member.path} (in ${entry.path})`
              );
              report(entry, entry.size, false, true);
            }
          } else {
            // eslint-disable-next-line no-await-in-loop
            await keep(entry, bytes, entry.address, entry.path);
          }

          received += entry.size;
        }

        doneBytes += entry.size;
      }

      if (run.cancelling) throw cancelledError();

      await save(true);

      return { outcome: "installed" };
    } catch (error) {
      if (!run.cancelling) throw error;

      const removed = await deleteFiles(manifest, done);

      await records.delete(manifest.id);

      return { outcome: "cancelled", removed };
    }
  };

  const install = (pack: VerifiedModelPack): Promise<ModelInstallOutcome> => {
    if (current) return Promise.reject(modelInstallError(BUSY_TEXT));
    if (!cacheStorage) return Promise.reject(modelInstallError(NO_CACHE_TEXT));
    if (!subtle) return Promise.reject(modelInstallError(NO_CRYPTO_TEXT));

    const { manifest } = pack;
    const run: Run = {
      cancelling: false,
      controller: new AbortController(),
      id: manifest.id,
      name: manifest.name,
      pausing: false,
      removed: 0,
    };
    const [first] = manifest.files;
    const partCount = manifest.files.filter(isArchiveEntry).length;

    current = run;
    emit({
      active: {
        cancelling: false,
        id: manifest.id,
        name: manifest.name,
        pausing: false,
        progress: {
          bytesDone: 0,
          connecting: false,
          file: first.path,
          fileCount: cachedModelFiles(manifest).length,
          fileIndex: 1,
          ...(isArchiveEntry(first) && {
            part: { count: partCount, index: 1 },
          }),
          rate: 0,
          totalBytes: downloadBytes(manifest),
        },
      },
    });

    const finished = (async (): Promise<ModelInstallOutcome> => {
      try {
        const { outcome, removed = 0 } = await runInstall(pack, run);

        run.removed = removed;
        emit(outcome === "installed" ? { installed: manifest.id } : {});

        return outcome;
      } catch (error) {
        const { file, room } = error as { file?: unknown; room?: unknown };

        emit({
          failure: {
            ...(typeof file === "string" && { file }),
            id: manifest.id,
            message: reasonOf(error),
            ...(room === true && { room: true }),
          },
        });

        return "failed";
      } finally {
        current = undefined;
      }
    })();

    run.finished = finished;

    return finished;
  };

  const pause = (): void => {
    if (!current || current.pausing) return;

    current.pausing = true;

    const { active } = snapshot;

    if (active) emit({ active: { ...active, pausing: true } });
  };

  const remove = async (id: string): Promise<number> => {
    if (current?.id === id) {
      throw modelInstallError(
        "It is being installed: cancel the install instead"
      );
    }

    const record = await records.get(id);

    if (!record) return 0;

    const freed = await deleteFiles(record.manifest, record.done);

    await records.delete(id);
    if (snapshot.failure?.id === id) emit({});

    return freed;
  };

  const cancel = async (id: string): Promise<number> => {
    const running = current;

    if (running?.id !== id) return remove(id);

    running.cancelling = true;
    running.controller.abort(cancelledError());

    const { active } = snapshot;

    if (active) emit({ active: { ...active, cancelling: true } });

    await running.finished;

    return running.removed;
  };

  const missingFiles = async (manifest: ModelManifest): Promise<number> => {
    const files = cachedModelFiles(manifest);

    if (!cacheStorage) return files.length;

    const kept = await Promise.all(files.map((file) => isKept(manifest, file)));

    return kept.filter((one) => !one).length;
  };

  const readLicence = async (manifest: ModelManifest): Promise<string> => {
    const licence = modelLicenceFile(manifest);

    if (!licence) {
      throw modelInstallError("The model pack names no licence file");
    }

    const { entry, file } = licence;
    let bytes: Uint8Array | undefined;

    if (cacheStorage) {
      const cached = await (
        await bucketOf(file)
      ).match(modelFileUrl(manifest, file.path));

      if (isKeptResponse(cached, file)) {
        bytes = new Uint8Array(await cached.arrayBuffer());
      }
    }

    if (!bytes && isArchiveEntry(entry)) {
      throw Object.assign(
        modelInstallError(
          `Its text comes with the model's download (in ${entry.path}): it is shown here once the model is installed`
        ),
        { name: MODEL_LICENCE_IN_PART_ERROR_NAME }
      );
    }

    bytes ??= await download(entry.address, { maxBytes: file.size });

    if (bytes.length !== file.size || (await sha256Of(bytes)) !== file.sha256) {
      throw modelInstallError(
        "The licence file does not match its checksum, so it is not shown"
      );
    }

    return new TextDecoder().decode(bytes);
  };

  return {
    cancel,
    getSnapshot: () => snapshot,
    install,
    missingFiles,
    pause,
    readLicence,
    remove,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
};

const persistStorage = async (): Promise<void> => {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // empty
  }
};

const estimateStorage = async (): Promise<StorageEstimate | undefined> =>
  typeof navigator === "undefined"
    ? undefined
    : navigator.storage?.estimate?.();

let installer: ModelInstaller | undefined;

export const modelInstaller = (): ModelInstaller => {
  installer ??= createModelInstaller({
    caches: typeof caches === "undefined" ? undefined : caches,
    download: downloadFromAutonomi,
    estimate: estimateStorage,
    now: Date.now,
    persist: persistStorage,
    records: modelRecords,
    subtle: typeof crypto === "object" && crypto ? crypto.subtle : undefined,
    wait: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
  });

  return installer;
};
