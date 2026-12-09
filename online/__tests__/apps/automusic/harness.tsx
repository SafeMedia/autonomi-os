import { act, Profiler } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  removeFakeOs,
} from "__tests__/apps/automusic/fakeOs";
import App from "apps/automusic/App";
import {
  type MediaEvent,
  type MediaState,
  type OsDefaultCatalog,
  type OsEventMap,
} from "apps/automusic/os";
import { SEARCH_PLACEHOLDER } from "apps/automusic/TopBar";


// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// eslint-disable-next-line jest/require-hook
Object.defineProperty(HTMLMediaElement.prototype, "load", {
  configurable: true,
  value: (): void => {
    // empty
  },
});

export const ADDRESS_1 = "1".repeat(64);
export const ADDRESS_2 = "2".repeat(64);
export const FIRST_ID = "t-aaaaaaaaaaaa";
export const SECOND_ID = "t-bbbbbbbbbbbb";
export const OTHER_ID = "t-cccccccccccc";
export const MIX_ID = "p-mmmmmmmmmmmm";
export const CATALOG = JSON.stringify({
  liked: [{ at: "2026-10-20T10:00:00Z", track: SECOND_ID }],
  playlists: [{ id: MIX_ID, title: "Mix", tracks: [FIRST_ID, OTHER_ID] }],
  title: "Test music",
  tracks: [
    {
      album: "Album One",
      artist: "Band A",
      duration: 120,
      id: FIRST_ID,
      source: { address: ADDRESS_1 },
      title: "First song",
      trackNumber: 1,
      year: 2024,
    },
    {
      album: "Album One",
      artist: "Band A",
      id: SECOND_ID,
      source: { address: ADDRESS_2 },
      title: "Second song",
      trackNumber: 2,
      year: 2024,
    },
    {
      album: "Album Two",
      artist: "Solo B",
      genre: "Jazz",
      id: OTHER_ID,
      source: { path: "/Users/Public/Music/other.mp3" },
      title: "Other song",
    },
  ],
  version: 1,
});
export const ALBUM_ONE_LABEL = "Album One, Album · Band A";
export const MIX_LABEL = "Mix, Playlist · 2 songs";

export const ADDRESS_3 = "3".repeat(64);
export const ADDRESS_4 = "4".repeat(64);
export const FREE_MUSIC_ID = "free-music";
export const FREE_MUSIC = "Free music";
export const ARIA_ID = "t-ariaaaaaaaaa";
export const DUPLICATE_ID = "t-dddddddddddd";
export const CLASSICAL_ID = "p-cccccccccccc";
export const DEFAULT_CATALOG = JSON.stringify({
  playlists: [
    {
      id: CLASSICAL_ID,
      title: "Classical",
      tracks: [ARIA_ID, FIRST_ID, DUPLICATE_ID],
    },
  ],
  title: "Free music",
  tracks: [
    {
      album: "Goldberg Variations",
      artist: "Bach",
      duration: 300,
      genre: "Classical",
      id: ARIA_ID,
      source: { address: ADDRESS_3 },
      title: "Aria",
      trackNumber: 1,
    },
    {
      album: "Goldberg Variations",
      artist: "Bach",
      genre: "Classical",
      id: FIRST_ID,
      source: { address: ADDRESS_4 },
      title: "Variation 1",
      trackNumber: 2,
    },
    {
      album: "Album One",
      artist: "Band A",
      id: DUPLICATE_ID,
      source: { address: ADDRESS_1 },
      title: "First song, as the default lists it",
      trackNumber: 1,
    },
  ],
  version: 1,
});
export const CLASSICAL_LABEL = "Classical, Playlist · 3 songs · Free music";
export const GOLDBERG_LABEL = "Goldberg Variations, Album · Bach · Free music";

export const FREE_MUSIC_ADDRESS = "0f".repeat(32);

export const freeMusic = (
  hidden = false,
  address?: string
): OsDefaultCatalog => ({
  ...(address !== undefined && { address }),
  from: "os",
  hidden,
  id: FREE_MUSIC_ID,
  kind: "music",
  text: DEFAULT_CATALOG,
  title: FREE_MUSIC,
});

export const scene: { container?: HTMLDivElement; fake?: FakeOs; root?: Root } =
  {};

export const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

export const mount = async (onCommit?: () => void): Promise<HTMLElement> => {
  const container = document.createElement("div");

  document.body.append(container);
  scene.container = container;
  scene.root = createRoot(container);
  act(() => {
    scene.root?.render(
      onCommit ? (
        <Profiler id="AutoMusic" onRender={onCommit}>
          <App />
        </Profiler>
      ) : (
        <App />
      )
    );
  });
  await settle();

  return container.firstElementChild as HTMLElement;
};

export const mountInOs = async (
  grants: Record<string, unknown> = {},
  defaults: OsDefaultCatalog[] = [],
  launch: OsEventMap["launch"] = {}
): Promise<HTMLElement> => {
  scene.fake = installFakeOs();
  scene.fake.grants = grants;
  scene.fake.defaultCatalogs = defaults;
  scene.fake.emit("launch", launch);

  return mount();
};

export const mountWithCatalog = async (
  catalog: string = CATALOG,
  defaults: OsDefaultCatalog[] = [],
  launch: OsEventMap["launch"] = {},
  files: Readonly<Record<string, string | Uint8Array>> = {}
): Promise<HTMLElement> => {
  scene.fake = installFakeOs();
  scene.fake.grants = { "files.folder": true };
  scene.fake.defaultCatalogs = defaults;
  scene.fake.grantFolder();
  scene.fake.addFolderFile("AutoMusic.json", catalog);
  Object.entries(files).forEach(([path, contents]) =>
    scene.fake?.addFolderFile(path, contents)
  );
  scene.fake.emit("launch", launch);

  return mount();
};

export const unmount = (): void => {
  act(() => {
    scene.root?.unmount();
  });
  scene.container?.remove();
  scene.container = undefined;
  scene.root = undefined;
  removeFakeOs();
  scene.fake = undefined;
  localStorage.clear();
};

export const fake = (): FakeOs => {
  if (!scene.fake) throw new Error("No fake OS on the stage");

  return scene.fake;
};

export type PlayedByOs = {
  emit: (name: string, change?: Partial<MediaState>) => Promise<void>;
  playing: boolean;
  plays: number;
  seeks: number[];
};

const ok = (): Promise<{ ok: true }> => Promise.resolve({ ok: true });

export const playedByOs = (playing = true): PlayedByOs => {
  let handlers = new Set<(event: MediaEvent) => void>();
  let state: MediaState = {
    buffered: 0,
    currentTime: 0,
    duration: Number.NaN,
    ended: false,
    muted: false,
    paused: true,
    rate: 1,
    videoHeight: 0,
    videoWidth: 0,
    volume: 1,
  };
  const send = (name: string): void =>
    handlers.forEach((handler) =>
      handler({ id: "m1", name, state, type: "media.event" })
    );
  const played: PlayedByOs = {
    emit: async (name, change = {}) => {
      state = { ...state, ...change };
      act(() => send(name));
      await settle();
    },
    playing,
    plays: 0,
    seeks: [],
  };

  fake().media.open.mockImplementation(() => {
    const own = new Set<(event: MediaEvent) => void>();

    handlers = own;
    state = { ...state, currentTime: 0, duration: Number.NaN, paused: true };

    return Promise.resolve({
      close: ok,
      id: "m1",
      kind: "audio",
      mime: "audio/mpeg",
      on: (handler) => {
        own.add(handler);

        return () => own.delete(handler);
      },
      pause: () => {
        state = { ...state, paused: true };

        return ok();
      },
      play: () => {
        played.plays += 1;
        if (played.playing) {
          state = { ...state, paused: false };
          queueMicrotask(() => {
            send("play");
            send("playing");
          });
        }

        return Promise.resolve({ playing: played.playing });
      },
      seek: (time) => {
        played.seeks.push(time);
        state = { ...state, currentTime: time };

        return ok();
      },
      set: ok,
      size: 8000,
      streamed: true,
    });
  });

  return played;
};

export const text = (): string => scene.container?.textContent ?? "";

export const query = (selector: string): Element | undefined =>
  scene.container?.querySelector(selector) ?? undefined;

export const queryAll = (selector: string): HTMLElement[] => [
  ...(scene.container?.querySelectorAll<HTMLElement>(selector) ?? []),
];

export const button = (label: string): HTMLButtonElement => {
  const found = scene.container?.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`
  );

  if (!found) throw new Error(`No button "${label}"`);

  return found;
};

export const buttonByText = (label: string): HTMLElement => {
  const found = queryAll("button").find(
    (candidate) => candidate.textContent === label
  );

  if (!found) throw new Error(`No button reading "${label}"`);

  return found;
};

export const field = (label: string): HTMLInputElement => {
  const found = scene.container?.querySelector<HTMLInputElement>(
    `input[aria-label="${label}"]`
  );

  if (!found) throw new Error(`No field "${label}"`);

  return found;
};

export const click = async (element: HTMLElement): Promise<void> => {
  act(() => element.click());
  await settle();
};

export const type = async (
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string
): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input) as object,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};

export const chooseFiles = async (
  input: HTMLInputElement,
  files: File[]
): Promise<void> => {
  act(() => {
    Object.defineProperty(input, "files", { configurable: true, value: files });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

export const searchField = (): HTMLInputElement => {
  const input = scene.container?.querySelector<HTMLInputElement>(
    `input[placeholder="${SEARCH_PLACEHOLDER}"]`
  );

  if (!input) throw new Error("No search field");

  return input;
};

export const openContextMenu = async (element: HTMLElement): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

export const menuLabels = (): string[] =>
  queryAll('[role="menu"] [role="menuitem"]').map(
    (item) => item.textContent ?? ""
  );

export const menuItem = (label: string): HTMLElement => {
  const found = queryAll('[role="menu"] [role="menuitem"]').find((item) =>
    item.textContent?.startsWith(label)
  );

  if (!found) throw new Error(`No menu item "${label}"`);

  return found;
};

export const pressKey = async (
  key: string,
  target: EventTarget = document.body
): Promise<void> => {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key }));
  });
  await settle();
};

export const rowTitles = (): string[] =>
  queryAll(".track .track-title").map(
    (title) => title.firstChild?.textContent ?? ""
  );
