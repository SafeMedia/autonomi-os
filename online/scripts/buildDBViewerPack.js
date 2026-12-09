const { join } = require("path");
const { ROOT, createPackBundler } = require("./buildAppPack");

const WASM_NAME = "sql-wasm.wasm";

const bundler = createPackBundler({
  appName: "DBViewer",
  downlevel: true,
  extraFiles: [
    {
      from: join(ROOT, "node_modules", "sql.js", "dist", WASM_NAME),
      to: WASM_NAME,
    },
  ],
  nodeFallbacks: true,
  packId: "dbviewer",
});

module.exports = { ...bundler, WASM_NAME, bundleDBViewer: bundler.bundle };

if (require.main === module) bundler.main();
