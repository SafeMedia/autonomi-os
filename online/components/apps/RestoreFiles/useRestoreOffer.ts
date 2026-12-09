import { useEffect } from "react";
import { startOfferingRestore } from "components/apps/RestoreFiles/restoreOffer";
import useOpenRestoreFiles from "components/apps/RestoreFiles/useOpenRestoreFiles";
import { openSnapshotDialog } from "components/system/SnapshotDialog/snapshotDialogStore";

const useRestoreOffer = (): void => {
  const openRestoreFiles = useOpenRestoreFiles();

  useEffect(
    () => startOfferingRestore(openRestoreFiles, openSnapshotDialog),
    [openRestoreFiles]
  );
};

export default useRestoreOffer;
