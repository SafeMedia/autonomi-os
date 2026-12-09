import {
  graphicsMemoryText,
  type ModelFitness,
} from "components/apps/AppStore/modelText";
import {
  downloadBytes,
  type ModelManifest,
  type VerifiedModelPack,
} from "utils/apps/modelPack";
import { formatStorageSize } from "utils/apps/storageLimit";


export const fitnessWords = (
  fitness: ModelFitness,
  { engine }: Pick<ModelManifest, "engine">
): { fit: boolean; words: string } => {
  if (fitness.kind === "checking") return { fit: true, words: "checking…" };
  if (fitness.kind === "no-webgpu") {
    return { fit: false, words: "not for this browser (no WebGPU)" };
  }
  if (/q\d+f16/i.test(engine.modelId) && fitness.shaderF16 === false) {
    return { fit: false, words: "probably not (no 16-bit shaders)" };
  }
  if (fitness.phone && !engine.lowResource) {
    return { fit: false, words: "too large for a phone" };
  }

  return { fit: true, words: "ready" };
};

type ModelOfferProps = {
  fitness: ModelFitness;
  pack: VerifiedModelPack;
};

const ModelOffer: FC<ModelOfferProps> = ({ fitness, pack }) => {
  const { fit, words } = fitnessWords(fitness, pack.manifest);

  return (
    <p className="offer">
      <strong>{pack.manifest.name}</strong>
      {` · ${formatStorageSize(
        downloadBytes(pack.manifest)
      )}, downloaded once from Autonomi (free) and kept by this browser · ${graphicsMemoryText(
        pack.manifest.engine.vramMB
      )} · this browser: `}
      <strong className={fit ? "fit" : "unfit"}>{words}</strong>.
    </p>
  );
};

export default ModelOffer;
