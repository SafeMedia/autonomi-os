import { isTouchDevice } from "utils/apps/largeUploads";

type EthereumListener = (...args: unknown[]) => void;

export type EthereumProvider = {
  on?: (event: string, listener: EthereumListener) => void;
  removeListener?: (event: string, listener: EthereumListener) => void;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

type ProviderDetail = {
  info: { rdns: string };
  provider: EthereumProvider;
};

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }

  interface WindowEventMap {
    "eip6963:announceProvider": CustomEvent<ProviderDetail>;
  }
}

export const CURRENT_USER_KEY = "autonomi-current-user";
export const AUTH_CHANGE_EVENT = "autonomi-auth-change";
export const WALLET_MISSING_EVENT = "autonomi-wallet-missing";
export const NO_WALLET_TEXT =
  "MetaMask was not detected. Install the MetaMask extension, then reload this page.";
export const NO_WALLET_ON_PHONE_TEXT =
  "This browser has no wallet. On a phone or tablet, open the OS in your wallet app's own browser (MetaMask's, for one), then try again.";

export type ConnectReason = "connect" | "payment";

let tellingReason: ConnectReason = "connect";

export const connectionReason = (): ConnectReason => tellingReason;

export const metaMaskAppLink = ({
  hash,
  host,
  pathname,
  search,
}: Pick<Location, "hash" | "host" | "pathname" | "search">): string =>
  `https://metamask.app.link/dapp/${host}${pathname}${search}${hash}`;

const METAMASK_RDNS = "io.metamask";
const USER_REJECTED_CODE = 4001;
const REQUEST_PENDING_CODE = -32_002;
const ADDRESS_PREFIX_LENGTH = 6;
const ADDRESS_SUFFIX_LENGTH = 4;

export const getWalletProvider = (): EthereumProvider | undefined => {
  let metaMask: EthereumProvider | undefined;
  const onAnnounce = ({ detail }: CustomEvent<ProviderDetail>): void => {
    if (detail.info.rdns === METAMASK_RDNS) metaMask = detail.provider;
  };

  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  window.removeEventListener("eip6963:announceProvider", onAnnounce);

  return metaMask ?? window.ethereum;
};

const firstAccount = (accounts: unknown): string =>
  Array.isArray(accounts) && typeof accounts[0] === "string" ? accounts[0] : "";

const setCurrentUser = (address: string): void => {
  if (address) {
    localStorage.setItem(CURRENT_USER_KEY, address);
  } else {
    localStorage.removeItem(CURRENT_USER_KEY);
  }

  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
};

const errorCode = (error: unknown): number | undefined =>
  typeof error === "object" && error !== null && "code" in error
    ? Number(error.code)
    : undefined;

export const getCurrentUser = (): string =>
  localStorage.getItem(CURRENT_USER_KEY) ?? "";

export const shortenAddress = (address: string): string =>
  address.length > ADDRESS_PREFIX_LENGTH + ADDRESS_SUFFIX_LENGTH
    ? `${address.slice(0, ADDRESS_PREFIX_LENGTH)}…${address.slice(-ADDRESS_SUFFIX_LENGTH)}`
    : address;

export const connectWallet = async (
  reason: ConnectReason = "connect"
): Promise<string> => {
  const provider = getWalletProvider();

  if (!provider) {
    if (isTouchDevice()) {
      window.dispatchEvent(new Event(WALLET_MISSING_EVENT));
      throw new Error(NO_WALLET_ON_PHONE_TEXT);
    }

    throw new Error(NO_WALLET_TEXT);
  }

  let accounts: unknown;

  try {
    accounts = await provider.request({ method: "eth_requestAccounts" });
  } catch (error) {
    const code = errorCode(error);

    if (code === USER_REJECTED_CODE) {
      throw new Error("The connection request was rejected.", { cause: error });
    }

    if (code === REQUEST_PENDING_CODE) {
      throw new Error(
        "A connection request is already pending. Open MetaMask to continue.",
        { cause: error }
      );
    }

    throw new Error("Could not connect to the wallet.", { cause: error });
  }

  const address = firstAccount(accounts);

  if (!address) throw new Error("The wallet did not return an account.");

  tellingReason = reason;
  try {
    setCurrentUser(address);
  } finally {
    tellingReason = "connect";
  }

  return address;
};

export const disconnectWallet = async (): Promise<void> => {
  setCurrentUser("");

  try {
    await getWalletProvider()?.request({
      method: "wallet_revokePermissions",
      params: [{ eth_accounts: {} }],
    });
  } catch {
    // empty
  }
};

const syncAccounts = (accounts: unknown): void => {
  const currentUser = getCurrentUser();
  const address = firstAccount(accounts);

  if (currentUser && currentUser.toLowerCase() !== address.toLowerCase()) {
    setCurrentUser(address);
  }
};

export const watchWallet = (): (() => void) => {
  const provider = getWalletProvider();

  if (!provider) {
    syncAccounts([]);

    return () => {
      // empty
    };
  }

  provider
    .request({ method: "eth_accounts" })
    .then(syncAccounts)
    .catch(() => {
      // empty
    });
  provider.on?.("accountsChanged", syncAccounts);

  return () => provider.removeListener?.("accountsChanged", syncAccounts);
};
