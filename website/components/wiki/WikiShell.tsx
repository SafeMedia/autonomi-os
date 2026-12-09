import Link from "next/link";
import type { ReactNode } from "react";

import type { TocEntry, WikiData, WikiPage } from "@/lib/wiki-types";

import styles from "./Wiki.module.css";
import { TocHighlighter } from "./TocHighlighter";
import { WikiSearch } from "./WikiSearch";

type Props = {
  children: ReactNode;
  data: WikiData;
  head: ReactNode;
  page?: WikiPage;
};

function SectionLinks({ data, page }: { data: WikiData; page?: WikiPage }) {
  return (
    <>
      <Link href="/developers/" className={styles.navHome} aria-current={page ? undefined : "page"}>
        Developer docs
      </Link>
      {data.sections.map((section) => (
        <div key={section.id} className={styles.navSection}>
          <p className={`eyebrow ${styles.navTitle}`}>{section.short}</p>
          <ul className={styles.navList}>
            {section.pages.map((p) => (
              <li key={p.slug}>
                <Link href={p.url} aria-current={p.slug === page?.slug ? "page" : undefined}>
                  {p.nav}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

function Toc({ toc, id }: { id: string; toc: TocEntry[] }) {
  return (
    <ol className={styles.tocList} aria-labelledby={id}>
      {toc.map((entry) => (
        <li key={entry.id} className={entry.depth === 3 ? styles.tocSub : undefined}>
          <a href={`#${entry.id}`} data-toc={entry.id}>
            {entry.text}
          </a>
        </li>
      ))}
    </ol>
  );
}

export function WikiShell({ children, data, head, page }: Props) {
  const section = page ? data.sections.find((s) => s.id === page.section) : undefined;
  const toc = page?.toc ?? [];

  return (
    <div className={`container ${styles.shell} ${page ? "" : styles.shellHome}`}>
      <aside className={styles.side} aria-label="Developer docs">
        <div className={styles.sideWide}>
          {page ? <WikiSearch /> : null}
          <nav aria-label="Developer docs pages" className={styles.nav}>
            <SectionLinks data={data} page={page} />
          </nav>
        </div>
        <details className={styles.menu}>
          <summary className={styles.menuSummary}>
            <span className="eyebrow">Menu</span>
            <span className={styles.menuCurrent}>{page ? page.nav : "Developer docs"}</span>
          </summary>
          <div className={styles.menuBody}>
            <WikiSearch />
            <nav aria-label="Developer docs pages, menu" className={styles.nav}>
              <SectionLinks data={data} page={page} />
            </nav>
          </div>
        </details>
      </aside>

      <article className={styles.main}>
        {page && section ? (
          <nav aria-label="Breadcrumb" className={styles.crumbs}>
            <ol>
              <li>
                <Link href="/developers/">Developers</Link>
              </li>
              {section.url !== page.url ? (
                <li>
                  <Link href={section.url}>{section.short}</Link>
                </li>
              ) : null}
              <li aria-current="page">{page.nav}</li>
            </ol>
          </nav>
        ) : null}

        {head}

        {toc.length > 1 ? (
          <details className={styles.tocNarrow}>
            <summary id="toc-narrow" className={styles.tocSummary}>
              On this page
            </summary>
            <Toc toc={toc} id="toc-narrow" />
          </details>
        ) : null}

        <div className={styles.prose}>{children}</div>

        {page ? (
          <>
            <p className={styles.asMarkdown}>
              <a href={page.markdownUrl}>This page as Markdown</a>
              <span aria-hidden="true"> · </span>
              <Link href="/developers/ai-agents/">For AI agents</Link>
            </p>
            <nav aria-label="Previous and next pages" className={styles.pager}>
              {page.prev ? (
                <Link href={page.prev.url} className={styles.pagerLink} rel="prev">
                  <span className="eyebrow">Previous</span>
                  <span className={styles.pagerTitle}>← {page.prev.title}</span>
                </Link>
              ) : (
                <span />
              )}
              {page.next ? (
                <Link href={page.next.url} className={`${styles.pagerLink} ${styles.pagerNext}`} rel="next">
                  <span className="eyebrow">Next</span>
                  <span className={styles.pagerTitle}>{page.next.title} →</span>
                </Link>
              ) : null}
            </nav>
          </>
        ) : null}
      </article>

      {toc.length > 1 ? (
        <nav className={styles.tocWide} aria-labelledby="toc-wide">
          <p id="toc-wide" className="eyebrow">
            On this page
          </p>
          <Toc toc={toc} id="toc-wide" />
          <TocHighlighter />
        </nav>
      ) : null}
    </div>
  );
}
