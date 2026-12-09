import {
  button,
  click,
  fake,
  folderRecord,
  mount,
  OTHER_ADDRESS,
  otherDatabase,
  PEOPLE_FILE,
  peopleDatabase,
  peopleRecord,
  prepareFolder,
  query,
  queryAll,
  recordText,
  settle,
  unmount,
} from "__tests__/apps/dbviewer/harness";
import { lastOpenedAt, noteOpened } from "apps/dbviewer/sources";
import {
  MAX_RECENT_CARDS,
  openedText,
  RECENT_TITLE,
  recentOf,
} from "apps/dbviewer/StartPage";


const OTHER_FILE = "other.sqlite";
const OTHER_ID = "s-other0000000";

const otherRecord = (openedAt?: string): ReturnType<typeof peopleRecord> =>
  peopleRecord({
    addedAt: "2026-10-31T10:00:00.000Z",
    address: OTHER_ADDRESS,
    file: OTHER_FILE,
    id: OTHER_ID,
    name: OTHER_FILE,
    ...(openedAt === undefined ? {} : { openedAt }),
  });

const rows = (): string[] =>
  queryAll(".recent-card").map(
    (card) => card.querySelector(".recent-name")?.textContent ?? ""
  );

describe("the order of the history", () => {
  it("puts the source opened last first, a source never opened counting from when it was added", () => {
    const people = peopleRecord({ openedAt: "2026-10-31T12:00:00.000Z" });
    const other = otherRecord();

    expect(recentOf([other, people]).map(({ id }) => id)).toStrictEqual([
      people.id,
      other.id,
    ]);
    expect(
      recentOf([people, otherRecord("2026-11-01T08:00:00.000Z")]).map(
        ({ id }) => id
      )
    ).toStrictEqual([OTHER_ID, people.id]);
    expect(lastOpenedAt(other)).toBe(other.addedAt);
  });

  it("lists the first few only", () => {
    const many = Array.from({ length: MAX_RECENT_CARDS + 3 }, (_, index) =>
      peopleRecord({
        addedAt: `2026-10-${String(1 + index).padStart(2, "0")}T10:00:00.000Z`,
        id: `s-many${String(index).padStart(8, "0")}`,
      })
    );

    expect(recentOf(many)).toHaveLength(MAX_RECENT_CARDS);
    expect(recentOf(many)[0].id).toBe(many[many.length - 1].id);
  });

  it("says when a source was opened", () => {
    const now = new Date("2026-11-01T12:00:00.000Z");

    expect(
      openedText(peopleRecord({ openedAt: "2026-11-01T09:00:00.000Z" }), now)
    ).toBe("opened today");
    expect(
      openedText(peopleRecord({ openedAt: "2026-10-31T12:00:00.000Z" }), now)
    ).toBe("opened yesterday");
    expect(
      openedText(peopleRecord({ openedAt: "2026-10-20T09:00:00.000Z" }), now)
    ).toBe("opened 2026-10-20");
    expect(openedText(peopleRecord(), now)).toBe("opened 2026-10-30");
  });

  it("notes when a source was opened in its record", () => {
    const index = {
      recent: [],
      sources: [peopleRecord()],
      version: 1 as const,
    };
    const noted = noteOpened(
      index,
      peopleRecord().id,
      "2026-11-01T10:00:00.000Z"
    );

    expect(noted.sources[0].openedAt).toBe("2026-11-01T10:00:00.000Z");
    expect(index.sources[0].openedAt).toBeUndefined();
  });
});

describe("the history under the box", () => {
  afterEach(unmount);

  it("follows the box, opens a source from its row, and moves it to the top", async () => {
    prepareFolder(
      [
        { contents: await peopleDatabase(), path: PEOPLE_FILE },
        { contents: await otherDatabase(), path: OTHER_FILE },
      ],
      recordText([
        peopleRecord({ openedAt: "2026-10-31T12:00:00.000Z" }),
        otherRecord(),
      ])
    );
    fake().emit("launch", {});
    await mount();

    const history = query(".recent");

    expect(history?.previousElementSibling?.className).toBe("start-form");
    expect(history?.textContent).toContain(RECENT_TITLE);
    expect(rows()).toStrictEqual([PEOPLE_FILE, OTHER_FILE]);

    await click(queryAll(".recent-card")[1]);
    await settle(12);
    await click(button("DBViewer: the start screen"));

    expect(rows()).toStrictEqual([OTHER_FILE, PEOPLE_FILE]);
    expect(
      folderRecord().sources.find(({ id }) => id === OTHER_ID)?.openedAt
    ).toBeDefined();
  });
});
