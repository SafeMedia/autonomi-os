import { memo, useEffect, useRef } from "react";
import { getFormattedSize, plural } from "apps/dbviewer/format";
import { CloseIcon } from "apps/dbviewer/icons";
import { KIND_NAMES } from "apps/dbviewer/kinds";
import {
  indexedText,
  type Source,
  statusText,
} from "apps/dbviewer/openSource";
import { copyText } from "apps/dbviewer/os";


export const DETAILS_TITLE = "Source details";
export const CLOSE_LABEL = "Close";
export const RAW_VIEWER_LABEL = "Raw viewer";
export const REDOWNLOAD_LABEL = "Download again";
export const UPLOAD_LABEL = "Upload new version…";
export const REMOVE_LABEL = "Remove";
export const COPY_LABEL = "Copy";
export const NO_ADDRESS_TEXT = "Not from Autonomi (no address).";
export const NO_VERSIONS_TEXT = "No version uploaded from here yet.";
export const IN_FOLDER_TEXT = "in the folder";
export const OUTSIDE_TEXTS = {
  computer: "a file of this computer (Save as… puts it in the folder)",
  os: "a file of the OS, written through the handle it gave",
} as const;

type DetailsSheetProps = {
  onClose: () => void;
  onRaw: (source: Source) => void;
  onRedownload: (source: Source) => void;
  onRemove: (source: Source) => void;
  onUpload: (source: Source) => void;
  source: Source;
};

const copy = (text: string): void => {
  copyText(text).catch(() => {
    // empty
  });
};

const DetailsSheet: FC<DetailsSheetProps> = ({
  onClose,
  onRaw,
  onRedownload,
  onRemove,
  onUpload,
  source,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const { record, status } = source;
  const state = statusText(status);
  const partial = source.indexInfo ? indexedText(source.indexInfo) : undefined;

  return (
    <div
      className="scrim"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        ref={dialogRef}
        aria-labelledby="details-title"
        aria-modal="true"
        className="sheet"
        role="dialog"
      tabIndex={-1}
      >
        <div className="sheet-head">
          <h2 id="details-title">{DETAILS_TITLE}</h2>
          <button
            aria-label={CLOSE_LABEL}
            className="icon-button"
            onClick={onClose}
            type="button"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="sheet-body">
          <dl className="details">
            <dt>Name</dt>
            <dd>{record.name}</dd>
            <dt>Kind</dt>
            <dd>{KIND_NAMES[record.kind]}</dd>
            <dt>Size</dt>
            <dd>{record.size === undefined ? "—" : getFormattedSize(record.size)}</dd>
            <dt>File</dt>
            <dd>
              {source.outside ? OUTSIDE_TEXTS[source.outside] : `${record.file} (${IN_FOLDER_TEXT})`}
            </dd>
            <dt>Added</dt>
            <dd>{record.addedAt.slice(0, 10)}</dd>
            <dt>Address</dt>
            <dd>
              {record.address ? (
                <span className="address-row">
                  <code>{record.address}</code>
                  <button className="pill" onClick={() => copy(record.address ?? "")} type="button">
                    {COPY_LABEL}
                  </button>
                </span>
              ) : (
                NO_ADDRESS_TEXT
              )}
            </dd>
            <dt>Versions uploaded</dt>
            <dd>
              {record.versions.length === 0 ? (
                NO_VERSIONS_TEXT
              ) : (
                <ul className="versions">
                  {[...record.versions].reverse().map((version) => (
                    <li key={`${version.address}-${version.at}`} className="address-row">
                      <code>{version.address}</code>
                      <span className="dim">
                        {version.at.slice(0, 10)}
                        {version.size === undefined ? "" : ` · ${getFormattedSize(version.size)}`}
                      </span>
                      <button className="pill" onClick={() => copy(version.address)} type="button">
                        {COPY_LABEL}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
            <dt>Tables</dt>
            <dd>
              {source.tables.length === 0
                ? "—"
                : source.tables
                    .map((table) =>
                      table.kind === "view"
                        ? `${table.name} (view)`
                        : `${table.name} (${plural(table.rowCount, "row")})`
                    )
                    .join(", ")}
            </dd>
            {(state || partial) && (
              <>
                <dt>Search</dt>
                <dd>{[state, partial].filter(Boolean).join(" · ")}</dd>
              </>
            )}
          </dl>
        </div>
        <div className="sheet-foot">
          <button className="pill danger" onClick={() => onRemove(source)} type="button">
            {REMOVE_LABEL}
          </button>
          <span className="spacer" />
          <button className="pill" onClick={() => onRaw(source)} type="button">
            {RAW_VIEWER_LABEL}
          </button>
          <button
            className="pill"
            disabled={!record.address}
            onClick={() => onRedownload(source)}
            type="button"
          >
            {REDOWNLOAD_LABEL}
          </button>
          <button className="pill accent" onClick={() => onUpload(source)} type="button">
            {UPLOAD_LABEL}
          </button>
        </div>
      </div>
    </div>
  );
};

export default memo(DetailsSheet);
