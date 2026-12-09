import { act } from "react";
import { createRoot } from "react-dom/client";
import { endNotice, getNotices } from "components/system/Notices/functions";
import useWalletMissingNotice, {
  OPEN_IN_METAMASK_LABEL,
  WALLET_MISSING_NOTICE_ID,
  WALLET_MISSING_TITLE,
} from "components/system/WalletMissingNotice/useWalletMissingNotice";
import {
  AUTH_CHANGE_EVENT,
  connectionReason,
  connectWallet,
  CURRENT_USER_KEY,
  metaMaskAppLink,
  NO_WALLET_ON_PHONE_TEXT,
  NO_WALLET_TEXT,
  WALLET_MISSING_EVENT,
} from "utils/wallet";


const WALLET = `0x${"ab".repeat(20)}`;

const phone = (touch: boolean): void => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: touch }),
  });
};

describe("connecting the wallet", () => {
  afterEach(() => {
    delete window.ethereum;
    localStorage.removeItem(CURRENT_USER_KEY);
    phone(false);
  });

  it("says to install the extension in a desktop browser without a wallet, and tells the desktop nothing", async () => {
    const told = jest.fn();

    window.addEventListener(WALLET_MISSING_EVENT, told);
    await expect(connectWallet()).rejects.toThrow(NO_WALLET_TEXT);
    window.removeEventListener(WALLET_MISSING_EVENT, told);

    expect(told).not.toHaveBeenCalled();
  });

  it("says to open the OS in the wallet app's browser on a phone or tablet, and tells the desktop, whose link opens this page in MetaMask", async () => {
    const told = jest.fn();

    phone(true);
    window.addEventListener(WALLET_MISSING_EVENT, told);
    await expect(connectWallet()).rejects.toThrow(NO_WALLET_ON_PHONE_TEXT);
    window.removeEventListener(WALLET_MISSING_EVENT, told);

    expect(told).toHaveBeenCalledTimes(1);
    expect(
      metaMaskAppLink({
        hash: "",
        host: "safemedia.com",
        pathname: "/autonomi-os/",
        search: "?app=upload",
      })
    ).toBe(
      "https://metamask.app.link/dapp/safemedia.com/autonomi-os/?app=upload"
    );
  });

  it("tells the listeners of a connection why it was made, on the way to a payment or not, and nothing after", async () => {
    const reasons: string[] = [];
    const listener = (): void => {
      reasons.push(connectionReason());
    };

    window.ethereum = {
      request: ({ method }) =>
        Promise.resolve(method === "eth_requestAccounts" ? [WALLET] : []),
    };
    window.addEventListener(AUTH_CHANGE_EVENT, listener);
    await connectWallet("payment");
    await connectWallet();
    window.removeEventListener(AUTH_CHANGE_EVENT, listener);

    expect([
      reasons,
      connectionReason(),
      localStorage.getItem(CURRENT_USER_KEY),
    ]).toStrictEqual([["payment", "connect"], "connect", WALLET]);
  });
});

const Host = (): null => {
  useWalletMissingNotice();

  // eslint-disable-next-line unicorn/no-null
  return null;
};

describe("the notice a phone without a wallet gets", () => {
  it("offers Open in MetaMask while the desktop is there, and nothing once it has gone", () => {
    const container = document.createElement("div");
    const root = createRoot(container);

    document.body.append(container);
    act(() => root.render(<Host />));
    act(() => {
      window.dispatchEvent(new Event(WALLET_MISSING_EVENT));
    });

    const notice = getNotices().find(
      ({ id }) => id === WALLET_MISSING_NOTICE_ID
    );

    expect([notice?.title, notice?.action?.label]).toStrictEqual([
      WALLET_MISSING_TITLE,
      OPEN_IN_METAMASK_LABEL,
    ]);

    endNotice(WALLET_MISSING_NOTICE_ID, "closed");
    act(() => root.unmount());
    container.remove();
    act(() => {
      window.dispatchEvent(new Event(WALLET_MISSING_EVENT));
    });

    expect(getNotices().some(({ id }) => id === WALLET_MISSING_NOTICE_ID)).toBe(
      false
    );
  });
});
