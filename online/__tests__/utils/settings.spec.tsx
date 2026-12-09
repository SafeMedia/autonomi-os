import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  CONNECTIONS_STORAGE_KEY,
  DEFAULT_SETTINGS,
  forgetStoredSettings,
  getSettings,
  loadSettings,
  resetSettings,
  setSetting,
  settingsLoaded,
  storedSettings,
  subscribeSettings,
  useSettings,
  useSettingsLoaded,
} from "utils/settings";


const ALL_OFF = {
  antBuiltIn: false,
  antChip: true,
  antDocs: true,
  antFiles: false,
  antFolders: [
    "Desktop",
    "Documents",
    "Downloads",
    "Music",
    "Pictures",
    "Videos",
  ],
  antHelp: true,
  antModel: "",
  antOn: true,
  antPlace: "right",
  antRememberChats: false,
  antWelcomed: false,
  askToUploadAfterChange: false,
  askToUploadAsked: false,
  backUpListAfterUpload: false,
  boxedWineFolder: "",
  connections: "all",
  emulatorFolder: "",
  newUploads: "private",
  pdfFolder: "",
  publicFileNewVersions: "",
  v86Folder: "",
};

const folders = (read: unknown): readonly string[] => {
  loadSettings({ antFolders: read });

  return getSettings().antFolders;
};

const mirrored = (): null | string =>
  localStorage.getItem(CONNECTIONS_STORAGE_KEY);

const Probe = (): React.JSX.Element => {
  const { askToUploadAfterChange } = useSettings();

  return (
    <span>{`${String(useSettingsLoaded())} ${String(askToUploadAfterChange)}`}</span>
  );
};

describe("the OS's settings", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    act(() => resetSettings());
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it("are the defaults until the session is read: nothing asked after a change, the question not yet asked, no backup", () => {
    expect(getSettings()).toStrictEqual(ALL_OFF);
    expect(getSettings()).toBe(DEFAULT_SETTINGS);
    expect(settingsLoaded()).toBe(false);
  });

  it("take what the session holds, and are loaded then", () => {
    loadSettings({
      askToUploadAfterChange: true,
      askToUploadAsked: true,
      backUpListAfterUpload: true,
    });

    expect(getSettings()).toStrictEqual({
      ...ALL_OFF,
      askToUploadAfterChange: true,
      askToUploadAsked: true,
      backUpListAfterUpload: true,
    });
    expect(settingsLoaded()).toBe(true);
  });

  it("take Connections at one of its three levels, and anything else as all", () => {
    const levels = ["autonomi", "none", "all"].map((connections) => {
      loadSettings({ connections });

      return getSettings().connections;
    });
    const others = ["everything", "NONE", true, 0, JSON.parse("null")].map(
      (connections: unknown) => {
        loadSettings({ connections });

        return getSettings().connections;
      }
    );

    setSetting("connections", "some" as "none");

    expect(levels).toStrictEqual(["autonomi", "none", "all"]);
    expect(others).toStrictEqual(["all", "all", "all", "all", "all"]);
    expect(getSettings().connections).toBe("all");
  });

  it("take how new versions of public files go up as public, private or not chosen yet (empty, which is public), and anything else as not chosen", () => {
    const ways = ["private", "public", ""].map((publicFileNewVersions) => {
      loadSettings({ publicFileNewVersions });

      return getSettings().publicFileNewVersions;
    });
    const others = ["PUBLIC", "secret", 1, true].map(
      (publicFileNewVersions: unknown) => {
        loadSettings({ publicFileNewVersions });

        return getSettings().publicFileNewVersions;
      }
    );

    setSetting("publicFileNewVersions", "later" as "public");

    expect(ways).toStrictEqual(["private", "public", ""]);
    expect(others).toStrictEqual(["", "", "", ""]);
    expect(getSettings().publicFileNewVersions).toBe("");

    setSetting("publicFileNewVersions", "private");

    expect(storedSettings()).toMatchObject({
      publicFileNewVersions: "private",
    });
  });

  it("take how new uploads go up as private or public, and as private when the session holds nothing or anything else", () => {
    const ways = ["public", "private"].map((newUploads) => {
      loadSettings({ newUploads });

      return getSettings().newUploads;
    });
    const others = ["", "PUBLIC", "secret", 1, true].map(
      (newUploads: unknown) => {
        loadSettings({ newUploads });

        return getSettings().newUploads;
      }
    );

    loadSettings({});

    const missing = getSettings().newUploads;

    setSetting("newUploads", "later" as "public");

    expect(ways).toStrictEqual(["public", "private"]);
    expect(others).toStrictEqual([
      "private",
      "private",
      "private",
      "private",
      "private",
    ]);
    expect(missing).toBe("private");
    expect(getSettings().newUploads).toBe("private");

    setSetting("newUploads", "public");

    expect(storedSettings()).toMatchObject({ newUploads: "public" });
  });

  it("take the model Ant answers with as the id the session holds, and anything else as none chosen", () => {
    loadSettings({ antModel: "Qwen3-1.7B-q4f16_1-MLC" });

    const read = getSettings().antModel;

    loadSettings({ antModel: 3 });

    const other = getSettings().antModel;

    setSetting("antModel", "Qwen3-4B-q4f16_1-MLC");

    expect([read, other]).toStrictEqual(["Qwen3-1.7B-q4f16_1-MLC", ""]);
    expect(getSettings().antModel).toBe("Qwen3-4B-q4f16_1-MLC");
    expect(storedSettings()).toStrictEqual({
      ...ALL_OFF,
      antModel: "Qwen3-4B-q4f16_1-MLC",
    });
  });

  it("take Ant's folders as a list of the six folders' names, each once, and anything else as all six", () => {
    expect(folders(["Documents", "Desktop"])).toStrictEqual([
      "Documents",
      "Desktop",
    ]);
    expect(folders([])).toStrictEqual([]);
    expect(folders(["Documents", "System"])).toStrictEqual(ALL_OFF.antFolders);
    expect(folders(["Documents", "Documents"])).toStrictEqual(
      ALL_OFF.antFolders
    );
    expect(folders("Documents")).toStrictEqual(ALL_OFF.antFolders);
  });

  it("let Ant read the user's files only once the user turns it on", () => {
    loadSettings({ antFiles: "yes" });

    expect(getSettings().antFiles).toBe(false);

    setSetting("antFiles", true);
    setSetting("antFolders", ["Documents"]);

    expect(storedSettings()).toMatchObject({
      antFiles: true,
      antFolders: ["Documents"],
    });
  });

  it("let Ant answer from the documentation and the OS's help until the user turns either off", () => {
    loadSettings({ antDocs: "no", antHelp: 0 });

    const read = { ...getSettings() };

    setSetting("antDocs", false);

    expect(read).toMatchObject({ antDocs: true, antHelp: true });
    expect(storedSettings()).toMatchObject({ antDocs: false, antHelp: true });
  });

  it("keep Ant on, at the desktop's bottom right, until the user turns it off or puts it elsewhere; a place it does not have is the bottom right", () => {
    const places = ["left", "taskbar", "right"].map((antPlace) => {
      loadSettings({ antPlace });

      return getSettings().antPlace;
    });
    const others = ["top", "LEFT", 1, true].map((antPlace: unknown) => {
      loadSettings({ antOn: "off", antPlace });

      return [getSettings().antPlace, getSettings().antOn];
    });

    setSetting("antPlace", "middle" as "left");
    setSetting("antOn", false);

    expect(places).toStrictEqual(["left", "taskbar", "right"]);
    expect(others).toStrictEqual([
      ["right", true],
      ["right", true],
      ["right", true],
      ["right", true],
    ]);
    expect(storedSettings()).toMatchObject({
      antOn: false,
      antPlace: "right",
    });
  });

  it("mirror the level of Connections in localStorage as it is read and as it changes, keeping nothing under all", () => {
    loadSettings({ connections: "none" });

    const read = mirrored();

    setSetting("connections", "autonomi");

    const changed = mirrored();

    setSetting("askToUploadAfterChange", true);

    const unrelated = mirrored();

    setSetting("connections", "all");

    expect(CONNECTIONS_STORAGE_KEY).toBe("autonomi-os-connections");
    expect([read, changed, unrelated]).toStrictEqual([
      "none",
      "autonomi",
      "autonomi",
    ]);
    expect(mirrored()).toBeNull();
  });

  it("forget a mirrored level once the session read says all, and change the level where the browser keeps nothing", () => {
    localStorage.setItem(CONNECTIONS_STORAGE_KEY, "none");
    loadSettings({});

    const afterRead = localStorage.getItem(CONNECTIONS_STORAGE_KEY);

    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    setSetting("connections", "none");

    expect(afterRead).toBeNull();
    expect(getSettings().connections).toBe("none");
  });

  it("give a setting the session lacks, or holds as something else, its default", () => {
    loadSettings({ askToUploadAfterChange: "yes", backUpListAfterUpload: 1 });

    const mixed = getSettings();

    loadSettings(undefined);

    const none = getSettings();

    loadSettings(["askToUploadAsked"]);

    expect([mixed, none, getSettings()]).toStrictEqual([
      ALL_OFF,
      ALL_OFF,
      ALL_OFF,
    ]);
    expect(settingsLoaded()).toBe(true);
  });

  it("keep a key a later version added, to be written back as it was, out of the settings themselves", () => {
    loadSettings({ askToUploadAsked: true, laterKey: { nested: [1] } });
    setSetting("backUpListAfterUpload", true);

    expect(storedSettings()).toStrictEqual({
      ...ALL_OFF,
      askToUploadAsked: true,
      backUpListAfterUpload: true,
      laterKey: { nested: [1] },
    });
    expect(getSettings()).toStrictEqual({
      ...ALL_OFF,
      askToUploadAsked: true,
      backUpListAfterUpload: true,
    });
  });

  it("forget keys they do not know once those are kept elsewhere, never a setting of theirs, telling of it once", () => {
    loadSettings({
      askToUploadAsked: true,
      autoTubeTheme: "dark",
      autoTubeVolume: 40,
      laterKey: 1,
    });

    const heard = jest.fn();
    const stop = subscribeSettings(heard);

    forgetStoredSettings([
      "autoTubeTheme",
      "autoTubeVolume",
      "askToUploadAsked",
      "missing",
    ]);
    forgetStoredSettings(["autoTubeTheme", "missing"]);
    stop();

    expect(storedSettings()).toStrictEqual({
      ...ALL_OFF,
      askToUploadAsked: true,
      laterKey: 1,
    });
    expect(getSettings()).toStrictEqual({ ...ALL_OFF, askToUploadAsked: true });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("change one at a time, telling of a change but not of a value already there", () => {
    loadSettings({});

    const before = getSettings();
    const heard = jest.fn();
    const stop = subscribeSettings(heard);

    setSetting("askToUploadAfterChange", false);
    setSetting("askToUploadAfterChange", true);
    stop();
    setSetting("askToUploadAsked", true);

    expect(heard).toHaveBeenCalledTimes(1);
    expect(before).toStrictEqual(ALL_OFF);
    expect(getSettings()).toStrictEqual({
      ...ALL_OFF,
      askToUploadAfterChange: true,
      askToUploadAsked: true,
    });
  });

  it("load a session that still holds the OS's own AutoTube's settings, keeping them as they were read, to be written back, out of the settings themselves", () => {
    const autoTube = {
      autoTubeAutoplay: false,
      autoTubeCatalogue: "/Users/Public/Documents/talks.json",
      autoTubeHistory: false,
      autoTubeSort: "shortest",
      autoTubeTheme: "purple",
      autoTubeThumbnailsFromPlayback: false,
      autoTubeVolume: 40,
    };

    loadSettings({ ...autoTube, askToUploadAsked: true });
    setSetting("backUpListAfterUpload", true);

    expect(getSettings()).toStrictEqual({
      ...ALL_OFF,
      askToUploadAsked: true,
      backUpListAfterUpload: true,
    });
    expect(storedSettings()).toStrictEqual({
      ...ALL_OFF,
      ...autoTube,
      askToUploadAsked: true,
      backUpListAfterUpload: true,
    });
    expect(settingsLoaded()).toBe(true);
  });

  it("are drawn again in React once they are read and whenever one changes", () => {
    const container = document.createElement("div");
    const root = createRoot(container);

    act(() => root.render(<Probe />));

    const before = container.textContent;

    act(() => loadSettings({}));

    const read = container.textContent;

    act(() => setSetting("askToUploadAfterChange", true));

    expect([before, read, container.textContent]).toStrictEqual([
      "false false",
      "true false",
      "true true",
    ]);

    act(() => root.unmount());
  });
});
