/**
 * @jest-environment node
 */
import { readFileSync } from "fs";
import { join } from "path";
import * as docsScript from "scripts/antDocsIndex";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { inPageEngine } from "utils/assistant";
import {
  ANT_DOCS_PATH,
  ANT_DOCS_SNAPSHOT_PATH,
  antDocsOrigins,
  antDocsSnapshot,
  configureAntDocs,
  isAntDocsOn,
  readAntDocsSnapshot,
  resetAntDocs,
  searchAntDocs,
} from "utils/assistant/docs";
import { createIndexHandler } from "utils/assistant/indexWorkerCore";
import { loadSettings, resetSettings } from "utils/settings";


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

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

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
            text: "You pay once, when you upload.",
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
            heading: "Upload a file, and what it costs",
            occurrence: 1,
            text: "The OS shows the price first, and nothing is paid until you press Pay.",
          },
        ],
        source: "os-help",
        title: "Autonomi OS help",
      },
    ],
  });

const standIns = (
  files: Record<string, Uint8Array | undefined>
): { engines: number; fetched: string[] } => {
  const record = { engines: 0, fetched: [] as string[] };

  configureAntDocs({
    createEngine: () => {
      record.engines += 1;

      return inPageEngine(createIndexHandler(() => initSqlJs()));
    },
    fetchBytes: (url) => {
      record.fetched.push(url);

      const bytes = files[url];

      return bytes
        ? Promise.resolve(new Uint8Array(bytes))
        : Promise.reject(new Error(`${url}: 404`));
    },
  });

  return record;
};

describe("what Ant knows besides the user's files, as the page asks it", () => {
  beforeEach(() => {
    resetAntDocs();
    loadSettings({});
  });

  afterEach(() => {
    resetAntDocs();
    resetSettings();
  });

  it("asks both origins at first, and as Settings › Ant › Knowledge switches them", () => {
    expect(antDocsOrigins()).toStrictEqual(["autonomi", "help"]);

    loadSettings({ antDocs: false });

    expect(antDocsOrigins()).toStrictEqual(["help"]);

    loadSettings({ antDocs: false, antHelp: false });

    expect(antDocsOrigins()).toStrictEqual([]);
    expect(isAntDocsOn()).toBe(false);
  });

  it("fetches the database once from the OS's own files, opens it in a worker of its own, and searches the origins on", async () => {
    const record = standIns({ [ANT_DOCS_PATH]: await docsBytes() });
    const both = await searchAntDocs("upload*", 6);

    loadSettings({ antDocs: false });

    const help = await searchAntDocs("upload*", 6);

    expect(both.map(({ title }) => title).sort()).toStrictEqual([
      "Autonomi OS help",
      "Payment Model",
    ]);
    expect(help.map(({ origin }) => origin)).toStrictEqual(["help"]);
    expect(record).toStrictEqual({ engines: 1, fetched: [ANT_DOCS_PATH] });
  });

  it("fetches nothing and finds nothing while both are off", async () => {
    const record = standIns({ [ANT_DOCS_PATH]: await docsBytes() });

    loadSettings({ antDocs: false, antHelp: false });

    await expect(searchAntDocs("upload*", 6)).resolves.toStrictEqual([]);
    expect(record).toStrictEqual({ engines: 0, fetched: [] });
  });

  it("finds nothing while the database cannot be had, and tries again at the next search", async () => {
    const files: Record<string, Uint8Array | undefined> = {};
    const record = standIns(files);

    await expect(searchAntDocs("upload*", 6)).resolves.toStrictEqual([]);

    files[ANT_DOCS_PATH] = await docsBytes();

    await expect(searchAntDocs("price*", 6)).resolves.toMatchObject([
      { heading: "Upload a file, and what it costs" },
    ]);
    expect(record.fetched).toStrictEqual([ANT_DOCS_PATH, ANT_DOCS_PATH]);
  });

  it("reads the snapshot once a page, it being shipped with the build, and again after a read that found none", async () => {
    const snapshot = encode(
      JSON.stringify({ date: "2026-11-04", sources: [{ name: "x" }] })
    );
    const served = standIns({ [ANT_DOCS_SNAPSHOT_PATH]: snapshot });
    const first = await antDocsSnapshot();

    await antDocsSnapshot();

    const reads = [...served.fetched];

    resetAntDocs();

    const missing = standIns({});

    await antDocsSnapshot();
    await antDocsSnapshot();

    expect(first).toStrictEqual({
      date: "2026-11-04",
      licences: {},
      sources: ["x"],
    });
    expect(reads).toStrictEqual([ANT_DOCS_SNAPSHOT_PATH]);
    expect(missing.fetched).toStrictEqual([
      ANT_DOCS_SNAPSHOT_PATH,
      ANT_DOCS_SNAPSHOT_PATH,
    ]);
  });

  it("reads the snapshot's date, sources and their licences from its SNAPSHOT.json, none for a source that states none but the project's decision to include it, and nothing from what is not one", async () => {
    const snapshot = encode(
      JSON.stringify({
        date: "2026-11-04",
        sources: [
          {
            includedBy: "someone's say-so",
            licence: "Apache-2.0 OR MIT",
            name: "docs.autonomi.com",
          },
          {
            includedBy: "project decision 2026-11-10",
            licence: "Not stated by the site",
            name: "developers.autonomi.com",
          },
          {
            commit: "66531e09",
            licence: "MIT OR Apache-2.0",
            name: "github.com/WithAutonomi/skills",
          },
        ],
      })
    );

    await expect(
      readAntDocsSnapshot((url) =>
        url === ANT_DOCS_SNAPSHOT_PATH
          ? Promise.resolve(snapshot)
          : Promise.reject(new Error("404"))
      )
    ).resolves.toStrictEqual({
      date: "2026-11-04",
      includedBy: { "developers.autonomi.com": "project decision 2026-11-10" },
      licences: {
        "docs.autonomi.com": "Apache-2.0 OR MIT",
        "github.com/WithAutonomi/skills": "MIT OR Apache-2.0",
      },
      sources: [
        "docs.autonomi.com",
        "developers.autonomi.com",
        "github.com/WithAutonomi/skills",
      ],
    });
    await expect(
      readAntDocsSnapshot(() => Promise.resolve(encode("<html>")))
    ).resolves.toBeUndefined();
  });

  it("reads the snapshot the OS ships: three sources, the developers' site's licence not stated, included by the project's decision", async () => {
    const shipped = new Uint8Array(
      readFileSync(join(process.cwd(), "public", ANT_DOCS_SNAPSHOT_PATH))
    );

    await expect(
      readAntDocsSnapshot((url) =>
        url === ANT_DOCS_SNAPSHOT_PATH
          ? Promise.resolve(shipped)
          : Promise.reject(new Error("404"))
      )
    ).resolves.toStrictEqual({
      date: "2026-11-04",
      includedBy: { "developers.autonomi.com": "project decision 2026-11-10" },
      licences: {
        "docs.autonomi.com": "Apache-2.0 OR MIT",
        "github.com/WithAutonomi/skills": "MIT OR Apache-2.0",
      },
      sources: [
        "docs.autonomi.com",
        "developers.autonomi.com",
        "github.com/WithAutonomi/skills",
      ],
    });
  });
});
