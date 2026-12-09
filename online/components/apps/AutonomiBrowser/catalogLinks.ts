import { useEffect, useState, useSyncExternalStore } from "react";
import { type CatalogListFileSystem } from "components/apps/CatalogCrafter/catalogList";
import { parseCatalogText } from "components/apps/CatalogCrafter/kinds";
import { lastingOf } from "utils/apps/catalogLasting";
import {
  serverSyncSnapshot,
  subscribeSync,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import {
  followedCatalogAt,
  followedCatalogs,
  serverFollowedCatalogs,
  subscribeFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import { linkTitleOf, shareBaseFor, shareUrlFor } from "utils/apps/shareLinks";


export const SHARE_LABEL = "Share";
export const LINK_COPIED_TEXT = "Link copied.";
export const LINK_NOT_COPIED_TEXT = "The link could not be copied.";

export type CatalogAddressFileSystem = Pick<
  CatalogListFileSystem,
  "readFile" | "stat"
>;

export const catalogLink = (
  address: string,
  title?: string,
  app?: string
): string => {
  const name = linkTitleOf(title);

  return shareUrlFor(
    { playlist: address, ...(name && { title: name }) },
    app,
    shareBaseFor(window.location)
  );
};

export const copyCatalogLink = async (
  address: string,
  title?: string,
  app?: string
): Promise<void> => {
  await navigator.clipboard.writeText(catalogLink(address, title, app));
};

export const catalogAddressOf = async (
  fs: CatalogAddressFileSystem,
  path: string
): Promise<string | undefined> => {
  const followed = followedCatalogAt(path);

  if (followed) return followed.pointer;

  const record = syncRecordOf(path);

  if (!record?.address) return undefined;

  try {
    const bytes = await fs.readFile(path);
    const parsed = parseCatalogText(bytes.toString("utf8"));
    const lasting =
      "catalog" in parsed ? lastingOf(parsed.catalog.rest) : undefined;

    if (lasting) return lasting.address;
    if (bytes.length !== record.size) return undefined;

    const { mtimeMs } = await fs.stat(path);

    return mtimeMs === record.mtimeMs ||
      (await blake3Hex(bytes)) === record.blake3
      ? record.address
      : undefined;
  } catch {
    return undefined;
  }
};

const NO_ADDRESSES: ReadonlyMap<string, string> = new Map();

const sameAddresses = (
  one: ReadonlyMap<string, string>,
  other: ReadonlyMap<string, string>
): boolean =>
  one.size === other.size &&
  [...one].every(([path, address]) => other.get(path) === address);

export const useCatalogAddresses = (
  fs: CatalogAddressFileSystem,
  paths: readonly string[]
): ReadonlyMap<string, string> => {
  const followed = useSyncExternalStore(
    subscribeFollowedCatalogs,
    followedCatalogs,
    serverFollowedCatalogs
  );
  const synced = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );
  const [addresses, setAddresses] = useState(NO_ADDRESSES);
  const pathsKey = JSON.stringify(paths);

  useEffect(() => {
    let current = true;
    const looked = JSON.parse(pathsKey) as string[];

    Promise.all(
      looked.map(
        async (path) => [path, await catalogAddressOf(fs, path)] as const
      )
    )
      .then((found) => {
        if (!current) return;

        const next = new Map(
          found.filter((entry): entry is readonly [string, string] =>
            Boolean(entry[1])
          )
        );

        setAddresses((before) => (sameAddresses(before, next) ? before : next));
      })
      .catch(() => {
        // empty
      });

    return () => {
      current = false;
    };
  }, [followed, fs, pathsKey, synced]);

  return addresses;
};
