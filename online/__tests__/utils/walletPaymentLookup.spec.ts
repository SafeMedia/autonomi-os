import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as Ethers from "ethers";
import {
  DATA_PAYMENT_MADE_TOPIC,
  findPaymentTransactions,
  MERKLE_PAYMENT_MADE_TOPIC,
  type PaymentChain,
  withPaymentLookup,
} from "utils/walletPayment";


const NETWORK: AntSdk.PaymentNetwork = {
  chainId: 42_161,
  paymentTokenAddress: `0x${"1".repeat(40)}`,
  paymentVaultAddress: `0x${"2".repeat(40)}`,
};
const QUOTE: AntSdk.VerifiedStorageQuote = {
  amount: "100000000000000",
  quote: {},
  quoteHash: "ab".repeat(32),
  rewardsAddress: `0x${"3".repeat(40)}`,
};
const PAID = `0x${"f".repeat(64)}`;
const NOW = 1_800_000_000_000;
const LATEST = Math.floor(NOW / 1000);

const word = (hex: string): string =>
  `0x${hex.replace(/^0x/, "").padStart(64, "0")}`;

type Logged = { block: number; data?: string; hash: string; topics: string[] };

const noTransaction = (): Error =>
  new Error(
    "Payment outcome unknown: journal contains no valid transaction hash"
  );

const fakeChain = (logged: Logged[]): jest.Mocked<PaymentChain> => ({
  getBlock: jest.fn((block: number) => Promise.resolve({ timestamp: block })),
  getBlockNumber: jest.fn(() => Promise.resolve(LATEST)),
  getLogs: jest.fn(({ fromBlock, toBlock, topics }) =>
    Promise.resolve(
      logged
        .filter(
          ({ block, topics: logTopics }) =>
            block >= fromBlock &&
            block <= toBlock &&
            topics.every(
              (topic, index) => topic === null || topic === logTopics[index]
            )
        )
        .map(({ hash }) => ({ transactionHash: hash }))
    )
  ),
  getTransaction: jest.fn((hash: string) => {
    const log = logged.find((entry) => entry.hash === hash);

    // eslint-disable-next-line unicorn/no-null
    return Promise.resolve(log ? { data: log.data ?? "0x", from: "0x" } : null);
  }),
});

const quotePaid = (block: number, hash = PAID): Logged => ({
  block,
  hash,
  topics: [
    DATA_PAYMENT_MADE_TOPIC,
    word(QUOTE.rewardsAddress),
    word(BigInt(QUOTE.amount).toString(16)),
    word(QUOTE.quoteHash),
  ],
});

describe("finding a payment the SDK holds no transaction of", () => {
  beforeEach(() => {
    jest.spyOn(Date, "now").mockReturnValue(NOW);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("knows the vault's events by their signatures", () => {
    const { id } = jest.requireActual<typeof Ethers>("ethers");

    expect(DATA_PAYMENT_MADE_TOPIC).toBe(
      id("DataPaymentMade(address,uint256,bytes32)")
    );
    expect(MERKLE_PAYMENT_MADE_TOPIC).toBe(
      id("MerklePaymentMade(bytes32,uint8,uint256,uint64)")
    );
  });

  it("finds a quote's payment by its rewards address, amount and hash, from a minute before Pay to an hour after", async () => {
    const pressed = LATEST - 600;
    const chain = fakeChain([
      quotePaid(pressed + 30),
      {
        ...quotePaid(pressed + 40, `0x${"e".repeat(64)}`),
        topics: [DATA_PAYMENT_MADE_TOPIC, word("4"), word("1"), word("cd")],
      },
      quotePaid(pressed - 7200, `0x${"d".repeat(64)}`),
    ]);

    await expect(
      findPaymentTransactions(chain, NETWORK, pressed * 1000, {
        quotes: [QUOTE],
      })
    ).resolves.toStrictEqual([PAID]);

    const ranges = chain.getLogs.mock.calls.map(([{ fromBlock, toBlock }]) => [
      fromBlock,
      toBlock,
    ]);

    expect(ranges[0][0]).toBe(pressed - 60 * 4);
    expect(Math.max(...ranges.map(([, to]) => to))).toBe(LATEST);
    expect(ranges.every(([from, to]) => to - from < 2000)).toBe(true);
    expect(chain.getLogs.mock.calls[0][0].address).toBe(
      NETWORK.paymentVaultAddress
    );
  });

  it("finds a Merkle payment by its transaction's calldata, the payment's own", async () => {
    const pressed = LATEST - 120;
    const chain = fakeChain([
      {
        block: pressed + 5,
        data: "0xother",
        hash: `0x${"e".repeat(64)}`,
        topics: [MERKLE_PAYMENT_MADE_TOPIC, word("1")],
      },
      {
        block: pressed + 9,
        data: "0xABCDEF",
        hash: PAID,
        topics: [MERKLE_PAYMENT_MADE_TOPIC, word("2")],
      },
    ]);

    await expect(
      findPaymentTransactions(chain, NETWORK, pressed * 1000, {
        calldata: "0xabcdef",
      })
    ).resolves.toStrictEqual([PAID]);
  });

  describe("the adapter's recovery with it", () => {
    const RECEIPT = { totalAmount: "100000000000000", transactionHash: PAID };

    it("recovers, once found, as from a journal that held the transaction", async () => {
      const recover = jest
        .fn<
          Promise<AntSdk.PaymentReceipt>,
          [
            AntSdk.PaymentNetwork,
            readonly AntSdk.VerifiedStorageQuote[],
            unknown,
            unknown,
          ]
        >()
        .mockRejectedValueOnce(noTransaction())
        .mockResolvedValueOnce(RECEIPT);
      const chain = fakeChain([quotePaid(LATEST - 100)]);
      const provider = withPaymentLookup(
        { pay: jest.fn(), recover },
        () => chain,
        () => (LATEST - 120) * 1000
      );
      const context = { report: jest.fn() };

      await expect(
        provider.recover?.(NETWORK, [QUOTE], { submissions: [] }, context)
      ).resolves.toStrictEqual(RECEIPT);
      expect(recover.mock.calls[1][2]).toStrictEqual({
        submissions: [{ transactionHash: PAID }],
      });
    });

    it("leaves any other failure, a time not known, or nothing found, as it was", async () => {
      const otherFailure = new Error("The RPC is down");
      const cases: [Error, number | undefined, Logged[]][] = [
        [otherFailure, (LATEST - 120) * 1000, [quotePaid(LATEST - 100)]],
        [noTransaction(), undefined, [quotePaid(LATEST - 100)]],
        [noTransaction(), (LATEST - 120) * 1000, []],
      ];

      for (const [failure, since, logged] of cases) {
        const recover = jest.fn(() => Promise.reject(failure));
        const provider = withPaymentLookup(
          { pay: jest.fn(), recover },
          () => fakeChain(logged),
          () => since
        );

        // eslint-disable-next-line no-await-in-loop
        await expect(
          provider.recover?.(NETWORK, [QUOTE], {}, { report: jest.fn() })
        ).rejects.toBe(failure);
        expect(recover).toHaveBeenCalledTimes(1);
      }
    });
  });
});
