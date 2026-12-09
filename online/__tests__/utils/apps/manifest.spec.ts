import { grantsFor } from "components/system/Apps/SandboxedApp/functions";
import {
  type AppManifest,
  carryOverGrants,
  DEFAULT_STORAGE_QUOTA,
  defaultGrants,
  isGranted,
  isPackPath,
  MAX_STORAGE_QUOTA,
  newPermissions,
  normalizeHost,
  storageQuota,
  validateManifest,
} from "utils/apps/manifest";
import { buildCsp, frameAttributes, grantedHosts } from "utils/apps/policy";
import { loadSettings, resetSettings } from "utils/settings";

const GOOD = {
  entry: "index.html",
  id: "space-cadet",
  name: "Space Cadet",
  permissions: [
    { key: "pointerLock" },
    { key: "storage", quota: 1_000_000 },
    { hosts: ["irc.libera.chat", "Example.COM:8443"], key: "internet.hosts" },
  ],
  publisher: "Test Publisher",
  sdk: 1,
  version: "1.0.0",
};

const manifestOf = (value: unknown): AppManifest => {
  const result = validateManifest(value);

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const withStorage = (permission: Record<string, unknown>): unknown => ({
  ...GOOD,
  permissions: [{ key: "storage", ...permission }],
});

const grown = (before?: number, after?: number): boolean =>
  newPermissions(
    manifestOf(withStorage(before === undefined ? {} : { quota: before })),
    manifestOf(withStorage(after === undefined ? {} : { quota: after }))
  ).length > 0;

describe("validateManifest", () => {
  it("accepts a well-formed manifest and normalises hosts", () => {
    const manifest = manifestOf(GOOD);

    expect(manifest.id).toBe("space-cadet");
    expect(
      manifest.permissions.find(({ key }) => key === "internet.hosts")?.hosts
    ).toStrictEqual(["irc.libera.chat", "example.com:8443"]);
  });

  it.each([
    ["id with a slash", { ...GOOD, id: "notes/ https://evil.example" }],
    ["id with the process delimiter", { ...GOOD, id: "a__b" }],
    ["id with ..", { ...GOOD, id: "..evil" }],
    ["reserved name", { ...GOOD, name: "Settings" }],
    ["reserved name in capitals", { ...GOOD, name: "AUTONOMI OS" }],
    ["reserved name spaced out", { ...GOOD, name: "W a l l e t" }],
    ["reserved name with punctuation", { ...GOOD, name: "App-Store!" }],
    ["reserved name in full-width letters", { ...GOOD, name: "Ｗａｌｌｅｔ" }],
    ["name with a newline", { ...GOOD, name: "Paint\nURL=evil" }],
    ["name with a right-to-left override", { ...GOOD, name: "Paint\u202Eexe" }],
    ["name with a zero-width space", { ...GOOD, name: "Wal\u200Blet" }],
    ["name with a bidi isolate", { ...GOOD, name: "\u2066Settings\u2069" }],
    ["name with a control character", { ...GOOD, name: "Paint\u0007" }],
    ["publisher on two lines", { ...GOOD, publisher: "Tests\nOfficial" }],
    ["publisher with a bidi override", { ...GOOD, publisher: "\u202EOS" }],
    ["absolute entry", { ...GOOD, entry: "/index.html" }],
    ["entry escaping the pack", { ...GOOD, entry: "../index.html" }],
    [
      "unknown permission",
      { ...GOOD, permissions: [{ key: "allow-same-origin" }] },
    ],
    [
      "wildcard host",
      {
        ...GOOD,
        permissions: [{ hosts: ["*.example.com"], key: "internet.hosts" }],
      },
    ],
    [
      "host with a path",
      {
        ...GOOD,
        permissions: [{ hosts: ["example.com/x"], key: "internet.hosts" }],
      },
    ],
    [
      "host with CSP keywords",
      {
        ...GOOD,
        permissions: [
          { hosts: ["a.com 'unsafe-eval' *"], key: "internet.hosts" },
        ],
      },
    ],
    [
      "host with user info",
      {
        ...GOOD,
        permissions: [{ hosts: ["user@example.com"], key: "internet.hosts" }],
      },
    ],
    [
      "duplicate permission",
      { ...GOOD, permissions: [{ key: "storage" }, { key: "storage" }] },
    ],
    [
      "wallet.sign without chains",
      { ...GOOD, permissions: [{ key: "wallet.sign" }] },
    ],
    ["wrong sdk", { ...GOOD, sdk: 2 }],
    ["not an object", "manifest"],
  ])("rejects %s", (_label, value) => {
    expect(validateManifest(value).ok).toBe(false);
  });

  it("drops unknown fields", () => {
    const manifest = manifestOf({ ...GOOD, extra: true, permissions: [] });

    expect("extra" in manifest).toBe(false);
  });

  it("accepts the Autonomi network permissions with their reasons, off until granted", () => {
    const manifest = manifestOf({
      ...GOOD,
      permissions: [
        { key: "autonomi.read", reason: "Plays videos from Autonomi." },
        { key: "autonomi.upload", reason: "Shares your videos." },
      ],
    });

    expect(manifest.permissions).toStrictEqual([
      { key: "autonomi.read", reason: "Plays videos from Autonomi." },
      { key: "autonomi.upload", reason: "Shares your videos." },
    ]);
    expect(isGranted(manifest, {}, "autonomi.read")).toBe(false);
    expect(
      isGranted(manifest, { "autonomi.upload": true }, "autonomi.upload")
    ).toBe(true);
    expect(
      isGranted(manifestOf(GOOD), { "autonomi.read": true }, "autonomi.read")
    ).toBe(false);
  });

  it("takes a folder the picker suggests for files.folder, never a grant", () => {
    const manifest = manifestOf({
      ...GOOD,
      permissions: [
        {
          key: "files.folder",
          reason: "Your videos.",
          suggested: "/Users/Public/Videos",
        },
      ],
    });

    expect(manifest.permissions).toStrictEqual([
      {
        key: "files.folder",
        reason: "Your videos.",
        suggested: "/Users/Public/Videos",
      },
    ]);
    expect(isGranted(manifest, {}, "files.folder")).toBe(false);
  });

  it.each([
    ["outside the home", "/AppData/other-app"],
    ["the home itself", "/Users/Public"],
    ["the Start Menu", "/Users/Public/Start Menu"],
    ["a path that climbs out", "/Users/Public/Videos/../../System"],
    ["a hidden folder", "/Users/Public/Videos/.autotube"],
    ["not text", 7],
  ])("refuses a suggested folder %s", (_label, suggested) => {
    expect(
      validateManifest({
        ...GOOD,
        permissions: [{ key: "files.folder", suggested }],
      }).ok
    ).toBe(false);
  });

  it("refuses a suggested folder on any other permission", () => {
    expect(
      validateManifest({
        ...GOOD,
        permissions: [{ key: "files", suggested: "/Users/Public/Videos" }],
      }).ok
    ).toBe(false);
  });

  it("keeps the app's own default catalogs it lists, each trimmed, and leaves the field out when none", () => {
    const catalogs = [
      {
        id: "classics",
        kind: "music",
        path: "catalogs/classics.json",
        title: " Classics ",
      },
      { id: "a-1", kind: "recipes", path: "Recipes.JSON", title: "Mine" },
    ];

    expect(manifestOf({ ...GOOD, catalogs }).catalogs).toStrictEqual([
      { ...catalogs[0], title: "Classics" },
      catalogs[1],
    ]);
    expect("catalogs" in manifestOf({ ...GOOD, catalogs: [] })).toBe(false);
    expect("catalogs" in manifestOf(GOOD)).toBe(false);
  });

  it.each([
    ["not a list", { id: "a" }],
    ["an entry that is no object", ["classics"]],
    [
      "an id of upper-case letters",
      [{ id: "Classics", kind: "music", path: "a.json", title: "A" }],
    ],
    [
      "an id longer than 64",
      [{ id: "a".repeat(65), kind: "music", path: "a.json", title: "A" }],
    ],
    [
      "an id given twice",
      [
        { id: "a", kind: "music", path: "a.json", title: "A" },
        { id: "a", kind: "music", path: "b.json", title: "B" },
      ],
    ],
    [
      "a title longer than 80",
      [{ id: "a", kind: "music", path: "a.json", title: "x".repeat(81) }],
    ],
    [
      "an empty title",
      [{ id: "a", kind: "music", path: "a.json", title: "  " }],
    ],
    [
      "a title on two lines",
      [{ id: "a", kind: "music", path: "a.json", title: "A\nB" }],
    ],
    [
      "a kind that is none",
      [{ id: "a", kind: "Music!", path: "a.json", title: "A" }],
    ],
    [
      "a path out of the pack",
      [{ id: "a", kind: "music", path: "../a.json", title: "A" }],
    ],
    [
      "an absolute path",
      [{ id: "a", kind: "music", path: "/a.json", title: "A" }],
    ],
    [
      "a path to no .json file",
      [{ id: "a", kind: "music", path: "a.txt", title: "A" }],
    ],
    [
      "more than 32",
      Array.from({ length: 33 }, (_, index) => ({
        id: `c${index}`,
        kind: "music",
        path: `c${index}.json`,
        title: "C",
      })),
    ],
  ])("refuses catalogs with %s", (_label, catalogs) => {
    expect(validateManifest({ ...GOOD, catalogs }).ok).toBe(false);
  });

  it.each(["Monaco Editor", "TIC-80", "Kiwi IRC", "Wallet Tracker", "Café ☕"])(
    "accepts the name %s",
    (name) => {
      expect(validateManifest({ ...GOOD, name }).ok).toBe(true);
    }
  );
});

describe("normalizeHost and isPackPath", () => {
  it.each([
    ["Example.COM", "example.com"],
    ["example.com:8443", "example.com:8443"],
    ["xn--bcher-kva.example", "xn--bcher-kva.example"],
    ["example.com/", undefined],
    ["https://example.com", undefined],
    ["example.com;img-src", undefined],
    ["", undefined],
  ])("normalizeHost(%p) -> %p", (host, expected) => {
    expect(normalizeHost(host)).toBe(expected);
  });

  it.each([
    ["index.html", true],
    ["lib/app.js", true],
    ["/index.html", false],
    ["../x", false],
    ["a/../b", false],
    [String.raw`a\b`, false],
    ["", false],
  ])("isPackPath(%p) -> %p", (path, expected) => {
    expect(isPackPath(path)).toBe(expected);
  });
});

describe("grants", () => {
  it("starts with everything the manifest asks for switched on", () => {
    expect(defaultGrants(manifestOf(GOOD))).toStrictEqual({
      "internet.hosts": true,
      pointerLock: true,
      storage: true,
    });
  });

  it("carries over only grants the new manifest still asks for", () => {
    const next = manifestOf({ ...GOOD, permissions: [{ key: "storage" }] });

    expect(
      carryOverGrants(next, {
        "internet.hosts": true,
        pointerLock: false,
        storage: false,
      })
    ).toStrictEqual({
      storage: false,
    });
  });

  it("finds permissions that are new or grew", () => {
    const previous = manifestOf(GOOD);
    const next = manifestOf({
      ...GOOD,
      permissions: [
        { key: "pointerLock" },
        { key: "storage", quota: 5_000_000 },
        {
          hosts: ["irc.libera.chat", "example.com:8443", "new.example"],
          key: "internet.hosts",
        },
        { key: "wallpaper" },
      ],
    });

    expect(newPermissions(previous, next).map(({ key }) => key)).toStrictEqual([
      "storage",
      "internet.hosts",
      "wallpaper",
    ]);
    expect(newPermissions(previous, previous)).toStrictEqual([]);
  });

  it("compares storage quotas with the 50 MB default filled in", () => {
    expect(grown(undefined, 10_000_000)).toBe(false);
    expect(grown(10_000_000, undefined)).toBe(true);
    expect(grown(undefined, DEFAULT_STORAGE_QUOTA)).toBe(false);
    expect(grown(undefined, DEFAULT_STORAGE_QUOTA + 1)).toBe(true);
    expect(grown(MAX_STORAGE_QUOTA, undefined)).toBe(false);
  });
});

describe("storage quota", () => {
  it("is one limit of 50 MB unless the storage permission names one", () => {
    expect(DEFAULT_STORAGE_QUOTA).toBe(50 * 1024 * 1024);
    expect(storageQuota()).toBe(DEFAULT_STORAGE_QUOTA);
    expect(storageQuota(manifestOf({ ...GOOD, permissions: [] }))).toBe(
      DEFAULT_STORAGE_QUOTA
    );
    expect(storageQuota(manifestOf(withStorage({})))).toBe(
      DEFAULT_STORAGE_QUOTA
    );
  });

  it("is the quota the storage permission names", () => {
    expect(storageQuota(manifestOf(GOOD))).toBe(1_000_000);
    expect(storageQuota(manifestOf(withStorage({ quota: 1 })))).toBe(1);
  });

  it("accepts quotas up to 1 GB", () => {
    expect(MAX_STORAGE_QUOTA).toBe(1024 * 1024 * 1024);
    expect(
      storageQuota(manifestOf(withStorage({ quota: MAX_STORAGE_QUOTA })))
    ).toBe(MAX_STORAGE_QUOTA);
  });

  it.each([
    ["over 1 GB", MAX_STORAGE_QUOTA + 1],
    ["16 GB (the old ceiling)", 2 ** 34],
    ["zero", 0],
    ["negative", -5],
    ["fractional", 1.5],
    ["text", "1000"],
  ])("refuses a quota that is %s", (_label, quota) => {
    expect(validateManifest(withStorage({ quota }))).toStrictEqual({
      errors: [
        "permissions[0]: quota must be a whole number of bytes, at most 1073741824 (1 GB)",
      ],
      ok: false,
    });
  });

  it("ignores a quota out of range in a manifest that skipped validation", () => {
    const unchecked = {
      permissions: [{ key: "storage" as const, quota: 2 ** 34 }],
    };

    expect(storageQuota(unchecked)).toBe(DEFAULT_STORAGE_QUOTA);
  });
});

describe("policy", () => {
  const manifest = manifestOf(GOOD);
  const grants = defaultGrants(manifest);

  it("builds a strict policy with granted hosts only", () => {
    const csp = buildCsp(manifest, grants);

    expect(csp.startsWith("default-src 'none'; ")).toBe(true);
    expect(csp).toContain(
      "connect-src blob: data: https://irc.libera.chat wss://irc.libera.chat https://example.com:8443 wss://example.com:8443"
    );
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain("base-uri 'none'");
  });

  it("never names the OS origin or allows eval unless flagged", () => {
    const csp = buildCsp(manifest, grants);

    expect(csp).not.toContain("'self'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it("gives no hosts under Connections at autonomi and none, built as without the permission, and the app sees it off", () => {
    const withoutInternet = buildCsp(manifest, {
      ...grants,
      "internet.hosts": false,
    });

    loadSettings({ connections: "autonomi" });

    try {
      expect(buildCsp(manifest, grants)).toBe(withoutInternet);
      expect(grantedHosts(manifest, grants)).toStrictEqual([]);
      expect(grantsFor(manifest, grants)["internet.hosts"]).toBe(false);
      expect(
        Object.entries(grantsFor(manifest, grants)).filter(
          ([key]) => !key.startsWith("internet.")
        )
      ).toStrictEqual(
        Object.entries(grantsFor(manifest, grants, true)).filter(
          ([key]) => !key.startsWith("internet.")
        )
      );
    } finally {
      resetSettings();
    }
  });

  it("gives the hosts and any server under all, as before", () => {
    const anyServer = manifestOf({
      ...GOOD,
      permissions: [{ key: "internet.any" }],
    });

    loadSettings({});

    try {
      expect(buildCsp(manifest, grants)).toContain("https://irc.libera.chat");
      expect(grantedHosts(anyServer, defaultGrants(anyServer))).toBeUndefined();
      expect(grantsFor(manifest, grants)["internet.hosts"]).toBe(true);
    } finally {
      resetSettings();
    }
  });

  it("drops the hosts when the internet grant is off and adds eval only when flagged", () => {
    const offline = buildCsp(manifest, { ...grants, "internet.hosts": false });

    expect(offline).toContain("connect-src blob: data:;");
    expect(offline).not.toContain("libera");

    const withEval = buildCsp(
      manifestOf({ ...GOOD, eval: true, wasm: true }),
      grants
    );

    expect(withEval).toContain("'unsafe-eval' 'wasm-unsafe-eval'");
  });

  it("sets sandbox tokens and allow from the grants", () => {
    const granted = frameAttributes(manifest, grants);

    expect(granted.sandbox).toBe(
      "allow-scripts allow-forms allow-modals allow-pointer-lock"
    );
    expect(granted.allow).toContain("fullscreen 'none'");
    expect(granted.allow).toContain("gamepad 'none'");
  });

  it("drops a token when its grant is off and never adds forbidden ones", () => {
    const revoked = frameAttributes(manifest, {
      ...grants,
      pointerLock: false,
    });

    expect(revoked.sandbox).toBe("allow-scripts allow-forms allow-modals");
    expect(revoked.sandbox).not.toContain("allow-same-origin");
    expect(revoked.sandbox).not.toContain("allow-popups");
  });

  it("leaves out the features some browsers do not know, refused to an opaque frame anyway", () => {
    const { allow, sandbox } = frameAttributes(manifest, grants);

    expect(allow).not.toContain("web-share");
    expect(allow).not.toContain("otp-credentials");
    expect(sandbox).not.toContain("allow-same-origin");
    expect(allow).toContain("clipboard-read 'none'");
  });
});
