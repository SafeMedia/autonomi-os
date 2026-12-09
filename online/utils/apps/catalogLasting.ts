import {
  type Catalog,
  type CatalogItem,
  type ItemSource,
} from "components/apps/CatalogCrafter/kinds";
import { APP_CATALOG_KIND, APP_FIELDS } from "utils/apps/appCatalog";


export const LASTING_KEY = "lasting";

export type Lasting = {
  address: string;
  id?: string;
  previous?: string;
  published?: string;
};

const HEX_64 = /^[\da-f]{64}$/;
const ID_PATTERN = /^[\da-f]{32}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const addressOf = (value: unknown): string | undefined =>
  typeof value === "string" && HEX_64.test(value.toLowerCase())
    ? value.toLowerCase()
    : undefined;

export const lastingOf = (
  rest: Readonly<Record<string, unknown>>
): Lasting | undefined => {
  const block = rest[LASTING_KEY];

  if (!isRecord(block)) return undefined;

  const address = addressOf(block.address);

  if (!address) return undefined;

  const previous = addressOf(block.previous);

  return {
    address,
    ...(typeof block.id === "string" &&
      ID_PATTERN.test(block.id) && { id: block.id }),
    ...(previous && previous !== address && { previous }),
    ...(typeof block.published === "string" &&
      ISO_TIME.test(block.published) &&
      Number.isFinite(Date.parse(block.published)) && {
        published: block.published,
      }),
  };
};

export const withLasting = (catalog: Catalog, lasting: Lasting): Catalog => ({
  ...catalog,
  rest: {
    ...catalog.rest,
    [LASTING_KEY]: {
      address: lasting.address,
      ...(lasting.id && { id: lasting.id }),
      ...(lasting.previous && { previous: lasting.previous }),
      ...(lasting.published && { published: lasting.published }),
    },
  },
});

export type ChangeKind = "file" | "key";

export type ItemChange = {
  after: CatalogItem;
  before: CatalogItem;
  kind: ChangeKind;
};

export type VersionComparison = {
  added: CatalogItem[];
  changed: ItemChange[];
  otherKind: boolean;
  removed: CatalogItem[];
};

const sourceKey = (source: ItemSource): string =>
  "address" in source
    ? `address:${source.address.toLowerCase()}`
    : `path:${source.path}`;

const isApps = (catalog: Catalog): boolean => catalog.kind === APP_CATALOG_KIND;

const fieldText = (item: CatalogItem, key: string): string => {
  const value = item.fields[key];

  return typeof value === "string" ? value : "";
};

const sameThing = (item: CatalogItem, apps: boolean): string =>
  apps && fieldText(item, APP_FIELDS.appId)
    ? `app:${fieldText(item, APP_FIELDS.appId)}`
    : `title:${item.title.trim().replace(/\s+/g, " ").toLowerCase()}`;

const changeOf = (
  before: CatalogItem,
  after: CatalogItem,
  apps: boolean
): ChangeKind | undefined => {
  if (apps) {
    return fieldText(before, APP_FIELDS.publicKey) ===
      fieldText(after, APP_FIELDS.publicKey)
      ? undefined
      : "key";
  }

  return sourceKey(before.source) === sourceKey(after.source)
    ? undefined
    : "file";
};

export const compareCatalogVersions = (
  current: Catalog,
  incoming: Catalog
): VersionComparison => {
  if (current.kind !== incoming.kind) {
    return { added: [], changed: [], otherKind: true, removed: [] };
  }

  const apps = isApps(incoming);
  const currentById = new Map(current.items.map((item) => [item.id, item]));
  const incomingIds = new Set(incoming.items.map(({ id }) => id));
  const changed: ItemChange[] = [];
  const unpaired: CatalogItem[] = [];

  for (const after of incoming.items) {
    const before = currentById.get(after.id);

    if (before) {
      const kind = changeOf(before, after, apps);

      if (kind) changed.push({ after, before, kind });
    } else {
      unpaired.push(after);
    }
  }

  const left = new Map<string, CatalogItem>();

  for (const item of current.items) {
    if (!incomingIds.has(item.id)) {
      const thing = sameThing(item, apps);

      if (!left.has(thing)) left.set(thing, item);
    }
  }

  const added: CatalogItem[] = [];
  const arrivedAgain = new Set<string>();

  for (const after of unpaired) {
    const thing = sameThing(after, apps);
    const before = left.get(thing);

    if (before) {
      left.delete(thing);
      arrivedAgain.add(before.id);

      const kind = changeOf(before, after, apps);

      if (kind) changed.push({ after, before, kind });
    } else {
      added.push(after);
    }
  }

  return {
    added,
    changed,
    otherKind: false,
    removed: current.items.filter(
      ({ id }) => !incomingIds.has(id) && !arrivedAgain.has(id)
    ),
  };
};

export const mergeCatalogVersion = (
  incoming: Catalog,
  changed: readonly ItemChange[],
  accepted: ReadonlySet<string>
): Catalog => {
  const kept = new Map(
    changed
      .filter(({ after }) => !accepted.has(after.id))
      .map(({ after, before }) => [after, before])
  );

  return {
    ...incoming,
    items: incoming.items.map((item) => kept.get(item) ?? item),
  };
};
