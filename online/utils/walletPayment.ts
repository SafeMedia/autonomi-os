import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { type Log, type Signer, type TransactionResponse } from "ethers";
import { type EthereumProvider, getWalletProvider } from "utils/wallet";


type PaymentNetwork = AntSdk.PaymentNetwork;
type PaymentProvider = AntSdk.PaymentProvider;
type VerifiedStorageQuote = AntSdk.VerifiedStorageQuote;

type ChainParameters = {
  blockExplorerUrls: string[];
  chainName: string;
  nativeCurrency: { decimals: number; name: string; symbol: string };
  rpcUrls: string[];
};

export const PAYMENT_CHAINS: Readonly<Record<number, ChainParameters>> = {
  42161: {
    blockExplorerUrls: ["https://arbiscan.io"],
    chainName: "Arbitrum One",
    nativeCurrency: { decimals: 18, name: "Ether", symbol: "ETH" },
    rpcUrls: ["https://arb1.arbitrum.io/rpc"],
  },
  421614: {
    blockExplorerUrls: ["https://sepolia.arbiscan.io"],
    chainName: "Arbitrum Sepolia",
    nativeCurrency: { decimals: 18, name: "Ether", symbol: "ETH" },
    rpcUrls: ["https://sepolia-rollup.arbitrum.io/rpc"],
  },
};

const USER_REJECTED = 4001;
const UNRECOGNIZED_CHAIN = 4902;
const MAX_ERROR_DEPTH = 8;

export const WALLET_STEP_ERROR_NAME = "WalletStepError";

const walletStepError = (message: string, cause?: unknown): Error =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { name: WALLET_STEP_ERROR_NAME }
  );

export const isWalletStepError = (error: unknown): error is Error =>
  error instanceof Error && error.name === WALLET_STEP_ERROR_NAME;

const fieldOf = (value: unknown, field: string): unknown =>
  typeof value === "object" && value !== null && field in value
    ? (value as Record<string, unknown>)[field]
    : undefined;

export const errorChain = (error: unknown): unknown[] => {
  const chain: unknown[] = [];
  const pending = [error];

  while (pending.length > 0 && chain.length < MAX_ERROR_DEPTH) {
    const link = pending.shift();

    if (link !== undefined && link !== null && !chain.includes(link)) {
      chain.push(link);
      pending.push(
        fieldOf(link, "cause"),
        fieldOf(fieldOf(link, "data"), "originalError"),
        fieldOf(fieldOf(link, "info"), "error")
      );
    }
  }

  return chain;
};

export const errorCodes = (error: unknown): unknown[] =>
  errorChain(error)
    .map((link) => fieldOf(link, "code"))
    .filter((code) => code !== undefined);

export const isWalletRejection = (error: unknown): boolean =>
  errorCodes(error).some(
    (code) => code === USER_REJECTED || code === "ACTION_REJECTED"
  );

export const chainLabel = (chainId: number): string =>
  PAYMENT_CHAINS[chainId]?.chainName ?? `the chain numbered ${chainId}`;

const chainIdOf = (value: unknown): number | undefined => {
  if (typeof value === "number") return value;

  return typeof value === "string" && /^0x[\da-f]+$/i.test(value)
    ? Number.parseInt(value, 16)
    : undefined;
};

const walletChain = async (wallet: EthereumProvider): Promise<unknown> =>
  chainIdOf(await wallet.request({ method: "eth_chainId" }));

export const ensureWalletChain = async (
  wallet: EthereumProvider,
  chainId: number,
  onSwitch?: (chainName: string) => void
): Promise<void> => {
  if ((await walletChain(wallet)) === chainId) return;

  const name = chainLabel(chainId);
  const hexChainId = `0x${chainId.toString(16)}`;

  onSwitch?.(name);

  try {
    await wallet.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: hexChainId }],
    });
  } catch (error) {
    if (isWalletRejection(error)) {
      throw walletStepError(
        `The wallet stayed off ${name}, so nothing was paid.`,
        error
      );
    }

    const chain = PAYMENT_CHAINS[chainId];

    if (!chain || !errorCodes(error).includes(UNRECOGNIZED_CHAIN)) {
      throw walletStepError(
        `Switch the wallet to ${name}, then try again.`,
        error
      );
    }

    try {
      await wallet.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: hexChainId, ...chain }],
      });
    } catch (addError) {
      throw walletStepError(
        isWalletRejection(addError)
          ? `The wallet did not add ${name}, so nothing was paid.`
          : `Add ${name} to the wallet, then try again.`,
        addError
      );
    }
  }

  if ((await walletChain(wallet)) !== chainId) {
    throw walletStepError(`Switch the wallet to ${name}, then try again.`);
  }
};

export type WalletPaymentOptions = {
  onSwitchChain?: (chainName: string) => void;
  paidSince?: () => number | undefined;
};

export type PaymentChain = {
  getBlock: (block: number) => Promise<{ timestamp: number } | null>;
  getBlockNumber: () => Promise<number>;
  getLogs: (filter: {
    address: string;
    fromBlock: number;
    toBlock: number;
    topics: (null | string)[];
  }) => Promise<Pick<Log, "transactionHash">[]>;
  getTransaction: (
    hash: string
  ) => Promise<null | Pick<TransactionResponse, "data" | "from">>;
};

export const DATA_PAYMENT_MADE_TOPIC =
  "0xf998960b1c6f0e0e89b7bbe6b6fbf3e03e6f08eee5b8430877d8adb8e149d580";
export const MERKLE_PAYMENT_MADE_TOPIC =
  "0x89f0ad3859fec321e325bcc553fe234bcad374789a86f7ba932067f3f05affec";
const BLOCKS_PER_SECOND = 4;
const LOOKUP_SECONDS_BEFORE = 60;
const LOOKUP_SECONDS_AFTER = 60 * 60;
const BLOCKS_PER_QUERY = 2000;
const NO_TRANSACTION = /journal contains no valid transaction hash/i;

const word = (hex: string): string =>
  `0x${hex.replace(/^0x/i, "").toLowerCase().padStart(64, "0")}`;

const blockAt = async (chain: PaymentChain, time: number): Promise<number> => {
  const latest = await chain.getBlockNumber();
  const seconds = Math.floor(time / 1000);
  const ago = Math.max(0, Math.floor(Date.now() / 1000) - seconds);
  let low = Math.max(0, latest - ago * BLOCKS_PER_SECOND * 4);
  let high = latest;

  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    // eslint-disable-next-line no-await-in-loop
    const block = await chain.getBlock(middle);

    if (block && block.timestamp <= seconds) low = middle;
    else high = middle - 1;
  }

  return low;
};

const logsOver = async (
  chain: PaymentChain,
  address: string,
  topics: (null | string)[],
  from: number,
  to: number
): Promise<string[]> => {
  const hashes: string[] = [];

  for (let start = from; start <= to; start += BLOCKS_PER_QUERY) {
    // eslint-disable-next-line no-await-in-loop
    const logs = await chain.getLogs({
      address,
      fromBlock: start,
      toBlock: Math.min(to, start + BLOCKS_PER_QUERY - 1),
      topics,
    });

    hashes.push(...logs.map(({ transactionHash }) => transactionHash));
  }

  return [...new Set(hashes)];
};

export const findPaymentTransactions = async (
  chain: PaymentChain,
  network: PaymentNetwork,
  since: number,
  payment: { calldata: string } | { quotes: readonly VerifiedStorageQuote[] }
): Promise<string[]> => {
  const start = await blockAt(chain, since);
  const latest = await chain.getBlockNumber();
  const from = Math.max(0, start - LOOKUP_SECONDS_BEFORE * BLOCKS_PER_SECOND);
  const to = Math.min(latest, start + LOOKUP_SECONDS_AFTER * BLOCKS_PER_SECOND);
  const vault = network.paymentVaultAddress;

  if ("quotes" in payment) {
    const found = await Promise.all(
      payment.quotes
        .filter(({ quoteHash }) => /[1-9a-f]/i.test(quoteHash))
        .map(({ amount, quoteHash, rewardsAddress }) =>
          logsOver(
            chain,
            vault,
            [
              DATA_PAYMENT_MADE_TOPIC,
              word(rewardsAddress),
              word(BigInt(amount).toString(16)),
              word(quoteHash),
            ],
            from,
            to
          )
        )
    );

    return [...new Set(found.flat())];
  }

  const calldata = payment.calldata.toLowerCase();
  const candidates = await logsOver(
    chain,
    vault,
    [MERKLE_PAYMENT_MADE_TOPIC],
    from,
    to
  );
  const matching = await Promise.all(
    candidates.map(async (hash) => {
      const transaction = await chain.getTransaction(hash);

      return transaction?.data.toLowerCase() === calldata ? hash : undefined;
    })
  );

  return matching.filter((hash): hash is string => hash !== undefined);
};

const withSubmissions = (attempt: unknown, hashes: string[]): unknown => {
  const journal =
    typeof attempt === "object" && attempt !== null
      ? (attempt as Record<string, unknown>)
      : {};
  const submissions: unknown[] = Array.isArray(journal.submissions)
    ? (journal.submissions as unknown[])
    : [];

  return {
    ...journal,
    submissions: [
      ...submissions,
      ...hashes.map((transactionHash) => ({ transactionHash })),
    ],
  };
};

export const withPaymentLookup = (
  provider: PaymentProvider,
  chainFor: (network: PaymentNetwork) => PaymentChain | undefined,
  paidSince: () => number | undefined
): PaymentProvider => {
  const lookUp = async <T>(
    network: PaymentNetwork,
    attempt: unknown,
    payment: { calldata: string } | { quotes: readonly VerifiedStorageQuote[] },
    recover: (attempt: unknown) => Promise<T>
  ): Promise<T> => {
    try {
      return await recover(attempt);
    } catch (error) {
      const since = paidSince();
      const chain = chainFor(network);

      if (
        since === undefined ||
        !chain ||
        !errorChain(error).some(
          (link) => link instanceof Error && NO_TRANSACTION.test(link.message)
        )
      ) {
        throw error;
      }

      const hashes = await findPaymentTransactions(
        chain,
        network,
        since,
        payment
      ).catch(() => []);

      if (hashes.length === 0) throw error;

      return recover(withSubmissions(attempt, hashes));
    }
  };
  const { recover, recoverMerkle } = provider;

  return {
    ...provider,
    ...(recover && {
      recover: (network, quotes, attempt, context) =>
        lookUp(network, attempt, { quotes }, (journal) =>
          recover(network, quotes, journal, context)
        ),
    }),
    ...(recoverMerkle && {
      recoverMerkle: (network, request, attempt, context) =>
        lookUp(network, attempt, { calldata: request.calldata }, (journal) =>
          recoverMerkle(network, request, journal, context)
        ),
    }),
  };
};

const NOT_KNOWN = (): undefined => undefined;

export const createWalletPayment = async ({
  onSwitchChain,
  paidSince = NOT_KNOWN,
}: WalletPaymentOptions = {}): Promise<PaymentProvider> => {
  const [{ BrowserProvider }, { createEthersPaymentProvider }] =
    await Promise.all([
      import("ethers"),
      import("@withautonomi/ant-browser-sdk/ethers"),
    ]);

  const adapter = createEthersPaymentProvider({
    approval: "exact",
    getSigner: async ({ chainId }: PaymentNetwork): Promise<Signer> => {
      const wallet = getWalletProvider();

      if (!wallet) {
        throw walletStepError(
          "No wallet was found in this browser, so nothing was paid."
        );
      }

      await ensureWalletChain(wallet, chainId, onSwitchChain);

      return new BrowserProvider(wallet, chainId).getSigner();
    },
  });

  return withPaymentLookup(
    adapter,
    ({ chainId }) => {
      const wallet = getWalletProvider();

      return wallet ? new BrowserProvider(wallet, chainId) : undefined;
    },
    paidSince
  );
};
