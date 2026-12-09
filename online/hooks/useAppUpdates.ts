import { useEffect } from "react";
import {
  type AppUpdate,
  availableUpdates,
} from "components/apps/AppStore/updates";
import useOpenAppStore, {
  APP_STORE_PID,
} from "components/apps/AppStore/useOpenAppStore";
import { showNotice } from "components/system/Notices/functions";
import processDirectory from "contexts/process/directory";
import { ignoredVersions } from "hooks/useAppUpdateNotice";
import { whenAppsRegistered } from "utils/apps/registryState";


export const APP_UPDATES_START_MS = 20_000;
export const APP_UPDATES_EVERY_MS = 6 * 60 * 60 * 1000;
export const APP_UPDATES_NOTICE_ID = "app-updates";
export const APP_UPDATES_NOTICE_TITLE = "App updates";
export const APP_UPDATES_TOLD_KEY = "autonomi-os-app-updates-told";

export const appUpdatesText = (updates: readonly AppUpdate[]): string =>
  updates.length === 1
    ? `${updates[0].name} ${updates[0].version} is ready to install from the App Store.`
    : `${updates.length} apps have updates in the App Store: ${updates
        .map(({ name }) => name)
        .join(", ")}.`;

const readTold = (): Record<string, string> => {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(APP_UPDATES_TOLD_KEY) ?? "{}"
    );

    return typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string"
          )
        )
      : {};
  } catch {
    return {};
  }
};

const writeTold = (told: Record<string, string>): void => {
  try {
    localStorage.setItem(APP_UPDATES_TOLD_KEY, JSON.stringify(told));
  } catch {
    // empty
  }
};

const useAppUpdates = (): void => {
  const openAppStore = useOpenAppStore();

  useEffect(() => {
    let stopped = false;
    const look = async (): Promise<void> => {
      await whenAppsRegistered();

      const ignored = ignoredVersions();
      const updates = (
        await availableUpdates().catch((): AppUpdate[] => [])
      ).filter(({ id, version }) => ignored[id] !== version);

      if (stopped || updates.length === 0) return;

      const told = readTold();
      const fresh = updates.filter(({ id, version }) => told[id] !== version);

      if (fresh.length === 0) return;

      const shown = showNotice({
        action: {
          label: "Open App Store",
          onClick: () =>
            openAppStore(updates.length === 1 ? { app: updates[0].id } : {}),
        },
        icon: processDirectory[APP_STORE_PID]?.icon,
        id: APP_UPDATES_NOTICE_ID,
        text: appUpdatesText(updates),
        title: APP_UPDATES_NOTICE_TITLE,
      });

      if (shown) {
        writeTold({
          ...told,
          ...Object.fromEntries(
            updates.map(({ id, version }) => [id, version])
          ),
        });
      }
    };
    const first = window.setTimeout(look, APP_UPDATES_START_MS);
    const every = window.setInterval(look, APP_UPDATES_EVERY_MS);

    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [openAppStore]);
};

export default useAppUpdates;
