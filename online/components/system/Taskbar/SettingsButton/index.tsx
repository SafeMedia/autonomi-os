import { memo, useCallback } from "react";
import useOpenSettings from "components/apps/Settings/useOpenSettings";
import StyledSettingsButton from "components/system/Taskbar/SettingsButton/StyledSettingsButton";
import useTaskbarContextMenu from "components/system/Taskbar/useTaskbarContextMenu";
import { useConnectionsLevel } from "utils/connections";
import { CLICK_FOCUSABLE_ELEMENT } from "utils/constants";
import { label } from "utils/functions";
import { type ConnectionsLevel } from "utils/settings";


export const SETTINGS_TITLE = "Settings";

export const connectionsTooltip = (
  level: Exclude<ConnectionsLevel, "all">
): string =>
  level === "autonomi"
    ? "Connections: Autonomi network only"
    : "Connections: none";

const GEAR_PATH =
  "M6.57 2.48L6.76 0.6A7.5 7.5 0 0 1 9.24 0.6L9.43 2.48A5.7 5.7 0 0 1 10.89 3.09L12.36 1.89A7.5 7.5 0 0 1 14.11 3.64L12.91 5.11A5.7 5.7 0 0 1 13.52 6.57L15.4 6.76A7.5 7.5 0 0 1 15.4 9.24L13.52 9.43A5.7 5.7 0 0 1 12.91 10.89L14.11 12.36A7.5 7.5 0 0 1 12.36 14.11L10.89 12.91A5.7 5.7 0 0 1 9.43 13.52L9.24 15.4A7.5 7.5 0 0 1 6.76 15.4L6.57 13.52A5.7 5.7 0 0 1 5.11 12.91L3.64 14.11A7.5 7.5 0 0 1 1.89 12.36L3.09 10.89A5.7 5.7 0 0 1 2.48 9.43L0.6 9.24A7.5 7.5 0 0 1 0.6 6.76L2.48 6.57A5.7 5.7 0 0 1 3.09 5.11L1.89 3.64A7.5 7.5 0 0 1 3.64 1.89L5.11 3.09A5.7 5.7 0 0 1 6.57 2.48ZM10.4 8A2.4 2.4 0 1 0 5.6 8A2.4 2.4 0 1 0 10.4 8Z";

const GearIcon: FC = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 16 16"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d={GEAR_PATH} fillRule="evenodd" />
  </svg>
);

type SettingsButtonProps = {
  clockWidth: number;
  hasAI: boolean;
};

const SettingsButton: FC<SettingsButtonProps> = ({ clockWidth, hasAI }) => {
  const openSettings = useOpenSettings();
  const onClick = useCallback((): void => openSettings(), [openSettings]);
  const level = useConnectionsLevel();
  const tooltip = level === "all" ? undefined : connectionsTooltip(level);

  return (
    <StyledSettingsButton
      $clockWidth={clockWidth}
      $hasAI={hasAI}
      onClick={onClick}
      {...CLICK_FOCUSABLE_ELEMENT}
      {...(tooltip
        ? label(tooltip, `${SETTINGS_TITLE}, ${tooltip}`)
        : label(SETTINGS_TITLE))}
      {...useTaskbarContextMenu()}
    >
      <GearIcon />
      {tooltip && <span aria-hidden="true" className="connections-mark" />}
    </StyledSettingsButton>
  );
};

export default memo(SettingsButton);
