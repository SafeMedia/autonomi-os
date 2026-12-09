/**
 * @jest-environment node
 */
import { readFileSync } from "fs";
import { join } from "path";
import { compileFunction } from "vm";
import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as FrameRanges from "utils/apps/autonomiFrameRanges";
import {
  AUTONOMI_RANGE_ASK,
  AUTONOMI_STREAM_AWAKE_MESSAGE,
  AUTONOMI_STREAM_AWAKE_MS,
  type FrameRangeOptions,
  frameRangeResponder,
  type FrameRangeResponder,
} from "utils/apps/autonomiFrameRanges";
import { type AutonomiFileRef } from "utils/apps/autonomiSource";


const ORIGIN = "https://os.example";
const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const MIB = 1024 ** 2;
const KIB = 1024;
const LIMITS = {
  maxRangeBytes: 4 * MIB,
  primeHeadBytes: MIB,
  primeTailBytes: 64 * KIB,
};
const CLIENT_ID = "os-page";
const WORKER_CODE = readFileSync(
  join(process.cwd(), "public/autonomi-stream-sw.js"),
  "utf8"
);
const OUTSIDE = "The stream worker asked for a range outside the file";

const fileOf = (size: number): Uint8Array =>
  Uint8Array.from({ length: size }, (_, index) => (index * 7) % 251);

type PipeOptions = { end: number; signal?: AbortSignal; start: number };

type FakeReader = {
  close: jest.Mock<void, []>;
  closed: boolean;
  pipes: { end: number; start: number }[];
  pipeTo: jest.Mock<
    Promise<{ bytesWritten: number; hash: string }>,
    [WritableStream<Uint8Array>, PipeOptions]
  >;
  read: jest.Mock<Promise<Uint8Array>, [number, number]>;
  reading: boolean;
};

type FakeClient = {
  failing: Map<number, Error>;
  held: Set<number>;
  openFile: jest.Mock<
    Promise<FakeReader>,
    [AutonomiFileRef, { signal?: AbortSignal } | undefined]
  >;
  readers: FakeReader[];
  short: Set<number>;
};

const heldUntilStopped = (
  signal: AbortSignal | undefined,
  onStop: (stop: (error: Error) => void) => void
): Promise<never> =>
  new Promise<never>((_resolve, reject) => {
    onStop(reject);
    signal?.addEventListener("abort", () => reject(signal.reason as Error), {
      once: true,
    });
  });

const writeRange = async (
  file: Uint8Array,
  destination: WritableStream<Uint8Array>,
  start: number,
  end: number
): Promise<void> => {
  const writer = destination.getWriter();

  for (let offset = start; offset < end; offset += MIB) {
    // eslint-disable-next-line no-await-in-loop
    await writer.write(file.slice(offset, Math.min(end, offset + MIB)));
  }

  await writer.close();
};

const fakeReader = (
  file: Uint8Array,
  client: Pick<FakeClient, "failing" | "held" | "short">
): FakeReader => {
  let stop: ((error: Error) => void) | undefined;
  const reader: FakeReader = {
    close: jest.fn(() => {
      reader.closed = true;
      stop?.(new Error("The file reader was closed"));
    }),
    closed: false,
    pipes: [],
    pipeTo: jest.fn(async (destination, { end, signal, start }) => {
      reader.pipes.push({ end, start });

      if (reader.closed) throw new Error("Public file reader is closed");

      reader.reading = true;

      try {
        if (client.held.has(start)) {
          await heldUntilStopped(signal, (reject) => {
            stop = reject;
          });
        }

        const failure = client.failing.get(start);

        if (failure) throw failure;

        await writeRange(
          file,
          destination,
          start,
          client.short.has(start) ? end - 1 : end
        );

        return { bytesWritten: end - start, hash: "" };
      } finally {
        reader.reading = false;
      }
    }),
    read: jest.fn<Promise<Uint8Array>, [number, number]>(() =>
      Promise.reject(new Error("A range is read with pipeTo here"))
    ),
    reading: false,
  };

  return reader;
};

const fakeClient = (file: Uint8Array): FakeClient => {
  const client: FakeClient = {
    failing: new Map(),
    held: new Set(),
    openFile: jest.fn<
      Promise<FakeReader>,
      [AutonomiFileRef, { signal?: AbortSignal } | undefined]
    >(),
    readers: [],
    short: new Set(),
  };

  client.openFile.mockImplementation((_file, options) => {
    if (options?.signal?.aborted) {
      return Promise.reject(options.signal.reason as Error);
    }

    const reader = fakeReader(file, client);

    client.readers.push(reader);

    return Promise.resolve(reader);
  });

  return client;
};

type FakeServiceWorkers = EventTarget & {
  controller: { postMessage: jest.Mock<void, [unknown]> };
};

let serviceWorker: FakeServiceWorkers;
const responders: FrameRangeResponder[] = [];

type Answered = {
  message: { bytes?: ArrayBuffer; error?: string; ok: boolean };
  transfer?: Transferable[];
};

type Asked = {
  answer: Promise<Answered>;
  port: {
    postMessage: jest.Mock<void, [Answered["message"], Transferable[]?]>;
  };
};

const ask = (session: string, start: number, length: number): Asked => {
  const port: Asked["port"] = {
    postMessage: jest.fn<void, [Answered["message"], Transferable[]?]>(),
  };
  const answer = new Promise<Answered>((resolve) => {
    port.postMessage.mockImplementation((message, transfer) =>
      resolve({ message, transfer })
    );
  });

  serviceWorker.dispatchEvent(
    Object.assign(new Event("message"), {
      data: { length, sessionId: session, start, type: AUTONOMI_RANGE_ASK },
      ports: [port],
    })
  );

  return { answer, port };
};

const sessionOf = (url: string): string =>
  /\/__autonomi_stream\/([\da-f]{32})\/file$/.exec(
    new URL(url).pathname
  )?.[1] ?? "";

const bytesOf = ({ message }: Answered): Uint8Array =>
  new Uint8Array(message.bytes ?? new ArrayBuffer(0));

const respond = (
  client: FakeClient,
  options: Partial<FrameRangeOptions> & Pick<FrameRangeOptions, "size">
): FrameRangeResponder => {
  const responder = frameRangeResponder(
    client as unknown as AntSdk.AutonomiClient,
    {
      contentType: "video/mp4",
      file: ADDRESS,
      name: `${ADDRESS}.mp4`,
      ...LIMITS,
      ...options,
    }
  );

  responders.push(responder);

  return responder;
};

const settle = async (): Promise<void> => {
  for (let round = 0; round < 5; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
};

const pipesOf = (client: FakeClient): [number, number][][] =>
  client.readers.map(({ pipes }) =>
    pipes.map(({ end, start }) => [start, end])
  );

type FetchEvent = {
  clientId: string;
  request: Request;
  respondWith: (response: Promise<Response>) => void;
};

const runWorker = (): Map<string, (event: FetchEvent) => void> => {
  const listeners = new Map<string, (event: FetchEvent) => void>();
  const page = {
    postMessage: (message: unknown, ports: MessagePort[]) =>
      serviceWorker.dispatchEvent(
        Object.assign(new Event("message"), { data: message, ports })
      ),
  };
  const self = {
    addEventListener: (type: string, listener: (event: FetchEvent) => void) =>
      listeners.set(type, listener),
    clients: {
      claim: () => Promise.resolve(),
      get: (id: string) => Promise.resolve(id === CLIENT_ID ? page : undefined),
      matchAll: () => Promise.resolve([page]),
    },
    location: { origin: ORIGIN },
    skipWaiting: jest.fn(),
  };

  (compileFunction(WORKER_CODE, ["self"]) as (worker: typeof self) => void)(
    self
  );

  return listeners;
};

const fetched = (
  worker: Map<string, (event: FetchEvent) => void>,
  url: string,
  init: RequestInit
): Promise<Response> =>
  new Promise((resolve, reject) => {
    worker.get("fetch")?.({
      clientId: CLIENT_ID,
      request: new Request(url, init),
      respondWith: (response) => {
        response.then(resolve).catch(reject);
      },
    });
  });

describe("the page's side of the stream worker, for a frame of a video", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { location: { href: `${ORIGIN}/`, origin: ORIGIN } },
    });
  });

  beforeEach(() => {
    serviceWorker = Object.assign(new EventTarget(), {
      controller: { postMessage: jest.fn<void, [unknown]>() },
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { serviceWorker },
    });
  });

  afterEach(() => {
    responders.splice(0).forEach((responder) => responder.close());
    jest.useRealTimers();
  });

  afterAll(() => {
    Reflect.deleteProperty(globalThis, "window");
    delete process.env.BASE_PATH;
  });

  describe("its address", () => {
    it("is the stream worker's, a session of its own, with the file's size, type and name", () => {
      const client = fakeClient(fileOf(10));
      const first = new URL(respond(client, { size: 3 * MIB }).url);
      const second = respond(client, { size: 3 * MIB }).url;

      expect(first.origin + first.pathname).toMatch(
        /^https:\/\/os\.example\/__autonomi_stream\/[\da-f]{32}\/file$/
      );
      expect(Object.fromEntries(first.searchParams)).toStrictEqual({
        name: `${ADDRESS}.mp4`,
        size: String(3 * MIB),
        type: "video/mp4",
      });
      expect(sessionOf(second)).not.toBe(sessionOf(first.href));
      expect(client.openFile).not.toHaveBeenCalled();
    });

    it("is under the OS's base path when it is hosted under one, as the worker's scope is", async () => {
      let loaded: typeof FrameRanges | undefined;

      process.env.BASE_PATH = "/autonomi-os";
      await jest.isolateModulesAsync(async () => {
        loaded = await import("utils/apps/autonomiFrameRanges");
      });

      const responder = (loaded as typeof FrameRanges).frameRangeResponder(
        fakeClient(fileOf(10)) as unknown as AntSdk.AutonomiClient,
        {
          contentType: "video/mp4",
          file: ADDRESS,
          name: `${ADDRESS}.mp4`,
          size: 10,
          ...LIMITS,
        }
      );

      responders.push(responder);

      expect(new URL(responder.url).pathname).toMatch(
        /^\/autonomi-os\/__autonomi_stream\/[\da-f]{32}\/file$/
      );
    });
  });

  describe("each range the worker asks for", () => {
    it("is read by a reader of its own: opened, piped once for exactly that range, closed; answered with its bytes, transferred", async () => {
      const file = fileOf(6 * MIB);
      const client = fakeClient(file);
      const session = sessionOf(respond(client, { size: file.length }).url);
      const answers = await Promise.all([
        ask(session, 0, MIB).answer,
        ask(session, 5 * MIB, 1000).answer,
      ]);

      expect(pipesOf(client)).toStrictEqual([
        [[0, MIB]],
        [[5 * MIB, 5 * MIB + 1000]],
      ]);
      expect(
        client.readers.map(({ closed, read }) => [
          closed,
          read.mock.calls.length,
        ])
      ).toStrictEqual([
        [true, 0],
        [true, 0],
      ]);
      expect(answers.map(bytesOf)).toStrictEqual([
        file.slice(0, MIB),
        file.slice(5 * MIB, 5 * MIB + 1000),
      ]);
      expect(
        answers.map(({ message, transfer }) => [
          message.ok,
          transfer?.[0] === message.bytes,
        ])
      ).toStrictEqual([
        [true, true],
        [true, true],
      ]);
    });

    it("is read in pieces of at most what the SDK reads at once (4 MiB), each by a reader of its own, when longer", async () => {
      const file = fileOf(10 * MIB);
      const client = fakeClient(file);
      const session = sessionOf(respond(client, { size: file.length }).url);
      const answer = await ask(session, 0, 9 * MIB).answer;

      expect(pipesOf(client)).toStrictEqual([
        [[0, 4 * MIB]],
        [[4 * MIB, 8 * MIB]],
        [[8 * MIB, 9 * MIB]],
      ]);
      expect(client.readers.every(({ closed }) => closed)).toBe(true);
      expect(bytesOf(answer)).toStrictEqual(file.slice(0, 9 * MIB));
    });

    it("of a private file is read by a reader opened with its DataMap, as a public file's is with its address", async () => {
      const content = fileOf(MIB);
      const client = fakeClient(content);
      const dataMap = Uint8Array.from({ length: 68 }, (_, index) => index);
      const session = sessionOf(
        respond(client, { file: { dataMap }, size: content.length }).url
      );
      const answer = await ask(session, 0, 1000).answer;

      expect(client.openFile.mock.calls.map(([file]) => file)).toStrictEqual([
        { dataMap },
      ]);
      expect(bytesOf(answer)).toStrictEqual(content.slice(0, 1000));
    });

    it("of another stream is left to its owner: nothing read, its port untouched", async () => {
      const client = fakeClient(fileOf(MIB));

      respond(client, { size: MIB });

      const asked = ask("0123456789abcdef0123456789abcdef", 0, 1000);

      await settle();

      expect(asked.port.postMessage).not.toHaveBeenCalled();
      expect(client.openFile).not.toHaveBeenCalled();
    });

    it("outside the file, or not of whole numbers, is refused with nothing read", async () => {
      const client = fakeClient(fileOf(MIB));
      const session = sessionOf(respond(client, { size: MIB }).url);
      const answers = await Promise.all(
        [
          [MIB - 10, 11],
          [-1, 10],
          [1.5, 10],
        ].map(
          async ([start, length]) =>
            (await ask(session, start, length).answer).message
        )
      );

      expect(answers).toStrictEqual([
        { error: OUTSIDE, ok: false },
        { error: OUTSIDE, ok: false },
        { error: OUTSIDE, ok: false },
      ]);
      expect(client.openFile).not.toHaveBeenCalled();
    });

    it("that cannot be read, or comes back short, is answered with why, its reader closed", async () => {
      const client = fakeClient(fileOf(3 * MIB));
      const session = sessionOf(respond(client, { size: 3 * MIB }).url);

      client.failing.set(0, new Error("Record not found"));
      client.short.add(MIB);

      const answers = await Promise.all([
        ask(session, 0, MIB).answer,
        ask(session, MIB, MIB).answer,
      ]);

      expect(answers.map(({ message }) => message)).toStrictEqual([
        { error: "Record not found", ok: false },
        {
          error: `The range of the file came as ${MIB - 1} bytes, not ${MIB}`,
          ok: false,
        },
      ]);
      expect(client.readers.map(({ closed }) => closed)).toStrictEqual([
        true,
        true,
      ]);
    });

    it("whose reader cannot be opened is answered with why", async () => {
      const client = fakeClient(fileOf(MIB));
      const session = sessionOf(respond(client, { size: MIB }).url);

      client.openFile.mockRejectedValueOnce(
        new Error("Could not open the public file")
      );

      expect((await ask(session, 0, 1000).answer).message).toStrictEqual({
        error: "Could not open the public file",
        ok: false,
      });
    });
  });

  describe("its priming", () => {
    it("reads the file's first 1 MiB and its last 64 KiB, each by a reader of its own, which is closed; nothing is answered", async () => {
      const client = fakeClient(fileOf(3 * MIB));

      respond(client, { size: 3 * MIB }).prime();
      await settle();

      expect(pipesOf(client)).toStrictEqual([
        [[0, MIB]],
        [[3 * MIB - 64 * KIB, 3 * MIB]],
      ]);
      expect(client.readers.every(({ closed }) => closed)).toBe(true);
    });

    it("reads all of a file of under 1 MiB once, and the tail of one a little over from where its head ends", async () => {
      const small = fakeClient(fileOf(500_000));
      const over = fakeClient(fileOf(MIB + 10_000));

      respond(small, { size: 500_000 }).prime();
      respond(over, { size: MIB + 10_000 }).prime();
      await settle();

      expect([pipesOf(small), pipesOf(over)]).toStrictEqual([
        [[[0, 500_000]]],
        [[[0, MIB]], [[MIB, MIB + 10_000]]],
      ]);
    });

    it("is never answered for: a read of it that fails is left to the element", async () => {
      const client = fakeClient(fileOf(3 * MIB));

      client.failing.set(0, new Error("Record not found"));
      respond(client, { size: 3 * MIB }).prime();
      await settle();

      expect(client.readers.map(({ closed }) => closed)).toStrictEqual([
        true,
        true,
      ]);
    });
  });

  describe("closing it", () => {
    it("closes the readers reading, their asks answered as failed; asks after it are not heard", async () => {
      const client = fakeClient(fileOf(3 * MIB));
      const responder = respond(client, { size: 3 * MIB });
      const session = sessionOf(responder.url);

      client.held.add(2 * MIB);

      const asked = ask(session, 2 * MIB, MIB);

      await settle();

      const readingBefore = client.readers[0]?.reading;

      responder.close();

      const answered = (await asked.answer).message;
      const later = ask(session, 0, 1000);

      await settle();

      expect([readingBefore, client.readers[0].closed]).toStrictEqual([
        true,
        true,
      ]);
      expect(answered).toStrictEqual({
        error: "The stream of the frame was closed",
        ok: false,
      });
      expect(later.port.postMessage).not.toHaveBeenCalled();
      expect(client.openFile).toHaveBeenCalledTimes(1);
    });

    it("stops its priming under way, and primes nothing after", async () => {
      const client = fakeClient(fileOf(3 * MIB));
      const responder = respond(client, { size: 3 * MIB });

      client.held.add(0);
      responder.prime();
      await settle();
      responder.close();
      responder.prime();
      await settle();

      expect(
        client.readers.map(({ closed, reading }) => [closed, reading])
      ).toStrictEqual([
        [true, false],
        [true, false],
      ]);
    });

    it("keeps the worker awake every 10 s while it is open, and no more after", () => {
      jest.useFakeTimers();

      const responder = respond(fakeClient(fileOf(10)), { size: 10 });

      jest.advanceTimersByTime(2 * AUTONOMI_STREAM_AWAKE_MS);

      const whileOpen = serviceWorker.controller.postMessage.mock.calls.length;

      responder.close();
      jest.advanceTimersByTime(3 * AUTONOMI_STREAM_AWAKE_MS);

      expect([AUTONOMI_STREAM_AWAKE_MS, whileOpen]).toStrictEqual([10_000, 2]);
      expect(serviceWorker.controller.postMessage.mock.calls).toStrictEqual([
        [AUTONOMI_STREAM_AWAKE_MESSAGE],
        [AUTONOMI_STREAM_AWAKE_MESSAGE],
      ]);
      expect(AUTONOMI_STREAM_AWAKE_MESSAGE).toStrictEqual({
        type: "autonomi-stream-awake",
      });
    });
  });

  describe("with the SDK's stream worker", () => {
    it("serves the element's request block by block, each block read by a reader of its own, which is closed", async () => {
      const file = fileOf(2.5 * MIB);
      const client = fakeClient(file);
      const responder = respond(client, { size: file.length });
      const response = await fetched(runWorker(), responder.url, {
        headers: { Range: "bytes=0-" },
      });
      const body = new Uint8Array(await response.arrayBuffer());

      expect([
        response.status,
        response.headers.get("Content-Type"),
        response.headers.get("Content-Range"),
      ]).toStrictEqual([
        206,
        "video/mp4",
        `bytes 0-${file.length - 1}/${file.length}`,
      ]);
      expect(body).toStrictEqual(file);
      expect(pipesOf(client)).toStrictEqual([
        [[0, MIB]],
        [[MIB, 2 * MIB]],
        [[2 * MIB, 2.5 * MIB]],
      ]);
      expect(client.readers.every(({ closed }) => closed)).toBe(true);
    });

    it("answers a HEAD from the address alone: nothing read", async () => {
      const client = fakeClient(fileOf(MIB));
      const responder = respond(client, { size: MIB });
      const response = await fetched(runWorker(), responder.url, {
        headers: { Range: "bytes=0-0" },
        method: "HEAD",
      });

      expect(response.status).toBe(206);
      expect(client.openFile).not.toHaveBeenCalled();
    });

    it("fails the element's response where a block cannot be read", async () => {
      const client = fakeClient(fileOf(3 * MIB));
      const responder = respond(client, { size: 3 * MIB });

      client.failing.set(MIB, new Error("Record not found"));

      const response = await fetched(runWorker(), responder.url, {
        headers: { Range: `bytes=0-${2 * MIB - 1}` },
      });

      await expect(response.arrayBuffer()).rejects.toThrow("Record not found");
      expect(pipesOf(client)).toStrictEqual([[[0, MIB]], [[MIB, 2 * MIB]]]);
    });
  });
});
