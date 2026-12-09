import { memo, useId } from "react";
import {
  ANOTHER_DOWNLOAD_TEXT,
  downloadText,
  factsText,
  HIDE_DETAILS_LABEL,
  leftOutText,
  NO_SOURCES_TEXT,
  SHOW_DETAILS_LABEL,
  type SourceArchive,
  type SourceDownloadState,
  SOURCES_FAILED_TEXT,
  SOURCES_HEADING,
  SOURCES_NOTE,
} from "components/apps/AppStore/sourceArchives";
import useSourceStore from "components/apps/AppStore/useSourceStore";
import StyledButton from "components/system/Dialogs/StyledButton";


type SourceListProps = {
  refreshKey?: number;
};

type SourceCardProps = {
  archive: SourceArchive;
  busyElsewhere: boolean;
  download?: SourceDownloadState;
  onCancel: () => void;
  onDismiss: () => void;
  onDownload: (archive: SourceArchive) => void;
  onToggleDetails: (id: string) => void;
  showDetails: boolean;
};

const SourceCard: FC<SourceCardProps> = ({
  archive,
  busyElsewhere,
  download,
  onCancel,
  onDismiss,
  onDownload,
  onToggleDetails,
  showDetails,
}) => {
  const { autonomi, description, fileName, id, name, sha256, size } = archive;
  const active = download?.kind === "active" ? download : undefined;
  const status = download ? downloadText(download, fileName) : undefined;

  return (
    <li className="source">
      <h4 className="source-name">{name}</h4>
      <p className="description">{description}</p>
      <p className="facts">
        {factsText(archive)}{" "}
        <button
          aria-expanded={showDetails}
          className="link"
          onClick={() => onToggleDetails(id)}
          type="button"
        >
          {showDetails ? HIDE_DETAILS_LABEL : SHOW_DETAILS_LABEL}
        </button>
      </p>
      {showDetails && (
        <div className="details">
          <p className="key">{`SHA-256 ${sha256}`}</p>
          <p className="key">{`Autonomi address ${autonomi}`}</p>
        </div>
      )}
      {status &&
        (download?.kind === "failed" ? (
          <p className="warning" role="alert">
            {status}
          </p>
        ) : (
          <p className="status" role="status">
            {status}
          </p>
        ))}
      {active && (
        <progress
          aria-label={`${fileName}: downloading`}
          max={Math.max(1, size)}
          value={active.phase === "downloading" ? active.served : undefined}
        />
      )}
      <div className="actions">
        {active ? (
          <StyledButton
            aria-label={`Cancel the download of ${fileName}`}
            onClick={onCancel}
          >
            Cancel
          </StyledButton>
        ) : (
          <>
            <StyledButton
              aria-label={`Download ${fileName}`}
              disabled={busyElsewhere}
              onClick={() => onDownload(archive)}
              title={busyElsewhere ? ANOTHER_DOWNLOAD_TEXT : undefined}
            >
              Download
            </StyledButton>
            {download && (
              <StyledButton
                aria-label={`Dismiss the outcome of the download of ${fileName}`}
                onClick={onDismiss}
              >
                Dismiss
              </StyledButton>
            )}
          </>
        )}
      </div>
    </li>
  );
};

const SourceList: FC<SourceListProps> = ({ refreshKey = 0 }) => {
  const store = useSourceStore(refreshKey);
  const headingId = useId();
  const { archives, download, failed, leftOut, loading } = store;
  let list: React.JSX.Element;

  if (loading) {
    list = <p className="hint">Loading…</p>;
  } else if (archives.length === 0) {
    list = (
      <p className="hint">{failed ? SOURCES_FAILED_TEXT : NO_SOURCES_TEXT}</p>
    );
  } else {
    list = (
      <ul className="sources">
        {archives.map((archive) => (
          <SourceCard
            key={archive.id}
            archive={archive}
            busyElsewhere={
              download?.kind === "active" && download.id !== archive.id
            }
            download={download?.id === archive.id ? download : undefined}
            onCancel={store.cancel}
            onDismiss={store.dismiss}
            onDownload={store.start}
            onToggleDetails={store.toggleDetails}
            showDetails={store.shown === archive.id}
          />
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby={headingId} className="sources-group">
      <h3 id={headingId}>{`${SOURCES_HEADING} (${archives.length})`}</h3>
      <p className="hint">{SOURCES_NOTE}</p>
      {failed && archives.length > 0 && (
        <p className="warning">{SOURCES_FAILED_TEXT}</p>
      )}
      {!loading && leftOut > 0 && (
        <p className="warning left-out">{leftOutText(leftOut)}</p>
      )}
      {list}
    </section>
  );
};

export default memo(SourceList);
