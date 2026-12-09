import { memo, useCallback, useRef } from "react";
import StyledMenuBar from "components/system/MenuBar/StyledMenuBar";
import { useMenu, useMenuActions } from "contexts/menu";
import {
  type MenuItem,
  type MenuState,
} from "contexts/menu/useMenuContextState";
import { CLICK_FOCUSABLE_ELEMENT } from "utils/constants";

type MenuBarProps = {
  fileButtonRef: React.RefObject<HTMLButtonElement | null>;
  items: MenuItem[];
};

const MenuBar: FC<MenuBarProps> = ({ fileButtonRef, items }) => {
  const { contextMenu, setMenu } = useMenuActions();
  const menu = useMenu();
  const isOpen = menu.items === items;
  const opensRef = useRef(true);
  const decide = useCallback((): void => {
    opensRef.current = !isOpen;
  }, [isOpen]);
  const toggle = useCallback((): void => {
    const button = fileButtonRef.current;

    if (!opensRef.current) {
      setMenu(Object.create(null) as MenuState);
    } else if (button) {
      contextMenu(() => items).onContextMenuCapture(
        undefined,
        button.getBoundingClientRect()
      );
    }

    opensRef.current = true;
  }, [contextMenu, fileButtonRef, items, setMenu]);

  return (
    <StyledMenuBar aria-label="Menu bar" className="menu-bar">
      <button
        ref={fileButtonRef}
        aria-expanded={isOpen}
        onClick={toggle}
        onKeyDownCapture={decide}
        onMouseDownCapture={decide}
        type="button"
        {...CLICK_FOCUSABLE_ELEMENT}
      >
        File
      </button>
    </StyledMenuBar>
  );
};

export default memo(MenuBar);
