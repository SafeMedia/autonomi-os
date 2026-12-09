const createJestConfig = require("next/jest")({ dir: "./" })({
  moduleDirectories: ["<rootDir>", "node_modules"],
  moduleNameMapper: {
    "^ant-sdk-record-store$": "<rootDir>/__tests__/stubs/antSdkRecordStore.ts",
    "^ant-sdk-staging$": "<rootDir>/__tests__/stubs/antSdkStaging.ts",
    "^sql\\.js$": "<rootDir>/node_modules/sql.js/dist/sql-wasm.js",
  },
  testEnvironment: "jest-environment-jsdom",
  testMatch: ["**/*.spec.[jt]s?(x)"],
  testPathIgnorePatterns: ["<rootDir>/e2e/"],
});

module.exports = async () => {
  const config = await createJestConfig();

  config.transform = Object.fromEntries(
    Object.entries(config.transform).map(([pattern, transformer]) => [
      pattern,
      Array.isArray(transformer) &&
      transformer[0] === require.resolve("next/dist/build/swc/jest-transformer")
        ? [require.resolve("./scripts/jestReactCompiler.js"), transformer[1]]
        : transformer,
    ])
  );

  return config;
};
