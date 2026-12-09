const { rmSync } = require("fs");
const { join } = require("path");
const { createPackBundler } = require("./buildAppPack");

const bundler = createPackBundler({ appName: "AutoTube", packId: "autotube" });

const removeStarter = (outDir = bundler.DEFAULT_PATHS.outDir) =>
  rmSync(join(outDir, bundler.STARTER_NAME), { force: true });

const bundleAutoTube = async (options = {}) => {
  const built = await bundler.bundle(options);

  removeStarter(options.outDir);

  return built;
};

module.exports = { ...bundler, bundle: bundleAutoTube, bundleAutoTube };

if (require.main === module) {
  removeStarter();
  bundler.main();
}
