import type * as WallpaperModule from "components/system/Desktop/Wallpapers/StableDiffusion";


type Posted = { message: string; type: string };

const mockRun = jest.fn<Promise<void>, []>();

jest.mock<Partial<typeof WallpaperModule>>(
  "components/system/Desktop/Wallpapers/StableDiffusion",
  () => ({
    libs: ["/System/tvm/tvmjs_runtime.wasi.js"],
    runStableDiffusion: () => mockRun(),
  })
);

const posted: Posted[] = [];
const importScripts = jest.fn();

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const generate = async (): Promise<void> => {
  globalThis.dispatchEvent(
    new MessageEvent("message", {
      data: { canvas: {}, config: { prompts: [["a cat", ""]] } },
    })
  );
  await tick();
};

describe("the Stable Diffusion worker", () => {
  beforeAll(async () => {
    Object.defineProperty(globalThis, "postMessage", {
      configurable: true,
      value: (message: Posted) => posted.push(message),
      writable: true,
    });
    Object.defineProperty(globalThis, "importScripts", {
      configurable: true,
      value: importScripts,
      writable: true,
    });
    jest.spyOn(console, "info").mockReturnValue();
    await import("components/apps/StableDiffusion/sd.worker");
    globalThis.dispatchEvent(new MessageEvent("message", { data: "init" }));
  });

  afterEach(() => {
    posted.length = 0;
    mockRun.mockReset();
  });

  it("loads the generator's scripts when it starts", () => {
    expect(importScripts).toHaveBeenCalledWith(
      "/System/tvm/tvmjs_runtime.wasi.js"
    );
  });

  it("posts the generator's messages, then the empty last word", async () => {
    mockRun.mockImplementationOnce(() => {
      globalThis.tvmjsGlobalEnv.logger("[generating]", "Generating image");

      return Promise.resolve();
    });
    await generate();

    expect(posted).toStrictEqual([
      { message: "Generating image", type: "[generating]" },
      { message: "", type: "" },
    ]);
  });

  it("ends a run that throws with its error, then the last word", async () => {
    mockRun.mockRejectedValueOnce(
      new TypeError("tvmjsGlobalEnv.asyncOnGenerate is not a function")
    );
    await generate();

    expect(posted).toStrictEqual([
      {
        message: "TypeError: tvmjsGlobalEnv.asyncOnGenerate is not a function",
        type: "[error]",
      },
      { message: "", type: "" },
    ]);
  });
});
