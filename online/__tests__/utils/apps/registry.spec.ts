import extensions from "components/system/Files/FileEntry/extensions";
import { getProcessByFileExtension } from "components/system/Files/FileEntry/functions";
import processDirectory from "contexts/process/directory";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import { type InstalledApp } from "utils/apps/packStore";
import {
  applyFileAssociations,
  associatedExtensions,
  builtInAppsFrom,
  catalogWindowOptions,
  identityFromPid,
  isInstalledAppPid,
  isRegistered,
  processIdFor,
  registerBuiltInApp,
  registerInstalledApp,
  removeFileAssociations,
  unregisterInstalledApp,
} from "utils/apps/registry";
import {
  type BuiltInApp,
  isBuiltInApp,
  isShippedAppId,
  setBuiltInApps,
} from "utils/apps/registryState";
import { TEXT_EDITORS, UNKNOWN_ICON_PATH } from "utils/constants";

const manifestOf = (value: unknown): AppManifest => {
  const result = validateManifest(value);

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const GRANTED: InstalledApp["grants"] = { "files.types": true };

const installed = (
  manifest: AppManifest,
  grants: InstalledApp["grants"] = GRANTED
): InstalledApp => ({
  grants,
  identity: manifest.id,
  installedAt: 1,
  manifest,
  packHash: "a".repeat(64),
  source: "bundled",
  updatedAt: 1,
  version: manifest.version,
});

const BASE = {
  entry: "index.html",
  id: "demo-app",
  name: "Demo App",
  permissions: [],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
};

const PID = "app-demo-app";

const withTypes = (types: string[], id = "demo-app"): AppManifest =>
  manifestOf({
    ...BASE,
    id,
    permissions: [{ key: "files.types", types }],
  });

describe("process ids", () => {
  afterEach(() => {
    unregisterInstalledApp("demo-app");
  });

  it("prefixes the identity", () => {
    expect(processIdFor("demo-app")).toBe(PID);
    expect(isInstalledAppPid(PID)).toBe(true);
    expect(isInstalledAppPid("app-")).toBe(false);
    expect(isInstalledAppPid("Paint")).toBe(false);
  });

  it.each([
    [PID, "demo-app"],
    [`${PID}__/Users/Public/file.txt`, "demo-app"],
    [`${PID}__1`, "demo-app"],
    ["Paint__/a.png", undefined],
    ["app-__x", undefined],
  ])("finds the identity in %s", (pid, identity) => {
    expect(identityFromPid(pid)).toBe(identity);
  });
});

describe("registerInstalledApp", () => {
  afterEach(() => {
    unregisterInstalledApp("demo-app");
  });

  it("adds a directory entry from the manifest's window options", () => {
    const manifest = manifestOf({
      ...BASE,
      window: {
        defaultSize: { height: 300, width: 500 },
        lockAspectRatio: true,
        singleton: true,
      },
    });

    expect(isRegistered("demo-app")).toBe(false);
    expect(
      registerInstalledApp(installed(manifest), "data:image/png;base64,AA==")
    ).toBe(PID);
    expect(isRegistered("demo-app")).toBe(true);

    const { Component, ...entry } = processDirectory[PID];

    expect(typeof Component).toBe("object");
    expect(entry).toStrictEqual({
      autoSizing: true,
      backgroundColor: "#000",
      defaultSize: { height: 300, width: 500 },
      icon: "data:image/png;base64,AA==",
      lockAspectRatio: true,
      preferProcessIcon: true,
      singleton: true,
      title: "Demo App",
    });
  });

  it("opens an app that reads the Autonomi network at the address a link names, while it may read it", () => {
    const reader = manifestOf({
      ...BASE,
      permissions: [{ key: "autonomi.read" }],
    });

    registerInstalledApp(installed(reader, { "autonomi.read": true }));

    expect(processDirectory[PID].opensAutonomiAddress).toBe(true);

    registerInstalledApp(installed(reader, { "autonomi.read": false }));

    expect(processDirectory[PID].opensAutonomiAddress).toBeUndefined();
  });

  it("falls back to the generic icon and leaves unset options out", () => {
    registerInstalledApp(installed(manifestOf(BASE)));

    const { Component, ...entry } = processDirectory[PID];

    expect(typeof Component).toBe("object");
    expect(entry).toStrictEqual({
      autoSizing: true,
      backgroundColor: "#000",
      icon: UNKNOWN_ICON_PATH,
      preferProcessIcon: true,
      title: "Demo App",
    });
  });

  it("replaces an entry on re-registration and removes it on unregister", () => {
    registerInstalledApp(installed(manifestOf(BASE)));
    registerInstalledApp(installed(manifestOf({ ...BASE, name: "Renamed" })));
    expect(processDirectory[PID].title).toBe("Renamed");
    unregisterInstalledApp("demo-app");
    expect(PID in processDirectory).toBe(false);
  });
});

describe("associatedExtensions", () => {
  it("lists only granted, well-formed, non-reserved extensions", () => {
    const manifest = withTypes([".txt", ".url", ".ini", ".lnk", ".sav"]);

    expect(associatedExtensions(manifest, GRANTED)).toStrictEqual([
      ".txt",
      ".sav",
    ]);
    expect(associatedExtensions(manifest, {})).toStrictEqual([]);
    expect(associatedExtensions(manifestOf(BASE), GRANTED)).toStrictEqual([]);
  });
});

describe("applyFileAssociations", () => {
  afterEach(() => {
    removeFileAssociations(PID);
    removeFileAssociations("app-other-app");
    unregisterInstalledApp("demo-app");
  });

  it("appends the app after the existing handlers", () => {
    const before = [...extensions[".html"].process];

    applyFileAssociations(PID, withTypes([".html", ".htm"]), GRANTED);
    expect(extensions[".html"].process).toStrictEqual([...before, PID]);
    expect(extensions[".htm"].process).toStrictEqual([...before, PID]);
    expect(getProcessByFileExtension(".html")).toBe(before[0]);
  });

  it("takes the app out again, from every extension sharing the list", () => {
    const before = [...extensions[".html"].process];

    applyFileAssociations(PID, withTypes([".html", ".htm"]), GRANTED);
    removeFileAssociations(PID);
    expect(extensions[".html"].process).toStrictEqual(before);
    expect(extensions[".htm"].process).toStrictEqual(before);
  });

  it("keeps the built-in default viewer first for types outside the map", () => {
    expect(".mp4" in extensions).toBe(false);

    applyFileAssociations(PID, withTypes([".mp4"]), GRANTED);
    expect(getProcessByFileExtension(".mp4")).toBe("VideoPlayer");
    expect(extensions[".mp4"]).toStrictEqual({ process: ["VideoPlayer", PID] });
    removeFileAssociations(PID);
    expect(".mp4" in extensions).toBe(false);
    expect(getProcessByFileExtension(".mp4")).toBe("VideoPlayer");
  });

  it("gives an unknown type to the app alone", () => {
    applyFileAssociations(PID, withTypes([".sav"]), GRANTED);
    expect(extensions[".sav"]).toStrictEqual({
      process: [PID],
      type: "Demo App File",
    });
    expect(getProcessByFileExtension(".sav")).toBe(PID);
  });

  it("forgets a type it added once no installed app handles it", () => {
    const otherPid = "app-other-app";

    applyFileAssociations(PID, withTypes([".sav"]), GRANTED);
    applyFileAssociations(otherPid, withTypes([".sav"], "other-app"), GRANTED);
    expect(extensions[".sav"].process).toStrictEqual([PID, otherPid]);
    removeFileAssociations(PID);
    expect(extensions[".sav"].process).toStrictEqual([otherPid]);
    removeFileAssociations(otherPid);
    expect(".sav" in extensions).toBe(false);
  });

  it("does nothing without the grant, and is applied by registration", () => {
    const manifest = withTypes([".sav"]);

    registerInstalledApp(installed(manifest, {}));
    expect(".sav" in extensions).toBe(false);
    registerInstalledApp(installed(manifest));
    expect(extensions[".sav"].process).toStrictEqual([PID]);
    unregisterInstalledApp("demo-app");
    expect(".sav" in extensions).toBe(false);
  });
});

describe("the OS's own associations for the apps it ships", () => {
  afterEach(() => {
    unregisterInstalledApp("ruffle");
    unregisterInstalledApp("monaco");
    unregisterInstalledApp("vim");
  });

  it("names the packs by their process ids", () => {
    expect(extensions[".swf"].process).toStrictEqual(["app-ruffle"]);
    expect(extensions[".tic"].process).toStrictEqual(["app-tic80"]);
    expect(extensions[".whtml"].process).toStrictEqual([
      "app-tinymce",
      ...TEXT_EDITORS,
    ]);
    expect(TEXT_EDITORS).toStrictEqual(["app-monaco", "app-vim"]);
    expect(getProcessByFileExtension(".txt")).toBe("app-monaco");
  });

  it("lists an installed pack once where the OS already names it", () => {
    registerInstalledApp(installed(withTypes([".swf", ".spl"], "ruffle")));
    expect(extensions[".swf"].process).toStrictEqual(["app-ruffle"]);
    expect(extensions[".spl"].process).toStrictEqual(["app-ruffle"]);
  });

  it("keeps the OS's lists, in their order, through re-registration and uninstall", () => {
    const before = [...extensions[".md"].process];

    registerInstalledApp(installed(withTypes([".md", ".txt"], "vim")));
    registerInstalledApp(installed(withTypes([".md", ".txt"], "monaco")));
    registerInstalledApp(installed(withTypes([".md", ".txt"], "vim")));
    expect(extensions[".md"].process).toStrictEqual(before);
    unregisterInstalledApp("vim");
    unregisterInstalledApp("monaco");
    expect(extensions[".md"].process).toStrictEqual(before);
    expect(extensions[".swf"].process).toStrictEqual(["app-ruffle"]);
  });

  it("does not list the default viewer twice for a type outside the map", () => {
    expect(".txt" in extensions).toBe(false);

    registerInstalledApp(installed(withTypes([".txt"], "monaco")));
    expect(extensions[".txt"]).toStrictEqual({ process: ["app-monaco"] });
    unregisterInstalledApp("monaco");
    expect(".txt" in extensions).toBe(false);
    expect(getProcessByFileExtension(".txt")).toBe("app-monaco");
  });

  it("keeps the default viewer first when another app adds the type", () => {
    registerInstalledApp(installed(withTypes([".txt"], "monaco")));
    registerInstalledApp(installed(withTypes([".txt"], "vim")));
    expect(extensions[".txt"].process).toStrictEqual(["app-monaco", "app-vim"]);
    unregisterInstalledApp("monaco");
    expect(extensions[".txt"].process).toStrictEqual(["app-vim"]);
    unregisterInstalledApp("vim");
    expect(".txt" in extensions).toBe(false);
  });
});

const CATALOG_ENTRY = {
  file: "/packs/demo-app.zip",
  icon: "/System/Icons/paint.webp",
  id: "demo-app",
  name: "Demo App",
  permissions: [{ key: "files.types", types: [".sav"] }],
  publisher: "Tests",
  sha256: "c".repeat(64),
  size: 10,
  version: "1.0.0",
};

const shippedApp = (window?: BuiltInApp["window"]): BuiltInApp => {
  const [app] = builtInAppsFrom([{ ...CATALOG_ENTRY, window }]);

  if (!app) throw new Error("catalog entry refused");

  return app;
};

describe("registerBuiltInApp", () => {
  afterEach(() => {
    unregisterInstalledApp("demo-app");
  });

  it("adds a placeholder from the catalog's name, icon and window options", () => {
    expect(
      registerBuiltInApp(
        shippedApp({
          defaultSize: { height: 300, width: 500 },
          singleton: true,
        })
      )
    ).toBe(PID);

    const { Component, ...entry } = processDirectory[PID];

    expect(typeof Component).toBe("object");
    expect(entry).toStrictEqual({
      autoSizing: true,
      backgroundColor: "#000",
      defaultSize: { height: 300, width: 500 },
      icon: "/System/Icons/paint.webp",
      preferProcessIcon: true,
      singleton: true,
      title: "Demo App",
    });
  });

  it("renders the same window component as an installed app", () => {
    registerBuiltInApp(shippedApp());

    const placeholder = processDirectory[PID].Component;

    registerInstalledApp(installed(withTypes([".sav"])));
    expect(processDirectory[PID].Component).toBe(placeholder);
  });

  it("applies no associations of its own, and takes back the installed app's", () => {
    registerInstalledApp(installed(withTypes([".sav"])));
    expect(extensions[".sav"].process).toStrictEqual([PID]);
    registerBuiltInApp(shippedApp());
    expect(".sav" in extensions).toBe(false);
    expect(isRegistered("demo-app")).toBe(true);
  });
});

describe("builtInAppsFrom", () => {
  it("keeps the entries the App Store accepts, with checked window options", () => {
    const apps = builtInAppsFrom([
      { ...CATALOG_ENTRY, window: { lockAspectRatio: true } },
      { ...CATALOG_ENTRY, id: "bad-window", window: { singleton: "yes" } },
      { ...CATALOG_ENTRY, file: "../evil.zip", id: "no-file" },
      { ...CATALOG_ENTRY, name: "Second of an id" },
    ]);

    expect(apps.map(({ entry }) => entry.id)).toStrictEqual([
      "demo-app",
      "bad-window",
    ]);
    expect(apps.find(({ entry }) => entry.id === "demo-app")).toMatchObject({
      entry: { name: "Demo App", packUrl: "/packs/demo-app.zip" },
      window: { lockAspectRatio: true },
    });
    expect(
      apps.find(({ entry }) => entry.id === "bad-window")
    ).not.toHaveProperty("window");
  });

  it("keeps a pack with an Autonomi address built in, with its address", () => {
    const apps = builtInAppsFrom([
      { ...CATALOG_ENTRY, autonomi: "a".repeat(64) },
      { ...CATALOG_ENTRY, id: "local-app" },
    ]);

    expect(apps.map(({ entry }) => [entry.id, entry.autonomi])).toStrictEqual([
      ["demo-app", "a".repeat(64)],
      ["local-app", undefined],
    ]);
  });

  it("makes an app with an address a shipped app of the OS", () => {
    setBuiltInApps(
      builtInAppsFrom([{ ...CATALOG_ENTRY, autonomi: "b".repeat(64) }])
    );

    try {
      expect([
        isBuiltInApp("demo-app"),
        isShippedAppId("demo-app"),
      ]).toStrictEqual([true, true]);
    } finally {
      setBuiltInApps([]);
    }
  });

  it.each([undefined, 0, {}, "x", [1]])("has nothing for %p", (catalog) => {
    expect(builtInAppsFrom(catalog)).toStrictEqual([]);
  });
});

describe("catalogWindowOptions", () => {
  it("passes what the manifest rules allow and nothing else", () => {
    expect(
      catalogWindowOptions({
        defaultSize: { height: 200, width: 300 },
        extra: true,
        lockAspectRatio: false,
      })
    ).toStrictEqual({
      defaultSize: { height: 200, width: 300 },
      lockAspectRatio: false,
    });
  });

  it.each([
    undefined,
    "big",
    { defaultSize: { height: 50, width: 300 } },
    { defaultSize: { height: 200, width: 99_999 } },
  ])("refuses %p", (window) => {
    expect(catalogWindowOptions(window)).toBeUndefined();
  });
});
