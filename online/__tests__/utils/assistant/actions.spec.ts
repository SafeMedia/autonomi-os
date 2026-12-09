import {
  actionLabel,
  appsNamedIn,
  isAboutUploading,
  isUsersFile,
  MAX_ACTIONS,
  nameableApps,
  type NamedApp,
  offerActions,
} from "utils/assistant/actions";


const DOCS = "/Users/Public/Documents";
const APPS: NamedApp[] = [
  { pid: "AutonomiBrowser", title: "Autonomi Browser" },
  { pid: "Browser", title: "Browser" },
  { pid: "app-dbviewer", title: "DBViewer" },
  { pid: "Marked", title: "Marked" },
  { pid: "Settings", title: "Settings" },
  { pid: "FilesToUpdate", title: "Files to update" },
];

const facts = (
  question: string,
  more: Partial<Parameters<typeof offerActions>[0]> = {}
): Parameters<typeof offerActions>[0] => ({
  apps: APPS,
  filesOn: true,
  matched: { docs: 0, files: 0 },
  question,
  sources: [],
  ...more,
});

describe("the actions Ant's chat offers", () => {
  describe("the apps a question names", () => {
    it("are the process directory's apps with a title, never its dialogs", () => {
      expect(
        nameableApps({
          AutonomiPrice: { dialogProcess: true, title: "Upload to Autonomi" },
          Marked: { title: "Marked" },
          Run: { dialogProcess: true, title: "Run" },
          Transfer: { dialogProcess: true, title: "" },
          X: { title: "X" },
        })
      ).toStrictEqual([{ pid: "Marked", title: "Marked" }]);
    });

    it("are named by whole words in any case, in the order named, the longer of two overlapping titles alone", () => {
      expect(
        appsNamedIn(
          "Can the autonomi browser open what DBViewer shows, or the Settings?",
          APPS
        ).map(({ pid }) => pid)
      ).toStrictEqual(["AutonomiBrowser", "app-dbviewer", "Settings"]);
      expect(
        appsNamedIn("Which files to update do I have?", APPS).map(
          ({ pid }) => pid
        )
      ).toStrictEqual(["FilesToUpdate"]);
    });

    it("are never part of a word", () => {
      expect(
        appsNamedIn("I remarked that the browsers' settingsbar…", APPS)
      ).toStrictEqual([]);
    });
  });

  describe("a question about uploading", () => {
    it("asks of uploading, sharing or publishing, not of downloading", () => {
      expect(
        [
          "How do I upload this?",
          "Can I share my notes?",
          "Is sharing free?",
          "What does publishing cost?",
          "Was it uploaded?",
          "How do I download it?",
        ].map(isAboutUploading)
      ).toStrictEqual([true, true, true, true, true, false]);
    });

    it("offers only a file of the user's own, in a folder Ant may read", () => {
      expect(
        [
          `${DOCS}/notes/lisbon.md`,
          "/Users/Public/Desktop/todo.txt",
          "/Users/Public/AppData/Ant/index.sqlite",
          `${DOCS}/.secret.txt`,
          "/System/Ant/os-help.md",
          "/Users/Public/notes.md",
        ].map(isUsersFile)
      ).toStrictEqual([true, true, false, false, false, false]);
    });
  });

  describe("what is offered", () => {
    it("offers Open <app> for each app the question names", () => {
      expect(offerActions(facts("Where are the Settings?"))).toStrictEqual([
        { kind: "openApp", pid: "Settings", title: "Settings" },
      ]);
    });

    it("offers the upload price of the first Source file of the user's, else the question's own file", () => {
      expect(
        offerActions(
          facts("How do I upload these?", {
            sources: ["/System/Ant/os-help.md", `${DOCS}/notes/lisbon.md`],
          })
        )
      ).toStrictEqual([
        { kind: "uploadPrice", path: `${DOCS}/notes/lisbon.md` },
      ]);
      expect(
        offerActions(
          facts("How do I share this?", {
            context: { file: `${DOCS}/trips.sqlite` },
          })
        )
      ).toStrictEqual([{ kind: "uploadPrice", path: `${DOCS}/trips.sqlite` }]);
      expect(
        offerActions(
          facts("When does the tram leave?", {
            sources: [`${DOCS}/notes/lisbon.md`],
          })
        )
      ).toStrictEqual([]);
    });

    it("offers to search the files with the question's words when more passages matched than were sent, and only while Ant reads the files", () => {
      const many = { docs: 3, files: 7 };

      expect(
        offerActions(facts("When does the tram leave?", { matched: many }))
      ).toStrictEqual([{ kind: "search", text: "tram leave" }]);
      expect(
        offerActions(
          facts("When does the tram leave?", {
            matched: { docs: 30, files: 6 },
          })
        )
      ).toStrictEqual([]);
      expect(
        offerActions(
          facts("When does the tram leave?", { filesOn: false, matched: many })
        )
      ).toStrictEqual([]);
    });

    it("offers at most three, the price first, then the apps, then the search, and shows them apps first", () => {
      const offered = offerActions(
        facts("Can I upload from Marked, DBViewer or the Settings?", {
          matched: { docs: 0, files: 20 },
          sources: [`${DOCS}/notes/lisbon.md`],
        })
      );

      expect(offered).toHaveLength(MAX_ACTIONS);
      expect(offered.map(actionLabel)).toStrictEqual([
        "Open Marked",
        "Open DBViewer",
        "Show the upload price of lisbon.md",
      ]);
    });

    it("names each as its button says", () => {
      expect(
        [
          { kind: "openApp", pid: "Marked", title: "Marked" } as const,
          { kind: "search", text: "tram lisbon" } as const,
          { kind: "uploadPrice", path: `${DOCS}/trips.sqlite` } as const,
        ].map(actionLabel)
      ).toStrictEqual([
        "Open Marked",
        'Search files for "tram lisbon"',
        "Show the upload price of trips.sqlite",
      ]);
    });
  });
});
