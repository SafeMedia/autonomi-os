import type { Metadata } from "next";
import Link from "next/link";

import { CommandBox } from "@/components/CommandBox";
import { OldAnchors } from "@/components/wiki/OldAnchors";
import styles from "@/components/wiki/Wiki.module.css";
import { WikiSearch } from "@/components/wiki/WikiSearch";
import { WikiShell } from "@/components/wiki/WikiShell";
import { wiki } from "@/lib/wiki";
import { SITE_NAME } from "@/site.config";

const DESCRIPTION =
  "Build apps for Autonomi OS: packs, their manifest and permissions, the os API, the Autonomi network, packaging, signing and publishing. Host the OS yourself. And what to give an AI agent so it can do the first.";

export const metadata: Metadata = {
  title: "Developer docs",
  description: DESCRIPTION,
  alternates: { canonical: "/developers/", types: { "text/markdown": "/developers/index.md" } },
  openGraph: {
    url: "/developers/",
    title: `Developer docs · ${SITE_NAME}`,
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${SITE_NAME}: a desktop for the Autonomi network` }],
  },
};

export default function DevelopersHome() {
  const data = wiki();
  const head = (
    <header className={styles.head}>
      <p className="eyebrow">Developers</p>
      <h1 className={styles.h1}>Build for Autonomi OS</h1>
      <p className={styles.lead}>
        Apps for Autonomi OS are packs: signed zips of web files that run in a sealed frame and reach the OS, your
        files and the Autonomi network through one object. This wiki shows how to build, test and publish one, and how
        to host the OS yourself.
      </p>
    </header>
  );

  return (
    <WikiShell data={data} head={head}>
      <div className={styles.homeSearch}>
        <WikiSearch wide />
      </div>
      <div className={styles.cards}>
        {data.sections.map((section, i) => (
          <section key={section.id} className={styles.card} aria-labelledby={`card-${section.id}`}>
            <p className="eyebrow">
              {String(i + 1).padStart(2, "0")} / {section.short}
            </p>
            <h2 id={`card-${section.id}`}>
              <Link href={section.url}>{section.title}</Link>
            </h2>
            <p>{section.description}</p>
            <ul className={styles.cardList}>
              {section.pages.map((page) => (
                <li key={page.slug}>
                  <Link href={page.url}>{page.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className={styles.agentBox} aria-labelledby="agent-title">
        <p className="eyebrow">For AI agents</p>
        <h2 id="agent-title">Point your agent here</h2>
        <p>
          Give an AI agent this address and it learns to build, sign, test and publish an Autonomi OS app: the Agent
          Skill, whose reference files are the pages of this wiki.
        </p>
        <CommandBox code={data.skill.urls.skill} label="The skill's address" showLabel prompt={false} wrap />
        <p>
          Or give it <a href={data.skill.zip}>the skill as a zip</a>, for an agent that installs skills, or{" "}
          <a href="/llms.txt">llms.txt</a>. <Link href="/developers/ai-agents/">How, with a sample prompt →</Link>
        </p>
      </section>
      <OldAnchors />
    </WikiShell>
  );
}
