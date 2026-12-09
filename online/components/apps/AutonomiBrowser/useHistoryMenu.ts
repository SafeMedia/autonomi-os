import { useMemo } from "react";
import { useMenuActions } from "contexts/menu";
import { type ContextMenuCapture } from "contexts/menu/useMenuContextState";

const useHistoryMenu = (
  history: string[],
  position: number,
  moveHistory: (step: number) => void,
  labelOf: (url: string) => string
): {
  backMenu: ContextMenuCapture;
  forwardMenu: ContextMenuCapture;
} => {
  const { contextMenu } = useMenuActions();

  return {
    backMenu: useMemo(
      () =>
        contextMenu?.(() =>
          history
            .slice(0, position)
            .map((url, index) => ({
              action: () => moveHistory(index - position),
              label: labelOf(url),
            }))
            .reverse()
        ),
      [contextMenu, history, labelOf, moveHistory, position]
    ),
    forwardMenu: useMemo(
      () =>
        contextMenu?.(() =>
          history.slice(position + 1).map((url, index) => ({
            action: () => moveHistory(index + 1),
            label: labelOf(url),
          }))
        ),
      [contextMenu, history, labelOf, moveHistory, position]
    ),
  };
};

export default useHistoryMenu;
