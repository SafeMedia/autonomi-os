
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { parseMarkdown, plainText, rewriteLinks } from "./wiki/markdown.mjs";
import { writeZip } from "./wiki/zip.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WIKI = join(ROOT, "content", "wiki");
const SKILL_SOURCE = join(ROOT, "content", "skill");
const PUBLIC = join(ROOT, "public");
const DATA_DIR = join(ROOT, ".wiki");
const BASE = "/developers/";
const SKILL_BASE = "/developers/skill/";

const config = JSON.parse(readFileSync(join(WIKI, "wiki.json"), "utf8"));
const SITE = config.siteUrl.replace(/\/$/, "");
const skill = config.skill;
const zipName = `${skill.name}.zip`;
const URLS = {
  llms: `${SITE}/llms.txt`,
  llmsFull: `${SITE}/llms-full.txt`,
  skill: `${SITE}${SKILL_BASE}SKILL.md`,
  skillFolder: `${SITE}${SKILL_BASE}`,
  zip: `${SITE}${SKILL_BASE}${zipName}`,
};

const fail = (message) => {
  console.error(`[wiki] ${message}`);
  process.exit(1);
};

const read = (path) => readFileSync(path, "utf8").replace(/\r\n?/g, "\n");


const siteConstant = (name) => {
  const match = new RegExp(`export const ${name}(?::[^=]+)? = ([^;]+);`).exec(read(join(ROOT, "site.config.ts")));

  if (!match) fail(`site.config.ts has no ${name}`);

  return JSON.parse(match[1].trim());
};

const REPO_URL = siteConstant("REPO_URL");
const REPO_PUBLIC = siteConstant("REPO_PUBLIC") === true && REPO_URL !== "";

const caddyExcerpt = () => {
  const all = read(join(ROOT, "Caddyfile")).split("\n");
  const previews = all.findIndex((line) => line.includes("# Link previews ("));
  const previewsEnd = all.findIndex((line) => line.includes("# (The end of the link previews"));

  if ((previews < 0) !== (previewsEnd < 0)) fail("Caddyfile: the link previews' start or end is missing");

  const lines = previews < 0 ? all : [...all.slice(0, previews), ...all.slice(previewsEnd + 2)];
  const start = lines.findIndex((line) => line.includes("redir /autonomi-os "));
  const block = lines.findIndex((line) => line.includes("handle_path /autonomi-os/*"));
  const end = lines.findIndex((line, index) => index > block && line === "\t}");

  if (start < 0 || block < 0 || end < 0) fail("Caddyfile: the /autonomi-os/ block was not found");

  const body = lines
    .slice(start, end + 1)
    .filter((line) => !/^\s*#/.test(line))
    .map((line) => line.replace(/\t/g, "    "));

  return ["example.com {", ...body, "}"].join("\n").replace(/\n{3,}/g, "\n\n");
};

const nginxExample = () => read(join(ROOT, "examples", "nginx.conf")).trimEnd();

const repoPath = (path) => {
  if (!REPO_PUBLIC) return `\`${path}\``;

  return `[\`${path}\`](${REPO_URL}/${path.endsWith("/") ? "tree" : "blob"}/main/${encodeURI(path)})`;
};

const skillFiles = new Map();

const listSkillSource = (dir = SKILL_SOURCE, prefix = "") => {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.name.startsWith(".")) continue;

    const path = prefix ? `${prefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) listSkillSource(join(dir, entry.name), path);
    else if (entry.isFile()) skillFiles.set(path, readFileSync(join(dir, entry.name)));
    else fail(`content/skill/${path} is neither a file nor a folder`);
  }
};

listSkillSource();

const titleOfPage = (slug) => {
  const file = join(WIKI, "pages", ...(slug.includes("/") ? [`${slug}.md`] : [slug, "index.md"]));
  const match = /^---\n[\s\S]*?^title:\s*"?(.*?)"?\s*$/m.exec(read(file));

  if (!match) fail(`${slug} has no title`);

  return match[1];
};

const skillFileList = () =>
  [
    `- [SKILL.md](${SKILL_BASE}SKILL.md): the instructions, the same as the [Essentials](${BASE}${skill.body}/) page.`,
    ...Object.entries(skill.references).map(
      ([slug, file]) => `- [references/${file}](${SKILL_BASE}references/${file}): ${titleOfPage(slug)}`
    ),
    ...skill.files.map(({ path, text }) => {
      const files = path.endsWith("/") ? [...skillFiles.keys()].filter((file) => file.startsWith(path)) : [path];

      return `- ${files.map((file) => `[${file}](${SKILL_BASE}${file})`).join(", ")}: ${text}`;
    }),
  ].join("\n");

const TOKENS = {
  caddyfile: () => caddyExcerpt(),
  clone: () => (REPO_PUBLIC ? `git clone ${REPO_URL} autonomi-os` : "# from your copy of the repository (it is not public yet)"),
  cloneIntro: () => (REPO_PUBLIC ? "Clone the repository and build" : "Build"),
  file: (path) => {
    const file = join(SKILL_SOURCE, path);

    if (!path || path.includes("..") || !existsSync(file)) fail(`{{file:${path}}} names no file of content/skill`);

    return read(file).replace(/\n$/, "");
  },
  nginx: () => nginxExample(),
  repo: (path) => repoPath(path),
  site: () => SITE,
  skillFiles: () => skillFileList(),
  url: (name) => {
    if (!Object.hasOwn(URLS, name)) fail(`{{url:${name}}} is not one of ${Object.keys(URLS).join(", ")}`);

    return URLS[name];
  },
};

const fillTokens = (text, where) =>
  text.replace(/\{\{([a-z][A-Za-z0-9]*)(?::([^{}\s]+))?\}\}/g, (token, name, argument) => {
    if (Object.hasOwn(TOKENS, name)) return TOKENS[name](argument);
    if (Object.hasOwn(config.vars, name)) return config.vars[name];

    return fail(`${where}: unknown token ${token}`);
  });


const urlOf = (slug) => `${BASE}${slug}/`;
const fileOf = (slug) => join(WIKI, "pages", ...(slug.includes("/") ? [`${slug}.md`] : [slug, "index.md"]));

const frontMatter = (text, where) => {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);

  if (!match) fail(`${where} has no front matter`);

  const fields = {};

  for (const line of match[1].split("\n")) {
    const field = /^([a-z]+):\s*(.*)$/.exec(line);

    if (!field) fail(`${where}: front matter line ${JSON.stringify(line)}`);
    fields[field[1]] = field[2].replace(/^"(.*)"$/, "$1");
  }
  if (!fields.title || !fields.description) fail(`${where} needs a title and a description`);

  return { body: text.slice(match[0].length).replace(/^\n+/, ""), fields };
};

const sections = config.sections.map((section) => ({ ...section, url: urlOf(section.pages[0]) }));
const order = sections.flatMap((section) => section.pages.map((slug) => ({ section, slug })));
const seen = new Set();

const pages = order.map(({ section, slug }) => {
  if (seen.has(slug)) fail(`${slug} is listed twice in wiki.json`);
  seen.add(slug);

  const where = `content/wiki/pages/${relative(join(WIKI, "pages"), fileOf(slug)).split(sep).join("/")}`;

  if (!existsSync(fileOf(slug))) fail(`${where} is missing`);

  const { body, fields } = frontMatter(read(fileOf(slug)), where);
  const markdown = fillTokens(body, where).trimEnd();
  let blocks;

  try {
    blocks = parseMarkdown(markdown);
  } catch (error) {
    fail(`${where}: ${error.message}`);
  }

  return {
    blocks,
    description: fields.description,
    markdown,
    nav: fields.nav || fields.title,
    section: section.id,
    slug,
    title: fields.title,
    url: urlOf(slug),
    where,
  };
});

const pageBySlug = new Map(pages.map((page) => [page.slug, page]));

const headingsOf = (blocks) =>
  blocks.flatMap((block) => {
    if (block.type === "heading") return [block];
    if (block.type === "callout" || block.type === "quote") return headingsOf(block.children);
    if (block.type === "list") return block.items.flatMap(headingsOf);

    return [];
  });

const linksOf = (nodes) =>
  nodes.flatMap((node) => {
    if (node.type === "link") return [node.href, ...linksOf(node.children)];
    if (node.children) return linksOf(node.children);
    if (node.items) return node.items.flatMap(linksOf);
    if (node.head) return [...node.head.flatMap(linksOf), ...node.rows.flat().flatMap(linksOf)];

    return [];
  });



const referenceOf = new Map(Object.entries(skill.references));

for (const slug of [skill.body, ...referenceOf.keys()]) {
  if (!pageBySlug.has(slug)) fail(`wiki.json's skill names ${slug}, which is not a page`);
}

const checkLink = (page, href) => {
  if (/^(?:https?:|mailto:)/.test(href)) return;
  if (href.startsWith("#")) {
    if (!headingsOf(page.blocks).some((heading) => heading.id === href.slice(1))) fail(`${page.where}: no heading ${href}`);
    return;
  }
  if (!href.startsWith("/")) fail(`${page.where}: the link ${href} is relative; write it from the site's root`);

  const [target, anchor] = href.split("#");
  const path = target.split("?")[0];

  if (path.startsWith(SKILL_BASE)) {
    const inside = path.slice(SKILL_BASE.length);
    const generated = inside === "" || inside === "SKILL.md" || inside === zipName || inside.startsWith("references/");

    if (!generated && !skillFiles.has(inside) && ![...skillFiles.keys()].some((file) => file.startsWith(inside))) {
      fail(`${page.where}: the link ${href} names no file of the skill`);
    }
    return;
  }
  if (path.startsWith(BASE)) {
    const slug = path.slice(BASE.length).replace(/\/$/, "").replace(/\/index\.md$/, "");

    if (slug === "" || slug === "index.md") return;

    const target = pageBySlug.get(slug);

    if (!target) fail(`${page.where}: the link ${href} leads to no page`);
    if (anchor && !headingsOf(target.blocks).some((heading) => heading.id === anchor)) {
      fail(`${page.where}: ${target.where} has no heading #${anchor}`);
    }
    return;
  }
  if (!["/", "/download/", "/credits/", "/autonomi-os/", "/llms.txt", "/llms-full.txt"].includes(path)) {
    fail(`${page.where}: the link ${href} leads nowhere this site knows`);
  }
};

for (const page of pages) for (const href of linksOf(page.blocks)) checkLink(page, href);


const absolute = (href) => (href.startsWith("/") && !href.startsWith("//") ? `${SITE}${href}` : href);

const copyLink = (href) => {
  const [path, anchor] = href.split("#");

  if (path.startsWith(BASE) && !path.startsWith(SKILL_BASE) && path.endsWith("/")) {
    return `${SITE}${path}index.md${anchor ? `#${anchor}` : ""}`;
  }

  return absolute(href);
};

const skillLink = (from) => (href) => {
  const [path, anchor] = href.split("#");
  const hash = anchor ? `#${anchor}` : "";
  let target;

  if (path.startsWith(SKILL_BASE)) target = path.slice(SKILL_BASE.length) || "SKILL.md";
  else if (path.startsWith(BASE)) {
    const slug = path.slice(BASE.length).replace(/\/$/, "");

    if (slug === skill.body) target = "SKILL.md";
    else if (referenceOf.has(slug)) target = `references/${referenceOf.get(slug)}`;
  }
  if (!target) return href.startsWith("#") ? href : absolute(href);

  const relativePath = posix.relative(posix.dirname(from), target) || posix.basename(target);

  return `${relativePath}${hash}`;
};


const files = new Map();
const put = (path, content) => files.set(path, typeof content === "string" ? Buffer.from(content, "utf8") : content);

const flat = pages.map(({ description, nav, section, slug, title, url }) => ({ description, nav, section, slug, title, url }));
const data = {
  pages: pages.map((page, index) => ({
    blocks: page.blocks,
    description: page.description,
    markdownUrl: `${page.url}index.md`,
    nav: page.nav,
    next: index + 1 < pages.length ? { title: pages[index + 1].title, url: pages[index + 1].url } : null,
    prev: index > 0 ? { title: pages[index - 1].title, url: pages[index - 1].url } : null,
    section: page.section,
    slug: page.slug,
    title: page.title,
    toc: headingsOf(page.blocks)
      .filter((heading) => heading.depth <= 3)
      .map((heading) => ({ depth: heading.depth, id: heading.id, text: plainText(heading.children) })),
    url: page.url,
  })),
  sections: sections.map(({ description, id, pages: slugs, short, title, url }) => ({
    description,
    id,
    pages: slugs.map((slug) => flat.find((page) => page.slug === slug)),
    short,
    title,
    url,
  })),
  skill: { name: skill.name, urls: URLS, zip: `${SKILL_BASE}${zipName}`, path: `${SKILL_BASE}SKILL.md` },
};

const blockText = (block) => {
  switch (block.type) {
    case "paragraph":
    case "heading":
      return plainText(block.children);
    case "code":
      return block.lang === "sh" || block.value.length < 400 ? block.value : "";
    case "list":
      return block.items.map((item) => item.map(blockText).join(" ")).join(" ");
    case "table":
      return [...block.head, ...block.rows.flat()].map(plainText).join(" ");
    case "callout":
    case "quote":
      return block.children.map(blockText).join(" ");
    default:
      return "";
  }
};

const SEARCH_TEXT = 600;
const search = pages.flatMap((page) => {
  const sectionTitle = sections.find((section) => section.id === page.section).short;
  const entries = [{ h: "", t: page.title, s: sectionTitle, u: page.url, x: page.description }];

  for (const block of page.blocks) {
    if (block.type === "heading" && block.depth <= 3) {
      entries.push({ h: plainText(block.children), t: page.title, s: sectionTitle, u: `${page.url}#${block.id}`, x: "" });
    } else {
      const entry = entries.at(-1);

      if (entry.x.length < SEARCH_TEXT) entry.x = `${entry.x} ${blockText(block)}`.replace(/\s+/g, " ").trim().slice(0, SEARCH_TEXT);
    }
  }

  return entries;
});

put("developers/search.json", JSON.stringify(search));

const sourceLine = (page) => `Source: ${SITE}${page.url}`;

for (const page of pages) {
  put(
    `developers/${page.slug}/index.md`,
    `# ${page.title}\n\n> ${page.description}\n\n${rewriteLinks(page.markdown, copyLink)}\n\n---\n\n${sourceLine(page)}\nAll of the developer docs: ${URLS.llms}\n`
  );
}

const homeMarkdown = [
  `# ${config.title}`,
  "",
  `> ${config.description}`,
  "",
  ...sections.flatMap((section) => [
    `## ${section.title}`,
    "",
    section.description,
    "",
    ...section.pages.map((slug) => {
      const page = pageBySlug.get(slug);

      return `- [${page.title}](${SITE}${page.url}index.md): ${page.description}`;
    }),
    "",
  ]),
  `For an AI agent: ${URLS.skill} (the Agent Skill) or ${URLS.llms}.`,
  "",
].join("\n");

put("developers/index.md", homeMarkdown);

const skillMarkdown = new Map();
const body = pageBySlug.get(skill.body);

skillMarkdown.set(
  "SKILL.md",
  [
    "---",
    `name: ${skill.name}`,
    `description: ${JSON.stringify(skill.description)}`,
    `license: ${skill.license}`,
    "---",
    "",
    `# ${skill.title}`,
    "",
    rewriteLinks(body.markdown, skillLink("SKILL.md")),
    "",
    "## Files in this skill",
    "",
    ...[...referenceOf].map(([slug, file]) => {
      const page = pageBySlug.get(slug);

      return `- [references/${file}](references/${file}): ${page.title}. ${page.description}`;
    }),
    ...skill.files.map(({ path, text }) => {
      if (!path.endsWith("/")) return `- [${path}](${path}): ${text}`;

      const inside = [...skillFiles.keys()].filter((file) => file.startsWith(path));

      return `- \`${path}\`: ${text}. Its files: ${inside.map((file) => `[${file.slice(path.length)}](${file})`).join(", ")}`;
    }),
    "",
    `This skill is the developer wiki at ${SITE}${BASE} in another form: the same pages, from one source. A newer copy is always at ${URLS.zip}.`,
    "",
  ].join("\n")
);

for (const [slug, file] of referenceOf) {
  const page = pageBySlug.get(slug);
  const path = `references/${file}`;

  skillMarkdown.set(
    path,
    `# ${page.title}\n\n${page.description}\n\n${rewriteLinks(page.markdown, skillLink(path))}\n\n---\n\nThe same page on the web: ${SITE}${page.url}\n`
  );
}

for (const { path } of skill.files) {
  const folder = path.endsWith("/");

  if (folder ? ![...skillFiles.keys()].some((file) => file.startsWith(path)) : !skillFiles.has(path)) {
    fail(`wiki.json's skill lists ${path}, which content/skill does not have`);
  }
}

const skillEntries = [
  ...[...skillMarkdown].map(([path, text]) => [path, Buffer.from(text, "utf8")]),
  ...skillFiles,
].sort(([a], [b]) => (a === "SKILL.md" ? -1 : b === "SKILL.md" ? 1 : a < b ? -1 : 1));

for (const [path, bytes] of skillEntries) put(`developers/skill/${path}`, bytes);
put(
  `developers/skill/${zipName}`,
  writeZip(skillEntries.map(([path, bytes]) => ({ bytes, name: `${skill.name}/${path}` })))
);

const llms = [
  `# ${config.llms.title}`,
  "",
  `> ${config.llms.summary}`,
  "",
  ...config.llms.details,
  "",
  "## Agent skill",
  "",
  `- [SKILL.md](${URLS.skill}): the skill's instructions; they link its reference files, the example packs and the pack tool`,
  `- [The skill as a zip](${URLS.zip}): the folder ${skill.name}/, to install in an agent that supports Agent Skills`,
  `- [All the pages in one file](${URLS.llmsFull}): every page below, in Markdown`,
  "",
  ...sections.flatMap((section) => [
    `## ${section.title}`,
    "",
    ...section.pages.map((slug) => {
      const page = pageBySlug.get(slug);

      return `- [${page.title}](${SITE}${page.url}index.md): ${page.description}`;
    }),
    "",
  ]),
  "## Optional",
  "",
  ...config.llms.optional.map(({ text, title, url }) => `- [${title}](${absolute(url)}): ${text}`),
  "",
].join("\n");

put("llms.txt", llms);

put(
  "llms-full.txt",
  [
    `# ${config.llms.title}: the developer docs in full`,
    "",
    `> ${config.llms.summary}`,
    "",
    `Every page of ${SITE}${BASE} in one file, in the wiki's order. The Agent Skill for building apps: ${URLS.skill}.`,
    "",
    ...pages.flatMap((page) => [
      "---",
      "",
      `# ${page.title}`,
      "",
      `> ${page.description}`,
      "",
      sourceLine(page),
      "",
      rewriteLinks(page.markdown, absolute),
      "",
    ]),
  ].join("\n")
);

put(
  "sitemap.xml",
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...[...config.sitemap, BASE, ...pages.map((page) => page.url)].map((url) => `  <url><loc>${SITE}${url}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n")
);

rmSync(join(PUBLIC, "developers"), { force: true, recursive: true });
for (const [path, bytes] of files) {
  const target = join(PUBLIC, ...path.split("/"));

  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}
mkdirSync(DATA_DIR, { recursive: true });
writeFileSync(join(DATA_DIR, "pages.json"), JSON.stringify(data));

const zipBytes = files.get(`developers/skill/${zipName}`);
const hash = createHash("sha256").update(zipBytes).digest("hex").slice(0, 12);

console.log(
  `[wiki] ${pages.length} pages, ${search.length} search entries, the skill (${skillEntries.length} files, ${zipName} ${(zipBytes.length / 1024).toFixed(1)} KB, sha256 ${hash}…), llms.txt, llms-full.txt, sitemap.xml`
);

