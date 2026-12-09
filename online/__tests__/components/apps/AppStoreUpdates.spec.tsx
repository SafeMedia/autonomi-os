import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type AppUpdate,
  availableUpdates,
} from "components/apps/AppStore/updates";
import type * as UpdatesModule from "components/apps/AppStore/updates";
import type * as OpenAppStoreModule from "components/apps/AppStore/useOpenAppStore";
import { endNotice, getNotices } from "components/system/Notices/functions";
import type * as DirectoryModule from "contexts/process/directory";
import useAppUpdateNotice, {
  APP_UPDATE_IGNORED_KEY,
  APP_UPDATE_TITLE,
  appUpdateNoticeId,
  appUpdateText,
  IGNORE_VERSION_LABEL,
  UPDATE_LABEL,
} from "hooks/useAppUpdateNotice";
import useAppUpdates, {
  APP_UPDATES_NOTICE_ID,
  APP_UPDATES_START_MS,
  APP_UPDATES_TOLD_KEY,
  appUpdatesText,
} from "hooks/useAppUpdates";
import type * as ImportedCatalogsModule from "utils/apps/importedCatalogs";
import { validateManifest } from "utils/apps/manifest";
import type * as PackStoreModule from "utils/apps/packStore";
import type * as RegistryStateModule from "utils/apps/registryState";


const mockListInstalledApps = jest.fn<Promise<unknown[]>, []>();
const mockImportedCatalogs = jest.fn(() => []);
const mockAvailableUpdates = jest.fn<Promise<AppUpdate[]>, []>();
const mockOpenAppStore = jest.fn();
const mockUpdates = { real: true };

jest.mock<Partial<typeof PackStoreModule>>("utils/apps/packStore", () => ({
  ...jest.requireActual<typeof PackStoreModule>("utils/apps/packStore"),
  listInstalledApps: () =>
    mockListInstalledApps() as unknown as ReturnType<
      typeof PackStoreModule.listInstalledApps
    >,
}));

jest.mock<Partial<typeof ImportedCatalogsModule>>(
  "utils/apps/importedCatalogs",
  () => ({
    ...jest.requireActual<typeof ImportedCatalogsModule>(
      "utils/apps/importedCatalogs"
    ),
    importedCatalogs: () => mockImportedCatalogs(),
  })
);

jest.mock<Partial<typeof RegistryStateModule>>(
  "utils/apps/registryState",
  () => ({
    ...jest.requireActual<typeof RegistryStateModule>(
      "utils/apps/registryState"
    ),
    whenAppsRegistered: () => Promise.resolve(),
  })
);

jest.mock<Partial<typeof UpdatesModule>>(
  "components/apps/AppStore/updates",
  () => {
    const actual = jest.requireActual<typeof UpdatesModule>(
      "components/apps/AppStore/updates"
    );

    return {
      ...actual,
      availableUpdates: () =>
        mockUpdates.real ? actual.availableUpdates() : mockAvailableUpdates(),
    };
  }
);

jest.mock<Partial<typeof OpenAppStoreModule>>(
  "components/apps/AppStore/useOpenAppStore",
  () => ({
    __esModule: true,
    APP_STORE_PID: "AppStore",
    default: () => mockOpenAppStore,
  })
);

jest.mock<Partial<typeof DirectoryModule>>(
  "contexts/process/directory",
  () => ({
    __esModule: true,
    default: {
      AppStore: { icon: "/System/Icons/appstore.webp" },
    } as unknown as typeof DirectoryModule.default,
  })
);

const PERMISSIONS = [
  { key: "storage", quota: 1_000_000, reason: "Keeps films" },
];

const listed = (version: string): Record<string, unknown> => ({
  autonomi: "f".repeat(64),
  file: "/packs/ruffle.zip",
  icon: "/System/Icons/ruffle.webp",
  id: "ruffle",
  name: "Flash Player",
  permissions: PERMISSIONS,
  publisher: "Autonomi OS",
  sha256: "A".repeat(64),
  size: 10_018_769,
  version,
});

const installed = (version: string): unknown => {
  const result = validateManifest({
    entry: "index.html",
    id: "ruffle",
    name: "Flash Player",
    permissions: PERMISSIONS,
    publisher: "Autonomi OS",
    sdk: 1,
    version,
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return { grants: {}, identity: "ruffle", manifest: result.manifest, version };
};

const serveIndex = (entries: unknown): void => {
  globalThis.fetch ??= (() =>
    Promise.reject(new Error("not served"))) as typeof fetch;
  jest.spyOn(globalThis, "fetch").mockResolvedValue({
    json: () => Promise.resolve(entries),
    ok: true,
  } as unknown as Response);
};

describe("the updates the App Store would offer", () => {
  beforeEach(() => {
    mockUpdates.real = true;
    mockImportedCatalogs.mockReturnValue([]);
  });

  it("offers a listed version of an installed app other than the one installed", async () => {
    serveIndex([listed("1.0.1")]);
    mockListInstalledApps.mockResolvedValue([installed("1.0.0")]);

    await expect(availableUpdates()).resolves.toStrictEqual([
      { id: "ruffle", name: "Flash Player", version: "1.0.1" },
    ]);
  });

  it("offers nothing for an app at the listed version, or not installed", async () => {
    serveIndex([listed("1.0.1")]);
    mockListInstalledApps.mockResolvedValue([installed("1.0.1")]);

    await expect(availableUpdates()).resolves.toStrictEqual([]);

    mockListInstalledApps.mockResolvedValue([]);

    await expect(availableUpdates()).resolves.toStrictEqual([]);
  });

  it("fails when the OS's list is not a list", async () => {
    serveIndex({ not: "a list" });
    mockListInstalledApps.mockResolvedValue([installed("1.0.0")]);

    await expect(availableUpdates()).rejects.toThrow("not a list of apps");
  });
});

const Host: FC = () => {
  useAppUpdates();

  // eslint-disable-next-line unicorn/no-null
  return null;
};

const firstLook = async (): Promise<void> => {
  await act(async () => {
    jest.advanceTimersByTime(APP_UPDATES_START_MS);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("the notice of updates", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mount = (): void => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Host />));
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockUpdates.real = false;
    mockOpenAppStore.mockClear();
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    act(() => endNotice(APP_UPDATES_NOTICE_ID, "closed"));
    jest.useRealTimers();
  });

  it("tells of an update once its first look comes, with Open App Store at the app", async () => {
    mockAvailableUpdates.mockResolvedValue([
      { id: "ruffle", name: "Flash Player", version: "1.0.1" },
    ]);
    mount();

    expect(getNotices()).toHaveLength(0);

    await firstLook();

    const [notice] = getNotices();

    expect(notice).toMatchObject({
      id: APP_UPDATES_NOTICE_ID,
      text: "Flash Player 1.0.1 is ready to install from the App Store.",
    });

    act(() => notice.action?.onClick());

    expect(mockOpenAppStore).toHaveBeenCalledWith({ app: "ruffle" });
    expect(
      JSON.parse(localStorage.getItem(APP_UPDATES_TOLD_KEY) ?? "{}")
    ).toStrictEqual({ ruffle: "1.0.1" });
  });

  it("tells of a version once: not again on the next start, again for a newer one", async () => {
    localStorage.setItem(
      APP_UPDATES_TOLD_KEY,
      JSON.stringify({ ruffle: "1.0.1" })
    );
    mockAvailableUpdates.mockResolvedValue([
      { id: "ruffle", name: "Flash Player", version: "1.0.1" },
    ]);
    mount();
    await firstLook();

    expect(getNotices()).toHaveLength(0);

    act(() => root.unmount());
    container.remove();
    mockAvailableUpdates.mockResolvedValue([
      { id: "ruffle", name: "Flash Player", version: "1.0.2" },
    ]);
    mount();
    await firstLook();

    expect(getNotices()).toHaveLength(1);
  });

  it("names every app when several have updates, and opens the store's list", async () => {
    const updates = [
      { id: "automusic", name: "AutoMusic", version: "1.0.3" },
      { id: "ruffle", name: "Flash Player", version: "1.0.1" },
    ];

    mockAvailableUpdates.mockResolvedValue(updates);
    mount();
    await firstLook();

    const [notice] = getNotices();

    expect(notice.text).toBe(appUpdatesText(updates));
    expect(notice.text).toBe(
      "2 apps have updates in the App Store: AutoMusic, Flash Player."
    );

    act(() => notice.action?.onClick());

    expect(mockOpenAppStore).toHaveBeenCalledWith({});
  });

  it("says nothing when the updates cannot be worked out", async () => {
    mockAvailableUpdates.mockRejectedValue(new Error("offline"));
    mount();
    await firstLook();

    expect(getNotices()).toHaveLength(0);
  });
});

const AppWindow: FC<{ appId: string }> = ({ appId }) => {
  useAppUpdateNotice(appId, "/System/Icons/ruffle.webp");

  // eslint-disable-next-line unicorn/no-null
  return null;
};

describe("the notice when an app opens with an update in the App Store", () => {
  let container: HTMLDivElement;
  let root: Root;

  const open = async (appId = "ruffle"): Promise<void> => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<AppWindow appId={appId} />));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  const close = (): void => {
    act(() => root.unmount());
    container.remove();
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockUpdates.real = false;
    mockOpenAppStore.mockClear();
    localStorage.clear();
    mockAvailableUpdates.mockResolvedValue([
      { id: "ruffle", name: "Flash Player", version: "1.0.4" },
    ]);
  });

  afterEach(() => {
    act(() => endNotice(appUpdateNoticeId("ruffle"), "closed"));
  });

  it("says so as the app opens, until it is closed, with Update, which opens the App Store at the app", async () => {
    await open();

    const [notice] = getNotices();

    expect(notice).toMatchObject({
      action: { label: UPDATE_LABEL },
      icon: "/System/Icons/ruffle.webp",
      id: appUpdateNoticeId("ruffle"),
      persistent: true,
      secondAction: { label: IGNORE_VERSION_LABEL },
      text: appUpdateText("Flash Player", "1.0.4"),
      title: APP_UPDATE_TITLE,
    });
    expect(notice.text).toBe(
      "Flash Player 1.0.4 is ready to install from the App Store."
    );

    act(() => notice.action?.onClick());

    expect(mockOpenAppStore).toHaveBeenCalledWith({ app: "ruffle" });
    close();
  });

  it("says it again the next time the app opens once closed, but not once that version is ignored; a newer one again", async () => {
    await open();
    act(() => endNotice(appUpdateNoticeId("ruffle"), "closed"));
    close();
    await open();

    const [again] = getNotices();

    act(() => again.secondAction?.onClick());
    act(() => endNotice(appUpdateNoticeId("ruffle"), "closed"));
    close();

    const ignored = JSON.parse(
      localStorage.getItem(APP_UPDATE_IGNORED_KEY) ?? "{}"
    ) as unknown;

    await open();

    const afterIgnore = getNotices().length;

    close();
    mockAvailableUpdates.mockResolvedValue([
      { id: "ruffle", name: "Flash Player", version: "1.0.5" },
    ]);
    await open();

    expect([ignored, afterIgnore, getNotices()[0]?.text]).toStrictEqual([
      { ruffle: "1.0.4" },
      0,
      appUpdateText("Flash Player", "1.0.5"),
    ]);
    close();
  });

  it("says nothing for an app with no update, nor when the updates cannot be worked out", async () => {
    await open("autotube");

    const noUpdate = getNotices().length;

    close();
    mockAvailableUpdates.mockRejectedValue(new Error("offline"));
    await open();

    expect([noUpdate, getNotices().length]).toStrictEqual([0, 0]);
    close();
  });

  it("leaves a version the user ignored out of the notice a while after the OS loads too", async () => {
    jest.useFakeTimers();
    localStorage.setItem(
      APP_UPDATE_IGNORED_KEY,
      JSON.stringify({ ruffle: "1.0.4" })
    );
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Host />));
    await firstLook();

    expect(getNotices()).toHaveLength(0);
    close();
    jest.useRealTimers();
  });
});
