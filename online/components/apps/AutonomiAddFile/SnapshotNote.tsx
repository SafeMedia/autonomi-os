import StyledButton from "components/system/Dialogs/StyledButton";
import ListBackupSteps from "components/system/ListBackupSteps";
import { useCurrentUser } from "hooks/useCurrentUser";
import useListBackup, { FINISHING_LABEL } from "hooks/useListBackup";
import { BACKUP_NOTE, backupQuestionText } from "utils/apps/listPointer";


export const ADD_FILE_WINDOW = "AutonomiAddFile";
export const ADD_FILE_PLACE = "the Add files to Autonomi window";
export const KEY_IN_BROWSER_TEXT =
  "Its key is in this browser only until you save your OS snapshot, which keeps it with your wallet for any browser.";
export const KEY_IN_SNAPSHOT_TEXT =
  "Its key is in your OS snapshot too: connect your wallet in another browser and restore it from there.";
export const KEY_ON_COMPUTER_TEXT =
  "Its key is in its Autonomi file, in a folder of your computer: keep that file, as the OS snapshot does not.";

type SnapshotNoteProps = {
  antPath?: string;
  keptAt: number;
  onComputer?: boolean;
  recordKept: boolean;
};

const SnapshotNote: FC<SnapshotNoteProps> = ({
  antPath,
  keptAt,
  onComputer = false,
  recordKept,
}) => {
  const user = useCurrentUser();
  const {
    agreed,
    asking,
    cancel,
    here,
    included,
    mine,
    running,
    saveLabel,
    start,
    step,
    text,
  } = useListBackup(ADD_FILE_WINDOW, ADD_FILE_PLACE);

  if (!recordKept && onComputer) {
    return <p className="note">{KEY_ON_COMPUTER_TEXT}</p>;
  }

  const inSnapshot =
    included !== undefined &&
    user !== undefined &&
    included.wallet === user.toLowerCase() &&
    included.readAt >= keptAt &&
    (recordKept || (antPath !== undefined && included.antPaths.has(antPath)));

  if (inSnapshot) {
    return <p className="note">{KEY_IN_SNAPSHOT_TEXT}</p>;
  }

  return (
    <>
      <div className="row">
        <p>{KEY_IN_BROWSER_TEXT}</p>
        {mine && running && !asking ? (
          <StyledButton disabled={agreed} onClick={cancel} type="button">
            {agreed ? FINISHING_LABEL : "Cancel"}
          </StyledButton>
        ) : (
          <StyledButton disabled={running} onClick={start} type="button">
            {saveLabel}
          </StyledButton>
        )}
      </div>
      {here && text && <p className="note">{text}</p>}
      {here && running && step && <ListBackupSteps step={step} />}
      {asking && (
        <div aria-label="Confirm" className="question" role="group">
          <p>{backupQuestionText(asking.question)}</p>
          <p className="note">{BACKUP_NOTE}</p>
          <div className="row">
            <StyledButton
              onClick={() => asking.answer(true)}
              title={`${asking.question.total.atto} attos`}
              type="button"
            >
              Pay
            </StyledButton>
            <StyledButton onClick={() => asking.answer(false)} type="button">
              Cancel
            </StyledButton>
          </div>
        </div>
      )}
    </>
  );
};

export default SnapshotNote;
