import { webcrypto } from "crypto";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import type * as AntCoreModule from "utils/apps/antCore";
import { ANT_CORE_ERROR_NAME } from "utils/apps/antCore";
import {
  ACCOUNT_CHANGED_TEXT,
  BAD_SIGNATURE_TEXT,
  CHANGED_SIGNATURE_TEXT,
  clearListKeys,
  deriveListKeys,
  heldListKeys,
  LIST_KEY_MESSAGE,
  LIST_KEY_SALT,
  LIST_KEY_WALLETS_KEY,
  type ListKeys,
  NO_WALLET_TEXT,
  NOT_CONNECTED_TEXT,
  OTHER_ACCOUNT_TEXT,
  POINTER_OWNER_DOMAIN,
  resetListKeys,
  SIGN_AGAIN_TEXT,
  SIGN_FAILED_TEXT,
  SIGN_REFUSED_TEXT,
  SIGN_TEXT,
  UNSTABLE_SIGNATURE_TEXT,
} from "utils/apps/listKey";
import { AUTH_CHANGE_EVENT, CURRENT_USER_KEY } from "utils/wallet";


const WALLET = "0xAbCdEf0123456789aBcDeF0123456789abCDef01";
const WALLET_LOWER = WALLET.toLowerCase();
const OTHER_WALLET = `0x${"9".repeat(40)}`;
const R = "11".repeat(32);
const S = "22".repeat(32);
const SIGNATURE = `0x${R}${S}1b`;
const ORDER =
  0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const PROBE = Uint8Array.from(Buffer.from("probe"));
const IV = new Uint8Array(12);

const mockRequest = jest.fn();
const mockVerifyMessage = jest.fn();
const mockPointerAddress = jest.fn((seed: Uint8Array) =>
  bytesToHex(sha256(seed))
);
const mockLoadAntCore = jest.fn(() =>
  Promise.resolve({ glue: { pointerAddress: mockPointerAddress }, sdk: {} })
);

jest.mock<Partial<typeof AntCoreModule>>("utils/apps/antCore", () => ({
  ...jest.requireActual<typeof AntCoreModule>("utils/apps/antCore"),
  loadAntCore: (() =>
    mockLoadAntCore()) as unknown as typeof AntCoreModule.loadAntCore,
}));
jest.mock(
  "ethers",
  () => ({
    verifyMessage: (message: string, signature: string) =>
      mockVerifyMessage(message, signature) as string,
  }),
  { virtual: true }
);

const utf8 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Buffer.from(text));

const hexBytes = (hex: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Buffer.from(hex.replace(/^0x/, ""), "hex"));

const concat = (a: Uint8Array, b: Uint8Array): Uint8Array =>
  Uint8Array.from([...a, ...b]);

const expectedSeed = (signature = SIGNATURE): Uint8Array =>
  sha256(concat(utf8(POINTER_OWNER_DOMAIN), hexBytes(signature)));

const expectedKeyBytes = (signature = SIGNATURE): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(
    hkdf(
      sha256,
      hexBytes(signature),
      utf8(LIST_KEY_SALT),
      utf8(WALLET_LOWER),
      32
    )
  );

const sealProbe = async (key: CryptoKey): Promise<string> =>
  Buffer.from(
    await webcrypto.subtle.encrypt(
      { iv: IV, name: "AES-GCM" },
      key as webcrypto.CryptoKey,
      PROBE
    )
  ).toString("hex");

const sealWithBytes = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
  sealProbe(
    (await webcrypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
    ])) as unknown as CryptoKey
  );

const signWith = (...signatures: (Error | string)[]): void => {
  const answers = [...signatures];

  mockRequest.mockImplementation(({ method }: { method: string }) => {
    if (method !== "personal_sign") {
      return Promise.reject(new Error(`Not asked for: ${method}`));
    }

    const answer = answers.length > 1 ? answers.shift() : answers[0];

    return answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve(answer);
  });
};

const signRequests = (): unknown[][] =>
  mockRequest.mock.calls
    .map(([request]) => request as { method: string; params?: unknown[] })
    .filter(({ method }) => method === "personal_sign")
    .map(({ params }) => params ?? []);

const connect = (address: string): void => {
  if (address) localStorage.setItem(CURRENT_USER_KEY, address);
  else localStorage.removeItem(CURRENT_USER_KEY);
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
};

const failureOf = async (making: Promise<unknown>): Promise<Error> => {
  try {
    await making;
  } catch (error) {
    return error as Error;
  }

  throw new Error("It did not fail");
};

const highS = (signature: string): string => {
  const hex = signature.replace(/^0x/, "");
  const s = BigInt(`0x${hex.slice(64, 128)}`);
  const v = Number.parseInt(hex.slice(128), 16);

  return `0x${hex.slice(0, 64)}${(ORDER - s).toString(16).padStart(64, "0")}${(v === 27 ? 28 : 27).toString(16)}`;
};

describe("the file list's keys", () => {
  const subtleDescriptor = Object.getOwnPropertyDescriptor(
    globalThis.crypto,
    "subtle"
  );

  beforeAll(() => {
    Object.defineProperty(globalThis.crypto, "subtle", {
      configurable: true,
      value: webcrypto.subtle,
    });
  });

  beforeEach(() => {
    resetListKeys();
    localStorage.clear();
    sessionStorage.clear();
    mockRequest.mockReset();
    mockVerifyMessage.mockReset();
    mockVerifyMessage.mockReturnValue(WALLET);
    mockPointerAddress.mockClear();
    mockLoadAntCore.mockClear();
    window.ethereum = { request: mockRequest };
    signWith(SIGNATURE);
    connect(WALLET);
  });

  afterEach(() => {
    delete window.ethereum;
  });

  afterAll(() => {
    if (subtleDescriptor) {
      Object.defineProperty(globalThis.crypto, "subtle", subtleDescriptor);
    } else {
      delete (globalThis.crypto as { subtle?: unknown }).subtle;
    }
  });

  describe("what the wallet is asked", () => {
    it("is the fixed message, signed as the connected account", async () => {
      await deriveListKeys();

      const [[message, address]] = signRequests();

      expect(LIST_KEY_MESSAGE).toBe(
        "Autonomi OS\n\nSign to unlock your OS snapshot key. This costs nothing and sends nothing. Only sign this message inside Autonomi OS."
      );
      expect(Buffer.from(hexBytes(String(message))).toString("utf8")).toBe(
        LIST_KEY_MESSAGE
      );
      expect(message).toMatch(/^0x[\da-f]+$/);
      expect(address).toBe(WALLET);
    });

    it("checks the signature is the connected account's", async () => {
      await deriveListKeys();

      expect(mockVerifyMessage).toHaveBeenCalledWith(
        LIST_KEY_MESSAGE,
        SIGNATURE
      );
    });
  });

  describe("the derivation", () => {
    it("makes the owner seed as SHA-256 of the domain and the signature", async () => {
      const { ownerSeed } = await deriveListKeys();

      expect(POINTER_OWNER_DOMAIN).toBe("autonomi-os/pointer-owner/v1");
      expect(ownerSeed).toHaveLength(32);
      expect(bytesToHex(ownerSeed)).toBe(bytesToHex(expectedSeed()));
    });

    it("makes the list key with HKDF-SHA-256 of the signature, the salt and the wallet in lower case", async () => {
      const { listKey } = await deriveListKeys();

      expect(LIST_KEY_SALT).toBe("autonomi-os/list-key/v1");
      await expect(sealProbe(listKey)).resolves.toBe(
        await sealWithBytes(expectedKeyBytes())
      );
    });

    it("keeps the list key in Web Crypto: AES-256-GCM, not extractable", async () => {
      const { listKey } = await deriveListKeys();

      expect(listKey.extractable).toBe(false);
      expect(listKey.algorithm).toStrictEqual({ length: 256, name: "AES-GCM" });
      expect([...listKey.usages].sort()).toStrictEqual(["decrypt", "encrypt"]);
    });

    it("takes the pointer's address from the SDK's glue, for the seed", async () => {
      const { pointerAddress } = await deriveListKeys();

      expect(mockPointerAddress).toHaveBeenCalledTimes(1);
      expect(bytesToHex(mockPointerAddress.mock.calls[0][0])).toBe(
        bytesToHex(expectedSeed())
      );
      expect(pointerAddress).toBe(bytesToHex(sha256(expectedSeed())));
    });

    it("is the same for every session of the same wallet", async () => {
      const first = await deriveListKeys();
      const seed = bytesToHex(first.ownerSeed);
      const sealed = await sealProbe(first.listKey);

      clearListKeys();

      const second = await deriveListKeys();

      expect(second).not.toBe(first);
      expect(bytesToHex(second.ownerSeed)).toBe(seed);
      await expect(sealProbe(second.listKey)).resolves.toBe(sealed);
      expect(second.pointerAddress).toBe(first.pointerAddress);
    });

    it("takes a signature written with v as 0 or 1, or with the high s, as the same signature", async () => {
      signWith(`0x${R}${S}00`);

      const zero = bytesToHex((await deriveListKeys()).ownerSeed);

      clearListKeys();
      signWith(highS(SIGNATURE));

      const high = bytesToHex((await deriveListKeys()).ownerSeed);

      expect(zero).toBe(bytesToHex(expectedSeed()));
      expect(high).toBe(bytesToHex(expectedSeed()));
    });
  });

  describe("signatures that must stay the same", () => {
    it("are asked twice the first time in this browser, then once, then not while the keys are held", async () => {
      const statuses: string[] = [];

      await deriveListKeys({ onStatus: (text) => statuses.push(text) });

      expect(signRequests()).toHaveLength(2);
      expect(statuses).toStrictEqual([SIGN_TEXT, SIGN_AGAIN_TEXT]);

      await deriveListKeys();

      expect(signRequests()).toHaveLength(2);

      clearListKeys();
      await deriveListKeys();

      expect(signRequests()).toHaveLength(3);
    });

    it("refuses a wallet whose two signatures differ, and keeps nothing", async () => {
      signWith(SIGNATURE, `0x${R}${"33".repeat(32)}1b`);

      const error = await failureOf(deriveListKeys());

      expect(error.message).toBe(UNSTABLE_SIGNATURE_TEXT);
      expect(heldListKeys()).toBeUndefined();
      expect(localStorage.getItem(LIST_KEY_WALLETS_KEY)).toBeNull();
    });

    it("notes the wallet's pointer once it signed the same way twice", async () => {
      const { pointerAddress } = await deriveListKeys();

      expect(
        JSON.parse(localStorage.getItem(LIST_KEY_WALLETS_KEY) ?? "")
      ).toStrictEqual({ [WALLET_LOWER]: pointerAddress });
    });

    it("refuses keys that lead to another pointer than the one noted for the wallet", async () => {
      await deriveListKeys();
      clearListKeys();
      signWith(`0x${R}${"44".repeat(32)}1c`);

      const error = await failureOf(deriveListKeys());

      expect(error.message).toBe(CHANGED_SIGNATURE_TEXT);
      expect(heldListKeys()).toBeUndefined();
    });
  });

  describe("what is refused", () => {
    it("a signature of another account", async () => {
      mockVerifyMessage.mockReturnValue(OTHER_WALLET);

      const error = await failureOf(deriveListKeys());

      expect(error.message).toBe(OTHER_ACCOUNT_TEXT);
      expect(heldListKeys()).toBeUndefined();
    });

    it("a wallet that does not sign, or cannot", async () => {
      signWith(Object.assign(new Error("User rejected"), { code: 4001 }));

      const refused = await failureOf(deriveListKeys());

      signWith(new Error("Internal error"));

      const failed = await failureOf(deriveListKeys());

      expect(refused.message).toBe(SIGN_REFUSED_TEXT);
      expect(failed.message).toBe(SIGN_FAILED_TEXT);
    });

    it("an answer that is not a signature of the usual shape", async () => {
      const answers = [
        "0x1234",
        `0x${R}${S}1d`,
        `0x${"00".repeat(32)}${S}1b`,
        `0x${R}${"00".repeat(32)}1b`,
      ];
      const errors: string[] = [];

      for (const answer of answers) {
        signWith(answer);
        // eslint-disable-next-line no-await-in-loop
        errors.push((await failureOf(deriveListKeys())).message);
      }

      expect(errors).toStrictEqual(answers.map(() => BAD_SIGNATURE_TEXT));
    });

    it("making keys with no wallet connected, or none in the browser", async () => {
      connect("");

      const notConnected = await failureOf(deriveListKeys());

      connect(WALLET);
      delete window.ethereum;

      const noWallet = await failureOf(deriveListKeys());

      expect(notConnected.message).toBe(NOT_CONNECTED_TEXT);
      expect(noWallet.message).toBe(NO_WALLET_TEXT);
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it("asking for a signature when the SDK's core cannot start", async () => {
      mockLoadAntCore.mockRejectedValueOnce(
        Object.assign(new Error("The core did not start."), {
          name: ANT_CORE_ERROR_NAME,
        })
      );

      const error = await failureOf(deriveListKeys());

      expect(error.message).toBe("The core did not start.");
      expect(mockRequest).not.toHaveBeenCalled();
    });
  });

  describe("the keys held", () => {
    it("are made once for two callers at the same time", async () => {
      const [first, second] = await Promise.all([
        deriveListKeys(),
        deriveListKeys(),
      ]);

      expect(second).toBe(first);
      expect(signRequests()).toHaveLength(2);
    });

    it("are let go of, the seed zeroed, when the account changes", async () => {
      const keys = await deriveListKeys();

      connect(OTHER_WALLET);

      expect(heldListKeys()).toBeUndefined();
      expect(keys.ownerSeed.every((byte) => byte === 0)).toBe(true);
    });

    it("are let go of when the wallet disconnects, and made again after", async () => {
      const keys = await deriveListKeys();

      connect("");

      expect(heldListKeys()).toBeUndefined();

      connect(WALLET);

      const again = await deriveListKeys();

      expect(again).not.toBe(keys);
      expect(signRequests()).toHaveLength(3);
    });

    it("are not kept when the account changes while they are made", async () => {
      mockRequest.mockImplementation(() => {
        connect(OTHER_WALLET);

        return Promise.resolve(SIGNATURE);
      });

      const error = await failureOf(deriveListKeys());

      expect(error.message).toBe(ACCOUNT_CHANGED_TEXT);
      expect(heldListKeys()).toBeUndefined();
    });
  });

  describe("secrecy", () => {
    it("writes neither the signature, the seed nor the key anywhere", async () => {
      const logs = (["log", "info", "warn", "error", "debug"] as const).map(
        (level) =>
          jest.spyOn(console, level).mockImplementation(() => {
            // empty
          })
      );
      const keys: ListKeys = await deriveListKeys();
      const secrets = [
        SIGNATURE.slice(2),
        bytesToHex(expectedSeed()),
        bytesToHex(expectedKeyBytes()),
        Buffer.from(expectedKeyBytes()).toString("base64"),
      ];
      const stored = [localStorage, sessionStorage].flatMap((storage) =>
        Object.keys(storage).map((key) => `${key}=${storage.getItem(key)}`)
      );

      expect(keys.wallet).toBe(WALLET_LOWER);
      expect(
        stored.filter((entry) =>
          secrets.some((secret) => entry.includes(secret))
        )
      ).toStrictEqual([]);
      expect(Object.keys(localStorage).sort()).toStrictEqual(
        [CURRENT_USER_KEY, LIST_KEY_WALLETS_KEY].sort()
      );
      expect(logs.filter((log) => log.mock.calls.length > 0)).toHaveLength(0);

      logs.forEach((log) => log.mockRestore());
    });
  });
});
