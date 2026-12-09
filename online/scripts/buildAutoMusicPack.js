const { rmSync } = require("fs");
const { join } = require("path");
const { STARTER_NAME, createPackBundler } = require("./buildAppPack");

const bundler = createPackBundler({
  downlevel: true,
  appName: "AutoMusic",
  packId: "automusic",
});

const dropStarter = (outDir = bundler.DEFAULT_PATHS.outDir) =>
  rmSync(join(outDir, STARTER_NAME), { force: true });

const bundleAutoMusic = async (options = {}) => {
  dropStarter(options.outDir);

  return bundler.bundle(options);
};

module.exports = { ...bundler, bundleAutoMusic };

if (require.main === module) {
  dropStarter();
  bundler.main();
}
