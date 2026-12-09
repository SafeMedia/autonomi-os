import { cachedModelFiles } from "utils/apps/modelConfig";
import { type ModelManifest, parseModelManifest } from "utils/apps/modelPack";
import { MODELS_STORE, openAppsDb } from "utils/apps/packStore";
import { isPublisherKey } from "utils/apps/signature";


export const MODELS_CHANGED_EVENT = "autonomi-models-change";

export type InstalledModel = {
  done: string[];
  id: string;
  installedAt?: number;
  kind: "model";
  manifest: ModelManifest;
  publisherKey: string;
  startedAt: number;
  updatedAt: number;
};

export type ModelRecords = {
  delete: (id: string) => Promise<void>;
  get: (id: string) => Promise<InstalledModel | undefined>;
  list: () => Promise<InstalledModel[]>;
  put: (record: InstalledModel) => Promise<void>;
};

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export const toInstalledModel = (
  value: unknown
): InstalledModel | undefined => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }

  const {
    done,
    id,
    installedAt,
    kind,
    manifest,
    publisherKey,
    startedAt,
    updatedAt,
  } = value as Record<string, unknown>;
  let checked: ModelManifest;

  try {
    checked = parseModelManifest(manifest);
  } catch {
    return undefined;
  }

  const paths = new Set(cachedModelFiles(checked).map(({ path }) => path));

  if (
    kind !== "model" ||
    id !== checked.id ||
    !isPublisherKey(publisherKey) ||
    publisherKey !== checked.signature.publicKey ||
    !Array.isArray(done) ||
    !done.every((path) => typeof path === "string" && paths.has(path)) ||
    new Set(done).size !== done.length ||
    !isTime(startedAt) ||
    !isTime(updatedAt) ||
    (installedAt !== undefined &&
      (!isTime(installedAt) || done.length !== paths.size))
  ) {
    return undefined;
  }

  return {
    done: [...(done as string[])],
    id: checked.id,
    ...(installedAt !== undefined && { installedAt }),
    kind: "model",
    manifest: checked,
    publisherKey,
    startedAt,
    updatedAt,
  };
};

export const isModelInstalled = (
  record: Pick<InstalledModel, "installedAt">
): boolean => record.installedAt !== undefined;

export const keptBytes = ({
  done,
  manifest,
}: Pick<InstalledModel, "done" | "manifest">): number => {
  const kept = new Set(done);

  return cachedModelFiles(manifest).reduce(
    (total, { path, size }) => (kept.has(path) ? total + size : total),
    0
  );
};

const announce = (id: string): void => {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent<{ id: string }>(MODELS_CHANGED_EVENT, { detail: { id } })
  );
};

export const modelRecords: ModelRecords = {
  delete: async (id) => {
    const db = await openAppsDb();

    await db.delete(MODELS_STORE, id);
    announce(id);
  },
  get: async (id) => {
    const db = await openAppsDb();

    return toInstalledModel(await db.get(MODELS_STORE, id));
  },
  list: async () => {
    const db = await openAppsDb();
    const values: unknown[] = await db.getAll(MODELS_STORE);

    return values
      .map(toInstalledModel)
      .filter((record): record is InstalledModel => record !== undefined);
  },
  put: async (record) => {
    const checked = toInstalledModel(record);

    if (!checked) throw new Error("not a model pack's record");

    const db = await openAppsDb();

    await db.put(MODELS_STORE, checked);
    announce(checked.id);
  },
};

export const listInstalledModels = async (
  records: Pick<ModelRecords, "list"> = modelRecords
): Promise<InstalledModel[]> => {
  try {
    return (await records.list()).filter(isModelInstalled);
  } catch {
    return [];
  }
};
