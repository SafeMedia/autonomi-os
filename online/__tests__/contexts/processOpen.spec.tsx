import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import useFocusable from "components/system/Window/useFocusable";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import { openProcess, setUrl } from "contexts/process/functions";
import { type Process, type Processes } from "contexts/process/types";
import type * as SessionContext from "contexts/session";


const APP = "app-dbviewer";
const mockSetForegroundId = jest.fn<void, [string]>();
const mockProcess: { current: Partial<Process> } = { current: {} };

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () => mockProcess.current as Process,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => "",
  useSessionActions: () =>
    ({
      prependToStack: jest.fn(),
      removeFromStack: jest.fn(),
      setForegroundId: mockSetForegroundId,
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
  useStackOrder: () => [],
}));

const WindowFocus = (): React.JSX.Element => {
  useFocusable(APP);

  return <span hidden />;
};

const openWindow = (settings: Partial<Process>): Processes => ({
  [APP]: {
    ...processDirectory[APP],
    url: "/Databases/trips.sqlite",
    ...settings,
  },
});

describe("a file handed to a window that is open already", () => {
  beforeAll(() => {
    processDirectory[APP] = {
      singleton: true,
      title: "DBViewer",
    } as unknown as (typeof processDirectory)[string];
  });

  afterAll(() => {
    delete processDirectory[APP];
  });

  it("brings a minimized window back from the taskbar with its new file", () => {
    const processes = openProcess(APP, { url: "/Databases/cities.csv" })(
      openWindow({ minimized: true })
    );

    expect(Object.keys(processes)).toStrictEqual([APP]);
    expect(processes[APP]).toMatchObject({
      minimized: false,
      url: "/Databases/cities.csv",
    });
  });

  it("brings a minimized window back for the file it shows already, opened again", () => {
    const processes = openProcess(APP, { url: "/Databases/trips.sqlite" })(
      openWindow({ minimized: true })
    );

    expect(processes[APP]).toMatchObject({
      minimized: false,
      url: "/Databases/trips.sqlite",
    });
  });

  it("gives a window that is not minimized its new file and nothing more", () => {
    const processes = openProcess(APP, { url: "/Databases/cities.csv" })(
      openWindow({})
    );

    expect(Object.keys(processes)).toStrictEqual([APP]);
    expect(processes[APP].url).toBe("/Databases/cities.csv");
    expect(processes[APP]).not.toHaveProperty("minimized");
  });

  describe("and the Autonomi address it came from", () => {
    const ADDRESS = "a7".repeat(32);
    const OTHER = "b8".repeat(32);

    it("gives the window the address with its file, as a window opened afresh has it", () => {
      const opened = {
        autonomiAddress: ADDRESS,
        url: "/Databases/DBViewer-a7a7a7a7.sqlite",
      };
      const [fresh] = Object.values(openProcess(APP, opened)({}));

      expect(openProcess(APP, opened)(openWindow({}))[APP]).toMatchObject(
        opened
      );
      expect(fresh).toMatchObject(opened);
    });

    it("replaces the last file's address with the next file's", () => {
      const processes = openProcess(APP, {
        autonomiAddress: OTHER,
        url: "/Databases/DBViewer-b8b8b8b8.csv",
      })(openWindow({ autonomiAddress: ADDRESS }));

      expect(processes[APP].autonomiAddress).toBe(OTHER);
    });

    it("clears the last file's address when the next file comes with none", () => {
      const processes = openProcess(APP, { url: "/Databases/cities.csv" })(
        openWindow({ autonomiAddress: ADDRESS })
      );

      expect(processes[APP].url).toBe("/Databases/cities.csv");
      expect(processes[APP].autonomiAddress).toBeUndefined();
    });

    it("leaves it behind when the window is given another url alone (a file opened from the OS)", () => {
      const processes = setUrl(
        APP,
        "/Databases/cities.csv"
      )(openWindow({ autonomiAddress: ADDRESS }));

      expect(processes[APP].url).toBe("/Databases/cities.csv");
      expect(processes[APP].autonomiAddress).toBeUndefined();
    });

    it("keeps it while the window's url stays the same", () => {
      const processes = setUrl(
        APP,
        "/Databases/trips.sqlite"
      )(openWindow({ autonomiAddress: ADDRESS }));

      expect(processes[APP].autonomiAddress).toBe(ADDRESS);
    });
  });

  describe("and the window", () => {
    let root: Root;
    let host: HTMLDivElement;
    const componentWindow = document.createElement("section");

    beforeAll(() => {
      (
        globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
      ).IS_REACT_ACT_ENVIRONMENT = true;
    });

    beforeEach(() => {
      mockSetForegroundId.mockClear();
      host = document.createElement("div");
      document.body.append(host);
      root = createRoot(host);
    });

    afterEach(() => {
      act(() => root.unmount());
      host.remove();
    });

    it("comes to the front once it is back from the taskbar", () => {
      const minimized = openWindow({ componentWindow, minimized: true });

      mockProcess.current = minimized[APP];
      act(() => root.render(<WindowFocus />));

      const whileMinimized = [...mockSetForegroundId.mock.calls];

      mockProcess.current = openProcess(APP, {
        url: "/Databases/cities.csv",
      })(minimized)[APP];
      act(() => root.render(<WindowFocus />));

      expect(whileMinimized).toStrictEqual([]);
      expect(mockSetForegroundId).toHaveBeenCalledWith(APP);
    });
  });
});

describe("what a link hands a window that is open already", () => {
  const LIBRARY = "test-library";
  const CATALOG = "c3".repeat(32);
  const ITEM = "d4".repeat(32);

  beforeAll(() => {
    processDirectory[APP] = {
      singleton: true,
      title: "DBViewer",
    } as unknown as (typeof processDirectory)[string];
    processDirectory[LIBRARY] = {
      title: "Library",
    } as unknown as (typeof processDirectory)[string];
  });

  afterAll(() => {
    delete processDirectory[APP];
    delete processDirectory[LIBRARY];
  });

  it("gives a singleton the App Store's request and a library's catalog with the link, not only its file", () => {
    const link = { playlist: CATALOG };
    const processes = openProcess(APP, {
      appStore: { catalogAddress: CATALOG },
      libraryCatalog: { address: CATALOG, title: "Classics" },
      link,
    })(openWindow({}));

    expect(Object.keys(processes)).toStrictEqual([APP]);
    expect(processes[APP]).toMatchObject({
      appStore: { catalogAddress: CATALOG },
      libraryCatalog: { address: CATALOG, title: "Classics" },
      link,
    });
  });

  it("gives a singleton the item a link names for its library to show first (BoxedWine's program), which shows its library", () => {
    const item = { address: ITEM, system: "wine", title: "Notepad++" };
    const processes = openProcess(APP, { libraryLinkedItem: item })(
      openWindow({})
    );

    expect(Object.keys(processes)).toStrictEqual([APP]);
    expect(processes[APP]).toMatchObject({
      libraryLinkedItem: item,
      url: "",
    });
  });

  it("opens another app's window anew with what the link names, the library open at no file left as it is", () => {
    const open: Processes = {
      [LIBRARY]: { ...processDirectory[LIBRARY] },
    };
    const processes = openProcess(LIBRARY, {
      libraryCatalog: { address: CATALOG },
      libraryItem: { address: ITEM, title: "A guide" },
    })(open);

    expect(Object.keys(processes)).toStrictEqual([LIBRARY, `${LIBRARY}__1`]);
    expect([processes[LIBRARY], processes[`${LIBRARY}__1`]]).toMatchObject([
      open[LIBRARY],
      {
        libraryCatalog: { address: CATALOG },
        libraryItem: { address: ITEM, title: "A guide" },
      },
    ]);
  });
});
