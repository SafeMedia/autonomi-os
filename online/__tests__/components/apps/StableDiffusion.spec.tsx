import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import StableDiffusion from "components/apps/StableDiffusion";
import {
  defaultImageName,
  generationFailureText,
} from "components/apps/StableDiffusion/functions";
import { PUBLIC_NOTE } from "components/apps/StableDiffusion/ImageActions";
import { ACTIONS_HEIGHT } from "components/apps/StableDiffusion/StyledStableDiffusion";
import {
  CANCELLED_TEXT,
  CONNECT_WALLET_TEXT,
  COPY_REFUSED_TEXT,
  DISCARDED_TEXT,
  EARLIER_PAID_TEXT,
  NOT_RECORDED_TEXT,
  RESUME_PAID_TEXT,
  STOPPED_PAID_TEXT,
  UNREADABLE_TEXT,
} from "components/apps/StableDiffusion/useImageActions";
import type * as WallpaperModule from "components/system/Desktop/Wallpapers/StableDiffusion";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as UseFilePickerModule from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as MenuContext from "contexts/menu";
import { type MenuItem } from "contexts/menu/useMenuContextState";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import type * as UseWebGPUCheckModule from "hooks/useWebGPUCheck";
import type * as UseWorkerModule from "hooks/useWorker";
import defaultTheme from "styles/defaultTheme";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  APPROVE_PAYMENT_TEXT,
  AUTONOMI_UPLOADS_RECORD,
  CONNECTING_TEXT,
  REFUSED_TEXT,
  STOPPING_IN_WALLET_TEXT,
  UNREACHABLE_TEXT,
} from "utils/apps/autonomiUpload";
import {
  AUTONOMI_UPLOADS_HISTORY,
  cancelUpload,
  discardUpload,
  loadUploadsHistory,
  resetUploads,
  resumeUpload,
  setUploadsStorage,
  type UploadItem,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { DESKTOP_PATH } from "utils/constants";
import type * as Functions from "utils/functions";
import { loadSettings, resetSettings } from "utils/settings";
import type * as Wallet from "utils/wallet";


type WorkerListener = (event: {
  data: { message: string; type: string };
}) => void;
type PendingPick = {
  options: FilePickerOptions;
  resolve: (paths: null | string[]) => void;
};
type Quote = AntSdk.VerifiedStorageQuote;
type FakeRecovery = {
  discard: jest.Mock<Promise<void>, []>;
  payments: { receipt: { totalAmount: string; transactionHash: string } }[];
  pendingPayments: unknown[];
  settled: Promise<void>;
};
type Plan = {
  failAfterPayment?: Error;
  failBeforePayment?: Error;
  leaseFails?: Error;
  pauses?: ("connecting" | "quoting" | "storing" | "wallet")[];
  walletRefuses?: boolean;
};

// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;
const PICTURES = "/Users/Public/Pictures";
const DOCUMENTS = "/Users/Public/Documents";
const PROMPT = "A photo of an astronaut riding a horse on Mars";
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const PNG_URL = `data:image/png;base64,${PNG.toString("base64")}`;
const USER = `0x${"5".repeat(40)}`;
const ADDRESS = `${"c0ffee".repeat(10)}abcd`;
const TRANSACTION = `0x${"f".repeat(64)}`;
const NETWORK: AntSdk.PaymentNetwork = {
  chainId: 42_161,
  paymentTokenAddress: `0x${"1".repeat(40)}`,
  paymentVaultAddress: `0x${"2".repeat(40)}`,
};
const QUOTES: Quote[] = ["100000000000000", "200000000000000"].map(
  (amount, index) => ({
    amount,
    quote: {},
    quoteHash: String(index).repeat(64),
    rewardsAddress: `0x${String(index + 3).repeat(40)}`,
  })
);
const RECORD_LINE = new RegExp(
  `^- \\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ ${ADDRESS} stable\\\\-diffusion\\\\\\.png$`
);

const mockWorkerListeners: WorkerListener[] = [];
const mockWorker = {
  addEventListener: jest.fn((_type: string, listener: WorkerListener) => {
    mockWorkerListeners.push(listener);
  }),
  postMessage: jest.fn(),
  terminate: jest.fn(),
};
const mockOpen = jest.fn();
const mockSetWallpaper = jest.fn();
const mockMenuItems: MenuItem[] = [];
const mockContextMenu = jest.fn((getItems: () => MenuItem[]) => ({
  onContextMenuCapture: () => {
    mockMenuItems.splice(0, mockMenuItems.length, ...getItems());
  },
}));
const mockFiles = new Map<string, string>();
const mockFolders = new Set([DOCUMENTS, PICTURES, DESKTOP_PATH]);
const mockCreatePath = jest.fn(
  (name: string, _directory: string, _buffer?: Buffer) => Promise.resolve(name)
);
const mockUpdateFolder = jest.fn((_folder: string, _newFile?: string) =>
  Promise.resolve()
);
const mockWriteFile = jest.fn(
  (path: string, data: Buffer | string, overwrite = false) => {
    if (mockFiles.has(path) && !overwrite) {
      return Promise.reject(
        Object.assign(new Error("EEXIST"), { code: "EEXIST" })
      );
    }

    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  }
);
const mockPicks: PendingPick[] = [];
const mockPickFile = jest.fn(
  (options: FilePickerOptions) =>
    new Promise<null | string[]>((resolve) => {
      mockPicks.push({ options, resolve });
    })
);
let mockCurrentUser: string;
let mockOffscreen: boolean;
const mockRunInPage = jest.fn(() => Promise.resolve());
const mockConnectWallet = jest.fn(() => Promise.resolve(USER));
const mockWalletRequest = jest.fn(({ method }: { method: string }) =>
  method === "eth_chainId"
    ? Promise.resolve("0xa4b1")
    : Promise.reject(new Error(`Not asked for: ${method}`))
);
let mockPlan: Plan;
const mockWaiting = new Map<string, () => void>();
const mockRelease = jest.fn();
const mockRecovery: FakeRecovery = {
  discard: jest.fn(() => Promise.resolve()),
  payments: [],
  pendingPayments: [],
  settled: Promise.resolve(),
};
const mockStored: string[] = [];
let mockAdapterOptions:
  | { getSigner: (network: AntSdk.PaymentNetwork) => Promise<unknown> }
  | undefined;
const mockWriteText = jest.fn((_text: string) => Promise.resolve());

const mockPause = (name: string, signal?: AbortSignal): Promise<void> =>
  mockPlan.pauses?.includes(name as never)
    ? new Promise<void>((resolve, reject) => {
        mockWaiting.set(name, resolve);
        signal?.addEventListener(
          "abort",
          () => reject(signal.reason as Error),
          { once: true }
        );
      })
    : Promise.resolve();

const mockWalletPay = jest.fn(
  async (
    network: AntSdk.PaymentNetwork,
    quotes: readonly Quote[],
    context: AntSdk.PaymentContext
  ): Promise<AntSdk.PaymentReceipt> => {
    await mockAdapterOptions?.getSigner(network);
    context.report("Submitting one payment for 2 storage quote(s)", {
      phase: "payment",
    });
    await mockPause("wallet", context.signal);

    if (mockPlan.walletRefuses) {
      throw Object.assign(new Error("user rejected action"), {
        code: "ACTION_REJECTED",
      });
    }

    context.submitted({} as AntSdk.PaymentSubmission);

    return {
      totalAmount: quotes
        .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
        .toString(),
      transactionHash: TRANSACTION,
    };
  }
);

const mockManualPayment = ({
  onRequest,
  payment,
}: AntSdk.ManualPaymentOptions): AntSdk.PaymentProvider => ({
  pay: (network, quotes, context) =>
    new Promise((resolve, reject) => {
      let status: AntSdk.ManualPaymentStatus = "pending";
      const request = {
        cancel: (reason?: unknown) => {
          if (status !== "pending") return false;
          status = "cancelled";
          reject(new Error(String(reason)));
          return true;
        },
        network,
        pay: () => {
          if (status !== "pending" || !payment) {
            return Promise.reject(new Error("Not pending"));
          }
          status = "paying";
          const paid = payment.pay(network, quotes, context);
          paid.then(resolve).catch(reject);
          return paid;
        },
        quotes,
        status,
        totalAmountAtto: quotes
          .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
          .toString(),
      } as AntSdk.ManualPaymentRequest;

      context.signal?.addEventListener(
        "abort",
        () => request.cancel(context.signal?.reason),
        { once: true }
      );
      onRequest(request);
    }),
});

const mockSdkUpload = async (
  options: AntSdk.UploadOptions,
  resume = false
): Promise<AntSdk.UploadResult> => {
  const emit = (message: string, phase: AntSdk.ProgressPhase): void =>
    options.onProgress?.({
      message,
      operation: "upload",
      operationId: "op-1",
      phase,
      status: "running",
    });
  const context: AntSdk.PaymentContext = {
    report: (message, details) => emit(message, details?.phase ?? "payment"),
    signal: options.signal,
    submitted: () => options.onPaymentSubmitted?.({} as AntSdk.PendingPayment),
  };
  const waitFor = <T,>(promise: Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      options.signal?.addEventListener(
        "abort",
        () => reject(options.signal?.reason as Error),
        { once: true }
      );
      promise.then(resolve).catch(reject);
    });

  try {
    emit("Preparing stable-diffusion.png", "preparing");
    emit("Quoted record 1/2", "preparing");
    await mockPause("quoting", options.signal);
    emit("Quoted record 2/2", "preparing");
    if (mockPlan.failBeforePayment) throw mockPlan.failBeforePayment;
    if (resume && mockRecovery.payments.length > 0) {
      emit("Reusing a confirmed storage payment", "uploading");
    } else {
      emit("Waiting for storage payment", "payment");

      const receipt = await waitFor(
        options.payment?.pay(NETWORK, QUOTES, context) ??
          Promise.reject(new Error("No payment provider"))
      );

      mockRecovery.payments.push({
        receipt: {
          totalAmount: receipt.totalAmount,
          transactionHash: TRANSACTION,
        },
      });
      emit("Storage payment confirmed", "uploading");
    }

    emit("Stored new record 1/2", "uploading");
    await mockPause("storing", options.signal);
    if (mockPlan.failAfterPayment) throw mockPlan.failAfterPayment;
    emit("Stored new record 2/2", "uploading");
    mockStored.push("stable-diffusion.png");

    return {
      file: { address: ADDRESS, name: "stable-diffusion.png" },
      paymentMode: "single",
      payments: [],
      records: 2,
      storageCostAtto: "300000000000000",
    } as unknown as AntSdk.UploadResult;
  } catch (error) {
    const cancelled = Boolean(options.signal?.aborted);

    options.onProgress?.({
      error,
      message: "",
      operation: "upload",
      operationId: "op-1",
      phase: "uploading",
      recovery: mockRecovery as unknown as AntSdk.UploadRecovery,
      status: cancelled ? "cancelled" : "failed",
    });

    if (cancelled) throw error;

    throw Object.assign(new Error((error as Error).message, { cause: error }), {
      code: (error as { code?: string }).code ?? "PAYMENT_FAILED",
      name: "UploadError",
      recovery: mockRecovery,
    });
  }
};

const mockClient = {
  resumeUpload: jest.fn((_recovery: unknown, options: AntSdk.UploadOptions) =>
    mockSdkUpload(options, true)
  ),
  upload: jest.fn((_input: Blob, options: AntSdk.UploadOptions) =>
    mockSdkUpload(options)
  ),
};
const mockLease = jest.fn(async (options?: { signal?: AbortSignal }) => {
  await mockPause("connecting", options?.signal).catch(() => {
    throw Object.assign(new Error("The download was cancelled"), {
      name: "AbortError",
    });
  });

  if (mockPlan.leaseFails) throw mockPlan.leaseFails;

  return {
    client: mockClient,
    release: mockRelease,
    sdk: {
      createManualPaymentProvider: mockManualPayment,
      getBrowserCapabilities: () => ({
        operations: { uploadBlob: { available: true, missing: [] } },
      }),
    },
  };
});

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenuActions: () =>
    ({ contextMenu: mockContextMenu }) as unknown as ReturnType<
      typeof MenuContext.useMenuActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ setWallpaper: mockSetWallpaper }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
}));
const mockFs = {
  createPath: mockCreatePath,
  exists: (path: string) =>
    Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
  mkdirRecursive: (path: string) => {
    mockFolders.add(path);
    return Promise.resolve();
  },
  readFile: (path: string) =>
    Promise.resolve(Buffer.from(mockFiles.get(path) ?? "")),
  updateFolder: mockUpdateFolder,
  writeFile: mockWriteFile,
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof UseFilePickerModule>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({
    __esModule: true,
    default: () => mockPickFile,
  })
);
jest.mock<Partial<typeof UseWebGPUCheckModule>>("hooks/useWebGPUCheck", () => ({
  useWebGPUCheck: () => true,
}));
jest.mock<Partial<typeof UseWorkerModule>>("hooks/useWorker", () => ({
  __esModule: true,
  default: (() => ({
    current: mockWorker,
  })) as unknown as typeof UseWorkerModule.default,
}));
jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  hasOffscreenCanvasSupport: () => mockOffscreen,
}));
jest.mock<Partial<typeof WallpaperModule>>(
  "components/system/Desktop/Wallpapers/StableDiffusion",
  () => ({
    runStableDiffusion: () => mockRunInPage(),
  })
);
jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnectWallet(),
  getCurrentUser: () => mockCurrentUser,
  getWalletProvider: () => ({ request: mockWalletRequest }),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  leaseAutonomiClient: ((options?: { signal?: AbortSignal }) =>
    mockLease(options)) as unknown as typeof AutonomiSource.leaseAutonomiClient,
}));
jest.mock(
  "@withautonomi/ant-browser-sdk/ethers",
  () => ({
    createEthersPaymentProvider: (options: typeof mockAdapterOptions) => {
      mockAdapterOptions = options;

      return { pay: mockWalletPay };
    },
  }),
  { virtual: true }
);
jest.mock(
  "ethers",
  () => ({
    BrowserProvider: jest.fn(() => ({
      getSigner: () => Promise.resolve({ getAddress: () => USER }),
    })),
  }),
  { virtual: true }
);

let container: HTMLDivElement;
let root: Root;
let open: boolean | undefined;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 8; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <StableDiffusion id="StableDiffusion" />
      </ThemeProvider>
    );
  });
  open = true;
  await settle();
};

const closeWindow = (): void => {
  act(() => root.unmount());
  open = false;
};

const query = (selector: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(selector);

const findButton = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label
  );

const button = (label: string): HTMLButtonElement => {
  const match = findButton(label);

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const canvasStatus = (): string =>
  query(".image [role=status]")?.textContent ?? "";

const statusLine = (): string =>
  query(".actions [role=status]")?.textContent?.trim() ?? "";

const addressField = (): HTMLInputElement | null =>
  container.querySelector<HTMLInputElement>(".actions input.address");

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const workerSays = async (type: string, message: string): Promise<void> => {
  act(() => {
    mockWorkerListeners.forEach((listener) =>
      listener({ data: { message, type } })
    );
  });
  await settle();
};

const generatePicture = async (): Promise<void> => {
  await click(button("Generate"));
  await workerSays("[generating]", "Generating (step 1/20)");
  await workerSays("", "");
};

const pickerAnswers = async (paths: null | string[]): Promise<void> => {
  const pending = mockPicks.shift();

  if (!pending) throw new Error("No file picker open");

  act(() => pending.resolve(paths));
  await settle();
};

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  const resolvers: (() => void)[] = [];
  const promise = new Promise<void>((resolve) => {
    resolvers.push(resolve);
  });

  return { promise, resolve: () => resolvers.forEach((end) => end()) };
};

const bytesOf = (blob: Blob): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () =>
      resolve(Buffer.from(reader.result as ArrayBuffer))
    );
    reader.addEventListener("error", () => reject(reader.error as Error));
    // oxlint-disable-next-line unicorn/prefer-blob-reading-methods -- jsdom's Blob has no arrayBuffer()
    reader.readAsArrayBuffer(blob);
  });

const letGo = async (name: string): Promise<void> => {
  const resume = mockWaiting.get(name);

  if (!resume) throw new Error(`The upload does not wait at ${name}`);

  mockWaiting.delete(name);
  act(() => resume());
  await settle();
};

const startUpload = async (plan: Plan = {}): Promise<void> => {
  mockPlan = plan;
  await render();
  await generatePicture();
  await click(button("Upload to Autonomi"));
};

const uploadAndPay = async (plan: Plan = {}): Promise<void> => {
  await startUpload(plan);
  await click(button("Pay"));
};

const storeItem = (): undefined | UploadItem =>
  uploadsSnapshot().current[0] ?? uploadsSnapshot().earlier[0];

const pressInStore = async (action: (id: string) => void): Promise<void> => {
  act(() => action(storeItem()?.id ?? ""));
  await settle();
};

describe("the Stable Diffusion window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockCurrentUser = USER;
    mockOffscreen = true;
    mockPlan = {};
    jest
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue(PNG_URL);
    Object.defineProperty(
      HTMLCanvasElement.prototype,
      "transferControlToOffscreen",
      { configurable: true, value: () => ({}) }
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: mockWriteText },
    });
    setUploadsStorage(mockFs);
  });

  afterEach(async () => {
    if (open) closeWindow();
    await settle();
    container.remove();
    mockWorkerListeners.length = 0;
    mockPicks.length = 0;
    mockMenuItems.length = 0;
    mockFiles.clear();
    mockStored.length = 0;
    mockWaiting.clear();
    mockRecovery.payments.length = 0;
    mockRecovery.settled = Promise.resolve();
    mockAdapterOptions = undefined;
    resetUploads();
    sessionStorage.clear();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe("under Connections that keep the OS off the internet", () => {
    afterEach(() => {
      act(() => resetSettings());
    });

    it.each(["autonomi", "none"])(
      "asks nothing of the generator under %s, which would download its model, and says why",
      async (level) => {
        loadSettings({ connections: level });
        await render();
        await click(button("Generate"));

        expect(canvasStatus()).toBe(INTERNET_OFF_TEXT);
        expect(mockWorker.postMessage).not.toHaveBeenCalled();
        expect(button("Generate").disabled).toBe(false);
      }
    );
  });

  describe("the bar under the picture", () => {
    it("is not there before a picture is drawn, and is once one is", async () => {
      await render();

      expect(query(".actions")).toBeNull();

      await click(button("Generate"));
      await workerSays("[generating]", "Generating (step 1/20)");

      expect(query(".actions")).toBeNull();

      await workerSays("", "");

      expect(findButton("Save image")).toBeDefined();
      expect(findButton("Upload to Autonomi")).toBeDefined();
    });

    it("has Save image on the left and Upload to Autonomi on the right, filling a row", async () => {
      await render();
      await generatePicture();

      const row = button("Save image").parentElement as HTMLElement;

      expect([...row.children]).toStrictEqual([
        button("Save image"),
        button("Upload to Autonomi"),
      ]);
      expect(getComputedStyle(row).display).toBe("flex");
      expect(getComputedStyle(button("Save image")).flexGrow).toBe("1");
      expect(getComputedStyle(button("Upload to Autonomi")).flexGrow).toBe("1");
    });

    it("is under the picture, the last thing in the window", async () => {
      await render();
      await generatePicture();

      const window = query(".actions")?.parentElement;

      expect(window?.lastElementChild).toBe(query(".actions"));
      expect(query(".actions")?.previousElementSibling).toBe(query(".image"));
    });

    it("waits while another picture is drawn", async () => {
      await render();
      await generatePicture();
      await click(button("Generate"));

      expect(button("Save image").disabled).toBe(true);
      expect(button("Upload to Autonomi").disabled).toBe(true);

      await workerSays("[generating]", "Generating (step 1/20)");
      await workerSays("", "");

      expect(button("Save image").disabled).toBe(false);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("has room in the window, whose default height grows by the bar's", () => {
      expect(processDirectory.StableDiffusion.defaultSize?.height).toBe(
        644 + ACTIONS_HEIGHT
      );
      expect(processDirectory.StableDiffusion.defaultSize?.width).toBe(538);
    });
  });

  describe("the Save image button", () => {
    it("opens the OS's save dialog in Pictures with a dated PNG name", async () => {
      await render();
      await generatePicture();
      await click(button("Save image"));

      expect(mockPickFile).toHaveBeenCalledTimes(1);
      expect(mockPicks[0].options).toStrictEqual({
        defaultName: expect.stringMatching(
          /^Stable Diffusion \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.png$/
        ) as string,
        directory: PICTURES,
        mode: "save",
        types: [".png"],
      });
    });

    it("writes the canvas's PNG to the path chosen, replacing a file the dialog asked about", async () => {
      await render();
      await generatePicture();
      await click(button("Save image"));
      await pickerAnswers([`${DOCUMENTS}/sky.png`]);

      expect(mockCreatePath).toHaveBeenCalledTimes(1);
      expect(mockCreatePath).toHaveBeenCalledWith(
        "sky.png",
        DOCUMENTS,
        PNG,
        undefined,
        true
      );
      expect(statusLine()).toBe(`Saved to ${DOCUMENTS}/sky.png`);
    });

    it("links the folder in the status line to File Explorer there", async () => {
      await render();
      await generatePicture();
      await click(button("Save image"));
      await pickerAnswers([`${DOCUMENTS}/sky.png`]);
      await click(button(DOCUMENTS));

      expect(mockOpen).toHaveBeenCalledWith("FileExplorer", { url: DOCUMENTS });
    });

    it("writes nothing when the dialog is cancelled, and says nothing new", async () => {
      await render();
      await generatePicture();
      await click(button("Save image"));
      await pickerAnswers(CANCELLED);

      expect(mockCreatePath).not.toHaveBeenCalled();
      expect(statusLine()).toBe("");
      expect(button("Save image").disabled).toBe(false);
    });

    it("says so when the file cannot be written", async () => {
      mockCreatePath.mockResolvedValueOnce("");
      await render();
      await generatePicture();
      await click(button("Save image"));
      await pickerAnswers([`${DOCUMENTS}/sky.png`]);

      expect(statusLine()).toBe("The picture could not be saved.");
    });

    it("keeps the buttons and Generate waiting while the dialog is open", async () => {
      await render();
      await generatePicture();
      await click(button("Save image"));

      expect(button("Save image").disabled).toBe(true);
      expect(button("Upload to Autonomi").disabled).toBe(true);
      expect(button("Generate").disabled).toBe(true);

      await pickerAnswers([`${DOCUMENTS}/sky.png`]);

      expect(button("Generate").disabled).toBe(false);
    });
  });

  describe("the Upload to Autonomi button", () => {
    it("connects a wallet first when none is, then goes on", async () => {
      mockCurrentUser = "";
      await startUpload();

      expect(mockConnectWallet).toHaveBeenCalledTimes(1);
      expect(mockConnectWallet.mock.invocationCallOrder[0]).toBeLessThan(
        mockLease.mock.invocationCallOrder[0]
      );
      expect(findButton("Pay")).toBeDefined();
    });

    it("shows no Cancel while the wallet's own window asks to connect", async () => {
      mockCurrentUser = "";
      mockConnectWallet.mockReturnValueOnce(
        new Promise(() => {
          // empty
        })
      );
      await startUpload();

      expect(statusLine()).toBe("Connect your wallet in its window…");
      expect(findButton("Cancel")).toBeUndefined();
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("starts nothing when the window closed while the wallet asked to connect", async () => {
      const wallet: { answer?: (user: string) => void } = {};

      mockCurrentUser = "";
      mockConnectWallet.mockReturnValueOnce(
        new Promise((resolve) => {
          wallet.answer = resolve;
        })
      );
      await startUpload();
      closeWindow();
      act(() => wallet.answer?.(USER));
      await settle();

      expect(mockLease).not.toHaveBeenCalled();
      expect(mockClient.upload).not.toHaveBeenCalled();
    });

    it("asks no wallet to connect when one is", async () => {
      await startUpload();

      expect(mockConnectWallet).not.toHaveBeenCalled();
      expect(findButton("Pay")).toBeDefined();
    });

    it("uploads nothing when the user does not connect a wallet, and says why", async () => {
      mockCurrentUser = "";
      mockConnectWallet.mockRejectedValueOnce(
        new Error("The connection request was rejected.", {
          cause: { code: 4001 },
        })
      );
      await startUpload();

      expect(statusLine()).toBe(CONNECT_WALLET_TEXT);
      expect(mockLease).not.toHaveBeenCalled();
      expect(mockAdapterOptions).toBeUndefined();
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("says what is missing when there is no wallet to connect", async () => {
      mockCurrentUser = "";
      mockConnectWallet.mockRejectedValueOnce(
        new Error(
          "MetaMask was not detected. Install the MetaMask extension, then reload this page."
        )
      );
      await startUpload();

      expect(statusLine()).toBe(
        `${CONNECT_WALLET_TEXT} MetaMask was not detected. Install the MetaMask extension, then reload this page.`
      );
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("uploads the canvas's PNG, the bytes Save writes, as stable-diffusion.png", async () => {
      await startUpload();

      const [[input, options]] = mockClient.upload.mock.calls;

      await expect(bytesOf(input)).resolves.toStrictEqual(PNG);
      expect(input.type).toBe("image/png");
      expect(options).toMatchObject({
        contentType: "image/png",
        name: "stable-diffusion.png",
      });
    });

    it("uploads nothing when the canvas gives no PNG, and says so", async () => {
      await render();
      await generatePicture();
      jest
        .spyOn(HTMLCanvasElement.prototype, "toDataURL")
        .mockReturnValueOnce("data:,")
        .mockImplementationOnce(() => {
          throw new DOMException(
            "The canvas cannot be read",
            "InvalidStateError"
          );
        });
      await click(button("Upload to Autonomi"));

      expect(statusLine()).toBe(UNREADABLE_TEXT);

      await click(button("Upload to Autonomi"));

      expect(statusLine()).toBe(UNREADABLE_TEXT);
      expect(mockLease).not.toHaveBeenCalled();
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("shows the price, public for good, with Pay and Cancel, before the wallet is asked", async () => {
      await startUpload();

      expect(statusLine()).toBe(
        `Uploading costs 0.0003 ANT. Pay and upload?PayCancel${PUBLIC_NOTE}`
      );
      expect(button("Pay").title).toBe("300000000000000 attos");
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStored).toStrictEqual([]);
    });

    it("pays nothing and uploads nothing when the price is cancelled", async () => {
      await startUpload();
      await click(button("Cancel"));

      expect(statusLine()).toBe(CANCELLED_TEXT);
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStored).toStrictEqual([]);
      expect(mockRelease).toHaveBeenCalledTimes(1);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("pays from the wallet and uploads once Pay is pressed", async () => {
      await uploadAndPay();

      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(mockStored).toStrictEqual(["stable-diffusion.png"]);
      expect(statusLine()).toBe("Uploaded. Address:CopyOpen");
      expect(addressField()?.value).toBe(ADDRESS);
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });

    it("says each step, with Cancel while it runs", async () => {
      await startUpload({ pauses: ["connecting", "wallet", "storing"] });

      expect(statusLine()).toBe(`${CONNECTING_TEXT}Cancel`);

      await letGo("connecting");
      await click(button("Pay"));

      expect(statusLine()).toBe(`${APPROVE_PAYMENT_TEXT}Cancel`);

      await letGo("wallet");

      expect(statusLine()).toBe("Uploading: 1 of 2 records stored…Cancel");

      await letGo("storing");

      expect(statusLine()).toBe("Uploaded. Address:CopyOpen");
    });

    it("asks to refuse in the wallet once stopping, with no second Cancel", async () => {
      const walletAnswer = deferred();

      await uploadAndPay({ pauses: ["wallet"] });
      mockRecovery.settled = walletAnswer.promise;
      await click(button("Cancel"));

      expect(statusLine()).toBe(STOPPING_IN_WALLET_TEXT);
      expect(findButton("Cancel")).toBeUndefined();

      act(() => walletAnswer.resolve());
      await settle();

      expect(statusLine()).toBe(CANCELLED_TEXT);
    });

    it("stops with Cancel before the payment: nothing paid, the lease let go", async () => {
      await startUpload({ pauses: ["quoting"] });
      await click(button("Cancel"));

      expect(statusLine()).toBe(CANCELLED_TEXT);
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });

    it("stops with Cancel while connecting, with no lease taken", async () => {
      await startUpload({ pauses: ["connecting"] });
      await click(button("Cancel"));

      expect(statusLine()).toBe(CANCELLED_TEXT);
      expect(mockLease.mock.calls[0][0]?.signal?.aborted).toBe(true);
      expect(mockRelease).not.toHaveBeenCalled();
    });

    it("keeps a paid upload stopped with Cancel, for Resume or Discard", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));

      expect(statusLine()).toBe(`${STOPPED_PAID_TEXT}ResumeDiscard`);
      expect(mockRecovery.discard).not.toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalledTimes(1);
      expect(button("Upload to Autonomi").disabled).toBe(true);
    });

    it("finishes a paid upload with Resume", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      mockPlan = {};
      await click(button("Resume"));

      expect(mockClient.resumeUpload.mock.calls[0][0]).toBe(mockRecovery);
      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(statusLine()).toBe("Uploaded. Address:CopyOpen");
      expect(mockRelease).toHaveBeenCalledTimes(2);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("lets a paid upload go with Discard, and says it is not refunded", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      await click(button("Discard"));

      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(statusLine()).toBe(DISCARDED_TEXT);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("keeps Generate and the buttons waiting while it runs", async () => {
      await startUpload();

      expect(button("Generate").disabled).toBe(true);
      expect(button("Save image").disabled).toBe(true);
      expect(button("Upload to Autonomi").disabled).toBe(true);

      await click(button("Cancel"));

      expect(button("Generate").disabled).toBe(false);
    });
  });

  describe("an uploaded picture", () => {
    it("has its address in a field to select, and a Copy button that copies it", async () => {
      await uploadAndPay();

      expect(addressField()?.readOnly).toBe(true);
      expect(getComputedStyle(addressField() as Element).fontFamily).toBe(
        "monospace"
      );

      await click(button("Copy"));

      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(findButton("Copied")).toBeDefined();
    });

    it("says so when copying is refused, so the address can be copied by hand", async () => {
      mockWriteText.mockRejectedValueOnce(new Error("NotAllowedError"));
      await uploadAndPay();
      await click(button("Copy"));

      expect(statusLine()).toBe(
        `Uploaded. Address:CopyOpen${COPY_REFUSED_TEXT}`
      );
      expect(addressField()?.value).toBe(ADDRESS);
    });

    it("keeps its address on show when the record cannot be written", async () => {
      mockWriteFile.mockRejectedValueOnce(new Error("The storage is full"));
      await uploadAndPay();

      expect(statusLine()).toBe(
        `Uploaded. Address:CopyOpen${NOT_RECORDED_TEXT}`
      );
      expect(addressField()?.value).toBe(ADDRESS);
    });

    it("opens in the Autonomi Browser with Open", async () => {
      await uploadAndPay();
      await click(button("Open"));

      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
        url: ADDRESS,
      });
    });

    it("is noted in a new Autonomi uploads.md in Documents", async () => {
      await uploadAndPay();

      const [heading, , line, end] = (
        mockFiles.get(AUTONOMI_UPLOADS_RECORD) ?? ""
      ).split("\n");

      expect(AUTONOMI_UPLOADS_RECORD).toBe(`${DOCUMENTS}/Autonomi uploads.md`);
      expect(heading).toBe("# Autonomi uploads");
      expect(line).toMatch(RECORD_LINE);
      expect(end).toBe("");
      expect(mockUpdateFolder).toHaveBeenCalledWith(
        DOCUMENTS,
        "Autonomi uploads.md"
      );
    });

    it("is added to the end of an Autonomi uploads.md already there", async () => {
      mockFiles.set(
        AUTONOMI_UPLOADS_RECORD,
        "# Autonomi uploads\n\n- earlier\n"
      );
      await uploadAndPay();

      const lines = (mockFiles.get(AUTONOMI_UPLOADS_RECORD) ?? "").split("\n");

      expect(lines.slice(0, 3)).toStrictEqual([
        "# Autonomi uploads",
        "",
        "- earlier",
      ]);
      expect(lines[3]).toMatch(RECORD_LINE);
      expect(lines).toHaveLength(5);
    });

    it("is noted even when the window closes once it is paid for", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      closeWindow();
      await letGo("storing");

      expect(mockStored).toStrictEqual(["stable-diffusion.png"]);
      expect(mockFiles.get(AUTONOMI_UPLOADS_RECORD)).toContain(ADDRESS);
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });
  });

  describe("a failed upload", () => {
    it("says the wallet refused the payment, and lets the lease go", async () => {
      await uploadAndPay({ walletRefuses: true });

      expect(statusLine()).toBe(REFUSED_TEXT);
      expect(mockStored).toStrictEqual([]);
      expect(mockRelease).toHaveBeenCalledTimes(1);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("says the network could not be reached", async () => {
      await startUpload({
        leaseFails: Object.assign(new Error("x"), {
          name: "AutonomiDownloadError",
          reason: "unreachable",
        }),
      });

      expect(statusLine()).toBe(UNREACHABLE_TEXT);
      expect(mockRelease).not.toHaveBeenCalled();
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("gives the network's reason before the payment, and lets the lease go", async () => {
      await startUpload({
        failBeforePayment: Object.assign(
          new Error("File upload failed: Quote collection timed out after 30s"),
          { code: "UPLOAD_FAILED" }
        ),
      });

      expect(statusLine()).toBe(
        "The upload failed: Quote collection timed out after 30s."
      );
      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });

    it("offers Resume when it fails after the payment", async () => {
      await uploadAndPay({
        failAfterPayment: Object.assign(
          new Error("File upload failed: no peers"),
          { code: "UPLOAD_FAILED" }
        ),
      });

      expect(statusLine()).toBe(
        `The upload failed: no peers. ${RESUME_PAID_TEXT}ResumeDiscard`
      );
      expect(mockRecovery.discard).not.toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });

    it("keeps the picture", async () => {
      await uploadAndPay({ walletRefuses: true });

      expect(query("canvas")).not.toBeNull();
      expect(button("Save image").disabled).toBe(false);
    });
  });

  describe("closing the window", () => {
    it("lets the Resume of a paid upload finish, and records it", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      await click(button("Resume"));
      closeWindow();
      await letGo("storing");

      expect(mockStored).toStrictEqual(["stable-diffusion.png"]);
      expect(mockFiles.get(AUTONOMI_UPLOADS_RECORD)).toContain(ADDRESS);
      expect(mockRecovery.discard).not.toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalledTimes(2);
    });

    it("declines a new price a Resume meets after it, paying nothing more", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      mockRecovery.payments.length = 0;
      mockPlan = { pauses: ["quoting"] };
      await click(button("Resume"));
      closeWindow();
      await letGo("quoting");

      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(mockStored).toStrictEqual([]);
      expect(mockRelease).toHaveBeenCalledTimes(2);
    });

    it("declines the new price a Resume shows, paying nothing more", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      mockRecovery.payments.length = 0;
      mockPlan = {};
      await click(button("Resume"));

      expect(findButton("Pay")).toBeDefined();

      closeWindow();
      await settle();

      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(mockStored).toStrictEqual([]);
      expect(mockRelease).toHaveBeenCalledTimes(2);
    });

    it("stops an upload not yet at its price at once, with no lease taken", async () => {
      await startUpload({ pauses: ["connecting"] });
      closeWindow();
      await settle();

      expect(mockLease.mock.calls[0][0]?.signal?.aborted).toBe(true);
      expect(mockRelease).not.toHaveBeenCalled();
      expect(storeItem()?.state).toBe("cancelled");
    });

    it("at the price pays nothing and lets the lease go", async () => {
      await startUpload();
      closeWindow();
      await settle();

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStored).toStrictEqual([]);
      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });
  });

  describe("the canvas's context menu", () => {
    it("still saves to the desktop under the prompt's name", async () => {
      await render();
      await generatePicture();
      act(() => {
        query("canvas")?.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
        );
      });

      expect(mockMenuItems.map(({ label }) => label)).toStrictEqual([
        "Save to desktop",
        "Set as background",
      ]);

      act(() => {
        mockMenuItems[0].action?.();
      });
      await settle();

      expect(mockCreatePath).toHaveBeenCalledWith(
        `${PROMPT}.png`,
        DESKTOP_PATH,
        PNG,
        undefined,
        false
      );
    });
  });

  describe("the status line under a new picture", () => {
    it("starts clean after a save, from the moment the new picture is asked for", async () => {
      await render();
      await generatePicture();
      await click(button("Save image"));
      await pickerAnswers([`${DOCUMENTS}/sky.png`]);

      expect(statusLine()).toBe(`Saved to ${DOCUMENTS}/sky.png`);

      await click(button("Generate"));

      expect(statusLine()).toBe("");

      await workerSays("", "");

      expect(statusLine()).toBe("");
    });

    it("starts clean after an uploaded picture's address, or a message", async () => {
      await uploadAndPay();
      await generatePicture();

      expect(addressField()).toBeNull();
      expect(statusLine()).toBe("");

      mockCurrentUser = "";
      mockConnectWallet.mockRejectedValueOnce(new Error("No wallet here."));
      await click(button("Upload to Autonomi"));
      await generatePicture();

      expect(statusLine()).toBe("");
    });

    it("keeps a paid upload's Resume and Discard, and a new picture may be made meanwhile", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));

      expect(button("Generate").disabled).toBe(false);

      await generatePicture();

      expect(statusLine()).toBe(`${EARLIER_PAID_TEXT}ResumeDiscard`);
      expect(button("Save image").disabled).toBe(true);
      expect(button("Upload to Autonomi").disabled).toBe(true);
    });

    it("keeps Generate and the buttons waiting while Resume runs", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      mockPlan = { pauses: ["storing"] };
      await click(button("Resume"));

      expect(button("Generate").disabled).toBe(true);
      expect(button("Save image").disabled).toBe(true);

      await letGo("storing");

      expect(button("Generate").disabled).toBe(false);
      expect(statusLine()).toBe("Uploaded. Address:CopyOpen");
    });

    it("says it was the earlier picture that Resume uploaded", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      await generatePicture();
      mockPlan = {};
      await click(button("Resume"));

      expect(statusLine()).toBe(
        "The earlier picture uploaded. Address:CopyOpen"
      );
      expect(mockClient.resumeUpload.mock.calls[0][0]).toBe(mockRecovery);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("keeps the offer within reach when the new picture cannot be made", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      await click(button("Generate"));
      await workerSays("[error]", "Error: GPU device lost");
      await workerSays("", "");

      expect(findButton("Resume")).toBeDefined();
      expect(button("Save image").disabled).toBe(true);

      await click(button("Discard"));

      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(query(".actions")).toBeNull();
    });
  });

  describe("a picture that could not be made", () => {
    it("ends as failed when the generator logged an error: no bar, the error shown, Generate free", async () => {
      await render();
      await click(button("Generate"));
      await workerSays("[init]", "Initialize GPU device: WebGPU - apple");
      await workerSays("[error]", "TypeError: Failed to fetch");
      await workerSays("", "");

      expect(query(".actions")).toBeNull();
      expect(canvasStatus()).toBe(
        "Could not generate the picture: the model's files could not be downloaded."
      );
      expect(button("Generate").disabled).toBe(false);
      expect(query("canvas")?.getAttribute("aria-label")).toBe(
        "Generated image"
      );
    });

    it("takes the bar of an earlier picture away when the next run fails", async () => {
      await render();
      await generatePicture();
      await click(button("Generate"));
      await workerSays("[error]", "Error: GPU device lost");
      await workerSays("", "");

      expect(query(".actions")).toBeNull();
      expect(canvasStatus()).toBe(
        "Could not generate the picture: GPU device lost."
      );

      act(() => {
        query("canvas")?.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
        );
      });

      expect(mockMenuItems.every(({ disabled }) => disabled)).toBe(true);
    });

    it("says the first error of the run, and is gone with the next good run", async () => {
      await render();
      await click(button("Generate"));
      await workerSays("[error]", "This browser env do not support WebGPU");
      await workerSays("[error]", "Error: Find an error initializing WebGPU");
      await workerSays("", "");

      expect(canvasStatus()).toBe(
        "Could not generate the picture: This browser env do not support WebGPU."
      );

      await generatePicture();

      expect(canvasStatus()).toBe("");
      expect(query(".actions")).not.toBeNull();
    });

    it("keeps Generate waiting until the run ends, even before its first word", async () => {
      await render();
      await click(button("Generate"));

      expect(button("Generate").disabled).toBe(true);

      await workerSays("", "");

      expect(button("Generate").disabled).toBe(false);
    });

    it("ends as failed in the page too, where the generator runs without OffscreenCanvas", async () => {
      mockOffscreen = false;
      mockRunInPage.mockImplementationOnce(() => {
        window.tvmjsGlobalEnv.logger("[error]", "TypeError: Failed to fetch");

        return Promise.resolve();
      });
      await render();
      await click(button("Generate"));

      expect(query(".actions")).toBeNull();
      expect(canvasStatus()).toBe(
        "Could not generate the picture: the model's files could not be downloaded."
      );
      expect(button("Generate").disabled).toBe(false);
    });

    it("ends a run in the page that throws as failed, and a good one with a picture", async () => {
      mockOffscreen = false;
      mockRunInPage.mockRejectedValueOnce(
        new Error("The scripts did not load")
      );
      await render();
      await click(button("Generate"));

      expect(canvasStatus()).toBe(
        "Could not generate the picture: The scripts did not load."
      );

      await click(button("Generate"));

      expect(canvasStatus()).toBe("");
      expect(query(".actions")).not.toBeNull();
    });
  });

  describe("the sentence for a picture that could not be made", () => {
    it("says plainly that the model could not be downloaded, in any browser's words", () => {
      for (const error of [
        "TypeError: Failed to fetch",
        "TypeError: NetworkError when attempting to fetch resource.",
        "TypeError: Load failed",
      ]) {
        expect(generationFailureText(error)).toBe(
          "Could not generate the picture: the model's files could not be downloaded."
        );
      }
    });

    it("gives other errors without their class name, short, as a sentence", () => {
      expect(generationFailureText("Error: GPU device lost")).toBe(
        "Could not generate the picture: GPU device lost."
      );
      expect(generationFailureText("RangeError: Error: too big!")).toBe(
        "Could not generate the picture: too big!"
      );
      expect(generationFailureText("")).toBe("Could not generate the picture.");
      expect(generationFailureText(`Error: ${"x".repeat(500)}`)).toHaveLength(
        "Could not generate the picture: ".length + 200
      );
    });
  });

  describe("the upload in the uploads store", () => {
    it("is Stable Diffusion's, through the price, the payment and the storing", async () => {
      await startUpload({ pauses: ["wallet", "storing"] });

      expect(storeItem()).toMatchObject({
        name: "stable-diffusion.png",
        size: PNG.length,
        source: "Stable Diffusion",
        state: "awaitingConfirmation",
      });

      await click(button("Pay"));

      expect(storeItem()?.state).toBe("paying");
      expect(storeItem()?.cost).toBeUndefined();

      await letGo("wallet");

      expect(storeItem()).toMatchObject({
        cost: { atto: "300000000000000", text: "0.0003 ANT" },
        progress: { done: 1, total: 2 },
        state: "uploading",
      });

      await letGo("storing");

      expect(storeItem()).toMatchObject({
        address: ADDRESS,
        state: "uploaded",
      });
    });

    it("is stopped by the upload widget's Cancel as by its own", async () => {
      await startUpload({ pauses: ["connecting"] });
      await pressInStore(cancelUpload);

      expect(statusLine()).toBe(CANCELLED_TEXT);
      expect(mockLease.mock.calls[0][0]?.signal?.aborted).toBe(true);
      expect(storeItem()?.state).toBe("cancelled");
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("writes its line in the record and its entry in the history as it finishes", async () => {
      await loadUploadsHistory();
      await uploadAndPay();

      const [entry] = JSON.parse(
        mockFiles.get(AUTONOMI_UPLOADS_HISTORY) ?? "[]"
      ) as UploadItem[];

      expect(mockFiles.get(AUTONOMI_UPLOADS_RECORD)?.split("\n")[2]).toMatch(
        RECORD_LINE
      );
      expect(entry).toMatchObject({
        address: ADDRESS,
        cost: { atto: "300000000000000", text: "0.0003 ANT" },
        name: "stable-diffusion.png",
        source: "Stable Diffusion",
        state: "uploaded",
      });
    });

    it("is resumed from the Uploads window through this window, which says how it went", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      mockPlan = {};
      await pressInStore(resumeUpload);

      expect(mockClient.resumeUpload.mock.calls[0][0]).toBe(mockRecovery);
      expect(statusLine()).toBe("Uploaded. Address:CopyOpen");
      expect(uploadsSnapshot().current).toStrictEqual([]);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("is discarded from the Uploads window, and this window says so", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      await pressInStore(discardUpload);

      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(statusLine()).toBe(DISCARDED_TEXT);
      expect(findButton("Resume")).toBeUndefined();
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("stays in the store when the window closes, for the Uploads window's Resume with what was paid", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      closeWindow();
      await settle();

      expect(storeItem()?.state).toBe("retained");
      expect(mockRecovery.discard).not.toHaveBeenCalled();

      mockPlan = {};
      await pressInStore(resumeUpload);

      expect(storeItem()?.state).toBe("uploaded");
      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(mockFiles.get(AUTONOMI_UPLOADS_RECORD)).toContain(ADDRESS);
    });

    it("pays nothing more when the Uploads window's Resume meets a new price after the window closed", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      await click(button("Cancel"));
      closeWindow();
      mockRecovery.payments.length = 0;
      mockPlan = {};
      await pressInStore(resumeUpload);

      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(mockStored).toStrictEqual([]);
      expect(mockRelease).toHaveBeenCalledTimes(2);
    });
  });

  describe("the name offered for a picture", () => {
    it("is Stable Diffusion and the local date and time, without colons", () => {
      expect(defaultImageName(new Date(2026, 9, 11, 1, 2, 3))).toBe(
        "Stable Diffusion 2026-10-11 01.02.03.png"
      );
      expect(defaultImageName(new Date(2026, 11, 31, 23, 59, 59))).toBe(
        "Stable Diffusion 2026-12-31 23.59.59.png"
      );
    });
  });
});
