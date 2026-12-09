import { memo } from "react";
import StyledNewTabBar from "components/apps/Browser/StyledNewTabBar";
import { openSettingsAt } from "components/apps/Settings/settingsOpener";
import { INTERNET_OFF_TEXT } from "utils/connections";

export const SETTINGS_LINK_TEXT = "Settings › Network";

const ConnectionsOffBar: FC = () => (
  <StyledNewTabBar role="status">
    <p title={INTERNET_OFF_TEXT}>{INTERNET_OFF_TEXT}</p>
    <button
      className="link"
      onClick={() => openSettingsAt("Network")}
      type="button"
    >
      {SETTINGS_LINK_TEXT}
    </button>
  </StyledNewTabBar>
);

export default memo(ConnectionsOffBar);
