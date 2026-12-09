const { createHash } = require("crypto");
const {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} = require("fs");
const { dirname, join, resolve } = require("path");

const ROOT = join(__dirname, "..");
const DEFAULT_OUT = join(ROOT, "public", "System", "Ant", "docs");
const SNAPSHOT_FILE = "SNAPSHOT.json";
const SKILLS_REPO = "WithAutonomi/skills";
const SKILL_FOLDER = "skills/autonomi";
const SKILLS_LICENCE = "MIT OR Apache-2.0";
const SKILLS_SOURCE = "github.com/WithAutonomi/skills";
const LICENCE_FILES = ["LICENSE-APACHE", "LICENSE-MIT"];
const NOT_STATED = "Not stated by the site";
const FETCH_TIMEOUT_MS = 60_000;
const USER_AGENT = "autonomi-os-ant-docs (scripts/antDocs.js)";
const SAFE_NAME = /^[\w-][\w.-]*$/;
const DOCS_URL = "https://docs.autonomi.com/llms-full.txt";
const MAX_DOCS_PARTS = 20;
const ORG = "WithAutonomi";
const LICENCES_FOLDER = "licences";
const LICENCE_NAME = /^(?:LICEN[CS]E|COPYING)(?:-[\w.]+)?(?:\.(?:md|txt))?$/i;
const NOTICE_NAME = /^NOTICE(?:\.(?:md|txt))?$/i;
const MAX_REPOSITORY_PAGES = 10;

const LICENCE_TABLE = [
  {
    files: /^autonomi-docs(?:-\d+)?\.md$/,
    repositories: ["autonomi-learn-docs", "autonomi-developer-docs"],
    site: "docs.autonomi.com",
  },
  {
    files: /^autonomi-docs-pages\.md$/,
    repositories: ["autonomi-llm-docs"],
    site: "docs.autonomi.com",
  },
  {
    files: /^autonomi-(?:developers\.md|facts\.json)$/,
    homepage: "developers.autonomi.com",
    includedBy: "project decision 2026-11-10",
    site: "developers.autonomi.com",
  },
];

const decisionOf = (path) =>
  LICENCE_TABLE.find(({ files }) => files.test(path))?.includedBy;

const docsPart = (index, url) => ({
  kind: "markdown",
  licence: NOT_STATED,
  path: index === 0 ? "autonomi-docs.md" : `autonomi-docs-${index + 1}.md`,
  source: "docs.autonomi.com",
  title: "Autonomi documentation",
  url,
});

const nextPartUrl = (text) => {
  const named =
    /^>\s*Next part:\s*(\S+)\s*$/m.exec(text)?.[1] ??
    /\[Next Page\]\((\S+?)\)\s*$/.exec(text)?.[1];

  return named &&
    /^https:\/\/docs\.autonomi\.com\/llms-full\.txt\/\d+$/.test(named)
    ? named
    : undefined;
};

const SITE_FILES = [
  {
    kind: "markdown",
    licence: NOT_STATED,
    path: "autonomi-docs-pages.md",
    source: "docs.autonomi.com",
    title: "Autonomi documentation: pages",
    url: "https://docs.autonomi.com/llms.txt",
  },
  {
    kind: "markdown",
    licence: NOT_STATED,
    path: "autonomi-developers.md",
    source: "developers.autonomi.com",
    title: "Autonomi for developers",
    url: "https://developers.autonomi.com/llms.txt",
  },
  {
    kind: "json",
    licence: NOT_STATED,
    path: "autonomi-facts.json",
    source: "developers.autonomi.com",
    title: "Autonomi facts",
    url: "https://developers.autonomi.com/facts.json",
  },
];

const rawUrlOf = (repository, commit, path) =>
  `https://raw.githubusercontent.com/${repository}/${commit}/${path}`;

const rawUrl = (commit, path) => rawUrlOf(SKILLS_REPO, commit, path);

const listingUrlOf = (repository, commit, folder) =>
  `https://api.github.com/repos/${repository}/contents/${folder}?ref=${commit}`;

const listingUrl = (commit, folder) =>
  listingUrlOf(SKILLS_REPO, commit, folder);

const bodyProblem = ({ kind }, bytes, contentType = "") => {
  if (bytes.length === 0) return "it is empty";
  if (/\btext\/html\b/i.test(contentType)) return "it is a web page";

  let text;

  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return "it is not UTF-8 text";
  }

  if (/^\s*<(?:!doctype\s+html|html[\s>])/i.test(text)) {
    return "it is a web page";
  }

  if (kind === "json") {
    try {
      JSON.parse(text);
    } catch {
      return "it is not JSON";
    }
  }

  return undefined;
};

const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");

const snapshotEntry = (
  { licence, path, source, title, url },
  bytes,
  { fetched, pictures = 0 } = {}
) => ({
  bytes: bytes.length,
  ...(pictures > 0 && fetched && { fetched }),
  licence,
  path,
  ...(pictures > 0 && { pictures }),
  sha256: sha256Of(bytes),
  source,
  ...(title && { title }),
  url,
});

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const MARKDOWN_PICTURE =
  /!\[((?:[^[\]\\]|\\.|\[(?:[^[\]\\]|\\.)*\])*)\]\(\s*(<[^>\n]*>|[^\s)]+)(?:\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^)\\]|\\.)*\)))?\s*\)/g;
const HTML_PICTURE = /<img\b[^>]*>/gi;
const EMPTY_FIGURE =
  /<figure\b[^>]*>\s*(?:<figcaption\b[^>]*>\s*<\/figcaption>\s*)?<\/figure>/gi;
const INLINE_CODE = /(`+)[\s\S]*?\1/g;

const isRemoteAddress = (address = "") =>
  /^(?:https?:)?\/\//i.test(address.trim().replace(/^<|>$/g, "").trim());

const attributeOf = (tag, name) => {
  const found = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    "i"
  ).exec(tag);

  return found ? (found[1] ?? found[2] ?? found[3]) : undefined;
};

const pictureText = (alt = "") => {
  const text = alt.replace(/\s+/g, " ").trim();

  return text ? `[picture: ${text.replaceAll(/[[\]]/g, "\\$&")}]` : "";
};

const stripProse = (text) => {
  let pictures = 0;
  const stripped = text
    .replace(MARKDOWN_PICTURE, (picture, alt, address) => {
      if (!isRemoteAddress(address)) return picture;

      pictures += 1;

      return pictureText(alt);
    })
    .replace(HTML_PICTURE, (tag) => {
      const srcset = attributeOf(tag, "srcset") ?? "";

      if (
        !isRemoteAddress(attributeOf(tag, "src")) &&
        !srcset
          .split(",")
          .some((one) => isRemoteAddress(one.trim().split(/\s+/)[0]))
      ) {
        return tag;
      }

      pictures += 1;

      return pictureText(attributeOf(tag, "alt"));
    });

  return {
    pictures,
    text: pictures > 0 ? stripped.replace(EMPTY_FIGURE, "") : stripped,
  };
};

const stripOutsideInlineCode = (text) => {
  let pictures = 0;
  let out = "";
  let from = 0;
  const strip = (prose) => {
    const done = stripProse(prose);

    pictures += done.pictures;

    return done.text;
  };

  for (const code of text.matchAll(INLINE_CODE)) {
    out += strip(text.slice(from, code.index)) + code[0];
    from = code.index + code[0].length;
  }

  out += strip(text.slice(from));

  return { pictures, text: out };
};

const stripRemotePictures = (markdown) => {
  const segments = [];
  let fence = "";

  markdown.split("\n").forEach((line) => {
    const mark = FENCE.exec(line)?.[1];
    const inCode = Boolean(fence);

    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) {
        fence = "";
      }
    } else if (mark) {
      fence = mark;
    }

    const code = inCode || Boolean(mark && !inCode);
    const last = segments.at(-1);

    if (last && last.code === code) last.lines.push(line);
    else segments.push({ code, lines: [line] });
  });

  let pictures = 0;
  const text = segments
    .map(({ code, lines }) => {
      if (code) return lines.join("\n");

      const done = stripOutsideInlineCode(lines.join("\n"));

      pictures += done.pictures;

      return done.text;
    })
    .join("\n");

  return { pictures, text };
};

const referenceFiles = (commit, listing) => {
  if (!Array.isArray(listing)) {
    throw new Error("GitHub's listing of the skill's references is not a list");
  }

  return listing
    .filter(
      (entry) =>
        entry &&
        entry.type === "file" &&
        typeof entry.name === "string" &&
        SAFE_NAME.test(entry.name)
    )
    .map(({ name }) => name)
    .sort()
    .map((name) => ({
      kind: name.toLowerCase().endsWith(".md") ? "markdown" : "text",
      licence: SKILLS_LICENCE,
      path: `skill/references/${name}`,
      source: SKILLS_SOURCE,
      url: rawUrl(commit, `${SKILL_FOLDER}/references/${name}`),
    }));
};

const noticeLicence = ({ licence, path, source }) => {
  if (licence !== NOT_STATED) {
    return `Licence: ${licence}, see ${
      source === SKILLS_SOURCE ? "skill/" : `${LICENCES_FOLDER}/`
    }.`;
  }

  const decision = decisionOf(path);

  return `Licence: not stated by the site${decision ? `; included by ${decision}` : ""}.`;
};

const changeNotice = ({ date, licence, path, pictures, source }) =>
  `> Autonomi OS: this copy of ${source}'s text is as fetched on ${date} except that its ${pictures} ${
    pictures === 1
      ? "picture was removed (it was a link to another website)"
      : "pictures were removed (they were links to other websites)"
  }. ${noticeLicence({ licence, path, source })}`;

const CHANGE_NOTICE = /^> Autonomi OS: this copy of [^\n]*\n(?:\r?\n)?/;

const withoutChangeNotice = (text) => text.replace(CHANGE_NOTICE, "");

const withChangeNotice = (text, notice) =>
  `${notice}\n\n${withoutChangeNotice(text)}`;

const snapshotMarkdown = (
  text,
  { before = 0, date, licence, path, source }
) => {
  const { pictures, text: stripped } = stripRemotePictures(
    withoutChangeNotice(text)
  );
  const total = before + pictures;

  return {
    pictures,
    text:
      total > 0
        ? withChangeNotice(
            stripped,
            changeNotice({ date, licence, path, pictures: total, source })
          )
        : stripped,
    total,
  };
};

const licenceFolder = (listings) =>
  listings.find(
    ({ listing }) =>
      Array.isArray(listing) &&
      LICENCE_FILES.every((name) =>
        listing.some((entry) => entry?.type === "file" && entry.name === name)
      )
  )?.folder;

const noticesOf = (listing) =>
  (Array.isArray(listing) ? listing : [])
    .filter(
      (entry) =>
        entry?.type === "file" &&
        typeof entry.name === "string" &&
        NOTICE_NAME.test(entry.name)
    )
    .map((entry) => entry.name)
    .sort();

const skillFiles = (commit, references, licenceAt, notices = []) => [
  {
    kind: "markdown",
    licence: SKILLS_LICENCE,
    path: "skill/SKILL.md",
    source: SKILLS_SOURCE,
    url: rawUrl(commit, `${SKILL_FOLDER}/SKILL.md`),
  },
  ...referenceFiles(commit, references),
  ...[...LICENCE_FILES, ...notices].map((name) => ({
    kind: "text",
    licence: SKILLS_LICENCE,
    path: `skill/${name}`,
    source: SKILLS_SOURCE,
    url: rawUrl(commit, licenceAt ? `${licenceAt}/${name}` : name),
  })),
];

const skillSource = (commit, notices = []) => ({
  commit,
  licence: SKILLS_LICENCE,
  licenceFiles: [...LICENCE_FILES, ...notices].map((name) => `skill/${name}`),
  name: SKILLS_SOURCE,
});

const SITE_URLS = [
  ["docs.autonomi.com", [DOCS_URL, SITE_FILES[0].url]],
  ["developers.autonomi.com", [SITE_FILES[1].url, SITE_FILES[2].url]],
];

const siteRowsLicence = (rows) =>
  siteLicenceOf(
    rows.map(({ licence }) => (licence === NOT_STATED ? undefined : licence))
  );

const siteSources = ({ repositories, rows }, paths) =>
  SITE_URLS.map(([site, urls]) => ({
    licence: siteRowsLicence(rows.filter((row) => row.site === site)),
    name: site,
    repositories: rows
      .filter((row) => row.site === site)
      .flatMap((row) =>
        row.repositories.map((name) => {
          const repository = repositories.find((one) => one.name === name);

          return {
            commit: repository.commit,
            covers: paths.filter((path) => row.files.test(path)).sort(),
            licence: repository.licence ?? NOT_STATED,
            licenceFiles: repository.files.map(
              (file) => `${LICENCES_FOLDER}/${name}/${file.name}`
            ),
            name: `github.com/${ORG}/${name}`,
          };
        })
      ),
    urls,
  }));

const withDecision = (listing, includedBy) => {
  const kept = Object.entries(listing).filter(([key]) => key !== "includedBy");

  return Object.fromEntries(
    listing.licence === NOT_STATED && includedBy
      ? [...kept, ["includedBy", includedBy]].sort(([a], [b]) =>
          a < b ? -1 : 1
        )
      : kept
  );
};

const snapshotText = ({ date, entries, sources }) =>
  `${JSON.stringify(
    {
      date,
      note: "Autonomi's documentation and agent skill as fetched by yarn ant:docs (scripts/antDocs.js), each file as it came but for its remote pictures, which are replaced by their text ([picture: …]) or left out, so that nothing of Ant's loads from the web, a file so changed beginning with a line that says so; the sites' licences are their source repositories' (licences/), and beside a licence not stated, includedBy names the project's decision to include the text all the same; indexed for Ant by scripts/antDocsIndex.js.",
      sources: sources.map((source) =>
        withDecision(
          source,
          LICENCE_TABLE.find(
            ({ includedBy, site }) => includedBy && site === source.name
          )?.includedBy
        )
      ),
      files: [...entries]
        .sort((a, b) => (a.path < b.path ? -1 : 1))
        .map((entry) => withDecision(entry, decisionOf(entry.path))),
    },
    undefined,
    2
  )}\n`.replaceAll("\n", "\r\n");

const today = () => new Date().toISOString().slice(0, 10);

const httpGet = async (url, accept = "*/*") => {
  const response = await fetch(url, {
    headers: { Accept: accept, "User-Agent": USER_AGENT },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `${url} answered ${response.status} ${response.statusText}`
    );
  }

  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "",
  };
};

const getJson = async (get, url) =>
  JSON.parse(
    new TextDecoder().decode(
      (await get(url, "application/vnd.github+json")).bytes
    )
  );

const licenceOfText = (text) => {
  if (/Apache License[\s\S]{0,200}Version 2\.0/i.test(text)) {
    return "Apache-2.0";
  }

  return /Permission is hereby granted, free of charge/i.test(text)
    ? "MIT"
    : undefined;
};

const repositoryLicenceOf = (texts, githubLicence) => {
  const found = new Set(texts.map(licenceOfText).filter(Boolean));

  if (found.has("Apache-2.0") && found.has("MIT")) return "Apache-2.0 OR MIT";
  if (found.size === 1) return [...found][0];

  return typeof githubLicence === "string" &&
    githubLicence &&
    githubLicence !== "NOASSERTION"
    ? githubLicence
    : undefined;
};

const siteLicenceOf = (licences) => {
  if (licences.length === 0 || licences.some((licence) => !licence)) {
    return NOT_STATED;
  }

  const distinct = [...new Set(licences)];

  return distinct.length === 1
    ? distinct[0]
    : distinct.map((licence) => `(${licence})`).join(" AND ");
};

const hostOf = (homepage) => {
  try {
    return new URL(
      /^https?:\/\//i.test(homepage) ? homepage : `https://${homepage}`
    ).hostname.toLowerCase();
  } catch {
    return undefined;
  }
};

const homepageRepositories = (listed, site) =>
  listed
    .filter(
      (repository) =>
        repository &&
        typeof repository.name === "string" &&
        SAFE_NAME.test(repository.name) &&
        !repository.fork &&
        typeof repository.homepage === "string" &&
        hostOf(repository.homepage) === site
    )
    .map(({ name }) => name)
    .sort();

const organisationRepositories = async (get) => {
  const listed = [];

  for (let page = 1; page <= MAX_REPOSITORY_PAGES; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const repositories = await getJson(
      get,
      `https://api.github.com/orgs/${ORG}/repos?type=public&per_page=100&page=${page}`
    );

    if (!Array.isArray(repositories)) {
      throw new Error(
        `GitHub's listing of the ${ORG} repositories is not a list`
      );
    }

    listed.push(...repositories);

    if (repositories.length < 100) break;
  }

  return listed;
};

const repositoryLicence = async (get, name) => {
  const repository = `${ORG}/${name}`;
  const info = await getJson(get, `https://api.github.com/repos/${repository}`);
  const branch = info?.default_branch;

  if (typeof branch !== "string" || !branch) {
    throw new Error(`GitHub did not name ${repository}'s default branch`);
  }

  const { sha: commit } = await getJson(
    get,
    `https://api.github.com/repos/${repository}/commits/${encodeURIComponent(branch)}`
  );

  if (typeof commit !== "string" || !/^[\da-f]{40}$/.test(commit)) {
    throw new Error(`GitHub did not give ${repository}'s latest commit`);
  }

  const listing = await getJson(get, listingUrlOf(repository, commit, ""));

  if (!Array.isArray(listing)) {
    throw new Error(`GitHub's listing of ${repository} is not a list`);
  }

  const names = listing
    .filter(
      (entry) =>
        entry?.type === "file" &&
        typeof entry.name === "string" &&
        SAFE_NAME.test(entry.name) &&
        (LICENCE_NAME.test(entry.name) || NOTICE_NAME.test(entry.name))
    )
    .map((entry) => entry.name)
    .sort();
  const files = [];

  for (const file of names) {
    const url = rawUrlOf(repository, commit, file);
    // eslint-disable-next-line no-await-in-loop
    const { bytes, contentType } = await get(url);
    const problem = bodyProblem({ kind: "text" }, bytes, contentType);

    if (problem) throw new Error(`${url}: ${problem}`);

    files.push({ bytes, name: file, url });
  }

  const licence = repositoryLicenceOf(
    files
      .filter((file) => LICENCE_NAME.test(file.name))
      .map((file) => new TextDecoder().decode(file.bytes)),
    info.license?.spdx_id
  );

  return {
    commit,
    files,
    githubLicence: info.license?.spdx_id ?? undefined,
    homepage: info.homepage ?? undefined,
    licence,
    name,
    notice: files.some((file) => NOTICE_NAME.test(file.name)),
  };
};

const fetchLicences = async (get) => {
  const listed = LICENCE_TABLE.some(({ homepage }) => homepage)
    ? await organisationRepositories(get)
    : [];
  const repositories = [];
  const rows = [];

  for (const row of LICENCE_TABLE) {
    const names =
      row.repositories ?? homepageRepositories(listed, row.homepage);

    for (const name of names) {
      if (!repositories.some((one) => one.name === name)) {
        // eslint-disable-next-line no-await-in-loop
        repositories.push(await repositoryLicence(get, name));
      }
    }

    const licence = siteLicenceOf(
      names.map((name) => repositories.find((one) => one.name === name).licence)
    );

    rows.push({
      files: row.files,
      ...(licence === NOT_STATED &&
        row.includedBy && { includedBy: row.includedBy }),
      licence,
      repositories: names,
      site: row.site,
    });
  }

  return { repositories, rows };
};

const withLicences = (licences, entries, skill) => {
  const licenceFiles = licences.repositories.flatMap((repository) =>
    repository.files.map((file) => ({
      bytes: file.bytes,
      entry: snapshotEntry(
        {
          licence: repository.licence ?? NOT_STATED,
          path: `${LICENCES_FOLDER}/${repository.name}/${file.name}`,
          source: `github.com/${ORG}/${repository.name}`,
          url: file.url,
        },
        file.bytes
      ),
    }))
  );
  const kept = entries
    .filter(({ path }) => !path.startsWith(`${LICENCES_FOLDER}/`))
    .map((entry) => {
      const row = licences.rows.find(({ files }) => files.test(entry.path));

      return row ? { ...entry, licence: row.licence } : entry;
    });
  const all = [...kept, ...licenceFiles.map(({ entry }) => entry)];

  return {
    entries: all,
    files: licenceFiles.map(({ bytes, entry }) => ({
      bytes,
      path: entry.path,
    })),
    sources: [
      ...siteSources(
        licences,
        kept.map(({ path }) => path)
      ),
      ...(skill ? [skill] : []),
    ],
  };
};

const fetchSnapshot = async ({ date = today(), get = httpGet } = {}) => {
  const repository = await getJson(
    get,
    `https://api.github.com/repos/${SKILLS_REPO}`
  );
  const branch = repository?.default_branch;

  if (typeof branch !== "string" || !branch) {
    throw new Error("GitHub did not name the skills' default branch");
  }

  const { sha: commit } = await getJson(
    get,
    `https://api.github.com/repos/${SKILLS_REPO}/commits/${encodeURIComponent(branch)}`
  );

  if (typeof commit !== "string" || !/^[\da-f]{40}$/.test(commit)) {
    throw new Error("GitHub did not give the skills' latest commit");
  }

  const references = await getJson(
    get,
    listingUrl(commit, `${SKILL_FOLDER}/references`)
  );
  const listings = [
    { folder: "", listing: await getJson(get, listingUrl(commit, "")) },
    {
      folder: SKILL_FOLDER,
      listing: await getJson(get, listingUrl(commit, SKILL_FOLDER)),
    },
  ];
  const licenceAt = licenceFolder(listings);
  const notices = noticesOf(
    listings.find(({ folder }) => folder === licenceAt)?.listing
  );

  if (licenceAt === undefined) {
    throw new Error(
      `The skills' repository has no ${LICENCE_FILES.join(" and ")} to carry with them`
    );
  }

  const taken = [];
  const take = async (file) => {
    const { bytes, contentType } = await get(file.url);
    const problem = bodyProblem(file, bytes, contentType);

    if (problem) throw new Error(`${file.url}: ${problem}`);

    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

    taken.push({ bytes, file, text });

    return text;
  };

  for (let index = 0, url = DOCS_URL; url !== undefined; index += 1) {
    if (index >= MAX_DOCS_PARTS) {
      throw new Error(
        `The documentation has more than ${MAX_DOCS_PARTS} parts`
      );
    }

    // eslint-disable-next-line no-await-in-loop
    url = nextPartUrl(await take(docsPart(index, url)));
  }

  for (const file of [
    ...SITE_FILES,
    ...skillFiles(commit, references, licenceAt, notices),
  ]) {
    // eslint-disable-next-line no-await-in-loop
    await take(file);
  }

  const licences = await fetchLicences(get);
  const kept = taken.map(({ bytes, file, text }) => {
    const licence =
      licences.rows.find(({ files }) => files.test(file.path))?.licence ??
      file.licence;
    const { total: pictures, text: written } =
      file.kind === "markdown"
        ? snapshotMarkdown(text, {
            date,
            licence,
            path: file.path,
            source: file.source,
          })
        : { text, total: 0 };
    const writtenBytes =
      pictures > 0 ? new TextEncoder().encode(written) : bytes;

    return {
      bytes: writtenBytes,
      entry: snapshotEntry({ ...file, licence }, writtenBytes, {
        fetched: { bytes: bytes.length, sha256: sha256Of(bytes) },
        pictures,
      }),
    };
  });
  const licensed = withLicences(
    licences,
    kept.map(({ entry }) => entry),
    skillSource(commit, notices)
  );

  return {
    files: [
      ...kept.map(({ bytes, entry }) => ({ bytes, path: entry.path })),
      ...licensed.files,
    ],
    text: snapshotText({
      date,
      entries: licensed.entries,
      sources: licensed.sources,
    }),
  };
};

const writeSnapshot = (out, { files, text }) => {
  const target = resolve(out);

  if (
    existsSync(target) &&
    readdirSync(target).length > 0 &&
    !existsSync(join(target, SNAPSHOT_FILE))
  ) {
    throw new Error(`${target} holds something other than a snapshot`);
  }

  const fresh = `${target}.new`;

  rmSync(fresh, { force: true, recursive: true });
  files.forEach(({ bytes, path }) => {
    mkdirSync(dirname(join(fresh, path)), { recursive: true });
    writeFileSync(join(fresh, path), bytes);
  });
  writeFileSync(join(fresh, SNAPSHOT_FILE), text);
  rmSync(target, { force: true, recursive: true });
  mkdirSync(dirname(target), { recursive: true });
  renameSync(fresh, target);

  return target;
};

const keptMarkdown = (entry, bytes, date) => {
  const kept = snapshotMarkdown(
    new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes),
    {
      before: entry.pictures ?? 0,
      date,
      licence: entry.licence,
      path: entry.path,
      source: entry.source,
    }
  );
  const written = new TextEncoder().encode(kept.text);

  if (Buffer.from(written).equals(Buffer.from(bytes))) return undefined;

  return {
    bytes: written,
    entry: snapshotEntry(entry, written, {
      fetched: entry.fetched ?? { bytes: entry.bytes, sha256: entry.sha256 },
      pictures: kept.total,
    }),
    pictures: kept.pictures,
  };
};

const stripSnapshot = (out) => {
  const folder = resolve(out);
  const snapshotPath = join(folder, SNAPSHOT_FILE);

  if (!existsSync(snapshotPath)) {
    throw new Error(`${folder} holds no snapshot (${SNAPSHOT_FILE})`);
  }

  const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
  const changed = [];
  const writes = [];
  const entries = (snapshot.files ?? []).map((entry) => {
    if (!entry.path.endsWith(".md")) return entry;

    const at = join(folder, entry.path);
    const bytes = readFileSync(at);

    if (sha256Of(bytes) !== entry.sha256) {
      throw new Error(
        `${entry.path} is not the file ${SNAPSHOT_FILE} lists: take the snapshot again with yarn ant:docs`
      );
    }

    const kept = keptMarkdown(entry, bytes, snapshot.date);

    if (!kept) return entry;

    writes.push({ at, written: kept.bytes });
    changed.push({
      notice: kept.entry.pictures > 0,
      path: entry.path,
      pictures: kept.pictures,
    });

    return kept.entry;
  });

  writes.forEach(({ at, written }) => writeFileSync(at, written));
  writeFileSync(
    snapshotPath,
    snapshotText({
      date: snapshot.date,
      entries,
      sources: snapshot.sources ?? [],
    })
  );

  return changed;
};

const licenceSnapshot = async (out, { get = httpGet } = {}) => {
  const folder = resolve(out);
  const snapshotPath = join(folder, SNAPSHOT_FILE);

  if (!existsSync(snapshotPath)) {
    throw new Error(`${folder} holds no snapshot (${SNAPSHOT_FILE})`);
  }

  const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
  const entries = (snapshot.files ?? []).filter(
    ({ path }) => !path.startsWith(`${LICENCES_FOLDER}/`)
  );

  entries.forEach(({ path, sha256 }) => {
    if (sha256Of(readFileSync(join(folder, path))) !== sha256) {
      throw new Error(
        `${path} is not the file ${SNAPSHOT_FILE} lists: take the snapshot again with yarn ant:docs`
      );
    }
  });

  const licences = await fetchLicences(get);
  const licensed = withLicences(
    licences,
    entries,
    (snapshot.sources ?? []).find(({ name }) => name === SKILLS_SOURCE)
  );
  const writes = [];
  const kept = licensed.entries.map((entry) => {
    if (!entry.path.endsWith(".md") || !(entry.pictures > 0)) return entry;

    const at = join(folder, entry.path);
    const noticed = keptMarkdown(entry, readFileSync(at), snapshot.date);

    if (!noticed) return entry;

    writes.push({ at, written: noticed.bytes });

    return noticed.entry;
  });

  rmSync(join(folder, LICENCES_FOLDER), { force: true, recursive: true });
  licensed.files.forEach(({ bytes, path }) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), bytes);
  });
  writes.forEach(({ at, written }) => writeFileSync(at, written));
  writeFileSync(
    snapshotPath,
    snapshotText({
      date: snapshot.date,
      entries: kept,
      sources: licensed.sources,
    })
  );

  return licences;
};

const USAGE =
  "Usage: yarn ant:docs [--out <folder>] [--date <YYYY-MM-DD>] | yarn ant:docs licences [--out <folder>] | yarn ant:docs strip [--out <folder>]";

const parseArgs = (args) => {
  const command = ["licences", "strip"].includes(args[0]) ? args[0] : "fetch";
  const strip = command !== "fetch";
  const options = {
    command,
    date: today(),
    out: DEFAULT_OUT,
  };

  for (let at = strip ? 1 : 0; at < args.length; at += 1) {
    const value = args[at + 1];

    if (args[at] === "--out" && value) {
      options.out = value;
      at += 1;
    } else if (
      !strip &&
      args[at] === "--date" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value ?? "")
    ) {
      options.date = value;
      at += 1;
    } else {
      throw new Error(USAGE);
    }
  }

  return options;
};

module.exports = {
  bodyProblem,
  CHANGE_NOTICE,
  changeNotice,
  fetchLicences,
  homepageRepositories,
  LICENCE_TABLE,
  licenceOfText,
  licenceSnapshot,
  repositoryLicenceOf,
  siteLicenceOf,
  DEFAULT_OUT,
  DOCS_URL,
  docsPart,
  fetchSnapshot,
  LICENCE_FILES,
  licenceFolder,
  nextPartUrl,
  NOT_STATED,
  parseArgs,
  referenceFiles,
  SITE_FILES,
  SKILLS_LICENCE,
  SKILLS_SOURCE,
  skillFiles,
  SNAPSHOT_FILE,
  snapshotEntry,
  snapshotText,
  stripRemotePictures,
  stripSnapshot,
  withoutChangeNotice,
  writeSnapshot,
};

if (require.main === module) {
  (async () => {
    const { command, date, out } = parseArgs(process.argv.slice(2));

    if (command === "licences") {
      const { repositories, rows } = await licenceSnapshot(out);

      repositories.forEach((repository) =>
        console.info(
          `github.com/${ORG}/${repository.name} @ ${repository.commit.slice(0, 8)}: ${repository.licence ?? "no licence found"} (GitHub says ${repository.githubLicence ?? "none"}); homepage ${repository.homepage || "none"}; ${repository.files.map((file) => file.name).join(", ") || "no licence files"}${repository.notice ? "" : "; no NOTICE"}`
        )
      );
      rows.forEach((row) =>
        console.info(
          `${row.site} ${row.files}: ${row.licence}${row.repositories.length > 0 ? ` from ${row.repositories.join(" + ")}` : " (no repository found)"}${row.includedBy ? `; included by ${row.includedBy}` : ""}`
        )
      );
      console.info(`Rewrote ${SNAPSHOT_FILE} in ${resolve(out)}`);

      return;
    }

    if (command === "strip") {
      const listed = join(resolve(out), SNAPSHOT_FILE);
      const before = existsSync(listed) ? readFileSync(listed, "utf8") : "";
      const changed = stripSnapshot(out);

      changed.forEach(({ notice, path, pictures }) =>
        console.info(
          `${path}  ${pictures} remote pictures taken out${notice ? ", its notice at its top" : ""}`
        )
      );
      console.info(
        changed.length > 0 || readFileSync(listed, "utf8") !== before
          ? `Rewrote ${SNAPSHOT_FILE} in ${resolve(out)}`
          : `Nothing to take out or note in the snapshot in ${resolve(out)}`
      );

      return;
    }

    const snapshot = await fetchSnapshot({ date });
    const target = writeSnapshot(out, snapshot);
    const { files } = JSON.parse(snapshot.text);

    files.forEach(({ bytes, path, sha256 }) =>
      console.info(
        `${path}  ${bytes.toLocaleString("en")} bytes  sha256 ${sha256.slice(0, 16)}…`
      )
    );
    console.info(`Wrote the snapshot of ${date} to ${target}`);
  })().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
