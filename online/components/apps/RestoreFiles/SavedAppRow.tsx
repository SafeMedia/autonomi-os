import { memo, useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_APP_ICON } from "components/apps/AppStore/functions";
import Icon from "styles/common/Icon";
import {
  type AppDataFileSystem,
  type AppRestoreOutcome,
  DENIED_TEXT,
  fullSentence,
  INSTALLED_HERE_TEXT,
  leftOutText,
  NO_ADDRESS_TEXT,
  noteAppRestore,
  OTHER_PUBLISHER_TEXT,
  ownDataOf,
  putBackApp,
  REINSTALL_ASKED_TEXT,
  type SavedAppStanding,
  standingOf,
} from "utils/apps/appRestore";
import { type SavedApp, savedDataBytes } from "utils/apps/appSnapshot";
import { type InstalledApp } from "utils/apps/packStore";
import { keyFingerprint } from "utils/apps/signature";
import { getFormattedSize } from "utils/functions";


export const REINSTALL_LABEL = "Reinstall";
export const PUT_BACK_LABEL = "Put back";
export const CANCEL_LABEL = "Cancel";
export const MISSING_TEXT =
  "Not installed here: Reinstall installs it again from the Autonomi network, through the App Store.";
export const PUTTING_BACK_TEXT = "Putting its settings and data back…";

export const ownDataText = (name: string, newer: boolean): string =>
  `${name} has settings or data of its own here${newer ? ", changed after the snapshot was saved" : ""}: putting the snapshot's back replaces them.`;

const standingText = ({ kind }: SavedAppStanding): string => {
  switch (kind) {
    case "missing":
      return MISSING_TEXT;
    case "no-address":
      return NO_ADDRESS_TEXT;
    case "other":
      return OTHER_PUBLISHER_TEXT;
    default:
      return INSTALLED_HERE_TEXT;
  }
};

export const outcomeText = (outcome: AppRestoreOutcome): string => {
  switch (outcome.state) {
    case "asked":
      return REINSTALL_ASKED_TEXT;
    case "denied":
      return DENIED_TEXT;
    default:
      return fullSentence(outcome.text);
  }
};

type SavedAppRowProps = {
  app: SavedApp;
  fs: AppDataFileSystem & {
    stat: (path: string) => Promise<{ mtimeMs: number }>;
  };
  installed?: InstalledApp;
  onReinstall: (app: SavedApp) => void;
  outcome?: AppRestoreOutcome;
  savedAt: number;
};

const SavedAppRow: FC<SavedAppRowProps> = ({
  app,
  fs,
  installed,
  onReinstall,
  outcome,
  savedAt,
}) => {
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<{ newer: boolean }>();
  const mountedRef = useRef(false);
  const standing = standingOf(app, installed);
  const { address, name, publisher, publisherKey, version } = app;
  const left = leftOutText(app);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const putBack = useCallback(async (): Promise<void> => {
    setBusy(true);
    setQuestion(undefined);

    const text = await putBackApp(app, fs, { grants: true }).catch(
      (error: unknown) =>
        `Its settings and data could not be put back: ${error instanceof Error ? error.message : String(error)}`
    );

    noteAppRestore(app.id, { state: "back", text });
    if (mountedRef.current) setBusy(false);
  }, [app, fs]);
  const askPutBack = useCallback(async (): Promise<void> => {
    setBusy(true);

    const own = await ownDataOf(app, savedAt, fs).catch(() => ({
      newer: false,
      replaces: true,
    }));

    if (own.replaces) {
      if (mountedRef.current) {
        setQuestion({ newer: own.newer });
        setBusy(false);
      }

      return;
    }

    await putBack();
  }, [app, fs, putBack, savedAt]);
  const back = outcome?.state === "back";
  let button: React.ReactElement = <span />;

  if (standing.kind === "missing" && !back) {
    button = (
      <button
        aria-label={`${REINSTALL_LABEL} ${name}`}
        onClick={() => onReinstall(app)}
        type="button"
      >
        {REINSTALL_LABEL}
      </button>
    );
  } else if (standing.kind === "same" && !back) {
    button = (
      <button
        aria-label={`${PUT_BACK_LABEL} ${name}'s settings and data`}
        disabled={busy || question !== undefined}
        onClick={() => {
          askPutBack();
        }}
        type="button"
      >
        {PUT_BACK_LABEL}
      </button>
    );
  }

  return (
    <li className="file" data-app={app.id}>
      <span />
      <Icon imgSize={32} src={DEFAULT_APP_ICON} singleSrc />
      <div className="what">
        <span className="name" title={app.id}>
          {name}
        </span>
        <span className="folder">
          {`App · version ${version} · ${publisher || "Unknown publisher"} · ${publisherKey ? `key ${keyFingerprint(publisherKey)}` : "key unknown"}`}
        </span>
        <p className={`status${outcome?.state === "failed" ? " failed" : ""}`}>
          {busy
            ? PUTTING_BACK_TEXT
            : outcome
              ? outcomeText(outcome)
              : standingText(standing)}
        </p>
        {left && <p className="status">{left}</p>}
        {question && (
          <div
            aria-label={`Put back ${name}'s settings and data`}
            className="question"
            role="group"
          >
            <p>{ownDataText(name, question.newer)}</p>
            <div className="buttons">
              <button
                onClick={() => {
                  putBack();
                }}
                type="button"
              >
                {PUT_BACK_LABEL}
              </button>
              <button onClick={() => setQuestion(undefined)} type="button">
                {CANCEL_LABEL}
              </button>
            </div>
          </div>
        )}
      </div>
      <span className="when" />
      {address ? (
        <span className="address" title={`Autonomi address ${address}`}>
          {`${address.slice(0, 6)}…${address.slice(-4)}`}
        </span>
      ) : (
        <span className="address">No address</span>
      )}
      <span className="size">{getFormattedSize(savedDataBytes(app))}</span>
      {button}
    </li>
  );
};

export default memo(SavedAppRow);
