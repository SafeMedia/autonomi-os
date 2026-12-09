import { memo, useMemo } from "react";
import { useVideoPlayerContext } from "components/apps/VideoPlayer/VideoPlayerContext";
import MenuBar from "components/system/MenuBar";
import { type MenuItem } from "contexts/menu/useMenuContextState";

const VideoPlayerMenuBar: FC = () => {
  const { fileButtonRef, loadAutonomiFile, openLocalFile } =
    useVideoPlayerContext();
  const items = useMemo<MenuItem[]>(
    () => [
      { action: openLocalFile, label: "Open file" },
      { action: loadAutonomiFile, label: "Load Autonomi file" },
    ],
    [loadAutonomiFile, openLocalFile]
  );

  return <MenuBar fileButtonRef={fileButtonRef} items={items} />;
};

export default memo(VideoPlayerMenuBar);
