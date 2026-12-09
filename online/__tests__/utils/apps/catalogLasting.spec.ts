import {
  type Catalog,
  parseCatalogText,
} from "components/apps/CatalogCrafter/kinds";
import {
  compareCatalogVersions,
  lastingOf,
  mergeCatalogVersion,
  withLasting,
} from "utils/apps/catalogLasting";


const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);
const KEY_1 = "k".repeat(43);
const KEY_2 = "m".repeat(43);

type Doc = { address: string; id: string; title: string };

const documents = (
  items: Doc[],
  extra: Record<string, unknown> = {}
): Catalog => {
  const parsed = parseCatalogText(
    JSON.stringify({
      documents: items.map(({ address, id, title }) => ({
        contentType: "application/pdf",
        id,
        source: { address },
        title,
      })),
      kind: "documents",
      title: "Open library",
      version: 1,
      ...extra,
    })
  );

  if ("problem" in parsed) throw new Error(parsed.problem);

  return parsed.catalog;
};

type App = Doc & { appId: string; publicKey: string };

const apps = (items: App[]): Catalog => {
  const parsed = parseCatalogText(
    JSON.stringify({
      apps: items.map(({ address, appId, id, publicKey, title }) => ({
        appId,
        id,
        publicKey,
        source: { address },
        title,
        version: "1.0.0",
      })),
      kind: "apps",
      title: "Apps",
      version: 1,
    })
  );

  if ("problem" in parsed) throw new Error(parsed.problem);

  return parsed.catalog;
};

const ids = (items: { id: string }[]): string[] => items.map(({ id }) => id);

const sources = (catalog: Catalog): unknown[] =>
  catalog.items.map(({ id, source }) => [id, source]);

describe("a catalog's lasting block", () => {
  it("reads the address, the publisher's id, the previous version and the date", () => {
    expect(
      lastingOf({
        lasting: {
          address: A.toUpperCase(),
          id: "0".repeat(32),
          previous: B,
          published: "2026-11-17T18:00:00Z",
        },
      })
    ).toStrictEqual({
      address: A,
      id: "0".repeat(32),
      previous: B,
      published: "2026-11-17T18:00:00Z",
    });
  });

  it("has none without an address, and drops what does not read", () => {
    expect(lastingOf({})).toBeUndefined();
    expect(lastingOf({ lasting: { address: "nope" } })).toBeUndefined();
    expect(
      lastingOf({
        lasting: { address: A, id: "x", previous: A, published: "yesterday" },
      })
    ).toStrictEqual({ address: A });
  });

  it("is written into the catalog, the order of its fields fixed", () => {
    const catalog = withLasting(documents([]), {
      address: A,
      previous: B,
      published: "2026-11-17T18:00:00Z",
    });

    expect(Object.keys(catalog.rest.lasting as object)).toStrictEqual([
      "address",
      "previous",
      "published",
    ]);
    expect(lastingOf(catalog.rest)?.previous).toBe(B);
  });
});

describe("a new version of a documents catalog", () => {
  const before = documents([
    { address: A, id: "dracula", title: "Dracula" },
    { address: B, id: "emma", title: "Emma" },
  ]);

  it("adds new items and removes gone ones by itself", () => {
    const after = documents([
      { address: A, id: "dracula", title: "Dracula (1897)" },
      { address: C, id: "ulysses", title: "Ulysses" },
    ]);
    const { added, changed, otherKind, removed } = compareCatalogVersions(
      before,
      after
    );

    expect(ids(added)).toStrictEqual(["ulysses"]);
    expect(ids(removed)).toStrictEqual(["emma"]);
    expect(changed).toStrictEqual([]);
    expect(otherKind).toBe(false);
  });

  it("holds an item whose file is another", () => {
    const after = documents([
      { address: D, id: "dracula", title: "Dracula" },
      { address: B, id: "emma", title: "Emma" },
    ]);
    const { changed } = compareCatalogVersions(before, after);

    expect(
      changed.map(({ after: a, before: b, kind }) => [b.id, a.id, kind])
    ).toStrictEqual([["dracula", "dracula", "file"]]);
  });

  it("holds an item that comes back under a new id with the same title and another file", () => {
    const after = documents([
      { address: D, id: "dracula-2", title: "  dracula " },
      { address: B, id: "emma", title: "Emma" },
    ]);
    const { added, changed, removed } = compareCatalogVersions(before, after);

    expect(added).toStrictEqual([]);
    expect(removed).toStrictEqual([]);
    expect(
      changed.map(({ after: a, before: b }) => [b.id, a.id])
    ).toStrictEqual([["dracula", "dracula-2"]]);
  });

  it("takes an item under a new id with the same file as the same item", () => {
    const after = documents([
      { address: A, id: "dracula-2", title: "Dracula" },
      { address: B, id: "emma", title: "Emma" },
    ]);

    expect(compareCatalogVersions(before, after)).toStrictEqual({
      added: [],
      changed: [],
      otherKind: false,
      removed: [],
    });
  });

  it("holds all of a version that is another kind of catalog", () => {
    expect(compareCatalogVersions(before, apps([])).otherKind).toBe(true);
  });

  it("writes the version with each held item as it was, and an accepted one as the version has it", () => {
    const after = documents([
      { address: C, id: "ulysses", title: "Ulysses" },
      { address: D, id: "dracula", title: "Dracula" },
    ]);
    const { changed } = compareCatalogVersions(before, after);

    expect(
      sources(mergeCatalogVersion(after, changed, new Set()))
    ).toStrictEqual([
      ["ulysses", { address: C }],
      ["dracula", { address: A }],
    ]);
    expect(
      sources(mergeCatalogVersion(after, changed, new Set(["dracula"])))
    ).toStrictEqual([
      ["ulysses", { address: C }],
      ["dracula", { address: D }],
    ]);
  });
});

describe("a new version of an apps catalog", () => {
  const before = apps([
    { address: A, appId: "paint", id: "p", publicKey: KEY_1, title: "Paint" },
  ]);

  it("lets a new pack under the same key through, for the App Store's own rules", () => {
    const after = apps([
      { address: B, appId: "paint", id: "p", publicKey: KEY_1, title: "Paint" },
    ]);

    expect(compareCatalogVersions(before, after).changed).toStrictEqual([]);
  });

  it("holds an app under another key, even under a new id and name", () => {
    const after = apps([
      {
        address: B,
        appId: "paint",
        id: "p2",
        publicKey: KEY_2,
        title: "Paint Pro",
      },
    ]);
    const { added, changed, removed } = compareCatalogVersions(before, after);

    expect(added).toStrictEqual([]);
    expect(removed).toStrictEqual([]);
    expect(changed.map(({ kind }) => kind)).toStrictEqual(["key"]);
  });
});
