import {
  ASKED_KEY,
  askPersistenceOnce,
  persistenceSnapshot,
  readPersistence,
  requestPersistence,
  resetPersistence,
} from "utils/storagePersistence";


const persisted = jest.fn<Promise<boolean>, []>();
const persist = jest.fn<Promise<boolean>, []>();

const withStorage = (storage: unknown): void => {
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: storage,
  });
};

describe("keeping the OS's files", () => {
  beforeEach(() => {
    localStorage.clear();
    resetPersistence();
    persisted.mockResolvedValue(false);
    persist.mockResolvedValue(true);
    withStorage({ persist, persisted });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("asks the browser once per profile, at the start, when the files are not kept for sure", async () => {
    await expect(askPersistenceOnce()).resolves.toBe("persistent");
    expect(localStorage.getItem(ASKED_KEY)).not.toBeNull();

    persist.mockResolvedValue(false);
    await askPersistenceOnce();

    expect(persist).toHaveBeenCalledTimes(1);
    expect(persistenceSnapshot()).toBe("best-effort");
  });

  it("does not ask when they are kept already, and asks again whenever the user does", async () => {
    persisted.mockResolvedValue(true);
    await askPersistenceOnce();

    expect(persist).not.toHaveBeenCalled();

    persist.mockResolvedValue(false);

    await expect(requestPersistence()).resolves.toBe("best-effort");
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("says so for a browser that cannot be asked", async () => {
    withStorage({});

    await expect(readPersistence()).resolves.toBe("unsupported");
    await expect(requestPersistence()).resolves.toBe("unsupported");
  });
});
