import { madeBefore, reloadIfMadeBefore } from "contexts/contextRerun";

const env = process.env as Record<string, string | undefined>;

describe("a context made again by Fast Refresh", () => {
  const { NODE_ENV } = env;

  afterEach(() => {
    env.NODE_ENV = NODE_ENV;
  });

  it("is told apart from one made for the first time, by its state hook's name", () => {
    const made = new Set<string>();

    expect(madeBefore("useSessionContextState", made)).toBe(false);
    expect(madeBefore("useProcessContextState", made)).toBe(false);
    expect(madeBefore("useSessionContextState", made)).toBe(true);
  });

  it("is never one without a name", () => {
    const made = new Set<string>();

    expect(madeBefore("", made)).toBe(false);
    expect(madeBefore("", made)).toBe(false);
  });

  it("reloads the page in development, the second time only", () => {
    const reload = jest.fn();

    env.NODE_ENV = "development";
    reloadIfMadeBefore("useTestOnceContextState", reload);

    expect(reload).not.toHaveBeenCalled();

    reloadIfMadeBefore("useTestOnceContextState", reload);

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never reloads it outside development", () => {
    const reload = jest.fn();

    env.NODE_ENV = "production";
    reloadIfMadeBefore("useTestBuiltContextState", reload);
    reloadIfMadeBefore("useTestBuiltContextState", reload);

    expect(reload).not.toHaveBeenCalled();
  });
});
