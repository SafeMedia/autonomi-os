import type * as AppPointersModule from "utils/apps/appPointers";
import { type BridgeHost, createBridgeHost } from "utils/apps/bridgeHost";
import {
  type AppManifest,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import { type BridgeResponse, type PortMessage } from "utils/apps/protocol";
import { loadSettings, resetSettings } from "utils/settings";
import type * as Wallet from "utils/wallet";


const POINTER = "b".repeat(64);
const FILE = "c".repeat(64);
const ID = "0123456789abcdef0123456789abcdef";
const MANIFEST = ((): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "paint",
    name: "Paint",
    permissions: [{ key: "autonomi.read" }, { key: "autonomi.upload" }],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
})();

const mockSave = jest.fn<
  ReturnType<typeof AppPointersModule.saveAppPointerVersion>,
  Parameters<typeof AppPointersModule.saveAppPointerVersion>
>();
const mockResolve = jest.fn<Promise<string | undefined>, [string]>();
const mockAsk = jest.fn(
  (_question: { cost: { text: string }; name: string; size: number }) =>
    Promise.resolve(true)
);

jest.mock<Partial<typeof AppPointersModule>>("utils/apps/appPointers", () => ({
  ...jest.requireActual<typeof AppPointersModule>("utils/apps/appPointers"),
  resolvePointerAddress: (address: string) => mockResolve(address),
  saveAppPointerVersion: (save) => mockSave(save),
}));
jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  getCurrentUser: () => "0xabc",
}));

class FakePort extends EventTarget {
  public closed = false;

  public other?: FakePort;

  public sent: { message: unknown; transfer: Transferable[] }[] = [];

  public close(): void {
    this.closed = true;
  }

  public postMessage(message: unknown, transfer: Transferable[] = []): void {
    if (this.closed) throw new Error("port is closed");

    this.sent.push({ message, transfer });

    const { other } = this;

    if (other && !other.closed) {
      setTimeout(() => {
        other.dispatchEvent(new MessageEvent("message", { data: message }));
      }, 0);
    }
  }

  public started = false;

  public start(): void {
    this.started = true;
  }
}

const tick = (ms = 2): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const hosts: BridgeHost[] = [];

const ALL_GRANTS: Grants = { "autonomi.read": true, "autonomi.upload": true };

const harness = (
  grants = ALL_GRANTS
): ((method: string, params?: unknown) => Promise<BridgeResponse>) => {
  const app = new FakePort();
  const os = new FakePort();

  app.other = os;
  os.other = app;
  hosts.push(
    createBridgeHost({
      app: { grants, identity: MANIFEST.id, manifest: MANIFEST },
      callbacks: {
        close: jest.fn(),
        setPeekImage: jest.fn(),
        setTitle: jest.fn(),
        terminate: jest.fn(),
      },
      osOrigin: "https://os.example",
      port: os as unknown as MessagePort,
      services: {
        autonomi: { askPrice: mockAsk },
        readPackFile: () => Promise.resolve(undefined),
        storage: {
          get: () => Promise.resolve(undefined),
          keys: () => Promise.resolve([]),
          remove: () => Promise.resolve(0),
          set: () => Promise.resolve(0),
          size: () => Promise.resolve(0),
        },
      },
      ui: {
        alert: jest.fn(),
        confirm: jest.fn(() => true),
        hasUserActivation: () => true,
        openUrl: jest.fn(),
        prompt: jest.fn(() => ""),
        saveFile: jest.fn(),
        writeClipboard: () => Promise.resolve(),
      },
    })
  );

  let nextId = 1;

  return async (method, params) => {
    const id = nextId;

    nextId += 1;
    app.postMessage({ id, method, params, type: "request" });

    for (let round = 0; round < 300; round += 1) {
      const response = os.sent
        .map(({ message }) => message as PortMessage)
        .find(
          (message): message is BridgeResponse =>
            message.type === "response" && message.id === id
        );

      if (response) return response;
      // eslint-disable-next-line no-await-in-loop
      await tick();
    }

    throw new Error("no response");
  };
};

describe("an app's own pointers on Autonomi", () => {
  beforeEach(() => {
    resetSettings();
    loadSettings({});
    mockSave.mockImplementation(async ({ confirm, id }) => {
      await confirm({
        kind: "backup",
        list: { atto: "5", text: "5 attos" },
        pointer: { atto: "2", text: "2 attos" },
        total: { atto: "7", text: "7 attos" },
      });

      return { address: FILE, id: id ?? ID, pointer: POINTER };
    });
  });

  afterEach(() => {
    hosts.splice(0).forEach((host) => host.dispose());
    jest.clearAllMocks();
  });

  it("saves a version behind the document's pointer, the app's own, its price put to the user in the OS first", async () => {
    const request = harness();
    const response = await request("autonomi.pointer.update", {
      bytes: Uint8Array.from([1, 2, 3]).buffer,
      contentType: "image/png",
      id: ID,
      name: "cat.png",
    });

    expect(response).toMatchObject({
      result: { address: FILE, id: ID, pointer: POINTER },
    });
    expect(mockSave.mock.calls[0][0]).toMatchObject({
      appId: "paint",
      appName: "Paint",
      contentType: "image/png",
      id: ID,
      name: "cat.png",
    });
    expect(mockAsk.mock.calls[0][0]).toMatchObject({
      cost: { text: "7 attos" },
      name: "cat.png",
      size: 3,
    });
  });

  it("makes a new pointer for create, and refuses an update without the document's id", async () => {
    const request = harness();

    await expect(
      request("autonomi.pointer.create", {
        bytes: Uint8Array.from([1, 2, 3]).buffer,
        name: "new.png",
      })
    ).resolves.toMatchObject({ result: { pointer: POINTER } });
    expect(mockSave.mock.calls[0][0].id).toBeUndefined();
    await expect(
      request("autonomi.pointer.update", {
        bytes: Uint8Array.from([1, 2, 3]).buffer,
        name: "new.png",
      })
    ).resolves.toMatchObject({ error: { code: "bad-request" } });
  });

  it("still saves after a save refused for its requestId", async () => {
    const request = harness();

    await expect(
      request("autonomi.pointer.create", {
        bytes: Uint8Array.from([1, 2, 3]).buffer,
        name: "new.png",
        requestId: "bad id!",
      })
    ).resolves.toMatchObject({ error: { code: "bad-request" } });
    await expect(
      request("autonomi.pointer.create", {
        bytes: Uint8Array.from([1, 2, 3]).buffer,
        name: "new.png",
      })
    ).resolves.toMatchObject({ result: { pointer: POINTER } });
  });

  it("refuses to save for an app without autonomi.upload, and reads a pointer for one with autonomi.read", async () => {
    const request = harness({ "autonomi.read": true });

    mockResolve.mockResolvedValueOnce(FILE).mockResolvedValueOnce(undefined);

    await expect(
      request("autonomi.pointer.update", {
        bytes: Uint8Array.from([1, 2, 3]).buffer,
        id: ID,
        name: "x.png",
      })
    ).resolves.toMatchObject({ error: { code: "denied" } });
    await expect(
      request("autonomi.pointer.resolve", { address: POINTER })
    ).resolves.toMatchObject({ result: { address: FILE } });
    await expect(
      request("autonomi.pointer.resolve", { address: POINTER })
    ).resolves.toMatchObject({ error: { code: "not-found" } });
    expect(mockSave).not.toHaveBeenCalled();
  });
});
