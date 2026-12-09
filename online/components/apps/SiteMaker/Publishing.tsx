import {
  NO_WALLET_TEXT,
  type PublishingState,
} from "components/apps/SiteMaker/usePublishing";
import { type SiteMakerState } from "components/apps/SiteMaker/useSiteMaker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { shortAddress } from "utils/apps/autonomiLinks";


export const PUBLIC_NOTE =
  "An upload is public and permanent: anyone with its address can read it.";
const OPEN_LABEL = "Open in the Autonomi Browser";

const UploadStatus: FC<{ publishing: PublishingState }> = ({ publishing }) => {
  const { flow } = publishing;
  const { status } = flow;

  switch (status.state) {
    case "awaitingConfirmation":
      return (
        <>
          <p>{`Uploading costs ${status.cost.text}. ${PUBLIC_NOTE}`}</p>
          <div className="row">
            <StyledButton
              onClick={flow.pay}
              title={`${status.cost.atto} attos`}
            >
              Pay
            </StyledButton>
            <StyledButton onClick={flow.decline}>Cancel</StyledButton>
          </div>
        </>
      );
    case "idle":
      // eslint-disable-next-line unicorn/no-null
      return null;
    case "retained":
      return (
        <div className="row">
          <p>{status.text}</p>
          <StyledButton onClick={flow.resume}>Resume</StyledButton>
          <StyledButton onClick={flow.discard}>Discard</StyledButton>
        </div>
      );
    case "uploaded":
      return (
        <>
          <div className="row">
            <p>Uploaded. The address of the page:</p>
            <StyledButton onClick={flow.copyAddress}>
              {status.copied ? "Copied" : "Copy"}
            </StyledButton>
            <StyledButton onClick={publishing.openUploaded}>
              {OPEN_LABEL}
            </StyledButton>
          </div>
          <input
            aria-label="Page address"
            className="address"
            spellCheck={false}
            type="text"
            value={status.address}
            readOnly
          />
          {status.note && <p>{status.note}</p>}
        </>
      );
    case "uploading":
      return (
        <>
          <div className="row">
            <p>{status.text}</p>
            {status.cancellable && (
              <StyledButton onClick={flow.cancel}>Cancel</StyledButton>
            )}
          </div>
          {flow.progress && (
            <progress
              aria-label="Upload progress"
              max={flow.progress.total}
              value={flow.progress.done}
            />
          )}
        </>
      );
    default:
      return <p>{status.text}</p>;
  }
};

const Publishing: FC<{
  publishing: PublishingState;
  state: SiteMakerState;
}> = ({ publishing, state }) => {
  const record = state.open?.record;
  const { flow } = publishing;
  const showing =
    record?.lasting ||
    flow.status.state !== "idle" ||
    publishing.status ||
    publishing.note ||
    (record?.versions.length ?? 0) > 0 ||
    !publishing.wallet;

  if (!showing) {
    // eslint-disable-next-line unicorn/no-null
    return null;
  }

  return (
    <section aria-label="Publishing" className="publishing">
      {record?.lasting && (
        <div className="row">
          <p>
            Upgradable address, which always leads to the newest version:{" "}
            <code>{record.lasting}</code>
          </p>
          <StyledButton onClick={publishing.copyLasting}>Copy</StyledButton>
          <StyledButton onClick={publishing.openLasting}>
            {OPEN_LABEL}
          </StyledButton>
        </div>
      )}
      {!publishing.wallet && <p className="muted">{NO_WALLET_TEXT}</p>}
      <UploadStatus publishing={publishing} />
      {publishing.note && <p>{publishing.note}</p>}
      <p className="muted" role="status">
        {publishing.status}
      </p>
      {record && record.versions.length > 0 && (
        <details>
          <summary>{`Versions before this one (${record.versions.length})`}</summary>
          <ol>
            {record.versions.map(({ address, published }) => (
              <li key={address}>
                <code title={address}>{shortAddress(address)}</code>
                {` · ${new Date(published).toLocaleString("en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}`}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
};

export default Publishing;
