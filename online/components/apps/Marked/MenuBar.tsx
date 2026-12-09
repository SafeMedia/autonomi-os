import { memo, useMemo } from "react";
import { useMarkedContext } from "components/apps/Marked/MarkedContext";
import MenuBar from "components/system/MenuBar";
import { type MenuItem } from "contexts/menu/useMenuContextState";
import { PREVENT_SCROLL } from "utils/constants";

const MarkedMenuBar: FC = () => {
  const { fileButtonRef, openCredits, openFile, openLocalFile } =
    useMarkedContext();
  const items = useMemo<MenuItem[]>(() => {
    const fromMenu = (action: () => void) => (): void => {
      fileButtonRef.current?.focus(PREVENT_SCROLL);
      action();
    };

    return [
      { action: fromMenu(openFile), label: "Open file" },
      { action: fromMenu(openLocalFile), label: "Open local file" },
      { action: fromMenu(openCredits), label: "Credits" },
    ];
  }, [fileButtonRef, openCredits, openFile, openLocalFile]);

  return <MenuBar fileButtonRef={fileButtonRef} items={items} />;
};

export default memo(MarkedMenuBar);
