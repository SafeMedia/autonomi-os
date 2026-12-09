import { useMenuActions } from "contexts/menu";
import { type ContextMenuCapture } from "contexts/menu/useMenuContextState";
import { removeBookmark } from "utils/apps/browserBookmarks";

export const OPEN_IN_NEW_TAB_LABEL = "Open in new tab";
export const REMOVE_BOOKMARK_LABEL = "Remove bookmark";

const useBookmarkMenu = (
  openInNewTab: (target: string, name?: string) => void
): ((target: string, name: string) => ContextMenuCapture) => {
  const { contextMenu } = useMenuActions();

  return (target, name) =>
    contextMenu(() => [
      {
        action: () => openInNewTab(target, name),
        label: OPEN_IN_NEW_TAB_LABEL,
      },
      { action: () => removeBookmark(target), label: REMOVE_BOOKMARK_LABEL },
    ]);
};

export default useBookmarkMenu;
