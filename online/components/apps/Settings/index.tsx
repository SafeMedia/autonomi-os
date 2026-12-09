import {
  memo,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  confirmText,
  graphicsMemoryText,
  installProgressText,
  NO_MODELS_TEXT,
  USE_MODEL_LABEL,
} from "components/apps/AppStore/modelText";
import useModelStore, {
  type ModelRow,
} from "components/apps/AppStore/useModelStore";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import useOpenFilesToUpdate from "components/apps/FilesToUpdate/useOpenFilesToUpdate";
import {
  LOOKING_FOR_SNAPSHOT_TEXT,
  offersUploads,
  snapshotUploadsToOffer,
} from "components/apps/FilesToUpdate/usePendingFiles";
import { CREDITS_PATH } from "components/apps/Marked/config";
import useOpenRestoreFiles from "components/apps/RestoreFiles/useOpenRestoreFiles";
import {
  askForSettingsSection,
  type SettingsSection as Section,
  SETTINGS_SECTIONS as SECTIONS,
  subscribeAskedSettingsSection,
  takeAskedSettingsSection,
} from "components/apps/Settings/sections";
import StyledSettings from "components/apps/Settings/StyledSettings";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import StyledButton from "components/system/Dialogs/StyledButton";
import ListBackupSteps from "components/system/ListBackupSteps";
import Switch from "components/system/Settings/Switch";
import { openSnapshotDialog } from "components/system/SnapshotDialog/snapshotDialogStore";
import {
  dropKeptChat,
  forgetChats,
  useChatKept,
} from "components/system/Taskbar/AI/chats";
import { showWelcomeAgain } from "components/system/WelcomeDialog/welcomeStore";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcessesActions } from "contexts/process";
import { useCurrentUser } from "hooks/useCurrentUser";
import useListBackup, {
  BACKUP_NOTE,
  FINISHING_LABEL,
  lastBackupText,
  NOT_BACKED_UP_TEXT,
} from "hooks/useListBackup";
import { useWindowAI } from "hooks/useWindowAI";
import {
  clearSyncRecords,
  loadSyncRecords,
  serverSyncSnapshot,
  subscribeSync,
  syncSnapshot,
} from "utils/apps/fileSync";
import { backupQuestionText } from "utils/apps/listPointer";
import { downloadBytes } from "utils/apps/modelPack";
import { isModelInstalled, keptBytes } from "utils/apps/modelStore";
import {
  NO_PUBLIC_FILES_TEXT,
  NOTHING_UPLOADED_TEXT,
  publicRecordsOf,
  publicSnapshotText,
  SNAPSHOT_FILE_NAME,
  SNAPSHOT_FOLDER,
} from "utils/apps/publicSnapshot";
import {
  findBackedUpList,
  restoreSnapshot,
  serverRestoreSnapshot,
  subscribeRestore,
} from "utils/apps/restoreList";
import { formatStorageSize } from "utils/apps/storageLimit";
import {
  readStorageOverview,
  type StorageOverview,
} from "utils/apps/storageOverview";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import {
  type AntIndexSnapshot,
  cancelAntIndexScan,
  clearAntIndex,
  countsText,
  groupDigits,
  MAX_SCAN_FILES,
  rebuildAntIndex,
  useAntIndex,
} from "utils/assistant";
import { antDocsSnapshot, type AntDocsSnapshot } from "utils/assistant/docs";
import {
  ANT_FOLDERS,
  ANT_NAME_ONLY_FOLDERS,
  type AntFolder,
} from "utils/assistant/folders";
import { CONNECTIONS_LEVEL_NAMES } from "utils/connections";
import { pagePolicyPending } from "utils/connectionsPolicy";
import { PACKAGE_DATA } from "utils/constants";
import { displayVersion } from "utils/functions";
import { reloadOs } from "utils/reloadOs";
import {
  ANT_PLACES,
  type AntPlace,
  type ConnectionsLevel,
  getSettings,
  NEW_UPLOADS,
  type NewUploads,
  type PublicFileNewVersions,
  setSetting,
  useSettings,
  useSettingsLoaded,
} from "utils/settings";
import {
  persistenceSnapshot,
  type PersistenceState,
  readPersistence,
  requestPersistence,
  serverPersistenceSnapshot,
  subscribePersistence,
} from "utils/storagePersistence";
import { connectWallet } from "utils/wallet";


const SETTINGS_WINDOW = "Settings";
const SETTINGS_PLACE = "the Settings window";

export const ASK_LABEL = "Ask to upload after each change";
export const ASK_HELP =
  "Off: files you change are listed in Files to update, where you can upload several at once. Each upload is a separate payment, so uploading several together costs less.";
export const NEW_UPLOADS_LABEL = "New uploads go up";
export const NEW_UPLOADS_HELP =
  "A file you upload for the first time goes up as chosen here; Add files to Autonomi and Files to update still let you choose for each upload. Only a public file can be shared by a link: what apps upload, catalogs, websites and share links always go up public.";
export const NEW_UPLOAD_NAMES: Readonly<Record<NewUploads, string>> = {
  private: "Private",
  public: "Public",
};
export const VERSIONS_LABEL = "New versions of public files go up";
export const VERSIONS_HELP =
  "A public file you change (one you uploaded public, or downloaded from Autonomi) goes up again as chosen here. The box in Files to update still decides per upload.";
export const VERSION_CHOICES: readonly Exclude<PublicFileNewVersions, "">[] = [
  "public",
  "private",
];
export const VERSION_NAMES: Readonly<
  Record<Exclude<PublicFileNewVersions, "">, string>
> = { private: "Private", public: "Public" };
export const BACKUP_LABEL = "Update the OS snapshot after each upload";
export const BACKUP_HELP =
  "Keeps your OS snapshot on the network up to date, so a new browser can load it from your wallet. Each update is a small payment.";
export const NO_WALLET_TEXT = "No wallet connected";
const CONNECT_FAILED_TEXT = "Could not connect to the wallet.";
const RECORDS_HELP =
  "The OS keeps the address of each file you upload from it (the key of a private one), in Autonomi sync.json in Documents, to tell when the file has changed since.";
const READING_RECORDS_TEXT = "Reading…";
export const CLEAR_RECORDS_LABEL = "Clear sync records…";
export const CONNECTIONS_LABEL = "Connections";

export const CONNECTIONS_ROWS: readonly {
  help?: string;
  level: ConnectionsLevel;
}[] = [
  { level: "all" },
  {
    help: "the OS and its apps reach only the Autonomi network and your wallet; websites and other internet addresses are refused.",
    level: "autonomi",
  },
  {
    help: "nothing leaves this browser tab: no Autonomi network, no websites; what the OS already holds still works.",
    level: "none",
  },
];
export const NO_INCOMING_TEXT =
  "A web page has no incoming connections: everything the OS receives arrives over connections it opened itself, so these two levels cover what can arrive.";
export const SCOPE_TEXT =
  "This governs what the OS and its apps open. It cannot restrict your browser, its extensions or other tabs.";
export const PENDING_TEXT = "Fully applied when the OS is opened again.";
export const RELOAD_LABEL = "Reload";
export const OPEN_APPS_TEXT =
  "App windows already open keep what they were allowed until they are opened again.";
export const LIST_BACKUP_LABEL = "Your OS snapshot (encrypted for this wallet)";
export const SNAPSHOT_SAVE_HELP =
  "Your OS snapshot holds every file of this OS. Files not on the Autonomi network as they are go up first (private, unless you choose otherwise), then the list is saved, encrypted for your wallet: a fresh OS loaded with your wallet gets them all back, public and private.";
export const RESTORE_LABEL = "Restore from wallet";
export const RESTORE_BUTTON_LABEL = "Restore from wallet…";
export const RESTORE_HELP =
  "Brings back the files of the OS snapshot saved with the wallet connected: they come back where they were, as Autonomi files. The wallet signs a message; nothing is paid.";
export const WELCOME_LABEL = "Show the welcome window";
export const WELCOME_HELP =
  "Opens the welcome window now, with Connect wallet and Load an OS snapshot, and shows it again each time the OS starts until you answer it.";
export const SNAPSHOT_LABEL = "OS snapshot";
export const SNAPSHOT_BUTTON_LABEL = "Load OS snapshot…";
export const SNAPSHOT_HELP =
  "Looks for the OS snapshot saved with your wallet (Your OS snapshot, above), or loads one anyone made, by its address.";
export const SHARE_LABEL = "Share a public OS snapshot (public files only)";
export const SHARE_BUTTON_LABEL = "Share…";
export const SHARE_HELP =
  "A public OS snapshot lists every public file of this OS as last uploaded: the files you uploaded public and the files downloaded from Autonomi. Private files and files only in this OS are left out: a private file's DataMap is a key, which goes in no public file. Share… writes the list, unencrypted, to Documents/OS snapshot.json and opens it in Add files to Autonomi; anyone with its address can load it into their OS. The files themselves are public already; the list makes them one snapshot.";
const OS_NAME = "Autonomi OS";
export const STORAGE_APPS_LABEL = "Apps";
export const STORAGE_MODELS_LABEL = "Language models";
export const STORAGE_BROWSER_LABEL = "This browser";
export const PERSISTENCE_LABEL = "Keeping your files";
export const PERSISTENCE_TEXT: Readonly<Record<PersistenceState, string>> = {
  "best-effort":
    "Not guaranteed: the browser may clear the OS's files, without asking, when the disk runs low or the site goes unused for a while. Ask it to keep them.",
  persistent:
    "Kept: the browser keeps the OS's files until you clear this site's data yourself.",
  unknown: "Reading…",
  unsupported:
    "This browser does not say whether it keeps a site's files, and cannot be asked to.",
};
export const PERSISTENCE_BUTTON_LABEL = "Ask to keep them";
export const PERSISTENCE_REFUSED_TEXT =
  "The browser did not agree. Chrome and Edge agree once a site is used often, installed, or bookmarked; Firefox asks you. Uploading your files to Autonomi keeps a copy whatever the browser does.";
export const MODELS_BUTTON_LABEL = "Models…";
export const MODELS_HELP =
  "Kept for Ant, the OS's helper, each downloaded once from the Autonomi network. Install or remove them in the App Store › Models.";
const UNREADABLE_TEXT = "Could not be read";
export const STORAGE_ANT_INDEX_LABEL = "Ant's index of your files";
export const ANT_INDEX_STORAGE_HELP =
  "Kept in this browser while Ant reads your files, so that it need not read them all again each time the OS opens.";
export const YOUR_FILES_BUTTON_LABEL = "Your files…";
export const YOUR_FILES_HEADING = "Your files";
export const ANT_FILES_LABEL = "Let Ant read your files to answer questions";
export const ANT_FILES_HELP =
  "Ant can read your files to answer questions. Everything stays on this device: Ant keeps an index of them in this browser, and nothing of it, or of what you ask, leaves the page.";
export const ANT_FOLDERS_LABEL = "Folders Ant reads";
export const NAMES_ONLY_TEXT = "names only";
export const ANT_INDEX_LABEL = "Index";
export const REBUILD_INDEX_LABEL = "Rebuild";
export const CLEAR_INDEX_LABEL = "Clear…";
export const CLEAR_INDEX_QUESTION =
  "Clear Ant's index of your files? Ant stops reading your files until you turn this on again. Your files themselves are not touched.";
export const KNOWLEDGE_HEADING = "Knowledge";
export const ANT_DOCS_LABEL = "Autonomi documentation";
export const ANT_DOCS_HELP =
  "Ant answers from a copy of Autonomi's documentation and of its skill for AI agents, which comes with the OS. Nothing is fetched from the web.";
export const ANT_HELP_LABEL = "This OS's help";
export const ANT_HELP_HELP =
  "Ant answers from the OS's own help: what each app does, and how to do the common things.";
export const SNAPSHOT_STEP_TEXT =
  "Updating the snapshot is a developer step (yarn ant:docs); it is shipped with the OS.";
export const KNOWLEDGE_STORAGE_TEXT =
  "Both are part of the OS: Storage does not count them as yours.";
export const ANT_INTRO_TEXT =
  "Your helper: runs on this device. Nothing you ask or own leaves it.";
export const ANT_ON_LABEL = "Ant is on";
export const ANT_ON_HELP =
  "Off removes the ant from the desktop and its button from the taskbar. Its model, its index of your files and these settings stay.";
export const WHERE_HEADING = "Where";
export const ANT_PLACE_NAMES: Readonly<Record<AntPlace, string>> = {
  left: "Bottom left",
  right: "Bottom right of the desktop",
  taskbar: "Taskbar button only",
};
export const ANT_CHIP_LABEL =
  'Show the "About" chip with what is in front (the app and file)';
export const ANT_CHIP_HELP =
  "A question asked with it is about that file and app: Ant is told what you are looking at, and reads that file's passages first.";
export const MODEL_HEADING = "Model";
export const IN_USE_TEXT = "in use";
export const INSTALL_FROM_STORE_LABEL = "Install from the App Store";
export const REMOVE_MODEL_LABEL = "Remove";
export const KEEP_MODEL_LABEL = "Keep it";
export const ANT_BUILT_IN_LABEL =
  "Use the browser's built-in AI when no model is installed";
export const ANT_BUILT_IN_HELP =
  "Chrome's Gemini Nano, where this browser has it; the browser's terms apply.";
export const NO_BUILT_IN_TEXT = "This browser has no built-in AI.";
export const PRIVACY_HEADING = "Privacy";
export const PRIVACY_TEXT =
  "Ant answers on this device: the model runs in your browser and the index of your files is stored here, in this OS's own storage. The only thing that is downloaded is the model, once, from the Autonomi network. Ant never uploads, pays or signs anything; actions it offers are buttons you press. Chats are kept only while the window is open unless you turn on Remember chats.";
export const REMEMBER_CHATS_LABEL = "Remember chats";
export const REMEMBER_CHATS_HELP =
  "A chat is kept in this browser tab's storage and comes back when Ant's panel opens again, until you clear it or close the tab.";
export const CHATS_LABEL = "Chats";
export const CHAT_KEPT_TEXT = "A chat is kept in this tab.";
export const NO_CHAT_KEPT_TEXT = "No chat is kept.";
export const CLEAR_CHATS_LABEL = "Clear chats";

export const installedModelText = (
  installedAt: number,
  vramMB: number
): string =>
  `Downloaded from Autonomi on ${new Date(installedAt).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric" }
  )} · kept by this browser · ${graphicsMemoryText(vramMB)}`;

export const antDocsLabel = (date?: string): string =>
  date ? `${ANT_DOCS_LABEL} (snapshot of ${date})` : ANT_DOCS_LABEL;

export const NO_LICENCE_STATED_TEXT = "licence not stated";

export const INCLUDED_BY_DECISION_TEXT =
  "licence not stated; included by decision";

export const licenceLabel = (licence?: string): string | undefined => {
  const names = [
    ...new Set(
      (licence ?? "")
        .split(/\s+(?:OR|AND|WITH)\s+|[()]/)
        .map((name) => name.trim())
        .filter(Boolean)
    ),
  ].sort();

  return names.length > 0 ? names.join(" / ") : undefined;
};

const namesText = (names: string[]): string =>
  names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`
    : (names[0] ?? "");

export const knowledgeSourcesText = ({
  date,
  includedBy,
  licences,
  sources,
}: AntDocsSnapshot): string => {
  const groups: { label: string; names: string[] }[] = [];

  sources.forEach((source) => {
    const label =
      licenceLabel(licences[source]) ??
      (includedBy?.[source]
        ? INCLUDED_BY_DECISION_TEXT
        : NO_LICENCE_STATED_TEXT);
    const name = source.replace(/^github\.com\//, "");
    const group = groups.find((one) => one.label === label);

    if (group) group.names.push(name);
    else groups.push({ label, names: [name] });
  });

  return `${groups
    .map(({ label, names }) => `${namesText(names)} (${label})`)
    .join(", ")} — snapshot of ${date}`;
};

const filesText = (count: number): string =>
  `${count} ${count === 1 ? "file" : "files"}`;

const recordsText = (count: number): string =>
  count === 0 ? "None" : filesText(count);

export const clearRecordsQuestion = (count: number, privateCount = 0): string =>
  `Clear the sync records of ${filesText(count)}? The files stay on the Autonomi network, and their addresses in Autonomi uploads.md, but the OS will show them as not uploaded.${
    privateCount > 0
      ? ` ${privateCount === 1 ? "One is a private file, whose key is kept only here: save its Autonomi file first, or it" : `${privateCount} are private files, whose keys are kept only here: save their Autonomi files first, or they`} cannot be read again, unless your OS snapshot holds ${privateCount === 1 ? "it" : "them"}.`
      : ""
  }`;

export const storageAppsText = (apps: StorageOverview["apps"]): string => {
  if (!apps) return UNREADABLE_TEXT;
  if (apps.count === 0) return "None installed";

  return `${apps.count} installed · ${formatStorageSize(apps.bytes)}`;
};

export const storageModelsText = (
  models: StorageOverview["models"]
): string => {
  if (!models) return UNREADABLE_TEXT;
  if (models.list.length === 0) return "None installed";

  const installed = models.list.filter((model) => model.installed).length;

  return `${installed} installed · ${formatStorageSize(models.bytes)}`;
};

export const antIndexStatusText = ({
  bytes,
  cancelled,
  failure,
  files,
  partial,
  passages,
  scan,
  status,
  storedBytes,
}: AntIndexSnapshot): string => {
  const counts = `${countsText({ files, passages })} · ${formatStorageSize(bytes)}`;

  switch (status) {
    case "off":
      return storedBytes === undefined
        ? "Off: Ant does not read your files."
        : `Off: Ant does not read your files. Its index of them (${formatStorageSize(
            storedBytes
          )}) is kept on this device until you clear it.`;
    case "opening":
      return "Opening the index…";
    case "failed":
      return `The index could not be opened: ${failure ?? "unknown error"}. Rebuild tries again.`;
    case "scanning":
      return `${counts} · indexing… ${
        scan && scan.total > 0
          ? `${groupDigits(scan.done)} of ${groupDigits(scan.total)} files`
          : "looking through your folders"
      }`;
    default: {
      const state = cancelled
        ? "indexing was cancelled: Rebuild reads the rest"
        : partial
          ? `the first ${groupDigits(MAX_SCAN_FILES)} files only`
          : "up to date";

      return `${counts} · ${state}`;
    }
  }
};

export const storageAntIndexText = (storedBytes?: number): string =>
  storedBytes === undefined ? "None" : formatStorageSize(storedBytes);

export const storageBrowserText = ({
  quota,
  usage,
}: NonNullable<StorageOverview["browser"]>): string =>
  `The OS keeps ${formatStorageSize(usage)} here, of the ${formatStorageSize(
    quota
  )} this browser allows it.`;

const licenceText = (): string =>
  `By ${PACKAGE_DATA.author.name}. ${PACKAGE_DATA.license} License.`;

const Question: FC = ({ children }) => {
  const questionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    questionRef.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  return (
    <div
      ref={questionRef}
      aria-label="Confirm"
      className="confirm"
      role="group"
    >
      {children}
    </div>
  );
};

const ListBackup: FC = () => {
  const user = useCurrentUser();
  const {
    agreed,
    asking,
    backups,
    cancel,
    mine,
    running,
    saveLabel,
    start,
    step,
    text,
  } = useListBackup(SETTINGS_WINDOW, SETTINGS_PLACE);
  const openFilesToUpdate = useOpenFilesToUpdate();
  const [looking, setLooking] = useState(false);
  const mountedRef = useRef(false);
  const last = user ? backups[user.toLowerCase()] : undefined;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const save = useCallback((): void => {
    setLooking(true);
    snapshotUploadsToOffer().then((offered) => {
      if (!mountedRef.current) return;

      setLooking(false);
      if (offersUploads(offered)) openFilesToUpdate({ snapshot: true });
      else start();
    });
  }, [openFilesToUpdate, start]);

  return (
    <>
      <div className="setting">
        <div className="words">
          <span className="label">{LIST_BACKUP_LABEL}</span>
          <p className="help">{SNAPSHOT_SAVE_HELP}</p>
          <p className="value">
            {last ? lastBackupText(last) : NOT_BACKED_UP_TEXT}
          </p>
          {last && (
            <p className="address" title={last.listAddress}>
              {last.listAddress}
            </p>
          )}
          {(looking || text) && (
            <p className="status" role="status">
              {looking ? LOOKING_FOR_SNAPSHOT_TEXT : text}
            </p>
          )}
          {running && step && <ListBackupSteps step={step} />}
        </div>
        {mine && running && !asking ? (
          <StyledButton disabled={agreed} onClick={cancel} type="button">
            {agreed ? FINISHING_LABEL : "Cancel"}
          </StyledButton>
        ) : (
          <StyledButton
            disabled={running || looking}
            onClick={save}
            type="button"
          >
            {saveLabel}
          </StyledButton>
        )}
      </div>
      {asking && (
        <Question>
          <p>{backupQuestionText(asking.question)}</p>
          <p className="help">{BACKUP_NOTE}</p>
          <div className="buttons">
            <StyledButton
              onClick={() => asking.answer(true)}
              title={`${asking.question.total.atto} attos`}
              type="button"
            >
              Pay
            </StyledButton>
            <StyledButton onClick={() => asking.answer(false)} type="button">
              Cancel
            </StyledButton>
          </div>
        </Question>
      )}
    </>
  );
};

const RestoreFromWallet: FC = () => {
  const openRestoreFiles = useOpenRestoreFiles();
  const { finding, text } = useSyncExternalStore(
    subscribeRestore,
    restoreSnapshot,
    serverRestoreSnapshot
  );
  const restore = useCallback((): void => {
    findBackedUpList().then((end) => {
      if (end.status === "found") openRestoreFiles();
    });
  }, [openRestoreFiles]);

  return (
    <div className="setting">
      <div className="words">
        <span className="label">{RESTORE_LABEL}</span>
        <p className="help">{RESTORE_HELP}</p>
        {text && (
          <p className="status" role="status">
            {text}
          </p>
        )}
      </div>
      <StyledButton disabled={finding} onClick={restore} type="button">
        {RESTORE_BUTTON_LABEL}
      </StyledButton>
    </div>
  );
};

const OsSnapshot: FC = () => {
  const { records } = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );
  const fs = useFileSystemActions();
  const { open } = useProcessesActions();
  const [text, setText] = useState("");
  const share = useCallback(async (): Promise<void> => {
    const shared = publicRecordsOf(records.values());

    if (shared.length === 0) {
      setText(
        records.size === 0 ? NOTHING_UPLOADED_TEXT : NO_PUBLIC_FILES_TEXT
      );
      return;
    }

    const path = `${SNAPSHOT_FOLDER}/${SNAPSHOT_FILE_NAME}`;

    try {
      await fs.writeFile(
        path,
        Buffer.from(publicSnapshotText(shared, `${OS_NAME} snapshot`)),
        true
      );
      await fs.updateFolder(SNAPSHOT_FOLDER, SNAPSHOT_FILE_NAME);
      setText("");
      open("AutonomiAddFile", { autonomiVisibility: "public", url: path });
    } catch {
      setText("The snapshot's file could not be written.");
    }
  }, [fs, open, records]);

  return (
    <>
      <div className="setting">
        <div className="words">
          <span className="label">{SNAPSHOT_LABEL}</span>
          <p className="help">{SNAPSHOT_HELP}</p>
        </div>
        <StyledButton onClick={() => openSnapshotDialog()} type="button">
          {SNAPSHOT_BUTTON_LABEL}
        </StyledButton>
      </div>
      <div className="setting">
        <div className="words">
          <span className="label">{SHARE_LABEL}</span>
          <p className="help">{SHARE_HELP}</p>
          {text && (
            <p className="status" role="status">
              {text}
            </p>
          )}
        </div>
        <StyledButton onClick={share} type="button">
          {SHARE_BUTTON_LABEL}
        </StyledButton>
      </div>
    </>
  );
};

const AutonomiSection: FC = () => {
  const {
    askToUploadAfterChange,
    backUpListAfterUpload,
    newUploads,
    publicFileNewVersions,
  } = useSettings();
  const loaded = useSettingsLoaded();
  const newUploadsId = useId();
  const versionsId = useId();
  const user = useCurrentUser();
  const { loaded: recordsRead, records } = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );
  const [connecting, setConnecting] = useState(false);
  const [connectProblem, setConnectProblem] = useState("");
  const [askingToClear, setAskingToClear] = useState(false);
  const mountedRef = useRef(false);
  const count = records.size;

  useEffect(() => {
    mountedRef.current = true;
    loadSyncRecords();

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const connect = useCallback(async (): Promise<void> => {
    setConnectProblem("");
    setConnecting(true);

    try {
      await connectWallet();
    } catch (error) {
      if (mountedRef.current) {
        setConnectProblem(
          error instanceof Error ? error.message : CONNECT_FAILED_TEXT
        );
      }
    } finally {
      if (mountedRef.current) setConnecting(false);
    }
  }, []);
  const clear = useCallback((): void => {
    setAskingToClear(false);
    clearSyncRecords();
  }, []);

  return (
    <>
      <h2>Autonomi</h2>
      <Switch
        checked={askToUploadAfterChange}
        disabled={!loaded}
        help={ASK_HELP}
        label={ASK_LABEL}
        onChange={(on) => {
          setSetting("askToUploadAfterChange", on);
          setSetting("askToUploadAsked", true);
        }}
      />
      <div
        aria-labelledby={newUploadsId}
        className="radio-group new-uploads"
        role="radiogroup"
      >
        <span className="label" id={newUploadsId}>
          {NEW_UPLOADS_LABEL}
        </span>
        {NEW_UPLOADS.map((choice) => (
          <label key={choice} className="level">
            <input
              checked={newUploads === choice}
              disabled={!loaded}
              name={`${newUploadsId}new-upload`}
              onChange={() => setSetting("newUploads", choice)}
              type="radio"
              value={choice}
            />
            <span>{NEW_UPLOAD_NAMES[choice]}</span>
          </label>
        ))}
        <p className="help">{NEW_UPLOADS_HELP}</p>
      </div>
      <div
        aria-labelledby={versionsId}
        className="radio-group versions"
        role="radiogroup"
      >
        <span className="label" id={versionsId}>
          {VERSIONS_LABEL}
        </span>
        {VERSION_CHOICES.map((choice) => (
          <label key={choice} className="level">
            <input
              checked={publicFileNewVersions === choice}
              disabled={!loaded}
              name={`${versionsId}version`}
              onChange={() => setSetting("publicFileNewVersions", choice)}
              type="radio"
              value={choice}
            />
            <span>{VERSION_NAMES[choice]}</span>
          </label>
        ))}
        <p className="help">{VERSIONS_HELP}</p>
      </div>
      <Switch
        checked={backUpListAfterUpload}
        disabled={!loaded}
        help={BACKUP_HELP}
        label={BACKUP_LABEL}
        onChange={(on) => setSetting("backUpListAfterUpload", on)}
      />
      <ListBackup />
      <RestoreFromWallet />
      <OsSnapshot />
      <div className="setting">
        <div className="words">
          <span className="label">Wallet</span>
          {user ? (
            <p className="address" title={user}>
              {user}
            </p>
          ) : (
            <p className="value">{NO_WALLET_TEXT}</p>
          )}
          {connectProblem && (
            <p className="problem" role="alert">
              {connectProblem}
            </p>
          )}
        </div>
        {!user && (
          <StyledButton disabled={connecting} onClick={connect} type="button">
            {connecting ? "Connecting…" : "Connect"}
          </StyledButton>
        )}
      </div>
      <div className="setting">
        <div className="words">
          <span className="label">Sync records</span>
          <p className="value count">
            {recordsRead ? recordsText(count) : READING_RECORDS_TEXT}
          </p>
          <p className="help">{RECORDS_HELP}</p>
        </div>
        <StyledButton
          disabled={!recordsRead || count === 0 || askingToClear}
          onClick={() => setAskingToClear(true)}
          type="button"
        >
          {CLEAR_RECORDS_LABEL}
        </StyledButton>
      </div>
      {askingToClear && (
        <Question>
          <p>
            {clearRecordsQuestion(
              count,
              [...syncSnapshot().records.values()].filter(isPrivateUpload)
                .length
            )}
          </p>
          <div className="buttons">
            <StyledButton onClick={clear} type="button">
              Clear
            </StyledButton>
            <StyledButton onClick={() => setAskingToClear(false)} type="button">
              Cancel
            </StyledButton>
          </div>
        </Question>
      )}
    </>
  );
};

const useAntDocsSnapshot = (): AntDocsSnapshot | undefined => {
  const [snapshot, setSnapshot] = useState<AntDocsSnapshot>();

  useEffect(() => {
    let current = true;

    antDocsSnapshot().then((read) => {
      if (current) setSnapshot(read);
    });

    return () => {
      current = false;
    };
  }, []);

  return snapshot;
};

type ModelRowProps = {
  onAsk: (row: ModelRow) => void;
  row: ModelRow;
};

const InstalledModelRow: FC<
  ModelRowProps & { onUse: (row: ModelRow) => void; used: boolean }
> = ({ onAsk, onUse, row, used }) => {
  const { manifest } = row.pack;

  return (
    <li className="setting ant-model">
      <div className="words">
        <span className="label">
          {manifest.name}
          <span className="help">{` · ${manifest.licence} · ${formatStorageSize(
            row.record ? keptBytes(row.record) : 0
          )}${used ? ` · ${IN_USE_TEXT}` : ""}`}</span>
        </span>
        <p className="help">
          {installedModelText(
            row.record?.installedAt ?? 0,
            manifest.engine.vramMB
          )}
        </p>
      </div>
      <div className="actions">
        {!used && (
          <StyledButton onClick={() => onUse(row)} type="button">
            {USE_MODEL_LABEL}
          </StyledButton>
        )}
        <StyledButton onClick={() => onAsk(row)} type="button">
          {REMOVE_MODEL_LABEL}
        </StyledButton>
      </div>
    </li>
  );
};

const ListedModelRow: FC<{
  installing?: string;
  onInstall: () => void;
  row: ModelRow;
}> = ({ installing, onInstall, row }) => {
  const { manifest } = row.pack;

  return (
    <li className="setting ant-model">
      <div className="words">
        <span className="label">
          {manifest.name}
          <span className="help">{` · ${manifest.licence} · ${formatStorageSize(
            downloadBytes(manifest)
          )}`}</span>
        </span>
        <p className="help">
          {installing ?? graphicsMemoryText(manifest.engine.vramMB)}
        </p>
      </div>
      <StyledButton onClick={onInstall} type="button">
        {INSTALL_FROM_STORE_LABEL}
      </StyledButton>
    </li>
  );
};

const AntModels: FC = () => {
  const store = useModelStore();
  const openAppStore = useOpenAppStore();
  const windowAI = useWindowAI();
  const { antBuiltIn } = useSettings();
  const loaded = useSettingsLoaded();
  const { ask, cancelQuestion, confirm, installState, question, rows, use } =
    store;
  const installedRows = rows.filter(
    ({ record }) => record !== undefined && isModelInstalled(record)
  );
  const listedRows = rows.filter(
    ({ listed, record }) =>
      listed && (record === undefined || !isModelInstalled(record))
  );
  const asked = installedRows.find(
    ({ pack }) => pack.manifest.id === question?.id
  );
  const openModels = useCallback(
    () => openAppStore({ section: "models" }),
    [openAppStore]
  );
  const askToRemove = useCallback(
    ({ pack }: ModelRow) => ask({ action: "remove", id: pack.manifest.id }),
    [ask]
  );

  return (
    <>
      <h3>{MODEL_HEADING}</h3>
      {store.loading ? (
        <p className="help">{READING_RECORDS_TEXT}</p>
      ) : (
        <ul className="ant-models">
          {installedRows.map((row) => (
            <InstalledModelRow
              key={row.pack.manifest.id}
              onAsk={askToRemove}
              onUse={use}
              row={row}
              used={store.usedId === row.pack.manifest.id}
            />
          ))}
          {listedRows.map((row) => (
            <ListedModelRow
              key={row.pack.manifest.id}
              installing={
                installState.active?.id === row.pack.manifest.id
                  ? installProgressText(installState.active.progress)
                  : undefined
              }
              onInstall={openModels}
              row={row}
            />
          ))}
        </ul>
      )}
      {!store.loading && rows.length === 0 && (
        <p className="help">{NO_MODELS_TEXT}</p>
      )}
      {asked && (
        <Question>
          <p>
            {confirmText(
              "remove",
              asked.pack.manifest.name,
              asked.record ? keptBytes(asked.record) : 0
            )}
          </p>
          <div className="buttons">
            <StyledButton onClick={confirm} type="button">
              {REMOVE_MODEL_LABEL}
            </StyledButton>
            <StyledButton onClick={cancelQuestion} type="button">
              {KEEP_MODEL_LABEL}
            </StyledButton>
          </div>
        </Question>
      )}
      {store.notice && (
        <p className="value model-notice" role="status">
          {store.notice}
        </p>
      )}
      <Switch
        checked={antBuiltIn}
        disabled={!loaded || windowAI === "unavailable"}
        help={`${ANT_BUILT_IN_HELP}${
          windowAI === "unavailable" ? ` ${NO_BUILT_IN_TEXT}` : ""
        }`}
        label={ANT_BUILT_IN_LABEL}
        onChange={(on) => setSetting("antBuiltIn", on)}
      />
    </>
  );
};

const AntPrivacy: FC = () => {
  const { antRememberChats } = useSettings();
  const loaded = useSettingsLoaded();
  const kept = useChatKept();

  return (
    <>
      <h3>{PRIVACY_HEADING}</h3>
      <p className="privacy">{PRIVACY_TEXT}</p>
      <Switch
        checked={antRememberChats}
        disabled={!loaded}
        help={REMEMBER_CHATS_HELP}
        label={REMEMBER_CHATS_LABEL}
        onChange={(on) => {
          setSetting("antRememberChats", on);
          if (!on) dropKeptChat();
        }}
      />
      <div className="setting">
        <div className="words">
          <span className="label">{CHATS_LABEL}</span>
          <p className="value chats">
            {kept ? CHAT_KEPT_TEXT : NO_CHAT_KEPT_TEXT}
          </p>
        </div>
        <StyledButton disabled={!kept} onClick={forgetChats} type="button">
          {CLEAR_CHATS_LABEL}
        </StyledButton>
      </div>
    </>
  );
};

const AntSection: FC = () => {
  const { antChip, antDocs, antFiles, antFolders, antHelp, antOn, antPlace } =
    useSettings();
  const placesId = useId();
  const snapshot = useAntDocsSnapshot();
  const loaded = useSettingsLoaded();
  const index = useAntIndex();
  const foldersId = useId();
  const [askingToClear, setAskingToClear] = useState(false);
  const toggleFolder = useCallback((folder: AntFolder, on: boolean): void => {
    const current = getSettings().antFolders;

    setSetting(
      "antFolders",
      ANT_FOLDERS.filter((name) =>
        name === folder ? on : current.includes(name)
      )
    );
  }, []);
  const clear = useCallback((): void => {
    setAskingToClear(false);
    clearAntIndex();
  }, []);
  const scanning = index.status === "scanning";
  const hasIndex = index.files > 0 || index.storedBytes !== undefined;

  return (
    <>
      <h2>Ant</h2>
      <p className="help">{ANT_INTRO_TEXT}</p>
      <Switch
        checked={antOn}
        disabled={!loaded}
        help={ANT_ON_HELP}
        label={ANT_ON_LABEL}
        onChange={(on) => setSetting("antOn", on)}
      />
      <h3 id={placesId}>{WHERE_HEADING}</h3>
      <div aria-labelledby={placesId} className="places" role="radiogroup">
        {ANT_PLACES.map((place) => (
          <label key={place} className="level">
            <input
              checked={antPlace === place}
              disabled={!loaded}
              name={`${placesId}place`}
              onChange={() => setSetting("antPlace", place)}
              type="radio"
              value={place}
            />
            <span>{ANT_PLACE_NAMES[place]}</span>
          </label>
        ))}
      </div>
      <Switch
        checked={antChip}
        disabled={!loaded}
        help={ANT_CHIP_HELP}
        label={ANT_CHIP_LABEL}
        onChange={(on) => setSetting("antChip", on)}
      />
      <AntModels />
      <h3>{YOUR_FILES_HEADING}</h3>
      <Switch
        checked={antFiles}
        disabled={!loaded}
        help={ANT_FILES_HELP}
        label={ANT_FILES_LABEL}
        onChange={(on) => setSetting("antFiles", on)}
      />
      <div aria-labelledby={foldersId} className="folders" role="group">
        <span className="label" id={foldersId}>
          {ANT_FOLDERS_LABEL}
        </span>
        {ANT_FOLDERS.map((folder) => (
          <label key={folder} className="folder">
            <input
              checked={antFolders.includes(folder)}
              disabled={!loaded}
              onChange={({ target }) => toggleFolder(folder, target.checked)}
              type="checkbox"
            />
            <span>
              {folder}
              {ANT_NAME_ONLY_FOLDERS.has(folder) && (
                <span className="help">{` (${NAMES_ONLY_TEXT})`}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      <div className="setting">
        <div className="words">
          <span className="label">{ANT_INDEX_LABEL}</span>
          <p className="value ant-status" role="status">
            {antIndexStatusText(index)}
          </p>
        </div>
        <div className="actions">
          {scanning ? (
            <StyledButton onClick={cancelAntIndexScan} type="button">
              Cancel
            </StyledButton>
          ) : (
            <StyledButton
              disabled={!antFiles || index.status === "opening"}
              onClick={rebuildAntIndex}
              type="button"
            >
              {REBUILD_INDEX_LABEL}
            </StyledButton>
          )}
          <StyledButton
            disabled={!hasIndex || askingToClear}
            onClick={() => setAskingToClear(true)}
            type="button"
          >
            {CLEAR_INDEX_LABEL}
          </StyledButton>
        </div>
      </div>
      {askingToClear && (
        <Question>
          <p>{CLEAR_INDEX_QUESTION}</p>
          <div className="buttons">
            <StyledButton onClick={clear} type="button">
              Clear
            </StyledButton>
            <StyledButton onClick={() => setAskingToClear(false)} type="button">
              Cancel
            </StyledButton>
          </div>
        </Question>
      )}
      <h3>{KNOWLEDGE_HEADING}</h3>
      <Switch
        checked={antDocs}
        disabled={!loaded}
        help={ANT_DOCS_HELP}
        label={antDocsLabel(snapshot?.date)}
        onChange={(on) => setSetting("antDocs", on)}
      />
      <Switch
        checked={antHelp}
        disabled={!loaded}
        help={ANT_HELP_HELP}
        label={ANT_HELP_LABEL}
        onChange={(on) => setSetting("antHelp", on)}
      />
      <div className="knowledge">
        {snapshot && (
          <p className="value snapshot">{knowledgeSourcesText(snapshot)}</p>
        )}
        <p className="help">{SNAPSHOT_STEP_TEXT}</p>
        <p className="help">{KNOWLEDGE_STORAGE_TEXT}</p>
      </div>
      <AntPrivacy />
    </>
  );
};

const NetworkSection: FC = () => {
  const { connections } = useSettings();
  const loaded = useSettingsLoaded();
  const groupId = useId();

  return (
    <>
      <h2>Network</h2>
      <div aria-labelledby={groupId} className="connections" role="radiogroup">
        <span className="label" id={groupId}>
          {CONNECTIONS_LABEL}
        </span>
        {CONNECTIONS_ROWS.map(({ help, level }) => (
          <label key={level} className="level">
            <input
              checked={connections === level}
              disabled={!loaded}
              name={`${groupId}level`}
              onChange={() => setSetting("connections", level)}
              type="radio"
              value={level}
            />
            <span>
              <span className="name">{CONNECTIONS_LEVEL_NAMES[level]}</span>
              {help && <span className="help">{` — ${help}`}</span>}
            </span>
          </label>
        ))}
      </div>
      <p className="help">{NO_INCOMING_TEXT}</p>
      <p className="help">{SCOPE_TEXT}</p>
      {pagePolicyPending(connections) && (
        <div className="pending" role="status">
          <p>
            {`${PENDING_TEXT} `}
            <button className="link" onClick={reloadOs} type="button">
              {RELOAD_LABEL}
            </button>
          </p>
          <p className="help">{OPEN_APPS_TEXT}</p>
        </div>
      )}
    </>
  );
};

const Persistence: FC = () => {
  const persistence = useSyncExternalStore(
    subscribePersistence,
    persistenceSnapshot,
    serverPersistenceSnapshot
  );
  const [refused, setRefused] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    readPersistence().catch(() => {
      // empty
    });
  }, []);

  const ask = useCallback(async (): Promise<void> => {
    setAsking(true);
    setRefused((await requestPersistence()) !== "persistent");
    setAsking(false);
  }, []);

  return (
    <div className="setting">
      <div className="words">
        <span className="label">{PERSISTENCE_LABEL}</span>
        <p className="value persistence">{PERSISTENCE_TEXT[persistence]}</p>
        {refused && persistence === "best-effort" && (
          <p className="status" role="status">
            {PERSISTENCE_REFUSED_TEXT}
          </p>
        )}
      </div>
      {persistence === "best-effort" && (
        <StyledButton disabled={asking} onClick={ask} type="button">
          {PERSISTENCE_BUTTON_LABEL}
        </StyledButton>
      )}
    </div>
  );
};

const StorageSection: FC = () => {
  const openAppStore = useOpenAppStore();
  const [overview, setOverview] = useState<StorageOverview>();
  const { storedBytes } = useAntIndex();

  useEffect(() => {
    let current = true;

    readStorageOverview().then((read) => {
      if (current) setOverview(read);
    });

    return () => {
      current = false;
    };
  }, []);

  const reading = overview === undefined;

  return (
    <>
      <h2>Storage</h2>
      <div className="setting">
        <div className="words">
          <span className="label">{STORAGE_APPS_LABEL}</span>
          <p className="value apps">
            {reading ? READING_RECORDS_TEXT : storageAppsText(overview.apps)}
          </p>
        </div>
      </div>
      <div className="setting">
        <div className="words">
          <span className="label">{STORAGE_MODELS_LABEL}</span>
          <p className="value models">
            {reading
              ? READING_RECORDS_TEXT
              : storageModelsText(overview.models)}
          </p>
          {overview?.models?.list.map(({ bytes, installed, name }) => (
            <p key={name} className="value model">
              {`${name} · ${formatStorageSize(bytes)}${
                installed ? "" : " (paused)"
              }`}
            </p>
          ))}
          <p className="help">{MODELS_HELP}</p>
        </div>
        <StyledButton
          onClick={() => openAppStore({ section: "models" })}
          type="button"
        >
          {MODELS_BUTTON_LABEL}
        </StyledButton>
      </div>
      <div className="setting">
        <div className="words">
          <span className="label">{STORAGE_ANT_INDEX_LABEL}</span>
          <p className="value ant-index">{storageAntIndexText(storedBytes)}</p>
          <p className="help">{ANT_INDEX_STORAGE_HELP}</p>
        </div>
        <StyledButton
          onClick={() => askForSettingsSection("Ant")}
          type="button"
        >
          {YOUR_FILES_BUTTON_LABEL}
        </StyledButton>
      </div>
      <Persistence />
      {overview?.browser && (
        <div className="setting">
          <div className="words">
            <span className="label">{STORAGE_BROWSER_LABEL}</span>
            <p className="value browser">
              {storageBrowserText(overview.browser)}
            </p>
          </div>
        </div>
      )}
    </>
  );
};

const AboutSection: FC = () => {
  const { open } = useProcessesActions();

  return (
    <>
      <h2>About</h2>
      <p className="name">{OS_NAME}</p>
      <p>{PACKAGE_DATA.description}</p>
      <p>{`Version ${displayVersion()}`}</p>
      <p>{licenceText()}</p>
      <button
        className="link"
        onClick={() => open("Marked", { url: CREDITS_PATH })}
        type="button"
      >
        Credits
      </button>
      <div className="setting">
        <div className="words">
          <span className="label">{WELCOME_LABEL}</span>
          <p className="help">{WELCOME_HELP}</p>
        </div>
        <StyledButton onClick={showWelcomeAgain} type="button">
          Show
        </StyledButton>
      </div>
    </>
  );
};

const PANES: Readonly<Record<Section, FC>> = {
  About: AboutSection,
  Ant: AntSection,
  Autonomi: AutonomiSection,
  Network: NetworkSection,
  Storage: StorageSection,
};

const sectionFor = (key: string, index: number): number => {
  switch (key) {
    case "ArrowDown":
      return (index + 1) % SECTIONS.length;
    case "ArrowUp":
      return (index - 1 + SECTIONS.length) % SECTIONS.length;
    case "Home":
      return 0;
    case "End":
      return SECTIONS.length - 1;
    default:
      return -1;
  }
};

const Settings: FC<ComponentProcessProps> = () => {
  const [section, setSection] = useState<Section>(
    () => takeAskedSettingsSection() ?? "Autonomi"
  );
  const tabsRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const tabId = (name: Section): string => `${baseId}tab-${name}`;
  const panelId = `${baseId}panel`;
  const Pane = PANES[section];

  useEffect(
    () =>
      subscribeAskedSettingsSection(() => {
        const asked = takeAskedSettingsSection();

        if (asked) setSection(asked);
      }),
    []
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const next = sectionFor(event.key, SECTIONS.indexOf(section));

    if (next === -1) return;

    event.preventDefault();
    setSection(SECTIONS[next]);
    tabsRef.current?.querySelectorAll("button")[next]?.focus();
  };

  return (
    <StyledSettings>
      <div
        ref={tabsRef}
        aria-label="Sections"
        aria-orientation="vertical"
        className="sections"
        onKeyDown={onKeyDown}
        role="tablist"
        tabIndex={-1}
      >
        {SECTIONS.map((name) => (
          <button
            key={name}
            aria-controls={panelId}
            aria-selected={name === section}
            id={tabId(name)}
            onClick={() => setSection(name)}
            role="tab"
            tabIndex={name === section ? 0 : -1}
            type="button"
          >
            {name}
          </button>
        ))}
      </div>
      <section
        aria-labelledby={tabId(section)}
        className="pane"
        id={panelId}
        role="tabpanel"
      >
        <Pane />
      </section>
    </StyledSettings>
  );
};

export default memo(Settings);
