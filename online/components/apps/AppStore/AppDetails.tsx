import { memo, useEffect, useMemo, useState } from "react";
import DefaultCatalogs from "components/apps/AppStore/DefaultCatalogs";
import {
  AUTO_ACCEPT_LABELS,
  describePublisher,
  displayText,
  permissionLines,
  type StoreApp,
} from "components/apps/AppStore/functions";
import PermissionList from "components/apps/AppStore/PermissionList";
import PublisherLine from "components/apps/AppStore/PublisherLine";
import StorageLimit from "components/apps/AppStore/StorageLimit";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import useAppIcon from "components/apps/AppStore/useAppIcon";
import { type StorageUsage } from "components/apps/AppStore/useAppStore";
import StyledButton from "components/system/Dialogs/StyledButton";
import Icon from "styles/common/Icon";
import {
  AUTO_ACCEPT_KEYS,
  type AutoAcceptKey,
  type Grants,
  type PermissionKey,
  storageQuota,
} from "utils/apps/manifest";
import { effectiveStorageLimit, isStorageLimit } from "utils/apps/storageLimit";

type AppDetailsProps = {
  app: StoreApp;
  busy: boolean;
  focusStorage?: AppStoreRequest;
  onAutoAcceptChange: (key: AutoAcceptKey, on: boolean) => void;
  onChooseFolder: (from?: string) => void;
  onClearData: () => void;
  onForgetFolder: (folder: string) => void;
  onGrantsChange: (grants: Grants) => void;
  onOpen: () => void;
  onStorageFocused?: () => void;
  onStorageLimitChange: (limit: number | undefined) => void;
  onUninstall: () => void;
  onUpdate: () => void;
  usage?: StorageUsage;
};

export const FOLDERS_OFF_TEXT = "Not used while this is off.";

const FRAME_BOUND: readonly [key: string, name: string][] = [
  ["pointerLock", "pointer lock"],
  ["gamepad", "game controllers"],
  ["audio", "sound without a click"],
  ["threads", "threads"],
  ["internet.hosts", "internet access"],
  ["internet.any", "internet access"],
];

export const switchesNote = (keys: readonly string[]): string => {
  const names = [
    ...new Set(
      FRAME_BOUND.filter(([key]) => keys.includes(key)).map(([, name]) => name)
    ),
  ];

  return names.length === 0
    ? "Changes take effect at once."
    : `Some changes take effect when the app is opened again (close its window and open it again): ${names.join(", ")}. The others take effect at once.`;
};

const AppDetails: FC<AppDetailsProps> = ({
  app,
  busy,
  focusStorage,
  onAutoAcceptChange,
  onChooseFolder,
  onClearData,
  onForgetFolder,
  onGrantsChange,
  onOpen,
  onStorageFocused,
  onStorageLimitChange,
  onUninstall,
  onUpdate,
  usage,
}) => {
  const { icon, installed, name, publisher, state, version } = app;
  const shownIcon = useAppIcon(icon, installed);
  const manifest = installed?.manifest;
  const storageLimit = installed ? effectiveStorageLimit(installed) : 0;
  const lines = useMemo(
    () => (manifest ? permissionLines(manifest, undefined, storageLimit) : []),
    [manifest, storageLimit]
  );
  const [grants, setGrants] = useState<Grants>(installed?.grants ?? {});
  const [accepted, setAccepted] = useState<readonly AutoAcceptKey[]>(
    installed?.autoAccept ?? []
  );
  const [showKey, setShowKey] = useState(false);
  const signer = useMemo(
    () => describePublisher(publisher, installed?.publisherKey),
    [installed?.publisherKey, publisher]
  );

  useEffect(() => {
    setGrants(installed?.grants ?? {});
  }, [installed?.grants]);

  useEffect(() => {
    setAccepted(installed?.autoAccept ?? []);
  }, [installed?.autoAccept]);

  // eslint-disable-next-line unicorn/no-null
  if (!installed || !manifest) return null;

  const askDetails: Partial<Record<PermissionKey, React.ReactNode>> =
    Object.fromEntries(
      AUTO_ACCEPT_KEYS.filter((key) =>
        manifest.permissions.some((permission) => permission.key === key)
      ).map((key) => {
        const permissionOff = grants[key] !== true;

        return [
          key,
          <label
            key={key}
            className={permissionOff ? "auto-accept off" : "auto-accept"}
          >
            <input
              checked={accepted.includes(key)}
              disabled={busy || permissionOff}
              onChange={({ target }) => {
                const on = target.checked;

                setAccepted((now) =>
                  on ? [...now, key] : now.filter((each) => each !== key)
                );
                onAutoAcceptChange(key, on);
              }}
              type="checkbox"
            />
            {AUTO_ACCEPT_LABELS[key]}
          </label>,
        ];
      })
    );
  const folders = installed.folders ?? [];
  const foldersOff = grants["files.folder"] !== true;
  const folderDetail = manifest.permissions.some(
    ({ key }) => key === "files.folder"
  ) ? (
    <div className={foldersOff ? "folders off" : "folders"}>
      {foldersOff && <p className="folder-off">{FOLDERS_OFF_TEXT}</p>}
      {folders.length === 0 ? (
        <p>
          <span className="folder-text">
            No folder chosen yet: the app asks for one when it needs it.
          </span>
          <StyledButton disabled={busy} onClick={() => onChooseFolder()}>
            Choose…
          </StyledButton>
        </p>
      ) : (
        folders.map(({ folder }) => (
          <p key={folder}>
            <span className="folder-text">{`Folder: ${displayText(
              folder,
              1024
            )}`}</span>
            <StyledButton
              aria-label={`Change ${displayText(folder, 1024)}`}
              disabled={busy}
              onClick={() => onChooseFolder(folder)}
            >
              Change…
            </StyledButton>
            <StyledButton
              aria-label={`Forget ${displayText(folder, 1024)}`}
              disabled={busy}
              onClick={() => onForgetFolder(folder)}
            >
              Forget
            </StyledButton>
          </p>
        ))
      )}
    </div>
  ) : undefined;
  const showStorage =
    manifest.permissions.some(({ key }) => key === "storage") ||
    (usage?.measured === true && usage.used > 0);

  return (
    <section className="screen">
      <header>
        <Icon alt="" imgSize={48} src={shownIcon} />
        <div>
          <h2>{displayText(name)}</h2>
          <PublisherLine signer={signer} />
          {signer.key && (
            <>
              <button
                aria-expanded={showKey}
                className="key-toggle"
                onClick={() => setShowKey((shown) => !shown)}
                type="button"
              >
                {showKey ? "Hide full key" : "Show full key"}
              </button>
              {showKey && (
                <p className="key">{`Publisher key ${signer.key}`}</p>
              )}
            </>
          )}
          <p>
            {`Version ${displayText(installed.version)}`}
            {state === "update" &&
              (installed.version === version
                ? " · update from its publisher available"
                : ` · update to ${displayText(version)} available`)}
          </p>
        </div>
      </header>
      <nav className="actions">
        <StyledButton disabled={busy} onClick={onOpen}>
          Open
        </StyledButton>
        {state === "update" && (
          <StyledButton disabled={busy} onClick={onUpdate}>
            Update
          </StyledButton>
        )}
        <StyledButton disabled={busy} onClick={onClearData}>
          Clear app data
        </StyledButton>
        <StyledButton disabled={busy} onClick={onUninstall}>
          Uninstall
        </StyledButton>
      </nav>
      {showStorage && (
        <StorageLimit
          busy={busy}
          defaultLimit={storageQuota(manifest)}
          focusRequest={focusStorage}
          limit={storageLimit}
          onChange={onStorageLimitChange}
          onFocused={onStorageFocused}
          usage={usage}
          userSet={isStorageLimit(installed.storageLimitBytes)}
        />
      )}
      <h3>Permissions</h3>
      <PermissionList
        details={{
          ...(folderDetail && { "files.folder": folderDetail }),
          ...askDetails,
        }}
        disabled={busy}
        grants={grants}
        lines={lines}
        onToggle={(key, value) => {
          const nextGrants = { ...grants, [key]: value };

          setGrants(nextGrants);
          onGrantsChange(nextGrants);
        }}
      />
      {lines.length > 0 && (
        <p className="note">
          {switchesNote(manifest.permissions.map(({ key }) => key))}
        </p>
      )}
      <DefaultCatalogs identity={installed.identity} manifest={manifest} />
    </section>
  );
};

export default memo(AppDetails);
