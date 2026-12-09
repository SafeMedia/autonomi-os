import { isGrantableFolder } from "utils/apps/folderGrants";
import { PROCESS_DELIMITER } from "utils/constants";


export const MANIFEST_FILE_NAME = "manifest.json";
export const MANIFEST_SDK_VERSION = 1;

export const PERMISSION_KEYS = [
  "internet.hosts",
  "internet.any",
  "files",
  "files.folder",
  "files.types",
  "storage",
  "fullscreen",
  "pointerLock",
  "gamepad",
  "audio",
  "clipboard.write",
  "downloads",
  "links",
  "dialogs",
  "wallpaper",
  "openApps",
  "background",
  "threads",
  "autonomi.read",
  "autonomi.upload",
  "wallet.read",
  "wallet.address",
  "wallet.sign",
  "wallet.transact",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const AUTO_ACCEPT_KEYS = [
  "downloads",
  "links",
] as const satisfies readonly PermissionKey[];

export type AutoAcceptKey = (typeof AUTO_ACCEPT_KEYS)[number];

export const isAutoAcceptKey = (value: unknown): value is AutoAcceptKey =>
  (AUTO_ACCEPT_KEYS as readonly unknown[]).includes(value);

export const DEFAULT_STORAGE_QUOTA = 50 * 1024 * 1024;
export const MAX_STORAGE_QUOTA = 1024 * 1024 * 1024;

export type PermissionRequest = {
  chains?: number[];
  hosts?: string[];
  key: PermissionKey;
  quota?: number;
  reason?: string;
  required?: boolean;
  suggested?: string;
  types?: string[];
};

export type PackCatalog = {
  id: string;
  kind: string;
  path: string;
  title: string;
};

export type AppWindowOptions = {
  defaultSize?: { height: number; width: number };
  lockAspectRatio?: boolean;
  singleton?: boolean;
};

export type AppManifest = {
  adapter?: string;
  bootstrap?: {
    emscripten?: boolean;
    idbfs?: "memfs";
  };
  catalogs?: PackCatalog[];
  entry: string;
  eval?: boolean;
  icon?: string;
  id: string;
  name: string;
  permissions: PermissionRequest[];
  publisher: string;
  sdk: typeof MANIFEST_SDK_VERSION;
  version: string;
  wasm?: boolean;
  window?: AppWindowOptions;
};

export type Grants = Partial<Record<PermissionKey, boolean>>;

export type ManifestValidation =
  { errors: string[]; ok: false } | { manifest: AppManifest; ok: true };

export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9.-]{1,62}$/;
export const CATALOG_ID_PATTERN = /^[\da-z-]{1,64}$/;
export const CATALOG_KIND_PATTERN = /^[a-z][\da-z-]{1,39}$/;
export const CATALOG_TITLE_MAX_LENGTH = 80;
const MAX_PACK_CATALOGS = 32;
const NAME_MAX_LENGTH = 48;
const REASON_MAX_LENGTH = 140;
const VERSION_PATTERN = /^[0-9a-z][0-9a-z.+-]{0,31}$/i;
const EXTENSION_PATTERN = /^\.[a-z0-9]{1,10}$/;
const PACK_PATH_SEGMENT = /^[^\0/\\:*?"<>|]+$/;
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

const reservedKey = (name: string): string =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, "");

const RESERVED_NAMES = new Set(
  [
    "autonomi",
    "autonomi os",
    "os",
    "settings",
    "wallet",
    "system",
    "app store",
  ].map(reservedKey)
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

export const isPackPath = (path: string): boolean =>
  path.length > 0 &&
  path.length <= 256 &&
  !path.startsWith("/") &&
  path
    .split("/")
    .every((segment) => segment !== ".." && PACK_PATH_SEGMENT.test(segment));

export const normalizeHost = (host: string): string | undefined => {
  if (
    typeof host !== "string" ||
    host.length === 0 ||
    host.length > 253 ||
    host.includes("*") ||
    /[\s/\\@#?'";]/.test(host)
  ) {
    return undefined;
  }

  try {
    const parsed = new URL(`https://${host}/`);

    return parsed.host === host.toLowerCase() &&
      parsed.username === "" &&
      parsed.password === "" &&
      parsed.pathname === "/"
      ? parsed.host
      : undefined;
  } catch {
    return undefined;
  }
};

const validatePermission = (
  value: unknown,
  index: number,
  errors: string[]
): PermissionRequest | undefined => {
  const at = `permissions[${index}]`;

  if (!isRecord(value)) {
    errors.push(`${at}: not an object`);
    return undefined;
  }

  const { chains, hosts, key, quota, reason, required, suggested, types } =
    value;

  if (!PERMISSION_KEYS.includes(key as PermissionKey)) {
    errors.push(`${at}: unknown permission "${String(key)}"`);
    return undefined;
  }

  const permission: PermissionRequest = { key: key as PermissionKey };

  if (required !== undefined) {
    if (typeof required === "boolean") {
      permission.required = required;
    } else {
      errors.push(`${at}: required must be true or false`);
    }
  }

  if (reason !== undefined) {
    if (typeof reason !== "string" || reason.length > REASON_MAX_LENGTH) {
      errors.push(
        `${at}: reason must be text of at most ${REASON_MAX_LENGTH} characters`
      );
    } else {
      permission.reason = reason;
    }
  }

  if (key === "internet.hosts") {
    if (!isStringArray(hosts) || hosts.length === 0 || hosts.length > 32) {
      errors.push(`${at}: internet.hosts needs 1 to 32 hosts`);
    } else {
      const normalized = hosts.map(normalizeHost);
      const bad = hosts.filter((_, hostIndex) => !normalized[hostIndex]);

      if (bad.length > 0) {
        errors.push(`${at}: invalid host(s) ${bad.join(", ")}`);
      } else permission.hosts = [...new Set(normalized as string[])];
    }
  } else if (hosts !== undefined) {
    errors.push(`${at}: hosts is only allowed on internet.hosts`);
  }

  if (key === "files.types") {
    if (
      !isStringArray(types) ||
      types.length === 0 ||
      types.length > 64 ||
      !types.every((type) => EXTENSION_PATTERN.test(type))
    ) {
      errors.push(`${at}: files.types needs 1 to 64 extensions like ".txt"`);
    } else {
      permission.types = [...new Set(types)];
    }
  } else if (types !== undefined) {
    errors.push(`${at}: types is only allowed on files.types`);
  }

  if (key === "storage" && quota !== undefined) {
    if (
      !Number.isInteger(quota) ||
      (quota as number) <= 0 ||
      (quota as number) > MAX_STORAGE_QUOTA
    ) {
      errors.push(
        `${at}: quota must be a whole number of bytes, at most ${MAX_STORAGE_QUOTA} (1 GB)`
      );
    } else {
      permission.quota = quota as number;
    }
  } else if (quota !== undefined) {
    errors.push(`${at}: quota is only allowed on storage`);
  }

  if (key === "files.folder" && suggested !== undefined) {
    if (isGrantableFolder(suggested)) {
      permission.suggested = suggested;
    } else {
      errors.push(
        `${at}: suggested must be a folder inside /Users/Public, such as "/Users/Public/Videos"`
      );
    }
  } else if (suggested !== undefined) {
    errors.push(`${at}: suggested is only allowed on files.folder`);
  }

  if (key === "wallet.sign" || key === "wallet.transact") {
    if (
      !Array.isArray(chains) ||
      chains.length === 0 ||
      chains.length > 32 ||
      !chains.every((chain) => Number.isInteger(chain) && chain > 0)
    ) {
      errors.push(`${at}: ${key} needs the chain ids it uses`);
    } else {
      permission.chains = [...new Set(chains as number[])];
    }
  } else if (chains !== undefined) {
    errors.push(
      `${at}: chains is only allowed on wallet.sign and wallet.transact`
    );
  }

  return permission;
};

const validateCatalogs = (value: unknown, errors: string[]): PackCatalog[] => {
  if (!Array.isArray(value)) {
    errors.push("catalogs must be an array");
    return [];
  }
  if (value.length > MAX_PACK_CATALOGS) {
    errors.push(`catalogs may list at most ${MAX_PACK_CATALOGS} catalogs`);
    return [];
  }

  const seen = new Set<string>();

  return value.flatMap((catalog: unknown, index): PackCatalog[] => {
    const at = `catalogs[${index}]`;

    if (!isRecord(catalog)) {
      errors.push(`${at}: not an object`);
      return [];
    }

    const { id, kind, path, title } = catalog;
    const before = errors.length;

    if (typeof id !== "string" || !CATALOG_ID_PATTERN.test(id)) {
      errors.push(`${at}: id must be 1 to 64 characters of a-z, 0-9 or dash`);
    } else if (seen.has(id)) {
      errors.push(`${at}: the id "${id}" is listed twice`);
    } else {
      seen.add(id);
    }
    if (
      typeof title !== "string" ||
      title.trim().length === 0 ||
      title.length > CATALOG_TITLE_MAX_LENGTH ||
      HIDDEN_CHARACTERS.test(title)
    ) {
      errors.push(
        `${at}: title must be one line of at most ${CATALOG_TITLE_MAX_LENGTH} characters`
      );
    }
    if (typeof kind !== "string" || !CATALOG_KIND_PATTERN.test(kind)) {
      errors.push(
        `${at}: kind must be a catalog kind, such as "music" or "videos"`
      );
    }
    if (
      typeof path !== "string" ||
      !isPackPath(path) ||
      !/\.json$/i.test(path)
    ) {
      errors.push(`${at}: path must be a pack-relative path to a .json file`);
    }

    return errors.length === before
      ? [
          {
            id: id as string,
            kind: kind as string,
            path: path as string,
            title: (title as string).trim(),
          },
        ]
      : [];
  });
};

export const validateManifest = (value: unknown): ManifestValidation => {
  const errors: string[] = [];

  if (!isRecord(value)) {
    return { errors: ["manifest is not an object"], ok: false };
  }

  const {
    adapter,
    bootstrap,
    catalogs,
    entry,
    eval: evalFlag,
    icon,
    id,
    name,
    permissions,
    publisher,
    sdk,
    version,
    wasm,
    window: windowOptions,
  } = value;

  if (sdk !== MANIFEST_SDK_VERSION) {
    errors.push(`sdk must be ${MANIFEST_SDK_VERSION}`);
  }
  if (
    typeof id !== "string" ||
    !APP_ID_PATTERN.test(id) ||
    id.includes(PROCESS_DELIMITER)
  ) {
    errors.push(
      "id must be 2 to 63 characters of a-z, 0-9, dot or dash, starting with a letter or digit"
    );
  }
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.length > NAME_MAX_LENGTH ||
    /[\n\r\t]/.test(name)
  ) {
    errors.push(
      `name must be one line of at most ${NAME_MAX_LENGTH} characters`
    );
  } else if (HIDDEN_CHARACTERS.test(name)) {
    errors.push("name must not contain invisible or control characters");
  } else if (RESERVED_NAMES.has(reservedKey(name))) {
    errors.push(`name "${name}" is reserved`);
  }
  if (typeof version !== "string" || !VERSION_PATTERN.test(version)) {
    errors.push(
      "version must be 1 to 32 characters of letters, digits, dot, plus or dash"
    );
  }
  if (
    typeof publisher !== "string" ||
    publisher.trim().length === 0 ||
    publisher.length > NAME_MAX_LENGTH
  ) {
    errors.push("publisher must be one line of text");
  } else if (HIDDEN_CHARACTERS.test(publisher)) {
    errors.push("publisher must not contain invisible or control characters");
  }
  if (
    typeof entry !== "string" ||
    !isPackPath(entry) ||
    !/\.html?$/i.test(entry)
  ) {
    errors.push("entry must be a pack-relative path to an .html file");
  }
  if (icon !== undefined && (typeof icon !== "string" || !isPackPath(icon))) {
    errors.push("icon must be a pack-relative path");
  }
  if (
    adapter !== undefined &&
    (typeof adapter !== "string" ||
      !isPackPath(adapter) ||
      !/\.js$/i.test(adapter))
  ) {
    errors.push("adapter must be a pack-relative path to a .js file");
  }
  if (evalFlag !== undefined && typeof evalFlag !== "boolean") {
    errors.push("eval must be true or false");
  }
  if (wasm !== undefined && typeof wasm !== "boolean") {
    errors.push("wasm must be true or false");
  }

  let validBootstrap: AppManifest["bootstrap"];

  if (bootstrap !== undefined) {
    if (isRecord(bootstrap)) {
      validBootstrap = {};
      if (bootstrap.emscripten !== undefined) {
        if (typeof bootstrap.emscripten === "boolean") {
          validBootstrap.emscripten = bootstrap.emscripten;
        } else {
          errors.push("bootstrap.emscripten must be true or false");
        }
      }
      if (bootstrap.idbfs !== undefined) {
        if (bootstrap.idbfs === "memfs") {
          validBootstrap.idbfs = "memfs";
        } else {
          errors.push('bootstrap.idbfs may only be "memfs"');
        }
      }
    } else {
      errors.push("bootstrap must be an object");
    }
  }

  let validWindow: AppWindowOptions | undefined;

  if (windowOptions !== undefined) {
    if (isRecord(windowOptions)) {
      validWindow = {};
      const { defaultSize, lockAspectRatio, singleton } = windowOptions;

      if (defaultSize !== undefined) {
        const size = isRecord(defaultSize) ? defaultSize : {};
        const { height, width } = size;

        if (
          !Number.isInteger(height) ||
          !Number.isInteger(width) ||
          (height as number) < 100 ||
          (width as number) < 100 ||
          (height as number) > 4096 ||
          (width as number) > 4096
        ) {
          errors.push(
            "window.defaultSize needs whole-number width and height between 100 and 4096"
          );
        } else {
          validWindow.defaultSize = {
            height: height as number,
            width: width as number,
          };
        }
      }
      if (lockAspectRatio !== undefined) {
        if (typeof lockAspectRatio === "boolean") {
          validWindow.lockAspectRatio = lockAspectRatio;
        } else {
          errors.push("window.lockAspectRatio must be true or false");
        }
      }
      if (singleton !== undefined) {
        if (typeof singleton === "boolean") {
          validWindow.singleton = singleton;
        } else {
          errors.push("window.singleton must be true or false");
        }
      }
    } else {
      errors.push("window must be an object");
    }
  }

  const validCatalogs =
    catalogs === undefined ? [] : validateCatalogs(catalogs, errors);
  const validPermissions: PermissionRequest[] = [];

  if (!Array.isArray(permissions)) {
    errors.push("permissions must be an array (use [] for none)");
  } else if (permissions.length > 64) {
    errors.push("too many permissions");
  } else {
    const seen = new Set<string>();

    permissions.forEach((permission, index) => {
      const valid = validatePermission(permission, index, errors);

      if (valid) {
        if (seen.has(valid.key)) {
          errors.push(`permissions[${index}]: "${valid.key}" is listed twice`);
        } else {
          seen.add(valid.key);
          validPermissions.push(valid);
        }
      }
    });
  }

  if (errors.length > 0) return { errors, ok: false };

  const manifest: AppManifest = {
    entry: entry as string,
    id: id as string,
    name: (name as string).trim(),
    permissions: validPermissions,
    publisher: (publisher as string).trim(),
    sdk: MANIFEST_SDK_VERSION,
    version: version as string,
  };

  if (typeof icon === "string") manifest.icon = icon;
  if (typeof adapter === "string") manifest.adapter = adapter;
  if (evalFlag === true) manifest.eval = true;
  if (wasm === true) manifest.wasm = true;
  if (validBootstrap && Object.keys(validBootstrap).length > 0) {
    manifest.bootstrap = validBootstrap;
  }
  if (validWindow && Object.keys(validWindow).length > 0) {
    manifest.window = validWindow;
  }
  if (validCatalogs.length > 0) manifest.catalogs = validCatalogs;

  return { manifest, ok: true };
};

export const defaultGrants = (manifest: AppManifest): Grants =>
  Object.fromEntries(manifest.permissions.map(({ key }) => [key, true]));

export const carryOverGrants = (
  manifest: AppManifest,
  grants: Grants
): Grants =>
  Object.fromEntries(
    manifest.permissions
      .filter(({ key }) => key in grants)
      .map(({ key }) => [key, Boolean(grants[key])])
  );

export const isGranted = (
  manifest: AppManifest,
  grants: Grants,
  key: PermissionKey
): boolean =>
  manifest.permissions.some((permission) => permission.key === key) &&
  grants[key] === true;

const quotaOf = ({ quota }: Pick<PermissionRequest, "quota">): number =>
  typeof quota === "number" &&
  Number.isInteger(quota) &&
  quota > 0 &&
  quota <= MAX_STORAGE_QUOTA
    ? quota
    : DEFAULT_STORAGE_QUOTA;

export const storageQuota = (
  manifest?: Pick<AppManifest, "permissions">
): number =>
  quotaOf(manifest?.permissions.find(({ key }) => key === "storage") ?? {});

const grew = (
  a: readonly (number | string)[] = [],
  b: readonly (number | string)[] = []
): boolean => b.some((item) => !a.includes(item));

export const newPermissions = (
  previous: AppManifest,
  next: AppManifest
): PermissionRequest[] =>
  next.permissions.filter((permission) => {
    const before = previous.permissions.find(
      ({ key }) => key === permission.key
    );

    if (!before) return true;

    return (
      grew(before.hosts, permission.hosts) ||
      grew(before.types, permission.types) ||
      grew(before.chains, permission.chains) ||
      (permission.key === "storage" && quotaOf(permission) > quotaOf(before))
    );
  });

const versionParts = (version: string): string[] | undefined =>
  /^\d+(?:\.\d+)*$/.test(version)
    ? version.split(".").map((part) => part.replace(/^0+(?=\d)/, ""))
    : undefined;

const compareDigits = (a: string, b: string): number =>
  a.length === b.length ? Number(a > b) - Number(a < b) : a.length - b.length;

export const isOrderedVersion = (version: string): boolean =>
  versionParts(version) !== undefined;

export const isNewerVersion = (version: string, than: string): boolean => {
  const newer = versionParts(version);
  const older = versionParts(than);

  if (!newer || !older) return false;

  for (
    let index = 0;
    index < Math.max(newer.length, older.length);
    index += 1
  ) {
    const difference = compareDigits(newer[index] ?? "0", older[index] ?? "0");

    if (difference !== 0) return difference > 0;
  }

  return false;
};
