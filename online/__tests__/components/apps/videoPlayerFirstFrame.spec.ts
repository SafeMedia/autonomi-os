import {
  FIRST_FRAME_TIMEOUT_MS,
  firstFrame,
} from "components/apps/VideoPlayer/functions";


let probe: HTMLVideoElement | undefined;
let load: jest.SpyInstance;

const probeOf = (): HTMLVideoElement => {
  if (!probe) throw new Error("No video element was made");

  return probe;
};

const cancelled = (): Error =>
  Object.assign(new Error("Opening the video was cancelled"), {
    name: "AbortError",
  });

describe("the first-frame check", () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      MediaError: {
        MEDIA_ERR_DECODE: 3,
        MEDIA_ERR_NETWORK: 2,
        MEDIA_ERR_SRC_NOT_SUPPORTED: 4,
      },
    });
  });

  beforeEach(() => {
    // eslint-disable-next-line typescript/no-deprecated
    const createElement = document.createElement.bind(document);

    probe = undefined;
    jest
      .spyOn(document, "createElement")
      .mockImplementation((name: string, options?: ElementCreationOptions) => {
        const element = createElement(name, options);

        if (element instanceof HTMLVideoElement) probe = element;

        return element;
      });
    load = jest
      .spyOn(HTMLMediaElement.prototype, "load")
      .mockReturnValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("loads the video muted, out of sight", () => {
    firstFrame("blob:new-video", new AbortController().signal);

    expect(probeOf().getAttribute("src")).toBe("blob:new-video");
    expect(probeOf().muted).toBe(true);
    expect(probeOf().isConnected).toBe(false);
  });

  it("resolves once there is a first frame, and ends its requests", async () => {
    const checking = firstFrame("blob:new-video", new AbortController().signal);

    probeOf().dispatchEvent(new Event("loadeddata"));

    await expect(checking).resolves.toBeUndefined();
    expect(probeOf().hasAttribute("src")).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("resolves to the media error's code when the browser cannot play it", async () => {
    const checking = firstFrame("blob:new-video", new AbortController().signal);

    Object.defineProperty(probeOf(), "error", { value: { code: 3 } });
    probeOf().dispatchEvent(new Event("error"));

    await expect(checking).resolves.toBe(3);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("stops when the open is cancelled", async () => {
    const controller = new AbortController();
    const checking = firstFrame("blob:new-video", controller.signal);

    controller.abort(cancelled());

    await expect(checking).rejects.toMatchObject({ name: "AbortError" });
    expect(probeOf().hasAttribute("src")).toBe(false);
  });

  it("loads nothing for an open cancelled already", async () => {
    const controller = new AbortController();

    controller.abort(cancelled());

    await expect(
      firstFrame("blob:new-video", controller.signal)
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(probeOf().hasAttribute("src")).toBe(false);
  });

  it("hands the video over after waiting its time, nothing known against it", async () => {
    jest.useFakeTimers();

    const checking = firstFrame("blob:new-video", new AbortController().signal);

    await jest.advanceTimersByTimeAsync(FIRST_FRAME_TIMEOUT_MS);

    await expect(checking).resolves.toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
