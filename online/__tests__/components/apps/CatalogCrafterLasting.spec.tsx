import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  type Catalog,
  parseCatalogText,
} from "components/apps/CatalogCrafter/kinds";
import Lasting from "components/apps/CatalogCrafter/Lasting";
import { type CatalogCrafterState } from "components/apps/CatalogCrafter/useCatalogCrafter";
import {
  CATALOG_POINTER_APP,
  NEW_ADDRESS_TEXT,
  SAVE_FIRST_TEXT,
} from "components/apps/CatalogCrafter/useLasting";
import type * as PriceDialog from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import type * as FilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as FileSystemContext from "contexts/fileSystem";
import defaultTheme from "styles/defaultTheme";
import type * as AppPointers from "utils/apps/appPointers";
import {
  FOLLOWED_CATALOGS_KEY,
  resetFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import type * as Followed from "utils/apps/followedCatalogs";
import type * as ListPointer from "utils/apps/listPointer";
import type * as Wallet from "utils/wallet";


const PATH = "/Users/Public/Documents/Catalogs/Open library.json";
const OTHER = "b".repeat(64);
const BEFORE = "c".repeat(64);
const PUBLISHED = "d".repeat(64);
const IDS = ["1".repeat(32), "2".repeat(32)];
const pointerOf = (id: string): string => id.charAt(0).repeat(64);
const MINE = pointerOf(IDS[0]);

const mockWriteFile = jest.fn(() => Promise.resolve(true));
const mockSave = jest.fn<Promise<AppPointers.AppPointerSaved>, [unknown]>(() =>
  Promise.resolve({ address: PUBLISHED, id: IDS[0], pointer: MINE })
);
const mockKeys = jest.fn((_app: string, id: string) =>
  Promise.resolve({
    listKey: new Uint8Array(32),
    ownerSeed: new Uint8Array(32),
    pointerAddress: pointerOf(id),
    wallet: "0x1",
  })
);
const mockRead = jest.fn<Promise<ListPointer.PointerState | undefined>, []>(
  () => Promise.resolve(undefined)
);
const mockAccept = jest.fn(() => Promise.resolve());
const mockRecord = jest.fn(() => Promise.resolve());
let mockNewIds: string[];

jest.mock<Partial<typeof AppPointers>>("utils/apps/appPointers", () => ({
  appPointerKeys: (appId: string, id: string) =>
    mockKeys(appId, id) as unknown as ReturnType<
      typeof AppPointers.appPointerKeys
    >,
  newPointerId: () => mockNewIds.shift() ?? "0".repeat(32),
  saveAppPointerVersion: (save) => mockSave(save),
}));

jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  readPointerState: () => mockRead(),
}));

jest.mock<Partial<typeof Followed>>("utils/apps/followedCatalogs", () => ({
  ...jest.requireActual<typeof Followed>("utils/apps/followedCatalogs"),
  acceptChanges: (path, options) =>
    (mockAccept as (...args: unknown[]) => Promise<void>)(path, options),
  recordVersionFile: (path, bytes, address) =>
    (mockRecord as (...args: unknown[]) => Promise<void>)(path, bytes, address),
}));

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      readFile: () => Promise.resolve(Buffer.from("{}")),
      writeFile: (...args: unknown[]) =>
        (mockWriteFile as (...values: unknown[]) => Promise<boolean>)(...args),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));

jest.mock<Partial<typeof PriceDialog>>(
  "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog",
  () => ({
    __esModule: true,
    default: () => () => Promise.resolve(true),
  })
);

jest.mock<Partial<typeof FilePicker>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({
    __esModule: true,
    default: (() => () =>
      Promise.resolve(undefined)) as unknown as typeof FilePicker.default,
  })
);

jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => Promise.resolve("0x1"),
  getCurrentUser: () => "0x1",
}));

const catalogOf = (lasting?: Record<string, unknown>): Catalog => {
  const parsed = parseCatalogText(
    JSON.stringify({
      documents: [
        {
          id: "dracula",
          source: { address: "e".repeat(64) },
          title: "Dracula",
        },
      ],
      kind: "documents",
      ...(lasting && { lasting }),
      title: "Open library",
      version: 1,
    })
  );

  if ("problem" in parsed) throw new Error(parsed.problem);

  return parsed.catalog;
};

let container: HTMLDivElement;
let root: Root;

const show = (catalog: Catalog, dirty = false): void => {
  const state = {
    flow: { busy: false },
    open: { catalog, dirty, path: PATH, session: 1 },
    openCatalog: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    save: () => Promise.resolve(true),
  } as unknown as CatalogCrafterState;

  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <Lasting state={state} />
      </ThemeProvider>
    )
  );
};

const button = (name: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll("button")].find(
    ({ textContent }) => textContent === name
  );

  if (!found) throw new Error(`No button ${name}`);

  return found;
};

const press = async (name: string): Promise<void> => {
  await act(async () => {
    button(name).click();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const status = (): string =>
  container.querySelector("[role=status]")?.textContent ?? "";

const writtenLasting = (): Record<string, unknown> => {
  const [, data] = mockWriteFile.mock.calls[0] as unknown as [string, Buffer];

  return (
    JSON.parse(data.toString("utf8")) as { lasting: Record<string, unknown> }
  ).lasting;
};

describe("the Catalog Crafter's lasting address", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    resetFollowedCatalogs();
    mockNewIds = [...IDS];
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("publishes a catalog at a lasting address of its own, which its file names", async () => {
    show(catalogOf());
    await press("Publish at a lasting address");

    expect(writtenLasting()).toStrictEqual({
      address: MINE,
      id: IDS[0],
      published: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as string,
    });
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({
        appId: CATALOG_POINTER_APP,
        contentType: "application/json",
        id: IDS[0],
        name: "Open library.json",
      })
    );
    expect(mockRecord).toHaveBeenCalledWith(
      PATH,
      expect.any(Uint8Array),
      PUBLISHED
    );
    expect(status()).toContain(MINE);
  });

  it("publishes the next version with the one the address leads to now as its previous", async () => {
    mockRead.mockResolvedValueOnce({ counter: "3", target: BEFORE });
    show(catalogOf({ address: pointerOf(IDS[1]), id: IDS[1] }));
    await press("Publish a new version");

    expect(writtenLasting()).toMatchObject({
      address: pointerOf(IDS[1]),
      id: IDS[1],
      previous: BEFORE,
    });
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({ id: IDS[1] })
    );
  });

  it("publishes a catalog whose lasting address is another wallet's at one of the user's own", async () => {
    show(catalogOf({ address: OTHER, id: "9".repeat(32) }));
    await press("Publish a new version");

    expect(writtenLasting()).toStrictEqual({
      address: MINE,
      id: IDS[0],
      published: expect.any(String) as string,
    });
    expect(status()).toContain(NEW_ADDRESS_TEXT);
  });

  it("publishes nothing over unsaved changes", async () => {
    show(catalogOf(), true);
    await press("Publish at a lasting address");

    expect(mockWriteFile).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
    expect(status()).toBe(SAVE_FIRST_TEXT);
  });

  it("shows a followed catalog's changed item, kept as it was, and accepts it", async () => {
    localStorage.setItem(
      FOLLOWED_CATALOGS_KEY,
      JSON.stringify([
        {
          address: PUBLISHED,
          changes: [
            {
              after: {
                id: "dracula",
                source: { address: "f".repeat(64) },
                title: "Dracula",
              },
              before: {
                id: "dracula",
                source: { address: "e".repeat(64) },
                title: "Dracula",
              },
              kind: "file",
            },
          ],
          counter: "2",
          mode: "follow",
          newIds: [],
          path: PATH,
          pointer: OTHER,
          versions: [],
          written: "0".repeat(64),
        },
      ])
    );
    resetFollowedCatalogs();
    show(catalogOf({ address: OTHER }));

    expect(
      container.querySelector("[aria-label='Changes waiting']")?.textContent
    ).toContain(
      "Dracula: another file, ffffffff…ffffffff instead of eeeeeeee…eeeeeeee"
    );

    await press("Accept");

    expect(mockAccept).toHaveBeenCalledWith(
      PATH,
      expect.objectContaining({ ids: ["dracula"] })
    );
  });
});
