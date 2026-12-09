import { memo, useCallback, useEffect, useRef, useState } from "react";
import { getFormattedSize } from "apps/dbviewer/format";
import { CloseIcon } from "apps/dbviewer/icons";
import { KIND_CONTENT_TYPES, KIND_NAMES } from "apps/dbviewer/kinds";
import { type Source } from "apps/dbviewer/openSource";
import { copyText, errorText, openLink } from "apps/dbviewer/os";
import { pendingPlace } from "apps/dbviewer/pendingUploads";
import { PUBLIC_NOTE, sizeProblem } from "apps/dbviewer/upload";
import UploadState from "apps/dbviewer/UploadState";
import { type SourcesHandle } from "apps/dbviewer/useSources";
import useUpload from "apps/dbviewer/useUpload";


export const UPLOAD_TITLE = "Upload new version";
export const UPLOAD_BUTTON = "Upload";
export const CLOSE_LABEL = "Close";
export const SAVES_FIRST_TEXT = "Unsaved changes are saved to the file first.";
export const NO_FOLDER_UPLOAD_NOTE =
  "Without a folder, the new address is kept only while this window is open.";
export const UPLOADED_VERSION_TEXT =
  "Uploaded. The new version's address is recorded with the source.";
export const NOT_SAVED_TEXT = "The file was not saved: nothing was uploaded.";
export const COPY_ADDRESS_LABEL = "Copy address";
export const COPY_LINK_LABEL = "Copy link";
export const OPEN_IN_BROWSER_LABEL = "Open in Autonomi Browser";
export const uploadLine = (source: Source): string =>
  `${source.record.name} · ${KIND_NAMES[source.record.kind]}${
    source.record.size === undefined
      ? ""
      : ` · ${getFormattedSize(source.record.size)}`
  }`;

type UploadSheetProps = {
  onClose: () => void;
  source: Source;
  sources: SourcesHandle;
};

const UploadSheet: FC<UploadSheetProps> = ({ onClose, source, sources }) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const flow = useUpload();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(false);
  const { record } = source;
  const modified = source.db?.modified === true;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const upload = useCallback(async (): Promise<void> => {
    if (flow.busy || busy) return;

    setBusy(true);
    setProblem(undefined);

    try {
      if (modified) {
        let saved = await sources.saveSource(record.id);

        if (saved.kind === "needs-save-as") {
          saved = await sources.saveSourceAs(record.id);
        }
        if (saved.kind !== "saved") {
          setProblem(saved.kind === "refused" ? saved.text : NOT_SAVED_TEXT);

          return;
        }
      }

      const bytes = sources.exportBytes(record.id);

      if (!bytes) {
        setProblem(NOT_SAVED_TEXT);

        return;
      }

      const tooSmallOrLarge = sizeProblem(bytes.length);

      if (tooSmallOrLarge) {
        setProblem(tooSmallOrLarge);

        return;
      }

      const place = pendingPlace(sources.folder);

      flow.reset();
      await flow.start(
        {
          bytes: new Uint8Array(bytes).buffer,
          contentType: KIND_CONTENT_TYPES[record.kind],
          name: record.name,
        },
        async ({ address, size }) => {
          await sources.addVersion(record.id, {
            address,
            at: new Date().toISOString(),
            size: size > 0 ? size : bytes.length,
          });

          return { state: "saved" };
        },
        place && { ...place, kind: "version", source: record.id }
      );
    } catch (error) {
      setProblem(
        errorText(error) ? `${errorText(error)}.` : "The upload could not be made."
      );
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [busy, flow, modified, record, sources]);

  const { status } = flow;
  const address = status.state === "uploaded" ? status.address : undefined;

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
        aria-labelledby="upload-title"
        aria-modal="true"
        className="sheet"
        role="dialog"
      tabIndex={-1}
      >
        <div className="sheet-head">
          <h2 id="upload-title">{UPLOAD_TITLE}</h2>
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
          <p>
            <strong>{uploadLine(source)}</strong>
          </p>
          <p className="dim">{PUBLIC_NOTE}</p>
          {modified && <p className="dim">{SAVES_FIRST_TEXT}</p>}
          {!sources.folder && <p className="dim">{NO_FOLDER_UPLOAD_NOTE}</p>}
          <UploadState
            upload={flow}
            uploaded={
              address && (
                <>
                  <p role="status">{UPLOADED_VERSION_TEXT}</p>
                  <p className="dim">autonomi://{address}</p>
                  <div className="card-actions">
                    <button
                      className="pill"
                      onClick={() => {
                        copyText(address).catch(() => {
                          // empty
                        });
                      }}
                      type="button"
                    >
                      {COPY_ADDRESS_LABEL}
                    </button>
                    <button
                      className="pill"
                      onClick={() => {
                        copyText(`autonomi://${address}`).catch(() => {
                          // empty
                        });
                      }}
                      type="button"
                    >
                      {COPY_LINK_LABEL}
                    </button>
                    <button
                      className="pill"
                      onClick={() => {
                        openLink(`autonomi://${address}`).catch(() => {
                          // empty
                        });
                      }}
                      type="button"
                    >
                      {OPEN_IN_BROWSER_LABEL}
                    </button>
                  </div>
                </>
              )
            }
          />
          {problem && <p role="alert">{problem}</p>}
        </div>
        <div className="sheet-foot">
          <button className="pill" onClick={onClose} type="button">
            {CLOSE_LABEL}
          </button>
          {status.state !== "uploaded" && (
            <button
              className="pill primary"
              disabled={flow.busy || busy || !source.db}
              onClick={() => {
                upload().catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              {UPLOAD_BUTTON}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(UploadSheet);
