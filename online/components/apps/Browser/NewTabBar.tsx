import { memo } from "react";
import StyledNewTabBar from "components/apps/Browser/StyledNewTabBar";
import { CloseIcon } from "components/system/Window/Titlebar/WindowActionIcons";
import { label } from "utils/functions";

export const NEW_TAB_BAR_TEXT =
  "If this page says it refused to connect, the website does not allow being shown inside another page, which is how this Browser shows it.";

type NewTabBarProps = {
  host: string;
  onClose: () => void;
  onOpen: () => void;
};

const NewTabBar: FC<NewTabBarProps> = ({ host, onClose, onOpen }) => (
  <StyledNewTabBar role="status">
    <p title={NEW_TAB_BAR_TEXT}>{NEW_TAB_BAR_TEXT}</p>
    <button
      onClick={onOpen}
      title="Open in a new tab of your browser"
      type="button"
    >
      Open in a new tab
    </button>
    <button
      className="close"
      onClick={onClose}
      type="button"
      {...label(`Close (not shown again for ${host})`)}
    >
      <CloseIcon />
    </button>
  </StyledNewTabBar>
);

export default memo(NewTabBar);
