import { basename, dirname } from "path";
import { useEffect, useRef } from "react";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import { HOME } from "utils/constants";


export const MESSENGER_CLEANUP_KEY = "autonomi-os-messenger-removed";
export const MESSENGER_KEYS = ["nostr_private_key", "nostr_public_key"];
export const SEEN_EVENTS_PATH = `${HOME}/seenEvents.json`;

const isDone = (): boolean => {
  try {
    return localStorage.getItem(MESSENGER_CLEANUP_KEY) === "true";
  } catch {
    return true;
  }
};

const removeKeys = (): boolean => {
  try {
    MESSENGER_KEYS.forEach((key) => localStorage.removeItem(key));

    return true;
  } catch {
    return false;
  }
};

const useMessengerCleanup = (): void => {
  const { deletePath, exists, updateFolder } = useFileSystemActions();
  const rootFs = useRootFs();
  const startedRef = useRef(false);

  useEffect(() => {
    if (isDone() || !removeKeys() || !rootFs || startedRef.current) return;

    startedRef.current = true;

    const cleanUp = async (): Promise<void> => {
      const hadFile = await exists(SEEN_EVENTS_PATH);

      if (hadFile && !(await deletePath(SEEN_EVENTS_PATH))) return;

      localStorage.setItem(MESSENGER_CLEANUP_KEY, "true");

      if (hadFile) {
        await updateFolder(
          dirname(SEEN_EVENTS_PATH),
          undefined,
          basename(SEEN_EVENTS_PATH)
        );
      }
    };

    cleanUp().catch(() => {
      // empty
    });
  }, [deletePath, exists, rootFs, updateFolder]);
};

export default useMessengerCleanup;
