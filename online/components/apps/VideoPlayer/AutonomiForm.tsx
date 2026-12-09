import { memo, useCallback, useEffect, useId } from "react";
import {
  progressText,
  startingText,
} from "components/apps/VideoPlayer/functions";
import { useVideoPlayerContext } from "components/apps/VideoPlayer/VideoPlayerContext";
import StyledButton from "components/system/Dialogs/StyledButton";
import { PREVENT_SCROLL } from "utils/constants";

const MAX_ADDRESS_LENGTH = 256;

type AutonomiFormProps = {
  focusOnMount?: boolean;
};

const AutonomiForm: FC<AutonomiFormProps> = ({ focusOnMount = false }) => {
  const {
    addressInputRef,
    addressText,
    cancel,
    changeAddress,
    invalidAddress,
    notice,
    openFromAutonomi,
    progress,
    status,
  } = useVideoPlayerContext();
  const inputId = useId();
  const statusId = useId();
  const busyText = progress
    ? progressText(progress)
    : status?.state === "starting"
      ? startingText(
          typeof status.key !== "string" && status.key.audio ? "audio" : "video"
        )
      : undefined;
  const busy = busyText !== undefined;
  const failureText =
    notice ?? (status?.state === "failed" ? status.text : undefined);
  const downloading = progress?.phase === "downloading" ? progress : undefined;
  const submit = useCallback(
    (event: React.SubmitEvent<HTMLFormElement>): void => {
      event.preventDefault();

      if (busy) return;

      addressInputRef.current?.focus(PREVENT_SCROLL);
      openFromAutonomi(addressText);
    },
    [addressInputRef, addressText, busy, openFromAutonomi]
  );

  useEffect(() => {
    if (focusOnMount) {
      addressInputRef.current?.focus(PREVENT_SCROLL);
      addressInputRef.current?.select();
    }
  }, [addressInputRef, focusOnMount]);

  return (
    <form className="autonomi" onSubmit={submit}>
      <label htmlFor={inputId}>Autonomi address</label>
      <div className="row">
        <input
          ref={addressInputRef}
          aria-describedby={statusId}
          aria-invalid={invalidAddress || undefined}
          autoComplete="off"
          id={inputId}
          maxLength={MAX_ADDRESS_LENGTH}
          onChange={(event) => changeAddress(event.target.value)}
          placeholder="Autonomi Address"
          readOnly={busy}
          spellCheck={false}
          type="text"
          value={addressText}
        />
        <StyledButton
          disabled={busy || addressText.trim() === ""}
          type="submit"
        >
          Open from Autonomi
        </StyledButton>
      </div>
      <div className="status" id={statusId}>
        {busy ? (
          <>
            <p role="status">{busyText}</p>
            <progress
              aria-label="Opening progress"
              max={downloading ? Math.max(1, downloading.total) : undefined}
              value={downloading?.loaded}
            />
            <StyledButton onClick={cancel} type="button">
              Cancel
            </StyledButton>
          </>
        ) : (
          failureText && <p role="alert">{failureText}</p>
        )}
      </div>
    </form>
  );
};

export default memo(AutonomiForm);
