import {
  connectionAllowed,
  connectionRefusedText,
  kindAllowed,
} from "utils/connections";
import { sayInConsole } from "utils/sayInConsole";


type Realm = Window & typeof globalThis;

type Constructor = new (...args: unknown[]) => object;

type GuardedConstructorName =
  "EventSource" | "RTCPeerConnection" | "webkitRTCPeerConnection" | "WebSocket";

const guarded = new WeakSet<object>();

const said = new Set<string>();

export const connectionRefusedError = (): TypeError =>
  new TypeError(connectionRefusedText());

const listed = (names: readonly string[]): string =>
  names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`
    : names.join("");

export const unguardedText = (
  names: readonly string[],
  where: "frame" | "window"
): string => {
  const [they, them] = names.length === 1 ? ["it", "it"] : ["they", "them"];

  return `[Connections] ${listed(names)} could not be guarded in ${
    where === "window" ? "the OS's window" : "a frame the OS made for an app"
  }: something defined ${them} before the OS loaded so that ${they} cannot be replaced (an extension or a script of the page, say). What goes through ${them} is not refused by the level of Settings › Network; the other ways of connecting are guarded.`;
};

const sayOnce = (line: string): void => {
  if (said.has(line)) return;

  said.add(line);

  try {
    sayInConsole(line);
  } catch {
    // empty
  }
};

const resolve = (address: string, base: string): undefined | URL => {
  try {
    return new URL(address, base);
  } catch {
    return undefined;
  }
};

const fetchAddress = (input: unknown): string =>
  Object.prototype.toString.call(input) === "[object Request]"
    ? (input as Request).url
    : String(input);

const putInPlace = (target: object, name: string, value: unknown): boolean => {
  const properties = target as Record<string, unknown>;

  try {
    properties[name] = value;
  } catch {
    // empty
  }

  if (properties[name] === value) return true;

  const own = Object.getOwnPropertyDescriptor(target, name);

  if (own?.configurable === false) return false;

  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: own?.enumerable ?? false,
    value,
    writable: own !== undefined && "value" in own && own.writable === true,
  });

  return properties[name] === value;
};

export const installConnectionGuards = (realm: Realm): void => {
  if (guarded.has(realm)) return;

  guarded.add(realm);

  const allowed = (address: unknown): boolean => {
    const url =
      resolve(String(address), realm.document.baseURI) ??
      resolve(String(address), window.location.href);

    return url ? connectionAllowed(url) : kindAllowed("web");
  };

  const unguarded: string[] = [];

  const guard = (name: string, install: () => boolean): void => {
    try {
      if (!install()) unguarded.push(name);
    } catch {
      unguarded.push(name);
    }
  };

  guard("fetch", () => {
    const nativeFetch = realm.fetch;

    if (typeof nativeFetch !== "function") return true;

    const fetch = function fetch(
      input: Parameters<typeof nativeFetch>[0],
      init?: Parameters<typeof nativeFetch>[1]
    ): Promise<Response> {
      if (!allowed(fetchAddress(input))) {
        return Promise.reject(connectionRefusedError());
      }

      return Reflect.apply(nativeFetch, realm, [input, init]);
    };

    return putInPlace(realm, "fetch", fetch);
  });

  guard("XMLHttpRequest's open", () => {
    const xhrPrototype = realm.XMLHttpRequest?.prototype;
    const nativeOpen = xhrPrototype?.open;

    if (!xhrPrototype || typeof nativeOpen !== "function") return true;

    return putInPlace(
      xhrPrototype,
      "open",
      function open(this: XMLHttpRequest, ...args: unknown[]): void {
        if (!allowed(args[1])) throw connectionRefusedError();

        Reflect.apply(nativeOpen, this, args);
      }
    );
  });

  guard("sendBeacon", () => {
    const navigatorPrototype = realm.Navigator?.prototype as
      Partial<Navigator> | undefined;
    const nativeBeacon = navigatorPrototype?.sendBeacon;

    if (!navigatorPrototype || typeof nativeBeacon !== "function") return true;

    return putInPlace(
      navigatorPrototype,
      "sendBeacon",
      function sendBeacon(this: Navigator, ...args: unknown[]): boolean {
        if (!allowed(args[0])) throw connectionRefusedError();

        return Reflect.apply(nativeBeacon, this, args) as boolean;
      }
    );
  });

  const guardConstructor = (
    name: GuardedConstructorName,
    judge: (args: unknown[]) => boolean
  ): void =>
    guard(name, () => {
      const native = (realm as unknown as Record<string, unknown>)[name];

      if (typeof native !== "function") return true;

      const wrapped: Constructor = new Proxy(native as Constructor, {
        construct(target, args, newTarget) {
          if (!judge(args)) throw connectionRefusedError();

          return Reflect.construct(
            target,
            args,
            newTarget === wrapped ? target : newTarget
          ) as object;
        },
      });

      return putInPlace(realm, name, wrapped);
    });

  guardConstructor("WebSocket", ([address]) => allowed(address));
  guardConstructor("EventSource", ([address]) => allowed(address));
  guardConstructor("RTCPeerConnection", () => kindAllowed("autonomi"));
  guardConstructor("webkitRTCPeerConnection", () => kindAllowed("autonomi"));

  if (unguarded.length > 0) {
    sayOnce(
      unguardedText(
        unguarded,
        typeof window === "object" && realm === window ? "window" : "frame"
      )
    );
  }
};
