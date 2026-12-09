import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  CHATS_FORGOTTEN_EVENT,
  CHATS_STORAGE_KEY,
  forgetChats,
  isChatKept,
  keepChat,
  keptChat,
  useChatKept,
} from "components/system/Taskbar/AI/chats";
import { type Message } from "components/system/Taskbar/AI/types";


const TRIPS = "/Users/Public/Documents/trips.sqlite";

const CHAT: Message[] = [
  {
    context: { app: "DBViewer", file: TRIPS, name: "DBViewer" },
    images: [new Blob(["png"], { type: "image/png" })],
    sent: { actions: [], docs: [], sources: [], system: "the system message" },
    text: "How do I share this?",
    type: "user",
  },
  {
    actions: [{ kind: "uploadPrice", path: TRIPS }],
    docs: [
      {
        file: "/System/Ant/os-help.md",
        heading: "Share a file",
        occurrence: 1,
        origin: "help",
        title: "Autonomi OS help",
      },
    ],
    note: "no-match",
    sources: [TRIPS],
    text: "Upload it, then copy its address.",
    type: "ai",
  },
  { text: "a red apple", type: "ai", withCanvas: true },
];

const KeptProbe = (): React.JSX.Element => (
  <i data-kept={String(useChatKept())} />
);

describe("the chat Ant remembers", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => sessionStorage.clear());

  it("keeps the words and what each answer was shown with, but no picture, nothing of the debug line and no drawn picture", () => {
    keepChat(CHAT);

    expect(keptChat()).toStrictEqual([
      {
        context: CHAT[0].context,
        text: "How do I share this?",
        type: "user",
      },
      CHAT[1],
    ]);
    expect(sessionStorage.getItem(CHATS_STORAGE_KEY)).not.toContain(
      "the system message"
    );
    expect(isChatKept()).toBe(true);
  });

  it("keeps nothing of an empty chat, and forgets the one kept, telling an open panel", () => {
    const told = jest.fn();

    keepChat(CHAT);
    keepChat([]);

    const afterEmpty = isChatKept();

    keepChat(CHAT);
    window.addEventListener(CHATS_FORGOTTEN_EVENT, told);
    forgetChats();
    window.removeEventListener(CHATS_FORGOTTEN_EVENT, told);

    expect(afterEmpty).toBe(false);
    expect(keptChat()).toStrictEqual([]);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("reads back only messages of its own kinds and fields of their own types", () => {
    sessionStorage.setItem(
      CHATS_STORAGE_KEY,
      JSON.stringify([
        { text: "kept", type: "user" },
        { text: 1, type: "user" },
        { text: "no type" },
        {
          actions: [
            { kind: "openApp", pid: "Settings", title: "Settings" },
            { kind: "deleteEverything", path: "/" },
            { kind: "search" },
          ],
          context: { app: 3, file: TRIPS },
          docs: [{ file: "/x.md", heading: "x", occurrence: "1" }],
          note: "loud",
          sources: [TRIPS, 4],
          text: "answer",
          type: "ai",
        },
      ])
    );

    const garbled = keptChat();

    sessionStorage.setItem(CHATS_STORAGE_KEY, "{not json");

    expect(garbled).toStrictEqual([
      { text: "kept", type: "user" },
      {
        actions: [{ kind: "openApp", pid: "Settings", title: "Settings" }],
        context: { file: TRIPS },
        text: "answer",
        type: "ai",
      },
    ]);
    expect(keptChat()).toStrictEqual([]);
  });

  it("is drawn again as a chat is kept and forgotten", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    const kept = (): string | undefined =>
      container.querySelector<HTMLElement>("[data-kept]")?.dataset.kept;

    act(() => root.render(<KeptProbe />));

    const before = kept();

    act(() => keepChat(CHAT));

    const after = kept();

    act(() => forgetChats());

    const forgotten = kept();

    act(() => root.unmount());

    expect([before, after, forgotten]).toStrictEqual([
      "false",
      "true",
      "false",
    ]);
  });
});
