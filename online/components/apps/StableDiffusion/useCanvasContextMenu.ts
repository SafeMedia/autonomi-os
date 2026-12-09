import { useCallback, useMemo } from "react";
import { useMenuActions } from "contexts/menu";
import {
  type ContextMenuCapture,
  type MenuItem,
} from "contexts/menu/useMenuContextState";
import { useSessionActions } from "contexts/session";
import { useSnapshots } from "hooks/useSnapshots";
import { DESKTOP_PATH, SAVE_PATH } from "utils/constants";
import { canvasToBuffer } from "utils/functions";

export type SaveCanvasImage = (
  savePath: string,
  fileName?: string,
  overwrite?: boolean
) => Promise<string>;

type CanvasContextMenu = ContextMenuCapture & {
  saveCanvasImage: SaveCanvasImage;
};

const useCanvasContextMenu = (
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  prompt: string,
  isImageReady: boolean
): CanvasContextMenu => {
  const { contextMenu } = useMenuActions();
  const { setWallpaper } = useSessionActions();
  const { createSnapshot } = useSnapshots();
  const saveCanvasImage = useCallback<SaveCanvasImage>(
    async (savePath, fileName = `${prompt}.png`, overwrite = false) => {
      if (canvasRef.current) {
        return createSnapshot(
          fileName,
          canvasToBuffer(canvasRef.current),
          undefined,
          overwrite,
          savePath
        );
      }

      return "";
    },
    [canvasRef, createSnapshot, prompt]
  );
  const menu = useMemo(
    () =>
      contextMenu?.(() => {
        const menuItems: MenuItem[] = [
          {
            action: () => saveCanvasImage(DESKTOP_PATH),
            disabled: !isImageReady,
            label: "Save to desktop",
          },
          {
            action: () =>
              saveCanvasImage(SAVE_PATH).then((newFileName) => {
                if (newFileName) {
                  setWallpaper(`${SAVE_PATH}/${newFileName}`);
                }
              }),
            disabled: !isImageReady,
            label: "Set as background",
          },
        ];
        return menuItems;
      }),
    [contextMenu, isImageReady, saveCanvasImage, setWallpaper]
  );

  return useMemo(() => ({ ...menu, saveCanvasImage }), [menu, saveCanvasImage]);
};

export default useCanvasContextMenu;
