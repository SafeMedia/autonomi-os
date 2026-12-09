
const STORAGE_UNITS: readonly [string, number][] = [
  ["GB", 1024 * 1024 * 1024],
  ["MB", 1024 * 1024],
  ["KB", 1024],
];

export const formatStorageSize = (bytes: number): string => {
  const size = Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes) : 0;

  for (const [unit, unitSize] of STORAGE_UNITS) {
    if (size >= unitSize) {
      const value = size / unitSize;

      return `${value >= 100 ? Math.round(value) : Math.round(value * 10) / 10} ${unit}`;
    }
  }

  return size === 1 ? "1 byte" : `${size} bytes`;
};
