const { join, sep } = require("path");
const { transformSync } = require("@babel/core");
const {
  createTransformer: createSwcTransformer,
} = require("next/dist/build/swc/jest-transformer");

const COMPILED_FOLDERS = [
  "components",
  "contexts",
  "hooks",
  "pages",
  "styles",
  "utils",
];
const SOURCE = /\.(?:jsx?|tsx?)$/;

const isCompiled = (filename, rootDir) =>
  SOURCE.test(filename) &&
  !filename.endsWith(".d.ts") &&
  COMPILED_FOLDERS.some((folder) =>
    filename.startsWith(`${join(rootDir, folder)}${sep}`)
  );

const compile = (src, filename) =>
  transformSync(src, {
    babelrc: false,
    configFile: false,
    filename,
    plugins: [
      [
        require.resolve("@babel/plugin-syntax-typescript"),
        { isTSX: filename.endsWith(".tsx") },
      ],
      [require.resolve("babel-plugin-react-compiler"), {}],
    ],
    sourceMaps: false,
  }).code;

module.exports = {
  createTransformer: (options) => {
    const swc = createSwcTransformer(options);

    return {
      process(src, filename, jestOptions) {
        const { rootDir } = jestOptions.config;

        return swc.process(
          isCompiled(filename, rootDir) ? compile(src, filename) : src,
          filename,
          jestOptions
        );
      },
    };
  },
};
