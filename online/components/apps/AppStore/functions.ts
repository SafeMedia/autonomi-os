import {
  isAutonomiDownloadError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import { type FolderGrant } from "utils/apps/folderGrants";
import { type ImportedCatalog } from "utils/apps/importedCatalogs";
import {
  type AppManifest,
  type AutoAcceptKey,
  carryOverGrants,
  defaultGrants,
  type Grants,
  isNewerVersion,
  isOrderedVersion,
  MANIFEST_SDK_VERSION,
  newPermissions,
  type PermissionKey,
  type PermissionRequest,
  storageQuota,
  validateManifest,
} from "utils/apps/manifest";
import { isOfficialKey, OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import {
  isPublisherKey,
  keyFingerprint,
  PUBLISHER_MISMATCH_ERROR_NAME,
} from "utils/apps/signature";
import { formatStorageSize } from "utils/apps/storageLimit";
import { withBasePath } from "utils/basePath";
import { EXECUTABLE_ICON, ICON_PATH, PROCESS_DELIMITER } from "utils/constants";


export const PACKS_INDEX_URL = "/packs/index.json";
export const DEFAULT_APP_ICON = EXECUTABLE_ICON;

const PACKS_PATH = "/packs/";
const MAX_CATALOG_ENTRIES = 500;
const MAX_PACK_SIZE = 2 ** 40;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const PACK_FILE_PATTERN = /^[a-z0-9][\w.-]{0,127}\.zip$/i;
const ICON_PATTERN = /^\/[\w ./-]{1,199}\.(?:webp|png|svg|ico|jpe?g|gif)$/i;
const ICON_PREFIXES = [`${ICON_PATH}/`, PACKS_PATH];
const SHORTCUT_TEXT_PATTERN = /[^\p{L}\p{N} .,'()&+-]/gu;
const SHORTCUT_NAME_MAX_LENGTH = 48;

export type StoreAppState = "install" | "installed" | "update";

export type CatalogEntry = {
  autonomi?: string;
  description?: string;
  icon?: string;
  id: string;
  imported?: { catalog: string; catalogTitle: string };
  manifest: AppManifest;
  name: string;
  owner?: true;
  packUrl?: string;
  publicKey?: string;
  publisher: string;
  sha256?: string;
  shipped?: false;
  size?: number;
  version: string;
};

export type InstalledAppLike = {
  autoAccept?: AutoAcceptKey[];
  folders?: FolderGrant[];
  grants: Grants;
  identity: string;
  installedAt?: number;
  manifest: AppManifest;
  packHash?: string;
  publisherKey?: string;
  storageLimitBytes?: number;
  updatedAt?: number;
  version: string;
};

export type StoreApp = {
  catalog?: CatalogEntry;
  icon: string;
  id: string;
  installed?: InstalledAppLike;
  name: string;
  publisher: string;
  size?: number;
  state: StoreAppState;
  version: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const displayText = (text: unknown, maxLength = 140): string =>
  typeof text === "string"
    ? text
        .replace(/[\p{Cc}\p{Cf}]/gu, "")
        .trim()
        .slice(0, maxLength)
    : "";

export const safeIconPath = (icon: unknown): string | undefined =>
  typeof icon === "string" &&
  ICON_PATTERN.test(icon) &&
  !icon.includes("//") &&
  !icon.split("/").includes("..") &&
  !icon.split("/").includes(".") &&
  ICON_PREFIXES.some((prefix) => icon.startsWith(prefix))
    ? icon
    : undefined;

export const packUrlFor = (file: unknown): string | undefined => {
  if (typeof file !== "string") return undefined;

  const fileName = file.startsWith(PACKS_PATH)
    ? file.slice(PACKS_PATH.length)
    : file;

  return PACK_FILE_PATTERN.test(fileName) && !fileName.includes("..")
    ? withBasePath(`${PACKS_PATH}${fileName}`)
    : undefined;
};

const isPackSize = (size: unknown): size is number =>
  Number.isInteger(size) &&
  (size as number) >= 0 &&
  (size as number) <= MAX_PACK_SIZE;

export const parseCatalogEntry = (value: unknown): CatalogEntry | undefined => {
  if (!isRecord(value)) return undefined;

  const {
    autonomi,
    file,
    icon,
    id,
    name,
    owner,
    permissions,
    publicKey,
    publisher,
    sha256,
    shipped,
    size,
    version,
  } = value;
  const isOwner = owner === true;
  const notShipped = shipped === false;
  const packUrl = packUrlFor(file);
  const autonomiAddress =
    autonomi === undefined ? undefined : normalizeAutonomiAddress(autonomi);

  if (
    (owner !== undefined && !isOwner) ||
    (shipped !== undefined && !notShipped) ||
    (publicKey !== undefined && !isPublisherKey(publicKey)) ||
    (autonomi !== undefined && !autonomiAddress) ||
    (size !== undefined && !isPackSize(size))
  ) {
    return undefined;
  }

  if (isOwner) {
    if (
      !autonomiAddress ||
      !isPublisherKey(publicKey) ||
      typeof publisher !== "string" ||
      file !== undefined ||
      sha256 !== undefined
    ) {
      return undefined;
    }
  } else if (notShipped) {
    if (
      file !== undefined ||
      (sha256 !== undefined &&
        (typeof sha256 !== "string" || !SHA256_PATTERN.test(sha256)))
    ) {
      return undefined;
    }
  } else if (
    !packUrl ||
    typeof sha256 !== "string" ||
    !SHA256_PATTERN.test(sha256) ||
    size === undefined
  ) {
    return undefined;
  }

  const validation = validateManifest({
    entry: "index.html",
    id,
    name,
    permissions,
    publisher: typeof publisher === "string" ? publisher : "Unknown publisher",
    sdk: MANIFEST_SDK_VERSION,
    version,
  });

  if (!validation.ok) return undefined;

  const { manifest } = validation;
  const entry: CatalogEntry = {
    id: manifest.id,
    manifest,
    name: manifest.name,
    publisher: manifest.publisher,
    version: manifest.version,
  };
  const safeIcon = safeIconPath(icon);

  if (isOwner) {
    entry.owner = true;
  } else if (packUrl) {
    entry.packUrl = packUrl;
    entry.sha256 = (sha256 as string).toLowerCase();
  } else if (typeof sha256 === "string") {
    entry.sha256 = sha256.toLowerCase();
  }
  if (notShipped) entry.shipped = false;
  if (isPackSize(size)) entry.size = size;
  if (safeIcon) entry.icon = safeIcon;
  if (isPublisherKey(publicKey)) entry.publicKey = publicKey;
  if (autonomiAddress) entry.autonomi = autonomiAddress;

  return entry;
};

export const parseCatalog = (value: unknown): CatalogEntry[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();

  return value
    .slice(0, MAX_CATALOG_ENTRIES)
    .map(parseCatalogEntry)
    .filter((entry): entry is CatalogEntry => {
      if (!entry || seen.has(entry.id)) return false;

      seen.add(entry.id);

      return true;
    });
};

export const IMPORTED_APPS_HEADING = "Imported apps";
export const IMPORTED_APPS_WARNING =
  "These apps come from catalogs you added, not from Autonomi OS. The OS does not know who made them, so any of them might be malicious: install only what you trust. Each one runs in its own sandbox, with only the permissions you allow.";
export const OFFERED_CATALOG_WARNING =
  "The apps of an app catalog do not come from Autonomi OS, and the OS does not know who made them: any of them might be malicious. Add it only if you trust where it came from. Each app's pack is checked when you install it, and each app runs in its own sandbox.";

const appsCount = (count: number): string =>
  `${count} ${count === 1 ? "app" : "apps"}`;
const isAre = (count: number): string => (count === 1 ? "is" : "are");

const listed = (parts: readonly string[]): string =>
  parts.length <= 1
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) as string}`;

export const OFFERED_LASTING_NOTE =
  "It is at a lasting address: once it is added, its newer versions come by themselves.";

export const offeredCatalogText = ({
  counts,
  kept,
  lasting = false,
  replaces,
  skipped,
  title,
}: {
  counts?: ImportedCounts;
  kept: number;
  lasting?: boolean;
  replaces: boolean;
  skipped: number;
  title: string;
}): string => {
  const question = `${replaces ? "Update" : "Add"} the app catalog “${displayText(title, 80) || "App catalog"}”? It lists ${appsCount(kept)}${skipped > 0 ? ` (${skipped} more left out)` : ""}.`;
  const followed = lasting ? ` ${OFFERED_LASTING_NOTE}` : "";

  if (!counts) {
    return `${question} Its apps are listed once the OS has read its own list of apps and the apps installed.${followed}`;
  }

  const parts = [
    counts.listed > 0 &&
      `${appsCount(counts.listed)} would be listed under Imported apps`,
    counts.updates > 0 &&
      `${counts.updates} would update ${counts.updates === 1 ? "an installed app" : "installed apps"}`,
    counts.installed > 0 &&
      `${counts.installed} ${isAre(counts.installed)} installed already`,
    counts.hidden > 0 &&
      `${counts.hidden} ${isAre(counts.hidden)} hidden (the OS lists ${counts.hidden === 1 ? "it" : "them"} itself)`,
    counts.shadowed > 0 &&
      `${counts.shadowed} ${isAre(counts.shadowed)} listed by a catalog added before`,
  ].filter((part): part is string => typeof part === "string");

  return `${question} Of those, ${listed(parts)}.${followed}`;
};

export const importedInstallNote = (catalogTitle: string): string =>
  `From “${displayText(catalogTitle, 80) || "App catalog"}”, a catalog you added. Autonomi OS does not know who made this app, so it might be malicious: check the publisher key, and install it only if you trust whoever signed it.`;

export type ImportedCounts = {
  hidden: number;
  installed: number;
  listed: number;
  shadowed: number;
  updates: number;
};

export const importedEntries = (
  catalogs: readonly ImportedCatalog[],
  isTaken: (id: string) => boolean,
  installed: readonly Pick<
    InstalledAppLike,
    "manifest" | "publisherKey" | "version"
  >[] = []
): { counts: Record<string, ImportedCounts>; entries: CatalogEntry[] } => {
  const entries: CatalogEntry[] = [];
  const counts: Record<string, ImportedCounts> = {};
  const seen = new Set<string>();
  const installedById = new Map(installed.map((app) => [app.manifest.id, app]));

  for (const { apps, key, title } of catalogs) {
    const count: ImportedCounts = {
      hidden: 0,
      installed: 0,
      listed: 0,
      shadowed: 0,
      updates: 0,
    };

    counts[key] = count;
    for (const app of apps) {
      const installedApp = installedById.get(app.id);

      if (isTaken(app.id)) count.hidden += 1;
      else if (seen.has(app.id)) count.shadowed += 1;
      else if (
        installedApp &&
        !(
          app.publicKey !== undefined &&
          installedApp.publisherKey === app.publicKey &&
          isNewerVersion(app.version, installedApp.version)
        )
      ) {
        count.installed += 1;
      } else {
        seen.add(app.id);
        if (installedApp) count.updates += 1;
        else count.listed += 1;
        entries.push({
          autonomi: app.address,
          ...(app.description && { description: app.description }),
          ...(app.icon && { icon: app.icon }),
          id: app.id,
          imported: { catalog: key, catalogTitle: title },
          manifest: app.manifest,
          name: app.name,
          ...(app.publicKey && { publicKey: app.publicKey }),
          publisher: app.publisher,
          ...(app.sha256 && { sha256: app.sha256 }),
          shipped: false,
          ...(app.size !== undefined && { size: app.size }),
          version: app.version,
        });
      }
    }
  }

  return { counts, entries };
};

export const catalogOwnerKeysFrom = (catalog: unknown): Map<string, string> =>
  new Map(
    parseCatalog(catalog).flatMap(({ id, owner, publicKey }) =>
      owner === true && publicKey !== undefined
        ? [[id, publicKey] as [string, string]]
        : []
    )
  );

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

export const NOT_PUBLISHED = "Not published yet";
export const UNPUBLISHED_NOTE =
  "It is not on the Autonomi network yet, so it cannot be installed. It installs from here once it has been uploaded.";

export const isUnpublished = ({
  autonomi,
  shipped,
}: Pick<CatalogEntry, "autonomi" | "shipped">): boolean =>
  shipped === false && !autonomi;

export const offersOwnerRelease = (
  entry: Pick<CatalogEntry, "owner" | "publicKey">,
  installed?: Pick<InstalledAppLike, "publisherKey">
): boolean =>
  entry.owner === true &&
  entry.publicKey !== undefined &&
  installed !== undefined &&
  installed.publisherKey !== entry.publicKey;

export type InstallChange = "older" | "reinstall" | "update";

export const installChange = (
  installedVersion: string,
  version: string,
  ownerRelease = false
): InstallChange => {
  if (isNewerVersion(installedVersion, version)) return "older";
  if (ownerRelease || isNewerVersion(version, installedVersion)) {
    return "update";
  }

  return version === installedVersion ||
    (isOrderedVersion(version) && isOrderedVersion(installedVersion))
    ? "reinstall"
    : "update";
};

export const mergeCatalog = (
  catalog: CatalogEntry[],
  installed: InstalledAppLike[]
): StoreApp[] => {
  const installedById = new Map(installed.map((app) => [app.manifest.id, app]));
  const rows: StoreApp[] = catalog.map((entry) => {
    const installedApp = installedById.get(entry.id);

    installedById.delete(entry.id);

    const asInstalled = entry.imported !== undefined && installedApp;

    return {
      catalog: entry,
      icon: asInstalled ? DEFAULT_APP_ICON : (entry.icon ?? DEFAULT_APP_ICON),
      id: entry.id,
      installed: installedApp,
      name: asInstalled ? installedApp.manifest.name : entry.name,
      publisher:
        installedApp?.manifest.publisher ??
        (isUnpublished(entry) ? NOT_PUBLISHED : entry.publisher),
      size: entry.size,
      state: installedApp
        ? isUnpublished(entry) ||
          installChange(
            installedApp.version,
            entry.version,
            offersOwnerRelease(entry, installedApp)
          ) !== "update"
          ? "installed"
          : "update"
        : "install",
      version: entry.version,
    };
  });

  installedById.forEach((app) =>
    rows.push({
      icon: DEFAULT_APP_ICON,
      id: app.manifest.id,
      installed: app,
      name: app.manifest.name,
      publisher: app.manifest.publisher,
      state: "installed",
      version: app.version,
    })
  );

  return rows.sort(byName);
};

const PERMISSION_WORDING: Record<PermissionKey, string> = {
  audio: "Sound: can play sound without you clicking first",
  "autonomi.read":
    "Autonomi network: reads files you ask it to from the Autonomi network",
  "autonomi.upload":
    "Autonomi uploads: uploads files to the Autonomi network; you confirm each payment in the OS",
  background: "Keeps running when its window is closed",
  "clipboard.write": "Clipboard: can put text on it",
  dialogs: "Shows messages and notices, and asks questions",
  downloads: "Downloads: can save files to your Downloads folder",
  files: "Local files: files you open with it or save from it",
  "files.folder": "Local files: a folder you choose, read and write",
  "files.types": "Opens files",
  fullscreen: "Full screen",
  gamepad: "Game controllers",
  "internet.any": "Internet: any server",
  "internet.hosts": "Internet",
  links: "Can open web links (you see the address first)",
  openApps: "Can open files in other apps",
  pointerLock: "Captures the mouse (games)",
  storage: "App data: keeps its settings and files on this computer",
  threads: "Uses several processor threads",
  "wallet.address": "Wallet: can see your wallet address",
  "wallet.read": "Wallet: can look up public blockchain data",
  "wallet.sign": "Wallet: can ask you to sign messages",
  "wallet.transact": "Wallet: can ask you to approve transactions",
  wallpaper: "Can change the wallpaper",
};

export const AUTO_ACCEPT_LABELS: Record<AutoAcceptKey, string> = {
  downloads: "Save files to this computer without asking",
  links: "Open web links without asking",
};

export const autoAcceptNotice = (
  name: string,
  key: AutoAcceptKey,
  on: boolean
): string =>
  key === "links"
    ? on
      ? `${name} opens web links without asking now.`
      : `${name} asks before it opens a web link again.`
    : on
      ? `${name} saves files to this computer without asking now.`
      : `${name} asks before it saves a file to this computer again.`;

export { formatStorageSize } from "utils/apps/storageLimit";

export const describeStorageUsage = (
  used: number,
  limit: number,
  complete = true
): string =>
  `Using ${complete ? "" : "more than "}${formatStorageSize(used)} of ${formatStorageSize(limit)}`;

export const describePermission = (
  permission: PermissionRequest,
  storageLimit?: number
): string => {
  const { hosts = [], key, types = [] } = permission;

  if (key === "internet.hosts") {
    return `Internet: ${hosts.length > 0 ? hosts.join(", ") : "no servers"}`;
  }
  if (key === "files.types") {
    return `Opens ${types.length > 0 ? types.join(", ") : "no"} files`;
  }
  if (key === "storage") {
    return `${PERMISSION_WORDING.storage} (up to ${formatStorageSize(
      storageLimit ?? storageQuota({ permissions: [permission] })
    )})`;
  }

  return PERMISSION_WORDING[key];
};

export const OFFICIAL_LABEL = "Official";
export const NOT_LISTED_NOTE =
  "Not in your app list: check the publisher key before installing";
export const FROM_SNAPSHOT_NOTE =
  "From your OS snapshot: the pack it had, signed with the same key. Its switches are as you had them, and Accept puts its settings and data back.";
export const OWNER_RELEASE_NOTE =
  "From its publisher: it replaces the installed copy, which is signed with another key. The app keeps its settings and files.";
export const OLDER_VERSION_NOTE =
  "The app's data stays, but an older version may not read what a newer one wrote.";

export const changeVersionText = (
  change: InstallChange,
  installedVersion: string,
  version: string
): string => {
  const from = displayText(installedVersion);
  const to = displayText(version);

  if (change === "older") return `Older version: ${to} replaces ${from}`;

  return change === "reinstall"
    ? `Reinstall version ${to}`
    : `Update ${from} to ${to}`;
};

export const changeDoneText = (
  change: InstallChange,
  version: string
): string => {
  if (change === "older") {
    return `changed to the older version ${displayText(version)}`;
  }

  return change === "reinstall" ? "reinstalled" : "updated";
};

export const installedNotice = (
  name: string,
  version: string,
  change: InstallChange | undefined,
  shortcut: boolean
): string | undefined => {
  if (!shortcut) {
    return `${name} is ${change ? changeDoneText(change, version) : "installed"}, but no Start Menu entry could be added.`;
  }
  if (!change) return undefined;

  return `${name} was ${change === "update" ? `updated to ${displayText(version)}` : changeDoneText(change, version)}.`;
};

export const startMenuEntryText = (folder?: string): string => {
  const folderName = displayText(folder, 80);

  return folderName
    ? `It has an entry in the Start Menu, in ${folderName}.`
    : "It has an entry in the Start Menu.";
};

export type PublisherDescription = {
  fingerprint?: string;
  key?: string;
  official: boolean;
  signer: string;
  text: string;
};

export const describePublisher = (
  publisher: string,
  publicKey?: string,
  officialKeys: readonly string[] = OFFICIAL_PACK_KEYS
): PublisherDescription => {
  const name = displayText(publisher) || "Unknown publisher";

  if (!isPublisherKey(publicKey)) {
    const signer = `${name} · key unknown`;

    return { official: false, signer, text: signer };
  }

  const fingerprint = keyFingerprint(publicKey);
  const signer = `${name} · key ${fingerprint}`;
  const official = isOfficialKey(publicKey, officialKeys);

  return {
    fingerprint,
    key: publicKey,
    official,
    signer,
    text: official ? `${OFFICIAL_LABEL} · ${signer}` : signer,
  };
};

export const isListedPack = (
  catalog: readonly Pick<CatalogEntry, "id" | "publicKey">[],
  { id, publisherKey }: { id: string; publisherKey: string }
): boolean =>
  catalog.some(
    (entry) =>
      entry.id === id &&
      entry.publicKey !== undefined &&
      entry.publicKey === publisherKey
  );

export const failureNotice = (failure: string, error: unknown): string => {
  const message =
    displayText(error instanceof Error ? error.message : "", 200) ||
    "unknown error";

  return isAutonomiDownloadError(error) ||
    (error instanceof Error && error.name === PUBLISHER_MISMATCH_ERROR_NAME)
    ? `${message}.`
    : `${failure}: ${message}`;
};

export const describeReason = (
  permission: PermissionRequest
): string | undefined => {
  const reason = displayText(permission.reason);

  return reason ? `The app says: ${reason}` : undefined;
};

export type PermissionLine = {
  description: string;
  isNew: boolean;
  key: PermissionKey;
  permission: PermissionRequest;
  reason?: string;
  required: boolean;
};

export const permissionLines = (
  manifest: AppManifest,
  previous?: AppManifest,
  storageLimit?: number
): PermissionLine[] => {
  const added = new Set(
    previous ? newPermissions(previous, manifest).map(({ key }) => key) : []
  );

  return manifest.permissions.map((permission) => ({
    description: describePermission(permission, storageLimit),
    isNew: previous !== undefined && added.has(permission.key),
    key: permission.key,
    permission,
    reason: describeReason(permission),
    required: permission.required === true,
  }));
};

export const initialGrants = (
  manifest: AppManifest,
  installed?: InstalledAppLike
): Grants => {
  const grants = defaultGrants(manifest);

  if (installed) {
    const changed = new Set(
      newPermissions(installed.manifest, manifest).map(({ key }) => key)
    );

    Object.entries(carryOverGrants(manifest, installed.grants)).forEach(
      ([key, value]) => {
        if (!changed.has(key as PermissionKey)) {
          grants[key as PermissionKey] = value;
        }
      }
    );
  }

  return grants;
};

export const withRequiredGrants = (
  manifest: AppManifest,
  grants: Grants
): Grants => ({
  ...grants,
  ...Object.fromEntries(
    manifest.permissions
      .filter(({ required }) => required === true)
      .map(({ key }) => [key, true])
  ),
});

export const shortcutText = (
  text: string,
  maxLength = SHORTCUT_NAME_MAX_LENGTH
): string =>
  text
    .replace(/\s+/g, " ")
    .replace(SHORTCUT_TEXT_PATTERN, "")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, maxLength)
    .trim();

export const shortcutBaseName = (name: string, id: string): string =>
  shortcutText(name) || shortcutText(id) || "App";

export type ShortcutFields = {
  comment?: string;
  icon?: string;
  pid: string;
};

export const shortcutContents = ({
  comment,
  icon,
  pid,
}: ShortcutFields): string => {
  if (
    !/^[\w.-]{1,80}$/.test(pid) ||
    pid.includes(PROCESS_DELIMITER) ||
    (icon !== undefined && safeIconPath(icon) !== icon)
  ) {
    throw new Error("Shortcut fields are not safe to write");
  }

  const safeComment = comment ? shortcutText(comment, 80) : "";

  return [
    "[InternetShortcut]",
    `BaseURL=${pid}`,
    ...(safeComment ? [`Comment=${safeComment}`] : []),
    ...(icon ? [`IconFile=${icon}`] : []),
    "",
  ].join("\n");
};

export const shortcutBaseUrl = (contents: string): string | undefined =>
  /^BaseURL=([\w.-]{1,80})\r?$/m.exec(contents)?.[1];
