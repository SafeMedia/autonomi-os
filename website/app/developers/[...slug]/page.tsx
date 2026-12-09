import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Blocks } from "@/components/wiki/Markdown";
import styles from "@/components/wiki/Wiki.module.css";
import { WikiShell } from "@/components/wiki/WikiShell";
import { pageAt, sectionOf, wiki } from "@/lib/wiki";
import { SITE_NAME } from "@/site.config";

type Params = { slug: string[] };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return wiki().pages.map((page) => ({ slug: page.slug.split("/") }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const page = pageAt((await params).slug.join("/"));
  if (!page) return {};
  const title = `${page.title} · ${sectionOf(page).short}`;
  return {
    title,
    description: page.description,
    alternates: { canonical: page.url, types: { "text/markdown": page.markdownUrl } },
    openGraph: {
      url: page.url,
      title: `${title} · ${SITE_NAME}`,
      description: page.description,
      images: [{ url: "/og.png", width: 1200, height: 630, alt: `${SITE_NAME}: a desktop for the Autonomi network` }],
    },
  };
}

export default async function WikiPageView({ params }: { params: Promise<Params> }) {
  const page = pageAt((await params).slug.join("/"));
  if (!page) notFound();

  return (
    <WikiShell
      data={wiki()}
      page={page}
      head={
        <header className={styles.head}>
          <h1 className={styles.h1}>{page.title}</h1>
          <p className={styles.lead}>{page.description}</p>
        </header>
      }
    >
      <Blocks blocks={page.blocks} />
    </WikiShell>
  );
}
