import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import slugs from "@/content/screenshots.json";

export type ShotSlug = keyof typeof slugs;

export type Shot = { src: string; width: number; height: number; alt: string };

type ManifestEntry = { file?: string; width?: number; height?: number; alt?: string };

const DIR = join(process.cwd(), "public", "screenshots");
const DEFAULT_SIZE = { width: 1600, height: 1000 };

function readManifest(): Record<string, ManifestEntry> {
  try {
    return JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8"));
  } catch {
    return {};
  }
}

export function getShot(slug: ShotSlug): Shot {
  const entry = readManifest()[slug] ?? {};
  const alt = entry.alt ?? slugs[slug].alt;
  const sized = {
    width: entry.width ?? DEFAULT_SIZE.width,
    height: entry.height ?? DEFAULT_SIZE.height,
  };

  if (entry.file && existsSync(join(DIR, entry.file))) {
    return { src: `/screenshots/${entry.file}`, ...sized, alt };
  }
  if (existsSync(join(DIR, `${slug}.webp`))) {
    return { src: `/screenshots/${slug}.webp`, ...sized, alt };
  }
  return { src: `/screenshots/${slug}.svg`, ...DEFAULT_SIZE, alt };
}
