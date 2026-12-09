import { formatStorageSize } from "utils/storageSize";


export type ModelGpuLimit =
  | "maxBufferSize"
  | "maxComputeWorkgroupStorageSize"
  | "maxStorageBufferBindingSize"
  | "maxStorageBuffersPerShaderStage";

export type ModelGpuLimits = Partial<Record<ModelGpuLimit, number>>;

type Need = {
  allows: (shown: string) => string;
  bytes: boolean;
  least: number;
};

const MIB = 1024 * 1024;

export const MODEL_GPU_NEEDS: Readonly<Record<ModelGpuLimit, Need>> = {
  maxBufferSize: {
    allows: (shown) => `buffers of ${shown}`,
    bytes: true,
    least: 256 * MIB,
  },
  maxComputeWorkgroupStorageSize: {
    allows: (shown) => `${shown} of shared memory per workgroup`,
    bytes: true,
    least: 32 * 1024,
  },
  maxStorageBufferBindingSize: {
    allows: (shown) => `storage buffers of ${shown}`,
    bytes: true,
    least: 128 * MIB,
  },
  maxStorageBuffersPerShaderStage: {
    allows: (shown) => `${shown} storage buffers per shader`,
    bytes: false,
    least: 10,
  },
};

const LIMITS = Object.keys(MODEL_GPU_NEEDS) as ModelGpuLimit[];

export type GpuShortfall = { has: number; limit: ModelGpuLimit; needs: number };

export const gpuShortfalls = (limits?: ModelGpuLimits): GpuShortfall[] =>
  LIMITS.flatMap((limit) => {
    const has = limits?.[limit];
    const needs = MODEL_GPU_NEEDS[limit].least;

    return typeof has === "number" && has < needs
      ? [{ has, limit, needs }]
      : [];
  });

const shownValue = (limit: ModelGpuLimit, value: number): string =>
  MODEL_GPU_NEEDS[limit].bytes ? formatStorageSize(value) : String(value);

export const shortfallText = ({ has, limit, needs }: GpuShortfall): string =>
  `allow ${MODEL_GPU_NEEDS[limit].allows(shownValue(limit, has))}, and the model needs ${shownValue(limit, needs)}`;

const WEB_LLM_REFUSAL =
  /requested (\w+) exceeds limit\.\s*requested=(\d+)(MB)?,\s*limit=(\d+)(MB)?/;

const isModelGpuLimit = (name: string): name is ModelGpuLimit =>
  (LIMITS as string[]).includes(name);

export const webLlmShortfall = (message: string): GpuShortfall | undefined => {
  const [, limit = "", needs = "", needsMb, has = "", hasMb] =
    WEB_LLM_REFUSAL.exec(message) ?? [];

  if (!isModelGpuLimit(limit)) return undefined;

  return {
    has: Number(has) * (hasMb ? MIB : 1),
    limit,
    needs: Number(needs) * (needsMb ? MIB : 1),
  };
};

export const OTHER_BROWSER_TEXT =
  "Chrome or Edge may allow more on this computer.";

const CHROMIUM = /\b(?:Chrome|Chromium|Edg)\/\d/;
const PHONE = /android|iphone|ipad|ipod|mobile/i;

export const otherBrowserMayHelp = (userAgent = ""): boolean =>
  !CHROMIUM.test(userAgent) && !PHONE.test(userAgent);
