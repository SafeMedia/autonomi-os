import { memo } from "react";
import StyledOnlineImagesBar from "components/apps/Marked/StyledOnlineImagesBar";
import { openSettingsAt } from "components/apps/Settings/settingsOpener";
import { onlineImagesNotice } from "utils/apps/fileOrigins";
import {
  INTERNET_OFF_TEXT,
  kindAllowed,
  useConnectionsLevel,
} from "utils/connections";

export const LOAD_ONLINE_IMAGES_LABEL = "Load online images";
export const NETWORK_SETTINGS_LABEL = "Settings › Network";

type OnlineImagesBarProps = {
  appName?: string;
  notice?: string;
  onLoadOnlineImages?: () => void;
};

const OnlineImagesBar: FC<OnlineImagesBarProps> = ({
  appName = "",
  notice: noticeText,
  onLoadOnlineImages,
}) => {
  const internetOff = !kindAllowed("web", useConnectionsLevel());
  const never = onLoadOnlineImages === undefined;
  const notice =
    internetOff && !never
      ? INTERNET_OFF_TEXT
      : (noticeText ?? onlineImagesNotice(appName));

  return (
    <StyledOnlineImagesBar role="status">
      <p title={notice}>{notice}</p>
      {!never &&
        (internetOff ? (
          <button onClick={() => openSettingsAt("Network")} type="button">
            {NETWORK_SETTINGS_LABEL}
          </button>
        ) : (
          <button onClick={onLoadOnlineImages} type="button">
            {LOAD_ONLINE_IMAGES_LABEL}
          </button>
        ))}
    </StyledOnlineImagesBar>
  );
};

export default memo(OnlineImagesBar);
