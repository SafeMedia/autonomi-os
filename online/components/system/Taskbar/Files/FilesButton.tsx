import { memo, useCallback } from "react";
import { useTheme } from "styled-components";
import StyledFilesButton from "components/system/Taskbar/Files/StyledFilesButton";
import {
  FILES_BUTTON_TITLE,
  importFiles,
} from "components/system/Taskbar/functions";
import useTaskbarContextMenu from "components/system/Taskbar/useTaskbarContextMenu";
import { useMenuPreload } from "hooks/useMenuPreload";
import { CLICK_FOCUSABLE_ELEMENT } from "utils/constants";
import { label } from "utils/functions";

type FilesButtonProps = {
  filesVisible: boolean;
  toggleFiles: (showMenu?: boolean) => void;
};

const AccountIcon = memo(() => (
  <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />
  </svg>
));

const FilesButton: FC<FilesButtonProps> = ({ filesVisible, toggleFiles }) => {
  const {
    sizes: { taskbar },
  } = useTheme();
  const onClick = useCallback(() => toggleFiles(), [toggleFiles]);

  return (
    <StyledFilesButton
      $active={filesVisible}
      $left={taskbar.button.width}
      aria-expanded={filesVisible}
      aria-haspopup="dialog"
      {...(filesVisible && { "aria-controls": "filesMenu" })}
      onClick={onClick}
      {...CLICK_FOCUSABLE_ELEMENT}
      {...label(FILES_BUTTON_TITLE)}
      {...useTaskbarContextMenu()}
      {...useMenuPreload(importFiles)}
    >
      <AccountIcon />
    </StyledFilesButton>
  );
};

export default memo(FilesButton);
