import {
  CONNECTIONS_NOTICE_ICON,
  OPEN_SETTINGS_LABEL,
  openInBrowserTab,
  sayConnectionsOff,
} from "components/apps/Settings/connectionsNotice";
import {
  askForSettingsSection,
  subscribeAskedSettingsSection,
  takeAskedSettingsSection,
} from "components/apps/Settings/sections";
import {
  openSettingsAt,
  registerSettingsOpener,
} from "components/apps/Settings/settingsOpener";
import {
  config,
  startConfig,
  V86_NOTICE_TITLE,
} from "components/apps/V86/config";
import {
  getMetadataProvider,
  tracksFromPlaylist,
} from "components/apps/Webamp/functions";
import { endNotice, getNotices } from "components/system/Notices/functions";
import {
  AUTONOMI_OFF_TEXT,
  CONNECTIONS_OFF_ERROR_NAME,
  INTERNET_OFF_TEXT,
} from "utils/connections";
import { getIpfsGatewayUrl, getIpfsResource } from "utils/ipfs";
import { loadSettings, resetSettings } from "utils/settings";


const notices = (): { text?: string; title: string }[] =>
  getNotices().map(({ text, title }) => ({ text, title }));

const realFetch = globalThis.fetch;
const realImage = window.Image;
const realOpen = window.open;
const fetches = jest.fn(() =>
  Promise.resolve({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
    text: () =>
      Promise.resolve(
        "<songs><song><artist>A</artist><title>T</title></song></songs>"
      ),
  } as unknown as Response)
);
const images = jest.fn();
const opens = jest.fn<void, [string, string, string]>();

const PLAYLIST = [
  "#EXTM3U",
  "#EXTINF:-1,Groove Salad",
  "https://ice1.somafm.com/groovesalad-128-mp3",
  "#EXTINF:10,Local",
  "/Users/Public/Music/song.mp3",
  "",
].join("\n");

describe("the OS's sites under Connections", () => {
  beforeAll(() => {
    Object.assign(globalThis, { fetch: fetches });
    Object.assign(window, {
      Image: images,
      open: opens,
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    loadSettings({});
  });

  afterEach(() => {
    resetSettings();
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
    takeAskedSettingsSection();
  });

  afterAll(() => {
    Object.assign(globalThis, { fetch: realFetch });
    Object.assign(window, { Image: realImage, open: realOpen });
  });

  describe("a notice for a part with no words of its own", () => {
    it("says the internet is off, or the Autonomi network, with a button that opens Settings at Network", () => {
      const opened = jest.fn();
      const stop = registerSettingsOpener(opened);

      sayConnectionsOff("Wallpaper");
      sayConnectionsOff("Restore", "autonomi");

      const [wallpaper] = getNotices();

      wallpaper.action?.onClick();
      stop();

      expect(notices()).toStrictEqual([
        { text: INTERNET_OFF_TEXT, title: "Wallpaper" },
        { text: AUTONOMI_OFF_TEXT, title: "Restore" },
      ]);
      expect([wallpaper.action?.label, wallpaper.icon]).toStrictEqual([
        OPEN_SETTINGS_LABEL,
        CONNECTIONS_NOTICE_ICON,
      ]);
      expect(opened).toHaveBeenCalledWith("Network");
    });

    it("is shown once per part at a time", () => {
      sayConnectionsOff("Clock");
      sayConnectionsOff("Clock");

      expect(notices()).toHaveLength(1);
    });
  });

  describe("opening Settings at a section", () => {
    it("is asked for once, heard by the window, and opened through the opener the desktop registered", () => {
      const heard = jest.fn();
      const stopHearing = subscribeAskedSettingsSection(heard);
      const opened = jest.fn();
      const before = (openSettingsAt("Network"), opened.mock.calls.length);
      const stop = registerSettingsOpener(opened);

      askForSettingsSection("Network");
      openSettingsAt("About");
      stop();
      openSettingsAt("Autonomi");
      stopHearing();

      expect(before).toBe(0);
      expect(heard).toHaveBeenCalledTimes(1);
      expect(opened.mock.calls).toStrictEqual([["About"]]);
      expect([
        takeAskedSettingsSection(),
        takeAskedSettingsSection(),
      ]).toStrictEqual(["Network", undefined]);
    });
  });

  describe("links to websites, opened in a new tab of the browser", () => {
    it("open under all, and are refused under autonomi and none with a notice", () => {
      openInBrowserTab("https://example.org/", "Link");
      loadSettings({ connections: "autonomi" });
      openInBrowserTab("https://example.org/", "Link");
      loadSettings({ connections: "none" });
      openInBrowserTab("http://example.org/", "Shortcut");

      expect(opens.mock.calls).toStrictEqual([
        ["https://example.org/", "_blank", "noopener,noreferrer"],
      ]);
      expect(notices()).toStrictEqual([
        { text: INTERNET_OFF_TEXT, title: "Link" },
        { text: INTERNET_OFF_TEXT, title: "Shortcut" },
      ]);
    });

    it("open what is no website as before: mail, telephone, the OS's own pages", () => {
      loadSettings({ connections: "none" });
      openInBrowserTab("mailto:someone@example.org", "Link");
      openInBrowserTab("tel:+441234567890", "Link");
      openInBrowserTab(`${window.location.origin}/System/x.html`, "Link", "x");

      expect(opens.mock.calls.map(([url]) => url)).toStrictEqual([
        "mailto:someone@example.org",
        "tel:+441234567890",
        `${window.location.origin}/System/x.html`,
      ]);
      expect(opens.mock.calls[2][2]).toBe("x");
      expect(notices()).toStrictEqual([]);
    });
  });

  describe("an IPFS file, through its gateways", () => {
    it.each(["autonomi", "none"])(
      "is refused under %s before any gateway is tried, with an error that says why",
      async (level) => {
        loadSettings({ connections: level });

        const gateway = getIpfsGatewayUrl(
          "ipfs://bafybeibwzifw52ttrkqlikfzext5akxu7lz4xiwjgwzmqcpdzmp3n5vnbe"
        );
        const resource = getIpfsResource(
          "ipfs://bafybeibwzifw52ttrkqlikfzext5akxu7lz4xiwjgwzmqcpdzmp3n5vnbe"
        );

        await expect(gateway).rejects.toMatchObject({
          message: INTERNET_OFF_TEXT,
          name: CONNECTIONS_OFF_ERROR_NAME,
        });
        await expect(resource).rejects.toMatchObject({
          message: INTERNET_OFF_TEXT,
        });
        expect(images).not.toHaveBeenCalled();
        expect(fetches).not.toHaveBeenCalled();
      }
    );
  });

  describe("webamp's playlists and now-playing", () => {
    it("plays a playlist's tracks of other websites under all only, leaving them out with a notice under autonomi and none", async () => {
      const all = await tracksFromPlaylist(PLAYLIST, ".m3u");

      loadSettings({ connections: "autonomi" });

      const restricted = await tracksFromPlaylist(PLAYLIST, ".m3u");

      const urls = (tracks: typeof all): unknown[] =>
        tracks.map((track) => (track as { url?: string }).url);

      expect(urls(all)).toStrictEqual([
        "https://ice1.somafm.com/groovesalad-128-mp3",
        "/Users/Public/Music/song.mp3",
      ]);
      expect(urls(restricted)).toStrictEqual(["/Users/Public/Music/song.mp3"]);
      expect(notices()).toStrictEqual([
        { text: INTERNET_OFF_TEXT, title: "Webamp" },
      ]);
    });

    it("asks somafm.com what plays under all only", async () => {
      const getMetadata = getMetadataProvider(
        "https://ice1.somafm.com/groovesalad-128-mp3"
      );
      const all = await getMetadata?.();

      loadSettings({ connections: "autonomi" });

      const restricted = await getMetadata?.();

      expect(all).toStrictEqual({ artist: "A", title: "T" });
      expect(restricted).toBeUndefined();
      expect(fetches).toHaveBeenCalledTimes(1);
    });
  });

  describe("the virtual machine's network", () => {
    it("goes through its relay under all only: under autonomi and none the machine starts with none, a notice saying why", () => {
      const all = startConfig();

      loadSettings({ connections: "none" });

      const restricted = startConfig();

      expect(all).toBe(config);
      expect(all.network_relay_url).toBe("wss://relay.widgetry.org/");
      expect("network_relay_url" in restricted).toBe(false);
      expect(restricted).toStrictEqual(
        Object.fromEntries(
          Object.entries(config).filter(([key]) => key !== "network_relay_url")
        )
      );
      expect(notices()).toStrictEqual([
        { text: INTERNET_OFF_TEXT, title: V86_NOTICE_TITLE },
      ]);
    });
  });
});
