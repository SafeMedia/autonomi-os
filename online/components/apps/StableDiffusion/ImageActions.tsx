import { memo } from "react";
import {
  type ImageActions as Actions,
  type ActionStatus,
} from "components/apps/StableDiffusion/useImageActions";
import StyledButton from "components/system/Dialogs/StyledButton";

type ImageActionsProps = {
  actions: Actions;
  generating: boolean;
};

export const PUBLIC_NOTE =
  "The picture becomes a public file on Autonomi; it cannot be deleted.";

const selectAll = ({ target }: React.FocusEvent<HTMLInputElement>): void =>
  target.select();

const Status: FC<{ actions: Actions; status: ActionStatus }> = ({
  actions: {
    answerCost,
    cancelUpload,
    copyAddress,
    discardUpload,
    openAddress,
    openFolder,
    resumeUpload,
  },
  status,
}) => {
  switch (status.kind) {
    case "saved":
      return (
        <p>
          {"Saved to "}
          <button
            className="link"
            onClick={() => openFolder(status.folder)}
            title="Open the folder in File Explorer"
            type="button"
          >
            {status.folder}
          </button>
          {`${status.folder.endsWith("/") ? "" : "/"}${status.name}`}
        </p>
      );
    case "working":
      return (
        <div className="row">
          <p>{status.text}</p>
          {status.cancellable && (
            <StyledButton onClick={cancelUpload} type="button">
              Cancel
            </StyledButton>
          )}
        </div>
      );
    case "confirm":
      return (
        <>
          <div className="row">
            <p>{`Uploading costs ${status.cost.text}. Pay and upload?`}</p>
            <StyledButton
              onClick={() => answerCost(true)}
              title={`${status.cost.atto} attos`}
              type="button"
            >
              Pay
            </StyledButton>
            <StyledButton onClick={() => answerCost(false)} type="button">
              Cancel
            </StyledButton>
          </div>
          <p>{PUBLIC_NOTE}</p>
        </>
      );
    case "uploaded":
      return (
        <>
          <div className="row">
            <p>
              {status.earlier
                ? "The earlier picture uploaded. Address:"
                : "Uploaded. Address:"}
            </p>
            <StyledButton onClick={copyAddress} type="button">
              {status.copied ? "Copied" : "Copy"}
            </StyledButton>
            <StyledButton
              onClick={openAddress}
              title="Open it in the Autonomi Browser"
              type="button"
            >
              Open
            </StyledButton>
          </div>
          {status.address !== undefined && (
            <input
              aria-label="Autonomi address"
              className="address"
              onFocus={selectAll}
              spellCheck={false}
              type="text"
              value={status.address}
              readOnly
            />
          )}
          {status.note && <p>{status.note}</p>}
        </>
      );
    case "retained":
      return (
        <div className="row">
          <p>{status.text}</p>
          <StyledButton onClick={resumeUpload} type="button">
            Resume
          </StyledButton>
          <StyledButton onClick={discardUpload} type="button">
            Discard
          </StyledButton>
        </div>
      );
    default:
      return <p>{status.text}</p>;
  }
};

const ImageActions: FC<ImageActionsProps> = ({ actions, generating }) => (
  <div className="actions">
    <div className="buttons">
      <StyledButton
        disabled={generating || actions.busy || actions.held}
        onClick={actions.saveImage}
        type="button"
      >
        Save image
      </StyledButton>
      <StyledButton
        disabled={generating || actions.busy || actions.held}
        onClick={actions.uploadImage}
        type="button"
      >
        Upload to Autonomi
      </StyledButton>
    </div>
    <div className="action-status" role="status">
      {actions.status && <Status actions={actions} status={actions.status} />}
    </div>
  </div>
);

export default memo(ImageActions);
