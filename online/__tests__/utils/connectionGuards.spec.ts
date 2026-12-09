/* eslint-disable max-classes-per-file */
import { readFileSync } from "fs";
import { join } from "path";
import {
  connectionRefusedError,
  installConnectionGuards,
  unguardedText,
} from "utils/connectionGuards";
import { connectionRefusedText } from "utils/connections";
import {
  type ConnectionsLevel,
  loadSettings,
  resetSettings,
  setSetting,
} from "utils/settings";


type Realm = Window & typeof globalThis;

type Recorded = { calls: unknown[][] };

const LEVELS: ConnectionsLevel[] = ["all", "autonomi", "none"];
const OUTSIDE = "https://example.org/data.json";
const SAME_ORIGIN = ["/System/Icons/photo.webp", "http://localhost/packs/x"];
const LOCAL = ["blob:http://localhost/7d8e9f00", "data:text/plain,hi"];
const REFUSED_NONE = 'Connections are set to "None" in Settings › Network.';
const REFUSED_AUTONOMI =
  'Connections are set to "Autonomi network only" in Settings › Network.';

const recordingConstructor = (): (new (...args: unknown[]) => object) &
  Recorded => {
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

type Stands = {
  beacon: jest.Mock;
  eventSource: ReturnType<typeof recordingConstructor>;
  fetch: jest.Mock;
  open: jest.Mock;
  peer: ReturnType<typeof recordingConstructor>;
  realm: Realm;
  webSocket: ReturnType<typeof recordingConstructor>;
};

const guardedFrame = (before?: (stands: Stands) => void): Stands => {
  const frame = document.createElement("iframe");

  document.body.append(frame);

  const realm = frame.contentWindow as Realm;
  const stands: Stands = {
    beacon: jest.fn(() => true),
    eventSource: recordingConstructor(),
    fetch: jest.fn(() => Promise.resolve("fetched")),
    open: jest.fn(),
    peer: recordingConstructor(),
    realm,
    webSocket: recordingConstructor(),
  };
  const writable = realm as unknown as Record<string, unknown>;

  writable.fetch = stands.fetch;
  writable.WebSocket = stands.webSocket;
  writable.EventSource = stands.eventSource;
  writable.RTCPeerConnection = stands.peer;
  realm.XMLHttpRequest.prototype.open = stands.open;
  (realm.Navigator.prototype as { sendBeacon?: unknown }).sendBeacon =
    stands.beacon;
  before?.(stands);
  installConnectionGuards(realm);

  return stands;
};

const defineReadOnly = (
  realm: Realm,
  name: string,
  value: unknown,
  configurable: boolean
): void => {
  Object.defineProperty(realm, name, {
    configurable,
    enumerable: false,
    value,
    writable: false,
  });
};

const freezeFetch = (stands: Stands): void =>
  defineReadOnly(stands.realm, "fetch", stands.fetch, false);

const atEachLevel = async (attempt: () => unknown): Promise<string[]> => {
  const outcomes: string[] = [];

  for (const level of LEVELS) {
    setSetting("connections", level);

    try {
      // eslint-disable-next-line no-await-in-loop
      await attempt();
      outcomes.push("passed");
    } catch (error) {
      outcomes.push(
        error instanceof TypeError ? error.message : `other: ${String(error)}`
      );
    }
  }

  return outcomes;
};

const OUTSIDE_OUTCOMES = ["passed", REFUSED_AUTONOMI, REFUSED_NONE];
const ALWAYS = ["passed", "passed", "passed"];

describe("the guards of a realm", () => {
  beforeEach(() => {
    loadSettings({});
  });

  afterEach(() => {
    resetSettings();
    localStorage.clear();
    document.body.replaceChildren();
    jest.restoreAllMocks();
  });

  it("name the setting and its level in the TypeError they refuse with", () => {
    setSetting("connections", "none");

    const error = connectionRefusedError();

    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toBe(REFUSED_NONE);
    expect(connectionRefusedText("autonomi")).toBe(REFUSED_AUTONOMI);
  });

  it("let fetch reach another origin under all only, rejecting with the TypeError, and the page's own origin, blob: and data: always", async () => {
    const { fetch, realm } = guardedFrame();
    const outside = await atEachLevel(() => realm.fetch(OUTSIDE));
    const request = await atEachLevel(() =>
      realm.fetch({
        [Symbol.toStringTag]: "Request",
        url: OUTSIDE,
      } as unknown as Request)
    );
    const own = await Promise.all(
      [...SAME_ORIGIN, ...LOCAL].map((address) =>
        atEachLevel(() => realm.fetch(address))
      )
    );

    expect([outside, request]).toStrictEqual([
      OUTSIDE_OUTCOMES,
      OUTSIDE_OUTCOMES,
    ]);
    expect(own).toStrictEqual([ALWAYS, ALWAYS, ALWAYS, ALWAYS]);
    expect(fetch).toHaveBeenCalledTimes(2 + 3 * 4);
    expect(fetch.mock.contexts.every((context) => context === realm)).toBe(
      true
    );
  });

  it("follow the setting at once, with no reload", async () => {
    const { realm } = guardedFrame();

    setSetting("connections", "none");

    const refused = realm.fetch(OUTSIDE);

    setSetting("connections", "all");

    await expect(refused).rejects.toThrow(REFUSED_NONE);
    await expect(realm.fetch(OUTSIDE)).resolves.toBe("fetched");
  });

  it("let XMLHttpRequest open another origin under all only, throwing the TypeError, passing the arguments on as given", async () => {
    const { open, realm } = guardedFrame();
    const outside = await atEachLevel(() =>
      new realm.XMLHttpRequest().open("GET", OUTSIDE)
    );
    const own = await Promise.all(
      [...SAME_ORIGIN, ...LOCAL].map((address) =>
        atEachLevel(() => new realm.XMLHttpRequest().open("GET", address))
      )
    );

    new realm.XMLHttpRequest().open("POST", SAME_ORIGIN[0], false);

    expect(outside).toStrictEqual(OUTSIDE_OUTCOMES);
    expect(own).toStrictEqual([ALWAYS, ALWAYS, ALWAYS, ALWAYS]);
    expect(open.mock.calls[0]).toStrictEqual(["GET", OUTSIDE]);
    expect(open.mock.calls.at(-1)).toStrictEqual([
      "POST",
      SAME_ORIGIN[0],
      false,
    ]);
  });

  it("let WebSocket and EventSource reach another origin under all only, and the page's own host always, made as before", async () => {
    const { eventSource, realm, webSocket } = guardedFrame();
    const sockets = await atEachLevel(
      () => new realm.WebSocket("wss://relay.example.org/")
    );
    const ownSocket = await atEachLevel(
      () => new realm.WebSocket("ws://localhost/_next/webpack-hmr")
    );
    const events = await atEachLevel(() => new realm.EventSource(OUTSIDE));
    const socket = new realm.WebSocket("/socket", "chat");

    expect([sockets, events]).toStrictEqual([
      OUTSIDE_OUTCOMES,
      OUTSIDE_OUTCOMES,
    ]);
    expect(ownSocket).toStrictEqual(ALWAYS);
    expect(webSocket.calls.at(-1)).toStrictEqual(["/socket", "chat"]);
    expect([
      socket instanceof realm.WebSocket,
      (realm.WebSocket as unknown as { OPEN: number }).OPEN,
      eventSource.calls,
    ]).toStrictEqual([true, 1, [[OUTSIDE]]]);
  });

  it("let sendBeacon reach another origin under all only, throwing the TypeError", async () => {
    const { beacon, realm } = guardedFrame();
    const outside = await atEachLevel(() =>
      realm.navigator.sendBeacon(OUTSIDE, "x")
    );
    const own = await atEachLevel(() =>
      realm.navigator.sendBeacon(SAME_ORIGIN[0], "x")
    );

    expect([outside, own]).toStrictEqual([OUTSIDE_OUTCOMES, ALWAYS]);
    expect(beacon).toHaveBeenCalledTimes(1 + 3);
  });

  it("let RTCPeerConnection, the Autonomi network's, be made under all and autonomi, not under none", async () => {
    const { peer, realm } = guardedFrame();
    const Peer = (realm as unknown as Record<string, typeof peer>)
      .RTCPeerConnection;
    const outcomes = await atEachLevel(() => new Peer({ iceServers: [] }));

    expect(outcomes).toStrictEqual(["passed", "passed", REFUSED_NONE]);
    expect(peer.calls).toStrictEqual([
      [{ iceServers: [] }],
      [{ iceServers: [] }],
    ]);
  });

  it("are the ones the SDK meets: its core makes its one RTCPeerConnection through the global at the moment it connects", () => {
    const glue = readFileSync(
      join(
        process.cwd(),
        "node_modules/@withautonomi/ant-browser-sdk/dist/wasm/ant_core.js"
      ),
      "utf8"
    );

    expect(glue.match(/RTCPeerConnection/g)).toHaveLength(1);
    expect(glue).toContain("const ret = new RTCPeerConnection(arg0);");
  });

  it("read an address against the OS page where the realm's own base reads nothing, and count what reads as no URL as the web", async () => {
    const stand = jest.fn(() => Promise.resolve("fetched"));
    const blank = {
      document: { baseURI: "about:blank" },
      fetch: stand,
    } as unknown as Realm;

    installConnectionGuards(blank);
    setSetting("connections", "none");

    await expect(blank.fetch("/System/Icons/photo.webp")).resolves.toBe(
      "fetched"
    );
    await expect(blank.fetch("http://[::1")).rejects.toThrow(REFUSED_NONE);

    setSetting("connections", "all");

    await expect(blank.fetch("http://[::1")).resolves.toBe("fetched");
  });

  it("let what the guarded constructors make be subclassed as before", () => {
    const { realm } = guardedFrame();
    const Socket = realm.WebSocket as unknown as new (
      ...args: unknown[]
    ) => object;

    class Chat extends Socket {}

    const chat = new Chat("/chat");

    setSetting("connections", "none");

    expect(chat).toBeInstanceOf(Chat);
    expect(() => new Chat("wss://relay.example.org/")).toThrow(REFUSED_NONE);
  });

  it("are installed once per realm, and leave out what a realm lacks", () => {
    const { realm } = guardedFrame();
    const guardedFetch = realm.fetch;
    const bare = document.createElement("iframe");

    document.body.append(bare);

    const lacking = bare.contentWindow as Realm;

    delete (lacking as unknown as Record<string, unknown>).WebSocket;
    installConnectionGuards(realm);
    installConnectionGuards(lacking);

    expect(realm.fetch).toBe(guardedFetch);
    expect("WebSocket" in lacking).toBe(false);
  });

  it("guard a way the page made read-only before the OS loaded where it can still be defined, leaving it read-only", async () => {
    const info = jest.spyOn(console, "info").mockImplementation(() => {
      // empty
    });
    const { peer, realm } = guardedFrame((stands) =>
      defineReadOnly(stands.realm, "RTCPeerConnection", stands.peer, true)
    );
    const Peer = (realm as unknown as Record<string, typeof peer>)
      .RTCPeerConnection;
    const outcomes = await atEachLevel(() => new Peer({ iceServers: [] }));

    expect(outcomes).toStrictEqual(["passed", "passed", REFUSED_NONE]);
    expect(peer.calls).toHaveLength(2);
    expect(
      Object.getOwnPropertyDescriptor(realm, "RTCPeerConnection")
    ).toMatchObject({ configurable: true, enumerable: false, writable: false });
    expect(info).not.toHaveBeenCalled();
  });

  it("leave out a way the page made read-only for good, guard the others all the same, and say so in the console once", async () => {
    const info = jest.spyOn(console, "info").mockImplementation(() => {
      // empty
    });
    const first = guardedFrame(freezeFetch);
    const second = guardedFrame(freezeFetch);
    const fetches = await atEachLevel(() => first.realm.fetch(OUTSIDE));
    const opens = await atEachLevel(() =>
      new second.realm.XMLHttpRequest().open("GET", OUTSIDE)
    );
    const sockets = await atEachLevel(
      () => new second.realm.WebSocket("wss://relay.example.org/")
    );

    expect(fetches).toStrictEqual(ALWAYS);
    expect([opens, sockets]).toStrictEqual([
      OUTSIDE_OUTCOMES,
      OUTSIDE_OUTCOMES,
    ]);
    expect([first.realm.fetch, second.realm.fetch]).toStrictEqual([
      first.fetch,
      second.fetch,
    ]);
    expect(info.mock.calls).toStrictEqual([
      [unguardedText(["fetch"], "frame")],
    ]);
  });

  it("never throw, whatever they meet: a way that cannot even be read is named, and the others guarded", () => {
    const info = jest.spyOn(console, "info").mockImplementation(() => {
      // empty
    });
    const socket = recordingConstructor();
    const odd = Object.defineProperties(
      { document: { baseURI: "http://localhost/" } },
      {
        EventSource: {
          get: () => {
            throw new Error("Not to be read");
          },
        },
        WebSocket: { value: socket, writable: true },
      }
    ) as unknown as Realm;

    expect(() => installConnectionGuards(odd)).not.toThrow();

    setSetting("connections", "none");

    expect(() => new odd.WebSocket("wss://relay.example.org/")).toThrow(
      REFUSED_NONE
    );
    expect(socket.calls).toStrictEqual([]);
    expect(info.mock.calls).toStrictEqual([
      [unguardedText(["EventSource"], "frame")],
    ]);
  });

  it("say which ways they could not guard, and where, in words", () => {
    expect(
      unguardedText(["RTCPeerConnection", "webkitRTCPeerConnection"], "window")
    ).toBe(
      "[Connections] RTCPeerConnection and webkitRTCPeerConnection could not be guarded in the OS's window: something defined them before the OS loaded so that they cannot be replaced (an extension or a script of the page, say). What goes through them is not refused by the level of Settings › Network; the other ways of connecting are guarded."
    );
    expect(
      unguardedText(["fetch", "XMLHttpRequest's open", "sendBeacon"], "frame")
    ).toBe(
      "[Connections] fetch, XMLHttpRequest's open and sendBeacon could not be guarded in a frame the OS made for an app: something defined them before the OS loaded so that they cannot be replaced (an extension or a script of the page, say). What goes through them is not refused by the level of Settings › Network; the other ways of connecting are guarded."
    );
    expect(unguardedText(["fetch"], "frame")).toContain(
      "something defined it before the OS loaded so that it cannot be replaced"
    );
  });
});
