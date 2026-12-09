import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  removeFakeOs,
} from "__tests__/apps/dbviewer/fakeOs";
import App from "apps/dbviewer/App";
import { SEARCH_PLACEHOLDER } from "apps/dbviewer/SearchPage";
import { serializeSources, type SourceRecord } from "apps/dbviewer/sources";
import { loadEngine } from "apps/dbviewer/sqlite";


// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

export const ADDRESS = "a".repeat(64);
export const OTHER_ADDRESS = "b".repeat(64);
export const PEOPLE_FILE = "people.sqlite";
export const PEOPLE_ID = "s-people000000";

export const peopleRecord = (
  over: Partial<SourceRecord> = {}
): SourceRecord => ({
  addedAt: "2026-10-30T10:00:00.000Z",
  address: ADDRESS,
  file: PEOPLE_FILE,
  id: PEOPLE_ID,
  inSearch: true,
  kind: "sqlite",
  name: PEOPLE_FILE,
  versions: [],
  ...over,
});

export const recordText = (
  sources: SourceRecord[],
  recent: string[] = []
): string => serializeSources({ recent, sources, version: 1 });

let peopleBytes: Uint8Array | undefined;

export const peopleDatabase = async (): Promise<Uint8Array> => {
  if (peopleBytes) return peopleBytes;

  const SQL = await loadEngine();
  const db = new SQL.Database();

  db.run("CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT, note TEXT)");
  db.run(
    "INSERT INTO people (name, note) VALUES ('Ada', 'maths and engines'), ('Brian', 'rowing'), ('Chloé', 'crème brûlée')"
  );
  db.run("CREATE TABLE pairs (k TEXT, v TEXT)");
  db.run("INSERT INTO pairs VALUES ('first', 'one'), ('second', 'two')");
  db.run("CREATE VIEW adults AS SELECT name FROM people WHERE id > 1");
  db.run("CREATE TABLE notes (text TEXT)");
  for (let number = 1; number <= 25; number += 1) {
    db.run("INSERT INTO notes VALUES (?)", [`note ${number} apple`]);
  }
  peopleBytes = db.export();
  db.close();

  return peopleBytes;
};

let otherBytes: Uint8Array | undefined;

export const otherDatabase = async (): Promise<Uint8Array> => {
  if (otherBytes) return otherBytes;

  const SQL = await loadEngine();
  const db = new SQL.Database(await peopleDatabase());

  db.run("UPDATE people SET name = 'Zed' WHERE id = 1");
  otherBytes = db.export();
  db.close();

  return otherBytes;
};

export const scene: { container?: HTMLDivElement; fake?: FakeOs; root?: Root } =
  {};

export const settle = async (rounds = 8): Promise<void> => {
  for (let round = 0; round < rounds; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

export const mount = async (): Promise<HTMLElement> => {
  const container = document.createElement("div");

  document.body.append(container);
  scene.container = container;
  scene.root = createRoot(container);
  act(() => {
    scene.root?.render(<App />);
  });
  await settle();

  return container.firstElementChild as HTMLElement;
};

export const prepareFolder = (
  files: { contents: string | Uint8Array; path: string }[] = [],
  record?: string,
  grants: Record<string, unknown> = {}
): FakeOs => {
  scene.fake = installFakeOs();
  scene.fake.grants = { "files.folder": true, ...grants };
  scene.fake.grantFolder();
  files.forEach(({ contents, path }) =>
    scene.fake?.addFolderFile(path, contents)
  );
  if (record !== undefined) scene.fake.addFolderFile("DBViewer.json", record);

  return scene.fake;
};

export const mountInOs = async (
  grants: Record<string, unknown> = {},
  withFolder = false
): Promise<HTMLElement> => {
  scene.fake = installFakeOs();
  scene.fake.grants = grants;
  if (withFolder) scene.fake.grantFolder();
  scene.fake.emit("launch", {});

  return mount();
};

export const mountWithPeople = async (
  recent: string[] = []
): Promise<HTMLElement> => {
  prepareFolder(
    [{ contents: await peopleDatabase(), path: PEOPLE_FILE }],
    recordText([peopleRecord()], recent)
  );
  scene.fake?.emit("launch", {});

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

export const doubleClick = async (element: HTMLElement): Promise<void> => {
  act(() => {
    element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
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

export const submit = async (input: HTMLElement): Promise<void> => {
  act(() => {
    input
      .closest("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
};

export const selectOption = async (
  select: HTMLSelectElement,
  value: string
): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      "value"
    )?.set?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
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

export const chooseFile = async (
  input: HTMLInputElement,
  name: string,
  contents: string | Uint8Array
): Promise<void> => {
  const file = new File(
    [typeof contents === "string" ? contents : new Uint8Array(contents).buffer],
    name
  );

  act(() => {
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [file],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle(12);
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
    target.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
  });
  await settle();
};

export const chipNames = (): string[] =>
  queryAll(".chip:not(.add) .chip-name").map((name) => name.textContent ?? "");

export const folderRecord = (): { recent: string[]; sources: SourceRecord[] } =>
  JSON.parse(fake().folderText("DBViewer.json")) as {
    recent: string[];
    sources: SourceRecord[];
  };

export const serveFile = (
  contentType: string,
  bytes: string | Uint8Array,
  size?: number
): void => {
  const given =
    typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  const length = size ?? given.byteLength;

  fake().autonomi.head.mockResolvedValue({ contentType, size: length });
  fake().autonomi.download.mockImplementation((_address, options) => {
    options?.onProgress?.({
      loaded: length,
      phase: "downloading",
      total: length,
    });

    return Promise.resolve({
      bytes: new Uint8Array(given).buffer,
      contentType,
      size: length,
    });
  });
};
