import { basename, dirname, join } from "path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AppStore from "components/apps/AppStore";
import { CATALOG_CONNECT_TIMEOUT_MS } from "components/apps/AppStore/catalogSource";
import {
  FROM_SNAPSHOT_NOTE,
  NOT_LISTED_NOTE,
  OLDER_VERSION_NOTE,
  OWNER_RELEASE_NOTE,
  parseCatalog,
} from "components/apps/AppStore/functions";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import type * as AppRestore from "utils/apps/appRestore";
import {
  appRestoreOutcomes,
  askReinstall,
  resetAppRestore,
} from "utils/apps/appRestore";
import { type SavedApp } from "utils/apps/appSnapshot";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { type Grants, validateManifest } from "utils/apps/manifest";
import type * as OfficialKeys from "utils/apps/officialKeys";
import type * as PackStore from "utils/apps/packStore";
import { type InspectedPack, type InstalledApp } from "utils/apps/packStore";
import type * as Registry from "utils/apps/registry";
import { setBuiltInApps } from "utils/apps/registryState";
import { keyFingerprint, packSignatureError } from "utils/apps/signature";
import { sha256Hex } from "utils/apps/zip";
import { START_MENU_PATH } from "utils/constants";


type FakeInstallOptions = {
  catalogOwner?: boolean;
  expectedPublisherKey?: string;
  grants?: Grants;
  source: string;
  sourceRef?: string;
};
type DownloadOptions = AutonomiSource.AutonomiDownloadOptions;
type PendingDownload = {
  address: string;
  options: DownloadOptions;
  reject: (error: unknown) => void;
  resolve: (bytes: Uint8Array) => void;
};

const PUBLISHER_KEY = Buffer.alloc(32, 2).toString("base64url");
const OFFICIAL_KEY = Buffer.alloc(32, 3).toString("base64url");
const OTHER_KEY = Buffer.alloc(32, 4).toString("base64url");
const mockInstalled = new Map<string, InstalledApp>();
const mockFiles = new Map<string, string>();
const mockPacks = new Map<string, Uint8Array>();
const mockDownloads: PendingDownload[] = [];
const mockOpen = jest.fn();
const mockProcesses: Record<string, unknown> = {};
const mockCloseWithTransition = jest.fn();
const mockProcess: { appStore?: AppStoreRequest } = {};
const mockPutBack = jest.fn(
  (_app: SavedApp, _fs: unknown, _options?: { grants?: boolean }) =>
    Promise.resolve("Its settings and data are back.")
);

const manifestFromBytes = (
  bytes: Uint8Array
): ReturnType<typeof validateManifest> =>
  validateManifest(JSON.parse(String.fromCodePoint(...bytes)));

const mockPackStore = {
  inspectPack: jest.fn(async (bytes: Uint8Array): Promise<InspectedPack> => {
    const validation = manifestFromBytes(bytes);

    if (!validation.ok) throw new Error(validation.errors.join("; "));

    return {
      fingerprint: keyFingerprint(PUBLISHER_KEY),
      manifest: validation.manifest,
      packHash: await sha256Hex(bytes),
      publisherKey: PUBLISHER_KEY,
      size: bytes.length,
    };
  }),
  installPackFromBytes: jest.fn(
    async (
      bytes: Uint8Array,
      options: FakeInstallOptions
    ): Promise<InstalledApp> => {
      const validation = manifestFromBytes(bytes);

      if (!validation.ok) throw new Error(validation.errors.join("; "));

      const record: InstalledApp = {
        grants: options.grants ?? {},
        identity: validation.manifest.id,
        installedAt: 1,
        manifest: validation.manifest,
        packHash: await sha256Hex(bytes),
        publisherKey: PUBLISHER_KEY,
        source: "autonomi",
        updatedAt: 2,
        version: validation.manifest.version,
      };

      mockInstalled.set(record.identity, record);

      return record;
    }
  ),
};
const mockDownloadFromAutonomi = jest.fn(
  (address: string, options: DownloadOptions): Promise<Uint8Array> =>
    new Promise((resolve, reject) => {
      mockDownloads.push({ address, options, reject, resolve });
      options.signal?.addEventListener(
        "abort",
        () =>
          reject(
            Object.assign(new Error("The download was cancelled"), {
              name: "AbortError",
            })
          ),
        { once: true }
      );
    })
);
const mockFs = {
  deletePath: jest.fn((path: string) =>
    Promise.resolve(mockFiles.delete(path))
  ),
  exists: jest.fn((path: string) => Promise.resolve(mockFiles.has(path))),
  mkdirRecursive: jest.fn((path: string) => {
    mockFiles.set(path, "");

    return Promise.resolve();
  }),
  readdir: jest.fn((directory: string) =>
    Promise.resolve(
      [...mockFiles.keys()]
        .filter((path) => dirname(path) === directory)
        .map((path) => basename(path))
    )
  ),
  readFile: jest.fn((path: string) => {
    const contents = mockFiles.get(path);

    return contents === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve(Buffer.from(contents));
  }),
  rmdir: jest.fn((path: string) =>
    [...mockFiles.keys()].some((file) => dirname(file) === path)
      ? Promise.reject(new Error("ENOTEMPTY"))
      : Promise.resolve(mockFiles.delete(path))
  ),
  updateFolder: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn((path: string, data: Buffer | string) => {
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  }),
};

jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  APPS_CHANGED_EVENT: "autonomi-apps-change",
  clearAppData: () => Promise.resolve(),
  inspectPack: (bytes: Uint8Array) => mockPackStore.inspectPack(bytes),
  installPackFromBytes: (bytes: Uint8Array, options: FakeInstallOptions) =>
    mockPackStore.installPackFromBytes(bytes, options),
  listInstalledApps: () => Promise.resolve([...mockInstalled.values()]),
  setGrants: () => Promise.reject(new Error("not used")),
  uninstallApp: () => Promise.resolve(false),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: DownloadOptions
  ) => {
    if (typeof file !== "string") throw new TypeError("Not an address");

    return mockDownloadFromAutonomi(file, options ?? {});
  },
}));
jest.mock<Partial<typeof Registry>>("utils/apps/registry", () => ({
  processIdFor: (identity: string) => `app-${identity}`,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcesses as unknown as ReturnType<typeof ProcessContext.getProcesses>,
  useProcess: () =>
    mockProcess as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      closeWithTransition: mockCloseWithTransition,
      open: mockOpen,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof AppRestore>>("utils/apps/appRestore", () => ({
  ...jest.requireActual<typeof AppRestore>("utils/apps/appRestore"),
  putBackApp: (app, fs, options) => mockPutBack(app, fs, options),
}));
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));
jest.mock<Partial<typeof OfficialKeys>>("utils/apps/officialKeys", () => ({
  ...jest.requireActual<typeof OfficialKeys>("utils/apps/officialKeys"),
  OFFICIAL_PACK_KEYS: [Buffer.alloc(32, 3).toString("base64url")],
}));

const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const SOURCE_LINE = "From the Autonomi network · 711c7e20…0bb7078a";
const MANIFEST = {
  entry: "index.html",
  id: "star-chart",
  name: "Star Chart",
  permissions: [
    { key: "storage", required: true },
    { hosts: ["stars.example.org"], key: "internet.hosts" },
  ],
  publisher: "Sky Maps",
  sdk: 1,
  version: "1.0.0",
};
const CATALOG_MANIFEST = {
  entry: "index.html",
  id: "space-cadet",
  name: "Space Cadet",
  permissions: [{ key: "pointerLock", required: true }],
  publisher: "Test Publisher",
  sdk: 1,
  version: "1.0.0",
};

const bytesOf = (manifest: object): Uint8Array =>
  Uint8Array.from(
    JSON.stringify(manifest),
    (character) => character.codePointAt(0) ?? 0
  );

const catalogEntry = async (
  bytes = bytesOf(CATALOG_MANIFEST),
  publicKey?: string
): Promise<Record<string, unknown>> => {
  mockPacks.set("/packs/space-cadet.zip", bytes);

  return {
    autonomi: ADDRESS.toUpperCase(),
    file: "space-cadet.zip",
    id: CATALOG_MANIFEST.id,
    name: CATALOG_MANIFEST.name,
    permissions: CATALOG_MANIFEST.permissions,
    ...(publicKey && { publicKey }),
    publisher: CATALOG_MANIFEST.publisher,
    sha256: await sha256Hex(bytes),
    size: bytes.length,
    version: CATALOG_MANIFEST.version,
  };
};

let catalog: unknown;
let container: HTMLDivElement;
let root: Root;

const shipCatalog = (): void =>
  setBuiltInApps(parseCatalog(catalog).map((entry) => ({ entry })));

const fakeFetch = jest.fn((url: string, _init?: RequestInit) => {
  if (url === "/packs/index.json") {
    return Promise.resolve({
      json: () => Promise.resolve(catalog),
      ok: true,
      status: 200,
    } as Response);
  }

  const bytes = mockPacks.get(url);

  return Promise.resolve(
    bytes
      ? ({
          arrayBuffer: () =>
            Promise.resolve(
              bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength
              )
            ),
          ok: true,
          status: 200,
        } as Response)
      : ({ ok: false, status: 404 } as Response)
  );
});

const downloadFailure = (reason: string, message: string): Error =>
  Object.assign(new Error(message), { name: "AutonomiDownloadError", reason });

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AppStore id="AppStore" />
      </ThemeProvider>
    );
  });
  await settle();
};

const text = (): string => container.textContent ?? "";

const notice = (): string | undefined =>
  container.querySelector(".notice")?.textContent ?? undefined;

const panel = (): string | undefined =>
  container.querySelector(".download p")?.textContent ?? undefined;

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent?.trim() === label ||
      element.getAttribute("aria-label") === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const row = (name: string): HTMLButtonElement => {
  const match = [
    ...container.querySelectorAll<HTMLButtonElement>("button.row"),
  ].find(
    (element) =>
      element.querySelector(".name")?.firstChild?.textContent === name
  );

  if (!match) throw new Error(`No row "${name}"`);

  return match;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const chooseFile = async (file: File): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>(
    ".dev input[type=file]"
  );

  if (!input) throw new Error("No pack file input");

  Object.defineProperty(input, "files", {
    configurable: true,
    value: [file],
  });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const packFile = (bytes: Uint8Array, name = "star-chart.zip"): File => {
  const file = new File([bytes as unknown as BlobPart], name, {
    type: "application/zip",
  });

  Object.defineProperty(file, "arrayBuffer", {
    value: () => Promise.resolve(new Uint8Array(bytes).buffer),
  });

  return file;
};

const submitAddress = async (value: string): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>("form.address input");
  const submit = container.querySelector<HTMLButtonElement>(
    "form.address button[type=submit]"
  );

  if (!input || !submit) throw new Error("No address form");

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click(submit);
};

const finishDownload = async (bytes: Uint8Array): Promise<void> => {
  mockDownloads.at(-1)?.resolve(bytes);
  await settle();
};

const failDownload = async (): Promise<void> => {
  act(() =>
    mockDownloads
      .at(-1)
      ?.reject(
        downloadFailure("unreachable", "Could not reach the Autonomi network")
      )
  );
  await settle();
};

const publisherLine = (): string | undefined =>
  container.querySelector(".screen .publisher")?.textContent ?? undefined;

const unlistedLine = (): string | undefined =>
  container.querySelector(".screen .unlisted")?.textContent ?? undefined;

const installOptions = (): FakeInstallOptions =>
  mockPackStore.installPackFromBytes.mock.calls[0][1];

const versionLine = (): string | undefined =>
  [...container.querySelectorAll(".screen > header p")]
    .map(({ textContent }) => textContent ?? "")
    .find((line) => /^(?:Version|Update|Reinstall|Older version)/.test(line));

const installStarChart = (version: string): void => {
  const validation = validateManifest({ ...MANIFEST, version });

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  mockInstalled.set("star-chart", {
    grants: { "internet.hosts": false, storage: true },
    identity: "star-chart",
    installedAt: 1,
    manifest: validation.manifest,
    packHash: "0".repeat(64),
    publisherKey: PUBLISHER_KEY,
    source: "autonomi",
    sourceRef: ADDRESS,
    updatedAt: 1,
    version,
  });
};

const openedBundledCopy = (): void => {
  const bundled = validateManifest({
    ...CATALOG_MANIFEST,
    publisher: "Autonomi OS",
  });

  if (!bundled.ok) throw new Error(bundled.errors.join("; "));

  mockInstalled.set("space-cadet", {
    grants: { pointerLock: true },
    identity: "space-cadet",
    installedAt: 1,
    manifest: bundled.manifest,
    packHash: "0".repeat(64),
    publisherKey: OTHER_KEY,
    source: "bundled",
    updatedAt: 1,
    version: "1.0.0",
  });
  catalog = [
    {
      autonomi: ADDRESS,
      id: CATALOG_MANIFEST.id,
      name: CATALOG_MANIFEST.name,
      owner: true,
      permissions: CATALOG_MANIFEST.permissions,
      publicKey: PUBLISHER_KEY,
      publisher: CATALOG_MANIFEST.publisher,
      version: CATALOG_MANIFEST.version,
    },
  ];
  shipCatalog();
};

const savedStarChart = async (
  changes: Partial<SavedApp> = {}
): Promise<SavedApp> => ({
  address: ADDRESS,
  files: [],
  grants: { "internet.hosts": false, storage: true },
  id: "star-chart",
  name: "Star Chart",
  packHash: await sha256Hex(bytesOf(MANIFEST)),
  publisher: "Sky Maps",
  publisherKey: PUBLISHER_KEY,
  source: "autonomi",
  storage: { zoom: "2" },
  version: "1.0.0",
  ...changes,
});
const reinstall = async (saved: SavedApp): Promise<void> => {
  askReinstall(saved);
  mockProcess.appStore = { reinstall: saved.id };
  await render();
};

describe("app store and the Autonomi network", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.fetch = fakeFetch as unknown as typeof fetch;
  });

  beforeEach(() => {
    mockInstalled.clear();
    mockFiles.clear();
    mockPacks.clear();
    mockDownloads.length = 0;
    jest.clearAllMocks();
    catalog = [];
    delete mockProcess.appStore;
    resetAppRestore();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    setBuiltInApps([]);
  });

  describe("install from an address", () => {
    it("downloads the address and shows the progress", async () => {
      await render();
      await submitAddress(` 0x${ADDRESS.toUpperCase()} `);

      expect(mockDownloads[0].address).toBe(ADDRESS);
      expect(mockDownloads[0].options.signal).toBeInstanceOf(AbortSignal);
      expect(panel()).toBe("Connecting to the Autonomi network…");

      act(() =>
        mockDownloads[0].options.onProgress?.({
          loaded: 50,
          phase: "downloading",
          total: 100,
        })
      );

      expect(panel()).toBe(
        "Downloading the app from the Autonomi network: 50 bytes of 100 bytes"
      );
    });

    it("shows the downloaded pack's own install screen", async () => {
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect(mockPackStore.inspectPack).toHaveBeenCalledTimes(1);
      expect(container.querySelector(".screen .publisher")?.textContent).toBe(
        `Sky Maps · key ${keyFingerprint(PUBLISHER_KEY)}`
      );
      expect(container.querySelector(".screen .source")?.textContent).toBe(
        SOURCE_LINE
      );
      expect(text()).toContain("Internet: stars.example.org");
      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    });

    it("installs on Accept with source autonomi and the key shown", async () => {
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));
      await click(button("Accept"));

      expect(installOptions()).toStrictEqual({
        expectedPublisherKey: PUBLISHER_KEY,
        grants: { "internet.hosts": true, storage: true },
        source: "autonomi",
        sourceRef: ADDRESS,
      });
      expect(text()).toContain(
        "Star Chart is installedIt has an entry in the Start Menu, in Other Apps."
      );
      expect(
        mockFiles.get(join(START_MENU_PATH, "Other Apps", "Star Chart.url"))
      ).toContain("BaseURL=app-star-chart");
      expect(mockFiles.has(join(START_MENU_PATH, "Star Chart.url"))).toBe(
        false
      );
    });

    it("installs nothing on Deny", async () => {
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));
      await click(button("Deny"));

      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
      expect(container.querySelector("form.address")).not.toBeNull();
      expect(text()).not.toContain("Star Chart");
    });

    it("says to check the key when the app list does not name the pack", async () => {
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect([publisherLine(), unlistedLine()]).toStrictEqual([
        `Sky Maps · key ${keyFingerprint(PUBLISHER_KEY)}`,
        NOT_LISTED_NOTE,
      ]);
    });

    it("adds nothing when the app list names the pack's id with its key", async () => {
      catalog = [
        {
          file: "star-chart.zip",
          id: MANIFEST.id,
          name: MANIFEST.name,
          permissions: MANIFEST.permissions,
          publicKey: PUBLISHER_KEY,
          publisher: MANIFEST.publisher,
          sha256: "0".repeat(64),
          size: 1,
          version: MANIFEST.version,
        },
      ];
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect([publisherLine(), unlistedLine()]).toStrictEqual([
        `Sky Maps · key ${keyFingerprint(PUBLISHER_KEY)}`,
        undefined,
      ]);
    });

    it("shows Official with the publisher and the whole fingerprint for an official key", async () => {
      mockPackStore.inspectPack.mockImplementationOnce(
        async (bytes: Uint8Array): Promise<InspectedPack> => {
          const validation = manifestFromBytes(bytes);

          if (!validation.ok) throw new Error("bad fake pack");

          return {
            fingerprint: keyFingerprint(OFFICIAL_KEY),
            manifest: validation.manifest,
            packHash: await sha256Hex(bytes),
            publisherKey: OFFICIAL_KEY,
            size: bytes.length,
          };
        }
      );
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect([publisherLine(), unlistedLine()]).toStrictEqual([
        `Official · Sky Maps · key ${keyFingerprint(OFFICIAL_KEY)}`,
        NOT_LISTED_NOTE,
      ]);
      expect(
        container.querySelector(".screen .publisher .official")?.textContent
      ).toBe("Official");
    });

    it("shows an update of an installed app as one", async () => {
      const validation = validateManifest({ ...MANIFEST, version: "0.9.0" });

      if (validation.ok) {
        mockInstalled.set("star-chart", {
          grants: { "internet.hosts": false, storage: true },
          identity: "star-chart",
          installedAt: 1,
          manifest: validation.manifest,
          packHash: "0".repeat(64),
          source: "autonomi",
          updatedAt: 1,
          version: "0.9.0",
        });
      }
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect(text()).toContain("Update 0.9.0 to 1.0.0");
    });

    it("says after Accept that an update from an address updated the app", async () => {
      installStarChart("0.9.0");
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));
      await click(button("Accept"));

      expect(notice()).toBe("Star Chart was updated to 1.0.0.×");
    });

    it("says plainly that an older version replaces the one installed, and that the app's data stays", async () => {
      installStarChart("1.1.0");
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect(versionLine()).toMatch(
        /^Older version: 1\.0\.0 replaces 1\.1\.0 · /
      );
      expect(
        container.querySelector(".screen .older-version")?.textContent
      ).toBe(OLDER_VERSION_NOTE);
      expect(text()).not.toContain("Update 1.1.0 to 1.0.0");
    });

    it("says after Accept that the app was changed to the older version, never that it was updated", async () => {
      installStarChart("1.1.0");
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));
      await click(button("Accept"));

      expect(notice()).toBe(
        "Star Chart was changed to the older version 1.0.0.×"
      );
      expect(mockInstalled.get("star-chart")?.version).toBe("1.0.0");
    });

    it("calls the same version again a reinstall, on its screen and after Accept", async () => {
      installStarChart("1.0.0");
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect(versionLine()).toMatch(/^Reinstall version 1\.0\.0 · /);
      expect(container.querySelector(".screen .older-version")).toBeNull();

      await click(button("Accept"));

      expect(notice()).toBe("Star Chart was reinstalled.×");
    });

    it("says so before Accept when the app is installed at a newer version while its screen is up (the background install, say)", async () => {
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect(versionLine()).toMatch(/^Version 1\.0\.0 · /);

      installStarChart("1.1.0");
      act(() => {
        window.dispatchEvent(
          new CustomEvent("autonomi-apps-change", {
            detail: { change: "installed", identity: "star-chart" },
          })
        );
      });
      await settle();

      expect(versionLine()).toMatch(
        /^Older version: 1\.0\.0 replaces 1\.1\.0 · /
      );

      await click(button("Accept"));

      expect(notice()).toBe(
        "Star Chart was changed to the older version 1.0.0.×"
      );
    });

    it("names an older version that could not be stored as such", async () => {
      installStarChart("1.1.0");
      mockPackStore.installPackFromBytes.mockRejectedValueOnce(
        new Error("the pack is empty")
      );
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));
      await click(button("Accept"));

      expect(notice()).toBe(
        "Star Chart could not be changed to the older version 1.0.0: the pack is empty×"
      );
    });
  });

  describe("reinstalling an app of the OS snapshot (Restore files)", () => {
    it("downloads its pack from its address and shows its install screen, its switches as saved; Accept installs it and puts its settings and data back, its entry in Other Apps", async () => {
      const saved = await savedStarChart();

      await reinstall(saved);

      expect(mockDownloads[0].address).toBe(ADDRESS);

      await finishDownload(bytesOf(MANIFEST));

      expect(text()).toContain(FROM_SNAPSHOT_NOTE);

      await click(button("Accept"));

      expect(installOptions()).toMatchObject({
        expectedPublisherKey: PUBLISHER_KEY,
        grants: { "internet.hosts": false, storage: true },
        source: "autonomi",
        sourceRef: ADDRESS,
      });
      expect([
        mockPutBack.mock.calls[0]?.[0],
        appRestoreOutcomes().get("star-chart"),
      ]).toStrictEqual([
        saved,
        {
          state: "back",
          text: "Reinstalled. Its settings and data are back.",
        },
      ]);
      expect([
        notice()?.includes(
          "Star Chart is back from your OS snapshot. Its settings and data are back."
        ),
        mockFiles
          .get(join(START_MENU_PATH, "Other Apps", "Star Chart.url"))
          ?.includes("BaseURL=app-star-chart"),
      ]).toStrictEqual([true, true]);
    });

    it("refuses a pack at its address that is not the one the snapshot saved: nothing shown to Accept", async () => {
      await reinstall(await savedStarChart({ packHash: "f".repeat(64) }));
      await finishDownload(bytesOf(MANIFEST));

      expect(notice()).toContain(
        "Star Chart could not be reinstalled: the pack at its address is not the one the snapshot saved"
      );
      expect(appRestoreOutcomes().get("star-chart")).toStrictEqual({
        state: "failed",
        text: "Not reinstalled: the pack at its address is not the one the snapshot saved.",
      });
      expect(text()).not.toContain(FROM_SNAPSHOT_NOTE);
      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    });

    it("tells Restore files of a Deny, nothing installed or put back", async () => {
      await reinstall(await savedStarChart());
      await finishDownload(bytesOf(MANIFEST));
      await click(button("Deny"));

      expect(appRestoreOutcomes().get("star-chart")).toStrictEqual({
        state: "denied",
      });
      expect([
        mockPackStore.installPackFromBytes.mock.calls.length,
        mockPutBack.mock.calls.length,
      ]).toStrictEqual([0, 0]);
    });

    it("leaves the settings and data of an app installed meanwhile as they are", async () => {
      const saved = await savedStarChart();

      await reinstall(saved);
      await finishDownload(bytesOf(MANIFEST));
      installStarChart("1.0.0");
      await click(button("Accept"));

      expect(mockPutBack).not.toHaveBeenCalled();
      expect(appRestoreOutcomes().get("star-chart")).toMatchObject({
        state: "back",
        text: expect.stringContaining(
          "It was installed here already"
        ) as string,
      });
    });
  });

  describe("install from a pack file (Dev)", () => {
    it("shows the pack's own install screen with the file it came from", async () => {
      await render();
      await chooseFile(packFile(bytesOf(MANIFEST)));

      expect(mockPackStore.inspectPack).toHaveBeenCalledTimes(1);
      expect(container.querySelector(".screen .source")?.textContent).toBe(
        "From a file on this computer · star-chart.zip"
      );
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    });

    it("installs on Accept with source file and the file's name", async () => {
      await render();
      await chooseFile(packFile(bytesOf(MANIFEST)));
      await click(button("Accept"));

      expect(installOptions()).toStrictEqual({
        expectedPublisherKey: PUBLISHER_KEY,
        grants: { "internet.hosts": true, storage: true },
        source: "file",
        sourceRef: "star-chart.zip",
      });
      expect(text()).toContain("Star Chart is installed");
    });

    it("refuses an empty file without reading it as a pack", async () => {
      await render();
      await chooseFile(packFile(new Uint8Array(0), "empty.zip"));

      expect(mockPackStore.inspectPack).not.toHaveBeenCalled();
      expect(notice()).toContain(
        "The app in that file cannot be installed: the file is empty"
      );
    });
  });

  describe("refusals and cancel", () => {
    it("refuses text that is not an address without downloading", async () => {
      await render();
      await submitAddress("not an address");

      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(notice()).toBe(
        "That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f).×"
      );
    });

    it("stops the download on Cancel and installs nothing", async () => {
      await render();
      await submitAddress(ADDRESS);
      await click(button("Cancel"));

      expect(mockDownloads[0].options.signal?.aborted).toBe(true);
      expect(notice()).toBe("The download was cancelled.×");
      expect(panel()).toBeUndefined();
      expect(mockPackStore.inspectPack).not.toHaveBeenCalled();
    });

    it("says plainly why a download failed", async () => {
      await render();
      await submitAddress(ADDRESS);
      act(() =>
        mockDownloads[0].reject(
          Object.assign(new Error("Not found on the Autonomi network"), {
            name: "AutonomiDownloadError",
            reason: "not-found",
          })
        )
      );
      await settle();

      expect(notice()).toBe("Not found on the Autonomi network.×");
      expect(mockPackStore.inspectPack).not.toHaveBeenCalled();
    });

    it("refuses a pack that does not verify and keeps nothing", async () => {
      mockPackStore.inspectPack.mockRejectedValueOnce(
        packSignatureError("the pack's signature does not verify")
      );
      await render();
      await submitAddress(ADDRESS);
      await finishDownload(bytesOf(MANIFEST));

      expect(notice()).toBe(
        "The app at that address cannot be installed: the pack's signature does not verify×"
      );
      expect(container.querySelector("form.address")).not.toBeNull();
      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    });

    it("stops a download when the window closes", async () => {
      await render();
      await submitAddress(ADDRESS);

      act(() => root.unmount());

      expect(mockDownloads[0].options.signal?.aborted).toBe(true);

      root = createRoot(container);
    });
  });

  describe("catalog entries with an Autonomi address", () => {
    it("download from the network instead of /packs/", async () => {
      catalog = [await catalogEntry()];
      await render();
      await click(button("Install Space Cadet"));

      expect(container.querySelector(".screen .source")?.textContent).toBe(
        SOURCE_LINE
      );

      await click(button("Accept"));

      expect(panel()).toBe("Connecting to the Autonomi network…");

      await finishDownload(bytesOf(CATALOG_MANIFEST));

      expect([
        mockDownloads[0].options.connectTimeoutMs,
        mockDownloads[0].options.timeoutMs,
      ]).toStrictEqual([CATALOG_CONNECT_TIMEOUT_MS, undefined]);
      expect(fakeFetch.mock.calls.map(([url]) => url)).not.toContain(
        "/packs/space-cadet.zip"
      );
      expect(installOptions()).toStrictEqual({
        expectedIdentity: "space-cadet",
        grants: { pointerLock: true },
        source: "autonomi",
        sourceRef: ADDRESS,
      });
    });

    it("are refused when the bytes do not match the catalog's sha256", async () => {
      catalog = [await catalogEntry()];
      await render();
      await click(button("Install Space Cadet"));
      await click(button("Accept"));
      await finishDownload(bytesOf({ ...CATALOG_MANIFEST, version: "6.6.6" }));

      expect(notice()).toBe(
        "Space Cadet could not be installed: the pack from the Autonomi network does not match the catalog's checksum×"
      );
      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    });

    it("show the network's error for an app the OS does not ship", async () => {
      catalog = [await catalogEntry()];
      await render();
      await click(button("Install Space Cadet"));
      await click(button("Accept"));
      await failDownload();

      expect(notice()).toBe("Could not reach the Autonomi network.×");
      expect(fakeFetch.mock.calls.map(([url]) => url)).not.toContain(
        "/packs/space-cadet.zip"
      );
      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    });

    it("install an app the OS ships from its own copy first, signed by the catalog's key, without the network", async () => {
      catalog = [await catalogEntry(undefined, PUBLISHER_KEY)];
      shipCatalog();
      await render();
      await click(row("Space Cadet"));

      expect(publisherLine()).toBe(
        `Test Publisher · key ${keyFingerprint(PUBLISHER_KEY)}`
      );

      await click(button("Accept"));
      await settle();

      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(fakeFetch).toHaveBeenCalledWith("/packs/space-cadet.zip", {
        cache: "no-cache",
      });
      expect(installOptions()).toStrictEqual({
        expectedIdentity: "space-cadet",
        expectedPublisherKey: PUBLISHER_KEY,
        grants: { pointerLock: true },
        source: "bundled",
        sourceRef: "/packs/space-cadet.zip",
      });
      expect(text()).toContain("Space Cadet is installed");
    });

    it("install an app the OS ships from its address when its own copy cannot be used, and say so", async () => {
      const info = jest.spyOn(console, "info").mockImplementation(() => {
        // empty
      });

      try {
        catalog = [await catalogEntry(undefined, PUBLISHER_KEY)];
        mockPacks.delete("/packs/space-cadet.zip");
        shipCatalog();
        await render();
        await click(row("Space Cadet"));
        await click(button("Accept"));
        await settle();

        expect(mockDownloads[0].options).toMatchObject({
          connectTimeoutMs: CATALOG_CONNECT_TIMEOUT_MS,
        });
        expect(mockDownloads[0].options).not.toHaveProperty("timeoutMs");

        await finishDownload(bytesOf(CATALOG_MANIFEST));

        expect(installOptions()).toStrictEqual({
          expectedIdentity: "space-cadet",
          expectedPublisherKey: PUBLISHER_KEY,
          grants: { pointerLock: true },
          source: "autonomi",
          sourceRef: ADDRESS,
        });
        expect(info).toHaveBeenCalledWith(
          expect.stringContaining(
            "Space Cadet: the OS's own copy could not be used ("
          )
        );
        expect(text()).toContain("Space Cadet is installed");
      } finally {
        info.mockRestore();
      }
    });

    it("update an app the OS ships that is pinned to another key from its own copy only", async () => {
      const validation = validateManifest({
        ...CATALOG_MANIFEST,
        version: "0.9.0",
      });

      if (validation.ok) {
        mockInstalled.set("space-cadet", {
          grants: { pointerLock: true },
          identity: "space-cadet",
          installedAt: 1,
          manifest: validation.manifest,
          packHash: "0".repeat(64),
          publisherKey: OTHER_KEY,
          source: "bundled",
          updatedAt: 1,
          version: "0.9.0",
        });
      }
      catalog = [await catalogEntry(undefined, PUBLISHER_KEY)];
      shipCatalog();
      await render();
      await click(row("Space Cadet"));
      await click(button("Update"));
      await click(button("Accept"));

      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(installOptions()).toStrictEqual({
        expectedIdentity: "space-cadet",
        expectedPublisherKey: PUBLISHER_KEY,
        grants: { pointerLock: true },
        source: "bundled",
        sourceRef: "/packs/space-cadet.zip",
      });
    });

    it("are dropped when the address is malformed", async () => {
      catalog = [{ ...(await catalogEntry()), autonomi: "711c" }];
      await render();

      expect(text()).toContain("Other apps (0)");
    });
  });

  describe("an owner's upload over the copy the OS bundled", () => {
    it("is offered as an update, and its screen says the data stays", async () => {
      openedBundledCopy();
      await render();

      expect(row("Space Cadet").textContent).toContain("From its publisher");

      await click(row("Space Cadet"));

      expect(text()).toContain(
        "Version 1.0.0 · update from its publisher available"
      );

      await click(button("Update"));

      expect(publisherLine()).toBe(
        `Test Publisher · key ${keyFingerprint(PUBLISHER_KEY)}`
      );
      expect(
        container.querySelector(".screen .owner-release")?.textContent
      ).toBe(OWNER_RELEASE_NOTE);
      expect(text()).not.toContain("Reinstall");
    });

    it("installs from the owner's address with the owner's key and keeps the app's data", async () => {
      openedBundledCopy();
      await render();
      await click(row("Space Cadet"));
      await click(button("Update"));
      await click(button("Accept"));

      expect(mockDownloads.map(({ address }) => address)).toStrictEqual([
        ADDRESS,
      ]);

      await finishDownload(bytesOf(CATALOG_MANIFEST));

      expect(fakeFetch).not.toHaveBeenCalledWith(
        "/packs/space-cadet.zip",
        expect.anything()
      );
      expect(installOptions()).toStrictEqual({
        catalogOwner: true,
        expectedIdentity: "space-cadet",
        expectedPublisherKey: PUBLISHER_KEY,
        grants: { pointerLock: true },
        source: "autonomi",
        sourceRef: ADDRESS,
      });
      expect(mockFs.deletePath).not.toHaveBeenCalled();
      expect(notice()).toContain("Space Cadet was updated to 1.0.0.");
    });
  });
});
