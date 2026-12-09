import { memo, useMemo, useState } from "react";
import {
  changeVersionText,
  describePublisher,
  displayText,
  FROM_SNAPSHOT_NOTE,
  importedInstallNote,
  initialGrants,
  installChange,
  isUnpublished,
  NOT_LISTED_NOTE,
  NOT_PUBLISHED,
  offersOwnerRelease,
  OLDER_VERSION_NOTE,
  OWNER_RELEASE_NOTE,
  permissionLines,
  type StoreApp,
  UNPUBLISHED_NOTE,
} from "components/apps/AppStore/functions";
import PermissionList from "components/apps/AppStore/PermissionList";
import PublisherLine from "components/apps/AppStore/PublisherLine";
import StyledButton from "components/system/Dialogs/StyledButton";
import Icon from "styles/common/Icon";
import { restoredGrants } from "utils/apps/appRestore";
import { type SavedApp } from "utils/apps/appSnapshot";
import { type AppManifest, type Grants } from "utils/apps/manifest";
import { getFormattedSize } from "utils/functions";

export type DownloadedPack = {
  address?: string;
  fileName?: string;
  imported?: { catalogTitle: string };
  manifest: AppManifest;
  publisherKey: string;
  restore?: Pick<SavedApp, "grants">;
};

type InstallScreenProps = {
  app: StoreApp;
  busy: boolean;
  listed?: boolean;
  onAccept: (grants: Grants) => void;
  onDeny: () => void;
  pack?: DownloadedPack;
};

const shortAddress = (address: string): string =>
  `${address.slice(0, 8)}…${address.slice(-8)}`;

const InstallScreen: FC<InstallScreenProps> = ({
  app,
  busy,
  listed = false,
  onAccept,
  onDeny,
  pack,
}) => {
  const { catalog, icon, installed, name, publisher, size, state, version } =
    app;
  const manifest = pack?.manifest ?? catalog?.manifest;
  const unpublished =
    pack === undefined && catalog !== undefined && isUnpublished(catalog);
  const isUpdate =
    installed !== undefined && (pack !== undefined || state === "update");
  const lines = useMemo(
    () =>
      manifest
        ? permissionLines(manifest, isUpdate ? installed.manifest : undefined)
        : [],
    [installed, isUpdate, manifest]
  );
  const [grants, setGrants] = useState<Grants>(() => {
    if (!manifest) return {};

    return pack?.restore
      ? restoredGrants(manifest, pack.restore.grants)
      : initialGrants(manifest, isUpdate ? installed : undefined);
  });
  const signer = useMemo(() => {
    if (pack) {
      return describePublisher(pack.manifest.publisher, pack.publisherKey);
    }
    if (unpublished) {
      return { official: false, signer: NOT_PUBLISHED, text: NOT_PUBLISHED };
    }

    return describePublisher(
      catalog?.publisher ?? publisher,
      catalog?.publicKey
    );
  }, [catalog, pack, publisher, unpublished]);
  const address = pack?.address ?? catalog?.autonomi;
  const ownerRelease =
    !pack &&
    isUpdate &&
    catalog !== undefined &&
    offersOwnerRelease(catalog, installed);

  // eslint-disable-next-line unicorn/no-null
  if (!manifest) return null;

  const change =
    isUpdate && !(ownerRelease && installed.version === version)
      ? installChange(installed.version, version, ownerRelease)
      : undefined;
  const versionText =
    isUpdate && change
      ? changeVersionText(change, installed.version, version)
      : `Version ${displayText(version)}`;

  return (
    <section className="screen">
      <header>
        <Icon alt="" imgSize={48} src={icon} />
        <div>
          <h2>{displayText(name)}</h2>
          <PublisherLine signer={signer} />
          {unpublished && <p className="unpublished">{UNPUBLISHED_NOTE}</p>}
          {pack?.imported ? (
            <p className="warning" role="note">
              {importedInstallNote(pack.imported.catalogTitle)}
            </p>
          ) : pack?.restore ? (
            <p className="from-snapshot" role="note">
              {FROM_SNAPSHOT_NOTE}
            </p>
          ) : (
            pack && !listed && <p className="unlisted">{NOT_LISTED_NOTE}</p>
          )}
          {ownerRelease && (
            <p className="owner-release">{OWNER_RELEASE_NOTE}</p>
          )}
          <p>
            {versionText}
            {size === undefined ? "" : ` · ${getFormattedSize(size)}`}
          </p>
          {change === "older" && (
            <p className="warning older-version" role="note">
              {OLDER_VERSION_NOTE}
            </p>
          )}
          {address && (
            <p className="source" title={`Autonomi address ${address}`}>
              {`From the Autonomi network · ${shortAddress(address)}`}
            </p>
          )}
          {pack?.fileName && (
            <p className="source" title={pack.fileName}>
              {`From a file on this computer · ${displayText(pack.fileName, 60)}`}
            </p>
          )}
        </div>
      </header>
      <h3>
        {isUpdate
          ? "Permissions (new or changed ones are marked)"
          : "This app asks for"}
      </h3>
      <PermissionList
        disabled={busy}
        grants={grants}
        lines={lines}
        onToggle={(key, value) =>
          setGrants((current) => ({ ...current, [key]: value }))
        }
      />
      {lines.some(({ required }) => required) && (
        <p className="note">
          Required permissions cannot be switched off; deny the app instead.
        </p>
      )}
      <footer>
        <StyledButton
          disabled={busy || unpublished}
          onClick={() => onAccept(grants)}
        >
          {busy ? "Installing…" : "Accept"}
        </StyledButton>
        <StyledButton disabled={busy} onClick={onDeny}>
          Deny
        </StyledButton>
      </footer>
    </section>
  );
};

export default memo(InstallScreen);
