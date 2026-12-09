import {
  type CatalogEntry,
  isUnpublished,
} from "components/apps/AppStore/functions";
import { type AutonomiDownloadOptions } from "utils/apps/autonomiSource";
import { defaultGrants } from "utils/apps/manifest";
import {
  type VerifiedModelPack,
  verifyModelManifest,
} from "utils/apps/modelPack";
import { MODELS_CHANGED_EVENT } from "utils/apps/modelStore";
import { type InstallOptions } from "utils/apps/packStore";
import { isPublisherKey } from "utils/apps/signature";
import { sha256Hex } from "utils/apps/zip";
import { withBasePath } from "utils/basePath";
import { sayInConsole } from "utils/sayInConsole";


export const CATALOG_CONNECT_TIMEOUT_MS = 20_000;
export type CatalogSourcePlan =
  | { address: string; kind: "autonomi"; shipped: boolean }
  | { address: string; kind: "owner" }
  | { kind: "local" }
  | { kind: "unpublished" };

type PlanEntry = Pick<
  CatalogEntry,
  "autonomi" | "owner" | "publicKey" | "shipped"
>;

export const UNPUBLISHED_REASON = "it is not on the Autonomi network yet";

export const catalogSourcePlan = (
  { autonomi, owner, publicKey, shipped }: PlanEntry,
  { builtIn, pinnedKey }: { builtIn: boolean; pinnedKey?: string }
): CatalogSourcePlan => {
  const pinnedElsewhere = pinnedKey !== undefined && pinnedKey !== publicKey;

  if (owner === true) return { address: autonomi ?? "", kind: "owner" };
  if (isUnpublished({ autonomi, shipped })) return { kind: "unpublished" };
  if (!autonomi) return { kind: "local" };
  if (builtIn && (publicKey === undefined || pinnedElsewhere)) {
    return { kind: "local" };
  }

  return { address: autonomi, kind: "autonomi", shipped: builtIn };
};

export const checkCatalogHash = async (
  { sha256 }: Pick<CatalogEntry, "sha256">,
  bytes: Uint8Array,
  where = "the downloaded pack"
): Promise<void> => {
  if (!sha256) throw new Error("the catalog gives no checksum for the pack");
  if (bytes.length === 0) throw new Error("the pack is empty");
  if ((await sha256Hex(bytes)) !== sha256) {
    throw new Error(`${where} does not match the catalog's checksum`);
  }
};

const readWithProgress = async (
  body: ReadableStream<Uint8Array>,
  total: number,
  onProgress: (loaded: number, total: number) => void
): Promise<Uint8Array> => {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  onProgress(0, total);

  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();

    if (done) break;

    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, Math.max(total, loaded));
  }

  const bytes = new Uint8Array(loaded);
  let at = 0;

  chunks.forEach((chunk) => {
    bytes.set(chunk, at);
    at += chunk.length;
  });

  return bytes;
};

export const fetchCatalogPack = async (
  entry: Pick<CatalogEntry, "packUrl" | "sha256" | "size">,
  fetchPack: (url: string) => Promise<Response> = (url) =>
    fetch(url, { cache: "no-cache" }),
  onProgress?: (loaded: number, total: number) => void
): Promise<Uint8Array> => {
  if (!entry.packUrl) throw new Error("the OS serves no copy of the pack");

  const response = await fetchPack(entry.packUrl);

  if (!response.ok) {
    throw new Error(
      `the pack could not be downloaded (HTTP ${response.status})`
    );
  }

  const bytes =
    onProgress && response.body
      ? await readWithProgress(
          response.body,
          Number(response.headers.get("content-length")) ||
            (entry.size !== undefined && entry.size > 0 ? entry.size : 0),
          onProgress
        )
      : new Uint8Array(await response.arrayBuffer());

  await checkCatalogHash(entry, bytes);

  return bytes;
};

type SourceOptions = Pick<
  InstallOptions,
  "catalogOwner" | "expectedPublisherKey" | "grants" | "source" | "sourceRef"
>;

const keyOf = ({
  publicKey,
}: Pick<CatalogEntry, "publicKey">): Pick<
  InstallOptions,
  "expectedPublisherKey"
> => (publicKey === undefined ? {} : { expectedPublisherKey: publicKey });

export const localInstallOptions = (
  entry: Pick<CatalogEntry, "packUrl" | "publicKey">
): SourceOptions => ({
  ...keyOf(entry),
  source: "bundled",
  ...(entry.packUrl !== undefined && { sourceRef: entry.packUrl }),
});

export const networkInstallOptions = (
  entry: Pick<CatalogEntry, "publicKey">,
  address: string
): SourceOptions => ({
  ...keyOf(entry),
  source: "autonomi",
  sourceRef: address,
});

export const ownerInstallOptions = (
  entry: Pick<CatalogEntry, "manifest" | "publicKey">,
  address: string
): SourceOptions => ({
  ...networkInstallOptions(entry, address),
  catalogOwner: true,
  grants: defaultGrants(entry.manifest),
});

export type CatalogFetchServices = {
  download: (
    address: string,
    options: Pick<AutonomiDownloadOptions, "connectTimeoutMs" | "timeoutMs">
  ) => Promise<Uint8Array>;
  fetchLocal: (
    entry: Pick<CatalogEntry, "packUrl" | "sha256">
  ) => Promise<Uint8Array>;
  log?: (message: string) => void;
};

export type CatalogPack = { bytes: Uint8Array; options: SourceOptions };

type FetchEntry = Pick<
  CatalogEntry,
  "manifest" | "name" | "packUrl" | "publicKey" | "sha256"
>;

const fetchOwnerPack = async (
  entry: FetchEntry,
  address: string,
  download: CatalogFetchServices["download"]
): Promise<CatalogPack> => {
  if (!address || !isPublisherKey(entry.publicKey)) {
    throw new Error(
      "the catalog does not say where and by whom the pack was published"
    );
  }

  const bytes = await download(address, {
    connectTimeoutMs: CATALOG_CONNECT_TIMEOUT_MS,
  });

  if (bytes.length === 0) throw new Error("the pack is empty");

  return { bytes, options: ownerInstallOptions(entry, address) };
};

export const fetchCatalogBytes = async (
  entry: FetchEntry,
  plan: CatalogSourcePlan,
  { download, fetchLocal, log = console.info }: CatalogFetchServices
): Promise<CatalogPack> => {
  const local = async (): Promise<CatalogPack> => ({
    bytes: await fetchLocal(entry),
    options: localInstallOptions(entry),
  });

  if (plan.kind === "owner") {
    return fetchOwnerPack(entry, plan.address, download);
  }
  if (plan.kind === "unpublished") throw new Error(UNPUBLISHED_REASON);
  if (plan.kind === "local") return local();

  if (plan.shipped) {
    try {
      return await local();
    } catch (error) {
      log(
        `${entry.name}: the OS's own copy could not be used (${error instanceof Error ? error.message : String(error)}), so it is fetched from its address`
      );
    }
  }

  const bytes = await download(plan.address, {
    connectTimeoutMs: CATALOG_CONNECT_TIMEOUT_MS,
  });

  await checkCatalogHash(entry, bytes, "the pack from the Autonomi network");

  return { bytes, options: networkInstallOptions(entry, plan.address) };
};


export const MODELS_INDEX_URL = "/packs/models/index.json";
const MAX_MODELS = 50;
const MODEL_ID_PATTERN = /^[\da-z][\d.a-z-]{1,62}$/;

export type ModelIndexEntry = { id: string; publicKey: string };

export type ModelCatalog = {
  failed: boolean;
  leftOut: number;
  models: VerifiedModelPack[];
};

export const parseModelIndex = (value: unknown): ModelIndexEntry[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();

  return value.slice(0, MAX_MODELS).flatMap((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) return [];

    const { id, publicKey } = entry as Partial<ModelIndexEntry>;

    if (
      typeof id !== "string" ||
      !MODEL_ID_PATTERN.test(id) ||
      !isPublisherKey(publicKey) ||
      seen.has(id)
    ) {
      return [];
    }

    seen.add(id);

    return [{ id, publicKey }];
  });
};

type FetchJson = (url: string) => Promise<Response>;

const revalidated: FetchJson = (url) => fetch(url, { cache: "no-cache" });

export const loadModelCatalog = async (
  fetchJson: FetchJson = revalidated,
  verify: typeof verifyModelManifest = verifyModelManifest
): Promise<ModelCatalog> => {
  let index: ModelIndexEntry[];
  let unreadable = 0;

  try {
    const response = await fetchJson(withBasePath(MODELS_INDEX_URL));

    if (response.status === 404) {
      return { failed: false, leftOut: 0, models: [] };
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const listed: unknown = await response.json();

    index = parseModelIndex(listed);
    unreadable = Array.isArray(listed)
      ? Math.min(listed.length, MAX_MODELS) - index.length
      : 0;
  } catch (error) {
    sayInConsole(
      `App Store: the list of models (${MODELS_INDEX_URL}) could not be read: ${(error as Error).message}`
    );

    return { failed: true, leftOut: 0, models: [] };
  }

  if (unreadable > 0) {
    sayInConsole(
      `App Store: ${unreadable} ${unreadable === 1 ? "entry" : "entries"} of the list of models left out: each must be a model id and a publisher key, the id once`
    );
  }

  const models = await Promise.all(
    index.map(async ({ id, publicKey }) => {
      try {
        const response = await fetchJson(
          withBasePath(`/packs/models/${id}.json`)
        );

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const pack = await verify(await response.json(), {
          expectedPublisherKey: publicKey,
        });

        if (pack.manifest.id !== id) {
          throw new Error(`it holds the model "${pack.manifest.id}"`);
        }

        return [pack];
      } catch (error) {
        sayInConsole(
          `App Store: the model ${id} is left out: ${(error as Error).message}`
        );

        return [];
      }
    })
  );
  const verified = models.flat();

  return {
    failed: false,
    leftOut: unreadable + index.length - verified.length,
    models: verified,
  };
};

let catalogRead: Promise<ModelCatalog> | undefined;
let followingModels = false;

export const modelCatalog = (fresh = false): Promise<ModelCatalog> => {
  if (!followingModels && typeof window !== "undefined") {
    followingModels = true;
    window.addEventListener(MODELS_CHANGED_EVENT, () => {
      catalogRead = undefined;
    });
  }

  if (fresh || !catalogRead) {
    const reading = loadModelCatalog();

    catalogRead = reading;
    reading.then(({ failed }) => {
      if (failed && catalogRead === reading) catalogRead = undefined;
    });
  }

  return catalogRead;
};

export const resetModelCatalog = (): void => {
  catalogRead = undefined;
};
