import { ACTIONS_LABEL } from "components/system/Taskbar/AI/constants";
import { openSearchWith } from "components/system/Taskbar/Search/openSearchWith";
import { useProcessesActions } from "contexts/process";
import { actionLabel, type AntAction } from "utils/assistant/actions";


const actionKey = (action: AntAction): string =>
  action.kind === "openApp"
    ? `app:${action.pid}`
    : action.kind === "search"
      ? `search:${action.text}`
      : `price:${action.path}`;

const ActionButton: FC<{ action: AntAction }> = ({ action }) => {
  const { open } = useProcessesActions();
  const run = (): void => {
    if (action.kind === "openApp") open(action.pid);
    else if (action.kind === "uploadPrice") {
      open("AutonomiAddFile", { url: action.path });
    } else openSearchWith(action.text);
  };

  return (
    <button className="ant-action" onClick={run} type="button">
      {actionLabel(action)}
    </button>
  );
};

const Actions: FC<{ actions: readonly AntAction[] }> = ({ actions }) => (
  <div aria-label={ACTIONS_LABEL} className="ant-actions" role="group">
    {actions.map((action) => (
      <ActionButton key={actionKey(action)} action={action} />
    ))}
  </div>
);

export default Actions;
