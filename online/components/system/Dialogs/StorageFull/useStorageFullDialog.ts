import { useCallback } from "react";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import {
  STORAGE_FULL_NOTICE_ACTION,
  STORAGE_FULL_PID,
  storageFullDialogs,
  type StorageFullGate,
  storageFullNoticeId,
  storageFullSummary,
  storageFullTitle,
} from "components/system/Dialogs/StorageFull/functions";
import { type StorageFullRequest } from "components/system/Dialogs/StorageFull/types";
import { endNotice, showNotice } from "components/system/Notices/functions";
import { useProcessesActions } from "contexts/process";

export type StorageFullPlace = {
  inFront: boolean;
  returnFocus?: () => void;
};

const IN_FRONT: StorageFullPlace = { inFront: true };

const useStorageFullDialog = (
  gate: StorageFullGate = storageFullDialogs
): ((request: StorageFullRequest, place?: StorageFullPlace) => void) => {
  const { open } = useProcessesActions();
  const openAppStore = useOpenAppStore();

  return useCallback(
    (
      request: StorageFullRequest,
      { inFront, returnFocus }: StorageFullPlace = IN_FRONT
    ): void => {
      const { icon, identity, limit } = request;

      if (inFront) {
        if (!gate.claim(identity, limit, "dialog")) return;

        endNotice(storageFullNoticeId(identity), "replaced");
        open(
          STORAGE_FULL_PID,
          {
            storageFull: returnFocus
              ? {
                  ...request,
                  onClose: (choice) => {
                    if (choice === "close") returnFocus();
                  },
                }
              : request,
          },
          icon
        );
        return;
      }

      if (!gate.claim(identity, limit, "notice")) return;

      const shown = showNotice({
        action: {
          label: STORAGE_FULL_NOTICE_ACTION,
          onClick: () => openAppStore({ app: identity, section: "storage" }),
        },
        icon,
        id: storageFullNoticeId(identity),
        onEnd: () => gate.release(identity, "notice"),
        text: storageFullSummary(request),
        title: storageFullTitle(request),
      });

      if (!shown) gate.release(identity, "notice");
    },
    [gate, open, openAppStore]
  );
};

export default useStorageFullDialog;
