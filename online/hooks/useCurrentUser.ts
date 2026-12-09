import { useSyncExternalStore } from "react";
import { AUTH_CHANGE_EVENT, getCurrentUser } from "utils/wallet";

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(AUTH_CHANGE_EVENT, onChange);

  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(AUTH_CHANGE_EVENT, onChange);
  };
};

const getServerSnapshot = (): string => "";

export const useCurrentUser = (): string =>
  useSyncExternalStore(subscribe, getCurrentUser, getServerSnapshot);
