import { memo, useCallback } from "react";
import useOpenFilesToUpdate from "components/apps/FilesToUpdate/useOpenFilesToUpdate";
import {
  useFilesToUpdateCount,
  useRemovedFilesCount,
} from "components/apps/FilesToUpdate/usePendingFiles";
import AutonomiMark, { SYNC_MARK_SIZE } from "components/system/AutonomiMark";
import StyledSyncWarning from "components/system/Taskbar/SyncWarning/StyledSyncWarning";
import useTaskbarContextMenu from "components/system/Taskbar/useTaskbarContextMenu";
import { CLICK_FOCUSABLE_ELEMENT } from "utils/constants";
import { label } from "utils/functions";


const MOST_SHOWN = 99;

export const syncWarningTitle = (count: number): string =>
  count === 1
    ? "1 file has changed since it was uploaded"
    : `${count} files have changed since they were uploaded`;

export const removedOnlyTitle = (removed: number): string =>
  `Nothing to upload: ${removed === 1 ? "1 file" : `${removed} files`} removed from the list`;

export const syncWarningCount = (count: number): string =>
  count > MOST_SHOWN ? `${MOST_SHOWN}+` : String(count);

type SyncWarningProps = {
  clockWidth: number;
  hasAI: boolean;
};

const SyncWarning: FC<SyncWarningProps> = ({ clockWidth, hasAI }) => {
  const count = useFilesToUpdateCount();
  const removed = useRemovedFilesCount();
  const openFilesToUpdate = useOpenFilesToUpdate();
  const onClick = useCallback(
    (): void => openFilesToUpdate(),
    [openFilesToUpdate]
  );
  const contextMenu = useTaskbarContextMenu();

  // eslint-disable-next-line unicorn/no-null
  if (count === 0 && removed === 0) return null;

  return (
    <StyledSyncWarning
      $clockWidth={clockWidth}
      $hasAI={hasAI}
      onClick={onClick}
      {...CLICK_FOCUSABLE_ELEMENT}
      {...label(
        count > 0 ? syncWarningTitle(count) : removedOnlyTitle(removed)
      )}
      {...contextMenu}
    >
      <AutonomiMark size={SYNC_MARK_SIZE} />
      {count > 0 && <span>{syncWarningCount(count)}</span>}
    </StyledSyncWarning>
  );
};

export default memo(SyncWarning);
