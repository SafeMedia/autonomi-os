import { useEffect, useState } from "react";
import {
  DEFAULT_APP_ICON,
  type InstalledAppLike,
} from "components/apps/AppStore/functions";
import { loadAppIcon } from "hooks/useInstalledApps";

const useAppIcon = (icon: string, installed?: InstalledAppLike): string => {
  const [ownIcon, setOwnIcon] = useState<string>();
  const packHash = icon === DEFAULT_APP_ICON ? installed?.packHash : undefined;
  const iconFile = installed?.manifest.icon;

  useEffect(() => {
    let active = true;

    setOwnIcon(undefined);

    if (packHash && iconFile) {
      loadAppIcon({ manifest: { icon: iconFile }, packHash })
        .then((loaded) => {
          if (active) setOwnIcon(loaded);
        })
        .catch(() => {
          // empty
        });
    }

    return () => {
      active = false;
    };
  }, [iconFile, packHash]);

  return ownIcon ?? icon;
};

export default useAppIcon;
