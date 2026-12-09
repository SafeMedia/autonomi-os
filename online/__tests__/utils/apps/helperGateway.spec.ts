import {
  GATEWAY_DATA_PATH,
  GATEWAY_POINTER_PATH,
  GATEWAY_RESOLVE_PATH,
  gatewayDataUrl,
  gatewayDownload,
  gatewayHead,
  gatewayPointer,
  gatewayRange,
  gatewayResolve,
  HELPER_PORT,
  HELPER_STATUS_PATH,
  helperAvailable,
  helperFailed,
  helperPage,
  isGatewayError,
  resetHelperGateway,
} from "utils/apps/helperGateway";


const ADDRESS = "a".repeat(64);
const HELPER = { hostname: "127.0.0.1", port: HELPER_PORT };

type Call = { init?: RequestInit; url: string };

const resolved =
  <T>(value: T) =>
  (): Promise<T> =>
    Promise.resolve(value);

const bytesOf = (text: string): Uint8Array =>
  Uint8Array.from(text, (character) => character.codePointAt(0) ?? 0);

const textOf = (bytes: Uint8Array): string => String.fromCodePoint(...bytes);

const headersOf = (entries: Record<string, string>): Headers =>
  ({
    get: (name: string) => entries[name.toLowerCase()],
  }) as unknown as Headers;

const fetching = (
  answer: (url: string, init?: RequestInit) => false | Partial<Response>
): Call[] => {
  const calls: Call[] = [];

  globalThis.fetch = jest.fn(
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;

      calls.push({ init, url });

      const response = answer(url, init);

      if (!response) return Promise.reject(new TypeError("Failed to fetch"));

      return Promise.resolve({
        arrayBuffer: resolved(new ArrayBuffer(0)),
        headers: headersOf({}),
        json: resolved({}),
        ok: (response.status ?? 200) < 400,
        status: 200,
        text: resolved(""),
        ...response,
      } as Response);
    }
  ) as typeof fetch;

  return calls;
};

const streaming = (bytes: Uint8Array): Pick<Response, "body"> => {
  const pieces = [bytes.subarray(0, 3), bytes.subarray(3)];

  return {
    body: {
      getReader: () => ({
        read: () =>
          Promise.resolve(
            pieces.length > 0
              ? { done: false, value: pieces.shift() }
              : { done: true }
          ),
      }),
    } as unknown as Response["body"],
  };
};

const reasonOf = (error: unknown): string =>
  isGatewayError(error) ? error.reason : "?";

describe("helperPage", () => {
  it("is a loopback host on the helper's port, and nothing else", () => {
    expect(
      [
        HELPER,
        { hostname: "localhost", port: HELPER_PORT },
        { hostname: "localhost", port: "" },
        { hostname: "localhost", port: "3001" },
        { hostname: "safemedia.com", port: "" },
        { hostname: "safemedia.com", port: HELPER_PORT },
      ].map((at) => helperPage(at))
    ).toStrictEqual([true, true, false, false, false, false]);
  });
});

describe("helperAvailable", () => {
  beforeEach(() => {
    resetHelperGateway();
  });

  it("asks the helper once on its page, and believes only its own name", async () => {
    const calls = fetching(() => ({ json: resolved({ name: "autonomi-os" }) }));
    const answers = [
      await helperAvailable(HELPER),
      await helperAvailable(HELPER),
    ];

    expect(answers).toStrictEqual([true, true]);
    expect(calls.map((c) => c.url)).toStrictEqual([HELPER_STATUS_PATH]);
  });

  it("is false for another program on the port, a refusal, or no answer", async () => {
    const answers: boolean[] = [];

    fetching(() => ({ json: resolved({ name: "something-else" }) }));
    answers.push(await helperAvailable(HELPER));
    resetHelperGateway();
    fetching(() => ({ ok: false, status: 404 }));
    answers.push(await helperAvailable(HELPER));
    resetHelperGateway();
    fetching(() => false);
    answers.push(await helperAvailable(HELPER));

    expect(answers).toStrictEqual([false, false, false]);
  });

  it("never asks on a page that is not the helper's", async () => {
    const calls = fetching(() => ({ json: resolved({ name: "autonomi-os" }) }));
    const answer = await helperAvailable({
      hostname: "safemedia.com",
      port: "",
    });

    expect(answer).toBe(false);
    expect(calls).toStrictEqual([]);
  });
});

describe("gatewayDataUrl", () => {
  it("names the file's address, and the type and name asked for", () => {
    expect(gatewayDataUrl(ADDRESS)).toBe(`${GATEWAY_DATA_PATH}${ADDRESS}`);
    expect(
      gatewayDataUrl(ADDRESS, { name: "a b.mp4", type: "video/mp4" })
    ).toBe(`${GATEWAY_DATA_PATH}${ADDRESS}?type=video%2Fmp4&name=a+b.mp4`);
  });
});

describe("gatewayDownload", () => {
  it("streams the file, reporting how far it got", async () => {
    const bytes = bytesOf("hello, gateway");
    const progress: [number, number][] = [];

    fetching(() => ({
      headers: headersOf({ "content-length": String(bytes.byteLength) }),
      ...streaming(bytes),
    }));

    const got = await gatewayDownload(ADDRESS, {
      maxBytes: 1024,
      onProgress: (loaded, total) => progress.push([loaded, total]),
    });

    expect(textOf(got)).toBe("hello, gateway");
    expect(progress).toStrictEqual([
      [0, 14],
      [3, 14],
      [14, 14],
    ]);
  });

  it("refuses a file over the cap before any of it comes, with its size", async () => {
    fetching(() => ({
      headers: headersOf({ "content-length": "5000" }),
      ...streaming(bytesOf("x")),
    }));

    const failure: unknown = await gatewayDownload(ADDRESS, {
      maxBytes: 100,
    }).catch((error: unknown) => error);

    expect([
      reasonOf(failure),
      isGatewayError(failure) ? failure.size : "?",
    ]).toStrictEqual(["too-large", 5000]);
  });

  it("says what the helper's answer means", async () => {
    const reasons: string[] = [];

    for (const status of [404, 504, 502]) {
      fetching(() => ({ ok: false, status, text: resolved("why") }));

      // eslint-disable-next-line no-await-in-loop
      const failure: unknown = await gatewayDownload(ADDRESS, {
        maxBytes: 10,
      }).catch((error: unknown) => error);

      reasons.push(`${reasonOf(failure)}:${helperFailed(failure)}`);
    }

    expect(reasons).toStrictEqual([
      "not-found:false",
      "unreachable:true",
      "failed:true",
    ]);
  });

  it("is unreachable when nothing answers, and refuses a short download", async () => {
    fetching(() => false);

    const unreachable: unknown = await gatewayDownload(ADDRESS, {
      maxBytes: 10,
    }).catch((error: unknown) => error);

    fetching(() => ({
      headers: headersOf({ "content-length": "20" }),
      ...streaming(bytesOf("short")),
    }));

    const short: unknown = await gatewayDownload(ADDRESS, {
      maxBytes: 100,
    }).catch((error: unknown) => error);

    expect([unreachable, short].map(reasonOf)).toStrictEqual([
      "unreachable",
      "failed",
    ]);
  });
});

describe("gatewayHead and gatewayRange", () => {
  it("read the size without the file, and a range with its Range header", async () => {
    const calls = fetching((_url, init) =>
      init?.method === "HEAD"
        ? { headers: headersOf({ "content-length": "1000" }) }
        : {
            arrayBuffer: resolved(bytesOf("0123456789").slice(2, 7).buffer),
            status: 206,
          }
    );
    const head = await gatewayHead(ADDRESS);
    const range = await gatewayRange(ADDRESS, 2, 7);

    expect(head).toStrictEqual({ size: 1000 });
    expect(textOf(range)).toBe("23456");
    expect(
      (calls[1].init?.headers as Record<string, string> | undefined)?.Range
    ).toBe("bytes=2-6");
  });
});

describe("gatewayPointer and gatewayResolve", () => {
  it("give what the helper says, counters as text, and nothing for no pointer", async () => {
    const target = "b".repeat(64);
    const calls = fetching((url) => {
      if (url.startsWith(GATEWAY_POINTER_PATH)) {
        return {
          json: resolved({
            address: ADDRESS,
            counter: 3,
            kind: "pointer",
            target,
          }),
        };
      }
      if (url.startsWith(GATEWAY_RESOLVE_PATH)) {
        return { json: resolved({ address: ADDRESS, kind: "chunk", target }) };
      }

      return { ok: false, status: 404 };
    });
    const pointer = await gatewayPointer(ADDRESS);
    const end = await gatewayResolve(ADDRESS);

    fetching(() => ({ ok: false, status: 404 }));

    const none = await gatewayPointer(ADDRESS);

    expect(pointer).toStrictEqual({ counter: "3", kind: "pointer", target });
    expect(end).toStrictEqual({ kind: "chunk", target });
    expect(calls.map((c) => c.url)).toStrictEqual([
      `${GATEWAY_POINTER_PATH}${ADDRESS}`,
      `${GATEWAY_RESOLVE_PATH}${ADDRESS}`,
    ]);
    expect(none).toBeUndefined();
  });
});
