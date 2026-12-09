
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "public", "screenshots");
const slugs = JSON.parse(readFileSync(join(root, "content", "screenshots.json"), "utf8"));

let manifest = {};
try {
  manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
} catch {
  // empty
}

const escape = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const svg = (name) => `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">
  <defs>
    <pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse">
      <path d="M64 0H0V64" fill="none" stroke="#ffffff" stroke-opacity="0.05"/>
    </pattern>
    <radialGradient id="glow" cx="0.2" cy="0.1" r="0.9">
      <stop offset="0" stop-color="#22d3ee" stop-opacity="0.14"/>
      <stop offset="1" stop-color="#22d3ee" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="1000" fill="#0b0d14"/>
  <rect width="1600" height="1000" fill="url(#grid)"/>
  <rect width="1600" height="1000" fill="url(#glow)"/>
  <text x="800" y="490" text-anchor="middle" font-family="JetBrains Mono, ui-monospace, Menlo, monospace" font-size="44" letter-spacing="5" fill="#a7adbb">${escape(name.toUpperCase())}</text>
  <text x="800" y="560" text-anchor="middle" font-family="JetBrains Mono, ui-monospace, Menlo, monospace" font-size="22" letter-spacing="4" fill="#6b7280">SCREENSHOT TO COME</text>
</svg>
`;

mkdirSync(dir, { recursive: true });
let written = 0;
for (const [slug, { name }] of Object.entries(slugs)) {
  const listed = manifest[slug]?.file;
  if (listed && existsSync(join(dir, listed))) continue;
  if (existsSync(join(dir, `${slug}.webp`))) continue;
  const target = join(dir, `${slug}.svg`);
  if (existsSync(target)) continue;
  try {
    writeFileSync(target, svg(name), { flag: "wx" });
    written += 1;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}
console.log(`placeholders: ${written} written, ${Object.keys(slugs).length - written} already there or real`);
