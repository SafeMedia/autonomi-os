import { useSyncExternalStore } from "react";
import {
  type AnswerNote,
  type Message,
} from "components/system/Taskbar/AI/types";
import { type AntAction, type AntContext } from "utils/assistant/actions";
import { type DocRef } from "utils/assistant/retrieve";


export const CHATS_STORAGE_KEY = "autonomi-os-ant-chats";
export const CHATS_FORGOTTEN_EVENT = "autonomi-ant-chats-forgotten";

const listeners = new Set<() => void>();
const changed = (): void => listeners.forEach((listener) => listener());

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : undefined;

const actionOf = (value: unknown): AntAction | undefined => {
  if (!isRecord(value)) return undefined;

  const { kind, path, pid, text, title } = value;

  if (kind === "openApp" && typeof pid === "string") {
    return typeof title === "string" ? { kind, pid, title } : undefined;
  }
  if (kind === "search" && typeof text === "string") return { kind, text };
  if (kind === "uploadPrice" && typeof path === "string") {
    return { kind, path };
  }

  return undefined;
};

const docOf = (value: unknown): DocRef | undefined => {
  if (!isRecord(value)) return undefined;

  const { file, heading, occurrence, origin, title, url } = value;

  return typeof file === "string" &&
    typeof heading === "string" &&
    typeof occurrence === "number" &&
    (origin === "autonomi" || origin === "help") &&
    typeof title === "string" &&
    (url === undefined || typeof url === "string")
    ? {
        file,
        heading,
        occurrence,
        origin,
        title,
        ...(typeof url === "string" && { url }),
      }
    : undefined;
};

const contextOf = (value: unknown): AntContext | undefined => {
  if (!isRecord(value)) return undefined;

  const context = Object.fromEntries(
    (["app", "file", "name"] as const).flatMap((key) =>
      typeof value[key] === "string" ? [[key, value[key]]] : []
    )
  ) as AntContext;

  return Object.keys(context).length > 0 ? context : undefined;
};

const NOTES: ReadonlySet<unknown> = new Set<AnswerNote>([
  "no-match",
  "not-read",
]);

const messageOf = (value: unknown): Message | undefined => {
  if (!isRecord(value)) return undefined;

  const { actions, context, docs, note, sources, text, type } = value;

  if ((type !== "ai" && type !== "user") || typeof text !== "string") {
    return undefined;
  }

  const keptActions = Array.isArray(actions)
    ? actions.flatMap((action) => actionOf(action) ?? [])
    : [];
  const keptDocs = Array.isArray(docs)
    ? docs.flatMap((doc) => docOf(doc) ?? [])
    : [];
  const keptContext = contextOf(context);
  const keptSources = strings(sources) ?? [];

  return {
    ...(keptActions.length > 0 && { actions: keptActions }),
    ...(keptContext && { context: keptContext }),
    ...(keptDocs.length > 0 && { docs: keptDocs }),
    ...(NOTES.has(note) && { note: note as AnswerNote }),
    ...(keptSources.length > 0 && { sources: keptSources }),
    text,
    type,
  };
};

const storage = (): Storage | undefined => {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
};

export const keptChat = (): Message[] => {
  try {
    const read: unknown = JSON.parse(
      storage()?.getItem(CHATS_STORAGE_KEY) ?? "[]"
    );

    return Array.isArray(read)
      ? read.flatMap((message) => messageOf(message) ?? [])
      : [];
  } catch {
    return [];
  }
};

export const isChatKept = (): boolean => {
  try {
    return Boolean(storage()?.getItem(CHATS_STORAGE_KEY));
  } catch {
    return false;
  }
};

export const keepChat = (messages: readonly Message[]): void => {
  const kept = messages.flatMap((message) =>
    message.withCanvas ? [] : (messageOf(message) ?? [])
  );

  try {
    if (kept.length > 0) {
      storage()?.setItem(CHATS_STORAGE_KEY, JSON.stringify(kept));
    } else {
      storage()?.removeItem(CHATS_STORAGE_KEY);
    }
  } catch {
    // empty
  }

  changed();
};

export const dropKeptChat = (): void => {
  try {
    storage()?.removeItem(CHATS_STORAGE_KEY);
  } catch {
    // empty
  }

  changed();
};

export const forgetChats = (): void => {
  dropKeptChat();
  window.dispatchEvent(new Event(CHATS_FORGOTTEN_EVENT));
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const nothingKept = (): boolean => false;

export const useChatKept = (): boolean =>
  useSyncExternalStore(subscribe, isChatKept, nothingKept);
