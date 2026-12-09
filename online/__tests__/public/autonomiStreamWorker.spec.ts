/**
 * @jest-environment node
 */
import { readFileSync } from "fs";
import { join } from "path";
import { compileFunction } from "vm";
import { minify } from "terser";


const PUBLIC_COPY = join(process.cwd(), "public/autonomi-stream-sw.js");
const SDK_ORIGINAL = join(
  process.cwd(),
  "node_modules/@withautonomi/ant-browser-sdk/dist/autonomi-stream-sw.js"
);
const SOURCE = readFileSync(PUBLIC_COPY, "utf8");
const MINIFIER_CONFIG = {
  compress: true,
  ecma: 2020,
  mangle: true,
  output: { comments: false },
  sourceMap: false,
} as const;

const ORIGIN = "https://os.example";
const CLIENT_ID = "page-1";
const SESSION = "0123456789abcdef0123456789abcdef";
const FILE = Uint8Array.from(
  { length: 2.5 * 1024 * 1024 },
  (_, index) => (index * 7) % 251
);

type FetchEvent = {
  clientId: string;
  request: Request;
  respondWith: (response: Promise<Response>) => void;
};
type Listener = (event: unknown) => void;
type Worker = {
  listeners: Map<string, Listener>;
  ranges: { length: number; start: number }[];
  skipWaiting: jest.Mock;
};

const runWorker = (code: string): Worker => {
  const listeners = new Map<string, Listener>();
  const ranges: Worker["ranges"] = [];
  const page = {
    postMessage: (
      { length, start }: { length: number; start: number },
      [port]: MessagePort[]
    ) => {
      ranges.push({ length, start });

      const bytes = FILE.slice(start, start + length);

      port.postMessage({ bytes: bytes.buffer, ok: true }, [bytes.buffer]);
      port.close();
    },
  };
  const self = {
    addEventListener: (type: string, listener: Listener) =>
      listeners.set(type, listener),
    clients: {
      claim: () => Promise.resolve(),
      get: (id: string) => Promise.resolve(id === CLIENT_ID ? page : undefined),
      matchAll: () => Promise.resolve([page]),
    },
    location: { origin: ORIGIN },
    skipWaiting: jest.fn(),
  };

  (compileFunction(code, ["self"]) as (worker: unknown) => void)(self);

  return { listeners, ranges, skipWaiting: self.skipWaiting };
};

const streamUrl = (
  query: Record<string, string>,
  path = "/autonomi-os/"
): string =>
  `${ORIGIN}${path}__autonomi_stream/${SESSION}/file?${new URLSearchParams(
    query
  ).toString()}`;

const answer = (
  worker: Worker,
  url: string,
  init: RequestInit = {}
): Promise<Response | undefined> =>
  new Promise((resolve) => {
    let answered = false;
    const event: FetchEvent = {
      clientId: CLIENT_ID,
      request: new Request(url, init),
      respondWith: (response) => {
        answered = true;
        resolve(response);
      },
    };

    worker.listeners.get("fetch")?.(event);
    if (!answered) resolve(undefined);
  });

const bytesOf = async (response?: Response): Promise<Uint8Array> =>
  new Uint8Array((await response?.arrayBuffer()) ?? new ArrayBuffer(0));

const MP4_QUERY = {
  name: "711c7e20.mp4",
  size: String(FILE.length),
  type: "video/mp4",
};

describe("the Autonomi stream worker", () => {
  it("is the SDK's own file, byte for byte", () => {
    expect(readFileSync(PUBLIC_COPY).equals(readFileSync(SDK_ORIGINAL))).toBe(
      true
    );
  });

  it("is left out of the OS's own file system and its search", () => {
    const { scripts } = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf8")
    ) as { scripts: Record<string, string> };

    expect(scripts["build:fs:public"]).toMatch(
      /--exclude (?:[^\s,]+,)*autonomi-stream-sw\.js[\s,]/
    );
    expect(
      readFileSync(join(process.cwd(), "scripts/searchIndex.js"), "utf8")
    ).toMatch(/IGNORE_FILES = new Set\(\[[^\]]*"autonomi-stream-sw\.js"/);
  });

  describe.each([
    ["as the SDK ships it", () => Promise.resolve(SOURCE)],
    [
      "as the build minifies it",
      async () => (await minify(SOURCE, MINIFIER_CONFIG)).code ?? "",
    ],
  ])("%s", (_label, load) => {
    let worker: Worker;

    beforeAll(async () => {
      worker = runWorker(await load());
    });

    it("takes over at once when installed", () => {
      worker.listeners.get("install")?.({});

      expect(worker.skipWaiting).toHaveBeenCalledTimes(1);
    });

    it("answers a range with the bytes the page reads, typed by the address", async () => {
      const response = await answer(worker, streamUrl(MP4_QUERY), {
        headers: { Range: "bytes=0-4099" },
      });

      expect(response?.status).toBe(206);
      expect(response?.headers.get("Content-Type")).toBe("video/mp4");
      expect(response?.headers.get("Content-Range")).toBe(
        `bytes 0-4099/${FILE.length}`
      );
      expect(response?.headers.get("Content-Disposition")).toBe(
        "inline; filename*=UTF-8''711c7e20.mp4"
      );
      await expect(bytesOf(response)).resolves.toStrictEqual(
        FILE.slice(0, 4100)
      );
    });

    it.each([
      ["video/webm", "video/webm"],
      ["audio/mpeg", "audio/mpeg"],
      ["", "application/octet-stream"],
    ])(
      "sends the address's type %j as the Content-Type",
      async (type, contentType) => {
        const response = await answer(
          worker,
          streamUrl({ ...MP4_QUERY, type }),
          { headers: { Range: "bytes=0-9" } }
        );

        expect(response?.headers.get("Content-Type")).toBe(contentType);
        await response?.arrayBuffer();
      }
    );

    it("answers the end of the file, where an MP4 often keeps its index", async () => {
      const response = await answer(worker, streamUrl(MP4_QUERY), {
        headers: { Range: "bytes=-1000" },
      });

      expect(response?.status).toBe(206);
      await expect(bytesOf(response)).resolves.toStrictEqual(FILE.slice(-1000));
    });

    it("streams a whole file in 1 MiB reads", async () => {
      const before = worker.ranges.length;
      const response = await answer(worker, streamUrl(MP4_QUERY));

      expect(response?.status).toBe(200);
      await expect(bytesOf(response)).resolves.toStrictEqual(FILE);
      expect(worker.ranges.slice(before)).toStrictEqual([
        { length: 1024 * 1024, start: 0 },
        { length: 1024 * 1024, start: 1024 * 1024 },
        { length: 512 * 1024, start: 2 * 1024 * 1024 },
      ]);
    });

    it("answers HEAD without reading", async () => {
      const before = worker.ranges.length;
      const response = await answer(worker, streamUrl(MP4_QUERY), {
        method: "HEAD",
      });

      expect(response?.status).toBe(200);
      expect(response?.headers.get("Content-Length")).toBe(String(FILE.length));
      expect(worker.ranges).toHaveLength(before);
    });

    it("serves a file over 1 GB, which the SDK's earlier worker refused", async () => {
      const size = 8 * 1024 ** 3;
      const response = await answer(
        worker,
        streamUrl({ ...MP4_QUERY, size: String(size) }),
        { headers: { Range: "bytes=0-9" } }
      );

      expect(response?.status).toBe(206);
      expect(response?.headers.get("Content-Range")).toBe(`bytes 0-9/${size}`);
      await expect(bytesOf(response)).resolves.toStrictEqual(FILE.slice(0, 10));
    });

    it("refuses a size past JavaScript's exact integers", async () => {
      const response = await answer(
        worker,
        streamUrl({ ...MP4_QUERY, size: "9007199254740992" })
      );

      expect(response?.status).toBe(400);
    });

    it("receives the page's keep-awake messages, and answers with the file's own type alone", async () => {
      const response = await answer(worker, streamUrl(MP4_QUERY), {
        headers: { Range: "bytes=0-9" },
      });

      expect(worker.listeners.has("message")).toBe(true);
      expect(response?.headers.get("X-Content-Type-Options")).toBe("nosniff");
      await response?.arrayBuffer();
    });

    it("works under the site's root too", async () => {
      const response = await answer(worker, streamUrl(MP4_QUERY, "/"), {
        headers: { Range: "bytes=10-19" },
      });

      await expect(bytesOf(response)).resolves.toStrictEqual(
        FILE.slice(10, 20)
      );
    });

    it.each([
      ["any other address of the site", `${ORIGIN}/autonomi-os/index.html`],
      [
        "another site's stream address",
        `https://elsewhere.example/__autonomi_stream/${SESSION}/file?size=10`,
      ],
    ])("leaves %s to the network", async (_kind, url) => {
      await expect(answer(worker, url)).resolves.toBeUndefined();
    });
  });
});
