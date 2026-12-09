import { type MLCEngine } from "@mlc-ai/web-llm";
import {
  runStableDiffusion,
  libs as StableDiffusionLibs,
} from "components/system/Desktop/Wallpapers/StableDiffusion";
import { failureReason } from "components/system/Taskbar/AI/failureReason";
import {
  type ConvoStyles,
  type ResponseError,
  type WorkerMessage,
  type WorkerResponse,
} from "components/system/Taskbar/AI/types";
import {
  isLocalWorkerModel,
  thinkingOff,
  type WorkerModel,
} from "utils/apps/modelConfig";
import { withBasePath } from "utils/basePath";
import { sayInConsole } from "utils/sayInConsole";


const CONVO_STYLE_TEMPS: Record<ConvoStyles, number> = {
  balanced: 0.6,
  creative: 0.7,
  precise: 0.5,
};

const MODEL_MISSING_ERROR_NAME = "ModelMissingError";
const MODEL_START_ERROR_NAME = "ModelStartError";

let activeId = 0;
let engine: Promise<MLCEngine> | undefined;
let engineFor = "";

const respond = (response: WorkerResponse): void =>
  globalThis.postMessage(response);

const showProgress = (text: string): void => respond({ progress: text });

const modelMissingError = (): Error =>
  Object.assign(
    new Error("A file of the model is not in this browser's storage"),
    { name: MODEL_MISSING_ERROR_NAME }
  );

const checkCached = async ({ files }: WorkerModel): Promise<void> => {
  if (typeof caches === "undefined") throw modelMissingError();

  const buckets = new Map<string, Promise<Cache>>();
  const kept = await Promise.all(
    files.map(async ({ bucket, url }) => {
      const cache = buckets.get(bucket) ?? caches.open(bucket);

      buckets.set(bucket, cache);

      return (await (await cache).match(url)) !== undefined;
    })
  );

  if (!kept.every(Boolean)) throw modelMissingError();
};

const modelStartError = (cause: unknown): Error =>
  Object.assign(new Error(failureReason(cause), { cause }), {
    name: MODEL_START_ERROR_NAME,
  });

const loadEngine = (model: WorkerModel): Promise<MLCEngine> => {
  if (!isLocalWorkerModel(model)) {
    return Promise.reject(
      new Error("Only a model installed from the App Store can answer")
    );
  }

  const wanted = JSON.stringify([model.appConfig, model.modelId]);

  if (engine && engineFor === wanted) return engine;

  engine
    ?.then((llm) => llm.unload())
    .catch(() => {
      // empty
    });

  const loading = checkCached(model).then(() =>
    import("@mlc-ai/web-llm")
      .then(({ CreateMLCEngine }) =>
        CreateMLCEngine(model.modelId, {
          appConfig: model.appConfig,
          initProgressCallback: ({ text }) => showProgress(text),
        })
      )
      .catch((error: unknown) => {
        sayInConsole(`Ant's model ${model.modelId} could not start:`, error);

        throw modelStartError(error);
      })
  );

  engine = loading;
  engineFor = wanted;
  loading.catch(() => {
    if (engine === loading) {
      engine = undefined;
      engineFor = "";
    }
  });

  return loading;
};

const responseError = (error: unknown): ResponseError => {
  const { name } = error as Error;

  if (name === "ContextWindowSizeExceededError") return "context";
  if (name === MODEL_START_ERROR_NAME) return "start";

  return name === MODEL_MISSING_ERROR_NAME ? "missing" : "failed";
};

globalThis.addEventListener(
  "message",
  async ({ data }: MessageEvent<WorkerMessage>) => {
    if (data === "init") return;

    if ("cancel" in data) {
      if (activeId === data.cancel) {
        activeId = 0;
        engine
          ?.then((llm) => llm.interruptGenerate())
          .catch(() => {
            // empty
          });
      }

      return;
    }

    const { id } = data;

    activeId = id;

    try {
      if ("imagePrompt" in data) {
        globalThis.tvmjsGlobalEnv ||= {} as typeof globalThis.tvmjsGlobalEnv;
        globalThis.tvmjsGlobalEnv.logger = (_type: string, message: string) =>
          showProgress(message);

        try {
          globalThis.importScripts(...StableDiffusionLibs.map(withBasePath));
        } catch {
          // empty
        }

        await runStableDiffusion(
          { prompts: [[data.imagePrompt, ""]] },
          data.offscreenCanvas,
          true,
          false
        );
        showProgress("");
      } else {
        const llm = await loadEngine(data.model);

        if (activeId === id) {
          const chunks = await llm.chat.completions.create({
            ...(thinkingOff(data.model.modelId) && {
              extra_body: { enable_thinking: false },
            }),
            messages: data.messages,
            stream: true,
            temperature: CONVO_STYLE_TEMPS[data.style],
            top_p: 0.9,
          });
          let text = "";

          for await (const chunk of chunks) {
            text += chunk.choices[0]?.delta.content || "";

            if (activeId === id) respond({ id, text });
          }
        }
      }

      respond({ done: true, id });
    } catch (error) {
      console.error("Failed to create response.", error);

      const kind = responseError(error);

      respond({
        done: true,
        error: kind,
        id,
        ...(kind === "start" && { reason: (error as Error).message }),
        ...(kind === "failed" && { reason: failureReason(error) }),
      });
    }

    if (activeId === id) activeId = 0;
  },
  { passive: true }
);
