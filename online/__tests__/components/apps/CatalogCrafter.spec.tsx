import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  sign,
  webcrypto,
} from "crypto";
import { blake3 } from "@noble/hashes/blake3";
import { bytesToHex } from "@noble/hashes/utils";
import { strToU8, type Zippable, zipSync } from "fflate";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { parseCatalog as parseMusic } from "apps/automusic/catalog";
import { parseCatalog as parseVideos } from "apps/autotube/catalog";
import type * as OpenAppStoreModule from "components/apps/AppStore/useOpenAppStore";
import CatalogCrafter from "components/apps/CatalogCrafter";
import { KINDS_FOLDER } from "components/apps/CatalogCrafter/customKinds";
import {
  type Catalog,
  type CatalogItem,
  CATALOGS_FOLDER,
  emptyCatalog,
  KINDS,
  NOT_A_CATALOG_TEXT,
  NOT_JSON_TEXT,
  serializeCatalog,
} from "components/apps/CatalogCrafter/kinds";
import {
  APP_ICON_TEXT,
  BAD_APP_FIELD_TEXT,
  BAD_APP_ICON_TEXT,
  BAD_APP_ID_TEXT,
  BAD_APP_TITLE_TEXT,
  BAD_PERMISSIONS_TEXT,
  BAD_PUBLIC_KEY_TEXT,
  BAD_SHA256_TEXT,
  BAD_SIZE_TEXT,
  BAD_TYPE_TEXT,
  catalogProblem,
  KIND_SAVED_TEXT,
  KIND_TAKEN_TEXT,
  LEFT_OUT_TEXT,
  NEEDS_CATALOG_TITLE_TEXT,
  NEEDS_PACK_ADDRESS_TEXT,
  NEEDS_PACK_TEXT,
  NEEDS_SOURCE_TEXT,
  NEEDS_VERSION_TEXT,
  NOT_A_CATALOG_AT_TEXT,
  NOT_A_PACK_TEXT,
  NOT_ADDRESS_TEXT,
  NOT_SAVED_TEXT,
  PACK_CHANGED_TEXT,
  PACK_NOT_UPLOADED_TEXT,
  SAME_APP_ID_TEXT,
  SAVED_TEXT,
  SOURCE_NAME,
  STORE_REFUSES_TEXT,
  TOO_LARGE_FOR_STORE_TEXT,
  TOO_MANY_APPS_TEXT,
  UNSAVED_QUESTION_TEXT,
  UNSAVED_TEXT,
} from "components/apps/CatalogCrafter/useCatalogCrafter";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as UploadFlowModule from "hooks/useAutonomiUploadFlow";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { parseAppCatalog, TOO_LARGE_TEXT } from "utils/apps/appCatalog";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { recordUploaded, resetSyncRecords } from "utils/apps/fileSync";
import type * as FileSyncState from "utils/apps/fileSyncState";
import {
  addImportedCatalog,
  IMPORTED_CATALOGS_KEY,
  MAX_KEPT_BYTES,
} from "utils/apps/importedCatalogs";
import { MANIFEST_FILE_NAME } from "utils/apps/manifest";
import type * as PackStore from "utils/apps/packStore";
import { canonicalJson, SIGNATURE_FILE_NAME } from "utils/apps/signature";


const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const PACK_PATH = "/Users/Public/Documents/cool.zip";
const PACK_ADDRESS = "e1".repeat(32);
const OTHER_PATH = "/Users/Public/Documents/other.zip";
const NEW_BUILD_ADDRESS = "e2".repeat(32);
const OWN_PICTURE_PATH = "/Users/Public/Pictures/own.jpg";
const APPS_PATH = `${CATALOGS_FOLDER}/My apps.json`;
const ID = "CatalogCrafter";
const MUSIC_PATH = "/Users/Public/Music/AutoMusic.json";
const MUSIC = `{"version":1,"title":"Tunes","tracks":[{"id":"t-1","title":"One","artist":"A","source":{"address":"${ADDRESS}"}}],"albums":[],"playlists":[],"liked":[]}`;
const BOOKS = `{"version":1,"kind":"books","title":"Shelf","schema":{"name":"Books","itemName":"book","itemNamePlural":"books","itemsKey":"books","imageKey":"cover","fields":[{"key":"author","label":"Author","type":"text"}]},"books":[{"id":"b-1","title":"Dune","author":"Frank Herbert","source":{"address":"${ADDRESS}"}}]}`;

const mockFiles = new Map<string, string>();
const mockFolders = new Set<string>();
const mockOpen = jest.fn();
const mockPickFile = jest.fn<Promise<null | string[]>, [FilePickerOptions]>();
const mockStart = jest.fn<
  Promise<void>,
  [Blob, { contentType: string; name: string; path?: string }, string, unknown?]
>(() => Promise.resolve());
const mockDownloadFromAutonomi = jest.fn<
  Promise<Uint8Array>,
  [AutonomiSource.AutonomiFileRef]
>();
const mockUpdateFolder = jest.fn(() => Promise.resolve());
const mockWrites = { refused: false };
const mockBytes = new Map<string, Uint8Array>();
const mockOpenAppStore = jest.fn();
const mockInspectPack = jest.fn((bytes: Uint8Array) =>
  jest
    .requireActual<typeof PackStore>("utils/apps/packStore")
    .inspectPack(bytes)
);

const fsActions = {
  deletePath: (path: string) => {
    mockFiles.delete(path);

    return Promise.resolve(true);
  },
  exists: (path: string) =>
    Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
  mkdirRecursive: (path: string) => {
    mockFolders.add(path);

    return Promise.resolve();
  },
  readdir: (folder: string) =>
    Promise.resolve(
      [...mockFiles.keys()]
        .filter(
          (path) =>
            path.startsWith(`${folder}/`) &&
            !path.slice(folder.length + 1).includes("/")
        )
        .map((path) => path.slice(folder.length + 1))
    ),
  readFile: (path: string) => {
    const bytes = mockBytes.get(path);
    const text = mockFiles.get(path);

    if (bytes) return Promise.resolve(Buffer.from(bytes));

    return text === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve(Buffer.from(text));
  },
  rename: (oldPath: string, newPath: string) => {
    const text = mockFiles.get(oldPath);

    if (text === undefined || mockFiles.has(newPath)) {
      return Promise.resolve(false);
    }
    mockFiles.delete(oldPath);
    mockFiles.set(newPath, text);

    return Promise.resolve(true);
  },
  stat: (path: string) =>
    Promise.resolve({ mtimeMs: 1000, size: mockFiles.get(path)?.length ?? 0 }),
  updateFolder: mockUpdateFolder,
  writeFile: (path: string, data: Buffer | string) => {
    if (mockWrites.refused) return Promise.resolve(false);
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  },
};

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({}) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    fsActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof FilePickerHook>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({ __esModule: true, default: () => mockPickFile })
);
jest.mock<Partial<typeof UploadFlowModule>>(
  "hooks/useAutonomiUploadFlow",
  () => ({
    __esModule: true,
    default: () =>
      ({
        busy: false,
        cancel: jest.fn(),
        copyAddress: jest.fn(),
        decline: jest.fn(),
        discard: jest.fn(),
        held: false,
        openInBrowser: jest.fn(),
        pay: jest.fn(),
        reset: jest.fn(),
        resume: jest.fn(),
        start: mockStart,
        status: { state: "idle" },
      }) as unknown as UploadFlowModule.AutonomiUploadFlow,
  })
);
jest.mock<Partial<typeof OpenAppStoreModule>>(
  "components/apps/AppStore/useOpenAppStore",
  () => ({ __esModule: true, default: () => mockOpenAppStore })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: () => <img alt="" />,
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (file) => mockDownloadFromAutonomi(file),
}));
jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  ...jest.requireActual<typeof PackStore>("utils/apps/packStore"),
  inspectPack: (bytes: Uint8Array) => mockInspectPack(bytes),
}));
jest.mock<Partial<typeof FileSyncState>>("utils/apps/fileSyncState", () => ({
  ...jest.requireActual<typeof FileSyncState>("utils/apps/fileSyncState"),
  recordUploaded: () => Promise.resolve(),
  refreshSyncRecord: () => Promise.resolve(),
  removeSyncRecord: () => Promise.resolve(),
}));

type SigningKey = { privateKey: KeyObject; publicKey: string };

const makeSigningKey = (): SigningKey => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");

  return {
    privateKey,
    publicKey: publicKey.export({ format: "jwk" }).x as string,
  };
};

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const PUBLISHER = makeSigningKey();
const ICON_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
]);
const ICON = `data:image/png;base64,${Buffer.from(ICON_BYTES).toString("base64")}`;
const PERMISSIONS = [{ key: "storage", reason: "Keeps your notes." }];
const OWN_PICTURE_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const OWN_PICTURE = `data:image/jpeg;base64,${Buffer.from(OWN_PICTURE_BYTES).toString("base64")}`;

const packFiles = (
  manifest: Readonly<Record<string, unknown>> = {}
): Record<string, Uint8Array> => ({
  "icon.png": ICON_BYTES,
  "index.html": strToU8("<!doctype html>"),
  [MANIFEST_FILE_NAME]: strToU8(
    JSON.stringify({
      entry: "index.html",
      icon: "icon.png",
      id: "cool-app",
      name: "Cool App",
      permissions: PERMISSIONS,
      publisher: "Jane",
      sdk: 1,
      version: "1.2.0",
      ...manifest,
    })
  ),
});

const signedPack = (files: Record<string, Uint8Array>): Uint8Array => {
  const signed = {
    files: Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [path, sha256(bytes)])
    ),
    manifest: sha256(files[MANIFEST_FILE_NAME]),
  };

  return zipSync({
    ...(files as Zippable),
    [SIGNATURE_FILE_NAME]: strToU8(
      JSON.stringify({
        algorithm: "ed25519",
        publicKey: PUBLISHER.publicKey,
        signature: sign(
          undefined,
          strToU8(canonicalJson(signed)),
          PUBLISHER.privateKey
        ).toString("base64url"),
        signed,
      })
    ),
  });
};

const PACK = signedPack(packFiles());
const NEW_BUILD = signedPack(packFiles({ icon: undefined, version: "1.3.0" }));
const OTHER_PACK = signedPack(
  packFiles({ icon: undefined, id: "other-app", name: "Other App" })
);

const packRecord = (
  bytes: Uint8Array = PACK,
  address = PACK_ADDRESS
): Parameters<typeof recordUploaded>[0] => ({
  address,
  blake3: bytesToHex(blake3(bytes)),
  contentType: "application/zip",
  mtimeMs: 1_760_000_000_000,
  name: "cool.zip",
  path: PACK_PATH,
  size: bytes.length,
  uploadedAt: 1_760_000_000_001,
});

const inspected = (bytes: Uint8Array): Promise<PackStore.InspectedPack> =>
  jest
    .requireActual<typeof PackStore>("utils/apps/packStore")
    .inspectPack(bytes);

const holdInspection = (found: PackStore.InspectedPack): (() => void) => {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  mockInspectPack.mockReturnValueOnce(held.then(() => found));

  return () => release?.();
};

const holdReads = (path: string): (() => void) => {
  const { readFile } = fsActions;
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const reads = jest
    .spyOn(fsActions, "readFile")
    .mockImplementation((file) =>
      file === path ? held.then(() => readFile(file)) : readFile(file)
    );

  return () => {
    reads.mockRestore();
    release?.();
  };
};

const APP: CatalogItem = {
  addedAt: "2026-11-13T12:00:00.000Z",
  extra: { permissions: PERMISSIONS },
  fields: {
    appId: "cool-app",
    publicKey: PUBLISHER.publicKey,
    publisher: "Jane",
    sha256: "ab".repeat(32),
    version: "1.2.0",
  },
  id: "a-coolappcoola",
  source: { address: PACK_ADDRESS },
  title: "Cool App",
};

const appsOf = (...items: CatalogItem[]): Catalog => ({
  ...emptyCatalog(KINDS.apps, "Jane's apps"),
  items,
});

const withFields = (fields: CatalogItem["fields"]): CatalogItem => ({
  ...APP,
  fields: { ...APP.fields, ...fields },
});

const numberedApps = (
  count: number,
  change: Partial<CatalogItem>
): CatalogItem[] =>
  Array.from({ length: count }, (_, index) => ({
    ...withFields({ appId: `app-${index}` }),
    id: `a-${index}`,
    ...change,
  }));

const bigApps = (count: number): CatalogItem[] =>
  numberedApps(count, {
    image: `data:image/png;base64,${"A".repeat(60_000)}`,
  });

const linedApps = (count: number): CatalogItem[] =>
  numberedApps(count, { description: `A${"\n".repeat(998)}Z` });

const LONG_PATH = `${CATALOGS_FOLDER}/${"Long name ".repeat(12)}.json`;

const appsLongerBy = (extra: number): CatalogItem[] => {
  const breaks = Math.floor(extra / 2);
  const partial = Math.floor(breaks / 998);

  return numberedApps(500, {}).map((app, index) => {
    const lines = Math.min(998, Math.max(0, breaks - index * 998));
    const letter = extra % 2 === 1 && index === partial ? "d" : "";

    return { ...app, description: `A${"\n".repeat(lines)}${letter}Z` };
  });
};

const keptLengthFrom = (catalog: Catalog, path: string): number => {
  const read = parseAppCatalog(serializeCatalog(catalog));

  if ("problem" in read) throw new Error(read.problem);
  window.localStorage.removeItem(IMPORTED_CATALOGS_KEY);
  addImportedCatalog(read, { path }, Number.MAX_SAFE_INTEGER);

  const length =
    window.localStorage.getItem(IMPORTED_CATALOGS_KEY)?.length ?? 0;

  window.localStorage.removeItem(IMPORTED_CATALOGS_KEY);

  return length;
};

const justTooLargeFrom = (path: string): Catalog =>
  appsOf(
    ...appsLongerBy(
      MAX_KEPT_BYTES - keptLengthFrom(appsOf(...appsLongerBy(0)), path) + 1
    )
  );

let container: HTMLDivElement;
let root: Root;

const flush = async (): Promise<void> => {
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 30);
      })
  );
};

const until = async (condition: () => boolean): Promise<void> => {
  for (let turn = 0; turn < 100 && !condition(); turn += 1) {
    // eslint-disable-next-line no-await-in-loop
    await flush();
  }
};

const mount = async (): Promise<void> => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <CatalogCrafter id={ID} />
      </ThemeProvider>
    );
  });
  await flush();
};

const buttons = (): HTMLButtonElement[] => [
  ...container.querySelectorAll("button"),
];

const press = async (label: string): Promise<void> => {
  const button = buttons().find(
    ({ textContent }) => textContent?.trim() === label
  );

  if (!button) throw new Error(`No ${label} button`);

  act(() => button.click());
  await flush();
};

const type = (
  element: HTMLInputElement | HTMLTextAreaElement,
  text: string
): void => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype,
      "value"
    )?.set?.call(element, text);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const field = (label: string): HTMLInputElement => {
  const input = [...container.querySelectorAll("label")]
    .filter(({ textContent }) => textContent === label)
    .map((found) => container.querySelector(`[id="${found.htmlFor}"]`))[0];

  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`No ${label} field`);
  }

  return input;
};

const rows = (): string[] =>
  [...container.querySelectorAll("tbody tr")].map(
    (row) => row.querySelector("td")?.textContent ?? ""
  );

const listed = (): string[] =>
  [...container.querySelectorAll("ul li .name")].map(
    ({ textContent }) => textContent ?? ""
  );

const message = (): string =>
  container.querySelector(".message")?.textContent ?? "";

const menuItems = (): string[] =>
  [...container.querySelectorAll("[role=menuitem]")].map(
    ({ textContent }) => textContent ?? ""
  );

const listedButton = (name: string): HTMLButtonElement => {
  const row = [...container.querySelectorAll("ul li button")].find(
    (button) => button.querySelector(".name")?.textContent === name
  );

  if (!(row instanceof HTMLButtonElement)) throw new Error(`No ${name} row`);

  return row;
};

const openListed = async (name: string): Promise<void> => {
  const row = listedButton(name);

  act(() => row.click());
  await flush();
};

const titleInput = (): HTMLInputElement =>
  container.querySelector("[aria-label='Catalog title']") as HTMLInputElement;

const question = (): string =>
  container.querySelector("[role=alertdialog] p")?.textContent ?? "";

const editorLine = (): string =>
  container.querySelector(".editor header .muted")?.textContent ?? "";

const addApp = async (): Promise<void> => {
  await press("New ▾");
  await press("Apps catalog");
  await press("Add app");
};

const choosePack = async (
  path: string,
  done: () => boolean = () => message() !== ""
): Promise<void> => {
  mockPickFile.mockResolvedValueOnce([path]);
  await press("Choose pack…");
  await until(done);
};

const makeKind = async (name: string, itemName: string): Promise<void> => {
  await press("New ▾");
  await press("New kind…");
  type(
    container.querySelector("[aria-label='Kind name']") as HTMLInputElement,
    name
  );
  type(field("One item is a"), itemName);
  await press("Save kind");
};

const choose = (label: string, value: string): void => {
  const select = container.querySelector(`[aria-label="${label}"]`);

  if (!(select instanceof HTMLSelectElement)) throw new Error(`No ${label}`);

  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

const labels = (): string[] =>
  [...container.querySelectorAll(".fields label")].map(
    ({ textContent }) => textContent ?? ""
  );

const headings = (): string[] =>
  [...container.querySelectorAll("thead th")].map(
    ({ textContent }) => textContent ?? ""
  );

const picture = (): string =>
  container.querySelector(".picture img")?.getAttribute("src") ??
  container.querySelector(".picture span")?.textContent ??
  "";

const choosePackButton = (): HTMLButtonElement | undefined =>
  buttons().find(({ textContent }) => textContent?.trim() === "Choose pack…");

const savedApps = (): Record<string, unknown>[] =>
  (
    JSON.parse(mockFiles.get(APPS_PATH) ?? "{}") as {
      apps?: Record<string, unknown>[];
    }
  ).apps ?? [];

const pickLater = (): ((paths: string[]) => void) => {
  let answer: ((paths: string[]) => void) | undefined;

  mockPickFile.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      })
  );

  return (paths) => answer?.(paths);
};

describe("the Catalog Crafter window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFiles.clear();
    mockFolders.clear();
    mockWrites.refused = false;
    mockFiles.set("/Users/Public/Music/AutoMusic.json", MUSIC);
    mockPickFile.mockResolvedValue([`${CATALOGS_FOLDER}/Picked.json`]);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from(MUSIC))
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  it("lists the catalogs found, with their kind, place and count, and the nine kinds under New, with New kind…", async () => {
    await mount();

    expect(listed()).toStrictEqual(["Tunes"]);
    expect(container.querySelector("ul li .where")?.textContent).toBe(
      "AutoMusic.json · /Users/Public/Music · 1 song · 206 bytes"
    );
    await press("New ▾");
    expect(menuItems()).toStrictEqual([
      "Videos catalog",
      "Music catalog",
      "Games catalog",
      "Apps catalog",
      "Programs catalog",
      "Operating systems catalog",
      "Documents catalog",
      "Flash catalog",
      "Addresses catalog",
      "Files catalog",
      "New kind…",
    ]);
  });

  it("makes a kind of the user's own: named, with a field; kept as a file in the Kinds folder, offered under New, its catalogs carrying its definition and editing its field", async () => {
    await mount();
    await press("New ▾");
    await press("New kind…");
    type(
      container.querySelector("[aria-label='Kind name']") as HTMLInputElement,
      "Recipes"
    );
    type(field("One item is a"), "recipe");
    await press("Add field");
    type(
      container.querySelector(
        "[aria-label='Field 1 label']"
      ) as HTMLInputElement,
      "Servings"
    );
    choose("Field 1 type", "number");
    await press("Save kind");

    expect(
      JSON.parse(mockFiles.get(`${KINDS_FOLDER}/recipes.json`) ?? "{}")
    ).toMatchObject({
      catalogKind: 1,
      fields: [{ key: "servings", label: "Servings", type: "number" }],
      id: "recipes",
      itemsKey: "recipes",
    });
    expect(message()).toBe(KIND_SAVED_TEXT("Recipes"));

    await press("New ▾");
    expect(menuItems()).toContain("Recipes catalog");
    await press("Recipes catalog");

    const written = JSON.parse(
      mockFiles.get(`${CATALOGS_FOLDER}/My recipes.json`) ?? "{}"
    ) as Record<string, unknown>;

    expect([
      written.kind,
      (written.schema as Record<string, unknown>).name,
      written.recipes,
    ]).toStrictEqual(["recipes", "Recipes", []]);
    await press("Add recipe");
    expect(field("Servings").type).toBe("number");
  });

  it("opens a catalog of a kind it does not keep from the definition the file carries, and keeps the kind on request", async () => {
    mockFiles.set(`${CATALOGS_FOLDER}/Shelf.json`, BOOKS);
    await mount();

    expect(listed()).toStrictEqual(["Shelf", "Tunes"]);
    await openListed("Shelf");
    expect([rows(), field("Author").value]).toStrictEqual([
      ["Dune"],
      "Frank Herbert",
    ]);
    expect(
      buttons().some(({ textContent }) => textContent === "Keep this kind")
    ).toBe(true);
    await press("Keep this kind");
    expect(
      JSON.parse(mockFiles.get(`${KINDS_FOLDER}/books.json`) ?? "{}")
    ).toMatchObject({ id: "books", imageKey: "cover", name: "Books" });
    expect(
      buttons().some(({ textContent }) => textContent === "Edit kind…")
    ).toBe(true);
  });

  it("makes a new catalog from a kind's sample in Documents/Catalogs, and opens it in the editor", async () => {
    await mount();
    await press("New ▾");
    await press("Videos catalog");

    const written = mockFiles.get(`${CATALOGS_FOLDER}/My videos.json`) ?? "";

    expect("catalog" in parseVideos(written)).toBe(true);
    expect(listed()).toStrictEqual(["My videos", "Tunes"]);
    expect(
      (
        container.querySelector(
          "[aria-label='Catalog title']"
        ) as HTMLInputElement
      ).value
    ).toBe("My videos");
    expect(rows()).toStrictEqual(["LEGO (sample from try.autonomi.com)"]);
  });

  it("edits the open catalog: its title, an item's fields, an item added and removed; Save writes what AutoTube reads", async () => {
    await mount();
    act(() =>
      buttons()
        .find(({ textContent }) => textContent?.includes("Tunes"))
        ?.click()
    );
    await flush();
    await press("Add song");

    expect(rows()).toStrictEqual(["One", "(untitled)"]);

    type(field("Title"), "Two");
    type(field("Artist"), "B");
    type(field("Source"), ADDRESS);
    type(
      container.querySelector(
        "[aria-label='Catalog title']"
      ) as HTMLInputElement,
      "More tunes"
    );
    await press("Save");

    expect(message()).toBe(SAVED_TEXT);
    expect(
      JSON.parse(mockFiles.get("/Users/Public/Music/AutoMusic.json") ?? "{}")
    ).toMatchObject({
      title: "More tunes",
      tracks: [{ title: "One" }, { artist: "B", title: "Two" }],
    });

    await press("Remove");
    expect(rows()).toStrictEqual(["One"]);
  });

  it("refuses to save an item with no source, saying which", async () => {
    await mount();
    act(() =>
      buttons()
        .find(({ textContent }) => textContent?.includes("Tunes"))
        ?.click()
    );
    await flush();
    await press("Add song");
    type(field("Title"), "Two");
    await press("Save");

    expect(message()).toBe(
      "The song 2 needs a source: an Autonomi address, or a file of the OS."
    );
  });

  it("uploads the catalog's file through the OS's flow, from Catalog Crafter, and opens it in its app", async () => {
    await mount();
    act(() =>
      buttons()
        .find(({ textContent }) => textContent?.includes("Tunes"))
        ?.click()
    );
    await flush();
    await press("Upload to Autonomi");

    expect(mockStart.mock.calls[0].slice(1, 3)).toStrictEqual([
      {
        contentType: "application/json",
        name: "AutoMusic.json",
        path: "/Users/Public/Music/AutoMusic.json",
      },
      SOURCE_NAME,
    ]);
    expect(mockStart.mock.calls[0][0].size).toBe(Buffer.byteLength(MUSIC));

    await press("Open in AutoMusic");
    expect(mockOpen).toHaveBeenCalledWith("app-automusic", {
      url: "/Users/Public/Music/AutoMusic.json",
    });
  });

  it("downloads a catalog from an address, checks it, saves it where chosen and opens it; refuses text that is no address", async () => {
    await mount();

    const address = container.querySelector(
      "[aria-label='Catalog address']"
    ) as HTMLInputElement;

    type(address, "nope");
    await press("Download");
    expect(message()).toBe(NOT_ADDRESS_TEXT);

    type(address, `autonomi://${ADDRESS}`);
    await press("Download");

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(ADDRESS);
    expect(mockPickFile.mock.calls[0][0]).toMatchObject({
      defaultName: "Tunes.json",
      directory: CATALOGS_FOLDER,
      mode: "save",
    });
    expect(mockFiles.get(`${CATALOGS_FOLDER}/Picked.json`)).toBe(MUSIC);
    expect(listed()).toStrictEqual(["Tunes", "Tunes"]);
  });

  it("says what is wrong with a downloaded file that is no catalog", async () => {
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from('{"version":1}'))
    );
    await mount();
    type(
      container.querySelector(
        "[aria-label='Catalog address']"
      ) as HTMLInputElement,
      ADDRESS
    );
    await press("Download");

    expect(message()).toBe(NOT_A_CATALOG_AT_TEXT(NOT_A_CATALOG_TEXT));
    expect(mockPickFile).not.toHaveBeenCalled();
  });

  it("says after a colon, in a clause, why a downloaded file is no catalog: The file at that address is not a catalog: it is not a JSON file.", async () => {
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("not JSON"))
    );
    await mount();
    type(
      container.querySelector(
        "[aria-label='Catalog address']"
      ) as HTMLInputElement,
      ADDRESS
    );
    await press("Download");

    expect([message(), NOT_A_CATALOG_AT_TEXT(NOT_JSON_TEXT)]).toStrictEqual([
      "The file at that address is not a catalog: it is not a JSON file.",
      "The file at that address is not a catalog: it is not a JSON file.",
    ]);
  });

  it("opens a games catalog in the emulator, as its button says", async () => {
    await mount();
    await press("New ▾");
    await press("Games catalog");
    await press("Open in Emulator");

    expect(mockOpen).toHaveBeenCalledWith("Emulator", {
      url: `${CATALOGS_FOLDER}/My games.json`,
    });
  });

  it("offers as an item's Type the type its kind's files have, and none for a game, a program, a system or a plain file", async () => {
    await mount();

    const kinds = [
      "documents",
      "flash",
      "music",
      "videos",
      "games",
      "programs",
      "systems",
      "files",
    ] as const;
    const placeholders: string[] = [];
    const placeholderOf = async (
      kind: (typeof kinds)[number]
    ): Promise<string> => {
      await press("New ▾");
      await press(`${KINDS[kind].name} catalog`);
      act(() => container.querySelector<HTMLElement>("tbody tr")?.click());
      await flush();

      return field("Type").placeholder;
    };

    for (const kind of kinds) {
      // eslint-disable-next-line no-await-in-loop
      placeholders.push(await placeholderOf(kind));
    }

    expect(placeholders).toStrictEqual([
      "application/pdf",
      "application/x-shockwave-flash",
      "audio/mpeg",
      "video/mp4",
      "",
      "",
      "",
      "",
    ]);
  });

  it("gives what follows the editor's header its own height, not the window's, and lays the items' columns out in the editor's width", async () => {
    await mount();
    await press("New ▾");
    await press("Music catalog");

    const css = [...document.querySelectorAll("style")]
      .map(({ textContent }) => textContent)
      .join("\n");

    expect(css).toMatch(
      /\.editor\s*>\s*header\s*\+\s*\*\s*\{\s*height:\s*auto;?\s*\}/
    );
    expect(container.querySelector("table")?.className).toBe("items");
    expect(css).toMatch(/table\.items\s*\{\s*table-layout:\s*fixed;?\s*\}/);
  });

  it("keeps the file a download was to replace when the new one cannot be written", async () => {
    mockFiles.set(`${CATALOGS_FOLDER}/Picked.json`, BOOKS);
    await mount();
    mockWrites.refused = true;
    type(
      container.querySelector(
        "[aria-label='Catalog address']"
      ) as HTMLInputElement,
      ADDRESS
    );
    await press("Download");

    expect([
      message(),
      mockFiles.get(`${CATALOGS_FOLDER}/Picked.json`),
    ]).toStrictEqual([NOT_SAVED_TEXT, BOOKS]);
  });

  it("replaces the file a download was saved over only once the new one is written, leaving no copy beside it", async () => {
    mockFiles.set(`${CATALOGS_FOLDER}/Picked.json`, BOOKS);
    await mount();
    type(
      container.querySelector(
        "[aria-label='Catalog address']"
      ) as HTMLInputElement,
      ADDRESS
    );
    await press("Download");

    expect(
      [...mockFiles.keys()].filter((path) => path.startsWith(CATALOGS_FOLDER))
    ).toStrictEqual([`${CATALOGS_FOLDER}/Picked.json`]);
    expect(mockFiles.get(`${CATALOGS_FOLDER}/Picked.json`)).toBe(MUSIC);
    expect(editorLine()).toContain(`${CATALOGS_FOLDER}/Picked.json`);
  });

  it("lets tags be typed with commas and spaces, and saves each once in lower case", async () => {
    await mount();
    await openListed("Tunes");
    type(field("Tags"), "Rock,");

    expect(field("Tags").value).toBe("Rock,");

    type(field("Tags"), "Rock, hip hop, rock");
    await press("Save");

    expect(
      (
        JSON.parse(mockFiles.get(MUSIC_PATH) ?? "{}") as {
          tracks: { tags?: string[] }[];
        }
      ).tracks[0].tags
    ).toStrictEqual(["rock", "hip hop"]);
  });

  it("refuses to save a type, a size or a path the apps would refuse, and writes an address typed with 0x as they read it", async () => {
    await mount();
    await openListed("Tunes");
    await press("Add song");
    type(field("Title"), "Two");
    type(field("Source"), `0x${ADDRESS.toUpperCase()}`);
    type(field("Type"), "mp4");
    await press("Save");

    expect(message()).toBe(BAD_TYPE_TEXT("song 2"));

    type(field("Type"), "audio/mpeg");
    type(field("Size (bytes)"), "1.5");
    await press("Save");

    expect(message()).toBe(BAD_SIZE_TEXT("song 2"));

    type(field("Size (bytes)"), "");
    await press("Save");

    const read = parseMusic(mockFiles.get(MUSIC_PATH) ?? "");

    expect("catalog" in read && read.catalog.tracks[1].source).toStrictEqual({
      address: ADDRESS,
    });

    choose("Where the file is", "path");
    type(field("Source"), "/Users/Public/Music/../x.mp3");
    await press("Save");

    expect(message()).toBe(NEEDS_SOURCE_TEXT("song 2"));
  });

  it("asks before another catalog replaces one with unsaved changes: Cancel keeps the edits, Discard opens the other", async () => {
    mockFiles.set(`${CATALOGS_FOLDER}/Shelf.json`, BOOKS);
    await mount();
    await openListed("Tunes");
    type(titleInput(), "Edited");
    await openListed("Shelf");

    expect(question()).toBe(UNSAVED_QUESTION_TEXT("Edited"));

    await press("Cancel");

    expect([question(), titleInput().value]).toStrictEqual(["", "Edited"]);

    await openListed("Shelf");
    await press("Discard");

    expect([rows(), mockFiles.get(MUSIC_PATH)]).toStrictEqual([
      ["Dune"],
      MUSIC,
    ]);
  });

  it("saves the unsaved changes first when asked to, then makes the new catalog", async () => {
    await mount();
    await openListed("Tunes");
    type(titleInput(), "Saved first");
    await press("New ▾");
    await press("Files catalog");
    await press("Save first");

    expect(
      (JSON.parse(mockFiles.get(MUSIC_PATH) ?? "{}") as { title: string }).title
    ).toBe("Saved first");
    expect(titleInput().value).toBe("My files");
  });

  it("keeps an edit made while Save as… waits for the file's name, as unsaved", async () => {
    let chosen: ((paths: string[]) => void) | undefined;

    mockPickFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          chosen = resolve;
        })
    );
    await mount();
    await openListed("Tunes");
    await press("Save as…");
    type(titleInput(), "Later");
    act(() => chosen?.([`${CATALOGS_FOLDER}/Copy.json`]));
    await flush();

    expect(titleInput().value).toBe("Later");
    expect(editorLine()).toContain(`${CATALOGS_FOLDER}/Copy.json`);
    expect(editorLine()).toContain(UNSAVED_TEXT);
    expect(
      (
        JSON.parse(mockFiles.get(`${CATALOGS_FOLDER}/Copy.json`) ?? "{}") as {
          title: string;
        }
      ).title
    ).toBe("Tunes");
  });

  it("puts a file chosen in a picker opened before its catalog was opened again into neither", async () => {
    mockFiles.set(
      MUSIC_PATH,
      MUSIC.replace(
        `{"address":"${ADDRESS}"}`,
        '{"path":"/Users/Public/Music/one.mp3"}'
      )
    );
    await mount();
    await openListed("Tunes");

    const answer = pickLater();

    await press("Choose file…");
    await openListed("Tunes");
    answer(["/Users/Public/Music/two.mp3"]);
    await flush();

    expect([
      field("Source").value,
      editorLine().includes(UNSAVED_TEXT),
    ]).toStrictEqual(["/Users/Public/Music/one.mp3", false]);
  });

  it("leaves the catalog opened again from its file as it is when a Save as… begun before it ends", async () => {
    const copyPath = `${CATALOGS_FOLDER}/Copy.json`;
    let told: (() => void) | undefined;

    await mount();
    await openListed("Tunes");
    type(titleInput(), "Copied tunes");
    mockUpdateFolder.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        told = resolve;
      })
    );
    mockPickFile.mockResolvedValueOnce([copyPath]);
    await press("Save as…");
    await openListed("Tunes");
    await press("Discard");
    act(() => told?.());
    await flush();

    expect([
      editorLine().includes(MUSIC_PATH),
      editorLine().includes(UNSAVED_TEXT),
      titleInput().value,
    ]).toStrictEqual([true, false, "Tunes"]);
  });

  it("refuses a new kind whose id is a kept kind's, leaving that kind's file as it was", async () => {
    await mount();
    await makeKind("Recipes", "recipe");

    const kept = mockFiles.get(`${KINDS_FOLDER}/recipes.json`);

    await makeKind("Recipes!", "dish");

    expect([
      message(),
      mockFiles.get(`${KINDS_FOLDER}/recipes.json`),
    ]).toStrictEqual([KIND_TAKEN_TEXT("Recipes", "recipes"), kept]);
  });

  it("leaves a catalog saved when a change leaves it as it was: an item moved up from the top", async () => {
    await mount();
    await openListed("Tunes");
    await press("Up");

    expect([
      rows(),
      editorLine().includes(UNSAVED_TEXT),
      buttons().find(({ textContent }) => textContent === "Save")?.disabled,
    ]).toStrictEqual([["One"], false, true]);
  });

  describe("of apps", () => {
    const subtle = Object.getOwnPropertyDescriptor(globalThis.crypto, "subtle");

    beforeAll(() => {
      Object.defineProperty(globalThis.crypto, "subtle", {
        configurable: true,
        value: webcrypto.subtle,
      });
    });

    beforeEach(() => {
      mockBytes.clear();
      resetSyncRecords();
    });

    afterAll(() => {
      resetSyncRecords();
      if (subtle) Object.defineProperty(globalThis.crypto, "subtle", subtle);
      else delete (globalThis.crypto as { subtle?: unknown }).subtle;
    });

    it("fills an app from its signed pack chosen as a zip, by the pack's address once it is uploaded, and saves what the App Store's reader lists", async () => {
      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await act(() => recordUploaded(packRecord()));
      await addApp();
      await choosePack(PACK_PATH, () => field("App id").value !== "");
      await press("Save");

      const text = mockFiles.get(APPS_PATH) ?? "";

      expect(mockPickFile).toHaveBeenLastCalledWith({
        directory: "/Users/Public/Documents",
        mode: "open",
        title: "Choose the app's pack",
        types: [".zip"],
      });
      expect((JSON.parse(text) as { apps: unknown[] }).apps).toStrictEqual([
        {
          addedAt: expect.any(String) as unknown,
          appId: "cool-app",
          icon: ICON,
          id: expect.stringMatching(/^a-[a-z2-7]{12}$/) as unknown,
          permissions: PERMISSIONS,
          publicKey: PUBLISHER.publicKey,
          publisher: "Jane",
          sha256: sha256(PACK),
          size: PACK.length,
          source: { address: PACK_ADDRESS },
          title: "Cool App",
          version: "1.2.0",
        },
      ]);
      expect(parseAppCatalog(text)).toMatchObject({
        apps: [
          {
            address: PACK_ADDRESS,
            icon: ICON,
            id: "cool-app",
            manifest: { permissions: PERMISSIONS },
            name: "Cool App",
            publicKey: PUBLISHER.publicKey,
            publisher: "Jane",
            sha256: sha256(PACK),
            size: PACK.length,
            version: "1.2.0",
          },
        ],
        skipped: 0,
      });
      expect(message()).toBe(SAVED_TEXT);
    });

    it("names a pack not on Autonomi yet by its path, says to upload it first, and lists it by its address at the next Save once it is uploaded", async () => {
      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await addApp();
      await choosePack(PACK_PATH);

      const chosen = [message(), field("Source").value, field("App id").value];

      await press("Save");

      const refused = message();

      await act(() => recordUploaded(packRecord()));
      await press("Save");
      await until(() => message() === SAVED_TEXT);

      expect(chosen).toStrictEqual([
        PACK_NOT_UPLOADED_TEXT,
        PACK_PATH,
        "cool-app",
      ]);
      expect(refused).toBe(NEEDS_PACK_ADDRESS_TEXT("app 1"));
      expect(
        (
          JSON.parse(mockFiles.get(APPS_PATH) ?? "{}") as {
            apps: { source: unknown }[];
          }
        ).apps[0].source
      ).toStrictEqual({ address: PACK_ADDRESS });
      expect(field("Source").value).toBe(PACK_ADDRESS);
    });

    it("names a pack changed since its upload by its path, and says to upload it again", async () => {
      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await act(() =>
        recordUploaded({ ...packRecord(), blake3: "00".repeat(32) })
      );
      await addApp();
      await choosePack(PACK_PATH);

      expect([message(), field("Source").value]).toStrictEqual([
        PACK_CHANGED_TEXT,
        PACK_PATH,
      ]);
    });

    it("refuses a file that is no valid signed pack, filling nothing in", async () => {
      const unsigned = "/Users/Public/Documents/unsigned.zip";

      mockBytes.set(PACK_PATH, strToU8("not a zip"));
      mockBytes.set(unsigned, zipSync(packFiles()));
      await mount();
      await addApp();
      await choosePack(PACK_PATH);

      const notZip = message();

      await choosePack(unsigned, () => message() !== notZip);

      expect([notZip, message()]).toStrictEqual([
        NOT_A_PACK_TEXT("cool.zip", "not a zip archive"),
        NOT_A_PACK_TEXT("unsigned.zip", "the pack is not signed"),
      ]);
      expect([
        rows(),
        field("App id").value,
        field("Source").value,
      ]).toStrictEqual([["(untitled)"], "", ""]);
    });

    it("makes an app another app when that app's pack is chosen for it: that app's name, and its pack's icon or no picture", async () => {
      mockBytes.set(PACK_PATH, PACK);
      mockBytes.set(OTHER_PATH, OTHER_PACK);
      mockBytes.set(OWN_PICTURE_PATH, OWN_PICTURE_BYTES);
      await mount();
      await addApp();
      await choosePack(PACK_PATH, () => field("App id").value === "cool-app");
      type(field("Title"), "Jane's Cool App");

      const first = [rows(), picture()];

      await choosePack(OTHER_PATH, () => field("App id").value === "other-app");

      const other = [rows(), picture(), field("SHA-256").value];

      mockPickFile.mockResolvedValueOnce([OWN_PICTURE_PATH]);
      await press("Choose picture…");
      await choosePack(PACK_PATH, () => field("App id").value === "cool-app");

      expect([first, other, [rows(), picture()]]).toStrictEqual([
        [["Jane's Cool App"], ICON],
        [["Other App"], "None", sha256(OTHER_PACK)],
        [["Cool App"], ICON],
      ]);
    });

    it("keeps the title and picture an app was given when a new build of its pack is chosen, as at its first pack", async () => {
      mockBytes.set(PACK_PATH, PACK);
      mockBytes.set(OWN_PICTURE_PATH, OWN_PICTURE_BYTES);
      await mount();
      await addApp();
      type(field("Title"), "Jane's Notes");
      await choosePack(PACK_PATH, () => field("App id").value === "cool-app");

      const first = [rows(), picture()];

      mockPickFile.mockResolvedValueOnce([OWN_PICTURE_PATH]);
      await press("Choose picture…");
      mockBytes.set(PACK_PATH, NEW_BUILD);
      await choosePack(PACK_PATH, () => field("Version").value === "1.3.0");

      expect([
        first,
        [rows(), picture(), field("SHA-256").value],
      ]).toStrictEqual([
        [["Jane's Notes"], ICON],
        [["Jane's Notes"], OWN_PICTURE, sha256(NEW_BUILD)],
      ]);
    });

    it("tells a new build of an app from another app by the app id its last pack filled in, not by one typed over it since", async () => {
      mockBytes.set(PACK_PATH, PACK);
      mockBytes.set(OTHER_PATH, OTHER_PACK);
      await mount();
      await addApp();
      await choosePack(PACK_PATH, () => field("App id").value === "cool-app");

      const first = [rows(), picture()];

      type(field("Title"), "Jane's Cool App");
      type(field("App id"), "janes-cool-app");
      mockBytes.set(PACK_PATH, NEW_BUILD);
      await choosePack(PACK_PATH, () => field("Version").value === "1.3.0");

      const newBuild = [rows(), picture(), field("App id").value];

      type(field("App id"), "other-app");
      await choosePack(
        OTHER_PATH,
        () => field("SHA-256").value === sha256(OTHER_PACK)
      );

      expect([
        first,
        newBuild,
        [rows(), picture(), field("App id").value],
      ]).toStrictEqual([
        [["Cool App"], ICON],
        [["Jane's Cool App"], ICON, "cool-app"],
        [["Other App"], "None", "other-app"],
      ]);
    });

    it("tells another app's pack by the app id the catalog as opened lists, not by one a pack filled in before it was opened", async () => {
      const copyPath = `${CATALOGS_FOLDER}/Copy.json`;

      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockFiles.set(
        copyPath,
        serializeCatalog({
          ...appsOf({
            ...withFields({ appId: "other-app" }),
            title: "Other App",
          }),
          title: "Copy",
        })
      );
      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await openListed("Jane's apps");
      await choosePack(
        PACK_PATH,
        () => field("SHA-256").value === sha256(PACK)
      );
      await openListed("Copy");
      await press("Discard");

      const opened = [rows(), field("App id").value];

      await choosePack(
        PACK_PATH,
        () => field("SHA-256").value === sha256(PACK)
      );

      expect([opened, [rows(), field("App id").value]]).toStrictEqual([
        [["Other App"], "other-app"],
        [["Cool App"], "cool-app"],
      ]);
    });

    it("tells another app's pack by the app id its file lists, for an app opened from its file whose App id was typed over", async () => {
      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockBytes.set(OTHER_PATH, OTHER_PACK);
      await mount();
      await openListed("Jane's apps");
      type(field("App id"), "other-app");
      await choosePack(
        OTHER_PATH,
        () => field("SHA-256").value === sha256(OTHER_PACK)
      );

      expect([rows(), picture()]).toStrictEqual([["Other App"], "None"]);
    });

    it("reads no pack chosen in a picker opened before its catalog was opened again, and fills the app from the one chosen since", async () => {
      const pickers: ((paths: string[]) => void)[] = [];

      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockBytes.set(PACK_PATH, PACK);
      mockBytes.set(OTHER_PATH, OTHER_PACK);
      await mount();
      await openListed("Jane's apps");
      mockPickFile.mockReturnValueOnce(
        new Promise<string[]>((resolve) => {
          pickers.push(resolve);
        })
      );
      await press("Choose pack…");
      await openListed("Jane's apps");

      const release = holdInspection(await inspected(PACK));

      mockPickFile.mockResolvedValueOnce([PACK_PATH]);
      await press("Choose pack…");
      act(() => pickers[0]?.([OTHER_PATH]));
      await flush();
      release();
      await until(() => field("SHA-256").value === sha256(PACK));

      expect(field("App id").value).toBe("cool-app");
      expect(mockInspectPack).toHaveBeenCalledTimes(1);
    });

    it("puts a picture chosen in a picker opened before another catalog was opened into neither", async () => {
      const pickers: ((paths: string[]) => void)[] = [];

      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockFiles.set(
        `${CATALOGS_FOLDER}/Copy.json`,
        serializeCatalog({ ...appsOf(APP), title: "Copy" })
      );
      mockBytes.set(OWN_PICTURE_PATH, OWN_PICTURE_BYTES);
      await mount();
      await openListed("Jane's apps");
      mockPickFile.mockReturnValueOnce(
        new Promise<string[]>((resolve) => {
          pickers.push(resolve);
        })
      );
      await press("Choose picture…");
      await openListed("Copy");
      act(() => pickers[0]?.([OWN_PICTURE_PATH]));
      await flush();

      expect([picture(), editorLine().includes(UNSAVED_TEXT)]).toStrictEqual([
        "None",
        false,
      ]);
    });

    it("applies nothing of a pack still being read once another catalog is open, though it lists the same app", async () => {
      const copyPath = `${CATALOGS_FOLDER}/Copy.json`;

      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockFiles.set(
        copyPath,
        serializeCatalog({ ...appsOf(APP), title: "Copy" })
      );
      mockBytes.set(PACK_PATH, PACK);

      const release = holdInspection(await inspected(PACK));

      await mount();
      await openListed("Jane's apps");
      mockPickFile.mockResolvedValueOnce([PACK_PATH]);
      await press("Choose pack…");
      await openListed("Copy");

      const reading = choosePackButton()?.disabled;

      release();
      await flush();

      const copy = [
        editorLine().includes(UNSAVED_TEXT),
        field("SHA-256").value,
        field("Source").value,
        message(),
      ];

      await openListed("Jane's apps");

      expect(mockInspectPack).toHaveBeenCalledTimes(1);
      expect([reading, copy]).toStrictEqual([
        false,
        [false, "ab".repeat(32), PACK_ADDRESS, ""],
      ]);
      expect([
        choosePackButton()?.disabled,
        editorLine().includes(UNSAVED_TEXT),
        field("SHA-256").value,
      ]).toStrictEqual([false, false, "ab".repeat(32)]);
    });

    it("applies nothing of a pack, its message neither, whose read ends once another catalog is open but before the window shows it", async () => {
      const copyPath = `${CATALOGS_FOLDER}/Copy.json`;

      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockFiles.set(
        copyPath,
        serializeCatalog({ ...appsOf(APP), title: "Copy" })
      );
      mockBytes.set(PACK_PATH, PACK);

      const release = holdInspection(await inspected(PACK));

      await mount();
      await openListed("Jane's apps");
      mockPickFile.mockResolvedValueOnce([PACK_PATH]);
      await press("Choose pack…");
      await act(async () => {
        listedButton("Copy").click();
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
        release();
        await new Promise((resolve) => {
          setTimeout(resolve, 30);
        });
      });

      expect([
        editorLine().includes(copyPath),
        editorLine().includes(UNSAVED_TEXT),
        field("SHA-256").value,
        field("Source").value,
        message(),
      ]).toStrictEqual([true, false, "ab".repeat(32), PACK_ADDRESS, ""]);
    });

    it("fills an app from the pack chosen last though the one chosen before is read after it, and offers no other choice while one is read", async () => {
      mockBytes.set(PACK_PATH, PACK);
      mockBytes.set(OTHER_PATH, OTHER_PACK);

      const release = holdInspection(await inspected(PACK));

      await mount();
      await addApp();

      const first = pickLater();
      const second = pickLater();

      await press("Choose pack…");
      await press("Choose pack…");
      first([PACK_PATH]);
      await flush();

      const reading = choosePackButton()?.disabled;

      second([OTHER_PATH]);
      await until(() => field("App id").value === "other-app");
      release();
      await flush();

      expect(reading).toBe(true);
      expect(mockInspectPack).toHaveBeenCalledTimes(2);
      expect([
        rows(),
        field("App id").value,
        field("Source").value,
        message(),
        choosePackButton()?.disabled,
      ]).toStrictEqual([
        ["Other App"],
        "other-app",
        OTHER_PATH,
        PACK_NOT_UPLOADED_TEXT,
        false,
      ]);
    });

    it("applies a pack still being read, with its message, to its catalog saved as other files meanwhile, which is still the catalog it was chosen in", async () => {
      const copyPath = `${CATALOGS_FOLDER}/Copy.json`;
      const otherCopyPath = `${CATALOGS_FOLDER}/Other copy.json`;

      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockBytes.set(PACK_PATH, PACK);

      const release = holdInspection(await inspected(PACK));

      await mount();
      await openListed("Jane's apps");
      mockPickFile.mockResolvedValueOnce([PACK_PATH]);
      await press("Choose pack…");
      mockPickFile.mockResolvedValueOnce([copyPath]);
      await press("Save as…");

      const savedAs = [message(), choosePackButton()?.disabled];

      const answer = pickLater();

      await press("Save as…");
      type(titleInput(), "Jane's other apps");
      answer([otherCopyPath]);
      await flush();

      const editedAs = [
        message(),
        editorLine().includes(otherCopyPath),
        editorLine().includes(UNSAVED_TEXT),
      ];

      release();
      await until(() => field("SHA-256").value === sha256(PACK));

      expect([savedAs, editedAs]).toStrictEqual([
        [SAVED_TEXT, true],
        [SAVED_TEXT, true, true],
      ]);
      expect([
        field("SHA-256").value,
        field("Source").value,
        message(),
        editorLine().includes(otherCopyPath),
        titleInput().value,
      ]).toStrictEqual([
        sha256(PACK),
        PACK_PATH,
        PACK_NOT_UPLOADED_TEXT,
        true,
        "Jane's other apps",
      ]);
    });

    it("applies nothing of a pack still being read once its catalog's file is opened again, and offers Choose pack… there at once", async () => {
      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      mockBytes.set(PACK_PATH, PACK);

      const release = holdInspection(await inspected(PACK));

      await mount();
      await openListed("Jane's apps");
      mockPickFile.mockResolvedValueOnce([PACK_PATH]);
      await press("Choose pack…");

      const reading = choosePackButton()?.disabled;

      await openListed("Jane's apps");

      const reopened = choosePackButton()?.disabled;

      release();
      await flush();

      expect([reading, reopened]).toStrictEqual([true, false]);
      expect(mockInspectPack).toHaveBeenCalledTimes(1);
      expect([
        editorLine().includes(UNSAVED_TEXT),
        field("SHA-256").value,
        field("Source").value,
        message(),
      ]).toStrictEqual([false, "ab".repeat(32), PACK_ADDRESS, ""]);
    });

    it("lists a pack named by its path by its address at Save once its file is uploaded as it is, and keeps the path of one changed since its upload, refusing the save", async () => {
      mockBytes.set(PACK_PATH, NEW_BUILD);
      await mount();
      await act(() => recordUploaded(packRecord()));
      await addApp();
      await choosePack(PACK_PATH);

      const chosen = message();

      await press("Save");
      await until(() => message() !== PACK_CHANGED_TEXT);

      const refused = [
        message(),
        field("Source").value,
        savedApps(),
        editorLine().includes(UNSAVED_TEXT),
      ];

      await act(() => recordUploaded(packRecord(NEW_BUILD, NEW_BUILD_ADDRESS)));
      await press("Save");
      await until(() => message() === SAVED_TEXT);

      expect([chosen, refused]).toStrictEqual([
        PACK_CHANGED_TEXT,
        [NEEDS_PACK_ADDRESS_TEXT("app 1"), PACK_PATH, [], true],
      ]);
      expect([
        field("Source").value,
        savedApps().map(({ source }) => source),
      ]).toStrictEqual([NEW_BUILD_ADDRESS, [{ address: NEW_BUILD_ADDRESS }]]);
    });

    it("keeps the path of a pack whose file was uploaded since it was chosen in another build than the app was filled from, until it is chosen again", async () => {
      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await addApp();
      await choosePack(PACK_PATH);
      mockBytes.set(PACK_PATH, NEW_BUILD);
      await act(() => recordUploaded(packRecord(NEW_BUILD, NEW_BUILD_ADDRESS)));
      await press("Save");
      await until(() => message() !== PACK_NOT_UPLOADED_TEXT);

      const refused = [message(), field("Source").value, savedApps()];

      await choosePack(
        PACK_PATH,
        () => field("Source").value === NEW_BUILD_ADDRESS
      );
      await press("Save");
      await until(() => message() === SAVED_TEXT);

      expect(refused).toStrictEqual([
        NEEDS_PACK_ADDRESS_TEXT("app 1"),
        PACK_PATH,
        [],
      ]);
      expect(savedApps()).toMatchObject([
        {
          sha256: sha256(NEW_BUILD),
          source: { address: NEW_BUILD_ADDRESS },
          version: "1.3.0",
        },
      ]);
    });

    it("lists a pack named by its path by its address at Save as… once its file is uploaded as it is, in the file it saves as", async () => {
      const copyPath = `${CATALOGS_FOLDER}/Copy.json`;

      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await addApp();
      await choosePack(PACK_PATH);
      await act(() => recordUploaded(packRecord()));
      mockPickFile.mockResolvedValueOnce([copyPath]);
      await press("Save as…");
      await until(() => message() === SAVED_TEXT);

      const copy = JSON.parse(mockFiles.get(copyPath) ?? "{}") as {
        apps?: { source: unknown }[];
      };

      expect([
        message(),
        copy.apps?.map(({ source }) => source),
        field("Source").value,
        savedApps(),
      ]).toStrictEqual([
        SAVED_TEXT,
        [{ address: PACK_ADDRESS }],
        PACK_ADDRESS,
        [],
      ]);
      expect([
        editorLine().includes(copyPath),
        editorLine().includes(UNSAVED_TEXT),
      ]).toStrictEqual([true, false]);
    });

    it("keeps at Save as… the path of a pack whose file was uploaded since it was chosen in another build than the app was filled from, refusing it as Save does", async () => {
      const copyPath = `${CATALOGS_FOLDER}/Copy.json`;

      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await addApp();
      await choosePack(PACK_PATH);
      mockBytes.set(PACK_PATH, NEW_BUILD);
      await act(() => recordUploaded(packRecord(NEW_BUILD, NEW_BUILD_ADDRESS)));
      mockPickFile.mockResolvedValueOnce([copyPath]);
      await press("Save as…");
      await until(() => message() !== PACK_NOT_UPLOADED_TEXT);

      expect([
        message(),
        field("Source").value,
        mockFiles.has(copyPath),
        editorLine().includes(APPS_PATH),
      ]).toStrictEqual([
        NEEDS_PACK_ADDRESS_TEXT("app 1"),
        PACK_PATH,
        false,
        true,
      ]);
    });

    it.each([
      ["Save", "closed", (): Promise<void> => press("Close")],
      [
        "Save",
        "opened again from its file",
        (): Promise<void> => openListed("Jane's apps"),
      ],
      ["Save as…", "closed", (): Promise<void> => press("Close")],
      [
        "Save as…",
        "opened again from its file",
        (): Promise<void> => openListed("Jane's apps"),
      ],
    ])(
      "writes nothing at %s of a catalog %s while its packs are read, its changes discarded",
      async (save, _, leave) => {
        const text = serializeCatalog(
          appsOf({
            ...withFields({ sha256: sha256(PACK) }),
            source: { path: PACK_PATH },
          })
        );

        mockFiles.set(APPS_PATH, text);
        mockBytes.set(PACK_PATH, PACK);
        await mount();
        await act(() => recordUploaded(packRecord()));
        await openListed("Jane's apps");
        type(titleInput(), "Jane's discarded apps");

        const release = holdReads(PACK_PATH);

        await press(save);
        await leave();
        await press("Discard");
        release();
        await flush();

        expect([
          mockFiles.get(APPS_PATH) === text,
          mockFiles.has(`${CATALOGS_FOLDER}/Picked.json`),
          message(),
          editorLine().includes(UNSAVED_TEXT),
        ]).toStrictEqual([true, false, "", false]);
      }
    );

    it("says in full why Save refuses an app whose pack is named by its path, and how to have it listed by its address", async () => {
      mockBytes.set(PACK_PATH, PACK);
      await mount();
      await addApp();
      await choosePack(PACK_PATH);
      await press("Save");
      await until(() => message() !== PACK_NOT_UPLOADED_TEXT);

      expect([message(), savedApps()]).toStrictEqual([
        "The app 1 needs its pack's Autonomi address, as the App Store installs from Autonomi only: choose its pack again once that file is on Autonomi as it is (in its menu: Autonomi › Upload File, or Upload again if it changed).",
        [],
      ]);
    });

    it("shows no type for an app, as its file is always its pack, a zip", async () => {
      await mount();
      await addApp();

      expect(labels()).not.toContain("Type");
      expect(headings()).toStrictEqual(["Title", "Source", "Size", "App id"]);
      expect(
        [...container.querySelectorAll("tbody tr")].map(
          (row) => row.querySelectorAll("td").length
        )
      ).toStrictEqual([headings().length]);
    });

    it("takes a picture for an app only as small as the App Store shows an icon", async () => {
      mockBytes.set("/Users/Public/Pictures/big.png", new Uint8Array(60_000));
      mockBytes.set("/Users/Public/Pictures/small.png", ICON_BYTES);
      await mount();
      await addApp();
      mockPickFile.mockResolvedValueOnce(["/Users/Public/Pictures/big.png"]);
      await press("Choose picture…");

      const refused = message();

      mockPickFile.mockResolvedValueOnce(["/Users/Public/Pictures/small.png"]);
      await press("Choose picture…");

      expect([
        refused,
        container.querySelector(".picture img")?.getAttribute("src"),
      ]).toStrictEqual([APP_ICON_TEXT, ICON]);
    });

    it("opens an apps catalog in the App Store, which offers to add it, saved first", async () => {
      mockFiles.set(APPS_PATH, serializeCatalog(appsOf(APP)));
      await mount();
      await openListed("Jane's apps");
      type(titleInput(), "Jane's best apps");
      await press("Open in App Store");

      expect(mockOpenAppStore).toHaveBeenCalledWith({ catalog: APPS_PATH });
      expect(
        (JSON.parse(mockFiles.get(APPS_PATH) ?? "{}") as { title: string })
          .title
      ).toBe("Jane's best apps");
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("refuses to save an app with no pack address, an id or a version its manifest would not have, a malformed SHA-256 or key, or the id of an app before it", () => {
      expect([
        catalogProblem(appsOf(APP)),
        catalogProblem(appsOf({ ...APP, source: { path: PACK_PATH } })),
        catalogProblem(appsOf({ ...APP, source: { address: "" } })),
        catalogProblem(appsOf({ ...APP, source: { address: "1234" } })),
        catalogProblem(appsOf(withFields({ appId: "Cool App" }))),
        catalogProblem(appsOf(withFields({ appId: undefined }))),
        catalogProblem(appsOf(withFields({ version: undefined }))),
        catalogProblem(appsOf(withFields({ sha256: "abc" }))),
        catalogProblem(appsOf(withFields({ publicKey: "nope" }))),
        catalogProblem(appsOf(APP, { ...APP, id: "a-other" })),
      ]).toStrictEqual([
        undefined,
        NEEDS_PACK_ADDRESS_TEXT("app 1"),
        NEEDS_PACK_TEXT("app 1"),
        NEEDS_PACK_TEXT("app 1"),
        BAD_APP_ID_TEXT("app 1"),
        BAD_APP_ID_TEXT("app 1"),
        NEEDS_VERSION_TEXT("app 1"),
        BAD_SHA256_TEXT("app 1"),
        BAD_PUBLIC_KEY_TEXT("app 1"),
        SAME_APP_ID_TEXT("app 2", "app 1"),
      ]);
    });

    it("refuses to save an apps catalog without a title, which the App Store would name by its file or address", () => {
      expect(catalogProblem({ ...appsOf(APP), title: " " })).toBe(
        NEEDS_CATALOG_TITLE_TEXT
      );
      expect(catalogProblem({ ...appsOf(), title: "" })).toBe(
        NEEDS_CATALOG_TITLE_TEXT
      );
    });

    it("refuses to save what the App Store's reader would leave out or not read: a title it does not take as a name, a version or permissions not as a manifest has them, an icon it does not show, too many apps, a file too large", () => {
      expect([
        catalogProblem(appsOf({ ...APP, title: "App Store" })),
        catalogProblem(appsOf(withFields({ version: "1.0 beta" }))),
        catalogProblem(
          appsOf({ ...APP, extra: { permissions: [{ key: "camera" }] } })
        ),
        catalogProblem(
          appsOf({ ...APP, image: { path: "/Users/Public/Pictures/a.png" } })
        ),
        catalogProblem(appsOf(...bigApps(501))),
        catalogProblem(appsOf(...bigApps(80))),
        catalogProblem(appsOf({ ...APP, size: 2 ** 41 })),
      ]).toStrictEqual([
        BAD_APP_TITLE_TEXT("app 1", 'name "App Store" is reserved'),
        BAD_APP_FIELD_TEXT(
          "app 1",
          "version",
          "version must be 1 to 32 characters of letters, digits, dot, plus or dash"
        ),
        BAD_PERMISSIONS_TEXT(
          "app 1",
          'permissions[0]: unknown permission "camera"'
        ),
        BAD_APP_ICON_TEXT("app 1"),
        TOO_MANY_APPS_TEXT,
        STORE_REFUSES_TEXT(TOO_LARGE_TEXT),
        LEFT_OUT_TEXT("app 1"),
      ]);
    });

    it("says why the App Store's reader would not read a catalog after a colon, as a clause of it: a file larger than it reads", () => {
      expect(catalogProblem(appsOf(...bigApps(80)))).toBe(
        "The App Store would not read this catalog: it is larger than 4 MB."
      );
    });

    it("refuses to save an apps catalog larger than the App Store keeps even without its apps' icons, but not one that fits without them, or one with no app", () => {
      const icons = appsOf(...bigApps(20));

      expect(Buffer.byteLength(serializeCatalog(icons))).toBeGreaterThan(
        MAX_KEPT_BYTES
      );
      expect([
        catalogProblem(appsOf(...linedApps(500))),
        catalogProblem(icons),
        catalogProblem(appsOf()),
      ]).toStrictEqual([TOO_LARGE_FOR_STORE_TEXT, undefined, undefined]);
    });

    it("refuses to save an apps catalog the App Store would keep by its address but not from the file it is saved as, whose path takes more room", () => {
      const catalog = justTooLargeFrom(LONG_PATH);

      expect([
        catalogProblem(catalog),
        catalogProblem(catalog, APPS_PATH),
        catalogProblem(catalog, LONG_PATH),
      ]).toStrictEqual([undefined, undefined, TOO_LARGE_FOR_STORE_TEXT]);
    });

    it("refuses at Save an apps catalog larger than the App Store keeps, leaving its file as it was", async () => {
      const text = serializeCatalog(appsOf(...linedApps(500)));

      mockFiles.set(APPS_PATH, text);
      await mount();
      await openListed("Jane's apps");
      type(titleInput(), "Jane's many apps");
      await press("Save");

      expect([
        message(),
        mockFiles.get(APPS_PATH) === text,
        editorLine().includes(UNSAVED_TEXT),
      ]).toStrictEqual([TOO_LARGE_FOR_STORE_TEXT, true, true]);
    });

    it("refuses at Save as… a file whose path leaves the App Store too little room for the catalog, which it saves under a shorter name", async () => {
      const copyPath = `${CATALOGS_FOLDER}/Copy.json`;

      mockFiles.set(APPS_PATH, serializeCatalog(justTooLargeFrom(LONG_PATH)));
      await mount();
      await openListed("Jane's apps");
      mockPickFile.mockResolvedValueOnce([LONG_PATH]);
      await press("Save as…");

      const refused = [message(), mockFiles.has(LONG_PATH)];

      mockPickFile.mockResolvedValueOnce([copyPath]);
      await press("Save as…");

      expect([refused, [message(), mockFiles.has(copyPath)]]).toStrictEqual([
        [TOO_LARGE_FOR_STORE_TEXT, false],
        [SAVED_TEXT, true],
      ]);
    });
  });
});
