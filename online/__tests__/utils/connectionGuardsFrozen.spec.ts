import { unguardedText } from "utils/connectionGuards";
import { loadSettings, resetSettings } from "utils/settings";


const OUTSIDE = "https://example.org/data.json";
const REFUSED = 'Connections are set to "None" in Settings › Network.';

const recordingConstructor = (): (new (...args: unknown[]) => object) & {
  calls: unknown[][];
} => {
  const calls: unknown[][] = [];

  return Object.assign(
    class Stand {
      public static readonly OPEN = 1;

      public constructor(...args: unknown[]) {
        calls.push(args);
      }
    },
    { calls }
  );
};

const outcome = async (attempt: () => unknown): Promise<string> => {
  try {
    await attempt();

    return "passed";
  } catch (error) {
    return (error as Error).message;
  }
};

describe("the OS, booting with ways of connecting it cannot replace", () => {
  afterEach(() => {
    resetSettings();
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it("boots with RTCPeerConnection made read-only before it, the other guards in place and the two named once in the console", async () => {
    const realm = window;
    const stands = {
      beacon: jest.fn(() => true),
      eventSource: recordingConstructor(),
      fetch: jest.fn(() => Promise.resolve("fetched")),
      open: jest.fn(),
      webSocket: recordingConstructor(),
    };
    const peer = recordingConstructor();
    const info = jest.spyOn(console, "info").mockImplementation(() => {
      // empty
    });

    Object.assign(realm, {
      EventSource: stands.eventSource,
      fetch: stands.fetch,
      WebSocket: stands.webSocket,
    });
    realm.XMLHttpRequest.prototype.open = stands.open;
    (realm.Navigator.prototype as { sendBeacon?: unknown }).sendBeacon =
      stands.beacon;
    ["RTCPeerConnection", "webkitRTCPeerConnection"].forEach((name) =>
      Object.defineProperty(realm, name, {
        configurable: false,
        enumerable: false,
        value: peer,
        writable: false,
      })
    );
    loadSettings({ connections: "none" });

    const app = await import("pages/_app");
    const refused = await Promise.all([
      outcome(() => realm.fetch(OUTSIDE)),
      outcome(() => new realm.XMLHttpRequest().open("GET", OUTSIDE)),
      outcome(() => realm.navigator.sendBeacon(OUTSIDE, "x")),
      outcome(() => new realm.WebSocket("wss://relay.example.org/")),
      outcome(() => new realm.EventSource(OUTSIDE)),
    ]);

    expect(typeof app.default).toBe("function");
    expect(refused).toStrictEqual(Array.from({ length: 5 }, () => REFUSED));
    expect([
      stands.fetch.mock.calls,
      stands.open.mock.calls,
      stands.beacon.mock.calls,
      stands.webSocket.calls,
      stands.eventSource.calls,
    ]).toStrictEqual([[], [], [], [], []]);
    expect([
      (realm as unknown as Record<string, unknown>).RTCPeerConnection,
      (realm as unknown as Record<string, unknown>).webkitRTCPeerConnection,
    ]).toStrictEqual([peer, peer]);
    expect(info.mock.calls).toStrictEqual([
      [
        unguardedText(
          ["RTCPeerConnection", "webkitRTCPeerConnection"],
          "window"
        ),
      ],
    ]);
  });
});
