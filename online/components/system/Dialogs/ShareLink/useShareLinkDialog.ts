import { useCallback } from "react";
import {
  leadsElsewhere,
  SHARE_LINK_PID,
  SHARE_WINDOW_WIDTH,
  shareWindowHeight,
} from "components/system/Dialogs/ShareLink/functions";
import { type ShareLinkRequest } from "components/system/Dialogs/ShareLink/types";
import { useProcessesActions } from "contexts/process";

const useShareLinkDialog = (): ((request: ShareLinkRequest) => void) => {
  const { open } = useProcessesActions();

  return useCallback(
    (request: ShareLinkRequest): void => {
      open(
        SHARE_LINK_PID,
        {
          defaultSize: {
            height: shareWindowHeight(
              Boolean(request.link.start),
              leadsElsewhere(window.location)
            ),
            width: SHARE_WINDOW_WIDTH,
          },
          shareLink: request,
        },
        request.icon
      );
    },
    [open]
  );
};

export default useShareLinkDialog;
