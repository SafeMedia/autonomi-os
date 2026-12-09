import { useSyncExternalStore } from "react";
import { pagePolicyLevel } from "utils/connectionsPolicy";
import {
  type ConnectionsLevel,
  getSettings,
  settingsLoaded,
  subscribeSettings,
} from "utils/settings";


export type ConnectionKind = "autonomi" | "self" | "wallet" | "web";

export type ConnectionTarget = string | URL;

const KINDS: ReadonlySet<string> = new Set<ConnectionKind>([
  "autonomi",
  "self",
  "wallet",
  "web",
]);

const LOCAL_SCHEMES = new Set(["about:", "blob:", "data:"]);

const HTTP_SCHEMES = new Set(["http:", "https:"]);

const SOCKET_SCHEMES = new Set(["ws:", "wss:"]);

export const CONNECTIONS_LEVEL_NAMES: Readonly<
  Record<ConnectionsLevel, string>
> = Object.freeze({
  all: "All connections",
  autonomi: "Autonomi network only",
  none: "None",
});

export const connectionsLevel = (): ConnectionsLevel =>
  settingsLoaded() ? getSettings().connections : pagePolicyLevel();

export const INTERNET_OFF_TEXT =
  "Internet connections are off in Settings › Network.";

export const APP_INTERNET_OFF_TEXT =
  "Internet access for apps is off in Settings › Network.";

export const AUTONOMI_OFF_TEXT =
  "Connections to the Autonomi network are off in Settings › Network.";

export const CONNECTIONS_OFF_ERROR_NAME = "ConnectionsOffError";

export const connectionsOffError = (kind: "autonomi" | "web"): Error =>
  Object.assign(
    new Error(kind === "web" ? INTERNET_OFF_TEXT : AUTONOMI_OFF_TEXT),
    { name: CONNECTIONS_OFF_ERROR_NAME }
  );

export const isConnectionsOffError = (error: unknown): error is Error =>
  error instanceof Error && error.name === CONNECTIONS_OFF_ERROR_NAME;

export const connectionRefusedText = (
  level: ConnectionsLevel = connectionsLevel()
): string =>
  `Connections are set to "${CONNECTIONS_LEVEL_NAMES[level]}" in Settings › Network.`;

export const subscribeConnections = (listener: () => void): (() => void) => {
  let last = connectionsLevel();

  return subscribeSettings(() => {
    const level = connectionsLevel();

    if (level === last) return;

    last = level;
    listener();
  });
};

const serverLevel = (): ConnectionsLevel => "all";

export const useConnectionsLevel = (): ConnectionsLevel =>
  useSyncExternalStore(subscribeConnections, connectionsLevel, serverLevel);

const isKind = (target: unknown): target is ConnectionKind =>
  typeof target === "string" && KINDS.has(target);

const pageOrigin = (): string =>
  typeof window === "object" ? window.location.origin : "";

const toUrl = (target: string | URL): undefined | URL => {
  if (target instanceof URL) return target;

  try {
    return new URL(
      target,
      typeof window === "object" ? window.location.href : undefined
    );
  } catch {
    return undefined;
  }
};

export const connectionKindOf = (
  target: string | URL,
  origin = pageOrigin()
): ConnectionKind => {
  const url = toUrl(target);

  if (!url) return "web";
  if (LOCAL_SCHEMES.has(url.protocol)) return "self";
  if (HTTP_SCHEMES.has(url.protocol)) {
    return url.origin === origin ? "self" : "web";
  }
  if (SOCKET_SCHEMES.has(url.protocol)) {
    try {
      return url.host === new URL(origin).host ? "self" : "web";
    } catch {
      return "web";
    }
  }

  return "web";
};

export const kindAllowed = (
  kind: ConnectionKind,
  level: ConnectionsLevel = connectionsLevel()
): boolean => {
  switch (kind) {
    case "self":
    case "wallet":
      return true;
    case "autonomi":
      return level !== "none";
    default:
      return level === "all";
  }
};

export const internetAllowed = (): boolean => kindAllowed("web");

export const autonomiAllowed = (): boolean => kindAllowed("autonomi");

export const connectionAllowed = (
  target: ConnectionTarget,
  origin = pageOrigin()
): boolean =>
  kindAllowed(isKind(target) ? target : connectionKindOf(target, origin));
