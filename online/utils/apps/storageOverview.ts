import {
  isModelInstalled,
  keptBytes,
  modelRecords,
} from "utils/apps/modelStore";
import { installedPacksSize, listInstalledApps } from "utils/apps/packStore";


export type StorageOverview = {
  apps?: { bytes: number; count: number };
  browser?: { quota: number; usage: number };
  models?: {
    bytes: number;
    list: { bytes: number; installed: boolean; name: string }[];
  };
};

type StorageEstimate = { quota?: number; usage?: number };

const readEstimate = async (): Promise<StorageOverview["browser"]> => {
  try {
    const { storage } = navigator as {
      storage?: { estimate?: () => Promise<StorageEstimate> };
    };
    const estimate = await storage?.estimate?.();
    const { quota, usage } = estimate ?? {};

    return typeof quota === "number" &&
      Number.isFinite(quota) &&
      quota > 0 &&
      typeof usage === "number" &&
      Number.isFinite(usage)
      ? { quota, usage: Math.max(0, usage) }
      : undefined;
  } catch {
    return undefined;
  }
};

const unlessFailed = async <T>(
  read: () => Promise<T>
): Promise<T | undefined> => {
  try {
    return await read();
  } catch {
    return undefined;
  }
};

export const readStorageOverview = async (): Promise<StorageOverview> => {
  const [apps, models, browser] = await Promise.all([
    unlessFailed(async () => {
      const [installed, bytes] = await Promise.all([
        listInstalledApps(),
        installedPacksSize(),
      ]);

      return { bytes, count: installed.length };
    }),
    unlessFailed(async () => {
      const list = (await modelRecords.list()).map((record) => ({
        bytes: keptBytes(record),
        installed: isModelInstalled(record),
        name: record.manifest.name,
      }));

      return {
        bytes: list.reduce((total, { bytes }) => total + bytes, 0),
        list,
      };
    }),
    readEstimate(),
  ]);

  return {
    ...(apps && { apps }),
    ...(browser && { browser }),
    ...(models && { models }),
  };
};
