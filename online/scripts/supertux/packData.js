const {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} = require("fs");
const { join } = require("path");

const ROOT = join(__dirname, "../..");
const APP = process.argv[2] || join(ROOT, "apps/SuperTux");
const DATA = join(APP, "data");
const CHUNK_BYTES = 32 * 1024 * 1024;
const INDEX = "data-index.json";
const KEPT = [
  /^AUTHORS$/,
  /^credits\.stxt$/,
  /^fonts\/.*(LICENSE|License|README)[^/]*$/,
];

const listFiles = (dir, prefix = "") =>
  readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;

      if (entry.isDirectory()) return listFiles(join(dir, entry.name), path);

      return entry.isFile() ? [path] : [];
    });

const pack = () => {
  if (!existsSync(DATA))
    throw new Error(`${DATA} does not exist; run build.sh`);
  if (existsSync(join(APP, INDEX))) {
    throw new Error(
      `${APP} is packed already; run build.sh to copy the data again`
    );
  }

  const paths = listFiles(DATA);
  const chunks = [];
  const files = [];
  let parts = [];
  let size = 0;
  const flush = () => {
    if (parts.length === 0) return;

    const name = `data-${String(chunks.length).padStart(2, "0")}.bin`;

    writeFileSync(join(APP, name), Buffer.concat(parts));
    chunks.push(name);
    parts = [];
    size = 0;
  };

  for (const path of paths) {
    const bytes = readFileSync(join(DATA, path));

    if (size > 0 && size + bytes.length > CHUNK_BYTES) flush();
    files.push([path, chunks.length, size, bytes.length]);
    parts.push(bytes);
    size += bytes.length;
  }
  flush();

  writeFileSync(join(APP, INDEX), `${JSON.stringify({ chunks, files })}\n`);

  const kept = join(APP, "data.kept");

  rmSync(kept, { force: true, recursive: true });
  for (const path of paths.filter((file) =>
    KEPT.some((rule) => rule.test(file))
  )) {
    const to = join(kept, ...path.split("/"));

    mkdirSync(join(to, ".."), { recursive: true });
    writeFileSync(to, readFileSync(join(DATA, path)));
  }
  rmSync(DATA, { recursive: true });
  renameSync(kept, DATA);
  rmSync(join(APP, "data-files.txt"), { force: true });

  const total = files.reduce((sum, [, , , bytes]) => sum + bytes, 0);

  console.info(
    `[supertux-data] ${files.length} files, ${(total / 1024 / 1024).toFixed(1)} MB, in ${chunks.length} chunks; data/ keeps ${listFiles(DATA).length} credits and licence files (${statSync(join(APP, INDEX)).size} B index)`
  );
};

pack();
