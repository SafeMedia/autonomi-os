import { memo, useEffect, useId, useMemo, useRef } from "react";
import {
  describePublisher,
  displayText,
} from "components/apps/AppStore/functions";
import {
  ANOTHER_INSTALL_TEXT,
  ASK_ANT_MODEL_LABEL,
  ASK_ANT_MODEL_QUESTION,
  cannotRunModel,
  confirmText,
  fitnessText,
  graphicsMemoryText,
  installProgressText,
  leftOutText,
  type ModelFitness,
  MODELS_FAILED_TEXT,
  MODELS_HEADING,
  MODELS_NOTE,
  NO_MODELS_TEXT,
  pausedText,
  roomText,
  USE_MODEL_LABEL,
  USED_BY_ANT_TEXT,
} from "components/apps/AppStore/modelText";
import PublisherLine from "components/apps/AppStore/PublisherLine";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import useModelStore, {
  type LicenceSheet,
  type ModelQuestion,
  type ModelRow,
} from "components/apps/AppStore/useModelStore";
import StyledButton from "components/system/Dialogs/StyledButton";
import { cachedModelFiles } from "utils/apps/modelConfig";
import { type ModelInstallSnapshot } from "utils/apps/modelInstall";
import { downloadBytes } from "utils/apps/modelPack";
import { keptBytes } from "utils/apps/modelStore";
import { formatStorageSize } from "utils/apps/storageLimit";
import { askAnt } from "utils/assistant/askAnt";
import { useSettings } from "utils/settings";


type ModelListProps = {
  focusRequest?: AppStoreRequest;
  onFocused?: () => void;
  ready?: boolean;
  refreshKey?: number;
};

type CardState =
  "available" | "damaged" | "installed" | "installing" | "paused" | "update";

const cardState = (
  { missing, pack, record }: ModelRow,
  installing: boolean,
  justInstalled = false
): CardState => {
  if (installing) return "installing";
  if (!record) return "available";
  if (record.manifest.version !== pack.manifest.version) return "update";
  if (
    !justInstalled &&
    record.installedAt === undefined &&
    record.done.length < cachedModelFiles(record.manifest).length
  ) {
    return "paused";
  }

  return missing > 0 ? "damaged" : "installed";
};

type ModelCardProps = {
  fitness: ModelFitness;
  free?: number;
  installState: ModelInstallSnapshot;
  licence?: LicenceSheet;
  onAsk: (question: ModelQuestion) => void;
  onCancelQuestion: () => void;
  onCloseLicence: () => void;
  onConfirm: () => void;
  onInstall: (row: ModelRow) => void;
  onLicence: (row: ModelRow) => void;
  onPause: () => void;
  onUse: (row: ModelRow) => void;
  question?: ModelQuestion;
  row: ModelRow;
  used: boolean;
};

const ModelCard: FC<ModelCardProps> = ({
  fitness,
  free,
  installState,
  licence,
  onAsk,
  onCancelQuestion,
  onCloseLicence,
  onConfirm,
  onInstall,
  onLicence,
  onPause,
  onUse,
  question,
  row,
  used,
}) => {
  const { manifest, publisherKey } = row.pack;
  const { id } = manifest;
  const name = displayText(manifest.name, 64);
  const signer = useMemo(
    () => describePublisher(manifest.publisher, publisherKey),
    [manifest.publisher, publisherKey]
  );
  const active =
    installState.active?.id === id ? installState.active : undefined;
  const busyElsewhere = installState.active !== undefined && !active;
  const failure =
    installState.failure?.id === id ? installState.failure : undefined;
  const state = cardState(
    row,
    active !== undefined,
    installState.installed === id
  );
  const kept = row.record ? keptBytes(row.record) : 0;
  const unfit = cannotRunModel(fitness);
  const room =
    state === "available" || state === "paused" || state === "update"
      ? roomText(manifest.totalBytes - (state === "paused" ? kept : 0), free)
      : undefined;
  const asked = question?.id === id ? question : undefined;
  const sheet = licence?.id === id ? licence : undefined;
  const { antOn } = useSettings();
  const installLabel = {
    available: "Install",
    damaged: "Install again",
    paused: "Resume",
    update: "Install the new version",
  };
  let status: string | undefined;

  if (active) {
    status = installProgressText(active.progress);
    if (active.cancelling) status += " · cancelling…";
    else if (active.pausing) {
      status += ` · pausing after this ${active.progress.part ? "part" : "file"}`;
    }
  } else if (state === "paused") {
    status = pausedText(row.record?.done.length ?? 0, manifest, kept);
  } else if (state === "installed") {
    status = `Installed · ${formatStorageSize(kept)} in this browser`;
  } else if (state === "damaged") {
    status = `${row.missing} of its files are gone from this browser's storage: install it again to fetch them.`;
  } else if (state === "update") {
    status = `Version ${displayText(row.record?.manifest.version)} is installed; ${displayText(manifest.version)} is available.`;
  }

  return (
    <li className="model">
      <h4 className="model-name">
        {name}
        {(state === "installed" || state === "damaged") && (
          <em className="badge">Installed</em>
        )}
        {used && <em className="badge new used">{USED_BY_ANT_TEXT}</em>}
      </h4>
      <PublisherLine signer={signer} />
      {manifest.description && (
        <p className="description">{displayText(manifest.description, 300)}</p>
      )}
      <p className="facts">
        {`Version ${displayText(manifest.version)} · ${formatStorageSize(
          downloadBytes(manifest)
        )} download · ${graphicsMemoryText(manifest.engine.vramMB)} · Licence: ${displayText(
          manifest.licence,
          64
        )}`}
        {manifest.licenceFile !== undefined && (
          <>
            {" "}
            <button
              aria-expanded={sheet !== undefined}
              className="link"
              onClick={() => (sheet ? onCloseLicence() : onLicence(row))}
              type="button"
            >
              View licence
            </button>
          </>
        )}
      </p>
      <p className={unfit ? "fitness unfit" : "fitness"}>
        {fitnessText(fitness, manifest)}
      </p>
      {antOn && (
        <p className="ask-ant">
          <button
            className="link"
            onClick={() =>
              askAnt(ASK_ANT_MODEL_QUESTION, { context: { app: "AppStore" } })
            }
            type="button"
          >
            {ASK_ANT_MODEL_LABEL}
          </button>
        </p>
      )}
      {!row.listed && (
        <p className="hint">No longer listed by the OS: it can be removed.</p>
      )}
      { }
      {room && !(failure?.room && !active) && <p className="warning">{room}</p>}
      {status && (
        <p className="status" role="status">
          {status}
        </p>
      )}
      {failure && !active && (
        <p className="warning" role="alert">{`Stopped: ${failure.message}.`}</p>
      )}
      {active && (
        <progress
          aria-label={`${name}: installing`}
          max={Math.max(1, active.progress.totalBytes)}
          value={active.progress.bytesDone}
        />
      )}
      <div className="actions">
        {state === "installing" ? (
          <>
            <StyledButton
              disabled={active?.pausing || active?.cancelling}
              onClick={onPause}
            >
              {active?.pausing ? "Pausing…" : "Pause"}
            </StyledButton>
            <StyledButton
              disabled={active?.cancelling}
              onClick={() => onAsk({ action: "cancel", id })}
            >
              Cancel
            </StyledButton>
          </>
        ) : (
          <>
            {state !== "installed" && (
              <StyledButton
                aria-label={`${installLabel[state]} ${name}`}
                disabled={busyElsewhere || (unfit && state === "available")}
                onClick={() => onInstall(row)}
                title={busyElsewhere ? ANOTHER_INSTALL_TEXT : undefined}
              >
                {installLabel[state]}
              </StyledButton>
            )}
            {state === "paused" && (
              <StyledButton onClick={() => onAsk({ action: "cancel", id })}>
                Cancel
              </StyledButton>
            )}
            {!used &&
              row.record?.installedAt !== undefined &&
              (state === "installed" || state === "update") && (
                <StyledButton
                  aria-label={`${USE_MODEL_LABEL}: ${name}`}
                  onClick={() => onUse(row)}
                >
                  {USE_MODEL_LABEL}
                </StyledButton>
              )}
            {(state === "installed" ||
              state === "damaged" ||
              state === "update") && (
              <StyledButton
                aria-label={`Remove ${name}`}
                onClick={() => onAsk({ action: "remove", id })}
              >
                Remove
              </StyledButton>
            )}
          </>
        )}
      </div>
      {asked && (
        <div aria-label="Confirm" className="confirm" role="group">
          <p>{confirmText(asked.action, name, kept)}</p>
          <footer>
            <StyledButton onClick={onConfirm}>
              {asked.action === "remove" ? "Remove" : "Cancel the install"}
            </StyledButton>
            <StyledButton onClick={onCancelQuestion}>
              {asked.action === "remove" ? "Keep it" : "Go on"}
            </StyledButton>
          </footer>
        </div>
      )}
      {sheet && (
        <section aria-label={`Licence of ${name}`} className="licence">
          <header>
            <h5>{`Licence: ${displayText(manifest.licence, 64)}`}</h5>
            <StyledButton onClick={onCloseLicence}>Close</StyledButton>
          </header>
          {sheet.text === undefined &&
            sheet.failed === undefined &&
            sheet.note === undefined && (
              <p className="hint">
                Downloading the licence from the Autonomi network…
              </p>
            )}
          {sheet.note !== undefined && <p className="hint">{sheet.note}</p>}
          {sheet.failed !== undefined && (
            <p className="warning" role="alert">
              {`The licence could not be shown: ${sheet.failed}.`}
            </p>
          )}
          {sheet.text !== undefined && <pre>{sheet.text}</pre>}
        </section>
      )}
    </li>
  );
};

const ModelList: FC<ModelListProps> = ({
  focusRequest,
  onFocused,
  ready = true,
  refreshKey = 0,
}) => {
  const store = useModelStore(refreshKey);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { failed, keptTotal, loading, rows } = store;

  useEffect(() => {
    let timer = 0;

    if (focusRequest && ready && !loading) {
      timer = window.setTimeout(() => {
        const heading = headingRef.current;

        heading?.scrollIntoView?.({ block: "start" });
        heading?.focus({ preventScroll: true });
        onFocused?.();
      }, 0);
    }

    return () => window.clearTimeout(timer);
  }, [focusRequest, loading, onFocused, ready]);

  let list: React.JSX.Element;

  if (loading) {
    list = <p className="hint">Loading…</p>;
  } else if (rows.length === 0) {
    list = (
      <p className="hint">{failed ? MODELS_FAILED_TEXT : NO_MODELS_TEXT}</p>
    );
  } else {
    list = (
      <ul className="models">
        {rows.map((row) => (
          <ModelCard
            key={row.pack.manifest.id}
            fitness={store.fitness}
            free={store.free}
            installState={store.installState}
            licence={store.licence}
            onAsk={store.ask}
            onCancelQuestion={store.cancelQuestion}
            onCloseLicence={store.closeLicence}
            onConfirm={store.confirm}
            onInstall={store.install}
            onLicence={store.showLicence}
            onPause={store.pause}
            onUse={store.use}
            question={store.question}
            row={row}
            used={store.usedId === row.pack.manifest.id}
          />
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby={headingId} className="models-group">
      <h3 ref={headingRef} id={headingId} tabIndex={-1}>
        {`${MODELS_HEADING} (${rows.length})`}
      </h3>
      <p className="hint">{MODELS_NOTE}</p>
      {keptTotal > 0 && (
        <p className="hint">
          {`Models in this browser: ${formatStorageSize(keptTotal)}${
            store.free === undefined
              ? ""
              : ` · ${formatStorageSize(store.free)} left for the OS`
          }`}
        </p>
      )}
      {store.notice && (
        <p className="model-notice" role="status">
          {store.notice}
          <button
            aria-label="Dismiss"
            className="dismiss"
            onClick={store.dismissNotice}
            type="button"
          >
            ×
          </button>
        </p>
      )}
      {failed && rows.length > 0 && (
        <p className="warning">{MODELS_FAILED_TEXT}</p>
      )}
      {!loading && store.leftOut > 0 && (
        <p className="warning left-out">{leftOutText(store.leftOut)}</p>
      )}
      {list}
    </section>
  );
};

export default memo(ModelList);
