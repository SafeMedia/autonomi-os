import { type AntCore, isAntCoreError, loadAntCore } from "utils/apps/antCore";
import {
  AUTH_CHANGE_EVENT,
  type EthereumProvider,
  getCurrentUser,
  getWalletProvider,
} from "utils/wallet";
import { isWalletRejection } from "utils/walletPayment";


export const LIST_KEY_MESSAGE =
  "Autonomi OS\n\nSign to unlock your OS snapshot key. This costs nothing and sends nothing. Only sign this message inside Autonomi OS.";
export const POINTER_OWNER_DOMAIN = "autonomi-os/pointer-owner/v1";
export const LIST_KEY_SALT = "autonomi-os/list-key/v1";
export const LIST_KEY_WALLETS_KEY = "autonomi-os-list-key-wallets-v2";

export const NOT_CONNECTED_TEXT =
  "Connect a wallet first: the OS snapshot's key is made from it.";
export const NO_WALLET_TEXT =
  "No wallet was found in this browser, so the OS snapshot's key was not made.";
export const SIGN_REFUSED_TEXT =
  "The wallet did not sign, so the OS snapshot's key was not made.";
export const SIGN_FAILED_TEXT =
  "The wallet could not sign the message, so the OS snapshot's key was not made.";
export const BAD_SIGNATURE_TEXT =
  "The wallet's signature is not one the OS can use, so the OS snapshot's key was not made.";
export const OTHER_ACCOUNT_TEXT =
  "The wallet signed with another account than the one connected, so the OS snapshot's key was not made. Check which account the wallet uses.";
export const UNSTABLE_SIGNATURE_TEXT =
  "This wallet signs the same message differently each time, so it cannot keep the OS snapshot's key: a snapshot saved with it could never be found again. Use a wallet that gives the same signature each time.";
export const CHANGED_SIGNATURE_TEXT =
  "This wallet now signs the message differently from before, so it would not find the OS snapshot saved with it. Sign with the wallet you used before.";
export const ACCOUNT_CHANGED_TEXT =
  "The wallet's account changed while the key was being made, so it was not kept.";
export const NO_WEB_CRYPTO_TEXT =
  "This browser cannot make the OS snapshot's key here (it has no Web Crypto).";
export const SIGN_TEXT = "Sign the message in your wallet…";
export const SIGN_AGAIN_TEXT =
  "Sign it once more: the OS checks that your wallet gives the same signature each time…";

export const LIST_KEY_ERROR_NAME = "ListKeyError";

export type ListKeys = {
  readonly listKey: CryptoKey;
  readonly ownerSeed: Uint8Array;
  readonly pointerAddress: string;
  readonly wallet: string;
};

export type ListKeyOptions = {
  onStatus?: (text: string) => void;
};

const SIGNATURE_PATTERN = /^(?:0x)?([\da-f]{130})$/i;
const ADDRESS_PATTERN = /^[\da-f]{64}$/;
const WALLET_PATTERN = /^0x[\da-f]{40}$/;
const CURVE_ORDER =
  0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const HALF_ORDER = CURVE_ORDER / 2n;
const SIGNATURE_LENGTH = 65;
const SCALAR_LENGTH = 32;
const V_OFFSET = 27;

const listKeyError = (text: string, cause?: unknown): Error =>
  Object.assign(new Error(text, cause === undefined ? undefined : { cause }), {
    name: LIST_KEY_ERROR_NAME,
  });

export const isListKeyError = (error: unknown): error is Error =>
  error instanceof Error && error.name === LIST_KEY_ERROR_NAME;

const utf8 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Buffer.from(text, "utf8"));

const toHex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");

const MESSAGE_HEX = `0x${toHex(utf8(LIST_KEY_MESSAGE))}`;

const bigEndian = (value: bigint, length: number): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(
    Buffer.from(value.toString(16).padStart(length * 2, "0"), "hex")
  );

const canonicalSignature = (value: unknown): Uint8Array<ArrayBuffer> => {
  const hex =
    typeof value === "string"
      ? SIGNATURE_PATTERN.exec(value.trim())?.[1]
      : undefined;

  if (!hex) throw listKeyError(BAD_SIGNATURE_TEXT);

  const bytes = Uint8Array.from(Buffer.from(hex, "hex"));
  const v = bytes[SIGNATURE_LENGTH - 1];
  const parity = v >= V_OFFSET ? v - V_OFFSET : v;
  const r = BigInt(`0x${hex.slice(0, SCALAR_LENGTH * 2)}`);
  const s = BigInt(`0x${hex.slice(SCALAR_LENGTH * 2, SCALAR_LENGTH * 4)}`);

  if (
    parity > 1 ||
    r === 0n ||
    r >= CURVE_ORDER ||
    s === 0n ||
    s >= CURVE_ORDER
  ) {
    throw listKeyError(BAD_SIGNATURE_TEXT);
  }

  const high = s > HALF_ORDER;

  bytes.set(
    bigEndian(high ? CURVE_ORDER - s : s, SCALAR_LENGTH),
    SCALAR_LENGTH
  );
  bytes[SIGNATURE_LENGTH - 1] = V_OFFSET + (high ? 1 - parity : parity);

  return bytes;
};

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

const sign = async (
  provider: EthereumProvider,
  address: string
): Promise<Uint8Array<ArrayBuffer>> => {
  let signature: unknown;

  try {
    signature = await provider.request({
      method: "personal_sign",
      params: [MESSAGE_HEX, address],
    });
  } catch (error) {
    throw listKeyError(
      isWalletRejection(error) ? SIGN_REFUSED_TEXT : SIGN_FAILED_TEXT,
      error
    );
  }

  return canonicalSignature(signature);
};

const signerOf = async (signature: Uint8Array): Promise<string> => {
  const { verifyMessage } = await import("ethers");

  try {
    return verifyMessage(
      LIST_KEY_MESSAGE,
      `0x${toHex(signature)}`
    ).toLowerCase();
  } catch {
    throw listKeyError(BAD_SIGNATURE_TEXT);
  }
};

const knownWallets = (): Record<string, string> => {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(LIST_KEY_WALLETS_KEY) ?? "{}"
    );

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, string] =>
          WALLET_PATTERN.test(entry[0]) &&
          typeof entry[1] === "string" &&
          ADDRESS_PATTERN.test(entry[1])
      )
    );
  } catch {
    return {};
  }
};

const noteWallet = (wallet: string, pointerAddress: string): void => {
  try {
    localStorage.setItem(
      LIST_KEY_WALLETS_KEY,
      JSON.stringify({ ...knownWallets(), [wallet]: pointerAddress })
    );
  } catch {
    // empty
  }
};

const keysFrom = async (
  signature: Uint8Array<ArrayBuffer>,
  wallet: string,
  pointerAddressOf: (ownerSeed: Uint8Array) => string
): Promise<ListKeys> => {
  const subtle =
    typeof crypto === "object" && crypto ? crypto.subtle : undefined;

  if (!subtle) throw listKeyError(NO_WEB_CRYPTO_TEXT);

  const domain = utf8(POINTER_OWNER_DOMAIN);
  const seeded = new Uint8Array(domain.length + signature.length);

  seeded.set(domain);
  seeded.set(signature, domain.length);

  const ownerSeed = new Uint8Array(await subtle.digest("SHA-256", seeded));

  seeded.fill(0);

  const material = await subtle.importKey("raw", signature, "HKDF", false, [
    "deriveKey",
  ]);
  const listKey = await subtle.deriveKey(
    {
      hash: "SHA-256",
      info: utf8(wallet),
      name: "HKDF",
      salt: utf8(LIST_KEY_SALT),
    },
    material,
    { length: 256, name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
  const pointerAddress = pointerAddressOf(ownerSeed).toLowerCase();

  if (!ADDRESS_PATTERN.test(pointerAddress)) {
    ownerSeed.fill(0);
    throw listKeyError(BAD_SIGNATURE_TEXT);
  }

  return Object.freeze({ listKey, ownerSeed, pointerAddress, wallet });
};

const makeKeys = async (
  address: string,
  wallet: string,
  { onStatus }: ListKeyOptions
): Promise<ListKeys> => {
  const provider = getWalletProvider();

  if (!provider) throw listKeyError(NO_WALLET_TEXT);

  let core: AntCore;

  try {
    core = await loadAntCore();
  } catch (error) {
    throw isAntCoreError(error) ? listKeyError(error.message, error) : error;
  }

  const known = knownWallets()[wallet];

  onStatus?.(SIGN_TEXT);

  const signature = await sign(provider, address);

  try {
    if ((await signerOf(signature)) !== wallet) {
      throw listKeyError(OTHER_ACCOUNT_TEXT);
    }

    if (!known) {
      onStatus?.(SIGN_AGAIN_TEXT);

      const again = await sign(provider, address);
      const same = sameBytes(again, signature);

      again.fill(0);
      if (!same) throw listKeyError(UNSTABLE_SIGNATURE_TEXT);
    }

    const keys = await keysFrom(signature, wallet, (ownerSeed) =>
      core.glue.pointerAddress(ownerSeed)
    );

    if (known && keys.pointerAddress !== known) {
      keys.ownerSeed.fill(0);
      throw listKeyError(CHANGED_SIGNATURE_TEXT);
    }

    if (!known) noteWallet(wallet, keys.pointerAddress);

    return keys;
  } finally {
    signature.fill(0);
  }
};

let held: ListKeys | undefined;
let making: { promise: Promise<ListKeys>; wallet: string } | undefined;
let watching = false;

export const clearListKeys = (): void => {
  held?.ownerSeed.fill(0);
  held = undefined;
};

const onAccountChange = (): void => {
  if (held && held.wallet !== getCurrentUser().toLowerCase()) clearListKeys();
};

const watchAccount = (): void => {
  if (watching || typeof window === "undefined") return;

  watching = true;
  window.addEventListener(AUTH_CHANGE_EVENT, onAccountChange);
  window.addEventListener("storage", onAccountChange);
};

export const heldListKeys = (): ListKeys | undefined =>
  held && held.wallet === getCurrentUser().toLowerCase() ? held : undefined;

export const deriveListKeys = (
  options: ListKeyOptions = {}
): Promise<ListKeys> => {
  const address = getCurrentUser();
  const wallet = address.toLowerCase();

  if (!wallet) return Promise.reject(listKeyError(NOT_CONNECTED_TEXT));
  if (held?.wallet === wallet) return Promise.resolve(held);
  if (making?.wallet === wallet) return making.promise;

  watchAccount();

  const promise = makeKeys(address, wallet, options)
    .then((keys) => {
      if (getCurrentUser().toLowerCase() !== wallet) {
        keys.ownerSeed.fill(0);
        throw listKeyError(ACCOUNT_CHANGED_TEXT);
      }

      clearListKeys();
      held = keys;

      return keys;
    })
    .finally(() => {
      if (making?.promise === promise) making = undefined;
    });

  making = { promise, wallet };

  return promise;
};

export const resetListKeys = (): void => {
  clearListKeys();
  making = undefined;

  if (watching && typeof window !== "undefined") {
    window.removeEventListener(AUTH_CHANGE_EVENT, onAccountChange);
    window.removeEventListener("storage", onAccountChange);
  }

  watching = false;
};
