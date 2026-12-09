import { useState } from "react";
import { MODELS_FAILED_TEXT } from "components/apps/AppStore/modelText";
import useModelStore from "components/apps/AppStore/useModelStore";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import {
  DOWNLOAD_MODEL_LABEL,
  downloadingText,
  LOOKING_FOR_MODELS_TEXT,
  NEEDS_MODEL_TEXT,
  NO_MODEL_LISTED_TEXT,
  OPEN_MODELS_LABEL,
} from "components/system/Taskbar/AI/constants";
import ModelOffer from "components/system/Taskbar/AI/ModelOffer";


const NeedsModel: FC = () => {
  const store = useModelStore();
  const openAppStore = useOpenAppStore();
  const [downloading, setDownloading] = useState(false);
  const offered = store.rows.find(({ listed }) => listed);

  return (
    <div className="needs-model" role="note">
      <p>{NEEDS_MODEL_TEXT}</p>
      {store.loading && <p>{LOOKING_FOR_MODELS_TEXT}</p>}
      {!store.loading && !offered && (
        <p>{store.failed ? MODELS_FAILED_TEXT : NO_MODEL_LISTED_TEXT}</p>
      )}
      {offered && !downloading && (
        <ModelOffer fitness={store.fitness} pack={offered.pack} />
      )}
      {offered && downloading && (
        <p role="status">{downloadingText(offered.pack.manifest.name)}</p>
      )}
      {store.notice && (
        <p className="notice" role="status">
          {store.notice}
        </p>
      )}
      <div className="buttons">
        {offered && !downloading && (
          <button
            className="download-model"
            disabled={
              store.fitness.kind === "no-webgpu" ||
              store.installState.active !== undefined
            }
            onClick={() => {
              setDownloading(true);
              store.install(offered, { quiet: true }).finally(() => {
                setDownloading(false);
              });
            }}
            type="button"
          >
            {DOWNLOAD_MODEL_LABEL}
          </button>
        )}
        <button
          className="open-models"
          onClick={() => openAppStore({ section: "models" })}
          type="button"
        >
          {OPEN_MODELS_LABEL}
        </button>
      </div>
    </div>
  );
};

export default NeedsModel;
