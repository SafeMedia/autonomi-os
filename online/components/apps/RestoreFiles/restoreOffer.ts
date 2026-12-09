import { endNotice, showNotice } from "components/system/Notices/functions";
import { subscribeSync, syncSnapshot } from "utils/apps/fileSync";
import { findBackedUpList, READING_TEXT } from "utils/apps/restoreList";
import { ICON_PATH } from "utils/constants";
import {
  AUTH_CHANGE_EVENT,
  connectionReason,
  getCurrentUser,
} from "utils/wallet";


const RESTORE_OFFERED_KEY = "autonomi-os-list-restore-offered";
export const OFFER_TITLE = "Restore your OS snapshot?";
export const OFFER_TEXT =
  "If you saved an OS snapshot with this wallet, the OS can bring its files back where they were. Your wallet asks you to sign a message; it costs nothing.";
export const RESTORE_LABEL = "Restore";
const NOT_NOW_LABEL = "Not now";

export const OFFER_NOTICE_ID = "list-restore:offer";
export const LOOKING_NOTICE_ID = "list-restore:looking";
const ICON = `${ICON_PATH}/autonomi.webp`;

export type RestoreFilesOpener = () => void;

const offered = (): string[] => {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(RESTORE_OFFERED_KEY) ?? "[]"
    );

    return Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string")
      : [];
  } catch {
    return [];
  }
};

const noteOffered = (wallet: string): void => {
  try {
    localStorage.setItem(
      RESTORE_OFFERED_KEY,
      JSON.stringify([...new Set([...offered(), wallet])])
    );
  } catch {
    // empty
  }
};

const restoreNow = (openWindow: RestoreFilesOpener): void => {
  endNotice(LOOKING_NOTICE_ID, "replaced");
  showNotice({
    icon: ICON,
    id: LOOKING_NOTICE_ID,
    persistent: true,
    title: READING_TEXT,
  });
  findBackedUpList().then((end) => {
    endNotice(LOOKING_NOTICE_ID, "replaced");

    if (end.status === "found") {
      openWindow();
    } else {
      showNotice({ icon: ICON, id: LOOKING_NOTICE_ID, title: end.text });
    }
  });
};

const offerOnceRead = (
  wallet: string,
  openWindow: RestoreFilesOpener,
  offerInstead?: () => void
): (() => void) => {
  const offer = (): void => {
    if (
      syncSnapshot().records.size > 0 ||
      getCurrentUser().toLowerCase() !== wallet ||
      offered().includes(wallet)
    ) {
      return;
    }

    noteOffered(wallet);
    if (offerInstead) {
      offerInstead();
      return;
    }
    showNotice({
      action: { label: RESTORE_LABEL, onClick: () => restoreNow(openWindow) },
      icon: ICON,
      id: OFFER_NOTICE_ID,
      persistent: true,
      secondAction: {
        label: NOT_NOW_LABEL,
        onClick: () => {
          // empty
        },
      },
      text: OFFER_TEXT,
      title: OFFER_TITLE,
    });
  };

  if (syncSnapshot().loaded) {
    offer();

    return () => {
      // empty
    };
  }

  const unsubscribe = subscribeSync(() => {
    if (!syncSnapshot().loaded) return;

    unsubscribe();
    offer();
  });

  return unsubscribe;
};

export const startOfferingRestore = (
  openWindow: RestoreFilesOpener,
  offerInstead?: () => void
): (() => void) => {
  let connected = getCurrentUser().toLowerCase();
  let waiting: (() => void) | undefined;
  const onChange = (): void => {
    const now = getCurrentUser().toLowerCase();
    const before = connected;

    connected = now;

    if (now && now !== before) {
      waiting?.();
      waiting = offerOnceRead(
        now,
        openWindow,
        connectionReason() === "payment" ? undefined : offerInstead
      );
    }
  };

  window.addEventListener(AUTH_CHANGE_EVENT, onChange);

  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, onChange);
    waiting?.();
  };
};
