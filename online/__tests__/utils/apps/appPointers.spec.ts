import { createHash, webcrypto } from "crypto";
import type * as AntCoreModule from "utils/apps/antCore";
import {
  appPointerKeys,
  isPointerId,
  newPointerId,
  saveAppPointerVersion,
} from "utils/apps/appPointers";
import type * as ListKeyModule from "utils/apps/listKey";
import type * as ListPointerModule from "utils/apps/listPointer";
import { fileSaveTexts } from "utils/apps/listPointer";


const WALLET_SEED = Uint8Array.from({ length: 32 }, (_, index) => index);
const FILE = "c".repeat(64);
const ID = "0123456789abcdef0123456789abcdef";

const mockPublish = jest.fn<
  ReturnType<typeof ListPointerModule.publishList>,
  Parameters<typeof ListPointerModule.publishList>
>();

jest.mock<Partial<typeof ListKeyModule>>("utils/apps/listKey", () => ({
  deriveListKeys: () =>
    Promise.resolve({
      listKey: {} as CryptoKey,
      ownerSeed: Uint8Array.from(WALLET_SEED),
      pointerAddress: "a".repeat(64),
      wallet: "0xabc",
    }),
}));
jest.mock<Partial<typeof AntCoreModule>>("utils/apps/antCore", () => ({
  loadAntCore: () =>
    Promise.resolve({
      glue: {
        pointerAddress: (seed: Uint8Array) =>
          createHash("sha256").update(seed).digest("hex"),
      },
    } as unknown as Awaited<ReturnType<typeof AntCoreModule.loadAntCore>>),
}));
jest.mock<Partial<typeof ListPointerModule>>("utils/apps/listPointer", () => ({
  ...jest.requireActual<typeof ListPointerModule>("utils/apps/listPointer"),
  publishList: (...args) => mockPublish(...args),
}));

const pointerOf = async (app: string, id: string): Promise<string> =>
  (await appPointerKeys(app, id)).pointerAddress;

describe("an app's own pointers", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: webcrypto,
    });
  });

  it("are the same for the same app and document, and another for another app or document", async () => {
    const paint = await pointerOf("paint", ID);

    await expect(pointerOf("paint", ID)).resolves.toBe(paint);
    expect(
      new Set([
        paint,
        await pointerOf("tinymce", ID),
        await pointerOf("paint", "f".repeat(32)),
        "a".repeat(64),
      ]).size
    ).toBe(4);
    expect([isPointerId(newPointerId()), isPointerId("nope")]).toStrictEqual([
      true,
      false,
    ]);
  });

  it("save a version behind the pointer through the pointer writer, named for the app, and say why one was not", async () => {
    mockPublish.mockResolvedValueOnce({
      counter: "1",
      listAddress: FILE,
      status: "published",
    });

    const saved = await saveAppPointerVersion({
      appId: "paint",
      appName: "Paint",
      bytes: Uint8Array.from([1, 2, 3]),
      confirm: () => Promise.resolve(true),
      contentType: "image/png",
      id: ID,
      name: "cat.png",
      signal: new AbortController().signal,
    });

    expect(saved).toStrictEqual({
      address: FILE,
      id: ID,
      pointer: (await appPointerKeys("paint", ID)).pointerAddress,
    });
    expect(mockPublish.mock.calls[0][3]).toStrictEqual({
      contentType: "image/png",
      fileName: "cat.png",
      source: "Paint",
      texts: fileSaveTexts("cat.png"),
    });

    mockPublish.mockResolvedValueOnce({
      paid: false,
      status: "cancelled",
      text: "Saving cat.png was cancelled. Nothing was paid.",
    });

    await expect(
      saveAppPointerVersion({
        appId: "paint",
        appName: "Paint",
        bytes: Uint8Array.from([1, 2, 3]),
        confirm: () => Promise.resolve(false),
        contentType: "image/png",
        name: "cat.png",
        signal: new AbortController().signal,
      })
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
