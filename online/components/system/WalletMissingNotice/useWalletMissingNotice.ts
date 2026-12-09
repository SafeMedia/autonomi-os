import { useEffect } from "react";
import { showNotice } from "components/system/Notices/functions";
import { AUTONOMI_ICON } from "utils/constants";
import { metaMaskAppLink, WALLET_MISSING_EVENT } from "utils/wallet";


export const WALLET_MISSING_NOTICE_ID = "wallet:missing";
export const WALLET_MISSING_TITLE = "No wallet in this browser";
export const WALLET_MISSING_TEXT =
  "MetaMask's app has a browser of its own, with your wallet in it: Open in MetaMask opens this page there. Files you added to the OS in this browser stay in this one.";
export const OPEN_IN_METAMASK_LABEL = "Open in MetaMask";

const useWalletMissingNotice = (): void => {
  useEffect(() => {
    const onMissing = (): void => {
      showNotice({
        action: {
          label: OPEN_IN_METAMASK_LABEL,
          onClick: () =>
            window.location.assign(metaMaskAppLink(window.location)),
        },
        icon: AUTONOMI_ICON,
        id: WALLET_MISSING_NOTICE_ID,
        text: WALLET_MISSING_TEXT,
        title: WALLET_MISSING_TITLE,
      });
    };

    window.addEventListener(WALLET_MISSING_EVENT, onMissing);

    return () => window.removeEventListener(WALLET_MISSING_EVENT, onMissing);
  }, []);
};

export default useWalletMissingNotice;
