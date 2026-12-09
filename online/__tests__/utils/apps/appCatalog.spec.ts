/**
 * @jest-environment node
 */
import { generateKeyPairSync } from "crypto";
import {
  APP_CATALOG_KIND,
  EMPTY_CATALOG_TEXT,
  MAX_APP_CATALOG_BYTES,
  MAX_CATALOG_APPS,
  NO_APPS_TEXT,
  NOT_APP_CATALOG_TEXT,
  NOT_JSON_TEXT,
  parseAppCatalog,
  type ParsedAppCatalog,
  TOO_LARGE_TEXT,
  WRONG_VERSION_TEXT,
} from "utils/apps/appCatalog";


const ADDRESS = "a".repeat(64);
const SHA = "B".repeat(64);
const KEY = generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" })
  .x as string;
const ICON = "data:image/png;base64,iVBORw0KGgo=";

const crafterApp = (
  fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
  appId: "cool-app",
  id: "a-abcdefghijkl",
  source: { address: ADDRESS },
  title: "Cool App",
  version: "1.2.0",
  ...fields,
});

const crafterFile = (
  apps: unknown[],
  extra: Record<string, unknown> = {}
): string =>
  JSON.stringify({
    apps,
    kind: APP_CATALOG_KIND,
    title: "Jane's apps",
    version: 1,
    ...extra,
  });

const appsOf = (parsed: ParsedAppCatalog): unknown =>
  "apps" in parsed ? parsed.apps : parsed;

describe("an app catalog of the Catalog Crafter", () => {
  it("reads each app's id, name, version, publisher, pack address, sha256, key, size, description and icon", () => {
    const parsed = parseAppCatalog(
      crafterFile([
        crafterApp({
          description: "Line one\nline two",
          icon: ICON,
          publicKey: KEY,
          publisher: "Jane",
          sha256: SHA,
          size: 1234,
          tags: ["games"],
        }),
      ])
    );

    expect(parsed).toMatchObject({
      apps: [
        {
          address: ADDRESS,
          description: "Line one\nline two",
          icon: ICON,
          id: "cool-app",
          name: "Cool App",
          publicKey: KEY,
          publisher: "Jane",
          sha256: SHA.toLowerCase(),
          size: 1234,
          version: "1.2.0",
        },
      ],
      skipped: 0,
      title: "Jane's apps",
    });
  });

  it("leaves out an app without a pack address, an id or a version, or with a malformed sha256, key or size, and counts it", () => {
    const parsed = parseAppCatalog(
      crafterFile([
        crafterApp(),
        crafterApp({ appId: "no-address", source: { path: "/x.zip" } }),
        crafterApp({ appId: undefined }),
        crafterApp({ appId: "Not An Id" }),
        crafterApp({ appId: "no-version", version: undefined }),
        crafterApp({ appId: "bad-sha", sha256: "1234" }),
        crafterApp({ appId: "bad-key", publicKey: "nope" }),
        crafterApp({ appId: "bad-size", size: -1 }),
      ])
    );

    expect(parsed).toMatchObject({ skipped: 7 });
    expect(appsOf(parsed) as { id: string }[]).toStrictEqual([
      expect.objectContaining({ id: "cool-app" }),
    ]);
  });

  it("keeps the first app of an id, and only the permissions a manifest could ask for", () => {
    const parsed = parseAppCatalog(
      crafterFile([
        crafterApp({ permissions: [{ key: "storage", reason: "Saves" }] }),
        crafterApp({ title: "Cool App again" }),
        crafterApp({ appId: "greedy", permissions: [{ key: "root" }] }),
      ])
    );

    expect(parsed).toMatchObject({ skipped: 2 });
    expect(
      (appsOf(parsed) as { manifest: { permissions: unknown[] } }[])[0].manifest
        .permissions
    ).toStrictEqual([{ key: "storage", reason: "Saves" }]);
  });

  it("shows no text it should not: control and bidi characters are taken out, a remote icon is dropped", () => {
    const parsed = parseAppCatalog(
      crafterFile([
        crafterApp({
          icon: "https://tracker.example/pixel.png",
          publisher: "Ja‮ne\u0007",
          title: "Cool‏ App",
        }),
      ])
    );

    expect(appsOf(parsed)).toStrictEqual([
      expect.objectContaining({ name: "Cool App", publisher: "Jane" }),
    ]);
    expect((appsOf(parsed) as { icon?: string }[])[0].icon).toBeUndefined();
  });

  it.each([
    [
      "an SVG, which can hold a script",
      "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    ],
    ["not base64", "data:image/png,iVBORw0KGgo="],
    ["base64 with other characters", "data:image/png;base64,iVBOR<w0KGgo="],
  ])("drops an icon that is %s", (_, icon) => {
    const parsed = parseAppCatalog(crafterFile([crafterApp({ icon })]));

    expect(appsOf(parsed)).toStrictEqual([
      expect.not.objectContaining({ icon: expect.anything() as unknown }),
    ]);
  });

  it("reads a file that starts with a byte order mark", () => {
    expect(
      appsOf(parseAppCatalog(`\uFEFF${crafterFile([crafterApp()])}`))
    ).toStrictEqual([expect.objectContaining({ id: "cool-app" })]);
  });
});

describe("a list of apps as /packs/index.json has them", () => {
  it("reads entries with an Autonomi address and leaves out the others", () => {
    const parsed = parseAppCatalog(
      JSON.stringify([
        {
          autonomi: ADDRESS,
          id: "listed",
          name: "Listed",
          publisher: "Someone",
          version: "2.0.0",
        },
        { file: "/packs/paint.zip", id: "paint", name: "Paint", version: "1" },
      ]),
      "From a file"
    );

    expect(parsed).toMatchObject({
      apps: [{ address: ADDRESS, id: "listed", name: "Listed" }],
      skipped: 1,
      title: "From a file",
    });
  });
});

describe("a file that is not an app catalog", () => {
  it.each([
    ["not JSON", "{", NOT_JSON_TEXT],
    [
      "another kind's catalog",
      JSON.stringify({ kind: "videos", version: 1, videos: [] }),
      NOT_APP_CATALOG_TEXT,
    ],
    [
      "another kind's catalog with an apps list",
      crafterFile([crafterApp()], { kind: "videos" }),
      NOT_APP_CATALOG_TEXT,
    ],
    [
      "of another version",
      crafterFile([crafterApp()], { version: 2 }),
      WRONG_VERSION_TEXT,
    ],
    [
      "without an app to install",
      crafterFile([crafterApp({ source: {} })]),
      NO_APPS_TEXT,
    ],
    ["too large", " ".repeat(MAX_APP_CATALOG_BYTES + 1), TOO_LARGE_TEXT],
  ])("is refused when it is %s", (_, text, problem) => {
    expect(parseAppCatalog(text)).toStrictEqual({ problem });
  });

  it(`reads at most ${MAX_CATALOG_APPS} apps of one catalog`, () => {
    const many = Array.from({ length: MAX_CATALOG_APPS + 5 }, (_, index) =>
      crafterApp({ appId: `app-${index}` })
    );

    expect(
      appsOf(parseAppCatalog(crafterFile(many))) as unknown[]
    ).toHaveLength(MAX_CATALOG_APPS);
  });
});

describe("a catalog with no app to list", () => {
  it.each([
    ["the Catalog Crafter's file", crafterFile([])],
    ["a list as /packs/index.json has them", "[]"],
  ])("is refused as empty when it is %s with no apps", (_, text) => {
    expect(parseAppCatalog(text)).toStrictEqual({
      problem: EMPTY_CATALOG_TEXT,
    });
  });

  it.each([
    [
      "the Catalog Crafter's file",
      crafterFile([
        crafterApp({ source: {} }),
        crafterApp({ appId: "Not An Id" }),
        "not an app",
      ]),
    ],
    [
      "a list as /packs/index.json has them",
      JSON.stringify([
        { file: "/packs/paint.zip", id: "paint", name: "Paint", version: "1" },
        { autonomi: ADDRESS, name: "No id", version: "1" },
        "not an app",
      ]),
    ],
  ])(
    "is refused with what an app needs when it is %s with only apps that cannot be installed",
    (_, text) => {
      expect(parseAppCatalog(text)).toStrictEqual({ problem: NO_APPS_TEXT });
    }
  );

  it("says what an app needs in under 200 characters, all that the App Store's notices show of a reason", () => {
    expect(NO_APPS_TEXT.length).toBeLessThan(200);
  });
});

describe("the largest file read", () => {
  it("is the one given: a file over it is refused, and one over 4 MB is read under a larger one", () => {
    const file = crafterFile([crafterApp()]);
    const large = crafterFile([crafterApp()], {
      notes: " ".repeat(MAX_APP_CATALOG_BYTES),
    });

    expect(
      parseAppCatalog(file, "App catalog", Buffer.byteLength(file) - 1)
    ).toStrictEqual({ problem: TOO_LARGE_TEXT });
    expect(
      appsOf(parseAppCatalog(file, "App catalog", Buffer.byteLength(file)))
    ).toStrictEqual([expect.objectContaining({ id: "cool-app" })]);
    expect(parseAppCatalog(large)).toStrictEqual({ problem: TOO_LARGE_TEXT });
    expect(
      appsOf(parseAppCatalog(large, "App catalog", Number.MAX_SAFE_INTEGER))
    ).toStrictEqual([expect.objectContaining({ id: "cool-app" })]);
  });
});
