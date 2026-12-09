/**
 * @jest-environment node
 */
import { createHash } from "crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import * as scriptModule from "scripts/antDocs";


type File = {
  kind: string;
  licence: string;
  path: string;
  source: string;
  title?: string;
  url: string;
};
type Body = { bytes: Uint8Array; contentType: string };
type Get = (url: string, accept?: string) => Promise<Body>;
type Snapshot = { files: { bytes: Uint8Array; path: string }[]; text: string };
type Source = {
  commit?: string;
  includedBy?: string;
  licence?: string;
  name: string;
  repositories?: {
    commit: string;
    covers: string[];
    licence: string;
    licenceFiles: string[];
    name: string;
  }[];
};
type Licences = {
  repositories: { licence?: string; name: string; notice: boolean }[];
  rows: {
    includedBy?: string;
    licence: string;
    repositories: string[];
    site: string;
  }[];
};
type Entry = {
  bytes: number;
  fetched?: { bytes: number; sha256: string };
  includedBy?: string;
  licence: string;
  path: string;
  pictures?: number;
  sha256: string;
  source: string;
  url: string;
};
type Notice = {
  date: string;
  licence: string;
  path: string;
  pictures: number;
  source: string;
};
type Script = {
  bodyProblem: (
    file: Pick<File, "kind">,
    bytes: Uint8Array,
    contentType?: string
  ) => string | undefined;
  changeNotice: (notice: Notice) => string;
  DOCS_URL: string;
  docsPart: (index: number, url: string) => File;
  fetchSnapshot: (options: { date?: string; get?: Get }) => Promise<Snapshot>;
  homepageRepositories: (listed: unknown[], site: string) => string[];
  licenceFolder: (
    listings: { folder: string; listing: unknown }[]
  ) => string | undefined;
  licenceOfText: (text: string) => string | undefined;
  licenceSnapshot: (out: string, options: { get: Get }) => Promise<Licences>;
  nextPartUrl: (text: string) => string | undefined;
  NOT_STATED: string;
  parseArgs: (args: string[]) => {
    command: "fetch" | "licences" | "strip";
    date: string;
    out: string;
  };
  referenceFiles: (commit: string, listing: unknown) => File[];
  repositoryLicenceOf: (
    texts: string[],
    githubLicence?: string
  ) => string | undefined;
  SKILLS_LICENCE: string;
  snapshotEntry: (file: File, bytes: Uint8Array) => Entry;
  stripRemotePictures: (markdown: string) => { pictures: number; text: string };
  stripSnapshot: (
    out: string
  ) => { notice: boolean; path: string; pictures: number }[];
  withoutChangeNotice: (text: string) => string;
  writeSnapshot: (out: string, snapshot: Snapshot) => string;
};

const script = scriptModule as unknown as Script;

const COMMIT = "66531e09ada45db1513f5f02b8d0db95e0fa22f8";
const RAW = `https://raw.githubusercontent.com/WithAutonomi/skills/${COMMIT}`;
const API = "https://api.github.com/repos/WithAutonomi/skills";
const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const markdown = { kind: "markdown" };

const web =
  (table: Record<string, string>, asked: string[] = []): Get =>
  (url) => {
    asked.push(url);

    if (!(url in table)) {
      return Promise.reject(new Error(`${url} answered 404 Not Found`));
    }

    return Promise.resolve({
      bytes: encode(table[url]),
      contentType: url.endsWith(".json") ? "application/json" : "text/plain",
    });
  };

const PART_1 =
  "> This is part 1 of 2 of the full documentation (pages 1–2 of 3).\n> Next part: https://docs.autonomi.com/llms-full.txt/1\n\n# Autonomi Docs\n\nIntro.\n\n---\n\n[Next Page](https://docs.autonomi.com/llms-full.txt/1)\n";
const PART_2 =
  "> This is part 2 of 2 of the full documentation.\n> Previous part: https://docs.autonomi.com/llms-full.txt\n\n# Payment Model\n\nPay once.\n";

const site = (): Record<string, string> =>
  Object.fromEntries([
    [API, JSON.stringify({ default_branch: "main" })],
    [`${API}/commits/main`, JSON.stringify({ sha: COMMIT })],
    [
      `${API}/contents/skills/autonomi/references?ref=${COMMIT}`,
      JSON.stringify([
        { name: "run-nodes.md", type: "file" },
        { name: "images", type: "dir" },
        { name: "build-on-autonomi.md", type: "file" },
      ]),
    ],
    [
      `${API}/contents/?ref=${COMMIT}`,
      JSON.stringify([
        { name: "LICENSE-APACHE", type: "file" },
        { name: "LICENSE-MIT", type: "file" },
      ]),
    ],
    [
      `${API}/contents/skills/autonomi?ref=${COMMIT}`,
      JSON.stringify([{ name: "SKILL.md", type: "file" }]),
    ],
    ["https://docs.autonomi.com/llms-full.txt", PART_1],
    ["https://docs.autonomi.com/llms-full.txt/1", PART_2],
    [
      "https://docs.autonomi.com/llms.txt",
      "# Autonomi\n\n- [Autonomi Docs](https://docs.autonomi.com/index.md)\n",
    ],
    ["https://developers.autonomi.com/llms.txt", "# Autonomi Developers\n"],
    [
      "https://developers.autonomi.com/facts.json",
      '{"network":{"name":"Autonomi"}}',
    ],
    [
      `${RAW}/skills/autonomi/SKILL.md`,
      "---\nname: autonomi\n---\n# Autonomi\n",
    ],
    [`${RAW}/skills/autonomi/references/build-on-autonomi.md`, "# Building\n"],
    [`${RAW}/skills/autonomi/references/run-nodes.md`, "# Running nodes\n"],
    [`${RAW}/LICENSE-APACHE`, "Apache License\nVersion 2.0, January 2004\n"],
    [`${RAW}/LICENSE-MIT`, "MIT License\n"],
  ]);

const APACHE_TEXT =
  "                                 Apache License\n                           Version 2.0, January 2004\n";
const MIT_TEXT =
  "MIT License\n\nCopyright (c) 2026 The Autonomi Foundation S/A\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n";

type Repository = {
  commit: string;
  files: Record<string, string>;
  fork?: boolean;
  homepage?: string;
  name: string;
};

const REPOSITORIES: Repository[] = [
  {
    commit: "a".repeat(40),
    files: { "LICENSE-APACHE": APACHE_TEXT, "LICENSE-MIT": MIT_TEXT },
    homepage: "https://docs.autonomi.com",
    name: "autonomi-learn-docs",
  },
  {
    commit: "b".repeat(40),
    files: { "LICENSE-APACHE": APACHE_TEXT, "LICENSE-MIT": MIT_TEXT },
    homepage: "https://docs.autonomi.com/developers/",
    name: "autonomi-developer-docs",
  },
  {
    commit: "c".repeat(40),
    files: { "LICENSE-APACHE": APACHE_TEXT },
    name: "autonomi-llm-docs",
  },
  {
    commit: "d".repeat(40),
    files: { LICENSE: MIT_TEXT, NOTICE: "Autonomi developers' site\n" },
    homepage: "https://developers.autonomi.com/",
    name: "autonomi-developers-site",
  },
  {
    commit: "e".repeat(40),
    files: { "LICENSE-APACHE": APACHE_TEXT },
    fork: true,
    homepage: "https://developers.autonomi.com",
    name: "autonomi-developers-fork",
  },
];

const repositoryPages = (
  repositories: readonly Repository[] = REPOSITORIES
): Record<string, string> => {
  const pages: [string, string][] = [
    [
      "https://api.github.com/orgs/WithAutonomi/repos?type=public&per_page=100&page=1",
      JSON.stringify(
        repositories.map(({ fork = false, homepage, name }) => ({
          fork,
          ...(homepage && { homepage }),
          name,
        }))
      ),
    ],
    ...repositories.flatMap(
      ({ commit, files, homepage, name }): [string, string][] => {
        const base = `https://api.github.com/repos/WithAutonomi/${name}`;

        return [
          [
            base,
            JSON.stringify({
              default_branch: "main",
              ...(homepage && { homepage }),
              license: { spdx_id: "Apache-2.0" },
            }),
          ],
          [`${base}/commits/main`, JSON.stringify({ sha: commit })],
          [
            `${base}/contents/?ref=${commit}`,
            JSON.stringify([
              { name: "README.md", type: "file" },
              { name: "docs", type: "dir" },
              ...Object.keys(files).map((file) => ({
                name: file,
                type: "file",
              })),
            ]),
          ],
          ...Object.entries(files).map(([file, text]): [string, string] => [
            `https://raw.githubusercontent.com/WithAutonomi/${name}/${commit}/${file}`,
            text,
          ]),
        ];
      }
    ),
  ];

  return Object.fromEntries(pages);
};

const everything = (
  repositories: readonly Repository[] = REPOSITORIES
): Record<string, string> => ({ ...site(), ...repositoryPages(repositories) });

const sha256 = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

const DECISION = "project decision 2026-11-10";
const DOCS_NOTICE =
  "> Autonomi OS: this copy of docs.autonomi.com's text is as fetched on 2026-11-04 except that its 130 pictures were removed (they were links to other websites). Licence: Apache-2.0 OR MIT, see licences/.";
const PICTURED_PART_2 =
  "> Page index: https://docs.autonomi.com/llms.txt\n\n# Payment Model\n\n![](https://files.gitbook.example/pay.png)\nPay once.\n";
const picturedPart2Kept = (licence: string): string =>
  `> Autonomi OS: this copy of docs.autonomi.com's text is as fetched on 2026-11-04 except that its 1 picture was removed (it was a link to another website). Licence: ${licence}, see licences/.\n\n> Page index: https://docs.autonomi.com/llms.txt\n\n# Payment Model\n\n\nPay once.\n`;
const NOTICE_CASES: [string, string, string][] = [
  ["MIT OR Apache-2.0", "skill/SKILL.md", "github.com/WithAutonomi/skills"],
  [
    "Not stated by the site",
    "autonomi-developers.md",
    "developers.autonomi.com",
  ],
  ["Not stated by the site", "elsewhere.md", "example.com"],
];

describe("scripts/antDocs.js, the snapshot of Autonomi's documentation", () => {
  describe("what it fetches", () => {
    it("refuses a body that is empty, a web page, not UTF-8, or JSON that does not parse", () => {
      expect(script.bodyProblem(markdown, new Uint8Array(0))).toBe(
        "it is empty"
      );
      expect(
        script.bodyProblem(
          markdown,
          encode("# Docs"),
          "text/html; charset=utf-8"
        )
      ).toBe("it is a web page");
      expect(
        script.bodyProblem(markdown, encode("<!DOCTYPE html><html></html>"))
      ).toBe("it is a web page");
      expect(
        script.bodyProblem(markdown, new Uint8Array([0x23, 0x20, 0xff, 0xfe]))
      ).toBe("it is not UTF-8 text");
      expect(script.bodyProblem({ kind: "json" }, encode("{nope"))).toBe(
        "it is not JSON"
      );
    });

    it("takes Markdown and JSON as they are", () => {
      expect(
        script.bodyProblem(markdown, encode("# Autonomi\n\n<table></table>"))
      ).toBeUndefined();
      expect(
        script.bodyProblem(
          { kind: "json" },
          encode('{"a":1}'),
          "application/json"
        )
      ).toBeUndefined();
    });

    it("follows the documentation's parts by the next one each names, and only to its own parts", () => {
      expect(script.nextPartUrl(PART_1)).toBe(
        "https://docs.autonomi.com/llms-full.txt/1"
      );
      expect(
        script.nextPartUrl(
          "# Last\n\n[Next Page](https://docs.autonomi.com/llms-full.txt/2)\n"
        )
      ).toBe("https://docs.autonomi.com/llms-full.txt/2");
      expect(script.nextPartUrl(PART_2)).toBeUndefined();
      expect(
        script.nextPartUrl("> Next part: https://example.com/llms-full.txt/1\n")
      ).toBeUndefined();
    });

    it("names the parts autonomi-docs.md, autonomi-docs-2.md…", () => {
      expect(
        [0, 1, 2].map((index) => script.docsPart(index, script.DOCS_URL).path)
      ).toStrictEqual([
        "autonomi-docs.md",
        "autonomi-docs-2.md",
        "autonomi-docs-3.md",
      ]);
    });
  });

  describe("the agent skill", () => {
    it("takes the references' files by name, at the commit, never a folder or an odd name", () => {
      const files = script.referenceFiles(COMMIT, [
        { name: "wallet-and-tokens.md", type: "file" },
        { name: "images", type: "dir" },
        { name: ".hidden.md", type: "file" },
        { name: "../escape.md", type: "file" },
        { name: "build-on-autonomi.md", type: "file" },
      ]);

      expect(files.map(({ path }) => path)).toStrictEqual([
        "skill/references/build-on-autonomi.md",
        "skill/references/wallet-and-tokens.md",
      ]);
      expect(files[0]).toMatchObject({
        licence: script.SKILLS_LICENCE,
        url: `${RAW}/skills/autonomi/references/build-on-autonomi.md`,
      });
      expect(() =>
        script.referenceFiles(COMMIT, { message: "Not Found" })
      ).toThrow("not a list");
    });

    it("finds the licence texts at the repository's top, else beside SKILL.md, else nowhere", () => {
      const both = [
        { name: "LICENSE-APACHE", type: "file" },
        { name: "LICENSE-MIT", type: "file" },
      ];

      expect(
        script.licenceFolder([
          { folder: "", listing: both },
          { folder: "skills/autonomi", listing: both },
        ])
      ).toBe("");
      expect(
        script.licenceFolder([
          { folder: "", listing: [both[0]] },
          { folder: "skills/autonomi", listing: both },
        ])
      ).toBe("skills/autonomi");
      expect(
        script.licenceFolder([{ folder: "", listing: [both[1]] }])
      ).toBeUndefined();
    });
  });

  describe("a whole fetch, from a stand-in for the web", () => {
    it("takes every file, the parts first, and lists each in SNAPSHOT.json with its URL, hash, size and licence", async () => {
      const { files, text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web(everything()),
      });
      const snapshot = JSON.parse(text) as {
        date: string;
        files: Entry[];
        sources: { commit?: string }[];
      };
      const docs = snapshot.files.find(
        ({ path }) => path === "autonomi-docs.md"
      );

      expect(files.map(({ path }) => path)).toStrictEqual([
        "autonomi-docs.md",
        "autonomi-docs-2.md",
        "autonomi-docs-pages.md",
        "autonomi-developers.md",
        "autonomi-facts.json",
        "skill/SKILL.md",
        "skill/references/build-on-autonomi.md",
        "skill/references/run-nodes.md",
        "skill/LICENSE-APACHE",
        "skill/LICENSE-MIT",
        "licences/autonomi-learn-docs/LICENSE-APACHE",
        "licences/autonomi-learn-docs/LICENSE-MIT",
        "licences/autonomi-developer-docs/LICENSE-APACHE",
        "licences/autonomi-developer-docs/LICENSE-MIT",
        "licences/autonomi-llm-docs/LICENSE-APACHE",
        "licences/autonomi-developers-site/LICENSE",
        "licences/autonomi-developers-site/NOTICE",
      ]);
      expect(snapshot.date).toBe("2026-11-04");
      expect(snapshot.sources.find(({ commit }) => commit)?.commit).toBe(
        COMMIT
      );
      expect(docs).toStrictEqual({
        bytes: encode(PART_1).length,
        licence: "Apache-2.0 OR MIT",
        path: "autonomi-docs.md",
        sha256: createHash("sha256").update(PART_1).digest("hex"),
        source: "docs.autonomi.com",
        title: "Autonomi documentation",
        url: "https://docs.autonomi.com/llms-full.txt",
      });
      expect(
        text.split("\n").every((line) => line === "" || line.endsWith("\r"))
      ).toBe(true);
    });

    it("lists the files by path, and keeps their bytes as they came", async () => {
      const { files, text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web(everything()),
      });
      const paths = (JSON.parse(text) as { files: Entry[] }).files.map(
        ({ path }) => path
      );

      expect(paths).toStrictEqual([...paths].sort());
      expect(
        new TextDecoder().decode(
          files.find(({ path }) => path === "autonomi-docs-2.md")?.bytes
        )
      ).toBe(PART_2);
    });

    it("stops at a body that is not what was asked for, naming its URL", async () => {
      const broken = {
        ...everything(),
        "https://developers.autonomi.com/facts.json":
          "<html><body>Oops</body></html>",
      };

      await expect(
        script.fetchSnapshot({ date: "2026-11-04", get: web(broken) })
      ).rejects.toThrow(
        "https://developers.autonomi.com/facts.json: it is a web page"
      );
    });

    it("stops when the skill has no licence texts to carry with it", async () => {
      const unlicensed = {
        ...everything(),
        [`${API}/contents/?ref=${COMMIT}`]: "[]",
      };

      await expect(
        script.fetchSnapshot({ date: "2026-11-04", get: web(unlicensed) })
      ).rejects.toThrow("LICENSE-APACHE and LICENSE-MIT");
    });
  });

  describe("writing the snapshot", () => {
    let folder: string;

    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), "ant-docs-"));
    });

    afterEach(() => {
      rmSync(folder, { force: true, recursive: true });
    });

    it("puts it in place of an older one, whose files go", async () => {
      const out = join(folder, "docs");

      mkdirSync(out);
      writeFileSync(join(out, "SNAPSHOT.json"), "{}");
      writeFileSync(join(out, "gone.md"), "old");

      const snapshot = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web(everything()),
      });

      script.writeSnapshot(out, snapshot);

      expect(existsSync(join(out, "gone.md"))).toBe(false);
      expect(
        readFileSync(join(out, "skill/references/run-nodes.md"), "utf8")
      ).toBe("# Running nodes\n");
      expect(readFileSync(join(out, "SNAPSHOT.json"), "utf8")).toBe(
        snapshot.text
      );
      expect(existsSync(`${out}.new`)).toBe(false);
    });

    it("never replaces a folder that holds something other than a snapshot", () => {
      writeFileSync(join(folder, "notes.md"), "mine");

      expect(() =>
        script.writeSnapshot(folder, { files: [], text: "{}" })
      ).toThrow("holds something other than a snapshot");
      expect(readFileSync(join(folder, "notes.md"), "utf8")).toBe("mine");
    });
  });

  describe("the sites' licences, from their source repositories", () => {
    it("reads a repository's licence from the texts at its top: Apache and MIT both dual, one alone that one, none what GitHub says", () => {
      expect([
        script.repositoryLicenceOf([APACHE_TEXT, MIT_TEXT], "Apache-2.0"),
        script.repositoryLicenceOf([APACHE_TEXT], "Apache-2.0"),
        script.repositoryLicenceOf([MIT_TEXT]),
        script.repositoryLicenceOf(["Some licence of its own"], "MIT"),
        script.repositoryLicenceOf([], "NOASSERTION"),
      ]).toStrictEqual([
        "Apache-2.0 OR MIT",
        "Apache-2.0",
        "MIT",
        "MIT",
        undefined,
      ]);
      expect(
        script.licenceOfText("Licensed for reading only.")
      ).toBeUndefined();
    });

    it("finds a site's repositories by their GitHub homepage, with or without its scheme, never a fork", () => {
      expect(
        script.homepageRepositories(
          [
            { homepage: "https://developers.autonomi.com/", name: "b-site" },
            { homepage: "developers.autonomi.com", name: "a-site" },
            { homepage: "https://docs.autonomi.com", name: "docs" },
            {
              fork: true,
              homepage: "https://developers.autonomi.com",
              name: "fork",
            },
            { name: "none" },
          ],
          "developers.autonomi.com"
        )
      ).toStrictEqual(["a-site", "b-site"]);
    });

    it("gives each site's files their repositories' licence, and keeps the licence texts and notices as files, hashed", async () => {
      const { files, text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web(everything()),
      });
      const snapshot = JSON.parse(text) as { files: Entry[] };
      const licenceOf = (path: string): string | undefined =>
        snapshot.files.find((entry) => entry.path === path)?.licence;
      const notice = snapshot.files.find(
        ({ path }) => path === "licences/autonomi-developers-site/NOTICE"
      );

      expect(
        [
          "autonomi-docs.md",
          "autonomi-docs-2.md",
          "autonomi-docs-pages.md",
          "autonomi-developers.md",
          "autonomi-facts.json",
          "skill/SKILL.md",
        ].map(licenceOf)
      ).toStrictEqual([
        "Apache-2.0 OR MIT",
        "Apache-2.0 OR MIT",
        "Apache-2.0",
        "MIT",
        "MIT",
        script.SKILLS_LICENCE,
      ]);
      expect(notice).toStrictEqual({
        bytes: encode("Autonomi developers' site\n").length,
        licence: "MIT",
        path: "licences/autonomi-developers-site/NOTICE",
        sha256: sha256("Autonomi developers' site\n"),
        source: "github.com/WithAutonomi/autonomi-developers-site",
        url: `https://raw.githubusercontent.com/WithAutonomi/autonomi-developers-site/${"d".repeat(40)}/NOTICE`,
      });
      expect(
        new TextDecoder().decode(
          files.find(
            ({ path }) => path === "licences/autonomi-learn-docs/LICENSE-MIT"
          )?.bytes
        )
      ).toBe(MIT_TEXT);
      expect(
        snapshot.files.some(({ path }) =>
          path.includes("autonomi-developers-fork")
        )
      ).toBe(false);
    });

    it("lists no decision once a repository states the site's licence", async () => {
      const { text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web(everything()),
      });
      const snapshot = JSON.parse(text) as {
        files: Entry[];
        sources: Source[];
      };

      expect(
        snapshot.files.find(({ path }) => path === "autonomi-facts.json")
      ).toMatchObject({ licence: "MIT" });
      expect(snapshot.sources[1]).toMatchObject({
        licence: "MIT",
        name: "developers.autonomi.com",
      });
      expect(text).not.toContain('"includedBy":');
    });

    it("lists each site's repositories with their commits, licences, licence files and the files they cover", async () => {
      const { text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web(everything()),
      });
      const { sources } = JSON.parse(text) as { sources: Source[] };

      expect(sources.map(({ licence, name }) => [name, licence])).toStrictEqual(
        [
          ["docs.autonomi.com", "(Apache-2.0 OR MIT) AND (Apache-2.0)"],
          ["developers.autonomi.com", "MIT"],
          ["github.com/WithAutonomi/skills", script.SKILLS_LICENCE],
        ]
      );
      expect(sources[0].repositories?.[0]).toStrictEqual({
        commit: "a".repeat(40),
        covers: ["autonomi-docs-2.md", "autonomi-docs.md"],
        licence: "Apache-2.0 OR MIT",
        licenceFiles: [
          "licences/autonomi-learn-docs/LICENSE-APACHE",
          "licences/autonomi-learn-docs/LICENSE-MIT",
        ],
        name: "github.com/WithAutonomi/autonomi-learn-docs",
      });
      expect(
        sources[1].repositories?.map(({ covers, name }) => [name, covers])
      ).toStrictEqual([
        [
          "github.com/WithAutonomi/autonomi-developers-site",
          ["autonomi-developers.md", "autonomi-facts.json"],
        ],
      ]);
    });

    it("takes a NOTICE beside the skill's licence texts with them", async () => {
      const { files, text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web({
          ...everything(),
          [`${API}/contents/?ref=${COMMIT}`]: JSON.stringify([
            { name: "LICENSE-APACHE", type: "file" },
            { name: "LICENSE-MIT", type: "file" },
            { name: "NOTICE", type: "file" },
          ]),
          [`${RAW}/NOTICE`]: "Autonomi skills\n",
        }),
      });
      const { sources } = JSON.parse(text) as { sources: Source[] };

      expect(
        new TextDecoder().decode(
          files.find(({ path }) => path === "skill/NOTICE")?.bytes
        )
      ).toBe("Autonomi skills\n");
      expect(
        sources.find(({ name }) => name === "github.com/WithAutonomi/skills")
      ).toMatchObject({
        licenceFiles: [
          "skill/LICENSE-APACHE",
          "skill/LICENSE-MIT",
          "skill/NOTICE",
        ],
      });
    });

    it("keeps Not stated by the site for a site no repository has as its homepage, and for it alone, the project's decision to include it beside it", async () => {
      const { text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web(
          everything(
            REPOSITORIES.filter(
              ({ name }) => name !== "autonomi-developers-site"
            )
          )
        ),
      });
      const snapshot = JSON.parse(text) as {
        files: Entry[];
        sources: Source[];
      };
      const facts = snapshot.files.find(
        ({ path }) => path === "autonomi-facts.json"
      );

      expect(
        snapshot.files
          .filter(
            ({ includedBy, licence }) =>
              licence === script.NOT_STATED || includedBy
          )
          .map(({ includedBy, path }) => [path, includedBy])
      ).toStrictEqual([
        ["autonomi-developers.md", DECISION],
        ["autonomi-facts.json", DECISION],
      ]);
      expect(Object.keys(facts ?? {})).toStrictEqual([
        "bytes",
        "includedBy",
        "licence",
        "path",
        "sha256",
        "source",
        "title",
        "url",
      ]);
      expect(snapshot.sources[1]).toStrictEqual({
        includedBy: DECISION,
        licence: script.NOT_STATED,
        name: "developers.autonomi.com",
        repositories: [],
        urls: [
          "https://developers.autonomi.com/llms.txt",
          "https://developers.autonomi.com/facts.json",
        ],
      });
      expect(
        snapshot.sources.filter(({ includedBy }) => includedBy)
      ).toHaveLength(1);
    });
  });

  describe("licences, on a snapshot already written", () => {
    let folder: string;

    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), "ant-docs-licences-"));
    });

    afterEach(() => {
      rmSync(folder, { force: true, recursive: true });
    });

    it("takes the licences again, the documentation left as it is, the licences folder written anew", async () => {
      const out = join(folder, "docs");

      script.writeSnapshot(
        out,
        await script.fetchSnapshot({
          date: "2026-11-04",
          get: web(everything()),
        })
      );

      const page = readFileSync(join(out, "autonomi-docs.md"));
      const dual = REPOSITORIES.filter(
        ({ name }) => name !== "autonomi-developers-site"
      ).map((repository) =>
        repository.name === "autonomi-llm-docs"
          ? {
              ...repository,
              files: { "LICENSE-APACHE": APACHE_TEXT, "LICENSE-MIT": MIT_TEXT },
            }
          : repository
      );
      const { rows } = await script.licenceSnapshot(out, {
        get: web(everything(dual)),
      });
      const snapshot = JSON.parse(
        readFileSync(join(out, "SNAPSHOT.json"), "utf8")
      ) as { files: Entry[] };

      expect(
        rows.map(({ includedBy, licence, site: name }) => [
          name,
          licence,
          includedBy,
        ])
      ).toStrictEqual([
        ["docs.autonomi.com", "Apache-2.0 OR MIT", undefined],
        ["docs.autonomi.com", "Apache-2.0 OR MIT", undefined],
        ["developers.autonomi.com", script.NOT_STATED, DECISION],
      ]);
      expect(readFileSync(join(out, "autonomi-docs.md")).equals(page)).toBe(
        true
      );
      expect(existsSync(join(out, "licences/autonomi-developers-site"))).toBe(
        false
      );
      expect(
        snapshot.files.every(
          ({ path, sha256: hash }) =>
            createHash("sha256")
              .update(readFileSync(join(out, path)))
              .digest("hex") === hash
        )
      ).toBe(true);
      expect(
        snapshot.files.find(({ path }) => path === "autonomi-docs-pages.md")
          ?.licence
      ).toBe("Apache-2.0 OR MIT");
    });

    it("asks nothing and writes nothing when a file of the documentation is not the one listed", async () => {
      const out = join(folder, "docs");
      const asked: string[] = [];

      script.writeSnapshot(
        out,
        await script.fetchSnapshot({
          date: "2026-11-04",
          get: web(everything()),
        })
      );
      writeFileSync(join(out, "autonomi-facts.json"), "{}");

      const listed = readFileSync(join(out, "SNAPSHOT.json"), "utf8");

      await expect(
        script.licenceSnapshot(out, { get: web(everything(), asked) })
      ).rejects.toThrow(
        "autonomi-facts.json is not the file SNAPSHOT.json lists"
      );
      expect(asked).toStrictEqual([]);
      expect(readFileSync(join(out, "SNAPSHOT.json"), "utf8")).toBe(listed);
    });

    it("writes a changed file's line again with the licence it finds, the hash following", async () => {
      const out = join(folder, "docs");

      script.writeSnapshot(
        out,
        await script.fetchSnapshot({
          date: "2026-11-04",
          get: web({
            ...everything(),
            "https://docs.autonomi.com/llms-full.txt/1": PICTURED_PART_2,
          }),
        })
      );

      const apacheAlone = REPOSITORIES.map((repository) =>
        repository.name === "autonomi-learn-docs" ||
        repository.name === "autonomi-developer-docs"
          ? { ...repository, files: { "LICENSE-APACHE": APACHE_TEXT } }
          : repository
      );

      await script.licenceSnapshot(out, { get: web(everything(apacheAlone)) });

      const page = readFileSync(join(out, "autonomi-docs-2.md"), "utf8");
      const entry = (
        JSON.parse(readFileSync(join(out, "SNAPSHOT.json"), "utf8")) as {
          files: Entry[];
        }
      ).files.find(({ path }) => path === "autonomi-docs-2.md");

      expect(page).toBe(picturedPart2Kept("Apache-2.0"));
      expect(entry).toMatchObject({
        bytes: encode(page).length,
        fetched: {
          bytes: encode(PICTURED_PART_2).length,
          sha256: sha256(PICTURED_PART_2),
        },
        licence: "Apache-2.0",
        pictures: 1,
        sha256: sha256(page),
      });
    });
  });

  describe("remote pictures", () => {
    it("become their alt text, or nothing without one, outside code", () => {
      expect(
        script.stripRemotePictures(
          [
            'A ![Lucky the dog](https://example.com/lucky.jpg "Lucky") and ![](//cdn.example/x.png).',
            "![a [b] c](https://example.com/c.png)",
            '<img src="https://example.com/d.png" alt="The stack">',
            '<img srcset="https://example.com/e.png 1x, /e2.png 2x">',
            "Inline `![x](https://example.com/f.png)` stays.",
            "```html",
            '<img src="https://example.com/g.png">',
            "```",
          ].join("\n")
        )
      ).toStrictEqual({
        pictures: 5,
        text: [
          "A [picture: Lucky the dog] and .",
          String.raw`[picture: a \[b\] c]`,
          "[picture: The stack]",
          "",
          "Inline `![x](https://example.com/f.png)` stays.",
          "```html",
          '<img src="https://example.com/g.png">',
          "```",
        ].join("\n"),
      });
    });

    it("leave a figure's caption, a figure with nothing else goes, and pictures of the OS's own stay", () => {
      expect(
        script.stripRemotePictures(
          [
            '<figure><img src="https://content.gitbook.com/a.png" alt=""><figcaption><p>The network</p></figcaption></figure>',
            '<figure><img src="https://content.gitbook.com/b.png" alt=""><figcaption></figcaption></figure>',
            '<img src="/System/Icons/ant.png" alt="Ant"> ![logo](images/logo.png)',
          ].join("\n")
        )
      ).toStrictEqual({
        pictures: 2,
        text: [
          "<figure><figcaption><p>The network</p></figcaption></figure>",
          "",
          '<img src="/System/Icons/ant.png" alt="Ant"> ![logo](images/logo.png)',
        ].join("\n"),
      });
    });

    it("are taken out as the snapshot is fetched, the file beginning with a line that says so, SNAPSHOT.json listing what is written and what was fetched", async () => {
      const { files, text } = await script.fetchSnapshot({
        date: "2026-11-04",
        get: web({
          ...everything(),
          "https://docs.autonomi.com/llms-full.txt/1": PICTURED_PART_2,
        }),
      });
      const written = files.find(({ path }) => path === "autonomi-docs-2.md");
      const entry = (JSON.parse(text) as { files: Entry[] }).files.find(
        ({ path }) => path === "autonomi-docs-2.md"
      );
      const stripped = new TextDecoder().decode(written?.bytes);

      expect(stripped).toBe(picturedPart2Kept("Apache-2.0 OR MIT"));
      expect(entry).toMatchObject({
        bytes: encode(stripped).length,
        fetched: {
          bytes: encode(PICTURED_PART_2).length,
          sha256: sha256(PICTURED_PART_2),
        },
        pictures: 1,
        sha256: sha256(stripped),
      });
      expect(
        new TextDecoder().decode(
          files.find(({ path }) => path === "autonomi-docs.md")?.bytes
        )
      ).toBe(PART_1);
    });
  });

  describe("the line a changed file begins with (Apache-2.0 §4(b))", () => {
    it("says what was changed, when it was fetched, and its licence: the documentation's as the OS ships it", () => {
      const shipped = readFileSync(
        join(process.cwd(), "public/System/Ant/docs/autonomi-docs.md"),
        "utf8"
      );

      expect(
        script.changeNotice({
          date: "2026-11-04",
          licence: "Apache-2.0 OR MIT",
          path: "autonomi-docs.md",
          pictures: 130,
          source: "docs.autonomi.com",
        })
      ).toBe(DOCS_NOTICE);
      expect(
        shipped.startsWith(`${DOCS_NOTICE}\n\n> This is part 1 of 2`)
      ).toBe(true);
    });

    it("says one picture as one, points to the skill's licence beside it, and of a licence not stated says so, with the project's decision where it has one", () => {
      expect(
        NOTICE_CASES.map(([licence, path, source]) =>
          script.changeNotice({
            date: "2026-11-04",
            licence,
            path,
            pictures: 1,
            source,
          })
        )
      ).toStrictEqual([
        "> Autonomi OS: this copy of github.com/WithAutonomi/skills's text is as fetched on 2026-11-04 except that its 1 picture was removed (it was a link to another website). Licence: MIT OR Apache-2.0, see skill/.",
        "> Autonomi OS: this copy of developers.autonomi.com's text is as fetched on 2026-11-04 except that its 1 picture was removed (it was a link to another website). Licence: not stated by the site; included by project decision 2026-11-10.",
        "> Autonomi OS: this copy of example.com's text is as fetched on 2026-11-04 except that its 1 picture was removed (it was a link to another website). Licence: not stated by the site.",
      ]);
    });

    it("comes off as it went on, and a text without one at its top stays as it is", () => {
      expect([
        script.withoutChangeNotice(`${DOCS_NOTICE}\n\n# Docs\n`),
        script.withoutChangeNotice(`${DOCS_NOTICE}\r\n\r\n# Docs\r\n`),
        script.withoutChangeNotice(PART_1),
        script.withoutChangeNotice(`# Docs\n\n${DOCS_NOTICE}\n`),
      ]).toStrictEqual([
        "# Docs\n",
        "# Docs\r\n",
        PART_1,
        `# Docs\n\n${DOCS_NOTICE}\n`,
      ]);
    });
  });

  describe("strip, offline, on a snapshot already written", () => {
    let folder: string;

    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), "ant-docs-strip-"));
    });

    afterEach(() => {
      rmSync(folder, { force: true, recursive: true });
    });

    const writeOld = (page: string, listed: Partial<Entry> = {}): void => {
      writeFileSync(join(folder, "autonomi-docs.md"), page);
      writeFileSync(
        join(folder, "SNAPSHOT.json"),
        JSON.stringify({
          date: "2026-11-04",
          files: [
            {
              bytes: encode(page).length,
              licence: "Apache-2.0 OR MIT",
              path: "autonomi-docs.md",
              sha256: sha256(page),
              source: "docs.autonomi.com",
              url: "https://docs.autonomi.com/llms-full.txt",
              ...listed,
            },
          ],
          sources: [{ commit: COMMIT, name: "github.com/WithAutonomi/skills" }],
        })
      );
    };
    const PAGE =
      '# Docs\n\n<figure><img src="https://content.gitbook.com/a.png" alt=""><figcaption></figcaption></figure>\n![Map](https://lh7.example/m.png)\n';

    it("takes the pictures out, puts the line that says so at the file's top, and writes SNAPSHOT.json again, the fetched hash kept", () => {
      writeOld(PAGE);

      const changed = script.stripSnapshot(folder);
      const page = readFileSync(join(folder, "autonomi-docs.md"), "utf8");
      const snapshot = JSON.parse(
        readFileSync(join(folder, "SNAPSHOT.json"), "utf8")
      ) as { date: string; files: Entry[] };

      expect(changed).toStrictEqual([
        { notice: true, path: "autonomi-docs.md", pictures: 2 },
      ]);
      expect(page).toBe(
        "> Autonomi OS: this copy of docs.autonomi.com's text is as fetched on 2026-11-04 except that its 2 pictures were removed (they were links to other websites). Licence: Apache-2.0 OR MIT, see licences/.\n\n# Docs\n\n\n[picture: Map]\n"
      );
      expect(snapshot.date).toBe("2026-11-04");
      expect(snapshot.files[0]).toMatchObject({
        bytes: encode(page).length,
        fetched: {
          bytes: encode(PAGE).length,
          sha256: sha256(PAGE),
        },
        pictures: 2,
        sha256: sha256(page),
      });
    });

    it("gives a file changed before its line, once: the hash follows, the fetched one and the count stay", () => {
      const before = "> This is part 1 of 2.\n\n# Docs\n\n\n[picture: Map]\n";
      const fetched = { bytes: 249_174, sha256: "2f".repeat(32) };

      writeOld(before, { fetched, pictures: 130 });

      const changed = script.stripSnapshot(folder);
      const page = readFileSync(join(folder, "autonomi-docs.md"), "utf8");
      const [entry] = (
        JSON.parse(readFileSync(join(folder, "SNAPSHOT.json"), "utf8")) as {
          files: Entry[];
        }
      ).files;

      expect(changed).toStrictEqual([
        { notice: true, path: "autonomi-docs.md", pictures: 0 },
      ]);
      expect(page).toBe(`${DOCS_NOTICE}\n\n${before}`);
      expect(entry).toMatchObject({
        bytes: encode(page).length,
        fetched,
        pictures: 130,
        sha256: sha256(page),
      });
      expect(script.stripSnapshot(folder)).toStrictEqual([]);
    });

    it("puts the project's decision beside a licence not stated, and none beside one stated, as LICENCE_TABLE has it", () => {
      const docs = "# Docs\n";
      const facts = '{"network":{"name":"Autonomi"}}';

      writeFileSync(join(folder, "autonomi-docs.md"), docs);
      writeFileSync(join(folder, "autonomi-facts.json"), facts);
      writeFileSync(
        join(folder, "SNAPSHOT.json"),
        JSON.stringify({
          date: "2026-11-04",
          files: [
            {
              bytes: encode(docs).length,
              includedBy: "someone's say-so",
              licence: "Apache-2.0 OR MIT",
              path: "autonomi-docs.md",
              sha256: sha256(docs),
              source: "docs.autonomi.com",
              url: script.DOCS_URL,
            },
            {
              bytes: encode(facts).length,
              licence: script.NOT_STATED,
              path: "autonomi-facts.json",
              sha256: sha256(facts),
              source: "developers.autonomi.com",
              url: "https://developers.autonomi.com/facts.json",
            },
          ],
          sources: [
            { licence: "Apache-2.0 OR MIT", name: "docs.autonomi.com" },
            { licence: script.NOT_STATED, name: "developers.autonomi.com" },
          ],
        })
      );

      script.stripSnapshot(folder);

      const snapshot = JSON.parse(
        readFileSync(join(folder, "SNAPSHOT.json"), "utf8")
      ) as { files: Entry[]; sources: Source[] };

      expect(
        snapshot.files.map(({ includedBy, path }) => [path, includedBy])
      ).toStrictEqual([
        ["autonomi-docs.md", undefined],
        ["autonomi-facts.json", DECISION],
      ]);
      expect(
        snapshot.sources.map(({ includedBy, name }) => [name, includedBy])
      ).toStrictEqual([
        ["docs.autonomi.com", undefined],
        ["developers.autonomi.com", DECISION],
      ]);
      expect(readFileSync(join(folder, "autonomi-docs.md"), "utf8")).toBe(docs);
    });

    it("leaves a stripped snapshot as it is, and refuses a file that is not the one listed", () => {
      writeOld(PAGE);
      script.stripSnapshot(folder);

      const once = readFileSync(join(folder, "SNAPSHOT.json"), "utf8");
      const again = script.stripSnapshot(folder);

      writeFileSync(join(folder, "autonomi-docs.md"), "# Changed by hand\n");

      expect(again).toStrictEqual([]);
      expect(readFileSync(join(folder, "SNAPSHOT.json"), "utf8")).toBe(once);
      expect(() => script.stripSnapshot(folder)).toThrow(
        "autonomi-docs.md is not the file SNAPSHOT.json lists"
      );
    });
  });

  describe("its command line", () => {
    it("takes --out and --date, strip with --out, and refuses anything else", () => {
      expect(
        script.parseArgs(["--out", "/tmp/docs", "--date", "2026-11-04"])
      ).toMatchObject({
        command: "fetch",
        date: "2026-11-04",
        out: "/tmp/docs",
      });
      expect(script.parseArgs(["strip", "--out", "/tmp/docs"])).toMatchObject({
        command: "strip",
        out: "/tmp/docs",
      });
      expect(
        script.parseArgs(["licences", "--out", "/tmp/docs"])
      ).toMatchObject({ command: "licences", out: "/tmp/docs" });
      expect(() => script.parseArgs(["--date", "today"])).toThrow("Usage");
      expect(() => script.parseArgs(["strip", "--date", "2026-11-04"])).toThrow(
        "Usage"
      );
    });
  });
});
