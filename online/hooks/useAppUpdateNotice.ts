import { useEffect } from "react";
import { availableUpdates } from "components/apps/AppStore/updates";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import { showNotice } from "components/system/Notices/functions";
import { whenAppsRegistered } from "utils/apps/registryState";


export const APP_UPDATE_IGNORED_KEY = "autonomi-os-app-update-ignored";
export const APP_UPDATE_TITLE = "Update available";
export const UPDATE_LABEL = "Update";
export const IGNORE_VERSION_LABEL = "Ignore this version";

export const appUpdateNoticeId = (appId: string): string =>
  `app-update-${appId}`;

export const appUpdateText = (name: string, version: string): string =>
  `${name} ${version} is ready to install from the App Store.`;

export const ignoredVersions = (): Record<string, string> => {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(APP_UPDATE_IGNORED_KEY) ?? "{}"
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

export const ignoreVersion = (appId: string, version: string): void => {
  try {
    localStorage.setItem(
      APP_UPDATE_IGNORED_KEY,
      JSON.stringify({ ...ignoredVersions(), [appId]: version })
    );
  } catch {
    // empty
  }
};

const useAppUpdateNotice = (appId?: string, icon?: string): void => {
  const openAppStore = useOpenAppStore();

  useEffect(() => {
    let stopped = false;
    const told = async (): Promise<void> => {
      if (!appId) return;

      await whenAppsRegistered();

      const updates = await availableUpdates();
      const update = updates.find(({ id }) => id === appId);

      if (stopped || !update || ignoredVersions()[appId] === update.version) {
        return;
      }

      showNotice({
        action: {
          label: UPDATE_LABEL,
          onClick: () => openAppStore({ app: appId }),
        },
        ...(icon && { icon }),
        id: appUpdateNoticeId(appId),
        persistent: true,
        secondAction: {
          label: IGNORE_VERSION_LABEL,
          onClick: () => ignoreVersion(appId, update.version),
        },
        text: appUpdateText(update.name, update.version),
        title: APP_UPDATE_TITLE,
      });
    };

    told().catch(() => {
      // empty
    });

    return () => {
      stopped = true;
    };
  }, [appId, icon, openAppStore]);
};

export default useAppUpdateNotice;
