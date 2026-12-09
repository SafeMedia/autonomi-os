// @ts-check

const isProduction = process.env.NODE_ENV === "production";

const bundleAnalyzer = process.env.npm_config_argv?.includes(
  "build:bundle-analyzer"
);

const { createHash } = require("crypto");
const { readFileSync } = require("fs");
const path = require("path");
const webpack = require("webpack");

const basePath = (process.env.BASE_PATH || "").replace(/\/+$/, "");

const bootstrapVersion = createHash("sha256")
  .update(
    readFileSync(path.join(__dirname, "public/System/sandbox/bootstrap.js"))
  )
  .digest("hex")
  .slice(0, 16);

/** @type {import("next").NextConfig} */
const nextConfig = {
  agentRules: false,
  allowedDevOrigins: ["**.*"],
  basePath,
  compiler: {
    reactRemoveProperties: isProduction,
    removeConsole: isProduction ? { exclude: ["info"] } : false,
    styledComponents: {
      displayName: false,
      fileName: false,
      minify: isProduction,
      pure: true,
      ssr: true,
      transpileTemplateLiterals: true,
    },
  },
  devIndicators: false,
  env: { BASE_PATH: basePath, BOOTSTRAP_VERSION: bootstrapVersion },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        {
          key: "Cross-Origin-Opener-Policy",
          value: "same-origin",
        },
        {
          key: "Cross-Origin-Embedder-Policy",
          value: "credentialless",
        },
      ],
    },
  ],
  output: "export",
  productionBrowserSourceMaps: false,
  reactCompiler: true,
  reactProductionProfiling: false,
  reactStrictMode: !isProduction,
  transpilePackages: [
    "@ffmpeg/ffmpeg",
    "@jitl/quickjs-wasmfile-release-sync",
    "mediainfo.js",
    "multiformats",
    "prettier",
  ],
  webpack: (config) => {
    config.plugins.push(
      new webpack.NormalModuleReplacementPlugin(/node:/, (resource) => {
        const mod = resource.request.replace(/^node:/, "");

        switch (mod) {
          case "buffer":
          case "module":
            resource.request = mod;
            break;
          case "stream":
            resource.request = "readable-stream";
            break;
          default:
            throw new Error(`Not found ${mod}`);
        }
      }),
      new webpack.DefinePlugin({
        __REACT_DEVTOOLS_GLOBAL_HOOK__: "({ isDisabled: true })",
      })
    );

    config.resolve.alias = config.resolve.alias || {};
    config.resolve.alias["MediaInfoModule.wasm"] = path.resolve(
      __dirname,
      "public/System/mediainfo.js/MediaInfoModule.wasm"
    );
    config.resolve.alias["ani-cursor/dist/parser"] = path.resolve(
      __dirname,
      "node_modules/ani-cursor/dist/parser.js"
    );

    config.resolve.alias["browserfs/dist/node"] = path.resolve(
      __dirname,
      "node_modules/browserfs/dist/node"
    );
    config.resolve.alias["ant-core-wasm$"] = path.resolve(
      __dirname,
      "node_modules/@withautonomi/ant-browser-sdk/dist/wasm/ant_core.js"
    );
    config.resolve.alias["ant-sdk-staging$"] = path.resolve(
      __dirname,
      "node_modules/@withautonomi/ant-browser-sdk/dist/internal/staging.js"
    );
    config.resolve.alias["ant-sdk-record-store$"] = path.resolve(
      __dirname,
      "node_modules/@withautonomi/ant-browser-sdk/dist/internal/record-store.js"
    );

    config.resolve.fallback = config.resolve.fallback || {};
    config.resolve.fallback.module = false;
    config.resolve.fallback.perf_hooks = false;

    config.module.parser.javascript = config.module.parser.javascript || {};
    config.module.parser.javascript.dynamicImportFetchPriority = "high";

    config.module.rules.push(
      {
        include: path.resolve(__dirname, "node_modules/Burn-My-Windows"),
        test: /\.(frag|glsl|xml)$/,
        type: "asset/source",
      },
      {
        include: path.resolve(__dirname, "node_modules/stockfish/bin"),
        test: /\.(js|wasm)$/,
        type: "asset/resource",
      }
    );

    return config;
  },
};

module.exports = bundleAnalyzer
  ? require("@next/bundle-analyzer")({
      enabled: isProduction,
    })(nextConfig)
  : nextConfig;
