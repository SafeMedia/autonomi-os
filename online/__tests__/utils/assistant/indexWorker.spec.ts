import { TextDecoder, TextEncoder } from "util";
import * as docsScript from "scripts/antDocsIndex";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { type IndexResponse } from "utils/assistant/indexWorkerCore";


type Posted = { message: IndexResponse; transfer: unknown[] };
type DocsScript = {
  buildDocsDatabase: (
    SQL: SqlJsStatic,
    built: {
      date?: string;
      documents: {
        file: string;
        licence: string;
        passages: { heading: string; occurrence: number; text: string }[];
        source: string;
        title: string;
        url?: string;
      }[];
    }
  ) => Uint8Array;
};

const docsBytes = async (): Promise<Uint8Array> =>
  (docsScript as unknown as DocsScript).buildDocsDatabase(await initSqlJs(), {
    date: "2026-11-04",
    documents: [
      {
        file: "/System/Ant/docs/autonomi-docs.md",
        licence: "Not stated by the site",
        passages: [
          {
            heading: "Pay once on upload",
            occurrence: 1,
            text: "You pay once, when you upload a database.",
          },
        ],
        source: "autonomi-docs",
        title: "Payment Model",
        url: "https://docs.autonomi.com/developers/core-concepts/payment-model",
      },
      {
        file: "/System/Ant/os-help.md",
        licence: "MIT",
        passages: [
          {
            heading: "DBViewer",
            occurrence: 1,
            text: "Reads, searches and edits database files.",
          },
        ],
        source: "os-help",
        title: "Autonomi OS help",
      },
    ],
  });

const posted: Posted[] = [];
const DOCS = "/Users/Public/Documents";

const ask = async (request: Record<string, unknown>): Promise<Posted> => {
  window.dispatchEvent(new MessageEvent("message", { data: request }));

  for (let tries = 0; tries < 200; tries += 1) {
    const answer = posted.find(({ message }) => message.id === request.id);

    if (answer) return answer;

    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
  }

  throw new Error(`No answer to ${String(request.id)}`);
};

describe("the worker of Ant's index", () => {
  const consoleCalls: unknown[][] = [];

  beforeAll(async () => {
    Object.assign(globalThis, { TextDecoder, TextEncoder });
    Object.defineProperty(window, "postMessage", {
      configurable: true,
      value: (message: IndexResponse, options?: { transfer?: unknown[] }) =>
        posted.push({ message, transfer: options?.transfer ?? [] }),
    });
    (["error", "info", "log", "warn"] as const).forEach((method) =>
      jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        consoleCalls.push(args);
      })
    );
    await import("utils/assistant/index.worker");
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  it("answers a request before the index is open with why", async () => {
    const { message } = await ask({ id: 1, type: "counts" });

    expect(message).toStrictEqual({
      error: "The index is not open",
      id: 1,
      ok: false,
    });
  });

  it("opens a new index, indexes a file from its bytes and finds its passage", async () => {
    const opened = await ask({ id: 2, type: "open" });
    const indexed = await ask({
      content: {
        bytes: new TextEncoder().encode("Tram 28 to Belém"),
        type: "bytes",
      },
      facts: { mtime: 1, path: `${DOCS}/lisbon.md`, size: 16 },
      id: 3,
      indexedAt: 2,
      type: "index",
    });
    const searched = await ask({
      id: 4,
      limit: 6,
      match: "belem",
      type: "search",
    });

    expect(opened.message).toMatchObject({
      id: 2,
      ok: true,
      result: { files: 0, loaded: false },
    });
    expect(indexed.message).toMatchObject({
      ok: true,
      result: { files: 1, passages: 2 },
    });
    expect(searched.message).toMatchObject({
      ok: true,
      result: [{ ord: 1, path: `${DOCS}/lisbon.md`, text: "Tram 28 to Belém" }],
    });
  });

  it("hands over an export's bytes, and opens an index from them", async () => {
    const exported = await ask({ id: 5, type: "export" });
    const bytes = (exported.message as { result: Uint8Array }).result;
    const reopened = await ask({ bytes, id: 6, type: "open" });

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(exported.transfer).toStrictEqual([bytes.buffer]);
    expect(reopened.message).toMatchObject({
      ok: true,
      result: { files: 1, loaded: true },
    });
  });

  it("answers a search of the documentation before it is open with why, and refuses bytes that are not its index", async () => {
    const early = await ask({
      id: 101,
      limit: 6,
      match: "database*",
      origins: ["autonomi", "help"],
      type: "docsSearch",
    });
    const refused = await ask({
      bytes: new Uint8Array([1, 2, 3]),
      id: 102,
      type: "docsOpen",
    });

    expect(early.message).toStrictEqual({
      error: "The documentation is not open",
      id: 101,
      ok: false,
    });
    expect(refused.message).toStrictEqual({
      error: "That is not Ant's index of the documentation",
      id: 102,
      ok: false,
    });
  });

  it("opens Ant's index of the documentation from its bytes, beside the files' index, and searches the origins asked", async () => {
    const opened = await ask({
      bytes: await docsBytes(),
      id: 103,
      type: "docsOpen",
    });
    const both = await ask({
      id: 104,
      limit: 6,
      match: "database*",
      origins: ["autonomi", "help"],
      type: "docsSearch",
    });
    const help = await ask({
      id: 105,
      limit: 6,
      match: "database*",
      origins: ["help"],
      type: "docsSearch",
    });
    const files = await ask({ id: 106, type: "counts" });

    expect(opened.message).toMatchObject({
      ok: true,
      result: { docs: 2, passages: 2, snapshot: "2026-11-04" },
    });
    expect(
      (both.message as { result: { heading: string }[] }).result.map(
        ({ heading }) => heading
      )
    ).toStrictEqual(expect.arrayContaining(["Pay once on upload", "DBViewer"]));
    expect(help.message).toMatchObject({
      ok: true,
      result: [
        {
          file: "/System/Ant/os-help.md",
          heading: "DBViewer",
          origin: "help",
          title: "Autonomi OS help",
        },
      ],
    });
    expect(files.message).toMatchObject({ ok: true, result: { files: 1 } });
  });

  it("answers in the order asked, and writes nothing to the console", async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { id: 7, path: `${DOCS}/lisbon.md`, type: "remove" },
      })
    );
    window.dispatchEvent(
      new MessageEvent("message", { data: { id: 8, type: "known" } })
    );

    const known = await ask({ id: 8, type: "known" });
    const ids = posted.map(({ message }) => message.id);

    expect(ids.indexOf(7)).toBeLessThan(ids.indexOf(8));
    expect(known.message).toMatchObject({ ok: true, result: [] });
    expect(consoleCalls).toStrictEqual([]);
  });
});
