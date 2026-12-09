import { useCallback, useRef, useState } from "react";
import {
  generationFailureText,
  GENERATOR_ERROR_TYPE,
} from "components/apps/StableDiffusion/functions";
import ImageActions from "components/apps/StableDiffusion/ImageActions";
import StyledStableDiffusion from "components/apps/StableDiffusion/StyledStableDiffusion";
import {
  type Prompt,
  type StableDiffusionConfig,
} from "components/apps/StableDiffusion/types";
import useCanvasContextMenu from "components/apps/StableDiffusion/useCanvasContextMenu";
import useImageActions from "components/apps/StableDiffusion/useImageActions";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import { runStableDiffusion } from "components/system/Desktop/Wallpapers/StableDiffusion";
import { useWebGPUCheck } from "hooks/useWebGPUCheck";
import useWorker from "hooks/useWorker";
import { INTERNET_OFF_TEXT, internetAllowed } from "utils/connections";
import { hasOffscreenCanvasSupport } from "utils/functions";

type WorkerMessage = { data: { message: string; type: string } };

const SD_WORKER = (): Worker =>
  new Worker(
    new URL("components/apps/StableDiffusion/sd.worker", import.meta.url),
    { name: "Stable Diffusion" }
  );

const DEFAULT_PROMPT: Prompt = [
  "A photo of an astronaut riding a horse on Mars",
  "",
];
const NO_WEBGPU_SUPPORT = "No WebGPU Support";

const StableDiffusion: FC<ComponentProcessProps> = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [prompt, setPrompt] = useState<Prompt>(DEFAULT_PROMPT);
  const sdWorker = useWorker<void>(SD_WORKER);
  const transferedCanvas = useRef(false);
  const [status, setStatus] = useState("");
  const [generatedPrompt, setGeneratedPrompt] = useState("");
  const [hasImage, setHasImage] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [failure, setFailure] = useState("");
  const runErrorRef = useRef<string>(undefined);
  const onGeneratorMessage = useCallback(
    (type: string, message: string): void => {
      if (!type && !message) {
        const error = runErrorRef.current;

        runErrorRef.current = undefined;
        setStatus("");
        setGenerating(false);
        setHasImage(error === undefined);

        if (error !== undefined) {
          setFailure(generationFailureText(error));
          setGeneratedPrompt("");
        }

        return;
      }

      if (GENERATOR_ERROR_TYPE.test(type)) runErrorRef.current ??= message;

      setStatus(message);
    },
    []
  );
  const hasWebGPU = useWebGPUCheck();
  const { onContextMenuCapture, saveCanvasImage } = useCanvasContextMenu(
    canvasRef,
    prompt[0],
    hasImage && !generating
  );
  const imageActions = useImageActions(canvasRef, saveCanvasImage);
  const { clearForNewPicture } = imageActions;
  const generateImage = useCallback(async () => {
    if (!internetAllowed()) {
      setFailure(INTERNET_OFF_TEXT);
      return;
    }

    if (canvasRef.current) {
      const config: StableDiffusionConfig = { prompts: [prompt] };

      setGeneratedPrompt(prompt[0]);
      setGenerating(true);
      setFailure("");
      clearForNewPicture();

      if (hasOffscreenCanvasSupport() && sdWorker.current) {
        if (transferedCanvas.current) {
          sdWorker.current.postMessage({ config });
        } else {
          const offscreenCanvas =
            canvasRef.current.transferControlToOffscreen();

          transferedCanvas.current = true;
          sdWorker.current.postMessage({ canvas: offscreenCanvas, config }, [
            offscreenCanvas,
          ]);
          sdWorker.current.addEventListener(
            "message",
            ({ data }: WorkerMessage) =>
              onGeneratorMessage(data.type, data.message)
          );
        }
      } else {
        window.tvmjsGlobalEnv ||= {} as typeof window.tvmjsGlobalEnv;
        window.tvmjsGlobalEnv.logger = onGeneratorMessage;

        try {
          await runStableDiffusion(config, canvasRef.current);
        } catch (error) {
          onGeneratorMessage("[error]", String(error));
        }

        onGeneratorMessage("", "");
      }
    }
  }, [clearForNewPicture, onGeneratorMessage, prompt, sdWorker]);

  return (
    <StyledStableDiffusion>
      <nav role="presentation">
        <div className="prompts">
          <textarea
            aria-label="Input Prompt"
            defaultValue={prompt[0]}
            onChange={({ target }) =>
              setPrompt(([, negativePrompt]) => [
                target.value.trim(),
                negativePrompt,
              ])
            }
            placeholder="Input Prompt"
          />
          <textarea
            aria-label="Negative Prompt"
            defaultValue={prompt[1]}
            onChange={({ target }) =>
              setPrompt(([positivePrompt]) => [
                positivePrompt,
                target.value.trim(),
              ])
            }
            placeholder="Negative Prompt"
          />
        </div>
        <button
          disabled={
            !!status ||
            generating ||
            !hasWebGPU ||
            (prompt[0] === "" && prompt[1] === "") ||
            imageActions.busy
          }
          onClick={generateImage}
          type="button"
        >
          Generate
        </button>
      </nav>
      <div className="image">
        <canvas
          ref={canvasRef}
          aria-busy={Boolean(status) || undefined}
          aria-label={generatedPrompt || "Generated image"}
          height={512}
          onContextMenuCapture={onContextMenuCapture}
          role="img"
          tabIndex={generatedPrompt ? 0 : undefined}
          width={512}
        />
        <div className="status" role="status">
          {hasWebGPU ? status || failure : NO_WEBGPU_SUPPORT}
        </div>
      </div>
      { }
      {(hasImage || imageActions.held) && (
        <ImageActions actions={imageActions} generating={generating} />
      )}
    </StyledStableDiffusion>
  );
};

export default StableDiffusion;
