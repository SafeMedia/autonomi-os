const { readFileSync, writeFileSync } = require("fs");
const { join } = require("path");

const OUT_PATH = "out";
const BASE_PATH = (process.env.BASE_PATH || "").replace(/\/+$/, "");

const FILES = [
  "Program Files/Browser/dino/index.html",
  "Program Files/StableDiffusion/config.json",
  "Program Files/StableDiffusion/stable_diffusion.js",
  "Program Files/StableDiffusion/tokenizers-wasm/tokenizers_wasm.js",
  "Program Files/Video.js/codecbox.js/codecbox-decoder-worker.js",
  "Program Files/Video.js/codecbox.js/codecbox_init.js",
  "System/Matrix/js/regl/main.js",
  "System/Matrix/js/regl/utils.js",
];

const ROOT_PATH = /(["'`(=])\/(Program Files|Program%20Files|System)\//g;

if (BASE_PATH) {
  FILES.forEach((file) => {
    const path = join(OUT_PATH, file);
    const contents = readFileSync(path, "latin1");
    const updated = contents.replace(ROOT_PATH, `$1${BASE_PATH}/$2/`);

    if (updated === contents) {
      throw new Error(`No root paths found in ${file}`);
    }

    writeFileSync(path, updated, "latin1");
  });
}
