/**
 * @jest-environment node
 */
import { existsSync, readFileSync } from "fs";
import { join, resolve } from "path";
import nextConfig from "next.config";
import {
  CORE_NOT_LOADED_TEXT,
  GLUE_NOT_READY_TEXT,
  isAntCoreError,
  loadAntCore,
  resetAntCore,
} from "utils/apps/antCore";


const ROOT = process.cwd();
const SDK = join(ROOT, "node_modules/@withautonomi/ant-browser-sdk");

const mockSteps: string[] = [];
const mockGlue = { initialised: true };
const mockInitializeWasm = jest.fn(() => {
  mockSteps.push("initializeWasm");

  return Promise.resolve();
});

jest.mock(
  "@withautonomi/ant-browser-sdk",
  () => ({ initializeWasm: () => mockInitializeWasm() }),
  { virtual: true }
);
jest.mock(
  "ant-core-wasm",
  () => ({
    initSync: (module: unknown) => {
      mockSteps.push(`initSync(${String(module)})`);

      if (!mockGlue.initialised) {
        throw new TypeError(
          "WebAssembly.Module(): Argument 0 must be a buffer source"
        );
      }

      return { memory: {} };
    },
    pointerAddress: () => "ab".repeat(32),
  }),
  { virtual: true }
);

const failureOf = async (loading: Promise<unknown>): Promise<Error> => {
  try {
    await loading;
  } catch (error) {
    return error as Error;
  }

  throw new Error("It did not fail");
};

describe("the SDK's WASM glue", () => {
  beforeEach(() => {
    resetAntCore();
    mockSteps.length = 0;
    mockGlue.initialised = true;
    mockInitializeWasm.mockClear();
  });

  it("is used once the SDK has initialised it, and checked first", async () => {
    const { glue, sdk } = await loadAntCore();

    expect(mockSteps).toStrictEqual(["initializeWasm", "initSync(undefined)"]);
    expect(glue.pointerAddress(new Uint8Array(32))).toBe("ab".repeat(32));
    expect(sdk.initializeWasm).toBeInstanceOf(Function);
  });

  it("is loaded once for every caller", async () => {
    const [first, second] = await Promise.all([loadAntCore(), loadAntCore()]);

    expect(second).toBe(first);
    expect(mockInitializeWasm).toHaveBeenCalledTimes(1);
  });

  it("is refused when nobody initialised it: another instance than the SDK's", async () => {
    mockGlue.initialised = false;

    const error = await failureOf(loadAntCore());

    expect(isAntCoreError(error)).toBe(true);
    expect(error.message).toBe(GLUE_NOT_READY_TEXT);
  });

  it("is tried again after a failure", async () => {
    mockGlue.initialised = false;
    await failureOf(loadAntCore());
    mockGlue.initialised = true;

    await expect(loadAntCore()).resolves.toBeDefined();
    expect(mockInitializeWasm).toHaveBeenCalledTimes(2);
  });

  it("is not used when the SDK cannot initialise its WASM", async () => {
    mockInitializeWasm.mockRejectedValueOnce(new Error("no WebAssembly"));

    const error = await failureOf(loadAntCore());

    expect(error.message).toBe(CORE_NOT_LOADED_TEXT);
    expect(mockSteps).toStrictEqual([]);
  });

  describe("the alias it is imported by", () => {
    it("names, for webpack, the very file the SDK's runtime imports", () => {
      const runtime = join(SDK, "dist/internal/runtime.js");
      const [, imported] =
        /from "(\.\.\/wasm\/ant_core\.js)"/.exec(
          readFileSync(runtime, "utf8")
        ) ?? [];
      const config = {
        module: { parser: {}, rules: [] },
        plugins: [],
        resolve: {} as { alias?: Record<string, string> },
      };

      (nextConfig.webpack as unknown as (value: typeof config) => unknown)(
        config
      );

      expect(imported).toBe("../wasm/ant_core.js");
      expect(config.resolve.alias?.["ant-core-wasm$"]).toBe(
        resolve(SDK, "dist/internal", imported)
      );
    });

    it("is typed by the declarations beside that file", () => {
      const { compilerOptions } = JSON.parse(
        readFileSync(join(ROOT, "tsconfig.json"), "utf8")
      ) as { compilerOptions: { paths: Record<string, string[]> } };
      const [typed] = compilerOptions.paths["ant-core-wasm"];

      expect(compilerOptions.paths["ant-core-wasm"]).toHaveLength(1);
      expect(resolve(ROOT, `${typed}.js`)).toBe(
        join(SDK, "dist/wasm/ant_core.js")
      );
      expect(existsSync(resolve(ROOT, `${typed}.d.ts`))).toBe(true);
    });
  });
});
