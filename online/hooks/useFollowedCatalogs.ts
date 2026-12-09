import { useEffect } from "react";
import { showNotice } from "components/system/Notices/functions";
import { useProcessesActions } from "contexts/process";
import processDirectory from "contexts/process/directory";
import {
  checkFollowedCatalogs,
  followedCatalogs,
  watchFollowedFiles,
} from "utils/apps/followedCatalogs";
import { autonomiAllowed } from "utils/connections";


export const FOLLOWED_CHECK_START_MS = 15_000;
export const FOLLOWED_LOOK_EVERY_MS = 60 * 60 * 1000;
export const FOLLOWED_NOTICE_ID = "followed-catalogs";
export const FOLLOWED_NOTICE_TITLE = "Catalog changes to review";

export const followedNoticeText = (count: number): string =>
  count === 1
    ? "A catalog you follow has a new version with a change that waits for you."
    : `${count} catalogs you follow have new versions with changes that wait for you.`;

const useFollowedCatalogs = (): void => {
  const { open } = useProcessesActions();

  useEffect(() => watchFollowedFiles(), []);

  useEffect(() => {
    const controller = new AbortController();
    const look = async (): Promise<void> => {
      if (!autonomiAllowed() || followedCatalogs().length === 0) return;

      const outcomes = await checkFollowedCatalogs({
        signal: controller.signal,
      }).catch(() => new Map<string, string>());

      if (controller.signal.aborted) return;

      const waiting = [...outcomes.values()].filter(
        (outcome) => outcome === "held" || outcome === "changedHere"
      ).length;

      if (waiting > 0) {
        showNotice({
          action: { label: "Review", onClick: () => open("CatalogCrafter") },
          icon: processDirectory.CatalogCrafter?.icon,
          id: FOLLOWED_NOTICE_ID,
          text: followedNoticeText(waiting),
          title: FOLLOWED_NOTICE_TITLE,
        });
      }
    };
    const first = window.setTimeout(look, FOLLOWED_CHECK_START_MS);
    const every = window.setInterval(look, FOLLOWED_LOOK_EVERY_MS);

    return () => {
      controller.abort();
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [open]);
};

export default useFollowedCatalogs;
