import { memo } from "react";
import { KNOWN_TEXT, type Upload } from "apps/automusic/useUpload";


export const UPLOADED_TEXT = "Uploaded, and added to the library.";
export const WRITING_TEXT = "Uploaded; adding it to the library…";
export const notAddedText = (address: string, problem: string): string =>
  `Uploaded (address ${address}), but it could not be added to the library: ${problem.replace(/\.$/, "")}.`;

export type Written =
  | { address: string; problem: string; state: "failed" }
  | { state: "writing" }
  | { state: "written" };

export const WrittenState: FC<{
  onAddAgain: () => void;
  written?: Written;
  writtenText: string;
}> = ({ onAddAgain, written, writtenText }) => {
  if (written?.state === "failed") {
    return (
      <>
        <p role="alert">{notAddedText(written.address, written.problem)}</p>
        <div className="upload-buttons">
          <button className="pill primary" onClick={onAddAgain} type="button">
            Add again
          </button>
        </div>
      </>
    );
  }

  return <p>{written?.state === "written" ? writtenText : WRITING_TEXT}</p>;
};

type UploadStateProps = {
  upload: Upload;
  uploaded: React.ReactNode;
};

const UploadState: FC<UploadStateProps> = ({ upload, uploaded }) => {
  const { status } = upload;

  switch (status.state) {
    case "idle":
      // eslint-disable-next-line unicorn/no-null
      return null;
    case "uploaded":
      return (
        <div className="upload-state">
          {status.known && <p>{KNOWN_TEXT}</p>}
          {uploaded}
        </div>
      );
    case "uploading":
      return (
        <div className="upload-state">
          <div className="upload-buttons">
            <p>{status.text}</p>
            {status.cancellable && (
              <button className="pill" onClick={upload.cancel} type="button">
                Cancel
              </button>
            )}
          </div>
          {status.total !== undefined && status.total > 0 && (
            <progress
              aria-label="Upload progress"
              max={status.total}
              value={status.loaded ?? 0}
            />
          )}
        </div>
      );
    default:
      return (
        <div className="upload-state">
          <p>{status.text}</p>
        </div>
      );
  }
};

export default memo(UploadState);
