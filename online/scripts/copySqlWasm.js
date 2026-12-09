const { copyFileSync, mkdirSync, readFileSync } = require("fs");
const { join } = require("path");

const ROOT = join(__dirname, "..");
const WASM_NAME = "sql-wasm.wasm";
const FROM = join(ROOT, "node_modules", "sql.js", "dist", WASM_NAME);
const TO_FOLDER = join(ROOT, "public", "System", "sql.js");

const copySqlWasm = () => {
  const { version } = JSON.parse(
    readFileSync(join(ROOT, "node_modules", "sql.js", "package.json"), "utf8")
  );

  mkdirSync(TO_FOLDER, { recursive: true });
  copyFileSync(FROM, join(TO_FOLDER, WASM_NAME));

  return { to: join(TO_FOLDER, WASM_NAME), version };
};

module.exports = { WASM_NAME, copySqlWasm };

if (require.main === module) {
  const { to, version } = copySqlWasm();

  console.info(`Copied sql.js ${version}'s ${WASM_NAME} to ${to}`);
}
