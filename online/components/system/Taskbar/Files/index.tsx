import { memo, useCallback, useEffect, useState } from "react";
import { useTheme } from "styled-components";
import AutonomiFilesCount from "components/system/Taskbar/Files/AutonomiFilesCount";
import SnapshotAddress from "components/system/Taskbar/Files/SnapshotAddress";
import StyledFiles from "components/system/Taskbar/Files/StyledFiles";
import {
  FILES_BUTTON_TITLE,
  maybeCloseTaskbarMenu,
} from "components/system/Taskbar/functions";
import useTaskbarItemTransition from "components/system/Taskbar/useTaskbarItemTransition";
import { useFileSystemActions } from "contexts/fileSystem";
import { useCurrentUser } from "hooks/useCurrentUser";
import { FOCUSABLE_ELEMENT } from "utils/constants";
import { disconnectWallet, shortenAddress } from "utils/wallet";

type FilesProps = {
  toggleFiles: (showMenu?: boolean) => void;
};

const countAllFiles = async (
  readdir: (dirPath: string) => Promise<string[]>,
  lstat: (dirPath: string) => Promise<{ isDirectory: () => boolean }>,
  path = "/"
): Promise<number> => {
  let count = 0;

  try {
    const entries = await readdir(path);

    for (const entry of entries) {
      const fullPath = `${path}${path.endsWith("/") ? "" : "/"}${entry}`;

      try {
        // eslint-disable-next-line no-await-in-loop
        const stats = await lstat(fullPath);

        count += stats.isDirectory()
          ? // eslint-disable-next-line no-await-in-loop
            await countAllFiles(readdir, lstat, fullPath)
          : 1;
      } catch {
        // empty
      }
    }
  } catch {
    // empty
  }

  return count;
};

const Files: FC<FilesProps> = ({ toggleFiles }) => {
  const {
    sizes: { search },
  } = useTheme();
  const menuRef = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      node.focus();
    }
  }, []);
  const filesTransition = useTaskbarItemTransition(
    search.maxHeight,
    true,
    0.1,
    0
  );
  const walletAddress = useCurrentUser();
  const [localFileCount, setLocalFileCount] = useState<number>(0);
  const [isCountingFiles, setIsCountingFiles] = useState(true);
  const { lstat, readdir } = useFileSystemActions();

  useEffect(() => {
    const performFileCount = async (): Promise<void> => {
      setIsCountingFiles(true);
      const count = await countAllFiles(readdir, lstat);
      setLocalFileCount(count);
      setIsCountingFiles(false);
    };

    performFileCount();
  }, [readdir, lstat]);

  const handleSignOut = useCallback(() => {
    disconnectWallet();
    toggleFiles(false);
  }, [toggleFiles]);

  return (
    <StyledFiles
      ref={menuRef}
      id="filesMenu"
      onBlurCapture={(event) =>
        maybeCloseTaskbarMenu(
          event,
          event.currentTarget,
          toggleFiles,
          undefined,
          FILES_BUTTON_TITLE,
          true
        )
      }
      onKeyDown={({ key }) => {
        if (key === "Escape") toggleFiles(false);
      }}
      {...filesTransition}
      {...FOCUSABLE_ELEMENT}
    >
      <div className="container">
        <div className="left-section">
          <div className="content-wrapper">
            <h1>Account</h1>
            <div className="info">
              <div>
                <div className="label">Wallet</div>
                <p title={walletAddress}>{shortenAddress(walletAddress)}</p>
              </div>
              <SnapshotAddress />
              <div>
                <div className="label">Autonomi Files</div>
                <AutonomiFilesCount />
              </div>
              <div>
                <div className="label">Local Files</div>
                <p>{isCountingFiles ? "Counting..." : localFileCount}</p>
              </div>
            </div>
          </div>
          <button
            className="sign-out-button"
            onClick={handleSignOut}
            type="button"
          >
            Sign Out
          </button>
        </div>
        <div className="right-section">
          { }
        </div>
      </div>
    </StyledFiles>
  );
};

export default memo(Files);
