import dynamic from "next/dynamic";
import { useEffect } from "react";
import useAskToUpload from "components/apps/FilesToUpdate/useAskToUpload";
import useRestoreOffer from "components/apps/RestoreFiles/useRestoreOffer";
import { useSettingsOpener } from "components/apps/Settings/useOpenSettings";
import AppsLoader from "components/system/Apps/AppsLoader";
import Desktop from "components/system/Desktop";
import Corner from "components/system/Desktop/Corner";
import Taskbar from "components/system/Taskbar";
import useWalletMissingNotice from "components/system/WalletMissingNotice/useWalletMissingNotice";
import useAntFiles from "hooks/useAntFiles";
import useAppUpdates from "hooks/useAppUpdates";
import useBackgroundInstalls from "hooks/useBackgroundInstalls";
import useFollowedCatalogs from "hooks/useFollowedCatalogs";
import useGlobalErrorHandler from "hooks/useGlobalErrorHandler";
import useGlobalKeyboardShortcuts from "hooks/useGlobalKeyboardShortcuts";
import useIFrameFocuser from "hooks/useIFrameFocuser";
import useInstalledApps from "hooks/useInstalledApps";
import { useKeptListBackups } from "hooks/useListBackup";
import useMessengerCleanup from "hooks/useMessengerCleanup";
import useOtherAppsShortcuts from "hooks/useOtherAppsShortcuts";
import useRestoredShortcuts from "hooks/useRestoredShortcuts";
import useUploadsHistory from "hooks/useUploadsHistory";
import useUrlLoader from "hooks/useUrlLoader";
import { keepCanvasesReadable } from "utils/readableCanvas";
import { askPersistenceOnce } from "utils/storagePersistence";

if (typeof window !== "undefined") keepCanvasesReadable(window);

const Ant = dynamic(() => import("components/system/Ant"));

const Index: FC = () => {
  useEffect(() => {
    askPersistenceOnce().catch(() => {
      // empty
    });
  }, []);
  useIFrameFocuser();
  useUrlLoader();
  useGlobalKeyboardShortcuts();
  useGlobalErrorHandler();
  useInstalledApps();
  useBackgroundInstalls();
  useRestoredShortcuts();
  useOtherAppsShortcuts();
  useMessengerCleanup();
  useUploadsHistory();
  useFollowedCatalogs();
  useAppUpdates();
  useAntFiles();
  useAskToUpload();
  useKeptListBackups();
  useRestoreOffer();
  useWalletMissingNotice();
  useSettingsOpener();

  return (
    <Desktop>
      <Ant />
      <Taskbar />
      <AppsLoader />
      <Corner />
    </Desktop>
  );
};

export default Index;
