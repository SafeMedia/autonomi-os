import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  DEFAULT_SETTINGS,
  getSettings,
  loadSettings,
  setSetting,
  SETTINGS_KEY,
  useSettings,
} from "apps/autotube/settings";
import {
  cachedPicture,
  cacheSize,
  clearCache,
  keepPicture,
  MAX_CACHE_CHARACTERS,
  MAX_CACHED_PICTURE_BYTES,
  pictureKey,
  THUMBNAILS_KEY,
  watchKeptPicture,
} from "apps/autotube/thumbnailCache";
import useWatchState, { type WatchHandle } from "apps/autotube/useWatchState";
import {
  loadWatchState,
  resumePoint,
  withPosition,
} from "apps/autotube/watchState";


const memoryStorage = (): Storage & { full: boolean } => {
  const items = new Map<string, string>();
  const storage = {
    clear: () => items.clear(),
    full: false,
    // eslint-disable-next-line unicorn/no-null
    getItem: (key: string) => items.get(key) ?? null,
    // eslint-disable-next-line unicorn/no-null
    key: (index: number) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
    setItem: (key: string, value: string) => {
      if (storage.full) {
        throw new DOMException("full", "QuotaExceededError");
      }
      items.set(key, value);
    },
  };

  return new Proxy(storage, {
    getOwnPropertyDescriptor: (target, key) =>
      typeof key === "string" && items.has(key)
        ? { configurable: true, enumerable: true, value: items.get(key) }
        : Reflect.getOwnPropertyDescriptor(target, key),
    ownKeys: () => [...items.keys()],
  });
};

const jpeg = (size: number): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set([0xff, 0xd8, 0xff]);

  return bytes;
};

const address = (n: number): string => n.toString(16).padStart(64, "0");

const WatchProbe: FC<{
  keep: boolean;
  onDrawn: (drawn: WatchHandle) => void;
}> = ({ keep, onDrawn }) => {
  onDrawn(useWatchState(keep));

  // eslint-disable-next-line unicorn/no-null
  return null;
};

describe("autoTube's own storage in its pack", () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: storage,
    });
    loadSettings();
  });

  describe("autoTube's settings in its pack", () => {
    it("are the OS app's defaults when none are kept, and no frames read for cards", () => {
      expect(getSettings()).toStrictEqual({
        autoTubeAutoplay: true,
        autoTubeCardFrames: false,
        autoTubeHistory: true,
        autoTubeSort: "latest",
        autoTubeTheme: "system",
        autoTubeThumbnailsFromPlayback: true,
        autoTubeVolume: 100,
      });
    });

    it("read frames for cards only once they are turned on: not for the OS app's settings carried over, its frames from playback on among them; a choice kept is kept", () => {
      storage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          autoTubeAutoplay: true,
          autoTubeHistory: true,
          autoTubeSort: "latest",
          autoTubeTheme: "system",
          autoTubeThumbnailsFromPlayback: true,
          autoTubeVolume: 100,
        })
      );
      loadSettings();

      const carried = getSettings().autoTubeCardFrames;

      setSetting("autoTubeCardFrames", true);
      loadSettings();

      const turnedOn = getSettings().autoTubeCardFrames;

      storage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          autoTubeCardFrames: false,
          autoTubeThumbnailsFromPlayback: false,
        })
      );
      loadSettings();

      expect([carried, turnedOn]).toStrictEqual([false, true]);
      expect([
        getSettings().autoTubeCardFrames,
        getSettings().autoTubeThumbnailsFromPlayback,
      ]).toStrictEqual([false, false]);
    });

    it("read each value kept that the setting takes, the others' defaults", () => {
      storage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          autoTubeAutoplay: false,
          autoTubeHistory: "yes",
          autoTubeSort: "random",
          autoTubeTheme: "dark",
          autoTubeVolume: 101,
        })
      );
      loadSettings();

      expect(getSettings()).toStrictEqual({
        ...DEFAULT_SETTINGS,
        autoTubeAutoplay: false,
        autoTubeTheme: "dark",
      });
    });

    it("keep a change, and a key a later version added as it was read, refusing a value the setting does not take", () => {
      storage.setItem(SETTINGS_KEY, JSON.stringify({ later: [1] }));
      loadSettings();
      setSetting("autoTubeVolume", 40);
      setSetting("autoTubeVolume", 40.5);
      setSetting("autoTubeSort", "random" as "title");

      expect(getSettings().autoTubeVolume).toBe(40);
      expect(JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}")).toStrictEqual({
        autoTubeVolume: 40,
        later: [1],
      });
    });

    it("are drawn again when one changes, and apply even when the app's storage refuses them", () => {
      const shown: string[] = [];
      const Probe: FC = () => {
        shown.push(useSettings().autoTubeTheme);

        // eslint-disable-next-line unicorn/no-null
        return null;
      };
      const container = document.createElement("div");
      const root = createRoot(container);

      act(() => root.render(<Probe />));
      storage.full = true;
      act(() => setSetting("autoTubeTheme", "light"));
      act(() => root.unmount());

      expect(shown).toStrictEqual(["system", "light"]);
      expect(storage.getItem(SETTINGS_KEY)).toBeNull();
    });
  });

  describe("autoTube's watch state for its window", () => {
    const KEY = "address:aa";
    let handle: WatchHandle;
    const shown = (drawn: WatchHandle): void => {
      handle = drawn;
    };

    it("shows and keeps a change while the history is kept, and neither while it is not", () => {
      const root = createRoot(document.createElement("div"));

      act(() => root.render(<WatchProbe onDrawn={shown} keep />));
      act(() => handle.change((state) => withPosition(state, KEY, 42, 100, 1)));

      expect(resumePoint(handle.state, KEY)).toBe(42);

      act(() => root.render(<WatchProbe keep={false} onDrawn={shown} />));
      act(() => handle.change((state) => withPosition(state, KEY, 50, 100, 2)));

      expect(handle.state.positions).toStrictEqual({});
      expect(resumePoint(loadWatchState(), KEY)).toBe(42);

      act(() => root.unmount());
    });

    it("clears it all, even while it is not kept", async () => {
      const root = createRoot(document.createElement("div"));

      act(() => root.render(<WatchProbe onDrawn={shown} keep />));
      act(() => handle.change((state) => withPosition(state, KEY, 42, 100, 1)));
      act(() => root.render(<WatchProbe keep={false} onDrawn={shown} />));

      await expect(act(() => handle.clear())).resolves.toBe(true);
      expect(loadWatchState().positions).toStrictEqual({});

      act(() => root.unmount());
    });
  });

  describe("autoTube's thumbnail cache in its pack", () => {
    it("keeps a picture as a data URL by its address, and tells what shows it", () => {
      const heard = jest.fn();
      const stop = watchKeptPicture(address(1), heard);

      expect(keepPicture(address(1), jpeg(10), "image/jpeg")).toBe(true);
      expect(cachedPicture(address(1))).toBe(
        `data:image/jpeg;base64,${Buffer.from(jpeg(10)).toString("base64")}`
      );
      expect(heard).toHaveBeenCalledTimes(1);

      stop();
      keepPicture(address(1), jpeg(12), "image/jpeg");

      expect(heard).toHaveBeenCalledTimes(1);
    });

    it("keeps only pictures the window shows, of 256 KB at most", () => {
      expect([
        keepPicture(address(1), jpeg(10), "image/svg+xml"),
        keepPicture(address(2), jpeg(10), "application/octet-stream"),
        keepPicture(
          address(3),
          jpeg(MAX_CACHED_PICTURE_BYTES + 1),
          "image/jpeg"
        ),
        keepPicture(address(4), new Uint8Array(), "image/png"),
        keepPicture(address(5), jpeg(MAX_CACHED_PICTURE_BYTES), "image/webp"),
      ]).toStrictEqual([false, false, false, false, true]);
      expect(cacheSize()).toStrictEqual({
        bytes: MAX_CACHED_PICTURE_BYTES,
        count: 1,
      });
    });

    it("lets go of the oldest pictures to make room, past 12 MB of text", () => {
      const perPicture = Math.ceil((MAX_CACHED_PICTURE_BYTES * 4) / 3) + 30;
      const fit = Math.floor(MAX_CACHE_CHARACTERS / perPicture);

      for (let n = 0; n <= fit; n += 1) {
        keepPicture(
          address(n),
          jpeg(MAX_CACHED_PICTURE_BYTES),
          "image/jpeg",
          n
        );
      }

      expect(cacheSize().count).toBe(fit);
      expect(cachedPicture(address(0))).toBeUndefined();
      expect(cachedPicture(address(fit))).toBeDefined();
    });

    it("measures and clears what it holds, nothing else of the app's", () => {
      storage.setItem(SETTINGS_KEY, "{}");
      keepPicture(address(1), jpeg(100), "image/png");
      keepPicture(address(2), jpeg(50), "image/gif");

      expect(cacheSize()).toStrictEqual({ bytes: 150, count: 2 });

      clearCache();

      expect(cacheSize()).toStrictEqual({ bytes: 0, count: 0 });
      expect(Object.keys(storage)).toStrictEqual([SETTINGS_KEY]);
    });

    it("keeps nothing, and its index as it was, when the app's storage refuses a picture", () => {
      keepPicture(address(1), jpeg(10), "image/jpeg");
      storage.full = true;

      expect(keepPicture(address(2), jpeg(10), "image/jpeg")).toBe(false);
      expect(storage.getItem(pictureKey(address(2)))).toBeNull();
      expect(JSON.parse(storage.getItem(THUMBNAILS_KEY) ?? "[]")).toHaveLength(
        1
      );
    });
  });
});
