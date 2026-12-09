const { existsSync, readdirSync, readFileSync, writeFileSync } = require("fs");
const { homedir } = require("os");
const { join, resolve } = require("path");
const { pathToFileURL } = require("url");

const OUT_PATH = "out";
const ROOT = resolve(__dirname, "..");

const latin1 = (text) => Buffer.from(text, "utf8").toString("latin1");

const machineTexts = ({ home = homedir(), root = ROOT } = {}) => [
  ...new Set(
    [root, pathToFileURL(root).pathname, home, pathToFileURL(home).pathname]
      .filter(Boolean)
      .map(latin1)
  ),
];

const FORBIDDEN_TEXTS_FILE =
  process.env.FORBIDDEN_TEXTS_FILE ||
  join(homedir(), "autonomi-build", "private", "forbidden-texts.txt");

const forbiddenTexts = (file = FORBIDDEN_TEXTS_FILE) =>
  existsSync(file)
    ? [
        ...new Set(
          readFileSync(file, "utf8")
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith("#"))
            .map((line) => latin1(line).toLowerCase())
        ),
      ]
    : [];

const byName = (a, b) => (a.name < b.name ? -1 : Number(a.name > b.name));

const listFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .sort(byName)
    .flatMap((entry) =>
      entry.isDirectory()
        ? listFiles(join(dir, entry.name))
        : [join(dir, entry.name)]
    );

const stripFileUrls = (text, root = ROOT) => {
  const prefix = latin1(`${pathToFileURL(root).href}/`);

  return text.includes(prefix) ? text.split(prefix).join("file:///") : text;
};

const stripBuildPaths = ({
  forbidden = forbiddenTexts(),
  home = homedir(),
  outPath = OUT_PATH,
  root = ROOT,
} = {}) => {
  const texts = machineTexts({ home, root });
  const files = listFiles(outPath);
  const remaining = [];
  const stripped = [];

  files.forEach((file) => {
    const contents = readFileSync(file, "latin1");
    const updated = stripFileUrls(contents, root);

    if (updated !== contents) {
      writeFileSync(file, updated, "latin1");
      stripped.push(file);
    }

    const found = texts.find((text) => updated.includes(text));

    if (found) {
      remaining.push(`${file} holds "${found}"`);
    } else if (forbidden.length > 0) {
      const lower = updated.toLowerCase();
      const name = forbidden.find((text) => lower.includes(text));

      if (name) remaining.push(`${file} holds "${name}"`);
    }
  });

  return { files: files.length, remaining, stripped };
};

module.exports = {
  FORBIDDEN_TEXTS_FILE,
  forbiddenTexts,
  machineTexts,
  stripBuildPaths,
  stripFileUrls,
};

if (require.main === module) {
  const forbidden = forbiddenTexts();
  const { files, remaining, stripped } = stripBuildPaths({ forbidden });

  stripped.forEach((file) =>
    console.log(`[paths] ${file}: module URLs cut down to the repository`)
  );

  if (remaining.length > 0) {
    console.error(
      `[paths] a path of this machine, or a text that never ships, is in the export:\n${remaining
        .map((line) => `  ${line}`)
        .join("\n")}`
    );
    process.exit(1);
  }

  console.log(
    `[paths] ${files} files in ${OUT_PATH}/, none naming this machine${
      forbidden.length > 0
        ? ` or the ${forbidden.length} texts that never ship`
        : ""
    }`
  );
}
