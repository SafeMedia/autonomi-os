import {
  mergeCatalog,
  parseCatalog,
  type StoreApp,
} from "components/apps/AppStore/functions";
import {
  updateAllLabel,
  type UpdateAllProgress,
  updateAllQueue,
  updateAllSummary,
  updateAllText,
  updateAllValue,
  updateFailureText,
  updateHold,
} from "components/apps/AppStore/updateAll";
import { AUTONOMI_DOWNLOAD_ERROR_NAME } from "utils/apps/autonomiSource";
import { validateManifest } from "utils/apps/manifest";
import { type InstalledApp } from "utils/apps/packStore";
import { PUBLISHER_MISMATCH_ERROR_NAME } from "utils/apps/signature";


const KEY = Buffer.alloc(32, 2).toString("base64url");
const OTHER_KEY = Buffer.alloc(32, 4).toString("base64url");

const entry = (
  id: string,
  name: string,
  fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
  file: `/packs/${id}.zip`,
  id,
  name,
  permissions: [{ key: "storage" }],
  publicKey: KEY,
  publisher: "Tests",
  sha256: "a".repeat(64),
  size: 2048,
  version: "1.1.0",
  ...fields,
});

const installedOf = (
  id: string,
  name: string,
  fields: Partial<InstalledApp> & { permissions?: unknown[] } = {}
): InstalledApp => {
  const { permissions = [{ key: "storage" }], ...record } = fields;
  const result = validateManifest({
    entry: "index.html",
    id,
    name,
    permissions,
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return {
    grants: { storage: true },
    identity: id,
    installedAt: 1,
    manifest: result.manifest,
    packHash: "0".repeat(64),
    publisherKey: KEY,
    source: "bundled",
    updatedAt: 1,
    version: "1.0.0",
    ...record,
  };
};

const at = (progress: Partial<UpdateAllProgress> = {}): UpdateAllProgress => ({
  cancelling: false,
  current: { name: "AutoMusic" },
  done: 1,
  total: 5,
  ...progress,
});

const rows = (
  catalog: Record<string, unknown>[],
  installed: InstalledApp[]
): StoreApp[] => mergeCatalog(parseCatalog(catalog), installed);

describe("the apps Update all takes, and in what order", () => {
  it("takes the installed apps with updates, those that ask for nothing new first, in the list's order", () => {
    const apps = rows(
      [
        entry("zoo", "Zoo", {
          permissions: [{ key: "storage" }, { key: "files" }],
        }),
        entry("alpha", "Alpha"),
        entry("same", "Same", { version: "1.0.0" }),
        entry("mid", "Mid"),
        entry("other", "Other"),
      ],
      [
        installedOf("zoo", "Zoo"),
        installedOf("alpha", "Alpha"),
        installedOf("same", "Same"),
        installedOf("mid", "Mid"),
      ]
    );

    expect(
      updateAllQueue(apps).map(({ app, hold }) => `${app.id}:${hold ?? "-"}`)
    ).toStrictEqual(["alpha:-", "mid:-", "zoo:permissions"]);
  });

  it("holds an update for the user when it asks for a new permission, is signed with a new key, or comes from a catalog the user added", () => {
    const [grown] = rows(
      [
        entry("aa", "A", {
          permissions: [
            { hosts: ["w.example", "x.example"], key: "internet.hosts" },
          ],
        }),
      ],
      [
        installedOf("aa", "A", {
          permissions: [{ hosts: ["w.example"], key: "internet.hosts" }],
        }),
      ]
    );
    const [newKey] = rows(
      [entry("bb", "B", { publicKey: OTHER_KEY })],
      [installedOf("bb", "B")]
    );
    const [imported] = rows(
      [
        {
          ...entry("cc", "C"),
          autonomi: "d".repeat(64),
          file: undefined,
          sha256: undefined,
          shipped: false,
        },
      ],
      [installedOf("cc", "C")]
    );
    const [quiet] = rows([entry("dd", "D")], [installedOf("dd", "D")]);

    expect([
      updateHold(grown),
      updateHold(newKey),
      updateHold({
        ...imported,
        catalog: {
          ...(imported.catalog as NonNullable<StoreApp["catalog"]>),
          imported: { catalog: "k", catalogTitle: "Jane's apps" },
        },
      }),
      updateHold(quiet),
    ]).toStrictEqual(["permissions", "key", "imported", undefined]);
  });

  it("leaves out an app listed before its pack is on the network", () => {
    const apps = rows(
      [
        {
          ...entry("later", "Later"),
          file: undefined,
          sha256: undefined,
          shipped: false,
        },
      ],
      [installedOf("later", "Later")]
    );

    expect(apps.map(({ state }) => state)).toStrictEqual(["installed"]);
    expect(updateAllQueue(apps)).toStrictEqual([]);
  });

  it("labels the button with the count", () => {
    expect([updateAllLabel(1), updateAllLabel(12)]).toStrictEqual([
      "Update all (1)",
      "Update all (12)",
    ]);
  });
});

describe("what the bar says", () => {
  it("names the app being updated, with its download when the pack reports one", () => {
    expect([
      updateAllText(at()),
      updateAllText(at(), { phase: "connecting" }),
      updateAllText(at(), { phase: "locating" }),
      updateAllText(at(), {
        loaded: 1024 * 1024,
        phase: "downloading",
        total: 10 * 1024 * 1024,
      }),
    ]).toStrictEqual([
      "Updating 2 of 5: AutoMusic…",
      "Updating 2 of 5: AutoMusic, connecting to the Autonomi network…",
      "Updating 2 of 5: AutoMusic, finding it on the Autonomi network…",
      "Updating 2 of 5: AutoMusic, downloading 1.00 of 10.0 MB…",
    ]);
  });

  it("says what waits for the user, and that the run stops after the current app", () => {
    expect([
      updateAllText(
        at({ current: { hold: "permissions", name: "Flash Player" } })
      ),
      updateAllText(at({ current: { hold: "key", name: "Flash Player" } })),
      updateAllText(at({ current: { hold: "imported", name: "Cool App" } })),
      updateAllText(at({ cancelling: true })),
    ]).toStrictEqual([
      "Updating 2 of 5: Flash Player. Waiting for your OK on its install screen: it asks for a new permission.",
      "Updating 2 of 5: Flash Player. Waiting for your OK on its install screen: its update is signed with a new key.",
      "Updating 2 of 5: Cool App. Waiting for your OK on its install screen: it comes from a catalog you added.",
      "Updating 2 of 5: AutoMusic… Stopping after it.",
    ]);
  });

  it("advances one step per app, and within the step as the pack arrives", () => {
    expect([
      updateAllValue(at()),
      updateAllValue(at(), { phase: "connecting" }),
      updateAllValue(at(), { loaded: 50, phase: "downloading", total: 200 }),
      updateAllValue(at(), { loaded: 300, phase: "downloading", total: 200 }),
      updateAllValue(at(), { loaded: 0, phase: "downloading", total: 0 }),
    ]).toStrictEqual([1, 1, 1.25, 2, 1]);
  });
});

describe("what the notice says at the end", () => {
  it("counts the apps updated", () => {
    expect([
      updateAllSummary([{ kind: "updated", name: "AutoMusic" }], 0),
      updateAllSummary(
        [
          { kind: "updated", name: "AutoMusic" },
          { kind: "updated", name: "AutoTube" },
        ],
        0
      ),
      updateAllSummary([], 0),
    ]).toStrictEqual([
      "1 app updated.",
      "2 apps updated.",
      "No app was updated.",
    ]);
  });

  it("names the apps skipped and why, and how many were left when the run was stopped", () => {
    expect(
      updateAllSummary(
        [
          { kind: "updated", name: "AutoMusic" },
          { hold: "permissions", kind: "skipped", name: "Flash Player" },
          { hold: "key", kind: "skipped", name: "Space Cadet" },
          { hold: "imported", kind: "skipped", name: "Cool App" },
        ],
        2
      )
    ).toBe(
      "1 app updated; Flash Player was skipped: it needs your OK for a new permission; Space Cadet was skipped: it needs your OK for a new publisher key; Cool App was skipped: it comes from a catalog you added, so its update needs your OK; 2 left as they were when Update all was stopped."
    );
    expect(updateAllSummary([{ kind: "updated", name: "AutoMusic" }], 1)).toBe(
      "1 app updated; 1 left as it was when Update all was stopped."
    );
  });

  it("says why each app that could not be updated was not, in its own sentence, and of a Start Menu entry that could not be added", () => {
    expect(
      updateAllSummary(
        [
          {
            kind: "updated",
            name: "AutoMusic",
            note: "AutoMusic is updated, but no Start Menu entry could be added.",
          },
          {
            kind: "failed",
            name: "AutoTube",
            text: "AutoTube could not be updated: the pack is empty.",
          },
        ],
        0
      )
    ).toBe(
      "1 app updated. AutoMusic is updated, but no Start Menu entry could be added. AutoTube could not be updated: the pack is empty."
    );
  });

  it("names the failure in the OS's own sentence", () => {
    expect([
      updateFailureText("AutoTube", new Error("the pack is empty")),
      updateFailureText(
        "AutoTube",
        Object.assign(new Error("Could not reach the Autonomi network"), {
          name: AUTONOMI_DOWNLOAD_ERROR_NAME,
          reason: "unreachable",
        })
      ),
      updateFailureText(
        "AutoTube",
        Object.assign(
          new Error("AutoTube is already installed from a different publisher"),
          { name: PUBLISHER_MISMATCH_ERROR_NAME }
        )
      ),
      updateFailureText(
        "AutoTube",
        Object.assign(new Error("The download was cancelled"), {
          name: "AbortError",
        })
      ),
    ]).toStrictEqual([
      "AutoTube could not be updated: the pack is empty.",
      "AutoTube: Could not reach the Autonomi network.",
      "AutoTube is already installed from a different publisher.",
      "AutoTube was not updated: the download was cancelled.",
    ]);
  });
});
