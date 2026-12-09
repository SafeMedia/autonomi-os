import { useCallback, useRef, useState } from "react";
import BootIndicator from "components/system/Desktop/BootIndicator";
import ConnectWallet from "components/system/Desktop/ConnectWallet";
import StyledDesktop from "components/system/Desktop/StyledDesktop";
import useWallpaper from "components/system/Desktop/Wallpapers/useWallpaper";
import FileManager from "components/system/Files/FileManager";
import { DESKTOP_PATH } from "utils/constants";

const Desktop: FC = ({ children }) => {
  const desktopRef = useRef<HTMLElement | null>(null);
  const [booting, setBooting] = useState(true);
  const loaded = useCallback((): void => setBooting(false), []);

  useWallpaper(desktopRef);

  return (
    <StyledDesktop ref={desktopRef}>
      <FileManager
        onLoaded={loaded}
        url={DESKTOP_PATH}
        allowMovingDraggableEntries
        hideLoading
        hideScrolling
        isDesktop
        loadIconsImmediately
      />
      <BootIndicator booting={booting} />
      <ConnectWallet />
      {children}
    </StyledDesktop>
  );
};

export default Desktop;
