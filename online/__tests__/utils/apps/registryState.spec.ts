import { parseCatalog } from "components/apps/AppStore/functions";
import type * as RegistryState from "utils/apps/registryState";
import {
  getBuiltInApp,
  getCatalogOwnerKey,
  isBuiltInApp,
  isBuiltInPid,
  isInstalledAppPid,
  isShippedAppId,
  isShippedPid,
  LEGACY_APP_IDS,
  legacyAppPid,
  processIdFor,
  setBuiltInApps,
  setCatalogOwnerKeys,
  UNSHIPPED_APP_IDS,
} from "utils/apps/registryState";

const entryOf = (id: string, name = id): RegistryState.BuiltInApp => {
  const [entry] = parseCatalog([
    {
      file: `/packs/${id}.zip`,
      id,
      name,
      permissions: [],
      publisher: "Tests",
      sha256: "d".repeat(64),
      size: 1,
      version: "1.0.0",
    },
  ]);

  if (!entry) throw new Error("catalog entry refused");

  return { entry };
};

const freshState = (): typeof RegistryState => {
  let state: typeof RegistryState | undefined;

  jest.isolateModules(() => {
    state = jest.requireActual<typeof RegistryState>(
      "utils/apps/registryState"
    );
  });

  if (!state) throw new Error("module not loaded");

  return state;
};

describe("process ids", () => {
  it("prefixes the identity and recognises app ids", () => {
    expect(processIdFor("paint")).toBe("app-paint");
    expect(isInstalledAppPid("app-paint")).toBe(true);
    expect(isInstalledAppPid("app-")).toBe(false);
    expect(isInstalledAppPid("AppStore")).toBe(false);
  });
});

describe("legacy app ids", () => {
  it.each([
    ["AutoTube", "app-autotube"],
    ["autotube", "app-autotube"],
    ["Paint", "app-paint"],
    ["paint", "app-paint"],
    ["MONACOEDITOR", "app-monaco"],
    ["IRC", "app-kiwi-irc"],
    ["SpaceCadet", "app-pinball"],
    ["Tic80", "app-tic80"],
  ])("opens %s as %s", (name, pid) => {
    expect(legacyAppPid(name)).toBe(pid);
  });

  it.each(["Browser", "app-paint", "", "constructor", "__proto__"])(
    "has no pack for %p",
    (name) => {
      expect(legacyAppPid(name)).toBeUndefined();
    }
  );

  it("covers every ported app", () => {
    expect(Object.values(LEGACY_APP_IDS).sort()).toStrictEqual([
      "autotube",
      "classicube",
      "dx-ball",
      "kiwi-irc",
      "monaco",
      "paint",
      "pinball",
      "quake3",
      "ruffle",
      "tic80",
      "tinymce",
      "vim",
    ]);
  });
});

describe("built-in apps", () => {
  afterEach(() => setBuiltInApps([]));

  it("knows the shipped apps by identity", () => {
    setBuiltInApps([entryOf("paint", "Paint"), entryOf("vim")]);

    expect(getBuiltInApp("paint")?.entry.name).toBe("Paint");
    expect(isBuiltInApp("vim")).toBe(true);
    expect(isBuiltInApp("ruffle")).toBe(false);
  });

  it.each([
    ["app-paint", true],
    ["app-paint__/Users/Public/a.png", true],
    ["app-paint__1", true],
    ["app-ruffle", false],
    ["paint", false],
  ])("knows whether %s is a shipped app's process", (pid, shipped) => {
    setBuiltInApps([entryOf("paint", "Paint")]);

    expect(isBuiltInPid(pid)).toBe(shipped);
  });

  it.each([
    ["app-paint", true],
    ["app-paint__1", true],
    ["app-pinball", false],
    ["app-demo-app", false],
    ["paint", false],
  ])(
    "knows whether %s is a shipped app's process also without the catalog",
    (pid, shipped) => {
      setBuiltInApps([]);

      expect(isShippedPid(pid)).toBe(shipped);
    }
  );

  it("keeps the owner keys the catalog lists, replaced as a whole", () => {
    setCatalogOwnerKeys(new Map([["quake3", "key-1"]]));

    expect(getCatalogOwnerKey("quake3")).toBe("key-1");

    setCatalogOwnerKeys(new Map());

    expect(getCatalogOwnerKey("quake3")).toBeUndefined();
  });

  it("replaces the list, keeping the first entry of an id", () => {
    setBuiltInApps([entryOf("paint", "First"), entryOf("paint", "Second")]);
    expect(getBuiltInApp("paint")?.entry.name).toBe("First");
    setBuiltInApps([entryOf("vim")]);
    expect(isBuiltInApp("paint")).toBe(false);
  });

  it("finds nothing for names that are not identities", () => {
    setBuiltInApps([entryOf("paint")]);
    expect(getBuiltInApp("toString")).toBeUndefined();
    expect(getBuiltInApp(undefined as unknown as string)).toBeUndefined();
  });

  it("knows the shipped ids also when the catalog could not be read", () => {
    setBuiltInApps([]);

    expect(
      Object.values(LEGACY_APP_IDS)
        .filter((id) => !UNSHIPPED_APP_IDS.has(id))
        .every(isShippedAppId)
    ).toBe(true);
    expect([...UNSHIPPED_APP_IDS].some(isShippedAppId)).toBe(false);
    expect(isShippedAppId("demo-app")).toBe(false);
    expect(isShippedAppId("toString")).toBe(false);

    setBuiltInApps([entryOf("new-game")]);

    expect(isShippedAppId("new-game")).toBe(true);
  });
});

describe("the registry's first pass", () => {
  it("makes opens of unknown app ids wait until it is over", () => {
    const state = freshState();

    expect(state.areAppsRegistered()).toBe(false);
    expect(state.waitsForRegistry("app-paint", false)).toBe(true);

    state.markAppsRegistered();

    expect(state.areAppsRegistered()).toBe(true);
    expect(state.waitsForRegistry("app-paint", false)).toBe(false);
  });

  it("never holds known ids or the OS's own apps", () => {
    const state = freshState();

    expect(state.waitsForRegistry("app-paint", true)).toBe(false);
    expect(state.waitsForRegistry("Paint", false)).toBe(false);
    expect(state.waitsForRegistry("FileExplorer", false)).toBe(false);
  });

  it("resolves the waiting opens once, when it is marked", async () => {
    const state = freshState();
    const waiting = jest.fn();
    const wait = state.whenAppsRegistered().then(waiting);

    await Promise.resolve();
    expect(waiting).not.toHaveBeenCalled();

    state.markAppsRegistered();
    state.markAppsRegistered();
    await wait;
    await state.whenAppsRegistered();

    expect(waiting).toHaveBeenCalledTimes(1);
  });
});
