/**
 * @jest-environment node
 */
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { runInNewContext } from "vm";


const FOLDER = "Program Files/Video.js/codecbox.js";
const INIT_SCRIPT = readFileSync(
  join(process.cwd(), "public", FOLDER, "codecbox_init.js"),
  "utf8"
);

const scriptPaths = (file: string): string[] =>
  [
    ...readFileSync(
      join(process.cwd(), "public", FOLDER, file),
      "utf8"
    ).matchAll(/["'](\/Program Files\/[^"']+\.js)["']/g),
  ].map(([, path]) => path);

type CodecBox = { exit: () => void; volume: (volume: number) => void };
type InitCodecBox = (config: {
  canvas: unknown;
  file: unknown;
  onError?: () => void;
  onPlay?: () => void;
}) => CodecBox;
type Decoder = {
  audio: {
    close: jest.Mock<Promise<void>, []>;
    resume: jest.Mock;
    suspend: jest.Mock;
  };
  box: CodecBox;
  frames: (() => void)[];
  message: (data: Record<string, unknown>) => void;
  worker: { postMessage: jest.Mock; terminate: jest.Mock };
};

const startDecoder = (onError?: () => void): Decoder => {
  const frames: (() => void)[] = [];
  const audio = {
    close: jest.fn(() => Promise.resolve()),
    createGain: () => ({ connect: (next: unknown) => next, gain: {} }),
    createScriptProcessor: () => ({ connect: (next: unknown) => next }),
    destination: {},
    resume: jest.fn(),
    sampleRate: 48_000,
    suspend: jest.fn(),
  };
  const worker = {
    onmessage: undefined as ((event: { data: unknown }) => void) | undefined,
    postMessage: jest.fn(),
    terminate: jest.fn(),
  };
  const sandbox = {
    AudioContext: jest.fn(() => audio),
    console: { error: jest.fn(), log: jest.fn(), warn: jest.fn() },
    ImageData: jest.fn(),
    performance: { now: () => 0 },
    requestAnimationFrame: (frame: () => void) => frames.push(frame),
    window: {} as { initCodecBox?: InitCodecBox },
    Worker: jest.fn(() => worker),
  };

  runInNewContext(INIT_SCRIPT, sandbox);

  const box = sandbox.window.initCodecBox?.({
    canvas: { getContext: () => ({ putImageData: jest.fn() }) },
    file: { name: "clip.avi" },
    onError,
  });

  if (!box) throw new Error("initCodecBox did not start");

  const message = (data: Record<string, unknown>): void =>
    worker.onmessage?.({ data });

  message({ type: "load" });
  message({
    frameRate: 25,
    hasAudio: true,
    hasVideo: true,
    height: 2,
    sampleRate: 48_000,
    type: "openFile",
    width: 2,
  });

  return { audio, box, frames, message, worker };
};

const nextFrame = ({ frames }: Decoder): void =>
  frames.splice(0).forEach((frame) => frame());

describe("the Video Player's decoder", () => {
  it.each([
    ["codecbox_init.js", "codecbox-decoder-worker.js"],
    ["codecbox-decoder-worker.js", "codecbox.js"],
  ])("%s loads %s from its own folder", (file, loaded) => {
    const paths = scriptPaths(file);

    expect(paths).toStrictEqual([`/${FOLDER}/${loaded}`]);
    expect(existsSync(join(process.cwd(), "public", paths[0]))).toBe(true);
  });

  it("is loaded by the Video Player from that folder", () => {
    expect(
      readFileSync(
        join(process.cwd(), "components/apps/VideoPlayer/useVideoPlayer.ts"),
        "utf8"
      )
    ).toContain(`"/${FOLDER}/codecbox_init.js"`);
  });

  it("draws frame after frame while it plays", () => {
    const decoder = startDecoder();

    nextFrame(decoder);
    nextFrame(decoder);

    expect(decoder.frames).toHaveLength(1);
    expect(decoder.audio.resume).toHaveBeenCalledTimes(1);
  });

  it("stops its frame loop, its worker and its audio for good on exit", () => {
    const decoder = startDecoder();

    nextFrame(decoder);
    decoder.box.exit();
    nextFrame(decoder);

    expect(decoder.frames).toHaveLength(0);
    expect(decoder.worker.terminate).toHaveBeenCalledTimes(1);
    expect(decoder.audio.close).toHaveBeenCalledTimes(1);
  });

  it("leaves a context it closed alone when an error ends the session", () => {
    const held: { box?: CodecBox } = {};
    const decoder = startDecoder(() => held.box?.exit());

    held.box = decoder.box;
    decoder.message({ error: "decode failed", type: "decode" });

    expect(decoder.audio.close).toHaveBeenCalledTimes(1);
    expect(decoder.audio.suspend).toHaveBeenCalledTimes(1);
  });
});
