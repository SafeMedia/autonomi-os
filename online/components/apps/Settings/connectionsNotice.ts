import { openSettingsAt } from "components/apps/Settings/settingsOpener";
import { showNotice } from "components/system/Notices/functions";
import {
  AUTONOMI_OFF_TEXT,
  connectionKindOf,
  INTERNET_OFF_TEXT,
  internetAllowed,
} from "utils/connections";


export const CONNECTIONS_NOTICE_ICON = "/System/Icons/settings.webp";
export const OPEN_SETTINGS_LABEL = "Open Settings";

export const sayConnectionsOff = (
  what: string,
  kind: "autonomi" | "web" = "web"
): void => {
  showNotice({
    action: {
      label: OPEN_SETTINGS_LABEL,
      onClick: () => openSettingsAt("Network"),
    },
    icon: CONNECTIONS_NOTICE_ICON,
    id: `connections-off:${kind}:${what}`,
    text: kind === "web" ? INTERNET_OFF_TEXT : AUTONOMI_OFF_TEXT,
    title: what,
  });
};

export const openInBrowserTab = (
  url: string,
  what: string,
  features = "noopener,noreferrer"
): void => {
  if (
    /^https?:/i.test(url) &&
    connectionKindOf(url) === "web" &&
    !internetAllowed()
  ) {
    sayConnectionsOff(what);
    return;
  }

  window.open(url, "_blank", features);
};
