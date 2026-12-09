import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseCatalog } from "components/apps/AppStore/functions";
import type * as FileEntryFunctions from "components/system/Files/FileEntry/functions";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as ProcessDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import useUrlLoader, { openLinked } from "hooks/useUrlLoader";
import { shortAddress } from "utils/apps/autonomiLinks";
import { markAppsRegistered, setBuiltInApps } from "utils/apps/registryState";


const NOTES = "/Users/Public/Desktop/notes.txt";
const CATALOG = "/Users/Public/Videos/Talks.json";
const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const SECRET = "/Users/Public/Documents/keys.evil";
const DESKTOP = "/Users/Public/Desktop";

const mockOpen = jest.fn();
const mockActions = { open: mockOpen };
const mockFs = {};
const mockFileSystem = {
  exists: (path: string) =>
    Promise.resolve([CATALOG, DESKTOP, NOTES, SECRET].includes(path)),
  stat: () => Promise.resolve({ isDirectory: () => false }),
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFileSystem as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useFs: () => mockFs as unknown as ReturnType<typeof FileSystemContext.useFs>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcessesActions: () =>
    mockActions as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionLoaded: () => true,
}));
jest.mock<Partial<typeof ProcessDirectory>>(
  "contexts/process/directory",
  () => ({
    __esModule: true,
    default: {
      "app-automusic": { opensAutonomiAddress: true },
      "app-autotube": { opensAutonomiAddress: true },
      "app-evil": {},
      "app-monaco": {},
      "app-ruffle": { opensAutonomiAddress: true },
      "app-tube": { opensAutonomiAddress: true },
      AppStore: {},
      AutonomiAddFile: {},
      AutonomiBrowser: {},
      AutonomiDownload: { opensAutonomiAddress: true },
      BoxedWine: {},
      Emulator: {},
      FileExplorer: {},
      PDF: {},
      ShareLink: { dialogProcess: true },
      V86: {},
      VideoPlayer: { opensAutonomiAddress: true },
    } as unknown as typeof ProcessDirectory.default,
  })
);
jest.mock<Partial<typeof FileEntryFunctions>>(
  "components/system/Files/FileEntry/functions",
  () => ({
    getProcessByFileExtension: (extension: string) =>
      extension === ".evil" ? "app-evil" : "app-monaco",
  })
);

const Loader: FC = () => {
  useUrlLoader();

  return <span hidden />;
};

let root: Root | undefined;

const followLink = async (search: string): Promise<void> => {
  window.history.replaceState(undefined, "", `/${search}`);
  await act(async () => {
    root = createRoot(document.createElement("div"));
    root.render(<Loader />);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

describe("links to the OS", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;

    const shipped = parseCatalog(
      [
        ["monaco", "Monaco Editor"],
        ["autotube", "AutoTube"],
      ].map(([id, name]) => ({
        file: `/packs/${id}.zip`,
        id,
        name,
        permissions: [],
        publisher: "Autonomi OS",
        sha256: "d".repeat(64),
        size: 1,
        version: "1.0.0",
      }))
    );

    if (shipped.length !== 2) throw new Error("catalog entry refused");

    setBuiltInApps(shipped.map((entry) => ({ entry })));
    markAppsRegistered();
  });

  beforeEach(() => mockOpen.mockClear());

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    window.history.replaceState(undefined, "", "/");
  });

  afterAll(() => setBuiltInApps([]));

  it("opens an installed app without the file a link names", async () => {
    await followLink(`?app=app-evil&url=${NOTES}`);

    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith("app-evil", undefined);
  });

  it("opens a file whose default app is installed without the file", async () => {
    await followLink(`?url=${SECRET}`);

    expect(mockOpen).toHaveBeenCalledWith("app-evil", undefined);
  });

  it("still opens a file with an app the OS ships", async () => {
    await followLink(`?app=app-monaco&url=${NOTES}`);

    expect(mockOpen).toHaveBeenCalledWith("app-monaco", { url: NOTES });
  });

  it("still opens a file with its default app the OS ships", async () => {
    await followLink(`?url=${NOTES}`);

    expect(mockOpen).toHaveBeenCalledWith("app-monaco", { url: NOTES });
  });

  it("still opens a folder in File Explorer", async () => {
    await followLink(`?app=FileExplorer&url=${DESKTOP}`);

    expect(mockOpen).toHaveBeenCalledWith("FileExplorer", { url: DESKTOP });
  });

  it.each(["AutoTube", "autotube"])(
    "opens a link made for the OS's own AutoTube (?app=%s) in its pack, which the OS ships, with the file it names",
    async (name) => {
      await followLink(`?app=${name}&url=${CATALOG}`);

      expect(mockOpen).toHaveBeenCalledWith("app-autotube", {
        url: CATALOG,
      });
    }
  );
});

describe("links to the OS at a file of the Autonomi network", () => {
  beforeEach(() => mockOpen.mockClear());

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    window.history.replaceState(undefined, "", "/");
  });

  it.each([
    ["an autonomi:// link", `autonomi://${ADDRESS}`],
    [
      "0x and capitals, and the app's name in lower case",
      `0x${ADDRESS.toUpperCase()}`,
    ],
  ])("open the Autonomi Browser at %s", async (_label, url) => {
    const app = url.startsWith("0x") ? "autonomibrowser" : "AutonomiBrowser";

    await followLink(`?app=${app}&url=${encodeURIComponent(url)}`);

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", { url: ADDRESS });
  });

  it("open its home page for a web address", async () => {
    await followLink("?app=AutonomiBrowser&url=https://example.com/");

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", undefined);
  });

  it("open it for an Autonomi link without the app named", async () => {
    await followLink(`?url=ant://${ADDRESS}`);

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", { url: ADDRESS });
  });

  it("open AutoTube's pack, for a link made for the OS's own AutoTube it replaced, at the file of its autonomiAddress", async () => {
    await followLink(
      `?app=AutoTube&autonomiAddress=0x${ADDRESS.toUpperCase()}`
    );

    expect(mockOpen).toHaveBeenCalledWith("app-autotube", {
      autonomiAddress: ADDRESS,
      link: { address: ADDRESS },
    });
  });

  it("open an installed app that reads the Autonomi network at the file of a link's autonomiAddress", async () => {
    await followLink(`?app=app-tube&autonomiAddress=autonomi://${ADDRESS}`);

    expect(mockOpen).toHaveBeenCalledWith("app-tube", {
      autonomiAddress: ADDRESS,
      link: { address: ADDRESS },
    });
  });

  it.each([
    ["an app that opens no such file", "FileExplorer", ADDRESS],
    ["an installed app that does not read the network", "app-evil", ADDRESS],
    ["text that is no address", "app-autotube", "not-an-address"],
  ])("give %s no autonomiAddress", async (_label, app, address) => {
    await followLink(`?app=${app}&autonomiAddress=${address}`);

    expect(mockOpen).toHaveBeenCalledWith(app, undefined);
  });
});

describe("share links to the OS", () => {
  const SHARED = "c".repeat(64);

  beforeEach(() => mockOpen.mockClear());

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    window.history.replaceState(undefined, "", "/");
  });

  it("open an app by its pack's id with everything the link names", async () => {
    await followLink(
      `?app=automusic&address=${ADDRESS}&playlist=${SHARED}&t=1m30s&title=Aria`
    );

    expect(mockOpen).toHaveBeenCalledWith("app-automusic", {
      autonomiAddress: ADDRESS,
      link: { address: ADDRESS, playlist: SHARED, start: 90, title: "Aria" },
    });
  });

  it("open the Flash Player as flash", async () => {
    await followLink(`?app=flash&address=${ADDRESS}`);

    expect(mockOpen).toHaveBeenCalledWith("app-ruffle", {
      autonomiAddress: ADDRESS,
      link: { address: ADDRESS },
    });
  });

  it("give a catalog to an app of a pack without an address", async () => {
    await followLink(`?app=autotube&playlist=${SHARED}`);

    expect(mockOpen).toHaveBeenCalledWith("app-autotube", {
      link: { playlist: SHARED },
    });
  });

  it("give the Video Player only the file", async () => {
    await followLink(`?app=VideoPlayer&address=${ADDRESS}&title=Talk`);

    expect(mockOpen).toHaveBeenCalledWith("VideoPlayer", {
      autonomiAddress: ADDRESS,
    });
  });

  it.each([
    ["names no app", `?address=${ADDRESS}`, ADDRESS],
    [
      "names an app this OS does not have",
      `?app=tube2&address=${ADDRESS}`,
      ADDRESS,
    ],
    ["names a dialog", `?app=ShareLink&address=${ADDRESS}`, ADDRESS],
    ["names only a catalog", `?playlist=${SHARED}`, SHARED],
  ])(
    "open the Autonomi Browser at what a link names when it %s",
    async (_label, search, address) => {
      await followLink(search);

      expect(mockOpen).toHaveBeenCalledTimes(1);
      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
        url: address,
      });
    }
  );

  it("open nothing for an app this OS does not have, when the link names nothing", async () => {
    await followLink("?app=tube2&t=90");

    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("hand the Autonomi Browser the link with the name it gives the file to save it under, beside its address only", async () => {
    await followLink(`?address=${ADDRESS}&rename=myfiles.tar.gz&title=Mine`);

    expect(mockOpen.mock.calls).toStrictEqual([
      [
        "AutonomiBrowser",
        {
          link: { address: ADDRESS, rename: "myfiles.tar.gz", title: "Mine" },
          url: ADDRESS,
        },
      ],
    ]);
  });

  it.each([
    [
      "a name that is no file's",
      `?address=${ADDRESS}&rename=a%2Fb.txt`,
      ADDRESS,
    ],
    ["a catalog alone", `?playlist=${SHARED}&rename=games.json`, SHARED],
  ])("hand the Browser no link for %s", async (_label, search, url) => {
    await followLink(search);

    expect(mockOpen.mock.calls).toStrictEqual([["AutonomiBrowser", { url }]]);
  });

  it("hand the Browser the link with its name from a link in one of the OS's pages too", async () => {
    const open = jest.fn();
    const link = { address: ADDRESS, rename: "notes.md" };

    await openLinked({ link }, open);
    await openLinked({ link: { address: ADDRESS } }, open);

    expect(open.mock.calls).toStrictEqual([
      ["AutonomiBrowser", { link, url: ADDRESS }],
      ["AutonomiBrowser", { url: ADDRESS }],
    ]);
  });
});

describe("links to the OS's own apps", () => {
  const LISTED = "d".repeat(64);

  beforeEach(() => mockOpen.mockClear());

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    window.history.replaceState(undefined, "", "/");
  });

  it("open a PDF in the PDF viewer, by the name the link gives it", async () => {
    await followLink(`?app=pdf&address=${ADDRESS}&title=Linear+Algebra`);

    expect(mockOpen).toHaveBeenCalledWith("PDF", {
      libraryItem: { address: ADDRESS, title: "Linear Algebra" },
    });
  });

  it("open a PDF so still when the link names a system: a PDF is a PDF", async () => {
    await followLink(
      `?app=pdf&address=${ADDRESS}&title=Linear+Algebra&system=nes`
    );

    expect(mockOpen.mock.calls).toStrictEqual([
      ["PDF", { libraryItem: { address: ADDRESS, title: "Linear Algebra" } }],
    ]);
  });

  it("show a library's catalog first, the PDF viewer's and the others'", async () => {
    await followLink(`?app=emulator&catalog=${LISTED}&title=Homebrew`);

    expect(mockOpen).toHaveBeenCalledWith("Emulator", {
      libraryCatalog: { address: LISTED, title: "Homebrew" },
    });
  });

  it.each([
    ["the emulator's", "emulator", "Emulator"],
    ["Virtual x86's", "v86", "V86"],
    ["BoxedWine's", "boxedwine", "BoxedWine"],
  ])(
    "show a game, a system or a program first in %s library, to run on a click, under the name and with the system the link gives it",
    async (_label, app, pid) => {
      await followLink(`?app=${app}&address=${ADDRESS}&title=Pong&system=NES`);

      expect(mockOpen.mock.calls).toStrictEqual([
        [
          pid,
          {
            libraryLinkedItem: {
              address: ADDRESS,
              system: "nes",
              title: "Pong",
            },
          },
        ],
      ]);
    }
  );

  it("run no game or system from a link: one with no name or system is shown by its address, short", async () => {
    await followLink(`?app=v86&address=${ADDRESS}`);

    expect(mockOpen.mock.calls).toStrictEqual([
      [
        "V86",
        {
          libraryLinkedItem: { address: ADDRESS, title: shortAddress(ADDRESS) },
        },
      ],
    ]);
  });

  it("show a library's catalog and the game the same link names", async () => {
    await followLink(
      `?app=emulator&catalog=${LISTED}&address=${ADDRESS}&system=gba`
    );

    expect(mockOpen).toHaveBeenCalledWith("Emulator", {
      libraryCatalog: { address: LISTED },
      libraryLinkedItem: {
        address: ADDRESS,
        system: "gba",
        title: shortAddress(ADDRESS),
      },
    });
  });

  it("show a game so from a link in one of the OS's pages too", async () => {
    const open = jest.fn();

    await openLinked(
      {
        app: "emulator",
        link: { address: ADDRESS, system: "snes", title: "Mario" },
      },
      open
    );

    expect(open.mock.calls).toStrictEqual([
      [
        "Emulator",
        {
          libraryLinkedItem: {
            address: ADDRESS,
            system: "snes",
            title: "Mario",
          },
        },
      ],
    ]);
  });

  it("open Add files to Autonomi for ?app=upload, with no file chosen", async () => {
    await followLink("?app=upload");

    expect(mockOpen.mock.calls).toStrictEqual([["AutonomiAddFile", undefined]]);
  });

  it("open Download from Autonomi for ?app=download, at the file the link names and under the name it gives it", async () => {
    await followLink(`?app=download&address=${ADDRESS}&rename=photo.png`);

    expect(mockOpen.mock.calls).toStrictEqual([
      [
        "AutonomiDownload",
        {
          autonomiAddress: ADDRESS,
          link: { address: ADDRESS, rename: "photo.png" },
        },
      ],
    ]);
  });

  it("open Download from Autonomi for ?app=download alone, with nothing to download yet", async () => {
    await followLink("?app=download");

    expect(mockOpen.mock.calls).toStrictEqual([
      ["AutonomiDownload", undefined],
    ]);
  });

  it("offer an app catalog in the App Store", async () => {
    await followLink(`?app=appstore&catalog=${LISTED}`);

    expect(mockOpen).toHaveBeenCalledWith("AppStore", {
      appStore: { catalogAddress: LISTED },
    });
  });
});
