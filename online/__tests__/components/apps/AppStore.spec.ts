import {
  type CatalogEntry,
  changeDoneText,
  changeVersionText,
  DEFAULT_APP_ICON,
  describePermission,
  describePublisher,
  describeReason,
  describeStorageUsage,
  displayText,
  failureNotice,
  formatStorageSize,
  type ImportedCounts,
  importedEntries,
  initialGrants,
  type InstallChange,
  installChange,
  installedNotice,
  isListedPack,
  mergeCatalog,
  NOT_LISTED_NOTE,
  offeredCatalogText,
  packUrlFor,
  parseCatalog,
  parseCatalogEntry,
  permissionLines,
  safeIconPath,
  shortcutBaseName,
  shortcutBaseUrl,
  shortcutContents,
  shortcutText,
  withRequiredGrants,
} from "components/apps/AppStore/functions";
import {
  EMPTY_CATALOG_TEXT,
  NO_APPS_TEXT,
  NOT_APP_CATALOG_TEXT,
  NOT_JSON_TEXT,
  parseAppCatalog,
  TOO_LARGE_TEXT,
  WRONG_VERSION_TEXT,
} from "utils/apps/appCatalog";
import {
  FULL_TEXT,
  type ImportedCatalog,
  NO_ROOM_TEXT,
  originKey,
  TOO_LARGE_TO_KEEP_TEXT,
  TOO_MUCH_TEXT,
} from "utils/apps/importedCatalogs";
import {
  type AppManifest,
  isNewerVersion,
  PERMISSION_KEYS,
  type PermissionRequest,
  validateManifest,
} from "utils/apps/manifest";
import { OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import { publisherMismatchError } from "utils/apps/packStore";
import {
  base64UrlEncode,
  keyFingerprint,
  packSignatureError,
} from "utils/apps/signature";

const PUBLISHER_KEY = base64UrlEncode(new Uint8Array(32).fill(5));
const OTHER_PUBLISHER_KEY = base64UrlEncode(new Uint8Array(32).fill(6));

const ENTRY = {
  file: "space-cadet.zip",
  icon: "/System/Icons/pinball.webp",
  id: "space-cadet",
  name: "Space Cadet",
  permissions: [
    { key: "pointerLock", required: true },
    { key: "storage", quota: 1_000_000, reason: "Keeps high scores" },
    { hosts: ["irc.libera.chat"], key: "internet.hosts" },
  ],
  publisher: "Test Publisher",
  sha256: "A".repeat(64),
  size: 1_234_567,
  version: "1.0.0",
};

const manifestOf = (
  overrides: Partial<Record<string, unknown>> = {}
): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "space-cadet",
    name: "Space Cadet",
    permissions: ENTRY.permissions,
    publisher: "Test Publisher",
    sdk: 1,
    version: "1.0.0",
    ...overrides,
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const entryOf = (
  overrides: Partial<Record<string, unknown>> = {}
): CatalogEntry => {
  const entry = parseCatalogEntry({ ...ENTRY, ...overrides });

  if (!entry) throw new Error("entry did not validate");

  return entry;
};

const installedOf = (
  id: string,
  version: string,
  name = id
): Parameters<typeof mergeCatalog>[1][number] => ({
  grants: {},
  identity: id,
  manifest: manifestOf({ id, name, version }),
  version,
});

const importedOf = (
  title: string,
  entries: Partial<Record<string, unknown>>[]
): ImportedCatalog => {
  const parsed = parseAppCatalog(
    JSON.stringify(
      entries.map((entry) => ({ ...ENTRY, autonomi: "b".repeat(64), ...entry }))
    ),
    title
  );

  if ("problem" in parsed) throw new Error(parsed.problem);

  const origin = { path: `/Users/Public/Documents/Catalogs/${title}.json` };

  return {
    addedAt: 0,
    apps: parsed.apps,
    key: originKey(origin),
    origin,
    skipped: parsed.skipped,
    title: parsed.title,
  };
};

const counted = (counts: Partial<ImportedCounts>): ImportedCounts => ({
  hidden: 0,
  installed: 0,
  listed: 0,
  shadowed: 0,
  updates: 0,
  ...counts,
});

const listingOf = (
  entries: CatalogEntry[]
): [string, string | undefined, string][] =>
  entries.map(({ id, imported, version }) => [
    id,
    imported?.catalogTitle,
    version,
  ]);

const PREVIOUS_PERMISSIONS = [
  { key: "pointerLock" },
  { key: "storage", quota: 10 },
];
const NEXT_PERMISSIONS = [
  { key: "pointerLock" },
  { key: "storage", quota: 20 },
  { key: "audio" },
];

describe("describePermission", () => {
  it.each(PERMISSION_KEYS)("has a line for %s", (key) => {
    const line = describePermission({
      chains: [1],
      hosts: ["example.com"],
      key,
      types: [".tic"],
    });

    expect(line.length).toBeGreaterThan(5);
  });

  it.each([
    [
      {
        hosts: ["irc.libera.chat", "example.com:8443"],
        key: "internet.hosts",
      },
      "Internet: irc.libera.chat, example.com:8443",
    ],
    [{ key: "internet.any" }, "Internet: any server"],
    [{ key: "files" }, "Local files: files you open with it or save from it"],
    [
      { key: "files.folder" },
      "Local files: a folder you choose, read and write",
    ],
    [{ key: "files.types", types: [".tic", ".png"] }, "Opens .tic, .png files"],
    [
      { key: "storage" },
      "App data: keeps its settings and files on this computer (up to 50 MB)",
    ],
    [
      { key: "storage", quota: 200 * 1024 * 1024 },
      "App data: keeps its settings and files on this computer (up to 200 MB)",
    ],
    [
      { key: "storage", quota: 1_000_000 },
      "App data: keeps its settings and files on this computer (up to 977 KB)",
    ],
    [{ key: "fullscreen" }, "Full screen"],
    [{ key: "pointerLock" }, "Captures the mouse (games)"],
    [{ key: "gamepad" }, "Game controllers"],
    [{ key: "audio" }, "Sound: can play sound without you clicking first"],
    [{ key: "clipboard.write" }, "Clipboard: can put text on it"],
    [
      { key: "downloads" },
      "Downloads: can save files to your Downloads folder",
    ],
    [{ key: "links" }, "Can open web links (you see the address first)"],
    [{ key: "dialogs" }, "Shows messages and notices, and asks questions"],
    [{ key: "wallpaper" }, "Can change the wallpaper"],
    [{ key: "openApps" }, "Can open files in other apps"],
    [{ key: "background" }, "Keeps running when its window is closed"],
    [{ key: "threads" }, "Uses several processor threads"],
    [
      { key: "autonomi.read" },
      "Autonomi network: reads files you ask it to from the Autonomi network",
    ],
    [
      { key: "autonomi.upload" },
      "Autonomi uploads: uploads files to the Autonomi network; you confirm each payment in the OS",
    ],
    [{ key: "wallet.read" }, "Wallet: can look up public blockchain data"],
    [{ key: "wallet.address" }, "Wallet: can see your wallet address"],
    [
      { chains: [1], key: "wallet.sign" },
      "Wallet: can ask you to sign messages",
    ],
    [
      { chains: [1], key: "wallet.transact" },
      "Wallet: can ask you to approve transactions",
    ],
  ] as [PermissionRequest, string][])(
    "words %o as expected",
    (permission, line) => {
      expect(describePermission(permission)).toBe(line);
    }
  );

  it("names the limit in force for an installed app's storage, and only there", () => {
    const limit = 300 * 1024 * 1024;

    expect(
      describePermission({ key: "storage", quota: 1_000_000 }, limit)
    ).toBe(
      "App data: keeps its settings and files on this computer (up to 300 MB)"
    );
    expect(describePermission({ key: "fullscreen" }, limit)).toBe(
      "Full screen"
    );
  });

  it("prefixes the manifest reason and strips control characters from it", () => {
    expect(describeReason({ key: "storage", reason: "Keeps‮ scores" })).toBe(
      "The app says: Keeps scores"
    );
    expect(describeReason({ key: "storage" })).toBeUndefined();
    expect(describeReason({ key: "storage", reason: "  " })).toBeUndefined();
  });
});

describe("storage sizes", () => {
  it.each([
    [0, "0 bytes"],
    [1, "1 byte"],
    [512, "512 bytes"],
    [1024, "1 KB"],
    [1536, "1.5 KB"],
    [1_000_000, "977 KB"],
    [1.25 * 1024 * 1024, "1.3 MB"],
    [50 * 1024 * 1024, "50 MB"],
    [1024 * 1024 * 1024, "1 GB"],
    [-5, "0 bytes"],
    [Number.NaN, "0 bytes"],
  ])("formatStorageSize(%p) -> %p", (bytes, text) => {
    expect(formatStorageSize(bytes)).toBe(text);
  });

  it("says what an app keeps against its one limit", () => {
    expect(describeStorageUsage(0, 50 * 1024 * 1024)).toBe(
      "Using 0 bytes of 50 MB"
    );
    expect(describeStorageUsage(12.5 * 1024 * 1024, 50 * 1024 * 1024)).toBe(
      "Using 12.5 MB of 50 MB"
    );
    expect(describeStorageUsage(2048, 1024 * 1024 * 1024, false)).toBe(
      "Using more than 2 KB of 1 GB"
    );
  });
});

describe("displayText", () => {
  it("removes control and format characters and trims", () => {
    expect(displayText(" a\u0000b​c\r\n ")).toBe("abc");
    expect(displayText(42)).toBe("");
    expect(displayText("x".repeat(200), 10)).toBe("x".repeat(10));
  });
});

describe("permissionLines", () => {
  it("lists every permission with its wording, reason and required flag", () => {
    const lines = permissionLines(manifestOf());

    expect(lines.map(({ key }) => key)).toStrictEqual([
      "pointerLock",
      "storage",
      "internet.hosts",
    ]);
    expect(lines.map(({ required }) => required)).toStrictEqual([
      true,
      false,
      false,
    ]);
    expect(lines[1].reason).toBe("The app says: Keeps high scores");
    expect(lines.every(({ isNew }) => !isNew)).toBe(true);
  });

  it("marks lines that are new or grown since the installed manifest", () => {
    const lines = permissionLines(
      manifestOf({ permissions: NEXT_PERMISSIONS }),
      manifestOf({ permissions: PREVIOUS_PERMISSIONS })
    );

    expect(lines.map(({ isNew, key }) => [key, isNew])).toStrictEqual([
      ["pointerLock", false],
      ["storage", true],
      ["audio", true],
    ]);
  });
});

describe("initialGrants and withRequiredGrants", () => {
  it("switches everything on for a first install", () => {
    expect(initialGrants(manifestOf())).toStrictEqual({
      "internet.hosts": true,
      pointerLock: true,
      storage: true,
    });
  });

  it("carries over earlier choices for unchanged lines and switches new ones on", () => {
    expect(
      initialGrants(manifestOf({ permissions: NEXT_PERMISSIONS }), {
        grants: { pointerLock: false, storage: false },
        identity: "space-cadet",
        manifest: manifestOf({ permissions: PREVIOUS_PERMISSIONS }),
        version: "0.9",
      })
    ).toStrictEqual({ audio: true, pointerLock: false, storage: true });
  });

  it("forces required permissions on", () => {
    expect(
      withRequiredGrants(manifestOf(), {
        "internet.hosts": false,
        pointerLock: false,
        storage: false,
      })
    ).toStrictEqual({
      "internet.hosts": false,
      pointerLock: true,
      storage: false,
    });
  });
});

describe("catalog parsing", () => {
  it("accepts a well-formed entry and normalises it", () => {
    const entry = entryOf();

    expect(entry).toMatchObject({
      icon: "/System/Icons/pinball.webp",
      id: "space-cadet",
      packUrl: "/packs/space-cadet.zip",
      publisher: "Test Publisher",
      sha256: "a".repeat(64),
    });
    expect(entry.manifest.permissions).toHaveLength(3);
  });

  it("accepts the pack file as a path under /packs/ too", () => {
    expect(entryOf({ file: "/packs/space-cadet.zip" }).packUrl).toBe(
      "/packs/space-cadet.zip"
    );
  });

  it("keeps the publisher key the catalog lists, and works without one", () => {
    expect(entryOf({ publicKey: PUBLISHER_KEY }).publicKey).toBe(PUBLISHER_KEY);
    expect(entryOf()).not.toHaveProperty("publicKey");
  });

  it.each([
    ["a key that is not text", 7],
    ["a short key", PUBLISHER_KEY.slice(1)],
    ["a padded key", `${PUBLISHER_KEY}=`],
  ])("drops an entry listing %s", (_label, publicKey) => {
    expect(parseCatalogEntry({ ...ENTRY, publicKey })).toBeUndefined();
  });

  it.each([
    ["pack file escaping the folder", { ...ENTRY, file: "../index.html" }],
    ["pack file outside /packs/", { ...ENTRY, file: "/other/x.zip" }],
    ["pack file with a query", { ...ENTRY, file: "x.zip?x=1" }],
    ["pack file as a URL", { ...ENTRY, file: "https://evil/x.zip" }],
    ["short hash", { ...ENTRY, sha256: "abc" }],
    ["negative size", { ...ENTRY, size: -1 }],
    ["fractional size", { ...ENTRY, size: 1.5 }],
    [
      "unknown permission",
      { ...ENTRY, permissions: [{ key: "allow-same-origin" }] },
    ],
    [
      "wildcard host",
      {
        ...ENTRY,
        permissions: [{ hosts: ["*.example.com"], key: "internet.hosts" }],
      },
    ],
    ["id with ..", { ...ENTRY, id: "../etc" }],
    ["reserved name", { ...ENTRY, name: "App Store" }],
    ["not an object", "space-cadet"],
  ])("drops an entry with %s", (_label, value) => {
    expect(parseCatalogEntry(value)).toBeUndefined();
  });

  it.each([
    ["/System/Icons/../../x.webp", undefined],
    ["https://evil/x.webp", undefined],
    ["/Users/Public/x.webp", undefined],
    ["/packs/icons/x.svg", "/packs/icons/x.svg"],
    [7, undefined],
  ])("keeps the icon %p only when it is safe", (icon, expected) => {
    expect(entryOf({ icon }).icon).toBe(expected);
  });

  it("parses a whole catalog, dropping bad entries and repeated ids", () => {
    const catalog = parseCatalog([
      ENTRY,
      { ...ENTRY, version: "2.0.0" },
      { ...ENTRY, id: "classicube", name: "ClassiCube" },
      { ...ENTRY, id: "bad", sha256: "nope" },
      "junk",
    ]);

    expect(catalog.map(({ id, version }) => `${id}@${version}`)).toStrictEqual([
      "space-cadet@1.0.0",
      "classicube@1.0.0",
    ]);
    expect(parseCatalog({ not: "an array" })).toStrictEqual([]);
    expect(parseCatalog(undefined)).toStrictEqual([]);
  });

  it.each([
    ["a.zip", "/packs/a.zip"],
    ["/packs/a-b_c.1.zip", "/packs/a-b_c.1.zip"],
    ["a.tar", undefined],
    ["/a.zip", undefined],
    ["a/b.zip", undefined],
    ["..zip", undefined],
    [".zip", undefined],
    [undefined, undefined],
  ])("turns the pack file %p into %p", (file, expected) => {
    expect(packUrlFor(file)).toBe(expected);
  });

  it.each([
    ["/System/Icons/pinball.webp", "/System/Icons/pinball.webp"],
    ["/packs/icons/x.png", "/packs/icons/x.png"],
    ["/System/Icons/x.html", undefined],
    ["/System/Icons//x.webp", undefined],
    ["/System/Icons/./x.webp", undefined],
    ["/System/Icons/x.webp\n[Other]", undefined],
    ["/System/Icons/x;y.webp", undefined],
    ["//evil/x.webp", undefined],
    ["", undefined],
  ])("accepts the icon path %p as %p", (icon, expected) => {
    expect(safeIconPath(icon)).toBe(expected);
  });
});

describe("mergeCatalog", () => {
  it("marks catalog entries as install, installed or update", () => {
    const rows = mergeCatalog(
      [
        entryOf(),
        entryOf({ id: "classicube", name: "ClassiCube", version: "1.3.7" }),
        entryOf({ id: "paint", name: "Paint" }),
      ],
      [
        installedOf("space-cadet", "1.0.0", "Space Cadet"),
        installedOf("classicube", "1.3.6", "ClassiCube"),
      ]
    );

    expect(rows.map(({ id, state }) => [id, state])).toStrictEqual([
      ["classicube", "update"],
      ["paint", "install"],
      ["space-cadet", "installed"],
    ]);
    expect([rows[0].version, rows[0].installed?.version]).toStrictEqual([
      "1.3.7",
      "1.3.6",
    ]);
    expect(rows[1].installed).toBeUndefined();
    expect(rows[2]).toMatchObject({
      icon: "/System/Icons/pinball.webp",
      size: ENTRY.size,
    });
  });

  it("offers no version older than the one installed as an update, nor the same one written otherwise", () => {
    const rows = mergeCatalog(
      [
        entryOf({ id: "autotube", name: "AutoTube", version: "1.0.3" }),
        entryOf({ id: "flash", name: "Flash Player", version: "1.2" }),
        entryOf({ version: "1.0.0" }),
      ],
      [
        installedOf("autotube", "1.0.4", "AutoTube"),
        installedOf("flash", "1.2.0", "Flash Player"),
        installedOf("space-cadet", "0.9.0", "Space Cadet"),
      ]
    );

    expect(rows.map(({ id, state }) => [id, state])).toStrictEqual([
      ["autotube", "installed"],
      ["flash", "installed"],
      ["space-cadet", "update"],
    ]);
  });

  it("lists installed apps the catalog no longer has, with the default icon", () => {
    const rows = mergeCatalog([], [installedOf("old-app", "3.0", "Old App")]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      icon: DEFAULT_APP_ICON,
      id: "old-app",
      name: "Old App",
      publisher: "Test Publisher",
      state: "installed",
      version: "3.0",
    });
    expect(rows[0].catalog).toBeUndefined();
  });

  it("sorts by name ignoring case", () => {
    const rows = mergeCatalog(
      [
        entryOf({ id: "bb", name: "bravo" }),
        entryOf({ id: "aa", name: "Alpha" }),
        entryOf({ id: "cc", name: "Charlie" }),
      ],
      []
    );

    expect(rows.map(({ name }) => name)).toStrictEqual([
      "Alpha",
      "bravo",
      "Charlie",
    ]);
  });
});

describe("what a pack does to the app installed", () => {
  it.each([
    ["1.0.3", "1.0.4", false, "update"],
    ["1.0.4", "1.0.3", false, "older"],
    ["1.0.4", "1.0.4", false, "reinstall"],
    ["1.2.0", "1.2", false, "reinstall"],
    ["1.0.0", "1.0.0", true, "update"],
    ["1.0.4", "1.0.3", true, "older"],
    ["1.0.0-beta", "1.0.0", false, "update"],
    ["beta", "beta", false, "reinstall"],
  ] as const)(
    "installed %s, the pack %s, the owner's release %p: %s",
    (installed, version, ownerRelease, change) => {
      expect(installChange(installed, version, ownerRelease)).toBe(change);
    }
  );

  it("says each on the install screen's version line", () => {
    expect([
      changeVersionText("update", "1.0.3", "1.0.4"),
      changeVersionText("reinstall", "1.0.4", "1.0.4"),
      changeVersionText("older", "1.0.4", "1.0.3"),
    ]).toStrictEqual([
      "Update 1.0.3 to 1.0.4",
      "Reinstall version 1.0.4",
      "Older version: 1.0.3 replaces 1.0.4",
    ]);
  });

  it("says each in the notice once the pack is stored, and nothing after a first install", () => {
    expect([
      installedNotice("AutoMusic", "1.0.4", "update", true),
      installedNotice("AutoMusic", "1.0.4", "reinstall", true),
      installedNotice("AutoMusic", "1.0.3", "older", true),
      installedNotice("AutoMusic", "1.0.3", undefined, true),
    ]).toStrictEqual([
      "AutoMusic was updated to 1.0.4.",
      "AutoMusic was reinstalled.",
      "AutoMusic was changed to the older version 1.0.3.",
      undefined,
    ]);
  });

  it("says what was done when no Start Menu entry could be added", () => {
    expect([
      installedNotice("AutoMusic", "1.0.3", undefined, false),
      installedNotice("AutoMusic", "1.0.4", "update", false),
      installedNotice("AutoMusic", "1.0.4", "reinstall", false),
      installedNotice("AutoMusic", "1.0.3", "older", false),
    ]).toStrictEqual([
      "AutoMusic is installed, but no Start Menu entry could be added.",
      "AutoMusic is updated, but no Start Menu entry could be added.",
      "AutoMusic is reinstalled, but no Start Menu entry could be added.",
      "AutoMusic is changed to the older version 1.0.3, but no Start Menu entry could be added.",
    ]);
  });

  it("says what could not be done in the words of the change", () => {
    const changes: InstallChange[] = ["update", "reinstall", "older"];

    expect(
      changes.map(
        (change) => `AutoMusic could not be ${changeDoneText(change, "1.0.3")}`
      )
    ).toStrictEqual([
      "AutoMusic could not be updated",
      "AutoMusic could not be reinstalled",
      "AutoMusic could not be changed to the older version 1.0.3",
    ]);
  });
});

describe("isNewerVersion", () => {
  it.each([
    ["1.0.12345678901", "1.0.9999999999"],
    ["10", "9"],
    ["1.2.10", "1.2.9"],
    ["2", "1.99.99"],
    ["1.2.1", "1.2"],
    ["1.010", "1.9"],
    ["1.9007199254740993", "1.9007199254740992"],
    ["2.0.100000000000000000001", "2.0.100000000000000000000"],
  ])("takes %s as newer than %s", (version, than) => {
    expect(isNewerVersion(version, than)).toBe(true);
  });

  it.each([
    ["1.0.9999999999", "1.0.12345678901"],
    ["9", "10"],
    ["1.9007199254740992", "1.9007199254740993"],
    ["1.2", "1.2.1"],
    ["1.2.0", "1.2.0"],
    ["1.02", "1.2"],
    ["1.2", "1.02"],
    ["1.2.0", "1.2"],
    ["1.2", "1.2.0"],
    ["2.0.0-beta", "1.0.0"],
    ["2.0.0", "1.0.0-beta"],
    ["2.0+build", "1.0"],
    ["v2", "1"],
    ["", "1"],
  ])("does not take %s as newer than %s", (version, than) => {
    expect(isNewerVersion(version, than)).toBe(false);
  });
});

describe("importedEntries", () => {
  const installed = [
    {
      ...installedOf("space-cadet", "1.0.0", "Space Cadet"),
      publisherKey: PUBLISHER_KEY,
    },
  ];

  it("offers an update of an installed app from an entry naming the key it is pinned to and a newer version", () => {
    const catalog = importedOf("Updates", [
      { publicKey: PUBLISHER_KEY, version: "1.1.0" },
    ]);
    const { counts, entries } = importedEntries(
      [catalog],
      () => false,
      installed
    );

    expect(entries).toStrictEqual([
      expect.objectContaining({
        autonomi: "b".repeat(64),
        id: "space-cadet",
        imported: { catalog: catalog.key, catalogTitle: "Updates" },
        publicKey: PUBLISHER_KEY,
        shipped: false,
        version: "1.1.0",
      }),
    ]);
    expect(counts).toStrictEqual({ [catalog.key]: counted({ updates: 1 }) });
  });

  it.each([
    ["another key", { publicKey: OTHER_PUBLISHER_KEY, version: "1.1.0" }],
    ["no key", { version: "1.1.0" }],
    ["an older version", { publicKey: PUBLISHER_KEY, version: "0.9.0" }],
    ["the same version", { publicKey: PUBLISHER_KEY, version: "1.0.0" }],
    [
      "the same version, written longer",
      { publicKey: PUBLISHER_KEY, version: "1.0.0.0" },
    ],
    [
      "a version it cannot order",
      { publicKey: PUBLISHER_KEY, version: "2.0.0-beta" },
    ],
  ])(
    "offers no update of an installed app from an entry with %s, and counts it as installed",
    (_, fields) => {
      const catalog = importedOf("Other", [fields]);

      expect(importedEntries([catalog], () => false, installed)).toStrictEqual({
        counts: { [catalog.key]: counted({ installed: 1 }) },
        entries: [],
      });
    }
  );

  it("offers no update when neither the entry nor the installed app names a key", () => {
    const catalog = importedOf("Unsigned", [{ version: "1.1.0" }]);

    expect(
      importedEntries([catalog], () => false, [
        installedOf("space-cadet", "1.0.0", "Space Cadet"),
      ])
    ).toStrictEqual({
      counts: { [catalog.key]: counted({ installed: 1 }) },
      entries: [],
    });
  });

  it("lists an app that is not installed from the first catalog that lists it, and counts it shadowed in a later one", () => {
    const first = importedOf("First", [{ id: "paint", name: "Paint" }]);
    const later = importedOf("Later", [
      { id: "paint", name: "Paint", version: "2.0.0" },
    ]);
    const { counts, entries } = importedEntries(
      [first, later],
      () => false,
      installed
    );

    expect(listingOf(entries)).toStrictEqual([["paint", "First", "1.0.0"]]);
    expect(counts).toStrictEqual({
      [first.key]: counted({ listed: 1 }),
      [later.key]: counted({ shadowed: 1 }),
    });
  });

  it("offers a later catalog's update of an installed app that the first lists with none, as a newer copy of the same catalog has it", () => {
    const older = importedOf("Older copy", [
      { publicKey: PUBLISHER_KEY, version: "1.0.0" },
    ]);
    const newer = importedOf("Newer copy", [
      { publicKey: PUBLISHER_KEY, version: "1.1.0" },
    ]);
    const { counts, entries } = importedEntries(
      [older, newer],
      () => false,
      installed
    );

    expect(listingOf(entries)).toStrictEqual([
      ["space-cadet", "Newer copy", "1.1.0"],
    ]);
    expect(counts).toStrictEqual({
      [newer.key]: counted({ updates: 1 }),
      [older.key]: counted({ installed: 1 }),
    });
  });

  it("offers the update of the first catalog that has one, and counts a later one's shadowed", () => {
    const first = importedOf("First", [
      { publicKey: PUBLISHER_KEY, version: "1.1.0" },
    ]);
    const later = importedOf("Later", [
      { publicKey: PUBLISHER_KEY, version: "1.2.0" },
    ]);
    const { counts, entries } = importedEntries(
      [first, later],
      () => false,
      installed
    );

    expect(listingOf(entries)).toStrictEqual([
      ["space-cadet", "First", "1.1.0"],
    ]);
    expect(counts).toStrictEqual({
      [first.key]: counted({ updates: 1 }),
      [later.key]: counted({ shadowed: 1 }),
    });
  });

  it("hides the apps whose ids are taken, installed or not, and counts them", () => {
    const catalog = importedOf("Taken", [
      { id: "paint", name: "Paint" },
      { publicKey: PUBLISHER_KEY, version: "1.1.0" },
      { id: "free-app", name: "Free App" },
    ]);
    const { counts, entries } = importedEntries(
      [catalog],
      (id) => id === "paint" || id === "space-cadet",
      installed
    );

    expect(listingOf(entries)).toStrictEqual([["free-app", "Taken", "1.0.0"]]);
    expect(counts).toStrictEqual({
      [catalog.key]: counted({ hidden: 2, listed: 1 }),
    });
  });
});

describe("offeredCatalogText", () => {
  it("asks to add a catalog not kept yet, and to update one kept from the same file", () => {
    const offer = {
      counts: counted({ listed: 2 }),
      kept: 2,
      skipped: 0,
      title: "Jane's apps",
    };

    expect(offeredCatalogText({ ...offer, replaces: false })).toBe(
      "Add the app catalog “Jane's apps”? It lists 2 apps. Of those, 2 apps would be listed under Imported apps."
    );
    expect(offeredCatalogText({ ...offer, replaces: true })).toBe(
      "Update the app catalog “Jane's apps”? It lists 2 apps. Of those, 2 apps would be listed under Imported apps."
    );
  });

  it("says how many apps its file listed that are left out", () => {
    expect(
      offeredCatalogText({
        counts: counted({ listed: 1 }),
        kept: 1,
        replaces: false,
        skipped: 3,
        title: "Jane's apps",
      })
    ).toBe(
      "Add the app catalog “Jane's apps”? It lists 1 app (3 more left out). Of those, 1 app would be listed under Imported apps."
    );
  });

  it("says its apps are listed once the OS has read its own list and the installed apps, before it has", () => {
    expect(
      offeredCatalogText({
        kept: 2,
        replaces: false,
        skipped: 0,
        title: "Jane's apps",
      })
    ).toBe(
      "Add the app catalog “Jane's apps”? It lists 2 apps. Its apps are listed once the OS has read its own list of apps and the apps installed."
    );
  });

  it.each([
    [
      "in one part",
      counted({ installed: 1 }),
      1,
      "It lists 1 app. Of those, 1 is installed already.",
    ],
    [
      "in two parts",
      counted({ hidden: 2, installed: 2 }),
      4,
      "It lists 4 apps. Of those, 2 are installed already and 2 are hidden (the OS lists them itself).",
    ],
    [
      "in three parts, each of one app",
      counted({ hidden: 1, shadowed: 1, updates: 1 }),
      3,
      "It lists 3 apps. Of those, 1 would update an installed app, 1 is hidden (the OS lists it itself) and 1 is listed by a catalog added before.",
    ],
    [
      "in every part",
      counted({ hidden: 1, installed: 1, listed: 3, shadowed: 2, updates: 2 }),
      9,
      "It lists 9 apps. Of those, 3 apps would be listed under Imported apps, 2 would update installed apps, 1 is installed already, 1 is hidden (the OS lists it itself) and 2 are listed by a catalog added before.",
    ],
  ])("says how its apps would be listed %s", (_, counts, kept, listing) => {
    expect(
      offeredCatalogText({
        counts,
        kept,
        replaces: false,
        skipped: 0,
        title: "Jane's apps",
      })
    ).toBe(`Add the app catalog “Jane's apps”? ${listing}`);
  });

  it("names the catalog by its title, without control or format characters and cut to 80, or as App catalog", () => {
    const offer = {
      counts: counted({ listed: 1 }),
      kept: 1,
      replaces: false,
      skipped: 0,
    };

    expect(
      offeredCatalogText({ ...offer, title: "Jane\u202E's apps\u0007" })
    ).toContain("“Jane's apps”");
    expect(offeredCatalogText({ ...offer, title: "x".repeat(200) })).toContain(
      `“${"x".repeat(80)}”`
    );
    expect(offeredCatalogText({ ...offer, title: " \u0007 " })).toContain(
      "“App catalog”"
    );
  });
});

describe("shortcuts", () => {
  it.each([
    ["Space Cadet", "Space Cadet"],
    ["  ../Terminal;rm\u0000=[x]  ", "Terminalrmx"],
    ["...hidden", "hidden"],
    ["Rock & Roll (demo) v1.2+", "Rock & Roll (demo) v1.2+"],
    ["x".repeat(100), "x".repeat(48)],
  ])("keeps only safe characters in %p", (text, expected) => {
    expect(shortcutText(text)).toBe(expected);
  });

  it("falls back to the id and then to a fixed name", () => {
    expect(shortcutBaseName("", "my-app")).toBe("my-app");
    expect(shortcutBaseName("////", "")).toBe("App");
  });

  it("writes the format of the bundled .url files", () => {
    expect(
      shortcutContents({
        comment: "by Test Publisher",
        icon: "/System/Icons/pinball.webp",
        pid: "app-space-cadet",
      })
    ).toBe(
      "[InternetShortcut]\nBaseURL=app-space-cadet\nComment=by Test Publisher\nIconFile=/System/Icons/pinball.webp\n"
    );
    expect(shortcutContents({ pid: "app-x" })).toBe(
      "[InternetShortcut]\nBaseURL=app-x\n"
    );
    expect(shortcutContents({ comment: "a\nURL=/evil;#", pid: "app-x" })).toBe(
      "[InternetShortcut]\nBaseURL=app-x\nComment=a URLevil\n"
    );
  });

  it.each([
    ["a space in the process id", { pid: "app x" }],
    ["the process delimiter", { pid: "app-x__1" }],
    ["an empty process id", { pid: "" }],
    [
      "an icon outside the icon folders",
      { icon: "/Users/Public/x.webp", pid: "app-x" },
    ],
  ])("refuses %s", (_label, fields) => {
    expect(() => shortcutContents(fields)).toThrow(
      "Shortcut fields are not safe to write"
    );
  });

  it.each([
    [
      "[InternetShortcut]\nBaseURL=app-space-cadet\nComment=x\n",
      "app-space-cadet",
    ],
    ["[InternetShortcut]\r\nBaseURL=Paint\r\n", "Paint"],
    ["Comment=BaseURL=app-x", undefined],
    ["", undefined],
  ])("reads the process id back from %p", (contents, expected) => {
    expect(shortcutBaseUrl(contents)).toBe(expected);
  });
});

describe("describePublisher", () => {
  const fingerprint = keyFingerprint(PUBLISHER_KEY);

  it("shows the publisher name and the key's whole fingerprint", () => {
    expect(describePublisher("Test Publisher", PUBLISHER_KEY)).toStrictEqual({
      fingerprint,
      key: PUBLISHER_KEY,
      official: false,
      signer: `Test Publisher · key ${fingerprint}`,
      text: `Test Publisher · key ${fingerprint}`,
    });
    expect(fingerprint).toMatch(/^[\da-f]{4}( [\da-f]{4}){3}$/);
  });

  it("puts Official before the name and the fingerprint for an official key", () => {
    expect(
      describePublisher("Anyone", PUBLISHER_KEY, [PUBLISHER_KEY])
    ).toStrictEqual({
      fingerprint,
      key: PUBLISHER_KEY,
      official: true,
      signer: `Anyone · key ${fingerprint}`,
      text: `Official · Anyone · key ${fingerprint}`,
    });
    expect(
      describePublisher("Autonomi OS", OTHER_PUBLISHER_KEY, [PUBLISHER_KEY])
    ).toMatchObject({
      official: false,
      text: `Autonomi OS · key ${keyFingerprint(OTHER_PUBLISHER_KEY)}`,
    });
  });

  it("labels Official by default only a key the owner listed, whatever the name", () => {
    const [ownerKey] = OFFICIAL_PACK_KEYS;

    expect(describePublisher("Anyone", ownerKey).official).toBe(true);
    expect(describePublisher("Autonomi OS", PUBLISHER_KEY).official).toBe(
      false
    );
  });

  it("says so when no key is known, and cleans the name", () => {
    expect(
      describePublisher(`Old${String.fromCodePoint(0x20_2e)} Publisher`)
    ).toStrictEqual({
      official: false,
      signer: "Old Publisher · key unknown",
      text: "Old Publisher · key unknown",
    });
    expect(describePublisher("", "not a key")).toStrictEqual({
      official: false,
      signer: "Unknown publisher · key unknown",
      text: "Unknown publisher · key unknown",
    });
  });
});

describe("isListedPack", () => {
  const catalog = [
    { id: "space-cadet", publicKey: PUBLISHER_KEY },
    { id: "legacy-app", publicKey: undefined },
  ];

  it("vouches for a pack whose id the app list names with its key", () => {
    expect(
      isListedPack(catalog, {
        id: "space-cadet",
        publisherKey: PUBLISHER_KEY,
      })
    ).toBe(true);
  });

  it.each([
    ["another id", { id: "star-chart", publisherKey: PUBLISHER_KEY }],
    [
      "a listed id under another key",
      { id: "space-cadet", publisherKey: OTHER_PUBLISHER_KEY },
    ],
    [
      "a listed id without a key",
      { id: "legacy-app", publisherKey: PUBLISHER_KEY },
    ],
  ])("does not vouch for %s", (_label, pack) => {
    expect(isListedPack(catalog, pack)).toBe(false);
  });

  it("says plainly what to do about a pack it does not vouch for", () => {
    expect(NOT_LISTED_NOTE).toBe(
      "Not in your app list: check the publisher key before installing"
    );
  });
});

describe("failureNotice", () => {
  it("shows a different publisher as a sentence of its own", () => {
    expect(
      failureNotice(
        "Space Cadet could not be installed",
        publisherMismatchError("Space Cadet")
      )
    ).toBe("Space Cadet is already installed from a different publisher.");
  });

  it("shows a signature refusal after what failed", () => {
    expect(
      failureNotice(
        "Space Cadet could not be installed",
        packSignatureError('"index.html" was changed after the pack was signed')
      )
    ).toBe(
      'Space Cadet could not be installed: "index.html" was changed after the pack was signed'
    );
  });

  it("falls back to a fixed text for anything that is not an Error", () => {
    expect(failureNotice("Paint could not be installed", "boom")).toBe(
      "Paint could not be installed: unknown error"
    );
  });

  it.each([
    ["EMPTY_CATALOG_TEXT", EMPTY_CATALOG_TEXT],
    ["FULL_TEXT", FULL_TEXT],
    ["NO_APPS_TEXT", NO_APPS_TEXT],
    ["NO_ROOM_TEXT", NO_ROOM_TEXT],
    ["NOT_APP_CATALOG_TEXT", NOT_APP_CATALOG_TEXT],
    ["NOT_JSON_TEXT", NOT_JSON_TEXT],
    ["TOO_LARGE_TEXT", TOO_LARGE_TEXT],
    ["TOO_LARGE_TO_KEEP_TEXT", TOO_LARGE_TO_KEEP_TEXT],
    ["TOO_MUCH_TEXT", TOO_MUCH_TEXT],
    ["WRONG_VERSION_TEXT", WRONG_VERSION_TEXT],
  ])("keeps whole the reason a catalog is refused for: %s", (_, reason) => {
    expect(
      failureNotice("The app catalog could not be added", new Error(reason))
    ).toBe(`The app catalog could not be added: ${reason}`);
  });
});
