import { readdirSync, readFileSync, statSync } from "fs";
import { basename, dirname, join } from "path";
import { act } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AppStore from "components/apps/AppStore";
import { FOLDERS_OFF_TEXT } from "components/apps/AppStore/AppDetails";
import {
  OS_APPS_HEADING,
  OS_APPS_NOTE,
  SHIPPED_FROM_OS,
} from "components/apps/AppStore/AppList";
import {
  NOT_PUBLISHED,
  parseCatalog,
  UNPUBLISHED_NOTE,
} from "components/apps/AppStore/functions";
import { CONTENT_END_SPACE } from "components/apps/AppStore/StyledAppStore";
import { ANT_FIGURE_SIZE } from "components/system/Ant/AntFigure";
import { ANT_MARGIN } from "components/system/Ant/StyledAnt";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import type * as AppStorage from "utils/apps/appStorage";
import {
  type AppManifest,
  type AutoAcceptKey,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import type * as OfficialKeys from "utils/apps/officialKeys";
import type * as PackStore from "utils/apps/packStore";
import { type InstalledApp } from "utils/apps/packStore";
import type * as Registry from "utils/apps/registry";
import {
  getCatalogOwnerKey,
  setBuiltInApps,
  setCatalogOwnerKeys,
} from "utils/apps/registryState";
import {
  keyFingerprint,
  packSignatureError,
  PUBLISHER_MISMATCH_ERROR_NAME,
} from "utils/apps/signature";
import { sha256Hex } from "utils/apps/zip";
import { START_MENU_PATH } from "utils/constants";


type FakeInstallOptions = {
  expectedPublisherKey?: string;
  grants?: Grants;
  source: string;
  sourceRef?: string;
};

const mockInstalled = new Map<string, InstalledApp>();
const mockFiles = new Map<string, string>();
const mockFolders = new Set<string>();
const mockSettings = new Map<string, number>();
const mockPacks = new Map<string, Uint8Array>();
const mockProcesses: Record<string, unknown> = {};
const mockProcessListeners = new Set<() => void>();
const mockNoProcess = {};
const mockOpen = jest.fn();
const mockCloseWithTransition = jest.fn((_id: string) => true);
const mockPackStore = {
  clearAppData: jest.fn((identity: string) => {
    mockSettings.delete(identity);

    return Promise.resolve();
  }),
  forgetFolder: jest.fn((identity: string, folder: string) => {
    const app = mockInstalled.get(identity);

    if (!app) return Promise.reject(new Error("not installed"));

    const { folders = [], ...rest } = app;
    const left = folders.filter((grant) => grant.folder !== folder);
    const record: InstalledApp =
      left.length > 0 ? { ...rest, folders: left } : rest;

    mockInstalled.set(identity, record);

    return Promise.resolve(record);
  }),
  grantFolder: jest.fn((identity: string, folder: string) => {
    const app = mockInstalled.get(identity);

    if (!app) return Promise.reject(new Error("not installed"));

    const record: InstalledApp = {
      ...app,
      folders: [...(app.folders ?? []), { at: 3, folder }],
    };

    mockInstalled.set(identity, record);

    return Promise.resolve(record);
  }),
  installPackFromBytes: jest.fn(
    async (bytes: Uint8Array, options: FakeInstallOptions) => {
      const manifestText = String.fromCodePoint(...bytes);
      const validation = validateManifest(JSON.parse(manifestText));

      if (!validation.ok) throw new Error(validation.errors.join("; "));

      const { manifest } = validation;
      const record: InstalledApp = {
        grants: options.grants ?? {},
        identity: manifest.id,
        installedAt: 1,
        manifest,
        packHash: await sha256Hex(bytes),
        ...(options.expectedPublisherKey && {
          publisherKey: options.expectedPublisherKey,
        }),
        source: "bundled",
        updatedAt: 2,
        version: manifest.version,
      };

      mockInstalled.set(manifest.id, record);

      return record;
    }
  ),
  listInstalledApps: jest.fn(() =>
    Promise.resolve([...mockInstalled.values()])
  ),
  replaceFolder: jest.fn((identity: string, from: string, to: string) => {
    const app = mockInstalled.get(identity);

    if (!app) return Promise.reject(new Error("not installed"));

    const record: InstalledApp = {
      ...app,
      folders: [
        ...(app.folders ?? []).filter((grant) => grant.folder !== from),
        { at: 3, folder: to },
      ],
    };

    mockInstalled.set(identity, record);

    return Promise.resolve(record);
  }),
  setAutoAccept: jest.fn((identity: string, key: string, on: boolean) => {
    const app = mockInstalled.get(identity);

    if (!app) return Promise.reject(new Error("not installed"));

    const accepted = (["downloads", "links"] as const).filter((each) =>
      each === key ? on : (app.autoAccept ?? []).includes(each)
    );
    const { autoAccept: _previous, ...rest } = app;
    const record =
      accepted.length > 0 ? { ...rest, autoAccept: accepted } : rest;

    mockInstalled.set(identity, record);

    return Promise.resolve(record);
  }),
  setGrants: jest.fn((identity: string, grants: Grants) => {
    const app = mockInstalled.get(identity);

    if (!app) return Promise.reject(new Error("not installed"));

    const record = { ...app, grants };

    mockInstalled.set(identity, record);

    return Promise.resolve(record);
  }),
  setStorageLimit: jest.fn(
    (identity: string, limit: number | undefined, _bounds?: unknown) => {
      const app = mockInstalled.get(identity);

      if (!app) return Promise.reject(new Error("not installed"));

      const { storageLimitBytes: _previous, ...rest } = app;
      const record: InstalledApp =
        limit === undefined ? rest : { ...rest, storageLimitBytes: limit };

      mockInstalled.set(identity, record);

      return Promise.resolve(record);
    }
  ),
  uninstallApp: jest.fn((identity: string) =>
    Promise.resolve(mockInstalled.delete(identity))
  ),
};
const mockFs = {
  deletePath: jest.fn((path: string) =>
    Promise.resolve(mockFiles.delete(path))
  ),
  exists: jest.fn((path: string) => Promise.resolve(mockFiles.has(path))),
  mkdirRecursive: jest.fn((path: string) => {
    mockFiles.set(path, "");
    mockFolders.add(path);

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
      : Promise.resolve(mockFolders.delete(path) && mockFiles.delete(path))
  ),
  stat: jest.fn((path: string) => {
    const contents = mockFiles.get(path);

    return contents === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve({
          isDirectory: () => mockFolders.has(path),
          mtimeMs: 1,
          size: mockFolders.has(path) ? 0 : contents.length,
        });
  }),
  updateFolder: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn((path: string, data: Buffer | string) => {
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  }),
};

jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  APPS_CHANGED_EVENT: "autonomi-apps-change",
  clearAppData: (identity: string) => mockPackStore.clearAppData(identity),
  forgetFolder: (identity: string, folder: string) =>
    mockPackStore.forgetFolder(identity, folder),
  grantFolder: (identity: string, folder: string) =>
    mockPackStore.grantFolder(identity, folder),
  installPackFromBytes: (bytes: Uint8Array, options: FakeInstallOptions) =>
    mockPackStore.installPackFromBytes(bytes, options),
  listInstalledApps: () => mockPackStore.listInstalledApps(),
  replaceFolder: (identity: string, from: string, to: string) =>
    mockPackStore.replaceFolder(identity, from, to),
  setAutoAccept: (identity: string, key: AutoAcceptKey, on: boolean) =>
    mockPackStore.setAutoAccept(identity, key, on),
  setGrants: (identity: string, grants: Grants) =>
    mockPackStore.setGrants(identity, grants),
  setStorageLimit: (
    identity: string,
    limit: number | undefined,
    bounds?: { max: number; min: number }
  ) => mockPackStore.setStorageLimit(identity, limit, bounds),
  uninstallApp: (identity: string) => mockPackStore.uninstallApp(identity),
}));
jest.mock<Partial<typeof AppStorage>>("utils/apps/appStorage", () => ({
  getAppStorageSize: (identity: string) =>
    Promise.resolve(mockSettings.get(identity) ?? 0),
}));
jest.mock<Partial<typeof Registry>>("utils/apps/registry", () => ({
  processIdFor: (identity: string) => `app-${identity}`,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcesses as unknown as ReturnType<typeof ProcessContext.getProcesses>,
  useProcess: (id: string) => {
    const { useSyncExternalStore } =
      jest.requireActual<typeof ReactModule>("react");

    return useSyncExternalStore(
      (listener) => {
        mockProcessListeners.add(listener);

        return () => mockProcessListeners.delete(listener);
      },
      () => mockProcesses[id] ?? mockNoProcess
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>;
  },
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
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));
jest.mock<Partial<typeof OfficialKeys>>("utils/apps/officialKeys", () => ({
  ...jest.requireActual<typeof OfficialKeys>("utils/apps/officialKeys"),
  OFFICIAL_PACK_KEYS: [Buffer.alloc(32, 1).toString("base64url")],
}));

const OFFICIAL_KEY = Buffer.alloc(32, 1).toString("base64url");
const PUBLISHER_KEY = Buffer.alloc(32, 2).toString("base64url");

type FakeManifest = {
  entry: string;
  id: string;
  name: string;
  permissions: Record<string, unknown>[];
  publisher: string;
  sdk: number;
  version: string;
};

const SPACE_CADET: FakeManifest = {
  entry: "index.html",
  id: "space-cadet",
  name: "Space Cadet",
  permissions: [
    { key: "pointerLock", required: true },
    { key: "storage", reason: "Keeps high scores" },
    { hosts: ["irc.libera.chat"], key: "internet.hosts" },
  ],
  publisher: "Test Publisher",
  sdk: 1,
  version: "1.0.0",
};
const PAINT: FakeManifest = {
  entry: "index.html",
  id: "paint-clone",
  name: "Paint Clone",
  permissions: [{ key: "files" }],
  publisher: "Painters",
  sdk: 1,
  version: "2.0.0",
};
const SHORTCUT_PATH = join(START_MENU_PATH, "Space Cadet.url");
const PAINT_SHORTCUT_PATH = join(START_MENU_PATH, "Paint.url");
const OTHER_APPS = join(START_MENU_PATH, "Other Apps");
const OTHER_SHORTCUT_PATH = join(OTHER_APPS, "Space Cadet.url");
const INTERNET_LINE = "Internet: irc.libera.chat";

const bytesOf = (manifest: object): Uint8Array =>
  Uint8Array.from(
    JSON.stringify(manifest),
    (character) => character.codePointAt(0) ?? 0
  );

const manifestOf = (manifest: object): AppManifest => {
  const validation = validateManifest(manifest);

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  return validation.manifest;
};

const catalogEntry = async (
  manifest: FakeManifest,
  publicKey?: string
): Promise<Record<string, unknown>> => {
  const bytes = bytesOf(manifest);

  mockPacks.set(`/packs/${manifest.id}.zip`, bytes);

  return {
    file: `${manifest.id}.zip`,
    icon: "/System/Icons/pinball.webp",
    id: manifest.id,
    name: manifest.name,
    permissions: manifest.permissions,
    ...(publicKey && { publicKey }),
    publisher: manifest.publisher,
    sha256: await sha256Hex(bytes),
    size: bytes.length,
    version: manifest.version,
  };
};

const installedRecord = (
  manifest: object,
  grants: Grants,
  version?: string
): InstalledApp => {
  const valid = manifestOf(manifest);

  return {
    grants,
    identity: valid.id,
    installedAt: 1,
    manifest: valid,
    packHash: "0".repeat(64),
    source: "bundled",
    updatedAt: 1,
    version: version ?? valid.version,
  };
};

const installSpaceCadet = (grants: Grants, version?: string): void => {
  mockInstalled.set(
    "space-cadet",
    installedRecord(SPACE_CADET, grants, version)
  );
};

let catalog: unknown;
let container: HTMLDivElement;
let root: Root;

const fakeFetch = jest.fn((url: string) => {
  if (url === "/packs/index.json") {
    return Promise.resolve(
      catalog === undefined
        ? ({ ok: false, status: 500 } as Response)
        : ({
            json: () => Promise.resolve(catalog),
            ok: true,
            status: 200,
          } as Response)
    );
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

const publisherLine = (): string | undefined =>
  container.querySelector(".screen .publisher")?.textContent ?? undefined;

const fullKey = (): string | undefined =>
  container.querySelector(".screen .key")?.textContent ?? undefined;

const notice = (): string | undefined =>
  container.querySelector(".notice")?.textContent ?? undefined;

const modelsHeading = (): Element | null =>
  container.querySelector(".models-group h3");

const usageLine = (): string | undefined =>
  container.querySelector(".screen .usage")?.textContent ?? undefined;

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent?.trim() === label ||
      element.getAttribute("aria-label") === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const confirmButton = (label: string): HTMLButtonElement => {
  const match = [
    ...container.querySelectorAll<HTMLButtonElement>(".confirm button"),
  ].find((element) => element.textContent === label);

  if (!match) throw new Error(`No confirmation button "${label}"`);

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

const switches = (): HTMLButtonElement[] => [
  ...container.querySelectorAll<HTMLButtonElement>("button[role=switch]"),
];

const switchFor = (description: string): HTMLButtonElement => {
  const match = switches().find(
    (element) => element.getAttribute("aria-label") === description
  );

  if (!match) throw new Error(`No switch "${description}"`);

  return match;
};

const box = (label: string): HTMLInputElement => {
  const match = [
    ...container.querySelectorAll<HTMLLabelElement>("label.auto-accept"),
  ].find((element) => element.textContent === label);

  if (!match) throw new Error(`No box "${label}"`);

  return match.querySelector("input") as HTMLInputElement;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const installOptions = (call = 0): FakeInstallOptions =>
  mockPackStore.installPackFromBytes.mock.calls[call][1];

const keepSpaceCadetData = (): void => {
  mockSettings.set("space-cadet", 1024);
  ["/AppData/space-cadet", "/AppData/space-cadet/saves"].forEach((folder) => {
    mockFiles.set(folder, "");
    mockFolders.add(folder);
  });
  mockFiles.set("/AppData/space-cadet/saves/slot1.bin", "x".repeat(3072));
};

const slider = (): HTMLInputElement => {
  const match = container.querySelector<HTMLInputElement>(
    ".storage-limit input[type=range]"
  );

  if (!match) throw new Error("No storage slider");

  return match;
};

const control = (): Record<string, unknown> => {
  const input = slider();
  const section = container.querySelector(".storage-limit");
  const labelId = input.getAttribute("aria-labelledby") ?? "";

  return {
    label: container.querySelector(`[id="${labelId}"]`)?.textContent,
    max: input.max,
    min: input.min,
    output: section?.querySelector("output")?.textContent,
    reset: button("Reset to the app's default").disabled,
    save: button("Save").disabled,
    step: input.step,
    usage: usageLine(),
    value: input.value,
    valueText: input.getAttribute("aria-valuetext"),
  };
};

const slide = async (position: number): Promise<void> => {
  const input = slider();

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, String(position));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};

const press = async (key: string): Promise<void> => {
  act(() => {
    slider().dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key })
    );
  });
  await settle();
};

const showSpaceCadet = async (): Promise<void> => {
  await render();
  await click(row("Space Cadet"));
};

const startMenuEntry = (fields: Record<string, string>): string =>
  `[InternetShortcut]\r\n${Object.entries(fields)
    .map(([key, value]) => `${key}=${value}`)
    .join("\r\n")}\r\n`;
const startMenuFolder = (name: string): void => {
  mockFiles.set(join(START_MENU_PATH, name), "");
  mockFolders.add(join(START_MENU_PATH, name));
};
const osRows = (): string[] =>
  [...container.querySelectorAll(".group.os li")].map(
    (item) =>
      `${item.querySelector(".name")?.textContent ?? ""}|${item.querySelector(".meta")?.textContent ?? ""}`
  );

const copyFolder = (from: string, to: string): void =>
  readdirSync(from).forEach((name) => {
    const path = join(from, name);

    if (statSync(path).isDirectory()) {
      mockFiles.set(join(to, name), "");
      mockFolders.add(join(to, name));
      copyFolder(path, join(to, name));
    } else {
      mockFiles.set(join(to, name), readFileSync(path, "utf8"));
    }
  });

const bar = ():
  | {
      max: string | undefined;
      text: string | undefined;
      value: string | undefined;
    }
  | undefined => {
  const section = container.querySelector(".update-all");
  const progress = section?.querySelector("progress");

  return section
    ? {
        max: progress?.getAttribute("max") ?? undefined,
        text: section.querySelector("p")?.textContent ?? undefined,
        value: progress?.getAttribute("value") ?? undefined,
      }
    : undefined;
};
const installedIds = (): string[] =>
  mockPackStore.installPackFromBytes.mock.calls.map(
    ([bytes]) =>
      (JSON.parse(String.fromCodePoint(...bytes)) as { id: string }).id
  );
const holdNextInstall = (): (() => Promise<void>) => {
  const install = mockPackStore.installPackFromBytes.getMockImplementation();
  let finish: (() => void) | undefined;

  mockPackStore.installPackFromBytes.mockImplementationOnce(
    async (bytes, options) => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });

      if (!install) throw new Error("no pack store");

      return install(bytes, options);
    }
  );

  return async () => {
    act(() => finish?.());
    await settle();
  };
};
const installBothBehind = (): void => {
  installSpaceCadet(
    { "internet.hosts": true, pointerLock: true, storage: true },
    "0.9.0"
  );
  mockInstalled.set(
    "paint-clone",
    installedRecord(PAINT, { files: true }, "1.9.0")
  );
};
const installSpaceCadetAskingMore = (): void => {
  mockInstalled.set(
    "space-cadet",
    installedRecord(
      {
        ...SPACE_CADET,
        permissions: [{ key: "pointerLock", required: true }],
      },
      { pointerLock: true },
      "0.9.0"
    )
  );
};
const heading = (): string | undefined =>
  container.querySelector("header h2")?.textContent ?? undefined;
const viewBox = (): HTMLElement =>
  container.querySelector<HTMLElement>(".content") as HTMLElement;
const scrollContent = (top: number): void =>
  act(() => {
    viewBox().scrollTop = top;
    viewBox().dispatchEvent(new Event("scroll"));
  });
const badgeOf = (name: string): string | undefined =>
  row(name).querySelector(".badge")?.textContent ?? undefined;

describe("app store window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.fetch = fakeFetch as unknown as typeof fetch;
  });

  beforeEach(async () => {
    mockInstalled.clear();
    mockFiles.clear();
    mockFolders.clear();
    mockSettings.clear();
    mockPacks.clear();
    Object.keys(mockProcesses).forEach((pid) => delete mockProcesses[pid]);
    jest.clearAllMocks();
    catalog = [await catalogEntry(SPACE_CADET), await catalogEntry(PAINT)];
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete processDirectory["app-space-cadet"];
    setBuiltInApps([]);
  });

  it("groups installed apps and the other apps", async () => {
    installSpaceCadet({ pointerLock: true, storage: true });
    await render();

    const headings = [...container.querySelectorAll(".group h3")].map(
      (element) => element.textContent
    );

    expect(headings).toStrictEqual([
      "Installed (1)",
      "Other apps (1)",
      "Imported apps (0)",
    ]);
    expect(button("Open Space Cadet")).toBeDefined();
    expect(button("Install Paint Clone")).toBeDefined();
  });

  it("leaves room below its last controls to scroll them clear of the ant over a maximized window", async () => {
    installSpaceCadet({ pointerLock: true, storage: true });
    await render();

    const content = container.querySelector(".content");

    expect(CONTENT_END_SPACE).toBeGreaterThan(ANT_MARGIN + ANT_FIGURE_SIZE);
    expect(content && getComputedStyle(content).paddingBottom).toBe(
      `${CONTENT_END_SPACE}px`
    );

    await click(row("Space Cadet"));

    expect(container.querySelector(".content .screen")).not.toBeNull();
  });

  describe("part of Autonomi OS", () => {
    it("lists the OS's own apps that have a Start Menu entry, after Installed, saying they cannot be removed", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockFiles.set(
        join(START_MENU_PATH, "Autonomi Browser.url"),
        startMenuEntry({
          BaseURL: "AutonomiBrowser",
          Comment: "Open pages and files from the Autonomi network",
          IconFile: "/System/Icons/autonomi_browser.webp",
        })
      );
      mockFiles.set(
        join(START_MENU_PATH, "Settings.url"),
        startMenuEntry({ BaseURL: "Settings" })
      );
      await render();

      const headings = [...container.querySelectorAll(".group h3")].map(
        (element) => element.textContent
      );

      expect(headings).toStrictEqual([
        "Installed (1)",
        `${OS_APPS_HEADING} (2)`,
        "Other apps (1)",
        "Imported apps (0)",
      ]);
      expect(osRows()).toStrictEqual([
        "Autonomi Browser|Open pages and files from the Autonomi network",
        "Settings|",
      ]);
      expect(container.querySelector(".group.os .hint")?.textContent).toBe(
        OS_APPS_NOTE
      );
      expect(
        container.querySelector<HTMLElement>(".group.os li img")?.dataset.icon
      ).toBe("/System/Icons/autonomi_browser.webp");
    });

    it("opens one of them with its Open", async () => {
      mockFiles.set(
        join(START_MENU_PATH, "Autonomi Browser.url"),
        startMenuEntry({ BaseURL: "AutonomiBrowser" })
      );
      await render();
      await click(button("Open Autonomi Browser"));

      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser");
    });

    it("lists no pack (a process of the OS too, once installed), nor the App Store, nor an entry of an app the OS has not, nor one that opens a page with an app", async () => {
      processDirectory["app-space-cadet"] = {
        ...processDirectory.Marked,
        title: "Space Cadet",
      };
      mockFiles.set(
        join(START_MENU_PATH, "Space Cadet.url"),
        startMenuEntry({ BaseURL: "app-space-cadet" })
      );
      mockFiles.set(
        join(START_MENU_PATH, "App Store.url"),
        startMenuEntry({ BaseURL: "AppStore" })
      );
      mockFiles.set(
        join(START_MENU_PATH, "Gone.url"),
        startMenuEntry({ BaseURL: "NoSuchApp" })
      );
      mockFiles.set(
        join(START_MENU_PATH, "Chrome Dino.url"),
        startMenuEntry({ BaseURL: "Browser", URL: "chrome://dino" })
      );
      mockFiles.set(
        join(START_MENU_PATH, "Settings.url"),
        startMenuEntry({ BaseURL: "Settings" })
      );
      await render();

      expect(osRows()).toStrictEqual(["Settings|"]);
    });

    it("reads the Start Menu's folders too, each app once, by the entry nearest the top", async () => {
      startMenuFolder("Games");
      mockFiles.set(
        join(START_MENU_PATH, "Games", "Webamp again.url"),
        startMenuEntry({ BaseURL: "Webamp" })
      );
      mockFiles.set(
        join(START_MENU_PATH, "Games", "Chess.url"),
        startMenuEntry({ BaseURL: "Chess" })
      );
      mockFiles.set(
        join(START_MENU_PATH, "Webamp.url"),
        startMenuEntry({ BaseURL: "Webamp" })
      );
      await render();

      expect(osRows()).toStrictEqual(["Chess|", "Webamp|"]);
    });

    it("shows an entry's own icon, else its app's", async () => {
      mockFiles.set(
        join(START_MENU_PATH, "Autonomi Browser.url"),
        startMenuEntry({
          BaseURL: "AutonomiBrowser",
          IconFile: "/System/Icons/autonomi-entry.webp",
        })
      );
      mockFiles.set(
        join(START_MENU_PATH, "Settings.url"),
        startMenuEntry({ BaseURL: "Settings" })
      );
      await render();

      expect(
        [...container.querySelectorAll<HTMLElement>(".group.os li img")].map(
          ({ dataset }) => dataset.icon
        )
      ).toStrictEqual([
        "/System/Icons/autonomi-entry.webp",
        processDirectory.Settings.icon,
      ]);
    });

    it("lists them while no other app is available", async () => {
      catalog = undefined;
      mockFiles.set(
        join(START_MENU_PATH, "Autonomi Browser.url"),
        startMenuEntry({ BaseURL: "AutonomiBrowser" })
      );
      await render();

      expect(osRows()).toStrictEqual(["Autonomi Browser|"]);
      expect(text()).not.toContain("No apps are available.");
    });

    it("lists the apps of the Start Menu the OS ships that are its own, none of them a pack: not AutoTube, a pack since 2026-10-26", async () => {
      copyFolder(
        join(process.cwd(), "public", START_MENU_PATH),
        START_MENU_PATH
      );
      await render();

      const names = osRows().map((rowText) => rowText.split("|")[0]);

      expect(names).not.toContain("AutoTube");
      expect(names).toContain("Autonomi Browser");
      expect(names).not.toContain("Paint");
      expect(names).not.toContain("App Store");
      expect(names).not.toContain("Chrome Dino");
    });
  });

  it("shows each app's name and publisher from the catalog", async () => {
    await render();

    expect(fakeFetch).toHaveBeenCalledWith("/packs/index.json", {
      cache: "no-cache",
    });
    expect(row("Space Cadet").textContent).toContain("Test Publisher");
    expect(row("Paint Clone").textContent).toContain("Version 2.0.0");
  });

  it("says so when the catalog cannot be loaded, and still lists installed apps", async () => {
    catalog = undefined;
    installSpaceCadet({ pointerLock: true });
    await render();

    expect(container.querySelector(".notice.error")?.textContent).toBe(
      "The list of available apps could not be loaded."
    );
    expect(text()).toContain("Installed (1)");
    expect(text()).toContain("Other apps (0)");
  });

  it("shows the install screen with the app's permissions", async () => {
    await render();
    await click(button("Install Space Cadet"));

    expect(text()).toContain("This app asks for");
    expect(switches()).toHaveLength(3);
    expect(switchFor("Captures the mouse (games)").disabled).toBe(true);
    expect(text()).toContain("The app says: Keeps high scores");
    expect(text()).toContain("Required permissions cannot be switched off");
  });

  it("lists the Autonomi network permissions with the app's reasons and installs them as switched", async () => {
    const readLine =
      "Autonomi network: reads files you ask it to from the Autonomi network";
    const uploadLine =
      "Autonomi uploads: uploads files to the Autonomi network; you confirm each payment in the OS";

    catalog = [
      await catalogEntry({
        ...PAINT,
        id: "tube-clone",
        name: "Tube Clone",
        permissions: [
          { key: "autonomi.read", reason: "Plays videos from Autonomi" },
          { key: "autonomi.upload", reason: "Shares your videos" },
        ],
      }),
    ];
    await render();
    await click(button("Install Tube Clone"));

    try {
      expect(
        switches().map((element) => element.getAttribute("aria-label"))
      ).toStrictEqual([readLine, uploadLine]);
      expect(text()).toContain("The app says: Plays videos from Autonomi");
      expect(text()).toContain("The app says: Shares your videos");

      await click(switchFor(uploadLine));
      await click(button("Accept"));

      expect(installOptions().grants).toStrictEqual({
        "autonomi.read": true,
        "autonomi.upload": false,
      });
    } finally {
      delete processDirectory["app-tube-clone"];
    }
  });

  it("lists an app that is not on the Autonomi network yet as not published, and cannot accept it", async () => {
    catalog = [
      await catalogEntry(SPACE_CADET),
      {
        ...(await catalogEntry(PAINT)),
        file: undefined,
        sha256: undefined,
        shipped: false,
      },
    ];
    await render();

    expect(row("Paint Clone").textContent).toContain(NOT_PUBLISHED);

    await click(button("Install Paint Clone"));

    expect(text()).toContain(`${NOT_PUBLISHED}${UNPUBLISHED_NOTE}`);
    expect(button("Accept").disabled).toBe(true);
  });

  it("installs with the permissions as switched and writes the shortcut", async () => {
    await render();
    await click(button("Install Space Cadet"));
    await click(switchFor(INTERNET_LINE));
    await click(button("Accept"));

    expect(fakeFetch).toHaveBeenCalledWith("/packs/space-cadet.zip", {
      cache: "no-cache",
    });
    expect(mockPackStore.installPackFromBytes).toHaveBeenCalledTimes(1);
    expect(installOptions()).toStrictEqual({
      expectedIdentity: "space-cadet",
      grants: { "internet.hosts": false, pointerLock: true, storage: true },
      source: "bundled",
      sourceRef: "/packs/space-cadet.zip",
    });
    expect([
      mockFiles.get(OTHER_SHORTCUT_PATH),
      mockFiles.has(SHORTCUT_PATH),
    ]).toStrictEqual([
      "[InternetShortcut]\nBaseURL=app-space-cadet\nComment=by Test Publisher\nIconFile=/System/Icons/pinball.webp\n",
      false,
    ]);
    expect(mockFs.updateFolder.mock.calls).toStrictEqual(
      expect.arrayContaining([
        [START_MENU_PATH, "Other Apps"],
        [OTHER_APPS, "Space Cadet.url"],
      ])
    );
  });

  it("shows the done screen after installing", async () => {
    await render();
    await click(button("Install Space Cadet"));
    await click(button("Accept"));

    expect(text()).toContain("Space Cadet is installed");
    expect(button("Done")).toBeDefined();

    await click(button("Done"));

    expect(text()).toContain("Installed (1)");
  });

  it("does not claim a Start Menu entry it could not add", async () => {
    const taken = "[InternetShortcut]\nBaseURL=app-other\n";

    startMenuFolder("Other Apps");
    mockFiles.set(OTHER_SHORTCUT_PATH, taken);
    mockFiles.set(join(OTHER_APPS, "Space Cadet (space-cadet).url"), taken);
    await render();
    await click(button("Install Space Cadet"));
    await click(button("Accept"));

    expect(text()).toContain("Space Cadet is installed");
    expect(text()).toContain("no Start Menu entry could be added");
    expect(text()).not.toContain("It has an entry in the Start Menu");
    expect(mockFiles.has(SHORTCUT_PATH)).toBe(false);
  });

  describe("the Start Menu's Other Apps", () => {
    it("says a third-party app's entry is in Other Apps", async () => {
      await render();
      await click(button("Install Space Cadet"));
      await click(button("Accept"));

      expect(text()).toContain(
        "Space Cadet is installedIt has an entry in the Start Menu, in Other Apps."
      );
    });

    it("puts an official pack's entry at the top of the menu, as the OS's own, with no Other Apps", async () => {
      catalog = [await catalogEntry(PAINT, OFFICIAL_KEY)];
      await render();
      await click(button("Install Paint Clone"));
      await click(button("Accept"));

      expect(mockFiles.get(join(START_MENU_PATH, "Paint Clone.url"))).toContain(
        "BaseURL=app-paint-clone"
      );
      expect(mockFiles.has(OTHER_APPS)).toBe(false);
      expect(mockFs.mkdirRecursive).not.toHaveBeenCalled();
      expect(text()).toContain(
        "Paint Clone is installedIt has an entry in the Start Menu."
      );
    });

    it("moves an entry written at the top of the menu before into Other Apps when the app is updated", async () => {
      const before =
        "[InternetShortcut]\r\nBaseURL=app-space-cadet\r\nComment=by Test Publisher\r\n";

      installSpaceCadet(
        { "internet.hosts": true, pointerLock: true, storage: true },
        "0.9.0"
      );
      mockFiles.set(SHORTCUT_PATH, before);
      await render();
      await click(row("Space Cadet"));
      await click(button("Update"));

      expect(notice()).toContain("Space Cadet was updated to 1.0.0.");
      expect(mockFiles.has(SHORTCUT_PATH)).toBe(false);
      expect(mockFiles.get(OTHER_SHORTCUT_PATH)).toBe(before);
      expect(mockFs.updateFolder).toHaveBeenCalledWith(
        START_MENU_PATH,
        undefined,
        "Space Cadet.url"
      );
    });

    it("keeps an entry the user put in another folder where it is when the app is updated", async () => {
      const games = join(START_MENU_PATH, "Games");

      installSpaceCadet(
        { "internet.hosts": true, pointerLock: true, storage: true },
        "0.9.0"
      );
      startMenuFolder("Games");
      mockFiles.set(
        join(games, "Space Cadet.url"),
        "[InternetShortcut]\r\nBaseURL=app-space-cadet\r\n"
      );
      await render();
      await click(row("Space Cadet"));
      await click(button("Update"));

      expect(notice()).toContain("Space Cadet was updated to 1.0.0.");
      expect(mockFiles.has(join(games, "Space Cadet.url"))).toBe(true);
      expect(mockFiles.has(OTHER_APPS)).toBe(false);
    });

    it("removes a third-party app's entry on uninstall, and Other Apps with the last one", async () => {
      const paintShortcut = join(OTHER_APPS, "Paint Clone.url");

      installSpaceCadet({ pointerLock: true });
      mockInstalled.set("paint-clone", installedRecord(PAINT, { files: true }));
      startMenuFolder("Other Apps");
      mockFiles.set(
        OTHER_SHORTCUT_PATH,
        "[InternetShortcut]\r\nBaseURL=app-space-cadet\r\n"
      );
      mockFiles.set(
        paintShortcut,
        "[InternetShortcut]\r\nBaseURL=app-paint-clone\r\n"
      );
      await render();
      await click(row("Space Cadet"));
      await click(button("Uninstall"));
      await click(confirmButton("Uninstall"));

      expect([
        mockFiles.has(OTHER_SHORTCUT_PATH),
        mockFiles.has(OTHER_APPS),
      ]).toStrictEqual([false, true]);

      await click(row("Paint Clone"));
      await click(button("Uninstall"));
      await click(confirmButton("Uninstall"));

      expect([
        mockFiles.has(paintShortcut),
        mockFiles.has(OTHER_APPS),
      ]).toStrictEqual([false, false]);
      expect(mockFs.updateFolder).toHaveBeenCalledWith(
        START_MENU_PATH,
        undefined,
        "Other Apps"
      );
      expect(notice()).toContain("Paint Clone was uninstalled.");
    });
  });

  it("refuses a pack whose bytes do not match the catalog's sha256", async () => {
    mockPacks.set(
      "/packs/space-cadet.zip",
      bytesOf({ ...SPACE_CADET, id: "x" })
    );
    await render();
    await click(button("Install Space Cadet"));
    await click(button("Accept"));

    expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    expect(notice()).toContain(
      "Space Cadet could not be installed: the downloaded pack does not match the catalog's checksum"
    );
    expect(mockFiles.size).toBe(0);
  });

  it("goes back to the list on deny without installing", async () => {
    await render();
    await click(button("Install Paint Clone"));
    await click(button("Deny"));

    expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    expect(text()).toContain("Other apps (2)");
  });

  it("saves a permission switch from the details and notes the restart", async () => {
    installSpaceCadet({
      "internet.hosts": true,
      pointerLock: true,
      storage: true,
    });
    await render();
    await click(row("Space Cadet"));

    expect(text()).toContain(
      "Some changes take effect when the app is opened again (close its window and open it again): pointer lock, internet access. The others take effect at once."
    );

    await click(switchFor(INTERNET_LINE));

    expect(mockPackStore.setGrants).toHaveBeenCalledWith("space-cadet", {
      "internet.hosts": false,
      pointerLock: true,
      storage: true,
    });
    expect(switchFor(INTERNET_LINE).getAttribute("aria-checked")).toBe("false");
  });

  it("offers, under links and downloads, to go ahead without the OS's question, saved for the app and dimmed while the permission is off", async () => {
    const BROWSING = {
      ...PAINT,
      id: "browsing",
      name: "Browsing",
      permissions: [{ key: "links" }, { key: "downloads" }],
    };

    mockInstalled.set(
      "browsing",
      installedRecord(BROWSING, { downloads: false, links: true })
    );
    await render();
    await click(row("Browsing"));

    expect(box("Save files to this computer without asking").disabled).toBe(
      true
    );

    await click(box("Open web links without asking"));

    expect(mockPackStore.setAutoAccept).toHaveBeenCalledWith(
      "browsing",
      "links",
      true
    );
    expect(box("Open web links without asking").checked).toBe(true);
    expect(text()).toContain("Browsing opens web links without asking now.");
  });

  describe("the folders an app is granted (files.folder)", () => {
    const VIDEOS = "/Users/Public/Videos";
    const TUBE = {
      ...PAINT,
      id: "tube",
      name: "Tube",
      permissions: [
        { key: "files.folder", suggested: VIDEOS },
        { key: "storage" },
      ],
    };

    const installTube = (folders: string[], folderOn = true): void => {
      mockInstalled.set("tube", {
        ...installedRecord(TUBE, { "files.folder": folderOn, storage: true }),
        ...(folders.length > 0 && {
          folders: folders.map((folder) => ({ at: 1, folder })),
        }),
      });
    };

    type PickerRequest = {
      directory?: string;
      mode: string;
      resolve: (paths: null | string[]) => void;
      title: string;
    };

    const lastPicker = (): PickerRequest =>
      (mockOpen.mock.calls.at(-1) as [string, { filePicker: PickerRequest }])[1]
        .filePicker;

    // eslint-disable-next-line unicorn/no-null
    const CANCELLED = null;

    const answerPicker = async (paths: null | string[]): Promise<void> => {
      await act(async () => {
        lastPicker().resolve(paths);
        await Promise.resolve();
      });
      await settle();
    };

    it("shows each under its line, with Change… and Forget", async () => {
      installTube([VIDEOS]);
      await render();
      await click(row("Tube"));

      expect(text()).toContain(`Folder: ${VIDEOS}`);
      expect(button(`Change ${VIDEOS}`).textContent).toBe("Change…");

      await click(button(`Forget ${VIDEOS}`));

      expect(mockPackStore.forgetFolder).toHaveBeenCalledWith("tube", VIDEOS);
      expect(text()).toContain("No folder chosen yet");
    });

    it("opens the OS's folder picker at the folder for Change…, and puts the one chosen in its place", async () => {
      installTube([VIDEOS]);
      await render();
      await click(row("Tube"));
      await click(button(`Change ${VIDEOS}`));

      expect(lastPicker()).toMatchObject({
        defaultName: "Tube",
        directory: VIDEOS,
        mode: "folder",
        title: "Choose a folder for Tube",
      });

      await answerPicker(["/Users/Public/Music"]);

      expect(mockPackStore.replaceFolder).toHaveBeenCalledWith(
        "tube",
        VIDEOS,
        "/Users/Public/Music"
      );
      expect(text()).toContain("Folder: /Users/Public/Music");
    });

    it("dims its folders while the folder switch is off, saying they are not used, and says so of one chosen then", async () => {
      installTube([VIDEOS], false);
      await render();
      await click(row("Tube"));

      const folders = container.querySelector(".folders");

      expect(folders?.classList.contains("off")).toBe(true);
      expect(folders?.textContent).toContain(FOLDERS_OFF_TEXT);

      await click(button(`Change ${VIDEOS}`));
      await answerPicker(["/Users/Public/Music"]);

      expect(text()).toContain(
        "Tube keeps /Users/Public/Music, to use once its folder switch is on."
      );
      expect(text()).not.toContain("Tube can use");
    });

    it("grants a folder chosen with Choose… at the manifest's suggestion, and nothing when cancelled", async () => {
      installTube([]);
      await render();
      await click(row("Tube"));
      await click(button("Choose…"));

      expect(lastPicker()).toMatchObject({ directory: VIDEOS, mode: "folder" });

      await answerPicker(CANCELLED);

      expect(mockPackStore.grantFolder).not.toHaveBeenCalled();

      await click(button("Choose…"));
      await answerPicker(["/Users/Public/Music"]);

      expect(mockPackStore.grantFolder).toHaveBeenCalledWith(
        "tube",
        "/Users/Public/Music"
      );
    });
  });

  it("asks before uninstalling, and cancel keeps the app", async () => {
    installSpaceCadet({ pointerLock: true });
    await render();
    await click(row("Space Cadet"));
    await click(button("Uninstall"));

    expect(text()).toContain("Uninstall Space Cadet?");

    await click(button("Cancel"));

    expect(mockPackStore.uninstallApp).not.toHaveBeenCalled();
    expect(text()).not.toContain("Uninstall Space Cadet?");
  });

  it("says that an app the OS ships keeps its Start Menu entry when uninstalled", async () => {
    installSpaceCadet({ pointerLock: true });
    setBuiltInApps(
      parseCatalog([await catalogEntry(SPACE_CADET)]).map((entry) => ({
        entry,
      }))
    );
    await render();
    await click(row("Space Cadet"));
    await click(button("Uninstall"));

    expect(text()).toContain(
      "Uninstall Space Cadet? Its app data and permissions are removed too. It comes with the OS, so it stays in the Start Menu and under Other apps, and is installed again when you open it or press Install."
    );
    expect(text()).not.toContain("Start Menu entry are removed");
  });

  describe("the AutoTube pack the OS ships", () => {
    const AUTOTUBE = JSON.parse(
      readFileSync(
        join(process.cwd(), "packs", "autotube", "manifest.json"),
        "utf8"
      )
    ) as FakeManifest;

    const shipAutoTube = async (): Promise<void> => {
      catalog = [await catalogEntry(AUTOTUBE), await catalogEntry(PAINT)];
      setBuiltInApps(
        parseCatalog([await catalogEntry(AUTOTUBE)]).map((entry) => ({
          entry,
        }))
      );
    };

    it("is listed under Other apps with Install before it is installed, and Install leads to its install screen", async () => {
      await shipAutoTube();
      await render();

      const other = [...container.querySelectorAll(".group")].find((group) =>
        group.querySelector("h3")?.textContent?.startsWith("Other apps")
      );

      expect(
        [...(other?.querySelectorAll(".name") ?? [])].map(
          ({ textContent }) => textContent
        )
      ).toContain("AutoTube");
      expect(other?.textContent).toContain(SHIPPED_FROM_OS);

      await click(button("Install AutoTube"));

      expect(text()).toContain("This app asks for");
      expect(mockOpen).not.toHaveBeenCalled();
      expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    });

    it("is listed under Other apps, not under Part of Autonomi OS, from the Start Menu the OS ships", async () => {
      copyFolder(
        join(process.cwd(), "public", START_MENU_PATH),
        START_MENU_PATH
      );
      await shipAutoTube();
      await render();

      const other = [...container.querySelectorAll(".group")].find((group) =>
        group.querySelector("h3")?.textContent?.startsWith("Other apps")
      );

      expect(
        [...(other?.querySelectorAll(".name") ?? [])].map(
          ({ textContent }) => textContent
        )
      ).toContain("AutoTube");
      expect(osRows().map((rowText) => rowText.split("|")[0])).not.toContain(
        "AutoTube"
      );
    });

    it("shows its eleven permissions, its folder row and the Uninstall of an app the OS ships", async () => {
      await shipAutoTube();
      mockInstalled.set(
        "autotube",
        installedRecord(
          AUTOTUBE,
          Object.fromEntries(
            AUTOTUBE.permissions.map(({ key }) => [String(key), true])
          )
        )
      );
      await render();
      await click(row("AutoTube"));

      expect(switches()).toHaveLength(11);
      expect(text()).toContain(
        "No folder chosen yet: the app asks for one when it needs it."
      );

      await click(button("Uninstall"));

      expect(text()).toContain(
        "Uninstall AutoTube? Its app data and permissions are removed too. It comes with the OS, so it stays in the Start Menu and under Other apps, and is installed again when you open it or press Install."
      );
    });
  });

  it("keeps the Start Menu entry of an app the OS ships also when the catalog could not be read", async () => {
    catalog = undefined;
    mockInstalled.set(
      "paint",
      installedRecord({ ...PAINT, id: "paint", name: "Paint" }, { files: true })
    );
    mockFiles.set(
      PAINT_SHORTCUT_PATH,
      "[InternetShortcut]\nBaseURL=app-paint\n"
    );
    await render();
    await click(row("Paint"));
    await click(button("Uninstall"));

    expect(text()).toContain(
      "It comes with the OS, so it stays in the Start Menu"
    );

    await click(confirmButton("Uninstall"));

    expect(mockPackStore.uninstallApp).toHaveBeenCalledWith("paint");
    expect(mockFiles.has(PAINT_SHORTCUT_PATH)).toBe(true);
  });

  it("tells the pack store the owner keys of the catalog it lists", async () => {
    const ownerKey = Buffer.alloc(32, 9).toString("base64url");

    catalog = [
      await catalogEntry(SPACE_CADET),
      {
        autonomi: "c".repeat(64),
        id: "owned-game",
        name: "Owned Game",
        owner: true,
        permissions: [],
        publicKey: ownerKey,
        publisher: "Game Studio",
        shipped: false,
        version: "1.0.0",
      },
    ];
    await render();

    try {
      expect(getCatalogOwnerKey("owned-game")).toBe(ownerKey);
    } finally {
      setCatalogOwnerKeys(new Map());
    }
  });

  it("uninstalling closes the app's windows and removes only its shortcut", async () => {
    installSpaceCadet({ pointerLock: true });
    mockFiles.set(
      SHORTCUT_PATH,
      "[InternetShortcut]\nBaseURL=app-space-cadet\n"
    );
    mockFiles.set(PAINT_SHORTCUT_PATH, "[InternetShortcut]\nBaseURL=Paint\n");
    mockProcesses["app-space-cadet__1"] = {};
    await render();
    await click(row("Space Cadet"));
    await click(button("Uninstall"));
    await click(confirmButton("Uninstall"));

    expect(mockCloseWithTransition).toHaveBeenCalledWith("app-space-cadet__1");
    expect(mockPackStore.uninstallApp).toHaveBeenCalledWith("space-cadet");
    expect(mockFiles.has(SHORTCUT_PATH)).toBe(false);
    expect(mockFiles.has(PAINT_SHORTCUT_PATH)).toBe(true);
    expect(notice()).toContain("Space Cadet was uninstalled.");
  });

  it("uninstalls nothing when the user keeps a window of the app open on its unsaved work, asking no more", async () => {
    installSpaceCadet({ pointerLock: true, storage: true });
    mockFiles.set(
      SHORTCUT_PATH,
      "[InternetShortcut]\nBaseURL=app-space-cadet\n"
    );
    keepSpaceCadetData();
    mockProcesses["app-space-cadet__1"] = {};
    mockProcesses["app-space-cadet__2"] = {};
    mockCloseWithTransition.mockReturnValueOnce(false);
    await render();
    await click(row("Space Cadet"));
    await click(button("Uninstall"));
    await click(confirmButton("Uninstall"));

    expect(mockCloseWithTransition.mock.calls).toStrictEqual([
      ["app-space-cadet__1"],
    ]);
    expect(mockPackStore.uninstallApp).not.toHaveBeenCalled();
    expect([
      mockFiles.has(SHORTCUT_PATH),
      mockFiles.has("/AppData/space-cadet/saves/slot1.bin"),
    ]).toStrictEqual([true, true]);
    expect(notice()).toContain(
      "Space Cadet was not uninstalled: its window stays open."
    );
  });

  it("clears no app data when the user keeps a window of the app open on its unsaved work", async () => {
    installSpaceCadet({ pointerLock: true, storage: true });
    keepSpaceCadetData();
    mockProcesses["app-space-cadet__1"] = {};
    mockCloseWithTransition.mockReturnValueOnce(false);
    await render();
    await click(row("Space Cadet"));
    await click(button("Clear app data"));
    await click(confirmButton("Clear app data"));

    expect(mockPackStore.clearAppData).not.toHaveBeenCalled();
    expect(mockFs.deletePath).not.toHaveBeenCalled();
    expect(notice()).toContain(
      "Space Cadet's app data was not cleared: its window stays open."
    );
    expect(usageLine()).toBe("Using 4 KB of 50 MB");
  });

  it.each([
    ["Uninstall", "Uninstall"],
    ["Clear app data", "Clear app data"],
  ])(
    "%s deletes the files the app kept in the OS, and only those",
    async (action, confirmation) => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockFiles.set("/AppData/space-cadet", "");
      mockFiles.set("/AppData/paint", "");
      await render();
      await click(row("Space Cadet"));
      await click(button(action));
      await click(confirmButton(confirmation));

      expect(mockFs.deletePath).toHaveBeenCalledWith("/AppData/space-cadet");
      expect(mockFiles.has("/AppData/space-cadet")).toBe(false);
      expect(mockFiles.has("/AppData/paint")).toBe(true);
      expect(mockFs.updateFolder).toHaveBeenCalledWith(
        "/AppData",
        "",
        "space-cadet"
      );
    }
  );

  it("asks before clearing app data", async () => {
    installSpaceCadet({ pointerLock: true });
    await render();
    await click(row("Space Cadet"));
    await click(button("Clear app data"));

    expect(text()).toContain("Clear Space Cadet's app data?");

    await click(confirmButton("Clear app data"));

    expect(mockPackStore.clearAppData).toHaveBeenCalledWith("space-cadet");
    expect(notice()).toContain("Space Cadet's app data was cleared.");
  });

  it("shows what an installed app keeps, settings and files, against its one limit", async () => {
    installSpaceCadet({ pointerLock: true, storage: true });
    keepSpaceCadetData();
    await render();
    await click(row("Space Cadet"));

    expect(usageLine()).toBe("Using 4 KB of 50 MB");
    expect(button("Clear app data")).toBeDefined();
  });

  it("measures again after Clear app data", async () => {
    installSpaceCadet({ pointerLock: true, storage: true });
    keepSpaceCadetData();
    await render();
    await click(row("Space Cadet"));
    await click(button("Clear app data"));
    await click(confirmButton("Clear app data"));

    expect(notice()).toContain("Space Cadet's app data was cleared.");
    expect(usageLine()).toBe("Using 0 bytes of 50 MB");
  });

  it("shows the limit the installed manifest names", async () => {
    mockInstalled.set(
      "space-cadet",
      installedRecord(
        {
          ...SPACE_CADET,
          permissions: [{ key: "storage", quota: 10 * 1024 * 1024 }],
        },
        { storage: true }
      )
    );
    await render();
    await click(row("Space Cadet"));

    expect(usageLine()).toBe("Using 0 bytes of 10 MB");
  });

  it("shows no usage for an app that neither asks for storage nor keeps anything", async () => {
    mockInstalled.set("paint-clone", installedRecord(PAINT, { files: true }));
    await render();
    await click(row("Paint Clone"));

    expect(text()).toContain("Version 2.0.0");
    expect(usageLine()).toBeUndefined();
  });

  it("says nothing about usage when it cannot be measured", async () => {
    installSpaceCadet({ pointerLock: true, storage: true });
    mockFs.stat.mockRejectedValueOnce(new Error("EIO"));
    keepSpaceCadetData();
    await render();
    await click(row("Space Cadet"));

    expect(text()).toContain("Version 1.0.0");
    expect(usageLine()).toBeUndefined();
  });

  it("applies an update straight away when it asks for nothing new", async () => {
    installSpaceCadet(
      { "internet.hosts": false, pointerLock: true, storage: true },
      "0.9.0"
    );
    await render();

    expect(row("Space Cadet").textContent).toContain("Update 1.0.0");

    await click(row("Space Cadet"));
    await click(button("Update"));

    expect(mockPackStore.installPackFromBytes).toHaveBeenCalledTimes(1);
    expect(installOptions().grants).toStrictEqual({
      "internet.hosts": false,
      pointerLock: true,
      storage: true,
    });
    expect(notice()).toContain("Space Cadet was updated to 1.0.0.");
    expect(text()).toContain("Version 1.0.0");
  });

  it("shows the install screen with the new lines marked when an update asks for more", async () => {
    mockInstalled.set(
      "space-cadet",
      installedRecord(
        {
          ...SPACE_CADET,
          permissions: [{ key: "pointerLock", required: true }],
        },
        { pointerLock: true },
        "0.9.0"
      )
    );
    await render();
    await click(row("Space Cadet"));
    await click(button("Update"));

    expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    expect(text()).toContain("Update 0.9.0 to 1.0.0");
    expect(
      [...container.querySelectorAll(".badge.new")].map(
        (element) => element.textContent
      )
    ).toStrictEqual(["New", "New"]);

    await click(button("Accept"));

    expect(mockPackStore.installPackFromBytes).toHaveBeenCalledTimes(1);
    expect(installOptions().grants).toStrictEqual({
      "internet.hosts": true,
      pointerLock: true,
      storage: true,
    });
  });

  describe("the scroll of its views", () => {
    it("starts the details at their top after Accept at the end of an update's install screen", async () => {
      installSpaceCadetAskingMore();
      await render();
      await click(row("Space Cadet"));
      await click(button("Update"));
      scrollContent(97);
      await click(button("Accept"));

      expect(text()).toContain("Version 1.0.0");
      expect(viewBox().scrollTop).toBe(0);
    });

    it("starts an install screen at its top, and the done screen after it", async () => {
      await render();
      scrollContent(240);
      await click(row("Space Cadet"));

      const installScreen = viewBox().scrollTop;

      scrollContent(120);
      await click(button("Accept"));

      expect(installScreen).toBe(0);
      expect(heading()).toBe("Space Cadet");
      expect(viewBox().scrollTop).toBe(0);
    });

    it("starts an app's details at their top, and the list where it was left on the way back", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      await render();
      scrollContent(300);
      await click(row("Space Cadet"));

      const details = viewBox().scrollTop;

      scrollContent(50);
      await click(button("Back"));

      expect(details).toBe(0);
      expect(viewBox().scrollTop).toBe(300);
    });
  });

  it("opens an installed app once its process entry exists", async () => {
    installSpaceCadet({ pointerLock: true });
    await render();
    await click(button("Open Space Cadet"));

    expect(mockOpen).not.toHaveBeenCalled();
    expect(notice()).toContain("not ready to open yet");

    await click(button("Dismiss"));

    expect(notice()).toBeUndefined();

    processDirectory["app-space-cadet"] = {
      ...processDirectory.Marked,
      title: "Space Cadet",
    };
    await click(button("Open Space Cadet"));

    expect(mockOpen).toHaveBeenCalledWith("app-space-cadet");
  });

  it("shows the catalog's publisher key and installs only a pack signed with it", async () => {
    catalog = [await catalogEntry(SPACE_CADET, PUBLISHER_KEY)];
    await render();
    await click(button("Install Space Cadet"));

    expect(publisherLine()).toBe(
      `Test Publisher · key ${keyFingerprint(PUBLISHER_KEY)}`
    );

    await click(button("Accept"));

    expect(installOptions().expectedPublisherKey).toBe(PUBLISHER_KEY);
  });

  it("shows Official with the publisher and the whole fingerprint for an official key", async () => {
    catalog = [await catalogEntry(PAINT, OFFICIAL_KEY)];
    await render();
    await click(button("Install Paint Clone"));

    expect(publisherLine()).toBe(
      `Official · Painters · key ${keyFingerprint(OFFICIAL_KEY)}`
    );
    expect(
      container.querySelector(".screen .publisher .official")?.textContent
    ).toBe("Official");
    expect(text()).not.toContain("Not in your app list");
  });

  it("shows the pinned key in the details, or that none is known", async () => {
    mockInstalled.set("space-cadet", {
      ...installedRecord(SPACE_CADET, { pointerLock: true }),
      publisherKey: OFFICIAL_KEY,
    });
    mockInstalled.set("paint-clone", installedRecord(PAINT, { files: true }));
    await render();
    await click(row("Space Cadet"));

    expect(publisherLine()).toBe(
      `Official · Test Publisher · key ${keyFingerprint(OFFICIAL_KEY)}`
    );

    await click(button("Back"));
    await click(row("Paint Clone"));

    expect(publisherLine()).toBe("Painters · key unknown");
    expect(text()).not.toContain("Show full key");
  });

  it("shows the full key in the details on request", async () => {
    mockInstalled.set("space-cadet", {
      ...installedRecord(SPACE_CADET, { pointerLock: true }),
      publisherKey: PUBLISHER_KEY,
    });
    await render();
    await click(row("Space Cadet"));

    expect([
      fullKey(),
      button("Show full key").getAttribute("aria-expanded"),
    ]).toStrictEqual([undefined, "false"]);

    await click(button("Show full key"));

    expect([
      fullKey(),
      button("Hide full key").getAttribute("aria-expanded"),
    ]).toStrictEqual([`Publisher key ${PUBLISHER_KEY}`, "true"]);

    await click(button("Hide full key"));

    expect(fullKey()).toBeUndefined();
  });

  it("shows the update screen with the new signer when an update is signed with another key", async () => {
    catalog = [await catalogEntry(SPACE_CADET, OFFICIAL_KEY)];
    mockInstalled.set("space-cadet", {
      ...installedRecord(
        SPACE_CADET,
        { "internet.hosts": true, pointerLock: true, storage: true },
        "0.9.0"
      ),
      publisherKey: PUBLISHER_KEY,
    });
    await render();
    await click(row("Space Cadet"));
    await click(button("Update"));

    expect(mockPackStore.installPackFromBytes).not.toHaveBeenCalled();
    expect(text()).toContain("Update 0.9.0 to 1.0.0");
    expect(publisherLine()).toBe(
      `Official · Test Publisher · key ${keyFingerprint(OFFICIAL_KEY)}`
    );

    await click(button("Accept"));

    expect(installOptions().expectedPublisherKey).toBe(OFFICIAL_KEY);
  });

  it("applies an update signed with the pinned key straight away", async () => {
    catalog = [await catalogEntry(SPACE_CADET, PUBLISHER_KEY)];
    mockInstalled.set("space-cadet", {
      ...installedRecord(
        SPACE_CADET,
        { "internet.hosts": true, pointerLock: true, storage: true },
        "0.9.0"
      ),
      publisherKey: PUBLISHER_KEY,
    });
    await render();
    await click(row("Space Cadet"));

    expect(publisherLine()).toBe(
      `Test Publisher · key ${keyFingerprint(PUBLISHER_KEY)}`
    );

    await click(button("Update"));

    expect(mockPackStore.installPackFromBytes).toHaveBeenCalledTimes(1);
    expect(installOptions().expectedPublisherKey).toBe(PUBLISHER_KEY);
  });

  it("says plainly that an app is already installed from a different publisher", async () => {
    mockPackStore.installPackFromBytes.mockRejectedValueOnce(
      Object.assign(
        new Error(
          "Space Cadet is already installed from a different publisher"
        ),
        { name: PUBLISHER_MISMATCH_ERROR_NAME }
      )
    );
    await render();
    await click(button("Install Space Cadet"));
    await click(button("Accept"));

    expect(notice()).toBe(
      "Space Cadet is already installed from a different publisher.×"
    );
    expect(mockFiles.size).toBe(0);
  });

  it("says why a pack's signature was refused", async () => {
    mockPackStore.installPackFromBytes.mockRejectedValueOnce(
      packSignatureError("the pack's signature does not verify")
    );
    await render();
    await click(button("Install Space Cadet"));
    await click(button("Accept"));

    expect(notice()).toBe(
      "Space Cadet could not be installed: the pack's signature does not verify×"
    );
    expect(text()).toContain("This app asks for");
  });

  describe("the storage limit in the details", () => {
    const MB = 1024 * 1024;

    afterEach(() => {
      delete (navigator as { storage?: unknown }).storage;
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    });

    it("shows a labelled slider in 10 MB steps at the app's limit, with the usage beside it", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      keepSpaceCadetData();
      await showSpaceCadet();

      expect(control()).toStrictEqual({
        label: "Storage limit",
        max: "103",
        min: "1",
        output: "50 MB",
        reset: true,
        save: true,
        step: "1",
        usage: "Using 4 KB of 50 MB",
        value: "5",
        valueText: "50 MB",
      });
      expect(button("Clear app data")).toBeDefined();
    });

    it("saves a raised limit, which the details then show", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      keepSpaceCadetData();
      await showSpaceCadet();
      await slide(20);

      expect(control()).toMatchObject({
        output: "200 MB",
        save: false,
        usage: "Using 4 KB of 50 MB",
        valueText: "200 MB",
      });

      await click(button("Save"));

      expect(mockPackStore.setStorageLimit).toHaveBeenCalledWith(
        "space-cadet",
        200 * MB,
        { browserLimited: false, max: 1024 * MB, min: 10 * MB }
      );
      expect(control()).toMatchObject({
        output: "200 MB",
        reset: false,
        save: true,
        usage: "Using 4 KB of 200 MB",
        value: "20",
      });
      expect(notice()).toBe("Space Cadet's storage limit is now 200 MB.×");
      expect(text()).toContain(
        "You set this limit. The app's default is 50 MB."
      );
    });

    it("names the limit in force in the storage permission's line", async () => {
      mockInstalled.set("space-cadet", {
        ...installedRecord(SPACE_CADET, { pointerLock: true, storage: true }),
        storageLimitBytes: 300 * MB,
      });
      await showSpaceCadet();

      expect(
        switchFor(
          "App data: keeps its settings and files on this computer (up to 300 MB)"
        )
      ).toBeDefined();
      expect(control()).toMatchObject({ reset: false, value: "30" });
    });

    it("reaches exactly 1 GB at its last position", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      await showSpaceCadet();
      await slide(103);

      expect(control()).toMatchObject({ output: "1 GB", valueText: "1 GB" });

      await press("Enter");

      expect(mockPackStore.setStorageLimit).toHaveBeenCalledWith(
        "space-cadet",
        1024 * MB,
        expect.objectContaining({ max: 1024 * MB })
      );
    });

    it("saves with Enter and puts the slider back with Escape or Cancel", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      await showSpaceCadet();
      await slide(8);
      await press("Escape");

      const afterEscape = control();

      await slide(9);
      await click(button("Cancel"));

      const afterCancel = control();

      await slide(7);
      await press("Enter");

      expect({ afterCancel, afterEscape }).toStrictEqual({
        afterCancel: afterEscape,
        afterEscape: expect.objectContaining({
          output: "50 MB",
          save: true,
          value: "5",
        }) as unknown,
      });
      expect(mockPackStore.setStorageLimit.mock.calls).toStrictEqual([
        [
          "space-cadet",
          70 * MB,
          { browserLimited: false, max: 1024 * MB, min: 10 * MB },
        ],
      ]);
    });

    it("reads a default under 10 MB as the limit in force, at a position of its own", async () => {
      mockInstalled.set(
        "space-cadet",
        installedRecord(
          {
            ...SPACE_CADET,
            permissions: [
              { key: "pointerLock", required: true },
              { key: "storage", quota: MB, reason: "Keeps high scores" },
            ],
          },
          { pointerLock: true, storage: true }
        )
      );
      await showSpaceCadet();

      const atDefault = control();

      await slide(1);

      const moved = control();

      await slide(0);

      expect(atDefault).toStrictEqual({
        label: "Storage limit",
        max: "103",
        min: "0",
        output: "1 MB, the app's default",
        reset: true,
        save: true,
        step: "1",
        usage: "Using 0 bytes of 1 MB",
        value: "0",
        valueText: "1 MB, the app's default",
      });
      expect(moved).toMatchObject({
        output: "10 MB",
        save: false,
        value: "1",
        valueText: "10 MB",
      });
      expect(control()).toStrictEqual(atDefault);
    });

    it("sets 10 MB from a default under it", async () => {
      mockInstalled.set(
        "space-cadet",
        installedRecord(
          {
            ...SPACE_CADET,
            permissions: [{ key: "storage", quota: MB }],
          },
          { storage: true }
        )
      );
      await showSpaceCadet();
      await slide(1);
      await press("Enter");

      expect(mockPackStore.setStorageLimit).toHaveBeenCalledWith(
        "space-cadet",
        10 * MB,
        { browserLimited: false, max: 1024 * MB, min: 10 * MB }
      );
      expect(control()).toMatchObject({
        min: "1",
        output: "10 MB",
        usage: "Using 0 bytes of 10 MB",
        value: "1",
      });
    });

    it("reads a limit the user set under what the app now keeps as theirs, before the steps", async () => {
      mockInstalled.set("space-cadet", {
        ...installedRecord(SPACE_CADET, { pointerLock: true, storage: true }),
        storageLimitBytes: 20 * MB,
      });
      mockSettings.set("space-cadet", 25 * MB);
      await showSpaceCadet();

      expect(control()).toMatchObject({
        min: "2",
        output: "20 MB, the limit you set",
        reset: false,
        usage: "Using 25 MB of 20 MB",
        value: "2",
      });

      await slide(3);

      expect(control()).toMatchObject({ output: "30 MB", save: false });
    });

    it("cannot go below what the app keeps, rounded up to a step", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockSettings.set("space-cadet", 25 * MB + 1);
      await showSpaceCadet();
      await slide(1);

      expect(control()).toMatchObject({
        min: "3",
        output: "30 MB",
        usage: "Using 25 MB of 50 MB",
        value: "3",
      });
    });

    it("cannot go above the browser's room, and says so", async () => {
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {
          estimate: () => Promise.resolve({ quota: 300 * MB, usage: 150 * MB }),
        },
      });
      installSpaceCadet({ pointerLock: true, storage: true });
      await showSpaceCadet();
      await slide(103);

      expect(control()).toMatchObject({ max: "15", output: "150 MB" });
      expect(text()).toContain(
        "The browser has room for at most 150 MB for this app, so the limit cannot go higher."
      );
    });

    it("goes back to the app's default", async () => {
      mockInstalled.set("space-cadet", {
        ...installedRecord(SPACE_CADET, { pointerLock: true, storage: true }),
        storageLimitBytes: 200 * MB,
      });
      await showSpaceCadet();

      expect(usageLine()).toBe("Using 0 bytes of 200 MB");

      await click(button("Reset to the app's default"));

      expect(mockPackStore.setStorageLimit).toHaveBeenCalledWith(
        "space-cadet",
        undefined,
        undefined
      );
      expect(control()).toMatchObject({
        output: "50 MB",
        reset: true,
        usage: "Using 0 bytes of 50 MB",
      });
      expect(notice()).toBe(
        "Space Cadet's storage limit is back to its default, 50 MB.×"
      );
    });

    it("cannot be changed while what the app keeps cannot be measured", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockFs.stat.mockRejectedValueOnce(new Error("EIO"));
      keepSpaceCadetData();
      await showSpaceCadet();

      expect(slider().disabled).toBe(true);
      expect(text()).toContain(
        "What it keeps could not be measured, so its limit cannot be changed now."
      );
    });

    it("opens straight at an app's storage limit, in view, with the slider focused", async () => {
      const scrolled = jest.fn();

      Element.prototype.scrollIntoView = scrolled;
      installSpaceCadet({ pointerLock: true, storage: true });
      mockProcesses.AppStore = {
        appStore: { app: "space-cadet", section: "storage" },
      };
      await render();

      expect(document.activeElement).toBe(slider());
      expect(scrolled.mock.contexts).toStrictEqual([
        container.querySelector(".storage-limit"),
      ]);
      expect(text()).toContain("Using 0 bytes of 50 MB");
    });

    it("moves a store that is open already to the app's storage limit", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockProcesses.AppStore = {};
      await render();

      expect(text()).toContain("Installed (1)");

      mockProcesses.AppStore = {
        appStore: { app: "space-cadet", section: "storage" },
      };
      await act(async () => {
        mockProcessListeners.forEach((listener) => listener());
        await Promise.resolve();
      });
      await settle();

      expect(document.activeElement).toBe(slider());
      expect(container.querySelector("header h2")?.textContent).toBe(
        "Space Cadet"
      );
    });

    it("measures the app on show again when it is asked for anew", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      keepSpaceCadetData();
      mockProcesses.AppStore = {
        appStore: { app: "space-cadet", section: "storage" },
      };
      await render();

      const first = usageLine();

      mockSettings.set("space-cadet", 5 * MB);
      mockProcesses.AppStore = {
        appStore: { app: "space-cadet", section: "storage" },
      };
      await act(async () => {
        mockProcessListeners.forEach((listener) => listener());
        await Promise.resolve();
      });
      await settle();

      expect({ again: usageLine(), first }).toStrictEqual({
        again: "Using 5 MB of 50 MB",
        first: "Using 4 KB of 50 MB",
      });
      expect(document.activeElement).toBe(slider());
    });

    it("takes the focus once per request: back to the list and in again leaves it alone", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockProcesses.AppStore = {
        appStore: { app: "space-cadet", section: "storage" },
      };
      await render();

      const focusedFirst = document.activeElement === slider();

      await click(button("Back"));
      await click(row("Space Cadet"));

      expect({
        focusedAgain: document.activeElement === slider(),
        focusedFirst,
      }).toStrictEqual({ focusedAgain: false, focusedFirst: true });
    });

    it("opens at an app's details without moving the focus when the storage limit is not asked for", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockProcesses.AppStore = { appStore: { app: "space-cadet" } };
      await render();

      expect(slider()).toBeDefined();
      expect(document.activeElement).not.toBe(slider());
    });
  });

  describe("opened at Models (the taskbar AI's card)", () => {
    it("brings Models into view only once the lists above it are drawn", async () => {
      const above: string[][] = [];

      const scrolled = jest.fn(() => {
        above.push(
          [...container.querySelectorAll(".group h3")].map(
            ({ textContent }) => textContent ?? ""
          )
        );
      });

      Element.prototype.scrollIntoView = scrolled;
      installSpaceCadet({ pointerLock: true, storage: true });
      mockFiles.set(
        join(START_MENU_PATH, "Settings.url"),
        startMenuEntry({ BaseURL: "Settings" })
      );
      mockProcesses.AppStore = { appStore: { section: "models" } };
      await render();

      expect(above).toStrictEqual([
        [
          "Installed (1)",
          `${OS_APPS_HEADING} (1)`,
          "Other apps (1)",
          "Imported apps (0)",
        ],
      ]);
      expect(document.activeElement).toBe(modelsHeading());
    });

    it("opens at the list with the Models section in view, its heading focused", async () => {
      const scrolled = jest.fn();

      Element.prototype.scrollIntoView = scrolled;
      mockProcesses.AppStore = { appStore: { section: "models" } };
      await render();

      expect(container.querySelector("header h2")?.textContent).toBe("Apps");
      expect(modelsHeading()?.textContent).toBe("Models (0)");
      expect(document.activeElement).toBe(modelsHeading());
      expect(scrolled.mock.contexts).toStrictEqual([modelsHeading()]);
    });

    it("moves a store open at an app's details back to the list, at Models", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      mockProcesses.AppStore = { appStore: { app: "space-cadet" } };
      await render();

      const before = container.querySelector("header h2")?.textContent;

      mockProcesses.AppStore = { appStore: { section: "models" } };
      await act(async () => {
        mockProcessListeners.forEach((listener) => listener());
        await Promise.resolve();
      });
      await settle();

      expect(before).toBe("Space Cadet");
      expect(container.querySelector("header h2")?.textContent).toBe("Apps");
      expect(document.activeElement).toBe(modelsHeading());
    });
  });
  describe("updating every app at once (Update all)", () => {
    it("shows no Update all while no installed app has an update", async () => {
      installSpaceCadet({ pointerLock: true, storage: true });
      await render();

      expect(text()).toContain("Installed (1)");
      expect(
        [...container.querySelectorAll("button")].some((element) =>
          element.textContent?.startsWith("Update all")
        )
      ).toBe(false);
    });

    it("offers Update all with the count next to the Installed heading", async () => {
      installSpaceCadet({ pointerLock: true, storage: true }, "0.9.0");
      mockInstalled.set("paint-clone", installedRecord(PAINT, { files: true }));
      await render();

      expect(
        [...container.querySelectorAll(".group .heading")].map(
          (element) => element.textContent
        )
      ).toStrictEqual(["Installed (2)Update all (1)", "Other apps (0)"]);
      expect(button("Update all (1)").disabled).toBe(false);
    });

    it("updates the apps in turn, one at a time, saying which and how far", async () => {
      installBothBehind();

      const finishFirst = holdNextInstall();
      const finishSecond = holdNextInstall();

      await render();
      await click(button("Update all (2)"));

      expect({
        ...bar(),
        ids: installedIds(),
        locked: [
          button("Update all (2)").disabled,
          row("Space Cadet").disabled,
        ],
      }).toStrictEqual({
        ids: ["paint-clone"],
        locked: [true, true],
        max: "2",
        text: "Updating 1 of 2: Paint Clone…",
        value: "0",
      });

      await finishFirst();

      expect({
        ...bar(),
        ids: installedIds(),
        paint: [badgeOf("Paint Clone"), row("Paint Clone").textContent],
      }).toStrictEqual({
        ids: ["paint-clone", "space-cadet"],
        max: "2",
        paint: [undefined, expect.stringContaining("Version 2.0.0") as unknown],
        text: "Updating 2 of 2: Space Cadet…",
        value: "1",
      });

      await finishSecond();

      expect(notice()).toBe("2 apps updated.×");
      expect({
        badges: [badgeOf("Paint Clone"), badgeOf("Space Cadet")],
        bar: bar(),
        open: button("Open Space Cadet").disabled,
        versions: [
          row("Paint Clone").textContent,
          row("Space Cadet").textContent,
        ],
      }).toStrictEqual({
        badges: [undefined, undefined],
        bar: undefined,
        open: false,
        versions: [
          expect.stringContaining("Version 2.0.0") as unknown,
          expect.stringContaining("Version 1.0.0") as unknown,
        ],
      });
    });

    it("installs what asks for nothing new first, then stops at the install screen of an update that asks for a new permission, which Accept applies", async () => {
      installSpaceCadetAskingMore();
      mockInstalled.set(
        "paint-clone",
        installedRecord(PAINT, { files: true }, "1.9.0")
      );
      await render();
      await click(button("Update all (2)"));

      expect({
        ...bar(),
        heading: heading(),
        ids: installedIds(),
        marked: [...container.querySelectorAll(".badge.new")].map(
          (element) => element.textContent
        ),
      }).toStrictEqual({
        heading: "Space Cadet",
        ids: ["paint-clone"],
        marked: ["New", "New"],
        max: "2",
        text: "Updating 2 of 2: Space Cadet. Waiting for your OK on its install screen: it asks for a new permission.",
        value: "1",
      });
      expect(text()).toContain("Update 0.9.0 to 1.0.0");
      expect(button("Accept").disabled).toBe(false);

      await click(button("Accept"));

      expect({
        grants: installOptions(1).grants,
        heading: heading(),
        ids: installedIds(),
        notice: notice(),
      }).toStrictEqual({
        grants: { "internet.hosts": true, pointerLock: true, storage: true },
        heading: "Apps",
        ids: ["paint-clone", "space-cadet"],
        notice: "2 apps updated.×",
      });
      expect(badgeOf("Space Cadet")).toBeUndefined();
    });

    it("skips an update on Deny, saying so at the end; its own Update still works", async () => {
      installSpaceCadetAskingMore();
      mockInstalled.set(
        "paint-clone",
        installedRecord(PAINT, { files: true }, "1.9.0")
      );
      await render();
      await click(button("Update all (2)"));
      await click(button("Deny"));

      expect(notice()).toBe(
        "1 app updated; Space Cadet was skipped: it needs your OK for a new permission.×"
      );
      expect({
        badge: badgeOf("Space Cadet"),
        heading: heading(),
        ids: installedIds(),
        updateAll: button("Update all (1)").disabled,
      }).toStrictEqual({
        badge: "Update 1.0.0",
        heading: "Apps",
        ids: ["paint-clone"],
        updateAll: false,
      });

      await click(row("Space Cadet"));
      await click(button("Update"));
      await click(button("Accept"));

      expect(notice()).toBe("Space Cadet was updated to 1.0.0.×");
      expect(installedIds()).toStrictEqual(["paint-clone", "space-cadet"]);
    });

    it("stops at the update screen of an app whose update is signed with a new key", async () => {
      catalog = [await catalogEntry(SPACE_CADET, OFFICIAL_KEY)];
      mockInstalled.set("space-cadet", {
        ...installedRecord(
          SPACE_CADET,
          { "internet.hosts": true, pointerLock: true, storage: true },
          "0.9.0"
        ),
        publisherKey: PUBLISHER_KEY,
      });
      await render();
      await click(button("Update all (1)"));

      expect(bar()?.text).toBe(
        "Updating 1 of 1: Space Cadet. Waiting for your OK on its install screen: its update is signed with a new key."
      );
      expect(publisherLine()).toBe(
        `Official · Test Publisher · key ${keyFingerprint(OFFICIAL_KEY)}`
      );

      await click(button("Accept"));

      expect(installOptions().expectedPublisherKey).toBe(OFFICIAL_KEY);
      expect(notice()).toBe("1 app updated.×");
    });

    it("stops after the app being updated on Cancel, saying what was left", async () => {
      installBothBehind();

      const finishFirst = holdNextInstall();

      await render();
      await click(button("Update all (2)"));
      await click(button("Cancel"));

      expect({ ...bar(), cancel: button("Cancel").disabled }).toStrictEqual({
        cancel: true,
        max: "2",
        text: "Updating 1 of 2: Paint Clone… Stopping after it.",
        value: "0",
      });

      await finishFirst();

      expect(notice()).toBe(
        "1 app updated; 1 left as it was when Update all was stopped.×"
      );
      expect(installedIds()).toStrictEqual(["paint-clone"]);
      expect(badgeOf("Space Cadet")).toBe("Update 1.0.0");
      expect(button("Update all (1)").disabled).toBe(false);
    });

    it("skips the app whose install screen waits on Cancel, and stops", async () => {
      installSpaceCadetAskingMore();
      mockInstalled.set(
        "paint-clone",
        installedRecord(PAINT, { files: true }, "1.9.0")
      );
      await render();
      await click(button("Update all (2)"));
      await click(button("Cancel"));

      expect(notice()).toBe(
        "1 app updated; Space Cadet was skipped: it needs your OK for a new permission.×"
      );
      expect({ heading: heading(), ids: installedIds() }).toStrictEqual({
        heading: "Apps",
        ids: ["paint-clone"],
      });
    });

    it("names an app that could not be updated, which keeps its update", async () => {
      installBothBehind();
      mockPackStore.installPackFromBytes.mockRejectedValueOnce(
        packSignatureError("the pack's signature does not verify")
      );
      await render();
      await click(button("Update all (2)"));

      expect(notice()).toBe(
        "1 app updated. Paint Clone could not be updated: the pack's signature does not verify.×"
      );
      expect({
        badges: [badgeOf("Paint Clone"), badgeOf("Space Cadet")],
        updateAll: button("Update all (1)").disabled,
      }).toStrictEqual({
        badges: ["Update 2.0.0", undefined],
        updateAll: false,
      });

      await click(row("Paint Clone"));

      expect(button("Update").disabled).toBe(false);
    });
  });
});
