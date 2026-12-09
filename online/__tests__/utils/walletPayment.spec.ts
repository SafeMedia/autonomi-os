import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as Wallet from "utils/wallet";
import {
  createWalletPayment,
  ensureWalletChain,
  errorChain,
  isWalletRejection,
  WALLET_STEP_ERROR_NAME,
} from "utils/walletPayment";


type Request = { method: string; params?: unknown[] };
type WalletBehaviour = {
  add?: "fails" | "ok" | "rejects";
  switch?:
    | "fails"
    | "ok"
    | "rejects"
    | "stays"
    | "unknown chain, nested"
    | "unknown chain";
};

const ARBITRUM_ONE = 42161;
const ETHEREUM = 1;
const NETWORK: AntSdk.PaymentNetwork = {
  chainId: ARBITRUM_ONE,
  paymentTokenAddress: `0x${"1".repeat(40)}`,
  paymentVaultAddress: `0x${"2".repeat(40)}`,
};
// eslint-disable-next-line unicorn/no-null
const DONE = null;
const SIGNER = { getAddress: () => Promise.resolve(`0x${"9".repeat(40)}`) };

const mockLoaded: string[] = [];
const mockBrowserProvider = jest.fn((_wallet: unknown, _network?: number) => ({
  getSigner: () => Promise.resolve(SIGNER),
}));
const mockCreateEthersPaymentProvider = jest.fn((_options: unknown) => ({
  pay: jest.fn(),
}));
let mockWallet: undefined | Wallet.EthereumProvider;

jest.mock(
  "ethers",
  () => {
    mockLoaded.push("ethers");

    return { BrowserProvider: mockBrowserProvider };
  },
  { virtual: true }
);
jest.mock(
  "@withautonomi/ant-browser-sdk/ethers",
  () => {
    mockLoaded.push("adapter");

    return { createEthersPaymentProvider: mockCreateEthersPaymentProvider };
  },
  { virtual: true }
);
jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  getWalletProvider: () => mockWallet,
}));

const walletError = (code: number, extra: object = {}): Error =>
  Object.assign(new Error(`Wallet error ${code}`), { code, ...extra });

const fakeWallet = (
  chain: number,
  behaviour: WalletBehaviour = {}
): Wallet.EthereumProvider & { request: jest.Mock } => {
  let current = chain;
  const request = jest.fn(({ method, params }: Request) => {
    const asked = Number.parseInt(
      ((params?.[0] ?? {}) as { chainId?: string }).chainId ?? "0x0",
      16
    );

    switch (method) {
      case "eth_chainId":
        return Promise.resolve(`0x${current.toString(16)}`);
      case "wallet_switchEthereumChain":
        switch (behaviour.switch) {
          case "fails":
            return Promise.reject(walletError(-32_000));
          case "rejects":
            return Promise.reject(walletError(4001));
          case "stays":
            return Promise.resolve(DONE);
          case "unknown chain":
            return Promise.reject(walletError(4902));
          case "unknown chain, nested":
            return Promise.reject(
              walletError(-32_603, { data: { originalError: { code: 4902 } } })
            );
          default:
            current = asked;
            return Promise.resolve(DONE);
        }
      case "wallet_addEthereumChain":
        if (behaviour.add === "rejects") {
          return Promise.reject(walletError(4001));
        }
        if (behaviour.add === "fails") {
          return Promise.reject(walletError(-32_602));
        }
        current = asked;
        return Promise.resolve(DONE);
      default:
        return Promise.reject(walletError(4200));
    }
  });

  return { request };
};

const methods = (wallet: { request: jest.Mock }): string[] =>
  wallet.request.mock.calls.map(([{ method }]: [Request]) => method);

const refusalOf = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => "resolved",
    (error: Error) => ({ message: error.message, name: error.name })
  );

const adapterGetSigner = (): ((
  network: AntSdk.PaymentNetwork
) => Promise<unknown>) => {
  const [[options]] = mockCreateEthersPaymentProvider.mock.calls as [
    [{ getSigner: (network: AntSdk.PaymentNetwork) => Promise<unknown> }],
  ];

  return options.getSigner;
};

describe("paying from the connected wallet", () => {
  afterEach(() => {
    jest.clearAllMocks();
    mockWallet = undefined;
  });

  describe("getting the wallet onto the payment chain", () => {
    it("leaves a wallet already on it alone", async () => {
      const wallet = fakeWallet(ARBITRUM_ONE);
      const onSwitch = jest.fn();

      await ensureWalletChain(wallet, ARBITRUM_ONE, onSwitch);

      expect(methods(wallet)).toStrictEqual(["eth_chainId"]);
      expect(onSwitch).not.toHaveBeenCalled();
    });

    it("says so, then asks the wallet to switch, by the chain's hex number", async () => {
      const wallet = fakeWallet(ETHEREUM);
      const onSwitch = jest.fn();

      await ensureWalletChain(wallet, ARBITRUM_ONE, onSwitch);

      expect(onSwitch).toHaveBeenCalledWith("Arbitrum One");
      expect(wallet.request).toHaveBeenCalledWith({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0xa4b1" }],
      });
      expect(methods(wallet)).toStrictEqual([
        "eth_chainId",
        "wallet_switchEthereumChain",
        "eth_chainId",
      ]);
    });

    it("adds Arbitrum One to a wallet that does not know it", async () => {
      const wallet = fakeWallet(ETHEREUM, { switch: "unknown chain" });

      await ensureWalletChain(wallet, ARBITRUM_ONE);

      expect(wallet.request).toHaveBeenCalledWith({
        method: "wallet_addEthereumChain",
        params: [
          {
            blockExplorerUrls: ["https://arbiscan.io"],
            chainId: "0xa4b1",
            chainName: "Arbitrum One",
            nativeCurrency: { decimals: 18, name: "Ether", symbol: "ETH" },
            rpcUrls: ["https://arb1.arbitrum.io/rpc"],
          },
        ],
      });
    });

    it("knows the chain is unknown where MetaMask Mobile nests it", async () => {
      const wallet = fakeWallet(ETHEREUM, { switch: "unknown chain, nested" });

      await ensureWalletChain(wallet, ARBITRUM_ONE);

      expect(methods(wallet)).toContain("wallet_addEthereumChain");
    });

    it("says nothing was paid when the user refuses to switch", async () => {
      const wallet = fakeWallet(ETHEREUM, { switch: "rejects" });

      await expect(
        refusalOf(ensureWalletChain(wallet, ARBITRUM_ONE))
      ).resolves.toStrictEqual({
        message: "The wallet stayed off Arbitrum One, so nothing was paid.",
        name: WALLET_STEP_ERROR_NAME,
      });
      expect(methods(wallet)).not.toContain("wallet_addEthereumChain");
    });

    it("says nothing was paid when the user refuses to add the chain", async () => {
      const wallet = fakeWallet(ETHEREUM, {
        add: "rejects",
        switch: "unknown chain",
      });

      await expect(
        refusalOf(ensureWalletChain(wallet, ARBITRUM_ONE))
      ).resolves.toStrictEqual({
        message: "The wallet did not add Arbitrum One, so nothing was paid.",
        name: WALLET_STEP_ERROR_NAME,
      });
    });

    it("asks the user to add a chain the wallet could not add", async () => {
      const wallet = fakeWallet(ETHEREUM, {
        add: "fails",
        switch: "unknown chain",
      });

      await expect(
        refusalOf(ensureWalletChain(wallet, ARBITRUM_ONE))
      ).resolves.toStrictEqual({
        message: "Add Arbitrum One to the wallet, then try again.",
        name: WALLET_STEP_ERROR_NAME,
      });
    });

    it("adds no chain it has no details for, and asks the user to switch", async () => {
      const wallet = fakeWallet(ETHEREUM, { switch: "unknown chain" });

      await expect(
        refusalOf(ensureWalletChain(wallet, 31_337))
      ).resolves.toStrictEqual({
        message:
          "Switch the wallet to the chain numbered 31337, then try again.",
        name: WALLET_STEP_ERROR_NAME,
      });
      expect(methods(wallet)).not.toContain("wallet_addEthereumChain");
    });

    it("checks that the wallet really moved", async () => {
      const wallet = fakeWallet(ETHEREUM, { switch: "stays" });

      await expect(
        refusalOf(ensureWalletChain(wallet, ARBITRUM_ONE))
      ).resolves.toStrictEqual({
        message: "Switch the wallet to Arbitrum One, then try again.",
        name: WALLET_STEP_ERROR_NAME,
      });
    });

    it("asks the user to switch when the wallet fails to", async () => {
      const wallet = fakeWallet(ETHEREUM, { switch: "fails" });

      await expect(
        refusalOf(ensureWalletChain(wallet, ARBITRUM_ONE))
      ).resolves.toStrictEqual({
        message: "Switch the wallet to Arbitrum One, then try again.",
        name: WALLET_STEP_ERROR_NAME,
      });
    });
  });

  describe("the payment provider", () => {
    it("loads ethers and the SDK's Ethers adapter only when one is made", async () => {
      expect(mockLoaded).toStrictEqual([]);

      await createWalletPayment();

      expect([...mockLoaded].sort()).toStrictEqual(["adapter", "ethers"]);
    });

    it("is the SDK's Ethers adapter, approving exactly the amount paid, paying as it pays", async () => {
      const payment = await createWalletPayment();
      const adapter = mockCreateEthersPaymentProvider.mock.results[0]
        .value as AntSdk.PaymentProvider;

      expect(mockCreateEthersPaymentProvider).toHaveBeenCalledTimes(1);
      expect(mockCreateEthersPaymentProvider).toHaveBeenCalledWith({
        approval: "exact",
        getSigner: expect.any(Function) as unknown,
      });
      expect(payment.pay).toBe(adapter.pay);
    });

    it("hands the adapter the wallet's signer, once the wallet is on the payment chain", async () => {
      const wallet = fakeWallet(ETHEREUM);
      const onSwitchChain = jest.fn();

      mockWallet = wallet;
      await createWalletPayment({ onSwitchChain });

      await expect(adapterGetSigner()(NETWORK)).resolves.toBe(SIGNER);
      expect(onSwitchChain).toHaveBeenCalledWith("Arbitrum One");
      expect(mockBrowserProvider).toHaveBeenCalledWith(wallet, ARBITRUM_ONE);
      expect(mockBrowserProvider.mock.invocationCallOrder[0]).toBeGreaterThan(
        Math.max(...wallet.request.mock.invocationCallOrder)
      );
    });

    it("makes no signer when no wallet is found, and says nothing was paid", async () => {
      await createWalletPayment();

      await expect(
        refusalOf(adapterGetSigner()(NETWORK))
      ).resolves.toStrictEqual({
        message: "No wallet was found in this browser, so nothing was paid.",
        name: WALLET_STEP_ERROR_NAME,
      });
      expect(mockBrowserProvider).not.toHaveBeenCalled();
    });

    it("makes no signer when the wallet stays off the payment chain", async () => {
      mockWallet = fakeWallet(ETHEREUM, { switch: "rejects" });
      await createWalletPayment();

      await expect(
        refusalOf(adapterGetSigner()(NETWORK))
      ).resolves.toMatchObject({ name: WALLET_STEP_ERROR_NAME });
      expect(mockBrowserProvider).not.toHaveBeenCalled();
    });
  });

  describe("a user's refusal", () => {
    it("is found however the wallet or ethers wraps it", () => {
      expect(isWalletRejection(walletError(4001))).toBe(true);
      expect(
        isWalletRejection(new Error("x", { cause: walletError(4001) }))
      ).toBe(true);
      expect(isWalletRejection({ code: "ACTION_REJECTED" })).toBe(true);
      expect(
        isWalletRejection({
          code: "UNKNOWN_ERROR",
          info: { error: { code: 4001 } },
        })
      ).toBe(true);
    });

    it("is not any other error", () => {
      expect(isWalletRejection(walletError(4100))).toBe(false);
      expect(isWalletRejection(new Error("User rejected"))).toBe(false);
      expect(isWalletRejection(undefined)).toBe(false);
    });
  });

  describe("the errors inside an error", () => {
    it("come outermost first, each once, a few deep at most", () => {
      const inner = walletError(4001);
      const outer = new Error("outer", { cause: inner });
      const loop = Object.assign(new Error("loop"), {}) as Error & {
        cause?: unknown;
      };

      loop.cause = loop;

      expect(errorChain(outer)).toStrictEqual([outer, inner]);
      expect(errorChain(loop)).toStrictEqual([loop]);
      expect(
        errorChain(
          Array.from({ length: 20 }).reduce<unknown>(
            (cause) => new Error("x", { cause }),
            undefined
          )
        )
      ).toHaveLength(8);
    });
  });
});
