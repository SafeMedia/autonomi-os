import { basename, dirname, extname, join } from "path";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Buttons from "components/system/Dialogs/Properties/Buttons";
import useStats from "components/system/Dialogs/Properties/useStats";
import { readAutonomiAddress } from "components/system/Files/FileEntry/autonomiFileActions";
import {
  getFileType,
  getIconFromIni,
  getModifiedTime,
} from "components/system/Files/FileEntry/functions";
import { removeInvalidFilenameCharacters } from "components/system/Files/FileManager/functions";
import { useFileSystemActions, useFs } from "contexts/fileSystem";
import { useProcessesActions } from "contexts/process";
import directory from "contexts/process/directory";
import { useSessionActions } from "contexts/session";
import Icon from "styles/common/Icon";
import { isAntFile } from "utils/apps/antManifest";
import { subscribeSync, syncRecordOf } from "utils/apps/fileSync";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import {
  AUTONOMI_BADGE_ICON,
  DEFAULT_LOCALE,
  DESKTOP_PATH,
  DISBALE_AUTO_INPUT_FEATURES,
  FOLDER_ICON,
  SHORTCUT_ICON,
} from "utils/constants";
import {
  getExtension,
  getFormattedSize,
  haltEvent,
  omitEntry,
  saveUnpositionedDesktopIcons,
} from "utils/functions";
import { isComposingKey } from "utils/keyboard";

type TabProps = {
  icon: string;
  id: string;
  isShortcut: boolean;
  pid: string;
  tabPanel: React.HTMLAttributes<HTMLElement>;
  url: string;
};

const noRecord = (): undefined => undefined;

const dateTimeString = (date?: Date): string =>
  date
    ?.toLocaleString(DEFAULT_LOCALE, {
      dateStyle: "long",
      timeStyle: "medium",
    })
    .replace(" at ", ", ") || "";

const PRIVATE_UPLOAD_TEXT =
  "None: a private file, read by its key, which its Autonomi file holds.";

const GeneralTab: FC<TabProps> = ({
  icon,
  id,
  isShortcut,
  pid,
  tabPanel,
  url,
}) => {
  const { closeWithTransition, icon: setIcon } = useProcessesActions();
  const { setIconPositions } = useSessionActions();
  const extension = getExtension(url || "");
  const isAutonomiFile = isAntFile(url || "");
  const hidesExtension = isShortcut || isAutonomiFile;
  const [autonomiAddress, setAutonomiAddress] = useState<
    { address: string } | { text: string }
  >();
  const uploaded = useSyncExternalStore(
    subscribeSync,
    () => (url && !isAutonomiFile ? syncRecordOf(url) : undefined),
    noRecord
  );
  const shownName = url
    ? basename(url, hidesExtension ? extname(url) : undefined)
    : "";
  const extType = getFileType(extension);
  const inputRef = useRef<HTMLInputElement>(null);
  const { readdir, readFile, rename, stat, updateFolder } =
    useFileSystemActions();
  const fs = useFs();
  const stats = useStats(url);
  const [fileCount, setFileCount] = useState(0);
  const [folderCount, setFolderCount] = useState(0);
  const [folderSize, setFolderSize] = useState(0);
  const isDirectory = stats?.isDirectory();
  const entrySize = folderSize || (isDirectory ? 0 : stats?.size);
  const checkedFileCounts = useRef(false);
  const abortControllerRef = useRef<AbortController>(undefined);
  const [folderIcon, setFolderIcon] = useState(FOLDER_ICON);
  const okAction = async (): Promise<void> => {
    if (inputRef.current && url && inputRef.current.value !== shownName) {
      let newName = removeInvalidFilenameCharacters(
        inputRef.current.value
      ).trim();

      if (newName?.endsWith(".")) {
        newName = newName.slice(0, -1);
      }

      if (newName) {
        const directoryName = dirname(url);
        const renamedPath = `${join(directoryName, newName)}${
          hidesExtension ? extname(url) : ""
        }`;

        if (directoryName === DESKTOP_PATH) {
          saveUnpositionedDesktopIcons(setIconPositions);
        }

        if (await rename(url, renamedPath)) {
          updateFolder(directoryName, renamedPath, url);
        }

        if (dirname(url) === DESKTOP_PATH) {
          setIconPositions((currentPositions) => {
            const iconPosition = currentPositions[url];
            const newPositions = omitEntry(currentPositions, url);

            if (iconPosition) {
              newPositions[renamedPath] = iconPosition;
            }

            return newPositions;
          });
        }
      }
    }

    closeWithTransition(id);
  };

  useEffect(() => {
    if (isDirectory && fs) {
      if (folderIcon === FOLDER_ICON) {
        getIconFromIni(fs, url).then(
          (iconFile) => iconFile && setFolderIcon(iconFile)
        );
      }

      setIcon(id, folderIcon || FOLDER_ICON);
    }
  }, [folderIcon, fs, id, isDirectory, setIcon, url]);

  useEffect(() => {
    if (!checkedFileCounts.current && !isShortcut && isDirectory) {
      checkedFileCounts.current = true;
      abortControllerRef.current = new AbortController();

      const countContents = async (contentUrl: string): Promise<void> => {
        if (abortControllerRef.current?.signal.aborted) return;

        const entries = await readdir(contentUrl);
        let currentFileCount = 0;
        let currentFolderCount = 0;
        let currentFolderSize = 0;

        for (const entry of entries) {
          // eslint-disable-next-line no-await-in-loop
          const entryStats = await stat(join(contentUrl, entry));

          if (entryStats.isDirectory()) {
            currentFolderCount += 1;
            // eslint-disable-next-line no-await-in-loop
            await countContents(join(contentUrl, entry));
          } else {
            currentFileCount += 1;
            currentFolderSize += entryStats.size;
          }
        }

        setFolderSize((size) => size + currentFolderSize);
        setFileCount((count) => count + currentFileCount);
        setFolderCount((count) => count + currentFolderCount);
      };

      countContents(url);
    }
  }, [isDirectory, isShortcut, readdir, stat, url]);

  useEffect(() => () => abortControllerRef.current?.abort(), []);

  useEffect(() => {
    let current = true;

    if (isAutonomiFile && url) {
      readAutonomiAddress({ readFile, stat }, url).then((read) => {
        if (current) setAutonomiAddress(read);
      });
    }

    return () => {
      current = false;
    };
  }, [isAutonomiFile, readFile, stat, url]);

  return (
    <>
      <div className="general" {...tabPanel}>
        <table>
          <tbody>
            <tr className="header">
              <th aria-hidden="true">
                {isAutonomiFile ? (
                  <span className="badged">
                    <Icon imgSize={32} src={icon} />
                    <Icon imgSize={32} src={AUTONOMI_BADGE_ICON} />
                  </span>
                ) : (
                  <>
                    <Icon imgSize={32} src={isDirectory ? folderIcon : icon} />
                    {isShortcut && <Icon imgSize={48} src={SHORTCUT_ICON} />}
                  </>
                )}
              </th>
              <td>
                <input
                  ref={inputRef}
                  aria-label="Name"
                  defaultValue={shownName}
                  enterKeyHint="done"
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !isComposingKey(event.nativeEvent)
                    ) {
                      haltEvent(event);
                      okAction();
                    }
                  }}
                  type="text"
                  {...DISBALE_AUTO_INPUT_FEATURES}
                />
              </td>
            </tr>
            <tr>
              <td className="spacer" colSpan={2} />
            </tr>
            <tr>
              <th scope="row">{isDirectory ? "Type:" : "Type of file:"}</th>
              <td>
                {isDirectory
                  ? "File folder"
                  : isShortcut || extType
                    ? `${isShortcut ? "Shortcut" : extType} (${extension})`
                    : "File"}
              </td>
            </tr>
            {!isDirectory && (
              <tr>
                <th scope="row">{pid ? "Opens with:" : "Description:"}</th>
                <td>
                  {pid && directory[pid]?.icon && (
                    <Icon imgSize={16} src={directory[pid].icon} />
                  )}
                  {pid ? directory[pid]?.title || pid : basename(url || "")}
                </td>
              </tr>
            )}
            {isAutonomiFile && autonomiAddress && (
              <tr>
                <th scope="row">Address:</th>
                <td
                  className={
                    "address" in autonomiAddress ? "address" : undefined
                  }
                >
                  {"address" in autonomiAddress
                    ? autonomiAddress.address
                    : autonomiAddress.text}
                </td>
              </tr>
            )}
            {uploaded && (
              <>
                <tr>
                  <th scope="row">Address:</th>
                  <td className="address">
                    {isPrivateUpload(uploaded)
                      ? PRIVATE_UPLOAD_TEXT
                      : uploaded.address}
                  </td>
                </tr>
                <tr>
                  <th scope="row">Uploaded:</th>
                  <td>{dateTimeString(new Date(uploaded.uploadedAt))}</td>
                </tr>
              </>
            )}
            {!isDirectory && (
              <tr>
                <td className="spacer" colSpan={2} />
              </tr>
            )}
            <tr>
              <th scope="row">Location:</th>
              <td>{dirname(url)}</td>
            </tr>
            <tr>
              <th scope="row">Size</th>
              <td>
                {entrySize
                  ? `${getFormattedSize(
                      entrySize
                    )} (${entrySize.toLocaleString()} byte${
                      entrySize === 1 ? "" : "s"
                    })`
                  : "0 bytes"}
              </td>
            </tr>
            {isDirectory && (
              <tr>
                <th scope="row">Contains</th>
                <td>{`${fileCount.toLocaleString()} Files, ${folderCount.toLocaleString()} Folders`}</td>
              </tr>
            )}
            <tr>
              <td className="spacer" colSpan={2} />
            </tr>
            <tr>
              <th scope="row">Created:</th>
              <td>{dateTimeString(stats?.ctime)}</td>
            </tr>
            {!stats?.isDirectory() && (
              <tr>
                <th scope="row">Modified:</th>
                <td>
                  {stats &&
                    dateTimeString(new Date(getModifiedTime(url, stats)))}
                </td>
              </tr>
            )}
            <tr>
              <th scope="row">Accessed:</th>
              <td>{dateTimeString(stats?.atime)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <Buttons id={id} onClick={okAction} />
    </>
  );
};

export default GeneralTab;
