const { transform } = require("sucrase");

module.exports = function autoTubePackLoader(source) {
  const { code } = transform(source, {
    filePath: this.resourcePath,
    jsxRuntime: "automatic",
    production: true,
    transforms: ["typescript", "jsx"],
  });

  return code;
};
