
export const SETTINGS_SECTIONS = [
  "Autonomi",
  "Ant",
  "Network",
  "Storage",
  "About",
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

let asked: SettingsSection | undefined;
const listeners = new Set<() => void>();

export const askForSettingsSection = (section: SettingsSection): void => {
  asked = section;
  listeners.forEach((listener) => listener());
};

export const takeAskedSettingsSection = (): SettingsSection | undefined => {
  const section = asked;

  asked = undefined;

  return section;
};

export const subscribeAskedSettingsSection = (
  listener: () => void
): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};
