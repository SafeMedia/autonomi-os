import { type SettingsSection } from "components/apps/Settings/sections";


type SettingsOpener = (section?: SettingsSection) => void;

let registeredOpener: SettingsOpener | undefined;

export const registerSettingsOpener = (
  opener: SettingsOpener
): (() => void) => {
  registeredOpener = opener;

  return () => {
    if (registeredOpener === opener) registeredOpener = undefined;
  };
};

export const openSettingsAt = (section: SettingsSection): void => {
  registeredOpener?.(section);
};
