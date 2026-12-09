import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";

import docStyles from "@/components/DocPage.module.css";
import {
  BUILT_ON,
  CATALOGS,
  MODELS,
  OS_COPYRIGHT,
  OWN_PACKS,
  PACKS,
  SITE,
  SOFTWARE,
  type Segment,
  type SoftwareBlock,
  type SoftwareEntry,
  type Work,
} from "@/content/credits";
import { licenceHref } from "@/lib/licences";

import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Credits",
  description:
    "The people and projects Autonomi OS is made from: daedalOS, the open-source software inside it, the apps of its App Store, its models, and the music, films, games, programs, books and Flash that come with it.",
  alternates: { canonical: "/credits/" },
  openGraph: { url: "/credits/", title: "Credits · Autonomi OS" },
};

const SECTIONS = [
  { id: "built-on", title: "Built on" },
  { id: "software", title: "Software in the OS" },
  { id: "packs", title: "Apps in the App Store" },
  { id: "models", title: "Models for Ant" },
  { id: "content", title: "Comes with the OS" },
  { id: "site", title: "This website" },
] as const;

const SHORT_ENTRY = 140;

function Section({ id, n, children }: { id: (typeof SECTIONS)[number]["id"]; n: number; children: ReactNode }) {
  const title = SECTIONS.find((s) => s.id === id)?.title;
  return (
    <section id={id} className={docStyles.section} aria-labelledby={`${id}-title`}>
      <p className="eyebrow">{String(n).padStart(2, "0")}</p>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

function Segments({ parts }: { parts: Segment[] }) {
  return (
    <>
      {parts.map((part, i) => {
        if (typeof part === "string") return <Fragment key={i}>{part}</Fragment>;
        if ("code" in part) return <code key={i}>{part.code}</code>;
        return (
          <a key={i} href={part.href}>
            {part.text}
          </a>
        );
      })}
    </>
  );
}

const lengthOf = (parts: Segment[] = []) =>
  parts.reduce((n, p) => n + (typeof p === "string" ? p.length : "code" in p ? p.code.length : p.text.length), 0);

function Entry({ entry }: { entry: SoftwareEntry }) {
  return (
    <>
      {entry.name ? entry.href ? <a href={entry.href}>{entry.name}</a> : entry.name : null}
      {entry.note ? <Segments parts={entry.note} /> : null}
      {entry.text ? <Segments parts={entry.text} /> : null}
      {entry.children ? (
        <ul className={styles.children}>
          {entry.children.map((child, i) => (
            <li key={i}>
              <Entry entry={child} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

type Run = { kind: "list"; short: boolean; entries: SoftwareEntry[] } | { kind: "para"; text: Segment[] };

const isShort = (entry: SoftwareEntry) =>
  lengthOf(entry.note) + lengthOf(entry.text) + (entry.children ?? []).reduce((n, c) => n + lengthOf(c.note), 0) <=
  SHORT_ENTRY;

function runsOf(blocks: SoftwareBlock[]): Run[] {
  const runs: Run[] = [];
  for (const block of blocks) {
    if (block.type === "para") {
      runs.push({ kind: "para", text: block.text });
      continue;
    }
    const short = isShort(block);
    const last = runs.at(-1);
    if (last?.kind === "list" && last.short === short) last.entries.push(block);
    else runs.push({ kind: "list", short, entries: [block] });
  }
  return runs;
}

function Licence({ work }: { work: Work }) {
  if (!work.licence) return null;
  const href = work.licenceHref ?? licenceHref(work.licence);
  return <span className={styles.licence}>{href ? <a href={href}>{work.licence}</a> : work.licence}</span>;
}

function Works({ works }: { works: Work[] }) {
  return (
    <ul className={styles.works}>
      {works.map((work, i) => (
        <li key={`${i}-${work.title}`} className={styles.work}>
          <span className={styles.workTitle}>{work.href ? <a href={work.href}>{work.title}</a> : work.title}</span>
          {work.by || work.album || work.licence ? (
            <span className={styles.meta}>
              {work.by ? <span>{work.by}</span> : null}
              {work.album ? <span className={styles.album}>{work.album}</span> : null}
              <Licence work={work} />
            </span>
          ) : null}
          {work.credit ? <span className={styles.credit}>{work.credit}</span> : null}
          {work.note ? <span className={styles.note}>{work.note}</span> : null}
        </li>
      ))}
    </ul>
  );
}

const andList = (names: readonly string[]) => `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

export default function CreditsPage() {
  const songs = CATALOGS.find((c) => c.id === "free-music")?.items.length ?? 0;
  const works = CATALOGS.reduce((n, c) => n + c.items.length, 0);

  return (
    <>
      <div className={`container ${docStyles.head}`}>
        <p className="eyebrow">Credits</p>
        <h1 className={docStyles.h1}>The people behind Autonomi OS</h1>
        <p className={docStyles.lead}>
          Autonomi OS is made from the work of many people: the project it grew from, the open-source software inside
          it, the apps of its App Store, and the music, films, games, programs, books and Flash that come with it. Here
          they are.
        </p>
      </div>

      <div className={`container ${docStyles.layout}`}>
        <nav className={docStyles.toc} aria-labelledby="toc-title">
          <p id="toc-title" className="eyebrow">
            On this page
          </p>
          <ol>
            {SECTIONS.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>
                  <span className={docStyles.tocNum} aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className={docStyles.doc}>
          <Section id="built-on" n={1}>
            <Works works={BUILT_ON} />
            <p className={styles.copyright}>
              Autonomi OS: MIT License. {OS_COPYRIGHT.join(". ")}.
            </p>
          </Section>

          <Section id="software" n={2}>
            <p>The open-source projects inside the OS, from its own credits file. Each is under its own licence.</p>
            {SOFTWARE.map((section) => (
              <div key={section.id} className={styles.group}>
                <h3 id={`software-${section.id}`}>{section.title}</h3>
                {runsOf(section.blocks).map((run, i) =>
                  run.kind === "para" ? (
                    <p key={i} className={styles.para}>
                      <Segments parts={run.text} />
                    </p>
                  ) : (
                    <ul key={i} className={run.short ? `${styles.entries} ${styles.columns}` : styles.entries}>
                      {run.entries.map((entry, j) => (
                        <li key={j}>
                          <Entry entry={entry} />
                        </li>
                      ))}
                    </ul>
                  )
                )}
              </div>
            ))}
          </Section>

          <Section id="packs" n={3}>
            <p>
              The App Store&rsquo;s apps and games, each a signed pack on the Autonomi network. {andList(OWN_PACKS)} were
              written for Autonomi OS and are under its MIT License; the packages built into AutoMusic, AutoTube and
              DBViewer are listed, with their licences, in each pack&rsquo;s notices. The others are built on these
              projects:
            </p>
            <Works works={PACKS} />
          </Section>

          <Section id="models" n={4}>
            <p>Ant, the OS&rsquo;s helper, runs one of these language models in the browser.</p>
            <Works works={MODELS} />
          </Section>

          <Section id="content" n={5}>
            <p>
              The OS comes with {works} works to play, read and watch, in seven catalogs, each file stored on the
              Autonomi network. Each is listed with its maker and its licence where its catalog states them; the{" "}
              {songs} songs also with the credit line their licence or their maker asks for.
            </p>
            <div className={styles.catalogs}>
              {CATALOGS.map((catalog) => (
                <details key={catalog.id} id={`content-${catalog.id}`} className={styles.catalog}>
                  <summary>
                    <span className={styles.summaryTitle}>{catalog.title}</span>
                    <span className={styles.summaryMeta}>
                      {catalog.app} · {catalog.items.length} {catalog.noun}
                    </span>
                  </summary>
                  <div className={styles.catalogBody}>
                    <Works works={catalog.items} />
                  </div>
                </details>
              ))}
            </div>
          </Section>

          <Section id="site" n={6}>
            <Works works={SITE} />
            <p>The screenshots on the home page are of Autonomi OS; what they show is credited above.</p>
          </Section>
        </div>
      </div>
    </>
  );
}
