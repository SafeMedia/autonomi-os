import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { WikiData, WikiPage, WikiSection } from "./wiki-types";

let cached: WikiData | undefined;

export function wiki(): WikiData {
  if (cached && process.env.NODE_ENV === "production") return cached;
  cached = JSON.parse(readFileSync(join(process.cwd(), ".wiki", "pages.json"), "utf8")) as WikiData;
  return cached;
}

export function pageAt(slug: string): WikiPage | undefined {
  return wiki().pages.find((page) => page.slug === slug);
}

export function sectionOf(page: Pick<WikiPage, "section">): WikiSection {
  const section = wiki().sections.find((s) => s.id === page.section);
  if (!section) throw new Error(`the wiki has no section ${page.section}`);
  return section;
}
