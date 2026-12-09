import { memo, useCallback, useId, useState } from "react";
import {
  displayText,
  IMPORTED_APPS_HEADING,
  IMPORTED_APPS_WARNING,
  type ImportedCounts,
  type StoreApp,
} from "components/apps/AppStore/functions";
import { type OsApp } from "components/apps/AppStore/osApps";
import { updateAllLabel } from "components/apps/AppStore/updateAll";
import useAppIcon from "components/apps/AppStore/useAppIcon";
import { SHARE_LABEL } from "components/apps/AutonomiBrowser/catalogLinks";
import { type BackgroundInstall } from "components/system/Apps/SandboxedApp/backgroundInstalls";
import StyledButton from "components/system/Dialogs/StyledButton";
import { useProcessesActions } from "contexts/process";
import { useBackgroundInstall } from "hooks/useBackgroundInstalls";
import Icon from "styles/common/Icon";
import { isBuiltInApp } from "utils/apps/registryState";
import { getFormattedSize } from "utils/functions";


export type ListedCatalog = {
  address?: string;
  counts?: ImportedCounts;
  kept: number;
  key: string;
  origin: string;
  skipped: number;
  title: string;
};

export type ImportedSectionProps = {
  catalogs: readonly ListedCatalog[];
  onAddAddress: (address: string) => Promise<boolean>;
  onAddFile: () => void;
  onRemove: (key: string) => void;
  onShare?: (key: string) => void;
  waiting?: boolean;
};

type AppListProps = {
  apps: StoreApp[];
  busy: boolean;
  imported?: ImportedSectionProps;
  onAction: (app: StoreApp) => void;
  onSelect: (app: StoreApp) => void;
  onUpdateAll?: () => void;
  osApps?: readonly OsApp[];
};

export type AppGroup = "imported" | "installed" | "other";

export const appGroup = ({
  catalog,
  installed,
}: Pick<StoreApp, "catalog" | "id" | "installed">): AppGroup => {
  if (installed) return "installed";

  return catalog?.imported ? "imported" : "other";
};

export const actionLabel = ({
  installed,
}: Pick<StoreApp, "id" | "installed">): "Install" | "Open" =>
  installed ? "Open" : "Install";

export const SHIPPED_FROM_NETWORK =
  "Comes with the OS · downloads from the Autonomi network";
export const SHIPPED_FROM_OS =
  "Comes with the OS · installs from the OS's own copy";

export const shippedNote = ({ catalog }: Pick<StoreApp, "catalog">): string =>
  catalog?.autonomi && catalog.publicKey !== undefined
    ? SHIPPED_FROM_NETWORK
    : SHIPPED_FROM_OS;

export const NO_IMPORTED_APPS =
  "Add an app catalog to list its apps here: one made in the Catalog Crafter, from a file of the OS or by its Autonomi address.";
export const NO_IMPORTED_LEFT =
  "Your catalogs list no other app: theirs are installed already, or the OS lists them itself.";
export const IMPORTED_WAITING =
  "The apps of your catalogs are listed once the OS has read its own list of apps and the apps installed, so that none of theirs is taken for one of the OS's or for an app you installed: Refresh to try again.";

const countsText = (skipped: number, counts?: ImportedCounts): string =>
  [
    counts &&
      counts.updates > 0 &&
      (counts.updates === 1
        ? "1 update for an installed app"
        : `${counts.updates} updates for installed apps`),
    counts && counts.installed > 0 && `${counts.installed} installed`,
    counts &&
      counts.hidden > 0 &&
      `${counts.hidden} hidden (the OS lists ${counts.hidden === 1 ? "it" : "them"} itself)`,
    counts &&
      counts.shadowed > 0 &&
      `${counts.shadowed} listed by a catalog added before`,
    skipped > 0 && `${skipped} more left out`,
  ]
    .filter((part): part is string => typeof part === "string")
    .map((part) => ` · ${part}`)
    .join("");
const MAX_ADDRESS_LENGTH = 256;

export const OS_APPS_HEADING = "Part of Autonomi OS";
export const OS_APPS_NOTE = "These come with the OS and cannot be removed.";

export const NO_OTHER_APPS =
  "Apps published on the Autonomi network will be listed here.";

export const backgroundText = (step: BackgroundInstall): string => {
  if (step.phase === "queued") return "Waiting to download";
  if (step.phase === "connecting") return "Connecting…";
  if (step.phase === "installing") return "Installing…";

  return step.total > 0
    ? `Downloading ${Math.min(100, Math.floor((step.loaded / step.total) * 100))}%`
    : "Downloading…";
};

const GROUPS: { always?: boolean; group: AppGroup; heading: string }[] = [
  { group: "installed", heading: "Installed" },
  { always: true, group: "other", heading: "Other apps" },
];

const OsAppRow: FC<{ app: OsApp; onOpen: (pid: string) => void }> = ({
  app: { comment, icon, name, pid },
  onOpen,
}) => (
  <li>
    <span className="row static">
      <Icon alt="" imgSize={32} src={icon} />
      <span className="text">
        <span className="name">{name}</span>
        {comment && <span className="meta">{comment}</span>}
      </span>
    </span>
    <StyledButton aria-label={`Open ${name}`} onClick={() => onOpen(pid)}>
      Open
    </StyledButton>
  </li>
);

const NO_OS_APPS: readonly OsApp[] = [];

type AppRowProps = Omit<AppListProps, "apps" | "osApps"> & {
  app: StoreApp;
};

const AppRow: FC<AppRowProps> = ({ app, busy, onAction, onSelect }) => {
  const { icon, id, installed, name, publisher, size, state, version } = app;
  const shownIcon = useAppIcon(icon, installed);
  const versionText = installed
    ? `Version ${displayText(installed.version)}`
    : `Version ${displayText(version)}`;
  const shipped = isBuiltInApp(id);
  const label = actionLabel(app);
  const step = useBackgroundInstall(id);
  const background = shipped && !installed ? step : undefined;

  return (
    <li>
      <button
        className="row"
        disabled={busy}
        onClick={() => onSelect(app)}
        type="button"
      >
        <Icon alt="" imgSize={32} src={shownIcon} />
        <span className="text">
          <span className="name">
            {displayText(name)}
            {state === "update" && (
              <em className="badge new">
                {
                  installed?.version === version
                    ? "From its publisher"
                    : `Update ${displayText(version)}`
                }
              </em>
            )}
          </span>
          <span className="meta">
            {displayText(publisher)}
            {` · ${versionText}`}
            {size === undefined ? "" : ` · ${getFormattedSize(size)}`}
            {app.catalog?.imported
              ? ` · from ${displayText(app.catalog.imported.catalogTitle, 60)}`
              : ""}
          </span>
          {shipped && !installed && (
            <span className="meta">{shippedNote(app)}</span>
          )}
        </span>
      </button>
      {background ? (
        <progress
          aria-label={`${displayText(name)}: ${backgroundText(background)}`}
          className="background"
          max={
            background.phase === "downloading" && background.total > 0
              ? background.total
              : background.phase === "queued"
                ? 1
                : undefined
          }
          title={backgroundText(background)}
          value={
            background.phase === "downloading" && background.total > 0
              ? background.loaded
              : background.phase === "queued"
                ? 0
                : undefined
          }
        />
      ) : (
        <StyledButton
          aria-label={`${label} ${displayText(name)}`}
          disabled={busy}
          onClick={() => onAction(app)}
        >
          {label}
        </StyledButton>
      )}
    </li>
  );
};

const CatalogRows: FC<{
  busy: boolean;
  catalogs: readonly ListedCatalog[];
  onRemove: (key: string) => void;
  onShare?: (key: string) => void;
}> = ({ busy, catalogs, onRemove, onShare }) => (
  <ul className="catalogs">
    {catalogs.map(({ address, counts, kept, key, origin, skipped, title }) => (
      <li key={key}>
        <span className="text">
          <span className="name">{displayText(title, 80)}</span>
          <span className="meta">
            {`${kept} ${kept === 1 ? "app" : "apps"}`}
            {countsText(skipped, counts)}
            {` · ${displayText(origin, 80)}`}
          </span>
        </span>
        {address && onShare && (
          <StyledButton
            aria-label={`${SHARE_LABEL} ${displayText(title, 80)}`}
            onClick={() => onShare(key)}
          >
            {SHARE_LABEL}
          </StyledButton>
        )}
        <StyledButton
          aria-label={`Remove ${displayText(title, 80)}`}
          disabled={busy}
          onClick={() => onRemove(key)}
        >
          Remove
        </StyledButton>
      </li>
    ))}
  </ul>
);

const AddCatalog: FC<{
  busy: boolean;
  onAddAddress: (address: string) => Promise<boolean>;
  onAddFile: () => void;
}> = ({ busy, onAddAddress, onAddFile }) => {
  const [address, setAddress] = useState("");
  const inputId = useId();

  return (
    <form
      className="address add-catalog"
      onSubmit={(event) => {
        event.preventDefault();
        onAddAddress(address)
          .then((added) => {
            if (added) setAddress("");
          })
          .catch(() => {
            // empty
          });
      }}
    >
      <label htmlFor={inputId}>Add an app catalog</label>
      <div>
        <input
          autoComplete="off"
          disabled={busy}
          id={inputId}
          maxLength={MAX_ADDRESS_LENGTH}
          onChange={(event) => setAddress(event.target.value)}
          placeholder="Autonomi Address"
          spellCheck={false}
          type="text"
          value={address}
        />
        <StyledButton disabled={busy || address.trim() === ""} type="submit">
          Add
        </StyledButton>
        <StyledButton disabled={busy} onClick={onAddFile}>
          From a file…
        </StyledButton>
      </div>
    </form>
  );
};

const AppList: FC<AppListProps> = ({
  apps,
  busy,
  imported,
  onAction,
  onSelect,
  onUpdateAll,
  osApps = NO_OS_APPS,
}) => {
  const { open } = useProcessesActions();
  const openOsApp = useCallback((pid: string): void => open(pid), [open]);

  if (apps.length === 0 && osApps.length === 0 && !imported) {
    return <p className="empty">No apps are available.</p>;
  }

  const importedApps = apps.filter((app) => appGroup(app) === "imported");

  const [installed, other] = GROUPS.map(({ always, group, heading }) => {
    const members = apps.filter((app) => appGroup(app) === group);
    const updates =
      group === "installed"
        ? members.filter(({ state }) => state === "update").length
        : 0;

    return (
      (members.length > 0 || always) && (
        <section key={group} className="group">
          <div className="heading">
            <h3>{`${heading} (${members.length})`}</h3>
            {updates > 0 && onUpdateAll && (
              <StyledButton disabled={busy} onClick={onUpdateAll}>
                {updateAllLabel(updates)}
              </StyledButton>
            )}
          </div>
          {members.length > 0 ? (
            <ul className="apps">
              {members.map((app) => (
                <AppRow
                  key={app.id}
                  app={app}
                  busy={busy}
                  onAction={onAction}
                  onSelect={onSelect}
                />
              ))}
            </ul>
          ) : (
            <p className="hint">{NO_OTHER_APPS}</p>
          )}
        </section>
      )
    );
  });

  return (
    <>
      {installed}
      {osApps.length > 0 && (
        <section className="group os">
          <h3>{`${OS_APPS_HEADING} (${osApps.length})`}</h3>
          <p className="hint">{OS_APPS_NOTE}</p>
          <ul className="apps">
            {osApps.map((app) => (
              <OsAppRow key={app.pid} app={app} onOpen={openOsApp} />
            ))}
          </ul>
        </section>
      )}
      {other}
      {imported && (
        <section className="group imported">
          <h3>{`${IMPORTED_APPS_HEADING} (${importedApps.length})`}</h3>
          <p className="warning" role="note">
            {IMPORTED_APPS_WARNING}
          </p>
          {importedApps.length > 0 ? (
            <ul className="apps">
              {importedApps.map((app) => (
                <AppRow
                  key={app.id}
                  app={app}
                  busy={busy}
                  onAction={onAction}
                  onSelect={onSelect}
                />
              ))}
            </ul>
          ) : (
            <p className="hint">
              {imported.catalogs.length === 0
                ? NO_IMPORTED_APPS
                : imported.waiting
                  ? IMPORTED_WAITING
                  : NO_IMPORTED_LEFT}
            </p>
          )}
          {imported.catalogs.length > 0 && (
            <CatalogRows
              busy={busy}
              catalogs={imported.catalogs}
              onRemove={imported.onRemove}
              onShare={imported.onShare}
            />
          )}
          <AddCatalog
            busy={busy}
            onAddAddress={imported.onAddAddress}
            onAddFile={imported.onAddFile}
          />
        </section>
      )}
    </>
  );
};

export default memo(AppList);
