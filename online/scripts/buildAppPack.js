const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("fs");
const { join, relative, sep } = require("path");
const { parse } = require("acorn");
const { transformSync } = require("esbuild");
const { minify } = require("terser");
const webpack = require("webpack");

const ROOT = join(__dirname, "..");

const SCRIPT_NAME = "app.js";
const STARTER_NAME = "starter.json";
const ECMA_VERSION = 2020;
const LICENCE_FILES = [
  "LICENSE",
  "LICENSE.md",
  "LICENSE.txt",
  "LICENCE",
  "LICENCE.md",
  "LICENCE.txt",
  "license",
  "license.md",
  "COPYING",
];
const RULE = "=".repeat(72);

const packageRootOf = (file) => {
  const parts = file.split(sep);
  const at = parts.lastIndexOf("node_modules");

  if (at === -1 || at + 1 >= parts.length) return undefined;

  const scoped = parts[at + 1].startsWith("@");

  return parts.slice(0, at + (scoped ? 3 : 2)).join(sep);
};

const bundledFiles = (compilation) => {
  const files = new Set();
  const visit = (module) => {
    if (Array.isArray(module.modules)) {
      module.modules.forEach(visit);
    } else if (typeof module.resource === "string") {
      files.add(module.resource.split("?")[0]);
    }
  };

  for (const chunk of compilation.chunks) {
    for (const module of compilation.chunkGraph.getChunkModulesIterable(
      chunk
    )) {
      visit(module);
    }
  }

  return [...files];
};

const downleveled = (code) =>
  transformSync(code, {
    charset: "utf8",
    legalComments: "none",
    logLevel: "silent",
    platform: "browser",
    target: `es${ECMA_VERSION}`,
  }).code;

const minified = async (code) => {
  const result = await minify(code, {
    compress: { ecma: ECMA_VERSION, passes: 2 },
    ecma: ECMA_VERSION,
    format: { comments: false, ecma: ECMA_VERSION },
    mangle: true,
  });

  return result.code;
};

const runWebpack = (packId, config) =>
  new Promise((resolve, reject) => {
    const compiler = webpack(config);

    compiler.run((error, stats) => {
      compiler.close(() => {
        if (error) {
          reject(error);
        } else if (stats.hasErrors()) {
          reject(
            new Error(
              `[${packId}] the bundle did not build:\n${stats
                .toJson({ all: false, errors: true })
                .errors.map(({ message }) => message)
                .join("\n")}`
            )
          );
        } else {
          resolve(stats);
        }
      });
    });
  });

const createPackBundler = ({
  appName,
  downlevel = false,
  extraFiles = [],
  nodeFallbacks = false,
  packId,
  starterSource,
}) => {
  const SOURCE_DIR = join(ROOT, "apps", packId);
  const PACK_DIR = join(ROOT, "packs", packId);
  const DEFAULT_PATHS = {
    noticesFile: join(PACK_DIR, "THIRD_PARTY_NOTICES.txt"),
    outDir: join(PACK_DIR, "dist"),
    publishingFile: join(ROOT, "packs", "publishing.json"),
  };

  const fail = (message) => {
    throw new Error(`[${packId}] ${message}`);
  };

  const shouldBundle = ({
    env = process.env,
    publishingFile = DEFAULT_PATHS.publishingFile,
  } = {}) => {
    if (env.PACKS_DEV === "1") return true;

    const publishing = JSON.parse(readFileSync(publishingFile, "utf8"));

    return !(publishing[packId] && publishing[packId].dev === true);
  };

  const packageOf = (root) => {
    const manifest = JSON.parse(
      readFileSync(join(root, "package.json"), "utf8")
    );
    const licenceFile = LICENCE_FILES.map((name) => join(root, name)).find(
      (path) => existsSync(path)
    );

    if (!licenceFile) {
      fail(
        `${manifest.name} has no licence file to put into THIRD_PARTY_NOTICES.txt`
      );
    }

    return {
      licence: typeof manifest.license === "string" ? manifest.license : "",
      licenceText: readFileSync(licenceFile, "utf8").replace(/\r\n?/g, "\n"),
      name: manifest.name,
      version: manifest.version,
    };
  };

  const packagesOf = (files) => {
    const roots = new Set(
      files.map(packageRootOf).filter((root) => root !== undefined)
    );

    return [...roots]
      .map(packageOf)
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  };

  const noticesText = (packages) =>
    [
      `Third-party notices of the ${appName} pack`,
      "",
      "dist/app.js holds the packages below, each under its own licence, whose",
      "text follows word for word. Written by scripts/buildAppPack.js from the",
      "packages as they were bundled.",
      "",
      ...packages.flatMap(({ licence, licenceText, name, version }) => [
        RULE,
        `${name} ${version}${licence ? ` (${licence})` : ""}`,
        RULE,
        "",
        licenceText.trim(),
        "",
      ]),
      RULE,
      `${appName} itself (apps/${packId} in the Autonomi OS repository) and this`,
      "pack's own files (manifest.json, index.html, icon.webp)",
      RULE,
      "",
      readFileSync(join(ROOT, "LICENSE"), "utf8")
        .replace(/\r\n?/g, "\n")
        .trim(),
      "",
    ].join("\n");

  const checkSyntax = (code) => {
    try {
      parse(code, { ecmaVersion: ECMA_VERSION, sourceType: "script" });
    } catch (error) {
      fail(
        `the bundle is not ES${ECMA_VERSION} (${error.message}): write the construct in older terms`
      );
    }
  };

  const configFor = ({ outDir }) => ({
    context: ROOT,
    devtool: false,
    entry: join(SOURCE_DIR, "index.tsx"),
    infrastructureLogging: { level: "error" },
    mode: "production",
    module: {
      rules: [
        {
          include: SOURCE_DIR,
          test: /\.tsx?$/,
          use: { loader: require.resolve("./autoTubePackLoader") },
        },
      ],
    },
    optimization: {
      minimize: false,
      runtimeChunk: false,
      splitChunks: false,
    },
    output: {
      filename: SCRIPT_NAME,
      iife: true,
      path: outDir,
    },
    performance: { hints: false },
    resolve: {
      alias: { [`apps/${packId}`]: SOURCE_DIR },
      extensions: [".tsx", ".ts", ".js", ".mjs", ".json"],
      ...(nodeFallbacks && {
        fallback: { crypto: false, fs: false, path: false, stream: false },
      }),
      modules: ["node_modules"],
    },
    target: ["web", `es${ECMA_VERSION}`],
  });

  const bundle = async ({
    minimize = true,
    noticesFile = DEFAULT_PATHS.noticesFile,
    outDir = DEFAULT_PATHS.outDir,
  } = {}) => {
    mkdirSync(outDir, { recursive: true });

    const stats = await runWebpack(packId, configFor({ outDir }));
    const script = join(outDir, SCRIPT_NAME);
    const built = readFileSync(script, "utf8");
    const bundled = downlevel ? downleveled(built) : built;
    const code = minimize ? await minified(bundled) : bundled;
    const packages = packagesOf(bundledFiles(stats.compilation));

    checkSyntax(code);
    writeFileSync(script, code);
    writeFileSync(noticesFile, noticesText(packages));
    if (starterSource) {
      writeFileSync(join(outDir, STARTER_NAME), readFileSync(starterSource));
    }
    extraFiles.forEach(({ from, to }) => {
      writeFileSync(join(outDir, to), readFileSync(from));
    });

    return {
      bytes: Buffer.byteLength(code),
      packages: packages.map(({ licence, name, version }) => ({
        licence,
        name,
        version,
      })),
      script,
    };
  };

  const main = () => {
    if (shouldBundle()) {
      bundle()
        .then(({ bytes, packages, script }) => {
          console.info(
            `[${packId}] ${relative(ROOT, script)} (${(bytes / 1024).toFixed(0)} KB), with the notices of ${packages.length} packages in ${relative(ROOT, DEFAULT_PATHS.noticesFile)}`
          );
        })
        .catch((error) => {
          console.error(error.message);
          process.exitCode = 1;
        });
    } else {
      console.info(
        `[${packId}] a development pack (packs/publishing.json "dev"): bundled only with PACKS_DEV=1`
      );
    }
  };

  return {
    DEFAULT_PATHS,
    ECMA_VERSION,
    SCRIPT_NAME,
    STARTER_NAME,
    bundle,
    checkSyntax,
    configFor,
    main,
    noticesText,
    packageRootOf,
    packagesOf,
    shouldBundle,
  };
};

module.exports = {
  ECMA_VERSION,
  ROOT,
  SCRIPT_NAME,
  STARTER_NAME,
  createPackBundler,
  packageRootOf,
};
