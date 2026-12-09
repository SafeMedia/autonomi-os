import { useEffect, useId, useState } from "react";
import { MODELS_FAILED_TEXT } from "components/apps/AppStore/modelText";
import useModelStore from "components/apps/AppStore/useModelStore";
import AntFigure from "components/system/Ant/AntFigure";
import {
  ALLOW_LABEL,
  BUILT_IN_CHOSEN_TEXT,
  DOWNLOAD_MODEL_LABEL,
  downloadingText,
  FILES_ALLOWED_TEXT,
  FILES_NOT_NOW_TEXT,
  FIRST_RUN_CLOSING,
  FIRST_RUN_FILES_HEADING,
  FIRST_RUN_FILES_TEXT,
  FIRST_RUN_MODEL_HEADING,
  FIRST_RUN_TEXT,
  FIRST_RUN_TITLE,
  LOOKING_FOR_MODELS_TEXT,
  MODEL_NOT_NOW_TEXT,
  modelInstalledText,
  NO_MODEL_LISTED_TEXT,
  NOT_NOW_LABEL,
  USE_BUILT_IN_LABEL,
} from "components/system/Taskbar/AI/constants";
import ModelOffer from "components/system/Taskbar/AI/ModelOffer";
import useInstalledModels from "components/system/Taskbar/AI/useInstalledModels";
import { useWindowAI } from "hooks/useWindowAI";
import { chooseModel } from "utils/apps/modelConfig";
import { setSetting, useSettings } from "utils/settings";


type FilesAnswer = "allow" | "not-now";
type ModelAnswer = "built-in" | "download" | "not-now";

const FirstRun: FC = () => {
  const titleId = useId();
  const filesId = useId();
  const modelId = useId();
  const { antFiles, antModel } = useSettings();
  const windowAI = useWindowAI();
  const { models } = useInstalledModels();
  const store = useModelStore();
  // eslint-disable-next-line react/hook-use-state
  const [filesReadBefore] = useState(antFiles);
  const [filesAnswer, setFilesAnswer] = useState<FilesAnswer>();
  const [modelAnswer, setModelAnswer] = useState<ModelAnswer>();
  const installed = chooseModel(models, antModel);
  const offered = store.rows.find(({ listed }) => listed);
  const filesDone = filesAnswer !== undefined || filesReadBefore;
  const modelDone = modelAnswer !== undefined || installed !== undefined;
  let modelOutcome: string | undefined;

  if (installed) modelOutcome = modelInstalledText(installed.manifest.name);
  else if (modelAnswer === "download" && offered) {
    modelOutcome = downloadingText(offered.pack.manifest.name);
  } else if (modelAnswer === "built-in") modelOutcome = BUILT_IN_CHOSEN_TEXT;
  else if (modelAnswer === "not-now") modelOutcome = MODEL_NOT_NOW_TEXT;

  useEffect(() => {
    if (filesDone && modelDone) setSetting("antWelcomed", true);
  }, [filesDone, modelDone]);

  return (
    <section aria-labelledby={titleId} className="first-run">
      <div className="hello">
        <AntFigure />
        <div>
          <h2 id={titleId}>{FIRST_RUN_TITLE}</h2>
          <p>{FIRST_RUN_TEXT}</p>
        </div>
      </div>
      <section aria-labelledby={filesId} className="block files">
        <h3 id={filesId}>{FIRST_RUN_FILES_HEADING}</h3>
        {filesDone ? (
          <p className="outcome" role="status">
            {filesAnswer === "not-now"
              ? FILES_NOT_NOW_TEXT
              : FILES_ALLOWED_TEXT}
          </p>
        ) : (
          <>
            <p>{FIRST_RUN_FILES_TEXT}</p>
            <div className="buttons">
              <button
                className="primary"
                onClick={() => {
                  setSetting("antFiles", true);
                  setFilesAnswer("allow");
                }}
                type="button"
              >
                {ALLOW_LABEL}
              </button>
              <button
                className="secondary"
                onClick={() => setFilesAnswer("not-now")}
                type="button"
              >
                {NOT_NOW_LABEL}
              </button>
            </div>
          </>
        )}
      </section>
      <section aria-labelledby={modelId} className="block model">
        <h3 id={modelId}>{FIRST_RUN_MODEL_HEADING}</h3>
        {modelOutcome ? (
          <p className="outcome" role="status">
            {modelOutcome}
          </p>
        ) : (
          <>
            {store.loading && <p>{LOOKING_FOR_MODELS_TEXT}</p>}
            {!store.loading && !offered && (
              <p>{store.failed ? MODELS_FAILED_TEXT : NO_MODEL_LISTED_TEXT}</p>
            )}
            {offered && (
              <ModelOffer fitness={store.fitness} pack={offered.pack} />
            )}
            <div className="buttons">
              {offered && (
                <button
                  className="primary"
                  disabled={
                    store.fitness.kind === "no-webgpu" ||
                    store.installState.active !== undefined
                  }
                  onClick={() => {
                    setModelAnswer("download");
                    store.install(offered, { quiet: true });
                  }}
                  type="button"
                >
                  {DOWNLOAD_MODEL_LABEL}
                </button>
              )}
              {windowAI !== "unavailable" && (
                <button
                  className="secondary"
                  onClick={() => {
                    setSetting("antBuiltIn", true);
                    setModelAnswer("built-in");
                  }}
                  type="button"
                >
                  {USE_BUILT_IN_LABEL}
                </button>
              )}
              <button
                className="secondary"
                onClick={() => setModelAnswer("not-now")}
                type="button"
              >
                {NOT_NOW_LABEL}
              </button>
            </div>
          </>
        )}
        {store.notice && modelAnswer === "download" && (
          <p className="notice" role="status">
            {store.notice}
          </p>
        )}
      </section>
      <p className="closing">{FIRST_RUN_CLOSING}</p>
    </section>
  );
};

export default FirstRun;
