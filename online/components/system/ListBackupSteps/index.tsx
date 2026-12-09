import { type FC } from "react";
import StyledListBackupSteps from "components/system/ListBackupSteps/StyledListBackupSteps";
import { BACKUP_STEPS, type BackupStep } from "utils/apps/listPointer";


export const STEPS_LABEL = "Steps of saving the OS snapshot";
export const STEP_NAMES: Readonly<Record<BackupStep, string>> = {
  connect: "Connect",
  pay: "Pay",
  pointer: "Pointer",
  price: "Price",
  upload: "Upload",
};

type ListBackupStepsProps = {
  step: BackupStep;
};

const ListBackupSteps: FC<ListBackupStepsProps> = ({ step }) => {
  const at = BACKUP_STEPS.indexOf(step);
  const stateOf = (index: number): "ahead" | "current" | "done" => {
    if (index < at) return "done";

    return index === at ? "current" : "ahead";
  };

  return (
    <StyledListBackupSteps aria-label={STEPS_LABEL}>
      {BACKUP_STEPS.map((name, index) => (
        <li
          key={name}
          aria-current={index === at ? "step" : undefined}
          className={stateOf(index)}
        >
          {STEP_NAMES[name]}
        </li>
      ))}
    </StyledListBackupSteps>
  );
};

export default ListBackupSteps;
