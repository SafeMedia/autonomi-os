import { act } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AppStore, {
  OFFER_FAILURE_LABEL,
  TRY_AGAIN_LABEL,
} from "components/apps/AppStore";
import {
  IMPORTED_WAITING,
  NO_IMPORTED_APPS,
  NO_IMPORTED_LEFT,
} from "components/apps/AppStore/AppList";
import {
  type CatalogEntry,
  DEFAULT_APP_ICON,
  IMPORTED_APPS_WARNING,
  importedInstallNote,
  NOT_LISTED_NOTE,
  OFFERED_CATALOG_WARNING,
  OFFERED_LASTING_NOTE,
  parseCatalog,
  type StoreApp,
} from "components/apps/AppStore/functions";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import useAppStore, {
  alreadyFollowedText,
} from "components/apps/AppStore/useAppStore";
import {
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  SHARE_LABEL,
} from "components/apps/AutonomiBrowser/catalogLinks";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import {
  EMPTY_CATALOG_TEXT,
  MAX_APP_CATALOG_BYTES,
  MAX_APP_ICON_LENGTH,
  NO_APPS_TEXT,
  NOT_APP_CATALOG_TEXT,
} from "utils/apps/appCatalog";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { AUTONOMI_DOWNLOAD_ERROR_NAME } from "utils/apps/autonomiSource";
import { recordUploaded, resetSyncRecords } from "utils/apps/fileSync";
import {
  followedCatalogs,
  resetFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import {
  IMPORTED_CATALOGS_KEY,
  importedCatalogs,
  NO_ROOM_TEXT,
  TOO_LARGE_TO_KEEP_TEXT,
  TOO_MUCH_TEXT,
} from "utils/apps/importedCatalogs";
import type * as ListPointer from "utils/apps/listPointer";
import {
  type Grants,
  isNewerVersion,
  PERMISSION_KEYS,
  validateManifest,
} from "utils/apps/manifest";
import type * as PackStore from "utils/apps/packStore";
import {
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
  type InspectedPack,
  type InstalledApp,
} from "utils/apps/packStore";
import type * as Registry from "utils/apps/registry";
import { setBuiltInApps } from "utils/apps/registryState";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";
import { keyFingerprint, packSignatureError } from "utils/apps/signature";
import { MAX_PACK_BYTES, sha256Hex } from "utils/apps/zip";


type FakeInstallOptions = {
  expectedPublisherKey?: string;
  grants?: Grants;
  newerThanInstalled?: boolean;
  source: string;
  sourceRef?: string;
};
type DownloadOptions = AutonomiSource.AutonomiDownloadOptions;

const PUBLISHER_KEY = Buffer.alloc(32, 2).toString("base64url");
const OTHER_KEY = Buffer.alloc(32, 4).toString("base64url");
const CATALOG_ADDRESS = "c".repeat(64);
const SECOND_ADDRESS = "b".repeat(64);
const PACK_ADDRESS = "d".repeat(64);
const CATALOG_PATH = "/Users/Public/Documents/Catalogs/Jane's apps.json";
const LARGE_PATH = "/Users/Public/Documents/Catalogs/Everything.json";
const SECOND_PATH = "/Users/Public/Documents/Catalogs/Bob's apps.json";
const CATALOG_ICON = "data:image/png;base64,iVBORw0KGgo=";
const PACK_MANIFEST = {
  entry: "index.html",
  id: "cool-app",
  name: "Cool App",
  permissions: [{ key: "storage", reason: "Keeps your notes." }],
  publisher: "Jane",
  sdk: 1,
  version: "1.2.0",
};
const NEXT_MANIFEST = { ...PACK_MANIFEST, version: "1.3.0" };
const OS_COOL_APP = {
  autonomi: "e".repeat(64),
  id: PACK_MANIFEST.id,
  name: "Cool App (the OS's)",
  permissions: [],
  publisher: "Autonomi OS",
  shipped: false,
  version: "9.0.0",
};
const mockInstalled = new Map<string, InstalledApp>();
const mockFiles = new Map<string, string>();
const mockSizes = new Map<string, number>();
const mockNetwork = new Map<string, Uint8Array>();
const mockPointers = new Map<string, ListPointer.PointerState>();
const mockHeld = new Set<string>();
const mockWaiting: (() => void)[] = [];
const mockInstalledRead = { failing: false, held: false };
const mockOpen = jest.fn();
const mockPickFile = jest.fn();
const mockProcess: { current: { appStore?: AppStoreRequest } } = {
  current: {},
};
const mockProcessListeners = new Set<() => void>();
const mockProcessesActions = { closeWithTransition: jest.fn(), open: mockOpen };
const mockSigner = { key: PUBLISHER_KEY, signed: true };

const bytesOf = (value: unknown, length = 0): Uint8Array =>
  Uint8Array.from(Buffer.from(JSON.stringify(value).padEnd(length), "utf8"));

const PACK_SIZE = bytesOf(PACK_MANIFEST).length;

const manifestOf = (bytes: Uint8Array): ReturnType<typeof validateManifest> =>
  validateManifest(JSON.parse(Buffer.from(bytes).toString("utf8")));

const mockInspectPack = jest.fn(
  async (bytes: Uint8Array): Promise<InspectedPack> => {
    if (!mockSigner.signed) throw packSignatureError("the pack is not signed");

    const validation = manifestOf(bytes);

    if (!validation.ok) throw new Error(validation.errors.join("; "));

    return {
      fingerprint: keyFingerprint(mockSigner.key),
      manifest: validation.manifest,
      packHash: await sha256Hex(bytes),
      publisherKey: mockSigner.key,
      size: bytes.length,
    };
  }
);
const mockInstallPackFromBytes = jest.fn(
  async (
    bytes: Uint8Array,
    options: FakeInstallOptions
  ): Promise<InstalledApp> => {
    const validation = manifestOf(bytes);

    if (!validation.ok) throw new Error(validation.errors.join("; "));

    const previous = mockInstalled.get(validation.manifest.id);

    if (
      options.newerThanInstalled === true &&
      previous &&
      !isNewerVersion(validation.manifest.version, previous.version)
    ) {
      throw new Error(
        `the app is installed at version ${previous.version} now, which version ${validation.manifest.version} does not update`
      );
    }

    const record: InstalledApp = {
      grants: options.grants ?? {},
      identity: validation.manifest.id,
      installedAt: 1,
      manifest: validation.manifest,
      packHash: await sha256Hex(bytes),
      publisherKey: mockSigner.key,
      source: "autonomi",
      updatedAt: 2,
      version: validation.manifest.version,
    };

    mockInstalled.set(record.identity, record);

    return record;
  }
);
const mockGetInstalledApp = jest.fn(
  (identity: string): Promise<InstalledApp | undefined> =>
    Promise.resolve(mockInstalled.get(identity))
);
const mockDownloadFromAutonomi = jest.fn(
  (address: string, options: DownloadOptions): Promise<Uint8Array> =>
    new Promise((resolve, reject) => {
      const finish = (): void => {
        const bytes = mockNetwork.get(address);

        if (!bytes) reject(new Error("not on the network"));
        else if (
          options.maxBytes !== undefined &&
          bytes.length > options.maxBytes
        ) {
          reject(
            Object.assign(
              new Error(
                `The file at that address is larger than ${options.maxBytes} bytes, too large to download here`
              ),
              {
                name: AUTONOMI_DOWNLOAD_ERROR_NAME,
                reason: "too-large",
                size: bytes.length,
              }
            )
          );
        } else resolve(bytes);
      };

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
      if (mockHeld.has(address)) mockWaiting.push(finish);
      else finish();
    })
);

jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  APPS_CHANGED_EVENT: "autonomi-apps-change",
  clearAppData: () => Promise.resolve(),
  getInstalledApp: (identity: string) => mockGetInstalledApp(identity),
  inspectPack: (bytes: Uint8Array) => mockInspectPack(bytes),
  installPackFromBytes: (bytes: Uint8Array, options: FakeInstallOptions) =>
    mockInstallPackFromBytes(bytes, options),
  listInstalledApps: () =>
    new Promise<InstalledApp[]>((resolve, reject) => {
      const finish = (): void => {
        if (mockInstalledRead.failing) {
          reject(new Error("the apps database is closed"));
        } else resolve([...mockInstalled.values()]);
      };

      if (mockInstalledRead.held) mockWaiting.push(finish);
      else finish();
    }),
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
jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  ...jest.requireActual<typeof ListPointer>("utils/apps/listPointer"),
  readPointerState: (address: string) =>
    Promise.resolve(mockPointers.get(address)),
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcess: () => {
    const { useSyncExternalStore } =
      jest.requireActual<typeof ReactModule>("react");

    return useSyncExternalStore(
      (listener) => {
        mockProcessListeners.add(listener);

        return () => mockProcessListeners.delete(listener);
      },
      () => mockProcess.current
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>;
  },
  useProcessesActions: () =>
    mockProcessesActions as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
const mockFs = {
  deletePath: () => Promise.resolve(true),
  exists: (path: string) => Promise.resolve(mockFiles.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readdir: () => Promise.resolve([]),
  readFile: jest.fn(
    (path: string): Promise<Buffer> =>
      new Promise((resolve, reject) => {
        const finish = (): void => {
          const contents = mockFiles.get(path);

          if (contents === undefined) reject(new Error("ENOENT"));
          else resolve(Buffer.from(contents));
        };

        if (mockHeld.has(path)) mockWaiting.push(finish);
        else finish();
      })
  ),
  rmdir: () => Promise.resolve(true),
  stat: (path: string) => {
    const contents = mockFiles.get(path);

    return contents === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve({
          size: mockSizes.get(path) ?? Buffer.byteLength(contents),
        });
  },
  updateFolder: () => Promise.resolve(),
  writeFile: (path: string, data: Buffer | string) => {
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  },
};
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<{ __esModule: true; default: () => typeof mockPickFile }>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({ __esModule: true, default: () => mockPickFile })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

const catalogText = async (
  app: Record<string, unknown> = {},
  title = "Jane's apps"
): Promise<string> =>
  JSON.stringify({
    apps: [
      {
        appId: PACK_MANIFEST.id,
        id: "a-abcdefghijkl",
        publicKey: PUBLISHER_KEY,
        publisher: "Jane",
        sha256: await sha256Hex(bytesOf(PACK_MANIFEST)),
        source: { address: PACK_ADDRESS },
        title: PACK_MANIFEST.name,
        version: PACK_MANIFEST.version,
        ...app,
      },
    ],
    kind: "apps",
    title,
    version: 1,
  });

const publishCatalog = async (
  app: Record<string, unknown> = {},
  title = "Jane's apps",
  address = CATALOG_ADDRESS
): Promise<void> => {
  mockNetwork.set(
    address,
    Uint8Array.from(Buffer.from(await catalogText(app, title), "utf8"))
  );
};

const publishNextRelease = async (): Promise<void> => {
  mockNetwork.set(PACK_ADDRESS, bytesOf(NEXT_MANIFEST));
  await publishCatalog({
    icon: CATALOG_ICON,
    sha256: await sha256Hex(bytesOf(NEXT_MANIFEST)),
    title: "Cool App Deluxe",
    version: NEXT_MANIFEST.version,
  });
};

const LARGE_APP = {
  description: "d".repeat(1000),
  permissions: PERMISSION_KEYS.filter(
    (key) =>
      ![
        "files.types",
        "internet.hosts",
        "wallet.sign",
        "wallet.transact",
      ].includes(key)
  ).map((key) => ({ key, reason: "r".repeat(140) })),
};
const LARGE_ICON = "data:image/png;base64,".padEnd(MAX_APP_ICON_LENGTH, "A");

const generatedCatalog = (
  title: string,
  prefix: string,
  count: number,
  fields: Record<string, unknown>
): Uint8Array =>
  bytesOf({
    apps: Array.from({ length: count }, (_, index) => ({
      appId: `${prefix}-${index}`,
      publisher: "Jane",
      source: { address: PACK_ADDRESS },
      title: `App ${index}`,
      version: "1.0.0",
      ...fields,
    })),
    kind: "apps",
    title,
    version: 1,
  });

const installCoolApp = (
  publisherKey?: string,
  manifest: typeof PACK_MANIFEST = PACK_MANIFEST
): void => {
  const validation = validateManifest(manifest);

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  mockInstalled.set(PACK_MANIFEST.id, {
    grants: { storage: true },
    identity: PACK_MANIFEST.id,
    installedAt: 1,
    manifest: validation.manifest,
    packHash: "0".repeat(64),
    ...(publisherKey && { publisherKey }),
    source: "autonomi",
    updatedAt: 1,
    version: manifest.version,
  });
};

const importedRow = (entry: Partial<CatalogEntry> = {}): StoreApp => {
  const validation = validateManifest(NEXT_MANIFEST);

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  return {
    catalog: {
      autonomi: PACK_ADDRESS,
      id: PACK_MANIFEST.id,
      imported: {
        catalog: `address:${CATALOG_ADDRESS}`,
        catalogTitle: "Jane's apps",
      },
      manifest: validation.manifest,
      name: PACK_MANIFEST.name,
      publisher: "Jane",
      shipped: false,
      version: NEXT_MANIFEST.version,
      ...entry,
    },
    icon: DEFAULT_APP_ICON,
    id: PACK_MANIFEST.id,
    installed: mockInstalled.get(PACK_MANIFEST.id),
    name: PACK_MANIFEST.name,
    publisher: "Jane",
    state: mockInstalled.has(PACK_MANIFEST.id) ? "update" : "install",
    version: NEXT_MANIFEST.version,
  };
};

const probe: { store?: ReturnType<typeof useAppStore> } = {};

const StoreProbe: FC = () => {
  probe.store = useAppStore();

  return <p>{probe.store.notice}</p>;
};

let osCatalog: unknown;
let container: HTMLDivElement;
let root: Root;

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

const render = async (
  element: React.JSX.Element = <AppStore id="AppStore" />
): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>);
  });
  await settle();
};

const text = (): string => container.textContent ?? "";

const asClause = (sentence: string): string =>
  `${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}`;

const find = (selector: string): HTMLElement | undefined =>
  container.querySelector<HTMLElement>(selector) ?? undefined;

const textBox = (selector: string): HTMLInputElement | undefined =>
  container.querySelector<HTMLInputElement>(selector) ?? undefined;

const notice = (): string | undefined =>
  find('.notice[role="status"]')?.textContent ?? undefined;

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === label ||
      element.textContent === label
  );

  if (!match) throw new Error(`no button "${label}"`);

  return match;
};

const clickOn = async (element: Element | undefined): Promise<void> => {
  if (!(element instanceof HTMLElement)) throw new Error("nothing to click");

  act(() => element.click());
  await settle();
};

const click = (label: string): Promise<void> => clickOn(button(label));

const typeInto = (input: HTMLInputElement | undefined, value: string): void => {
  if (!input) throw new Error("no text box");

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const catalogBox = (): HTMLInputElement | undefined =>
  textBox(".add-catalog input");

const addByAddress = async (address: string): Promise<void> => {
  typeInto(catalogBox(), address);
  await clickOn(find(".add-catalog button[type=submit]"));
};

const installByAddress = async (address: string): Promise<void> => {
  typeInto(textBox("form.address:not(.add-catalog) input"), address);
  await clickOn(find("form.address:not(.add-catalog) button[type=submit]"));
};

const ask = async (appStore: AppStoreRequest): Promise<void> => {
  mockProcess.current = { appStore };
  await act(async () => {
    mockProcessListeners.forEach((listener) => listener());
    await Promise.resolve();
  });
  await settle();
};

const finishHeld = async (): Promise<void> => {
  act(() => {
    mockWaiting.splice(0).forEach((finish) => finish());
  });
  await settle();
};

const storageChanged = async (key?: string): Promise<void> => {
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  await settle();
};

const appsChanged = async (): Promise<void> => {
  act(() => {
    window.dispatchEvent(
      new CustomEvent<AppsChangeDetail>(APPS_CHANGED_EVENT, {
        detail: { change: "grants", identity: PACK_MANIFEST.id },
      })
    );
  });
  await settle();
};

const importedSection = (): string =>
  find("section.imported")?.textContent ?? "";

const row = (name: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll<HTMLButtonElement>("button.row")].find(
    (element) =>
      element.querySelector(".name")?.firstChild?.textContent === name
  );

const sectionOf = (name: string): string | undefined =>
  row(name)?.closest("section")?.querySelector("h3")?.textContent ?? undefined;

const catalogLine = (title: string): string | undefined =>
  [...container.querySelectorAll(".catalogs li")]
    .find((item) => item.querySelector(".name")?.textContent === title)
    ?.querySelector(".meta")?.textContent ?? undefined;

const catalogLines = (): string[] =>
  [...container.querySelectorAll(".catalogs li .meta")].map(
    ({ textContent }) => textContent ?? ""
  );

const UPDATE_OFFER = "Update the app catalog";

const offer = (label = "Add the app catalog"): HTMLElement | undefined =>
  find(`section[aria-label^="${label} “"]`);

const offerButton = (
  label: string,
  offered?: string
): HTMLButtonElement | undefined =>
  [...(offer(offered)?.querySelectorAll("button") ?? [])].find(
    (element) => element.textContent === label
  );

const offerText = (offered?: string): string | undefined =>
  offer(offered)?.querySelector("p")?.textContent ?? undefined;

const failure = (): HTMLElement | undefined =>
  find(`section[aria-label="${OFFER_FAILURE_LABEL}"]`);

const failureButton = (label: string): HTMLButtonElement | undefined =>
  [...(failure()?.querySelectorAll("button") ?? [])].find(
    (element) => element.textContent === label
  );

const saved = (): string[] =>
  [...mockFiles.keys()].filter((path) =>
    path.startsWith("/Users/Public/Documents/Catalogs/")
  );

describe("the App Store's imported apps", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    window.localStorage.clear();
    mockInstalled.clear();
    mockFiles.clear();
    mockSizes.clear();
    mockNetwork.clear();
    mockPointers.clear();
    mockHeld.clear();
    mockWaiting.length = 0;
    mockOpen.mockReset();
    mockPickFile.mockReset();
    mockInspectPack.mockClear();
    mockInstallPackFromBytes.mockClear();
    mockGetInstalledApp.mockClear();
    mockDownloadFromAutonomi.mockClear();
    mockFs.readFile.mockClear();
    mockProcess.current = {};
    delete probe.store;
    mockSigner.key = PUBLISHER_KEY;
    mockSigner.signed = true;
    mockInstalledRead.failing = false;
    mockInstalledRead.held = false;
    osCatalog = [];
    await publishCatalog();
    mockNetwork.set(PACK_ADDRESS, bytesOf(PACK_MANIFEST));
    globalThis.fetch = jest.fn((url: RequestInfo | URL) =>
      Promise.resolve(
        (typeof url === "string"
          ? url
          : url instanceof URL
            ? url.href
            : url.url) === "/packs/index.json" && osCatalog !== undefined
          ? ({
              json: () => Promise.resolve(osCatalog),
              ok: true,
              status: 200,
            } as Response)
          : ({ ok: false, status: 404 } as Response)
      )
    ) as typeof fetch;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    setBuiltInApps([]);
  });

  describe("imported apps", () => {
    it("are under a warning that they might be malicious, with a way to add a catalog, before any is added", async () => {
      await render();

      expect(importedSection()).toContain("Imported apps (0)");
      expect(importedSection()).toContain(IMPORTED_APPS_WARNING);
      expect(button("From a file…")).toBeDefined();
    });

    it("come from a catalog added by its Autonomi address, each saying which catalog lists it", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(notice()).toContain(
        "Added “Jane's apps”: 1 app under Imported apps."
      );
      expect(importedSection()).toContain("Imported apps (1)");
      expect(importedSection()).toContain("Cool App");
      expect(importedSection()).toContain("from Jane's apps");
    });

    it("come from a catalog file chosen in the OS's open dialog, and go when it is removed", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "From a file"));
      mockPickFile.mockResolvedValue([CATALOG_PATH]);
      await render();
      await click("From a file…");

      expect(mockPickFile).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "open", types: [".json"] })
      );
      expect(importedSection()).toContain("Cool App");

      await click("Remove From a file");

      expect(importedSection()).toContain("Imported apps (0)");
      expect(notice()).toContain("Its apps that are installed stay installed.");
    });

    it("are left as they are when the open dialog is closed with nothing chosen", async () => {
      mockPickFile.mockResolvedValue([]);
      await render();
      await click("From a file…");

      expect(notice()).toBeUndefined();
      expect(mockFs.readFile).not.toHaveBeenCalled();
      expect(importedSection()).toContain("Imported apps (0)");
    });

    it("leave out an app the OS lists itself, saying how many are hidden", async () => {
      osCatalog = [OS_COOL_APP];
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(importedSection()).toContain("Imported apps (0)");
      expect(importedSection()).toContain("1 hidden (the OS lists it itself)");
    });

    it("leave out an app the OS ships, though its own list does not name it", async () => {
      setBuiltInApps(
        parseCatalog([
          {
            file: "cool-app.zip",
            id: PACK_MANIFEST.id,
            name: "Cool App (the OS's)",
            permissions: [],
            publisher: "Autonomi OS",
            sha256: "0".repeat(64),
            size: 1,
            version: "9.0.0",
          },
        ]).map((entry) => ({ entry }))
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(importedSection()).toContain("Imported apps (0)");
      expect(catalogLine("Jane's apps")).toContain(
        "1 hidden (the OS lists it itself)"
      );
      expect(row("Cool App")).toBeUndefined();
    });

    it("of an id two catalogs list come from the one added first, and the other says so", async () => {
      await publishCatalog(
        { title: "Cool App by Bob" },
        "Bob's apps",
        SECOND_ADDRESS
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await addByAddress(SECOND_ADDRESS);

      expect(importedSection()).toContain("Imported apps (1)");
      expect(row("Cool App")?.textContent).toContain("from Jane's apps");
      expect(row("Cool App by Bob")).toBeUndefined();
      expect(catalogLine("Bob's apps")).toContain(
        "1 listed by a catalog added before"
      );
    });

    it("of an id two catalogs list stay the first one's when either is added again, each in its place", async () => {
      await publishCatalog(
        { title: "Cool App by Bob" },
        "Bob's apps",
        SECOND_ADDRESS
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await addByAddress(SECOND_ADDRESS);
      await addByAddress(SECOND_ADDRESS);

      const secondAgain = {
        notice: notice(),
        row: row("Cool App")?.textContent,
      };

      await addByAddress(CATALOG_ADDRESS);

      expect(secondAgain).toStrictEqual({
        notice: expect.stringContaining(
          "Updated “Bob's apps”: 0 apps under Imported apps (1 listed by a catalog added before)."
        ) as unknown,
        row: expect.stringContaining("from Jane's apps") as unknown,
      });
      expect(notice()).toContain(
        "Updated “Jane's apps”: 1 app under Imported apps."
      );
      expect(row("Cool App")?.textContent).toContain("from Jane's apps");
      expect(catalogLine("Bob's apps")).toContain(
        "1 listed by a catalog added before"
      );
    });
  });

  describe("the OS's own list of apps", () => {
    it("lists none of the catalogs' apps until it is read, and says so", async () => {
      osCatalog = undefined;
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(notice()).toContain(
        "Added “Jane's apps”: its app is listed under Imported apps once the OS has read its own list of apps and the apps installed, but for any the OS lists itself or that is installed already."
      );
      expect(importedSection()).toContain("Imported apps (0)");
      expect(importedSection()).toContain(IMPORTED_WAITING);
      expect(catalogLine("Jane's apps")).toBe(
        "1 app · Autonomi cccccccc…cccccccc"
      );

      osCatalog = [];
      await click("Refresh");

      expect(importedSection()).toContain("Imported apps (1)");
    });

    it("hides an app it listed even after a later read of it fails", async () => {
      osCatalog = [OS_COOL_APP];
      await render();
      await addByAddress(CATALOG_ADDRESS);
      osCatalog = undefined;
      await click("Refresh");

      expect(find('[role="alert"]')?.textContent).toBe(
        "The list of available apps could not be loaded."
      );
      expect(importedSection()).toContain("Imported apps (0)");
      expect(catalogLine("Jane's apps")).toContain(
        "1 hidden (the OS lists it itself)"
      );
    });

    it.each([
      ["an object", {}],
      ["a string", "Not Found"],
    ])(
      "lists none of the catalogs' apps when it answers with %s, not a list of apps, and says it could not be loaded",
      async (_, body) => {
        osCatalog = body;
        await render();
        await addByAddress(CATALOG_ADDRESS);

        expect(find('[role="alert"]')?.textContent).toBe(
          "The list of available apps could not be loaded."
        );
        expect(importedSection()).toContain("Imported apps (0)");
        expect(importedSection()).toContain(IMPORTED_WAITING);
        expect(row("Cool App")).toBeUndefined();
      }
    );

    it("hides an app it listed even after a later read answers with something that is not a list", async () => {
      osCatalog = [OS_COOL_APP];
      await render();
      await addByAddress(CATALOG_ADDRESS);
      osCatalog = {};
      await click("Refresh");

      expect(find('[role="alert"]')?.textContent).toBe(
        "The list of available apps could not be loaded."
      );
      expect(catalogLine("Jane's apps")).toContain(
        "1 hidden (the OS lists it itself)"
      );
      expect(row("Cool App")).toBeUndefined();
    });

    it("hides an app of an id it names in an entry that cannot be read, which the catalog's line counts hidden", async () => {
      osCatalog = [{ id: PACK_MANIFEST.id, name: "Cool App (the OS's)" }];
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(importedSection()).toContain("Imported apps (0)");
      expect(catalogLine("Jane's apps")).toBe(
        "1 app · 1 hidden (the OS lists it itself) · Autonomi cccccccc…cccccccc"
      );
      expect(row("Cool App")).toBeUndefined();
    });
  });

  describe("the apps installed, as the pack store reads them", () => {
    it("are read once before any of the catalogs' apps is listed, as Imported apps says", async () => {
      mockInstalledRead.failing = true;
      await render();
      await addByAddress(CATALOG_ADDRESS);

      const unread = {
        hint: importedSection(),
        notice: notice(),
        row: row("Cool App"),
      };

      mockInstalledRead.failing = false;
      await click("Refresh");

      expect(unread).toStrictEqual({
        hint: expect.stringContaining(IMPORTED_WAITING) as unknown,
        notice: expect.stringContaining(
          "Added “Jane's apps”: its app is listed under Imported apps once the OS has read its own list of apps and the apps installed"
        ) as unknown,
        row: undefined,
      });
      expect(importedSection()).toContain("Imported apps (1)");
      expect(sectionOf("Cool App")).toBe("Imported apps (1)");
    });

    it("stay as read last when a later read fails: an app installed is never listed as a catalog's new one", async () => {
      installCoolApp(PUBLISHER_KEY);
      await render();
      await addByAddress(CATALOG_ADDRESS);
      mockInstalledRead.failing = true;
      await appsChanged();

      expect(notice()).toContain(
        "Installed apps could not be read: the apps database is closed"
      );
      expect(sectionOf("Cool App")).toBe("Installed (1)");
      expect(importedSection()).toContain("Imported apps (0)");
      expect(catalogLine("Jane's apps")).toBe(
        "1 app · 1 installed · Autonomi cccccccc…cccccccc"
      );
    });
  });

  describe("adding a catalog", () => {
    it("downloads a catalog with a catalog file's limit, 4 MiB, and an app's pack with a pack's", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      expect(mockDownloadFromAutonomi).toHaveBeenNthCalledWith(
        1,
        CATALOG_ADDRESS,
        expect.objectContaining({
          maxBytes: 4 * 1024 ** 2,
          signal: expect.any(AbortSignal) as unknown,
        })
      );
      expect(mockDownloadFromAutonomi).toHaveBeenNthCalledWith(
        2,
        PACK_ADDRESS,
        expect.objectContaining({ maxBytes: MAX_PACK_BYTES })
      );
    });

    it("keeps the address typed when the catalog cannot be added, and empties its box once one is", async () => {
      await render();
      await addByAddress("e".repeat(64));

      const failed = { box: catalogBox()?.value, notice: notice() };

      await addByAddress(CATALOG_ADDRESS);

      expect(failed).toStrictEqual({
        box: "e".repeat(64),
        notice: expect.stringContaining(
          "The app catalog could not be added: not on the network"
        ) as unknown,
      });
      expect(catalogBox()?.value).toBe("");
      expect(importedSection()).toContain("Imported apps (1)");
    });

    it("says how many more apps its file listed were left out, in its notice and its line", async () => {
      const valid = JSON.parse(await catalogText()) as { apps: unknown[] };

      mockNetwork.set(
        CATALOG_ADDRESS,
        Uint8Array.from(
          Buffer.from(
            JSON.stringify({
              ...valid,
              apps: [...valid.apps, { appId: "Not An Id", source: {} }],
            }),
            "utf8"
          )
        )
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(notice()).toContain(
        "Added “Jane's apps”: 1 app under Imported apps (1 more left out)."
      );
      expect(catalogLine("Jane's apps")).toContain("1 app · 1 more left out");
    });

    it("says so when the browser has no room left to keep it", async () => {
      const setItem = jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new DOMException("full", "QuotaExceededError");
        });

      try {
        await render();
        await addByAddress(CATALOG_ADDRESS);
      } finally {
        setItem.mockRestore();
      }

      expect(notice()).toContain(
        `The app catalog could not be added: ${asClause(NO_ROOM_TEXT)}`
      );
      expect(importedSection()).toContain("Imported apps (0)");
    });

    it.each([
      [
        "chosen in the open dialog",
        async (): Promise<void> => {
          mockPickFile.mockResolvedValue([LARGE_PATH]);
          await click("From a file…");
        },
      ],
      [
        "the store is asked to add",
        (): Promise<void> => ask({ catalog: LARGE_PATH }),
      ],
    ])(
      "refuses a file larger than 4 MB by its size, without reading it: one %s",
      async (_, add) => {
        mockFiles.set(LARGE_PATH, await catalogText());
        mockSizes.set(LARGE_PATH, 4 * 1024 ** 2 + 1);
        await render();
        await add();

        expect(notice()).toContain(
          "The app catalog could not be added: the file is larger than 4 MB"
        );
        expect(mockFs.readFile).not.toHaveBeenCalledWith(LARGE_PATH);
        expect(offer()).toBeUndefined();
        expect(importedSection()).toContain("Imported apps (0)");
      }
    );

    it.each([
      [
        "lists no app that can be installed",
        [{ title: "Cool App" }],
        NO_APPS_TEXT,
      ],
      ["lists no apps", [], EMPTY_CATALOG_TEXT],
    ])(
      "says why a catalog that %s cannot be added, whole, in its reader's own words",
      async (_, apps, reason) => {
        mockNetwork.set(
          CATALOG_ADDRESS,
          bytesOf({ apps, kind: "apps", title: "Jane's apps", version: 1 })
        );
        await render();
        await addByAddress(CATALOG_ADDRESS);

        expect(notice()).toContain(
          `The app catalog could not be added: ${asClause(reason)}`
        );
        expect(importedCatalogs()).toStrictEqual([]);
      }
    );

    it("refuses a catalog too large to keep on its own, even without its apps' icons", async () => {
      mockNetwork.set(
        CATALOG_ADDRESS,
        generatedCatalog("Everything", "app", 300, {
          ...LARGE_APP,
          icon: CATALOG_ICON,
        })
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(notice()).toContain(
        `The app catalog could not be added: ${asClause(TOO_LARGE_TO_KEEP_TEXT)}`
      );
      expect(importedCatalogs()).toStrictEqual([]);
    });

    it("refuses a catalog that fits on its own but not with the catalogs kept, and adds it once one is removed", async () => {
      mockNetwork.set(
        CATALOG_ADDRESS,
        generatedCatalog("Jane's apps", "jane", 130, LARGE_APP)
      );
      mockNetwork.set(
        SECOND_ADDRESS,
        generatedCatalog("Bob's apps", "bob", 130, {
          ...LARGE_APP,
          icon: CATALOG_ICON,
        })
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await addByAddress(SECOND_ADDRESS);

      const refused = {
        kept: importedCatalogs().map(({ title }) => title),
        notice: notice(),
      };

      await click("Remove Jane's apps");
      await addByAddress(SECOND_ADDRESS);

      expect(refused).toStrictEqual({
        kept: ["Jane's apps"],
        notice: expect.stringContaining(
          `The app catalog could not be added: ${asClause(TOO_MUCH_TEXT)}`
        ) as unknown,
      });
      expect(notice()).toContain(
        "Added “Bob's apps”: 130 apps under Imported apps."
      );
    });

    it("keeps a catalog without its apps' icons when only that makes it fit, and says so", async () => {
      mockNetwork.set(
        CATALOG_ADDRESS,
        generatedCatalog("Pictures", "picture", 20, { icon: LARGE_ICON })
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(notice()).toContain(
        "Added “Pictures”: 20 apps under Imported apps (its apps' icons not kept, to make it fit)."
      );
      expect(importedSection()).toContain("Imported apps (20)");
      expect(
        importedCatalogs()[0]?.apps.filter(({ icon }) => icon !== undefined)
      ).toStrictEqual([]);
    });
  });

  describe("installing an imported app", () => {
    it("downloads its pack and shows the pack's own permissions and key, with the warning, before anything is stored", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      expect(text()).toContain(importedInstallNote("Jane's apps"));
      expect(text()).toContain("The app says: Keeps your notes.");
      expect(text()).toContain(`key ${keyFingerprint(PUBLISHER_KEY)}`);
      expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
    });

    it("shows the pack's own name, publisher and key, never the catalog's", async () => {
      mockSigner.key = OTHER_KEY;
      await publishCatalog({
        publicKey: undefined,
        publisher: "Autonomi Foundation",
        sha256: undefined,
        title: "Totally Safe App",
      });
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Totally Safe App");

      expect(find(".screen h2")?.textContent).toBe("Cool App");
      expect(find(".screen .publisher")?.textContent).toBe(
        `Jane · key ${keyFingerprint(OTHER_KEY)}`
      );
      expect(text()).not.toContain("Totally Safe App");
      expect(text()).not.toContain("Autonomi Foundation");
      expect(text()).toContain(importedInstallNote("Jane's apps"));
    });

    it("installs the pack reviewed, from its address and pinned to the key shown, on Accept", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");
      await click("Accept");

      expect(mockInstallPackFromBytes).toHaveBeenCalledWith(
        bytesOf(PACK_MANIFEST),
        expect.objectContaining({
          expectedPublisherKey: PUBLISHER_KEY,
          source: "autonomi",
          sourceRef: PACK_ADDRESS,
        })
      );
      expect(text()).toContain("Cool App is installed");
    });

    it.each([
      [
        "its bytes do not hash to the catalog's sha256",
        { sha256: "0".repeat(64) },
        "its SHA-256 differs",
      ],
      [
        "the pack is another app than the catalog says",
        { appId: "other-app" },
        "is another app (cool-app)",
      ],
    ])("is refused when %s", async (_, app, reason) => {
      await publishCatalog(app);
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click(`Install ${PACK_MANIFEST.name}`);

      expect(notice()).toContain(reason);
      expect(text()).not.toContain("Accept");
    });

    it("is refused when the pack is signed with another key than the catalog lists", async () => {
      mockSigner.key = OTHER_KEY;
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      expect(notice()).toContain(
        "signed with another key than its catalog lists"
      );
      expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
    });

    it.each([
      ["a newer", NEXT_MANIFEST.version],
      ["an older", "1.1.0"],
    ])(
      "is refused when its catalog lists %s version than the pack's own, with nothing to accept",
      async (_, version) => {
        await publishCatalog({ version });
        await render();
        await addByAddress(CATALOG_ADDRESS);
        await click("Install Cool App");

        expect(notice()).toContain(
          `Cool App cannot be installed: the pack at its address is version 1.2.0, not the ${version} its catalog lists`
        );
        expect(find(".screen")).toBeUndefined();
        expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
      }
    );

    it("is refused when its catalog lists a size of 0, which no pack has, saying the pack's own", async () => {
      const pack = bytesOf(PACK_MANIFEST, 1500);

      mockNetwork.set(PACK_ADDRESS, pack);
      await publishCatalog({ sha256: await sha256Hex(pack), size: 0 });
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      expect(notice()).toContain(
        "Cool App cannot be installed: the pack at its address is 1,500 bytes, not the 0 its catalog lists"
      );
      expect(mockInspectPack).not.toHaveBeenCalled();
    });

    it("downloads its pack no larger than the size its catalog lists, and reviews it when it is that size", async () => {
      await publishCatalog({ size: PACK_SIZE });
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      expect(mockDownloadFromAutonomi).toHaveBeenLastCalledWith(
        PACK_ADDRESS,
        expect.objectContaining({ maxBytes: PACK_SIZE })
      );
      expect(text()).toContain("The app says: Keeps your notes.");
    });

    it.each([
      ["1 byte, when its catalog lists 0", 0, 1],
      [
        "2 GiB, a pack's own, when its catalog lists more",
        3 * 1024 ** 3,
        MAX_PACK_BYTES,
      ],
    ])("downloads its pack with a limit of %s", async (_, size, maxBytes) => {
      await publishCatalog({ size });
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      expect(mockDownloadFromAutonomi).toHaveBeenLastCalledWith(
        PACK_ADDRESS,
        expect.objectContaining({ maxBytes })
      );
    });

    it.each([
      ["smaller", 1501, "1,501"],
      ["larger", 1499, "1,499"],
    ])(
      "is refused when its pack is %s than the size its catalog lists, saying both",
      async (_, size, listed) => {
        const pack = bytesOf(PACK_MANIFEST, 1500);

        mockNetwork.set(PACK_ADDRESS, pack);
        await publishCatalog({ sha256: await sha256Hex(pack), size });
        await render();
        await addByAddress(CATALOG_ADDRESS);
        await click("Install Cool App");

        expect(notice()).toContain(
          `Cool App cannot be installed: the pack at its address is 1,500 bytes, not the ${listed} its catalog lists`
        );
        expect(find(".screen")).toBeUndefined();
        expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
      }
    );

    it("is refused when its pack does not verify, with nothing to accept", async () => {
      mockSigner.signed = false;
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      expect(notice()).toContain(
        "Cool App cannot be installed: the pack is not signed"
      );
      expect(find(".screen")).toBeUndefined();
      expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
    });

    it.each([
      ["the OS lists an app of its id itself", [OS_COOL_APP]],
      ["the OS's own list of apps cannot be read", undefined],
    ])("is refused before any download when %s", async (_, listed) => {
      osCatalog = listed;
      await render(<StoreProbe />);
      await act(async () => {
        await probe.store?.reviewImported(importedRow());
      });

      expect(probe.store?.notice).toBe(
        "Cool App cannot be installed: the OS lists an app of this id itself, or has not read its own list of apps yet"
      );
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("stops on Cancel during its download, saying so, with nothing to accept", async () => {
      mockHeld.add(PACK_ADDRESS);
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      const downloading = find("section.download p")?.textContent;

      await clickOn(find("section.download button"));

      expect(downloading).toBe("Connecting to the Autonomi network…");
      expect(notice()).toContain("The download was cancelled.");
      expect(find("section.download")).toBeUndefined();
      expect(find(".screen")).toBeUndefined();
      expect(mockInspectPack).not.toHaveBeenCalled();
    });

    it("is never drawn from its catalog when the store is asked to open at it: its row starts the review", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await ask({ app: PACK_MANIFEST.id });

      expect({
        downloads: mockDownloadFromAutonomi.mock.calls.length,
        screens: container.querySelectorAll(".screen").length,
        title: find("header h2")?.textContent,
      }).toStrictEqual({ downloads: 1, screens: 0, title: "Apps" });

      await clickOn(row("Cool App"));

      expect(mockDownloadFromAutonomi).toHaveBeenLastCalledWith(
        PACK_ADDRESS,
        expect.anything()
      );
      expect(text()).toContain(importedInstallNote("Jane's apps"));
      expect(text()).toContain("The app says: Keeps your notes.");
    });

    it("reads the app again first, and is refused when another publisher's app of its id was installed elsewhere since its row was read", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      installCoolApp(OTHER_KEY);
      await click("Install Cool App");

      expect(mockGetInstalledApp).toHaveBeenCalledWith(PACK_MANIFEST.id);
      expect(notice()).toContain(
        "Cool App cannot be installed: the pack is signed with another key than the installed app, so it cannot update it"
      );
      expect(find(".screen")).toBeUndefined();
    });

    it.each([
      ["its pack's", "2.0.0-beta", PACK_MANIFEST.version],
      ["the installed app's", NEXT_MANIFEST.version, "1.2.0-beta"],
    ])(
      "is refused, saying which versions can be told newer, when the app was installed elsewhere since its row was read and %s version is not of whole numbers and dots",
      async (_, version, installedVersion) => {
        const pack = bytesOf({ ...PACK_MANIFEST, version });

        mockNetwork.set(PACK_ADDRESS, pack);
        await publishCatalog({ sha256: await sha256Hex(pack), version });
        await render();
        await addByAddress(CATALOG_ADDRESS);
        installCoolApp(PUBLISHER_KEY, {
          ...PACK_MANIFEST,
          version: installedVersion,
        });
        await click("Install Cool App");

        expect(notice()).toContain(
          `Cool App cannot be installed: the pack is version ${version} and the installed app ${installedVersion}: only versions of whole numbers and dots, such as 1.2.0, can be told newer`
        );
        expect(text()).not.toContain("Accept");
      }
    );

    it("is never done by the store's install, which takes only the OS's own entries: nothing is downloaded or stored", async () => {
      mockNetwork.set(PACK_ADDRESS, bytesOf(NEXT_MANIFEST));

      const app = importedRow({
        sha256: await sha256Hex(bytesOf(NEXT_MANIFEST)),
      });

      await render(<StoreProbe />);
      await act(async () => {
        await probe.store?.install(app, {});
      });

      expect(probe.store?.notice).toBe(
        "Cool App could not be installed: listed by a catalog you added"
      );
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
    });
  });

  describe("updating an installed app from a catalog", () => {
    it("is offered when the catalog names the key the app is pinned to and a newer version: its row says Update, with the app's own name and icon", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(row("Cool App")?.querySelector(".badge")?.textContent).toBe(
        "Update 1.3.0"
      );
      expect(
        row("Cool App")?.querySelector<HTMLImageElement>("img")?.dataset.icon
      ).toBe(DEFAULT_APP_ICON);
      expect(text()).not.toContain("Cool App Deluxe");
    });

    it("is counted as an update, not as an imported app: the notice and the catalog's line say so", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(notice()).toContain(
        "Added “Jane's apps”: 1 update for an installed app."
      );
      expect(importedSection()).toContain("Imported apps (0)");
      expect(catalogLine("Jane's apps")).toContain(
        "1 update for an installed app"
      );
    });

    it("is offered by a newer copy of the catalog at its new address, though the copy added first lists the app as installed", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishCatalog(
        {
          sha256: await sha256Hex(bytesOf(NEXT_MANIFEST)),
          version: NEXT_MANIFEST.version,
        },
        "Jane's apps",
        SECOND_ADDRESS
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await addByAddress(SECOND_ADDRESS);

      expect(notice()).toContain(
        "Added “Jane's apps”: 1 update for an installed app."
      );
      expect(row("Cool App")?.querySelector(".badge")?.textContent).toBe(
        "Update 1.3.0"
      );
      expect(sectionOf("Cool App")).toBe("Installed (1)");
      expect(catalogLines()).toStrictEqual([
        "1 app · 1 installed · Autonomi cccccccc…cccccccc",
        "1 app · 1 update for an installed app · Autonomi bbbbbbbb…bbbbbbbb",
      ]);
    });

    it("downloads the pack on Update in the app's details, and shows the pack's own update screen with the warning", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      await click("Update");

      expect(mockDownloadFromAutonomi).toHaveBeenLastCalledWith(
        PACK_ADDRESS,
        expect.objectContaining({ maxBytes: MAX_PACK_BYTES })
      );
      expect(text()).toContain("Update 1.2.0 to 1.3.0");
      expect(text()).toContain(importedInstallNote("Jane's apps"));
      expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
    });

    it("updates the app on Accept, from its address and pinned to the key shown", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      await click("Update");
      await click("Accept");

      expect(mockInstallPackFromBytes).toHaveBeenCalledWith(
        bytesOf(NEXT_MANIFEST),
        expect.objectContaining({
          expectedPublisherKey: PUBLISHER_KEY,
          source: "autonomi",
          sourceRef: PACK_ADDRESS,
        })
      );
      expect(notice()).toContain("Cool App was updated to 1.3.0.");
    });

    it("says the version it stored once the app is updated, though the apps installed cannot be read again then", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      await click("Update");
      mockInstalledRead.failing = true;
      await click("Accept");

      expect(mockInstalled.get(PACK_MANIFEST.id)?.version).toBe("1.3.0");
      expect(notice()).toContain("Cool App was updated to 1.3.0.");
    });

    it("goes back to the app's details on Deny, not to the list", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      await click("Update");
      await click("Deny");

      expect(find("header h2")?.textContent).toBe("Cool App");
      expect(text()).toContain("Version 1.2.0 · update to 1.3.0 available");
      expect(mockInstallPackFromBytes).not.toHaveBeenCalled();
    });

    it("stops Update all at the pack's own update screen, with the warning, and installs it on Accept", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Update all (1)");

      expect(find(".update-all p")?.textContent).toBe(
        "Updating 1 of 1: Cool App. Waiting for your OK on its install screen: it comes from a catalog you added."
      );
      expect(text()).toContain(importedInstallNote("Jane's apps"));
      expect(mockInstallPackFromBytes).not.toHaveBeenCalled();

      await click("Accept");

      expect(mockInstallPackFromBytes).toHaveBeenCalledWith(
        bytesOf(NEXT_MANIFEST),
        expect.objectContaining({
          expectedPublisherKey: PUBLISHER_KEY,
          newerThanInstalled: true,
          source: "autonomi",
          sourceRef: PACK_ADDRESS,
        })
      );
      expect({
        heading: find("header h2")?.textContent,
        notice: notice(),
      }).toStrictEqual({
        heading: "Apps",
        notice: "1 app updated.×",
      });
    });

    it("is refused when the catalog dresses an older release as the update: the pack is not the version it lists", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishCatalog({ version: NEXT_MANIFEST.version });
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      await click("Update");

      expect(notice()).toContain(
        "Cool App cannot be updated: the pack at its address is version 1.2.0, not the 1.3.0 its catalog lists"
      );
      expect(find("header h2")?.textContent).toBe("Cool App");
      expect(text()).not.toContain("Accept");
    });

    it.each([
      ["an older version", { version: "1.1.0" }, PUBLISHER_KEY],
      [
        "a newer version under another key",
        { publicKey: OTHER_KEY, version: "1.3.0" },
        PUBLISHER_KEY,
      ],
      [
        "a newer version naming no key, of an app installed before packs were signed",
        { publicKey: undefined, version: "1.3.0" },
        undefined,
      ],
    ])("is not offered for %s", async (_, app, pinned) => {
      installCoolApp(pinned);
      await publishCatalog({ ...app, sha256: undefined });
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(row("Cool App")?.querySelector(".badge")).toBeNull();
      expect(catalogLine("Jane's apps")).toContain("1 installed");
      expect(importedSection()).toContain("Imported apps (0)");
    });

    it("is not offered for another publisher's app of the same id, whose row keeps its own name and icon", async () => {
      installCoolApp(OTHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);

      expect(
        row("Cool App")?.querySelector<HTMLImageElement>("img")?.dataset.icon
      ).toBe(DEFAULT_APP_ICON);
      expect(text()).not.toContain("Cool App Deluxe");
      expect(catalogLine("Jane's apps")).toContain("1 installed");
      expect(importedSection()).toContain(NO_IMPORTED_LEFT);
    });

    it("refuses a pack signed with another key than the app is pinned to, before any update screen", async () => {
      installCoolApp(PUBLISHER_KEY);
      mockSigner.key = OTHER_KEY;
      mockNetwork.set(PACK_ADDRESS, bytesOf(NEXT_MANIFEST));
      await render(<StoreProbe />);
      await act(async () => {
        await probe.store?.reviewImported(importedRow());
      });

      expect(mockInspectPack).toHaveBeenCalledTimes(1);
      expect(probe.store?.notice).toBe(
        "Cool App cannot be updated: the pack is signed with another key than the installed app, so it cannot update it"
      );
      expect(probe.store?.pending).toBeUndefined();
      expect(probe.store?.view).toStrictEqual({ kind: "list" });
    });

    it("reads the app again first, and is refused when it was updated elsewhere since its row was read: the pack is not newer", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      installCoolApp(PUBLISHER_KEY, NEXT_MANIFEST);
      await click("Update");

      expect(mockGetInstalledApp).toHaveBeenCalledWith(PACK_MANIFEST.id);
      expect(notice()).toContain(
        "Cool App cannot be updated: the pack is version 1.3.0, not newer than the installed 1.3.0"
      );
      expect(text()).not.toContain("Accept");
    });

    it("is refused when the app was installed again under another key elsewhere since its row was read", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      installCoolApp(OTHER_KEY);
      await click("Update");

      expect(notice()).toContain(
        "Cool App cannot be updated: the pack is signed with another key than the installed app, so it cannot update it"
      );
      expect(text()).not.toContain("Accept");
    });

    it("is refused when the pack store cannot read the app again, as the list may be out of date", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      mockGetInstalledApp.mockRejectedValueOnce(
        new Error("the apps database is closed")
      );
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      await click("Update");

      expect(notice()).toContain(
        "Cool App cannot be updated: the apps installed could not be read"
      );
      expect(text()).not.toContain("Accept");
    });

    it("is reviewed as a first install when the app was uninstalled elsewhere since its row was read, the list catching up", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      mockInstalled.delete(PACK_MANIFEST.id);
      await click("Update");

      expect(text()).toContain("Version 1.3.0");
      expect(text()).not.toContain("Update 1.2.0 to 1.3.0");
      expect(text()).toContain(importedInstallNote("Jane's apps"));
    });

    it("asks the pack store to update only an older version, as it is installed when the pack is stored", async () => {
      installCoolApp(PUBLISHER_KEY);
      await publishNextRelease();
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await clickOn(row("Cool App"));
      await click("Update");
      installCoolApp(PUBLISHER_KEY, { ...PACK_MANIFEST, version: "1.4.0" });
      await click("Accept");

      expect(mockInstallPackFromBytes).toHaveBeenCalledWith(
        bytesOf(NEXT_MANIFEST),
        expect.objectContaining({ newerThanInstalled: true })
      );
      expect(notice()).toContain(
        "Cool App could not be updated: the app is installed at version 1.4.0 now, which version 1.3.0 does not update"
      );
      expect(mockInstalled.get(PACK_MANIFEST.id)?.version).toBe("1.4.0");
    });
  });

  describe("a pack under review", () => {
    it("is dropped when its catalog is removed in another tab", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");

      const reviewed = text().includes("Accept");

      window.localStorage.setItem(IMPORTED_CATALOGS_KEY, "[]");
      await storageChanged(IMPORTED_CATALOGS_KEY);

      expect(reviewed).toBe(true);
      expect(notice()).toContain(
        "“Jane's apps” was removed, so the app it lists was not installed."
      );
      expect(text()).not.toContain("Accept");
    });

    it("keeps its screen when the store is asked to add a catalog meanwhile, which is offered once it is accepted or denied", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");
      await ask({ catalog: CATALOG_PATH });

      const during = {
        offered: offer() !== undefined,
        screen: text().includes("Accept"),
      };

      await click("Deny");

      expect(during).toStrictEqual({ offered: false, screen: true });
      expect(offerText()).toContain("Add the app catalog “Crafted”?");
    });

    it("waits while the OS's own install screen is shown, whose permission switches it would lose, and is offered once it is denied", async () => {
      osCatalog = [OS_COOL_APP];
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      await render();
      await clickOn(row("Cool App (the OS's)"));

      const shown = text().includes("Accept");

      await ask({ catalog: CATALOG_PATH });

      const during = {
        offered: offer() !== undefined,
        screen: text().includes("Accept"),
      };

      await click("Deny");

      expect(shown).toBe(true);
      expect(during).toStrictEqual({ offered: false, screen: true });
      expect(offerText()).toContain("Add the app catalog “Crafted”?");
    });

    it("is replaced by no offer while the app just installed is shown, and the offer comes once the store is back at its list", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click("Install Cool App");
      await click("Accept");
      await ask({ catalog: CATALOG_PATH });

      const during = offer();

      await click("Back");

      expect(during).toBeUndefined();
      expect(offerText()).toContain("Add the app catalog “Crafted”?");
    });
  });

  describe("installing by address", () => {
    it("is never vouched for by an imported catalog: a pack it lists by id and key is still not in your app list", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await installByAddress(PACK_ADDRESS);

      expect(find(".screen h2")?.textContent).toBe("Cool App");
      expect(find(".screen .unlisted")?.textContent).toBe(NOT_LISTED_NOTE);
      expect(text()).not.toContain(importedInstallNote("Jane's apps"));
    });
  });

  describe("a catalog the store is asked to add (Catalog Crafter's Open in App Store)", () => {
    it("is offered with the warning, and added on Add", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockProcess.current = { appStore: { catalog: CATALOG_PATH } };
      await render();

      expect(offer()?.textContent).toContain("Add the app catalog “Crafted”?");
      expect(offer()?.textContent).toContain(OFFERED_CATALOG_WARNING);

      await click("Add");

      expect(importedSection()).toContain("Imported apps (1)");
    });

    it("adds nothing on Cancel", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockProcess.current = { appStore: { catalog: CATALOG_PATH } };
      await render();

      expect(offer()?.textContent).toContain("Add the app catalog “Crafted”?");

      await clickOn(offerButton("Cancel"));

      expect(offer()).toBeUndefined();
      expect(importedSection()).toContain("Imported apps (0)");
      expect(importedCatalogs()).toStrictEqual([]);
    });

    it("waits while the store is busy, so as not to take it from what it does, and is offered once it is free", async () => {
      mockFiles.set(
        CATALOG_PATH,
        await catalogText({ appId: "other-app", title: "Other App" }, "Crafted")
      );
      mockHeld.add(CATALOG_ADDRESS);
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await ask({ catalog: CATALOG_PATH });

      expect(offer()).toBeUndefined();

      await finishHeld();

      expect(offer()?.textContent).toContain("Add the app catalog “Crafted”?");
      expect(offerButton("Add")?.disabled).toBe(false);

      await clickOn(offerButton("Add"));

      expect(importedSection()).toContain("Imported apps (2)");
    });

    it.each([
      [
        "one installed already",
        {},
        (): void => installCoolApp(PUBLISHER_KEY),
        "Of those, 1 is installed already.",
      ],
      [
        "one that would update an installed app",
        { version: NEXT_MANIFEST.version },
        (): void => installCoolApp(PUBLISHER_KEY),
        "Of those, 1 would update an installed app.",
      ],
      [
        "one the OS lists itself",
        {},
        (): void => {
          osCatalog = [OS_COOL_APP];
        },
        "Of those, 1 is hidden (the OS lists it itself).",
      ],
    ])(
      "says in whole sentences how its apps would be listed, with its own warning: %s",
      async (_, app, arrange, counted) => {
        arrange();
        mockFiles.set(CATALOG_PATH, await catalogText(app, "Crafted"));
        await render();
        await ask({ catalog: CATALOG_PATH });

        expect(offerText()).toBe(
          `Add the app catalog “Crafted”? It lists 1 app. ${counted}`
        );
        expect(offer()?.querySelector(".warning")?.textContent).toBe(
          OFFERED_CATALOG_WARNING
        );
      }
    );

    it("counts its apps among the catalogs kept, as one added after them", async () => {
      osCatalog = [{ ...OS_COOL_APP, id: "app-0", name: "App 0 (the OS's)" }];
      mockNetwork.set(
        SECOND_ADDRESS,
        generatedCatalog("Bob's apps", "app", 2, {})
      );
      mockFiles.set(
        CATALOG_PATH,
        Buffer.from(generatedCatalog("Crafted", "app", 3, {})).toString()
      );
      await render();
      await addByAddress(SECOND_ADDRESS);
      await ask({ catalog: CATALOG_PATH });

      expect(offerText()).toBe(
        "Add the app catalog “Crafted”? It lists 3 apps. Of those, 1 app would be listed under Imported apps, 1 is hidden (the OS lists it itself) and 1 is listed by a catalog added before."
      );
      expect(importedCatalogs().map(({ title }) => title)).toStrictEqual([
        "Bob's apps",
      ]);
    });

    it("counts the apps of a file added before in its place, ahead of the catalogs added after it", async () => {
      mockFiles.set(
        CATALOG_PATH,
        Buffer.from(generatedCatalog("Crafted", "app", 1, {})).toString()
      );
      mockPickFile.mockResolvedValue([CATALOG_PATH]);
      mockNetwork.set(
        SECOND_ADDRESS,
        generatedCatalog("Bob's apps", "app", 2, {})
      );
      await render();
      await click("From a file…");
      await addByAddress(SECOND_ADDRESS);
      mockFiles.set(
        CATALOG_PATH,
        Buffer.from(generatedCatalog("Crafted", "app", 2, {})).toString()
      );
      await ask({ catalog: CATALOG_PATH });

      expect(offerText(UPDATE_OFFER)).toBe(
        "Update the app catalog “Crafted”? It lists 2 apps. Of those, 2 apps would be listed under Imported apps."
      );
    });

    it("is offered for Update, in a group labeled “Update the app catalog” and its title, when the same file was added before, and updates it", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockPickFile.mockResolvedValue([CATALOG_PATH]);
      await render();
      await click("From a file…");
      await ask({ catalog: CATALOG_PATH });

      const offered = {
        add: offer(),
        buttons: [
          ...(offer(UPDATE_OFFER)?.querySelectorAll("button") ?? []),
        ].map(({ textContent }) => textContent),
        label: offer(UPDATE_OFFER)?.getAttribute("aria-label"),
        question: offerText(UPDATE_OFFER),
      };

      await clickOn(offerButton("Update", UPDATE_OFFER));

      expect(offered).toStrictEqual({
        add: undefined,
        buttons: ["Update", "Cancel"],
        label: "Update the app catalog “Crafted”",
        question:
          "Update the app catalog “Crafted”? It lists 1 app. Of those, 1 app would be listed under Imported apps.",
      });
      expect(notice()).toContain(
        "Updated “Crafted”: 1 app under Imported apps."
      );
      expect(offer(UPDATE_OFFER)).toBeUndefined();
    });

    it("turns into Add when the copy kept is removed while it is offered, and adds the catalog anew", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockPickFile.mockResolvedValue([CATALOG_PATH]);
      await render();
      await click("From a file…");
      await ask({ catalog: CATALOG_PATH });

      const update = offerButton("Update", UPDATE_OFFER);

      await click("Remove Crafted");

      expect(update).toBeDefined();
      expect(offerText()).toBe(
        "Add the app catalog “Crafted”? It lists 1 app. Of those, 1 app would be listed under Imported apps."
      );

      await clickOn(offerButton("Add"));

      expect(notice()).toContain("Added “Crafted”: 1 app under Imported apps.");
    });

    it("has its first button focused once per offer: the focus stays where the user moves it until the catalog is offered anew", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      await render();
      await ask({ catalog: CATALOG_PATH });

      const focused = document.activeElement === offerButton("Add");
      const addressBox = textBox("form.address:not(.add-catalog) input");

      act(() => addressBox?.focus());
      await click("Refresh");

      const refreshed = {
        focus: document.activeElement === addressBox,
        offered: offer() !== undefined,
      };

      await ask({ catalog: CATALOG_PATH });

      expect(focused).toBe(true);
      expect(refreshed).toStrictEqual({ focus: true, offered: true });
      expect(document.activeElement).toBe(offerButton("Add"));
    });

    it("has its first button focused again when a Refresh left the focus nowhere", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      await render();
      await ask({ catalog: CATALOG_PATH });

      const focused = document.activeElement === offerButton("Add");

      await click("Refresh");

      expect(focused).toBe(true);
      expect(document.activeElement).toBe(offerButton("Add"));
    });

    it("never takes the focus from another window, where the user may be typing", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));

      const elsewhere = document.createElement("textarea");

      document.body.append(elsewhere);
      await render();
      act(() => elsewhere.focus());
      await ask({ catalog: CATALOG_PATH });

      const offered = offer() !== undefined;
      const focus = document.activeElement;

      elsewhere.remove();

      expect(offered).toBe(true);
      expect(focus).toBe(elsewhere);
    });

    it("has its first button focused once the list is drawn, when it comes while the store loads", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockInstalledRead.held = true;
      mockProcess.current = { appStore: { catalog: CATALOG_PATH } };
      await render();

      const loading = {
        offer: offer(),
        read: mockFs.readFile.mock.calls.map(([path]) => path),
        text: text(),
      };

      mockInstalledRead.held = false;
      await finishHeld();

      expect(loading).toStrictEqual({
        offer: undefined,
        read: [CATALOG_PATH],
        text: expect.stringContaining("Loading…") as unknown,
      });
      expect(document.activeElement).toBe(offerButton("Add"));
    });

    it("has its first button focused once the store is free, when it is drawn while the store is busy", async () => {
      const dialog: { close?: (paths: string[]) => void } = {};

      mockPickFile.mockReturnValue(
        new Promise<string[]>((resolve) => {
          dialog.close = resolve;
        })
      );
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockHeld.add(CATALOG_PATH);
      await render();
      await ask({ catalog: CATALOG_PATH });
      await click("From a file…");
      await finishHeld();

      const busy = {
        disabled: offerButton("Add")?.disabled,
        focused: document.activeElement === offerButton("Add"),
      };

      act(() => dialog.close?.([]));
      await settle();

      expect(busy).toStrictEqual({ disabled: true, focused: false });
      expect(document.activeElement).toBe(offerButton("Add"));
    });

    it.each([
      ["ends", false],
      ["fails", true],
    ])(
      "is the latest request's only, though the earlier file's read %s after the later's",
      async (_, gone) => {
        mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
        mockFiles.set(SECOND_PATH, await catalogText({}, "Crafted again"));
        mockHeld.add(CATALOG_PATH);
        await render();
        await ask({ catalog: CATALOG_PATH });
        await ask({ catalog: SECOND_PATH });

        const latest = offerText();

        if (gone) mockFiles.delete(CATALOG_PATH);
        await finishHeld();

        expect(latest).toContain("“Crafted again”");
        expect(offerText()).toContain("Add the app catalog “Crafted again”?");
        expect(notice()).toBeUndefined();
      }
    );

    it("is withdrawn by a later request that fails, which says why", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockFiles.set(SECOND_PATH, JSON.stringify({ title: "Bob's notes" }));
      await render();
      await ask({ catalog: CATALOG_PATH });

      const earlier = offerText();

      await ask({ catalog: SECOND_PATH });

      expect(earlier).toContain("Add the app catalog “Crafted”?");
      expect(offer()).toBeUndefined();
      expect(notice()).toContain(
        `The app catalog could not be added: ${asClause(NOT_APP_CATALOG_TEXT)}`
      );
    });

    it("is the latest of the requests that come while the store is busy, offered once it is free, with no other file read", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "Crafted"));
      mockFiles.set(
        SECOND_PATH,
        await catalogText(
          { appId: "other-app", title: "Other App" },
          "Crafted again"
        )
      );
      mockHeld.add(CATALOG_ADDRESS);
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await ask({ catalog: CATALOG_PATH });
      await ask({ catalog: SECOND_PATH });
      await finishHeld();

      expect(offerText()).toContain("Add the app catalog “Crafted again”?");
      expect(mockFs.readFile).not.toHaveBeenCalledWith(CATALOG_PATH);
    });
  });

  describe("a catalog a link names by its Autonomi address (?app=appstore&catalog=)", () => {
    const POINTER = "9".repeat(64);
    const SHORT = `${"c".repeat(8)}…${"c".repeat(8)}`;
    const mockWriteText = jest.fn((_text: string) => Promise.resolve());

    const leadsToCatalog = (): void => {
      mockPointers.set(POINTER, { counter: "3", target: CATALOG_ADDRESS });
    };

    beforeEach(() => {
      resetFollowedCatalogs();
      mockWriteText.mockReset();
      mockWriteText.mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: mockWriteText },
      });
    });

    afterEach(() => {
      delete (navigator as { clipboard?: unknown }).clipboard;
      resetFollowedCatalogs();
      resetSyncRecords();
    });

    it("is read from the network with a catalog file's limit and offered with the warning, for Add or Cancel: nothing is kept before Add, which keeps it by its address", async () => {
      mockProcess.current = { appStore: { catalogAddress: CATALOG_ADDRESS } };
      await render();

      const offered = [
        offerText(),
        offer()?.querySelector(".warning")?.textContent,
        importedCatalogs(),
      ];

      await clickOn(offerButton("Add"));

      expect(offered).toStrictEqual([
        "Add the app catalog “Jane's apps”? It lists 1 app. Of those, 1 app would be listed under Imported apps.",
        OFFERED_CATALOG_WARNING,
        [],
      ]);
      expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
        CATALOG_ADDRESS,
        expect.objectContaining({ maxBytes: MAX_APP_CATALOG_BYTES })
      );
      expect(notice()).toContain(
        "Added “Jane's apps”: 1 app under Imported apps."
      );
      expect(importedCatalogs().map(({ origin }) => origin)).toStrictEqual([
        { address: CATALOG_ADDRESS },
      ]);
      expect(importedSection()).toContain("Imported apps (1)");
    });

    it("adds nothing on Cancel", async () => {
      await render();
      await ask({ catalogAddress: CATALOG_ADDRESS });
      await clickOn(offerButton("Cancel"));

      expect(offer()).toBeUndefined();
      expect(importedCatalogs()).toStrictEqual([]);
      expect(importedSection()).toContain("Imported apps (0)");
    });

    it("says plainly when it cannot be read, Try again focused, which offers it once it can be", async () => {
      mockNetwork.delete(CATALOG_ADDRESS);
      await render();
      await ask({ catalogAddress: CATALOG_ADDRESS });

      const failed = [
        failure()?.querySelector("[role=alert]")?.textContent,
        document.activeElement === failureButton(TRY_AGAIN_LABEL),
        offer(),
      ];

      await publishCatalog();
      await clickOn(failureButton(TRY_AGAIN_LABEL));

      expect(failed).toStrictEqual([
        `The app catalog at ${SHORT} could not be read. Not on the network.`,
        true,
        undefined,
      ]);
      expect(failure()).toBeUndefined();
      expect(offerText()).toContain("Add the app catalog “Jane's apps”?");
    });

    it("says plainly when the file there is no app catalog, and Cancel puts that away, nothing kept", async () => {
      mockNetwork.set(CATALOG_ADDRESS, bytesOf({ title: "Bob's notes" }));
      await render();
      await ask({ catalogAddress: CATALOG_ADDRESS });

      const said = failure()?.textContent;

      await clickOn(failureButton("Cancel"));

      expect(said).toContain(
        `The app catalog at ${SHORT} could not be read. ${NOT_APP_CATALOG_TEXT}`
      );
      expect(failure()).toBeUndefined();
      expect(importedCatalogs()).toStrictEqual([]);
    });

    it("waits while the store is busy, and is read and offered once it is free", async () => {
      await publishCatalog(
        { appId: "other-app", title: "Other App" },
        "Bob's apps",
        SECOND_ADDRESS
      );
      mockHeld.add(SECOND_ADDRESS);
      await render();
      await addByAddress(SECOND_ADDRESS);
      await ask({ catalogAddress: CATALOG_ADDRESS });

      const waiting = [
        offer(),
        mockDownloadFromAutonomi.mock.calls.map(([address]) => address),
      ];

      await finishHeld();

      expect(waiting).toStrictEqual([undefined, [SECOND_ADDRESS]]);
      expect(offerText()).toContain("Add the app catalog “Jane's apps”?");
    });

    it("stops on Cancel during its download, saying so, with nothing offered", async () => {
      mockHeld.add(CATALOG_ADDRESS);
      await render();
      await ask({ catalogAddress: CATALOG_ADDRESS });

      const downloading = find("section.download p")?.textContent;

      await clickOn(find("section.download button"));

      expect(downloading).toBe("Connecting to the Autonomi network…");
      expect(notice()).toContain("The download was cancelled.");
      expect([offer(), failure()]).toStrictEqual([undefined, undefined]);
    });

    it("is offered for Update when its address was added before, and updates it in its place", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await ask({ catalogAddress: CATALOG_ADDRESS });

      const offered = offerText(UPDATE_OFFER);

      await clickOn(offerButton("Update", UPDATE_OFFER));

      expect(offered).toContain("Update the app catalog “Jane's apps”?");
      expect(notice()).toContain("Updated “Jane's apps”");
      expect(importedCatalogs()).toHaveLength(1);
    });

    it("at a lasting address, is the version it leads to, offered as followed once added: nothing is saved or followed before Add, which saves it in Documents/Catalogs and follows it", async () => {
      leadsToCatalog();
      await render();
      await ask({ catalogAddress: POINTER });

      const offered = [offerText(), saved(), followedCatalogs()];

      await clickOn(offerButton("Add"));

      const [file] = saved();

      expect(offered).toStrictEqual([
        `Add the app catalog “Jane's apps”? It lists 1 app. Of those, 1 app would be listed under Imported apps. ${OFFERED_LASTING_NOTE}`,
        [],
        [],
      ]);
      expect(
        mockDownloadFromAutonomi.mock.calls.map(([address]) => address)
      ).toStrictEqual([CATALOG_ADDRESS]);
      expect(notice()).toContain(
        "It is followed at its lasting address: its newer versions come by themselves"
      );
      expect(
        followedCatalogs().map(({ path, pointer }) => [path, pointer])
      ).toStrictEqual([[file, POINTER]]);
      expect(importedCatalogs().map(({ origin }) => origin)).toStrictEqual([
        { path: file },
      ]);
    });

    it("at a lasting address a catalog added follows already, says it is in the App Store, nothing read or offered", async () => {
      leadsToCatalog();
      await render();
      await addByAddress(POINTER);
      mockDownloadFromAutonomi.mockClear();
      await ask({ catalogAddress: POINTER });

      expect(notice()).toContain(alreadyFollowedText("Jane's apps"));
      expect([offer(), failure()]).toStrictEqual([undefined, undefined]);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(importedCatalogs()).toHaveLength(1);
    });

    it("gives a catalog added by its address Share, which copies the link that opens it in the App Store, with its title", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      await click(`${SHARE_LABEL} Jane's apps`);

      expect(mockWriteText.mock.calls).toStrictEqual([
        [
          `${PUBLIC_OS_URL}?app=appstore&catalog=${CATALOG_ADDRESS}&title=Jane%27s+apps`,
        ],
      ]);
      expect(notice()).toContain(LINK_COPIED_TEXT);
    });

    it.each([
      [
        "refuses",
        (): void => {
          mockWriteText.mockRejectedValue(new Error("Not allowed"));
        },
      ],
      [
        "has no clipboard",
        (): void => {
          delete (navigator as { clipboard?: unknown }).clipboard;
        },
      ],
    ])(
      "says so when the link could not be copied: the browser %s",
      async (_, arrange) => {
        arrange();
        await render();
        await addByAddress(CATALOG_ADDRESS);
        await click(`${SHARE_LABEL} Jane's apps`);

        expect(notice()).toContain(LINK_NOT_COPIED_TEXT);
      }
    );

    it("gives a catalog followed at its lasting address Share, by that address", async () => {
      leadsToCatalog();
      await render();
      await addByAddress(POINTER);
      await click(`${SHARE_LABEL} Jane's apps`);

      expect(mockWriteText).toHaveBeenCalledWith(
        `${PUBLIC_OS_URL}?app=appstore&catalog=${POINTER}&title=Jane%27s+apps`
      );
    });

    it("gives a catalog file published at its lasting address Share, by that address", async () => {
      const published = JSON.stringify({
        ...(JSON.parse(await catalogText({}, "Published")) as object),
        lasting: { address: POINTER, id: "1".repeat(32) },
      });

      mockFiles.set(CATALOG_PATH, published);
      await recordUploaded({
        address: CATALOG_ADDRESS,
        blake3: "0".repeat(64),
        contentType: "application/json",
        mtimeMs: 1,
        name: "Jane's apps.json",
        path: CATALOG_PATH,
        size: Buffer.byteLength(published),
        uploadedAt: 1,
      });
      mockPickFile.mockResolvedValue([CATALOG_PATH]);
      await render();
      await click("From a file…");
      await click(`${SHARE_LABEL} Published`);

      expect(mockWriteText).toHaveBeenCalledWith(
        `${PUBLIC_OS_URL}?app=appstore&catalog=${POINTER}&title=Published`
      );
    });

    it("gives no Share to a catalog that is only a file of this computer", async () => {
      mockFiles.set(CATALOG_PATH, await catalogText({}, "From a file"));
      mockPickFile.mockResolvedValue([CATALOG_PATH]);
      await render();
      await click("From a file…");

      expect(importedSection()).toContain("Cool App");
      expect(() => button(`${SHARE_LABEL} From a file`)).toThrow(
        `no button "${SHARE_LABEL} From a file"`
      );
      expect(button("Remove From a file")).toBeDefined();
    });
  });

  describe("another tab of the OS", () => {
    it("changes the catalogs listed as it keeps them: one it removes goes, one it adds comes", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);

      const keptHere = window.localStorage.getItem(IMPORTED_CATALOGS_KEY) ?? "";

      window.localStorage.setItem(IMPORTED_CATALOGS_KEY, "[]");
      await storageChanged(IMPORTED_CATALOGS_KEY);

      const removed = importedSection();

      window.localStorage.setItem(IMPORTED_CATALOGS_KEY, keptHere);
      await storageChanged(IMPORTED_CATALOGS_KEY);

      expect(removed).toContain(NO_IMPORTED_APPS);
      expect(importedSection()).toContain("Imported apps (1)");
      expect(catalogLine("Jane's apps")).toBe(
        "1 app · Autonomi cccccccc…cccccccc"
      );
    });

    it("empties Imported apps when it clears the whole storage", async () => {
      await render();
      await addByAddress(CATALOG_ADDRESS);
      window.localStorage.clear();
      await storageChanged();

      expect(importedSection()).toContain("Imported apps (0)");
      expect(importedSection()).toContain(NO_IMPORTED_APPS);
      expect(catalogLines()).toStrictEqual([]);
    });
  });
});
