const { createHash } = require("crypto");
const { existsSync, readFileSync, writeFileSync } = require("fs");
const { withoutChangeNotice } = require("./antDocs");
const { join, resolve } = require("path");

const ROOT = join(__dirname, "..");
const ANT_FOLDER = join(ROOT, "public", "System", "Ant");
const OS_FOLDER = "/System/Ant";
const SNAPSHOT_FOLDER = "docs";
const SNAPSHOT_FILE = "SNAPSHOT.json";
const HELP_FILE = "os-help.md";
const OUT_FILE = "docs.sqlite";
const FORMAT = "autonomi-os-ant-docs";
const VERSION = "1";
const MAX_PASSAGE_CHARS = 800;
const HELP_LICENCE = "MIT";

const SOURCES = {
  developers: "autonomi-developers",
  docs: "autonomi-docs",
  help: "os-help",
  skill: "autonomi-skill",
};

const UNTOLD_FACTS = new Set([
  "_meta",
  "_note",
  "registry_checks",
  "registry_checks_note",
  "sources",
  "verification_mode",
  "verified",
  "verified_date",
]);


// eslint-disable-next-line no-control-regex -- control characters are what it removes
const CONTROL_CHARACTERS = /[\u0000-\u0008\v\f\u000E-\u001F\u007F]/g;

const tidyText = (text) =>
  text
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(CONTROL_CHARACTERS, " ")
    .replaceAll(/[^\S\n]+/g, " ")
    .replaceAll(/ ?\n ?/g, "\n")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();

const SPLITS = [
  { joiner: "\n\n", split: (text) => text.split(/\n\s*\n/) },
  { joiner: "\n", split: (text) => text.split("\n") },
  { joiner: " ", split: (text) => text.split(/(?<=[!.?…])\s+/) },
  { joiner: " ", split: (text) => text.split(/\s+/) },
];

const piecesOf = (text, joiner, max, level = 0) => {
  if (text.length <= max) return text ? [{ joiner, text }] : [];

  const splitting = SPLITS[level];

  if (!splitting) {
    const cuts = [];

    for (let at = 0; at < text.length; at += max) {
      cuts.push({
        joiner: at === 0 ? joiner : "",
        text: text.slice(at, at + max),
      });
    }

    return cuts;
  }

  return splitting
    .split(text)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part, index) =>
      piecesOf(part, index === 0 ? joiner : splitting.joiner, max, level + 1)
    );
};

const cutPassages = (text, max = MAX_PASSAGE_CHARS) => {
  const passages = [];
  let current = "";

  for (const { joiner, text: piece } of piecesOf(tidyText(text), "", max)) {
    if (!current) {
      current = piece;
    } else if (current.length + joiner.length + piece.length <= max) {
      current += joiner + piece;
    } else {
      passages.push(current);
      current = piece;
    }
  }

  if (current) passages.push(current);

  return passages;
};


const ENTITIES = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

const decodeEntities = (text) =>
  text.replaceAll(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === "#") {
      const code =
        name[1] === "x" || name[1] === "X"
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);

      return code > 0 && code <= 0x10_ff_ff
        ? String.fromCodePoint(code)
        : whole;
    }

    return ENTITIES[name.toLowerCase()] ?? whole;
  });

const HTML_TAG =
  /<\/?(?:a|abbr|article|audio|b|blockquote|br|button|caption|cite|code|col|colgroup|dd|del|details|div|dl|dt|em|figcaption|figure|footer|h[1-6]|header|hr|i|iframe|img|input|ins|kbd|label|li|mark|nav|ol|p|picture|pre|q|s|section|small|source|span|strong|sub|summary|sup|svg|table|tbody|td|tfoot|th|thead|tr|u|ul|video)\b[^>]*>/gi;

const plainInline = (text) =>
  decodeEntities(
    text
      .replaceAll(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replaceAll(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replaceAll(HTML_TAG, "")
      .replaceAll(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
      .replaceAll(/(?<![\w*])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\w*])/g, "$1")
      .replaceAll(/\\([!"#$%&'()*+,./:;<=>?@[\\\]^_`{|}~-])/g, "$1")
  );

const headingText = (raw) =>
  plainInline(raw.replace(/\s+#+\s*$/, ""))
    .replaceAll(/`/g, "")
    .replaceAll(/\s+/g, " ")
    .trim();

const headingKey = (text) => text.replaceAll(/\s+/g, " ").trim().toLowerCase();

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}(#{1,6})[\t ]+(.+?)\s*$/;

const markdownSections = (markdown) => {
  const sections = [{ body: [], heading: "", level: 0, occurrence: 0 }];
  const seen = new Map();
  let fence = "";

  markdown
    .replaceAll(/\r\n?/g, "\n")
    .split("\n")
    .forEach((line) => {
      const fenceMark = FENCE.exec(line)?.[1];

      if (fence) {
        if (
          fenceMark &&
          fenceMark[0] === fence[0] &&
          fenceMark.length >= fence.length
        ) {
          fence = "";
        }
      } else if (fenceMark) {
        fence = fenceMark;
      } else {
        const heading = HEADING.exec(line);

        if (heading) {
          const text = headingText(heading[2]);
          const key = headingKey(text);
          const occurrence = (seen.get(key) ?? 0) + 1;

          seen.set(key, occurrence);
          sections.push({
            body: [],
            heading: text,
            level: heading[1].length,
            occurrence,
          });

          return;
        }
      }

      sections[sections.length - 1].body.push(line);
    });

  return sections.map((section) => ({
    ...section,
    body: section.body.join("\n"),
  }));
};

const BLOCK_END =
  /<\/?(?:br|p|div|tr|li|ul|ol|table|thead|tbody|h[1-6]|blockquote|figure|figcaption|details|summary)\b[^>]*>/gi;

const plainText = (markdown) => {
  let fence = "";

  return markdown
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(/\{%[\s\S]*?%\}/g, "")
    .replaceAll(BLOCK_END, "\n")
    .replaceAll(/<\/t[dh]>/gi, " ")
    .split("\n")
    .flatMap((line) => {
      const fenceMark = FENCE.exec(line)?.[1];

      if (fence) {
        if (
          fenceMark &&
          fenceMark[0] === fence[0] &&
          fenceMark.length >= fence.length
        ) {
          fence = "";

          return [];
        }

        return [line];
      }

      if (fenceMark) {
        fence = fenceMark;

        return [];
      }

      if (/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line)) {
        return [""];
      }

      return [plainInline(line.replace(/^\s{0,3}>\s?/, ""))];
    })
    .join("\n");
};

const saysSomething = (text) => /[\p{L}\p{N}]/u.test(text);

const sectionPassages = (heading, occurrence, body, plain = plainText) =>
  cutPassages(plain(body))
    .filter(saysSomething)
    .map((text) => ({ heading, occurrence, text }));


const docsPages = (markdown) =>
  [
    ...markdown.matchAll(
      /^\s*[-*]\s*\[([^\]]+)\]\((https:\/\/docs\.autonomi\.com\/[^)\s]*)\)/gm
    ),
  ].map(([, title, url]) => ({
    title: headingText(title),
    url: url.endsWith("/index.md")
      ? url.slice(0, -"index.md".length)
      : url.replace(/\.md$/, ""),
  }));

const docsPartPages = (markdown) => {
  const pages = [];

  markdownSections(markdown).forEach((section) => {
    if (section.level === 1) {
      pages.push({ sections: [section], title: section.heading });
    } else if (section.level > 1 && pages.length > 0) {
      pages[pages.length - 1].sections.push(section);
    }
  });

  const last = pages.at(-1)?.sections.at(-1);

  if (last) {
    last.body = last.body.replace(
      /\n\s*-{3,}\s*\n+\s*\[(?:Next|Previous) Page\]\([^)]*\)\s*$/,
      ""
    );
  }

  return pages;
};

const withPageUrls = (pages, listed, fallback) => {
  let next = 0;

  return pages.map((page) => {
    const key = headingKey(page.title);
    const found = listed.findIndex(
      ({ title }, index) => index >= next && headingKey(title) === key
    );

    if (found === -1) return { ...page, url: fallback };

    next = found + 1;

    return { ...page, url: listed[found].url };
  });
};

const documentPassages = (title, sections, titleOccurrence = 1) =>
  sections.flatMap(({ body, heading, level, occurrence }) =>
    level === 0
      ? sectionPassages(title, titleOccurrence, body)
      : sectionPassages(heading, occurrence, body)
  );

const frontMatter = (markdown) => {
  const found = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(markdown);

  if (!found) return { fields: {}, rest: markdown };

  const fields = {};

  found[1].split(/\r?\n/).forEach((line) => {
    const field = /^([\w-]+):\s*(.+)$/.exec(line);

    if (field) fields[field[1]] = field[2].replace(/^"(.*)"$/, "$1");
  });

  return { fields, rest: markdown.slice(found[0].length) };
};

const markdownDocument = (markdown, details, fallbackTitle) => {
  const { fields, rest } = frontMatter(markdown);
  const sections = markdownSections(rest);
  const top = sections.find(({ level }) => level === 1);
  const title = details.title ?? top?.heading ?? fallbackTitle;
  const opening = top ?? sections[0];

  if (fields.description) {
    opening.body = `${fields.description}\n\n${opening.body}`;
  }

  return {
    ...details,
    passages: documentPassages(title, sections, top?.occurrence ?? 1),
    title,
  };
};

const factLines = (value, path = []) => {
  if (Array.isArray(value)) {
    return value.every((item) => item === null || typeof item !== "object")
      ? [`${path.join(".")}: ${value.join(", ")}`]
      : value.flatMap((item, index) =>
          factLines(item, [...path, String(index)])
        );
  }

  if (value !== null && typeof value === "object") {
    return Object.entries(value)
      .filter(([key]) => !UNTOLD_FACTS.has(key))
      .flatMap(([key, item]) => factLines(item, [...path, key]));
  }

  return [`${path.join(".")}: ${value === null ? "none" : String(value)}`];
};

const factsDocument = (json, details) => {
  const facts = JSON.parse(json);

  return {
    ...details,
    passages: Object.entries(facts)
      .filter(([key]) => !UNTOLD_FACTS.has(key))
      .flatMap(([key, value]) =>
        sectionPassages(key, 1, factLines(value).join("\n"), (text) => text)
      ),
  };
};

const antDocuments = (readFile) => {
  const read = (path) => {
    const text = readFile(path);

    return text === undefined ? undefined : withoutChangeNotice(text);
  };
  const documents = [];
  const snapshotText = read(`${SNAPSHOT_FOLDER}/${SNAPSHOT_FILE}`);
  const snapshot = snapshotText ? JSON.parse(snapshotText) : undefined;
  const files = snapshot?.files ?? [];
  const entry = (path) => files.find((file) => file.path === path);
  const osFile = (path) => `${OS_FOLDER}/${SNAPSHOT_FOLDER}/${path}`;
  const skillCommit = snapshot?.sources?.find(({ commit }) => commit)?.commit;
  const pagesEntry = entry("autonomi-docs-pages.md");
  const listed = pagesEntry
    ? docsPages(read(`${SNAPSHOT_FOLDER}/${pagesEntry.path}`) ?? "")
    : [];
  const parts = files
    .filter(({ path }) => /^autonomi-docs(?:-\d+)?\.md$/.test(path))
    .sort(
      (a, b) =>
        Number(/-(\d+)\.md$/.exec(a.path)?.[1] ?? 1) -
        Number(/-(\d+)\.md$/.exec(b.path)?.[1] ?? 1)
    );
  let pages = [];

  parts.forEach(({ licence, path }) => {
    const text = read(`${SNAPSHOT_FOLDER}/${path}`);

    if (text !== undefined) {
      pages = [
        ...pages,
        ...docsPartPages(text).map((page) => ({
          ...page,
          file: osFile(path),
          licence,
        })),
      ];
    }
  });

  withPageUrls(pages, listed, "https://docs.autonomi.com/").forEach(
    ({ file, licence, sections, title, url }) =>
      documents.push({
        file,
        licence,
        passages: documentPassages(title, sections),
        source: SOURCES.docs,
        title,
        url,
      })
  );

  const developers = entry("autonomi-developers.md");
  const developersText =
    developers && read(`${SNAPSHOT_FOLDER}/${developers.path}`);

  if (developersText !== undefined && developers) {
    documents.push(
      markdownDocument(
        developersText,
        {
          file: osFile(developers.path),
          licence: developers.licence,
          source: SOURCES.developers,
          url: "https://developers.autonomi.com/",
        },
        "Autonomi Developers"
      )
    );
  }

  const facts = entry("autonomi-facts.json");
  const factsText = facts && read(`${SNAPSHOT_FOLDER}/${facts.path}`);

  if (factsText !== undefined && facts) {
    documents.push(
      factsDocument(factsText, {
        file: osFile(facts.path),
        licence: facts.licence,
        source: SOURCES.developers,
        title: "Autonomi facts",
        url: facts.url,
      })
    );
  }

  files
    .filter(({ path }) =>
      /^skill\/(?:SKILL|references\/[\w.-]+)\.md$/.test(path)
    )
    .sort((a, b) =>
      a.path === "skill/SKILL.md"
        ? -1
        : b.path === "skill/SKILL.md"
          ? 1
          : a.path < b.path
            ? -1
            : 1
    )
    .forEach(({ licence, path }) => {
      const text = read(`${SNAPSHOT_FOLDER}/${path}`);

      if (text === undefined) return;

      documents.push(
        markdownDocument(
          text,
          {
            file: osFile(path),
            licence,
            source: SOURCES.skill,
            url: `https://github.com/WithAutonomi/skills/blob/${skillCommit ?? "main"}/skills/autonomi/${path.slice("skill/".length)}`,
          },
          path
        )
      );
    });

  const help = read(HELP_FILE);

  if (help !== undefined) {
    documents.push(
      markdownDocument(
        help,
        {
          file: `${OS_FOLDER}/${HELP_FILE}`,
          licence: HELP_LICENCE,
          source: SOURCES.help,
        },
        "Autonomi OS help"
      )
    );
  }

  return {
    date: snapshot?.date,
    documents: documents.filter(({ passages }) => passages.length > 0),
    files,
  };
};


const SCHEMA = `
PRAGMA page_size = 4096;
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE docs (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  licence TEXT NOT NULL,
  file TEXT NOT NULL
);
CREATE TABLE passages (
  id INTEGER PRIMARY KEY,
  docId INTEGER NOT NULL,
  heading TEXT NOT NULL,
  occurrence INTEGER NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX passages_of_doc ON passages (docId);
CREATE VIRTUAL TABLE passages_fts USING fts4(content="", title, heading, text, tokenize=unicode61 "remove_diacritics=2");
`;

const buildDocsDatabase = (SQL, { date, documents }) => {
  const db = new SQL.Database();

  try {
    db.exec(SCHEMA);

    const doc = db.prepare(
      "INSERT INTO docs (id, source, title, url, licence, file) VALUES (?, ?, ?, ?, ?, ?)"
    );
    const passage = db.prepare(
      "INSERT INTO passages (id, docId, heading, occurrence, text) VALUES (?, ?, ?, ?, ?)"
    );
    const search = db.prepare(
      "INSERT INTO passages_fts (docid, title, heading, text) VALUES (?, ?, ?, ?)"
    );
    let passageId = 0;

    db.exec("BEGIN");
    documents.forEach(
      ({ file, licence, passages, source, title, url }, index) => {
        const docId = index + 1;

        doc.run([docId, source, title, url ?? null, licence ?? "", file]);
        passages.forEach(({ heading, occurrence, text }) => {
          passageId += 1;
          passage.run([passageId, docId, heading, occurrence, text]);
          search.run([
            passageId,
            title,
            heading === title ? "" : heading,
            text,
          ]);
        });
      }
    );
    [
      ["format", FORMAT],
      ["version", VERSION],
      ["snapshot", date ?? ""],
      ["docs", String(documents.length)],
      ["passages", String(passageId)],
    ].forEach((row) =>
      db.run("INSERT INTO meta (key, value) VALUES (?, ?)", row)
    );
    db.exec("COMMIT");
    doc.free();
    passage.free();
    search.free();
    db.exec("INSERT INTO passages_fts (passages_fts) VALUES ('optimize')");
    db.exec("VACUUM");

    return db.export();
  } finally {
    db.close();
  }
};

const changedFiles = (files, readBytes) =>
  files
    .filter(({ path, sha256 }) => {
      const bytes = readBytes(`${SNAPSHOT_FOLDER}/${path}`);

      return (
        bytes !== undefined &&
        createHash("sha256").update(bytes).digest("hex") !== sha256
      );
    })
    .map(({ path }) => path);

const buildDocsIndex = async ({
  folder = ANT_FOLDER,
  initSqlJs = require("sql.js"),
  out = join(folder, OUT_FILE),
} = {}) => {
  const readBytes = (path) => {
    const at = join(folder, path);

    return existsSync(at) ? readFileSync(at) : undefined;
  };
  const read = (path) => readBytes(path)?.toString("utf8");
  const built = antDocuments(read);
  const changed = changedFiles(built.files, readBytes);
  const bytes = buildDocsDatabase(await initSqlJs(), built);
  const same = existsSync(out) && Buffer.from(bytes).equals(readFileSync(out));

  if (!same) writeFileSync(out, bytes);

  return {
    bytes: bytes.length,
    changed,
    date: built.date,
    docs: built.documents.length,
    out,
    passages: built.documents.reduce(
      (sum, { passages }) => sum + passages.length,
      0
    ),
    written: !same,
  };
};

module.exports = {
  antDocuments,
  buildDocsDatabase,
  buildDocsIndex,
  cutPassages,
  docsPages,
  docsPartPages,
  FORMAT,
  headingText,
  markdownSections,
  MAX_PASSAGE_CHARS,
  plainText,
  SOURCES,
  tidyText,
  VERSION,
  withPageUrls,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const option = (name) => {
    const at = args.indexOf(name);

    return at === -1 ? undefined : args[at + 1];
  };
  const folder = resolve(option("--folder") ?? ANT_FOLDER);

  buildDocsIndex({
    folder,
    out: resolve(option("--out") ?? join(folder, OUT_FILE)),
  })
    .then(({ bytes, changed, date, docs, out, passages, written }) => {
      changed.forEach((path) =>
        console.warn(
          `Ant's docs: ${path} is not the file SNAPSHOT.json lists (its SHA-256 differs); indexed as it is`
        )
      );
      if (!date) {
        console.warn(
          "Ant's docs: no snapshot of Autonomi's documentation; the OS's help alone is indexed"
        );
      }
      console.info(
        `Ant's docs: ${docs} documents, ${passages} passages${date ? ` (snapshot of ${date})` : ""}, ${Math.round(bytes / 1024)} KB ${written ? "written to" : "unchanged in"} ${out}`
      );
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
