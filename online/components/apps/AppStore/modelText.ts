import { cachedModelFiles } from "utils/apps/modelConfig";
import {
  type GpuShortfall,
  gpuShortfalls,
  type ModelGpuLimits,
  OTHER_BROWSER_TEXT,
  otherBrowserMayHelp,
  shortfallText,
} from "utils/apps/modelGpu";
import { type ModelInstallProgress } from "utils/apps/modelInstall";
import { type ModelManifest } from "utils/apps/modelPack";
import { formatStorageSize } from "utils/apps/storageLimit";


export const MODELS_HEADING = "Models";
export const MODELS_NOTE =
  "Language models for Ant, the OS's helper. Each is downloaded once from the Autonomi network, for free, and kept in this browser; what you ask it stays on this device.";
export const NO_MODELS_TEXT =
  "Models published on the Autonomi network will be listed here.";
export const MODELS_FAILED_TEXT = "The list of models could not be loaded.";
export const leftOutText = (count: number): string =>
  `${count} ${count === 1 ? "manifest was" : "manifests were"} left out: see the console.`;

export const USED_BY_ANT_TEXT = "Used by Ant";
export const USE_MODEL_LABEL = "Use this model";
export const ASK_ANT_MODEL_LABEL = "Ask Ant what a model does";
export const ASK_ANT_MODEL_QUESTION =
  "What does a language model do for Ant, and what does installing one involve?";

export const ANOTHER_INSTALL_TEXT =
  "Another model is being installed: one install runs at a time.";

type WebGpuFitness = {
  kind: "webgpu";
  maxBufferSize?: number;
  otherBrowser?: boolean;
  phone: boolean;
  shaderF16?: boolean;
  shortfalls?: GpuShortfall[];
};

export type ModelFitness =
  { kind: "checking" } | { kind: "no-webgpu"; phone: boolean } | WebGpuFitness;

type GpuAdapterLike = {
  features?: { has?: (feature: string) => boolean };
  limits?: ModelGpuLimits;
};

export type FitnessNavigator = {
  gpu?: { requestAdapter?: () => Promise<GpuAdapterLike | null> };
  userAgent?: string;
  userAgentData?: { mobile?: boolean };
};

const PHONE_PATTERN = /android|iphone|ipad|ipod|mobile/i;

const isPhone = ({
  userAgent = "",
  userAgentData,
}: FitnessNavigator): boolean =>
  userAgentData?.mobile === true || PHONE_PATTERN.test(userAgent);

export const checkModelFitness = async (
  nav: FitnessNavigator = typeof navigator === "undefined" ? {} : navigator
): Promise<ModelFitness> => {
  const phone = isPhone(nav);
  let adapter: GpuAdapterLike | null | undefined;

  try {
    adapter = await nav.gpu?.requestAdapter?.();
  } catch {
    adapter = undefined;
  }

  if (!adapter) return { kind: "no-webgpu", phone };

  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits ?? {};
  const largest = Math.max(
    maxBufferSize ?? 0,
    maxStorageBufferBindingSize ?? 0
  );
  const has = adapter.features?.has;
  const shortfalls = gpuShortfalls(adapter.limits);

  return {
    kind: "webgpu",
    ...(largest > 0 && { maxBufferSize: largest }),
    phone,
    ...(typeof has === "function" && {
      shaderF16: has.call(adapter.features, "shader-f16"),
    }),
    ...(shortfalls.length > 0 && {
      otherBrowser: !phone && otherBrowserMayHelp(nav.userAgent),
      shortfalls,
    }),
  };
};

export const cannotRunModel = (fitness: ModelFitness): boolean =>
  fitness.kind === "no-webgpu" ||
  (fitness.kind === "webgpu" && (fitness.shortfalls?.length ?? 0) > 0);

export const graphicsMemoryText = (vramMB: number): string =>
  `needs ${formatStorageSize(vramMB * 1024 * 1024)} graphics memory`;

export const fitnessText = (
  fitness: ModelFitness,
  { engine }: Pick<ModelManifest, "engine">
): string => {
  if (fitness.kind === "checking") return "Checking this browser…";

  if (fitness.kind === "no-webgpu") {
    return `Not for this browser: it has no WebGPU, which the model needs to run.${
      fitness.phone ? " Few phone browsers have it yet." : ""
    }`;
  }

  if (fitness.shortfalls?.length) {
    return `Not for this browser: its graphics ${fitness.shortfalls
      .map(shortfallText)
      .join("; ")}.${fitness.otherBrowser ? ` ${OTHER_BROWSER_TEXT}` : ""}`;
  }

  const memory = formatStorageSize(engine.vramMB * 1024 * 1024);
  const parts = [
    `This browser has WebGPU${
      fitness.maxBufferSize === undefined
        ? ""
        : ` (largest buffer ${formatStorageSize(fitness.maxBufferSize)})`
    }. The model needs ${memory} of graphics memory, which browsers do not tell: it runs if the graphics card has that much.`,
  ];

  if (/q\d+f16/i.test(engine.modelId) && fitness.shaderF16 === false) {
    parts.push(
      "Its graphics adapter offers no 16-bit shaders (shader-f16), which this model uses: it will probably not run here."
    );
  }
  if (fitness.phone) {
    parts.push(
      engine.lowResource
        ? "On a phone it may run if the phone has the memory."
        : "It is too large for a phone."
    );
  }

  return parts.join(" ");
};

export const timeLeftText = (seconds: number): string => {
  if (seconds < 60) return "less than a minute left";

  const minutes = Math.round(seconds / 60);

  if (minutes < 60) {
    return `about ${minutes} ${minutes === 1 ? "minute" : "minutes"} left`;
  }

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return `about ${hours} ${hours === 1 ? "hour" : "hours"}${
    rest > 0 ? ` ${rest} ${rest === 1 ? "minute" : "minutes"}` : ""
  } left`;
};

export const installProgressText = ({
  bytesDone,
  connecting,
  fileCount,
  fileIndex,
  part,
  rate,
  secondsLeft,
  totalBytes,
}: ModelInstallProgress): string =>
  [
    part
      ? `Installing… part ${part.index} of ${part.count}`
      : `Installing… file ${fileIndex} of ${fileCount}`,
    `${formatStorageSize(bytesDone)} of ${formatStorageSize(totalBytes)}`,
    ...(connecting
      ? [`finding the ${part ? "part" : "file"} on the Autonomi network`]
      : [
          ...(rate > 0 ? [`${formatStorageSize(rate)}/s`] : []),
          ...(secondsLeft === undefined ? [] : [timeLeftText(secondsLeft)]),
        ]),
  ].join(" · ");

export const pausedText = (
  doneFiles: number,
  manifest: Pick<ModelManifest, "files" | "totalBytes">,
  keptBytes: number
): string =>
  `Paused: ${doneFiles} of ${cachedModelFiles(manifest).length} files, ${formatStorageSize(
    keptBytes
  )} of ${formatStorageSize(manifest.totalBytes)} kept`;

export const confirmText = (
  action: "cancel" | "remove",
  name: string,
  bytes: number
): string =>
  action === "remove"
    ? `Remove ${name}? It frees ${formatStorageSize(bytes)} in this browser. Ant needs a model again to answer.`
    : `Cancel the install of ${name}? The ${formatStorageSize(bytes)} downloaded so far is removed.`;

export const roomText = (
  needed: number,
  free: number | undefined
): string | undefined =>
  free !== undefined && free < needed
    ? `This browser may not have room: it needs ${formatStorageSize(
        needed
      )} more, and says ${formatStorageSize(free)} is left.`
    : undefined;
