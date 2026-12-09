const path = require("path");

module.exports = {
  devtool: false,
  entry: "./js/os-entry.js",
  experiments: { asyncWebAssembly: true },
  mode: "production",
  module: {
    rules: [
      {
        exclude: /node_modules/,
        test: /\.(glsl|frag|vert)$/,
        use: "raw-loader",
      },
      {
        exclude: /node_modules/,
        test: /\.(glsl|frag|vert)$/,
        use: "glslify-loader",
      },
    ],
  },
  optimization: { splitChunks: false },
  output: {
    filename: "sandspiel.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "",
    webassemblyModuleFilename: "sandspiel.wasm",
  },
  performance: { hints: false },
};
