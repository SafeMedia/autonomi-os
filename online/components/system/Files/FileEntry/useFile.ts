import { basename, extname, join } from "path";
import { sayConnectionsOff } from "components/apps/Settings/connectionsNotice";
import { endNotice, showNotice } from "components/system/Notices/functions";
import { useFileSystemActions } from "contexts/fileSystem";
import {
  getProcess,
  getProcesses,
  useProcessesActions,
} from "contexts/process";
import processDirectory from "contexts/process/directory";
import { useSessionActions } from "contexts/session";
import { isOsRecord } from "utils/apps/fileHandles";
import { internetAllowed } from "utils/connections";
import {
  DESKTOP_PATH,
  FOLDER_BACK_ICON,
  ICON_PATH,
  PROCESS_DELIMITER,
} from "utils/constants";
import { copyBufferUrl, isYouTubeUrl } from "utils/functions";
import type * as Ipfs from "utils/ipfs";

type UseFile = (pid: string, icon?: string) => Promise<void>;

const loadIpfs = (): Promise<typeof Ipfs> => import("utils/ipfs");

export const osRecordText = (name: string): string =>
  `${name} is one of the OS's own records; apps cannot open it. Its contents are in Settings (sync records) and the Uploads window.`;

const useFile = (url: string, path: string): UseFile => {
  const { setForegroundId, updateRecentFiles } = useSessionActions();
  const { createPath, updateFolder } = useFileSystemActions();
  const { minimize, open, url: setUrl } = useProcessesActions();

  return async (pid: string, icon?: string) => {
    if (isOsRecord(url)) {
      const id = `os-record:${url}`;

      endNotice(id, "replaced");
      showNotice({
        icon: `${ICON_PATH}/settings.webp`,
        id,
        title: osRecordText(basename(url)),
      });

      return;
    }

    const {
      icon: processIcon,
      preferProcessIcon,
      singleton,
    } = processDirectory[pid] || {};
    const activePid = singleton
      ? Object.keys(getProcesses()).find(
          (id) => id === pid || id.startsWith(`${pid}${PROCESS_DELIMITER}`)
        )
      : "";
    let runUrl = url;

    if (url.startsWith("ipfs://")) {
      if (!internetAllowed()) {
        sayConnectionsOff("IPFS");
        return;
      }

      const { getIpfsFileName, getIpfsResource } = await loadIpfs();
      const ipfsData = await getIpfsResource(url);

      runUrl = join(
        DESKTOP_PATH,
        await createPath(
          await getIpfsFileName(url, ipfsData),
          DESKTOP_PATH,
          ipfsData
        )
      );

      updateFolder(DESKTOP_PATH, basename(runUrl));
    }

    if (activePid) {
      setUrl(activePid, runUrl);
      if (getProcess(activePid)?.minimized) minimize(activePid);
      setForegroundId(activePid);
    } else {
      const windowIcon =
        singleton || icon === FOLDER_BACK_ICON || preferProcessIcon
          ? processIcon
          : icon;

      open(
        pid || "OpenWith",
        { url: runUrl },
        windowIcon?.startsWith("blob:")
          ? await copyBufferUrl(windowIcon).catch(() => processIcon)
          : windowIcon
      );

      const recentUrl = runUrl || path;

      if (recentUrl && pid) {
        updateRecentFiles(
          recentUrl,
          pid,
          isYouTubeUrl(recentUrl) ? basename(path, extname(path)) : undefined
        );
      }
    }
  };
};

export default useFile;
