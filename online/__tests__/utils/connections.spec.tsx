import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  connectionAllowed,
  connectionKindOf,
  connectionsLevel,
  kindAllowed,
  subscribeConnections,
  useConnectionsLevel,
} from "utils/connections";
import {
  type ConnectionsLevel,
  loadSettings,
  resetSettings,
  setSetting,
} from "utils/settings";


const LEVELS: ConnectionsLevel[] = ["all", "autonomi", "none"];

const byLevel = (target: Parameters<typeof connectionAllowed>[0]): boolean[] =>
  LEVELS.map((level) => {
    setSetting("connections", level);

    return connectionAllowed(target);
  });

const Probe = (): React.JSX.Element => <span>{useConnectionsLevel()}</span>;

describe("the Connections policy", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    loadSettings({});
  });

  afterEach(() => {
    act(() => resetSettings());
    localStorage.clear();
  });

  it("is at all until the session is read, then at the level read, and follows the setting at once", () => {
    resetSettings();

    const before = connectionsLevel();

    loadSettings({ connections: "none" });

    const read = connectionsLevel();

    setSetting("connections", "autonomi");

    expect([before, read, connectionsLevel()]).toStrictEqual([
      "all",
      "none",
      "autonomi",
    ]);
  });

  it("keeps, until the session is read, to the level the page's own policy was written for", () => {
    const meta = document.createElement("meta");

    meta.dataset.connections = "none";
    resetSettings();

    const unmarked = connectionsLevel();

    document.head.append(meta);

    const marked = connectionsLevel();
    const web = connectionAllowed("https://example.org/");

    loadSettings({ connections: "autonomi" });

    expect([unmarked, marked, web]).toStrictEqual(["all", "none", false]);
    expect(connectionsLevel()).toBe("autonomi");

    meta.remove();
  });

  it("tells of a change of level, and of nothing else", () => {
    const heard = jest.fn();
    const stop = subscribeConnections(heard);

    setSetting("askToUploadAfterChange", true);
    setSetting("connections", "none");
    setSetting("backUpListAfterUpload", true);
    setSetting("connections", "none");
    setSetting("connections", "all");
    stop();
    setSetting("connections", "autonomi");

    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("always lets through the page's own origin, blob:, data: and about:", () => {
    expect(byLevel("/System/Icons/photo.webp")).toStrictEqual([
      true,
      true,
      true,
    ]);
    expect(byLevel("http://localhost/packs/index.json")).toStrictEqual([
      true,
      true,
      true,
    ]);
    expect(
      byLevel("blob:http://localhost/2f0c1f8e-6c2a-4b8e-9d65-1d2b9e3c4a5f")
    ).toStrictEqual([true, true, true]);
    expect(byLevel("data:text/plain,hello")).toStrictEqual([true, true, true]);
    expect(byLevel("about:blank")).toStrictEqual([true, true, true]);
  });

  it("always lets through the wallet, the Autonomi network but under none, and any other address only under all", () => {
    expect(byLevel("self")).toStrictEqual([true, true, true]);
    expect(byLevel("wallet")).toStrictEqual([true, true, true]);
    expect(byLevel("autonomi")).toStrictEqual([true, true, false]);
    expect(byLevel("web")).toStrictEqual([true, false, false]);
    expect(byLevel("https://try.autonomi.com/featured.json")).toStrictEqual([
      true,
      false,
      false,
    ]);
  });

  it("counts another port, another scheme or another host as the web, and sockets to the page's own host as its own", () => {
    expect(connectionKindOf("http://localhost:3000/")).toBe("web");
    expect(connectionKindOf("https://localhost/")).toBe("web");
    expect(connectionKindOf("ws://localhost/_next/webpack-hmr")).toBe("self");
    expect(connectionKindOf("wss://relay.example.org/")).toBe("web");
    expect(
      connectionKindOf("https://example.org/", "https://example.org")
    ).toBe("self");
  });

  it("counts what is not a URL, and schemes that are neither the page's nor local, as the web", () => {
    expect(connectionKindOf("http://[::1")).toBe("web");
    expect(connectionKindOf("ftp://localhost/file")).toBe("web");
    expect(connectionKindOf("ws://localhost/", "not an origin")).toBe("web");
  });

  it("takes a kind's name as the kind, and a URL spelt so as a URL", () => {
    setSetting("connections", "none");

    expect(connectionAllowed("web")).toBe(false);
    expect(connectionAllowed(new URL("web", window.location.href))).toBe(true);
    expect(kindAllowed("web", "all")).toBe(true);
    expect(kindAllowed("autonomi", "none")).toBe(false);
  });

  it("is drawn again in React whenever the level changes", () => {
    const container = document.createElement("div");
    const root = createRoot(container);

    act(() => root.render(<Probe />));

    const before = container.textContent;

    act(() => setSetting("connections", "none"));

    expect([before, container.textContent]).toStrictEqual(["all", "none"]);

    act(() => root.unmount());
  });
});
