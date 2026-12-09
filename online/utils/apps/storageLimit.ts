import {
  type AppManifest,
  MAX_STORAGE_QUOTA,
  storageQuota,
} from "utils/apps/manifest";


export { formatStorageSize } from "utils/storageSize";

export const STORAGE_LIMIT_STEP = 10 * 1024 * 1024;
export const MIN_STORAGE_LIMIT = STORAGE_LIMIT_STEP;
export const MAX_STORAGE_LIMIT = MAX_STORAGE_QUOTA;

const isByteCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

export const isStorageLimit = (value: unknown): value is number =>
  isByteCount(value) &&
  value >= MIN_STORAGE_LIMIT &&
  value <= MAX_STORAGE_LIMIT;

export type StorageLimitSource = {
  manifest: Pick<AppManifest, "permissions">;
  storageLimitBytes?: number;
};

export const effectiveStorageLimit = ({
  manifest,
  storageLimitBytes,
}: StorageLimitSource): number =>
  isStorageLimit(storageLimitBytes)
    ? storageLimitBytes
    : storageQuota(manifest);

export type StorageLimitBounds = {
  browserLimited: boolean;
  max: number;
  min: number;
};

export const storageLimitBounds = (
  used: number,
  free?: number
): StorageLimitBounds => {
  const kept = isByteCount(used) ? used : 0;
  const room =
    typeof free === "number" && Number.isFinite(free) && free >= 0
      ? Math.floor(free) + kept
      : Number.POSITIVE_INFINITY;
  const max = Math.min(MAX_STORAGE_LIMIT, room);
  const min = Math.max(
    MIN_STORAGE_LIMIT,
    Math.ceil(kept / STORAGE_LIMIT_STEP) * STORAGE_LIMIT_STEP
  );

  return {
    browserLimited: room < MAX_STORAGE_LIMIT,
    max,
    min: Math.min(min, max),
  };
};

export const isSettableStorageLimit = (
  limit: unknown,
  { max, min }: Pick<StorageLimitBounds, "max" | "min">
): limit is number => isStorageLimit(limit) && limit >= min && limit <= max;

export const storageSliderRange = ({
  max,
  min,
}: Pick<StorageLimitBounds, "max" | "min">): {
  first: number;
  last: number;
} => {
  const first = Math.ceil(min / STORAGE_LIMIT_STEP);

  return { first, last: Math.max(first, Math.ceil(max / STORAGE_LIMIT_STEP)) };
};

export const storageLimitAt = (
  position: number,
  { max, min }: Pick<StorageLimitBounds, "max" | "min">
): number => Math.min(max, Math.max(min, position * STORAGE_LIMIT_STEP));

export const storageSliderPosition = (
  limit: number,
  bounds: Pick<StorageLimitBounds, "max" | "min">
): number => {
  const { first, last } = storageSliderRange(bounds);
  const position = Number.isFinite(limit)
    ? Math.ceil(limit / STORAGE_LIMIT_STEP)
    : first;

  return Math.min(last, Math.max(first, position));
};

export type StorageSlider = {
  current?: number;
  first: number;
  limits: number[];
};

export const storageSlider = (
  bounds: Pick<StorageLimitBounds, "max" | "min">,
  current?: number
): StorageSlider => {
  const range = storageSliderRange(bounds);
  const limits: number[] = [];

  for (let position = range.first; position <= range.last; position += 1) {
    limits.push(storageLimitAt(position, bounds));
  }

  if (!isByteCount(current) || current === 0 || limits.includes(current)) {
    return { first: range.first, limits };
  }

  const above = limits.findIndex((limit) => limit > current);
  const index = above === -1 ? limits.length : above;
  const first = index === 0 ? range.first - 1 : range.first;

  limits.splice(index, 0, current);

  return { current: first + index, first, limits };
};

export const storageSliderLimit = (
  { first, limits }: Pick<StorageSlider, "first" | "limits">,
  position: number
): number => {
  const index = Number.isFinite(position) ? Math.round(position) - first : 0;

  return limits[Math.min(limits.length - 1, Math.max(0, index))];
};

export const storageSliderPositionOf = (
  { first, limits }: Pick<StorageSlider, "first" | "limits">,
  limit: number
): number => {
  const index = limits.findIndex((stop) => stop >= limit);

  return first + (index === -1 ? limits.length - 1 : index);
};

export const STORAGE_FULL_CLAIM_MIN = 256 * 1024;

export const storageFullClaimAllowance = (limit: number): number =>
  Math.max(
    STORAGE_FULL_CLAIM_MIN,
    isByteCount(limit) ? Math.floor(limit / 10) : 0
  );

export type StorageFullClaim = {
  claimed: number;
  files: number;
  limit: number;
  settings: number;
};

export const confirmsStorageFull = ({
  claimed,
  files,
  limit,
  settings,
}: StorageFullClaim): boolean => {
  if (![claimed, files, limit, settings].every(isByteCount)) return false;

  const item = Math.min(
    Math.max(0, claimed - settings),
    storageFullClaimAllowance(limit)
  );

  return settings + files + item > limit;
};

export const readBrowserFreeSpace = async (): Promise<number | undefined> => {
  try {
    const { storage } = (typeof navigator === "undefined" ? {} : navigator) as {
      storage?: Partial<Pick<StorageManager, "estimate">>;
    };
    const estimate = await storage?.estimate?.();
    const quota = estimate?.quota;
    const usage = estimate?.usage ?? 0;

    if (
      typeof quota !== "number" ||
      !Number.isFinite(quota) ||
      quota <= 0 ||
      !Number.isFinite(usage)
    ) {
      return undefined;
    }

    return Math.max(0, Math.floor(quota - Math.max(0, usage)));
  } catch {
    return undefined;
  }
};
