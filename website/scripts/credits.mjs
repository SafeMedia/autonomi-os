
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : resolve(process.argv[i + 1]);
}

const OS = option("os", resolve(SITE, "..", "online"));
const LEDGERS = option("music-ledgers", join(homedir(), "autonomi-build", "research"));
const OUT = join(SITE, "content", "credits.json");

const CATALOGS = [
  { id: "free-videos", path: "autotube/free-videos.json", key: "videos", app: "AutoTube", noun: "videos" },
  { id: "free-music", path: "automusic/free-music.json", key: "tracks", app: "AutoMusic", noun: "songs" },
  { id: "open-flash", path: "ruffle/open-flash.json", key: "movies", app: "Flash Player", noun: "movies and games" },
  { id: "homebrew-games", path: "Emulator/homebrew-games.json", key: "games", app: "Emulator", noun: "games" },
  {
    id: "open-source-programs",
    path: "BoxedWine/open-source-programs.json",
    key: "programs",
    app: "BoxedWine",
    noun: "programs",
  },
  { id: "open-library", path: "PDF/open-library.json", key: "documents", app: "PDF viewer", noun: "documents" },
  { id: "open-systems", path: "V86/open-systems.json", key: "systems", app: "Virtual x86", noun: "systems" },
];

const SYSTEMS = {
  KolibriOS: {
    by: "The KolibriOS team",
    href: "https://kolibrios.org/",
    licence: "GPL-2.0; some of its programs LGPL, BSD or public domain",
  },
  Linux: {
    by: "v86's own image, made with Buildroot from Linux, BusyBox and uClibc-ng",
    href: "https://github.com/copy/v86",
    licence: "GPL, LGPL and other licences",
  },
};

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const byTitle = (a, b) => a.title.localeCompare(b.title, "en", { numeric: true, sensitivity: "base" });
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const sentenceCase = (text) => text.charAt(0) + text.slice(1).toLowerCase();


function inline(raw) {
  const out = [];
  let last = 0;
  for (const m of raw.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`/g)) {
    if (m.index > last) out.push(raw.slice(last, m.index));
    out.push(m[3] === undefined ? { text: m[1], href: m[2] } : { code: m[3] });
    last = m.index + m[0].length;
  }
  if (last < raw.length) out.push(raw.slice(last));
  return out;
}

function entryOf(raw) {
  const [first, ...rest] = inline(raw);
  if (typeof first === "object" && "href" in first) {
    return { name: first.text, href: first.href, ...(rest.length > 0 && { note: rest }) };
  }
  return { text: [first, ...rest] };
}

function parseCredits(md) {
  const sections = [];
  let section;
  let open;
  for (const line of md.replace(/\r\n?/g, "\n").split("\n")) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      section = { title: heading[1].trim(), blocks: [] };
      sections.push(section);
      open = undefined;
    } else if (!section) {
      // empty
    } else if (line.trim() === "") {
      open = undefined;
    } else {
      const item = /^( *)- (.*)$/.exec(line);
      if (item && item[1].length > 0) {
        const parent = section.blocks.at(-1);
        if (parent?.type !== "item") throw new Error(`CREDITS.md: a nested entry without its parent: ${line}`);
        open = { raw: item[2].trim() };
        (parent.children ??= []).push(open);
      } else if (item) {
        open = { type: "item", raw: item[2].trim() };
        section.blocks.push(open);
      } else if (open) {
        open.raw += ` ${line.trim()}`;
      } else {
        open = { type: "para", raw: line.trim() };
        section.blocks.push(open);
      }
    }
  }
  return sections;
}

function software() {
  return parseCredits(readFileSync(join(OS, "public", "CREDITS.md"), "utf8")).map((s) => ({
    id: slug(s.title),
    title: sentenceCase(s.title),
    blocks: s.blocks.map((b) =>
      b.type === "para"
        ? { type: "para", text: inline(b.raw) }
        : { type: "item", ...entryOf(b.raw), ...(b.children && { children: b.children.map((c) => entryOf(c.raw)) }) }
    ),
  }));
}


const LICENCE_LINE =
  /Licen[cs]e: ([^\n]+?)\. By ([^\n]+?)(?:, ((?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*?)?))?\.?[ \t]*(?:\n|$)/;

const linkOf = (url) => (url && !/^https?:\/\//.test(url) ? `https://${url}` : url);

function stated(entry) {
  const m = LICENCE_LINE.exec(entry.description ?? "");
  const by = m?.[2] ?? entry.author ?? entry.publisher;
  const licence = m?.[1] ?? entry.licence;
  if (!by || !licence) throw new Error(`no maker or licence for ${entry.title}`);
  const href = linkOf(m?.[3]);
  return { title: entry.title, ...(href && { href }), by, licence };
}

function videoNote(description = "") {
  const first = description.split("\n")[0].trim();
  const kept = first.split(/(?<=\.)\s+/).filter((s) => !/AutoTube downloads|shared on the Autonomi network/i.test(s));
  if (kept.length > 0) return kept.join(" ");
  return first.replace(/;? ?AutoTube downloads it when you play it\.?$/, ".");
}

function musicLedger() {
  return readdirSync(LEDGERS)
    .filter((f) => /^music-.*-2026-11-17\.jsonl$/.test(f))
    .flatMap((f) =>
      readFileSync(join(LEDGERS, f), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    )
    .filter((e) => e.verdict === "sure");
}

const plain = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const creditLine = (attribution) =>
  attribution
    .replace(/\s*\((?:courtesy credit|no credit)[^)]*\)\s*$/i, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();

function song(track, ledger) {
  let hits = ledger.filter((e) => e.bytes === track.size);
  if (hits.length !== 1) hits = ledger.filter((e) => plain(e.title) === plain(track.title));
  if (hits.length !== 1) throw new Error(`music: ${hits.length} ledger entries for ${track.title}`);
  const [e] = hits;
  const classical = (e.genre ?? track.genre) === "Classical" && e.composer && !e.artist.includes(e.composer);
  const by = classical ? `${e.composer}, played by ${e.artist}` : e.artist;
  return {
    title: track.title,
    ...(e.sourcePage && { href: e.sourcePage }),
    by,
    ...(track.album && { album: track.album }),
    licence: e.licence,
    ...(e.licenceUrl && { licenceHref: e.licenceUrl }),
    credit: creditLine(e.attribution),
  };
}

function content() {
  const titles = new Map(
    readJson(join(OS, "public", "catalogs", "catalogs.json")).catalogs.map((c) => [c.id, c.title])
  );
  const ledger = musicLedger();
  return CATALOGS.map((c) => {
    const entries = readJson(join(OS, "public", "catalogs", c.path))[c.key];
    let items;
    if (c.id === "free-music") items = entries.map((t) => song(t, ledger));
    else if (c.id === "free-videos") items = entries.map((v) => ({ title: v.title, note: videoNote(v.description) }));
    else if (c.id === "open-systems") {
      items = entries.map((s) => {
        const own = SYSTEMS[s.title];
        if (!own) throw new Error(`no credit written for the system ${s.title}`);
        return { title: s.title, ...own };
      });
    } else items = entries.map(stated);
    const title = titles.get(c.id);
    if (!title) throw new Error(`catalogs.json has no ${c.id}`);
    return { id: c.id, title, app: c.app, noun: c.noun, items: items.sort(byTitle) };
  });
}


const data = { software: software(), content: content() };
const text = `${JSON.stringify(data, null, 2)}\n`;

const FORBIDDEN_FILE = join(homedir(), "autonomi-build", "private", "forbidden-texts.txt");
const forbiddenPatterns = () =>
  existsSync(FORBIDDEN_FILE)
    ? readFileSync(FORBIDDEN_FILE, "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"))
        .map((line) => new RegExp(line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"))
    : [];
const LOCAL = [/\/Users\/(?!Public\/)/, /\/private\//, ...forbiddenPatterns()];
if (text.includes(homedir()) || LOCAL.some((re) => re.test(text))) {
  throw new Error("credits.json would name a local path or account: nothing written");
}

writeFileSync(OUT, text);
for (const g of data.content) console.log(`${g.title}: ${g.items.length} ${g.noun}`);
console.log(
  `software: ${data.software.length} sections, ${data.software.reduce((n, s) => n + s.blocks.length, 0)} entries and paragraphs`
);
console.log(
  "licences:",
  [...new Set(data.content.flatMap((g) => g.items.map((i) => i.licence)).filter(Boolean))].sort().join(" | ")
);
console.log(`wrote ${OUT.slice(SITE.length + 1)} (${Math.round(text.length / 1024)} KB)`);
