import { type AppConfig, type ModelRecord } from "@mlc-ai/web-llm";
import {
  type ModelEntry,
  type ModelFile,
  type ModelManifest,
} from "utils/apps/modelPack";


export const MODEL_ORIGIN = "https://model.autonomi.local";

export const WEB_LLM_BUCKETS = {
  config: "webllm/config",
  model: "webllm/model",
  wasm: "webllm/wasm",
} as const;

export type WebLlmBucket =
  (typeof WEB_LLM_BUCKETS)[keyof typeof WEB_LLM_BUCKETS];

export const cachedModelFiles = ({
  files,
}: {
  files: readonly ModelEntry[];
}): ModelFile[] =>
  files.flatMap((entry) =>
    "kind" in entry
      ? entry.members
      : [
          {
            path: entry.path,
            ...(entry.role && { role: entry.role }),
            sha256: entry.sha256,
            size: entry.size,
          },
        ]
  );

export const modelBaseUrl = ({
  id,
  version,
}: Pick<ModelManifest, "id" | "version">): string =>
  `${MODEL_ORIGIN}/${id}/resolve/${version}/`;

export const modelFileUrl = (
  manifest: Pick<ModelManifest, "id" | "version">,
  path: string
): string => new URL(path, modelBaseUrl(manifest)).href;

export const modelFileBucket = ({
  path,
  role,
}: Pick<ModelFile, "path" | "role">): WebLlmBucket => {
  if (role === "model_lib") return WEB_LLM_BUCKETS.wasm;

  return path === "mlc-chat-config.json"
    ? WEB_LLM_BUCKETS.config
    : WEB_LLM_BUCKETS.model;
};

export const isModelUrl = (url: unknown): url is string => {
  if (typeof url !== "string" || !url.startsWith(`${MODEL_ORIGIN}/`)) {
    return false;
  }

  try {
    const parsed = new URL(url);

    return parsed.origin === MODEL_ORIGIN && parsed.href === url;
  } catch {
    return false;
  }
};

export const webLlmModelRecord = (
  manifest: Pick<ModelManifest, "engine" | "files" | "id" | "version">
): ModelRecord => {
  const library = cachedModelFiles(manifest).find(
    ({ role }) => role === "model_lib"
  );

  if (!library) throw new Error(`${manifest.id} has no model library`);

  return {
    low_resource_required: manifest.engine.lowResource,
    model: modelBaseUrl(manifest),
    model_id: manifest.engine.modelId,
    model_lib: modelFileUrl(manifest, library.path),
    overrides: { context_window_size: manifest.engine.contextWindow },
    vram_required_MB: manifest.engine.vramMB,
  };
};

export const webLlmAppConfig = (
  manifests: Pick<ModelManifest, "engine" | "files" | "id" | "version">[]
): AppConfig => ({
  cacheBackend: "cache",
  model_list: manifests.map(webLlmModelRecord),
});

export const isLocalAppConfig = (
  appConfig: unknown
): appConfig is AppConfig => {
  if (typeof appConfig !== "object" || appConfig === null) return false;

  const { cacheBackend, model_list: modelList } =
    appConfig as Partial<AppConfig>;

  return (
    cacheBackend === "cache" &&
    Array.isArray(modelList) &&
    modelList.length > 0 &&
    modelList.every(
      (record) =>
        typeof record === "object" &&
        record !== null &&
        isModelUrl(record.model) &&
        record.model.endsWith("/") &&
        isModelUrl(record.model_lib)
    )
  );
};

export type CachedModelFile = { bucket: WebLlmBucket; url: string };

export type WorkerModel = {
  appConfig: AppConfig;
  files: CachedModelFile[];
  modelId: string;
};

type ChoosableModel = {
  installedAt?: number;
  manifest: Pick<ModelManifest, "id">;
};

export const chooseModel = <T extends ChoosableModel>(
  installed: readonly T[],
  chosenId = ""
): T | undefined => {
  const chosen = installed.find(({ manifest }) => manifest.id === chosenId);
  const installedFirst = (model: T): number =>
    model.installedAt ?? Number.MAX_SAFE_INTEGER;

  return (
    chosen ??
    [...installed].sort((a, b) => installedFirst(a) - installedFirst(b))[0]
  );
};

export const thinkingOff = (modelId: string): boolean =>
  /^qwen3/i.test(modelId);

type ConfigManifest = Pick<
  ModelManifest,
  "engine" | "files" | "id" | "version"
>;

export const workerModelFor = (
  installed: readonly { installedAt?: number; manifest: ConfigManifest }[],
  chosenId = ""
): undefined | WorkerModel => {
  const chosen = chooseModel(installed, chosenId);

  if (!chosen) return undefined;

  const { manifest } = chosen;

  return {
    appConfig: webLlmAppConfig(installed.map((model) => model.manifest)),
    files: cachedModelFiles(manifest).map((file) => ({
      bucket: modelFileBucket(file),
      url: modelFileUrl(manifest, file.path),
    })),
    modelId: manifest.engine.modelId,
  };
};

export const isLocalWorkerModel = (model: unknown): model is WorkerModel => {
  if (typeof model !== "object" || model === null) return false;

  const { appConfig, files, modelId } = model as Partial<WorkerModel>;
  const buckets: readonly string[] = Object.values(WEB_LLM_BUCKETS);

  return (
    isLocalAppConfig(appConfig) &&
    typeof modelId === "string" &&
    appConfig.model_list.some((record) => record.model_id === modelId) &&
    Array.isArray(files) &&
    files.length > 0 &&
    files.every(
      (file) =>
        typeof file === "object" &&
        file !== null &&
        buckets.includes(file.bucket) &&
        isModelUrl(file.url)
    )
  );
};
