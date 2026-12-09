
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const FILE =
  process.env.FORBIDDEN_TEXTS_FILE ||
  join(homedir(), "autonomi-build", "private", "forbidden-texts.txt");

const texts = existsSync(FILE)
  ? [
      ...new Set(
        readFileSync(FILE, "utf8")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith("#"))
          .map((line) => line.toLowerCase())
      ),
    ]
  : [];
const machine = [ROOT, homedir()]
  .filter((path) => path.split("/").filter(Boolean).length >= 2)
  .map((path) => path.toLowerCase());

const listFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)]
  );

if (!existsSync(OUT)) {
  console.error("[sweep] there is no out/ to check");
  process.exit(1);
}

const files = listFiles(OUT);
const found = [];

for (const file of files) {
  const lower = readFileSync(file, "latin1").toLowerCase();
  const hit = [...machine, ...texts].find((text) => lower.includes(text));

  if (hit) found.push(`${file} holds "${hit}"`);
}

if (found.length > 0) {
  console.error(
    `[sweep] a path of this machine, or a text that never ships, is in the export:\n${found
      .map((line) => `  ${line}`)
      .join("\n")}`
  );
  process.exit(1);
}

console.log(
  `[sweep] ${files.length} files in out/, none naming this machine${
    texts.length > 0 ? ` or the ${texts.length} texts that never ship` : ""
  }`
);
