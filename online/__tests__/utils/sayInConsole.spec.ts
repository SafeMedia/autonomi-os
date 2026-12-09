import { type NextConfig } from "next";
import { KEPT_CONSOLE_METHOD, sayInConsole } from "utils/sayInConsole";


const configFor = async (env: string): Promise<NextConfig> => {
  const before = process.env.NODE_ENV;
  let config: NextConfig | undefined;

  Object.assign(process.env, { NODE_ENV: env });

  try {
    await jest.isolateModulesAsync(async () => {
      config = (await import("next.config")).default;
    });
  } finally {
    Object.assign(process.env, { NODE_ENV: before });
  }

  if (!config) throw new Error("next.config.js was not read");

  return config;
};

describe("the lines the OS promises to say in the console", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("are said by the one console call the production build keeps", async () => {
    const info = jest.spyOn(console, "info").mockImplementation(() => {
      // empty
    });
    const production = await configFor("production");
    const development = await configFor("development");
    const detail = new Error("full");

    sayInConsole("[Webamp] a line", detail);

    expect(production.compiler?.removeConsole).toStrictEqual({
      exclude: [KEPT_CONSOLE_METHOD],
    });
    expect(development.compiler?.removeConsole).toBe(false);
    expect(KEPT_CONSOLE_METHOD).toBe("info");
    expect(info).toHaveBeenCalledWith("[Webamp] a line", detail);
  });
});
