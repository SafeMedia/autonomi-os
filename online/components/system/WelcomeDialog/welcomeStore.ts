import { isLinkVisit } from "utils/apps/shareLinks";


export const WELCOME_DIALOG_KEY = "autonomi-os-welcome-shown";

const listeners = new Set<() => void>();

export const subscribeWelcome = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const welcomeAnswered = (): boolean => {
  try {
    return Boolean(localStorage.getItem(WELCOME_DIALOG_KEY));
  } catch {
    return false;
  }
};

export const welcomeAtStart = (search: string): boolean =>
  !welcomeAnswered() && !isLinkVisit(search);

export const noteWelcomeAnswered = (): void => {
  try {
    localStorage.setItem(WELCOME_DIALOG_KEY, "true");
  } catch {
    // empty
  }
};

export const showWelcomeNow = (): void =>
  listeners.forEach((listener) => listener());

export const showWelcomeAgain = (): void => {
  try {
    localStorage.removeItem(WELCOME_DIALOG_KEY);
  } catch {
    // empty
  }
  showWelcomeNow();
};
