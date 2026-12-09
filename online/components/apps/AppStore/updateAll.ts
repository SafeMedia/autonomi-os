import {
  displayText,
  failureNotice,
  isUnpublished,
  type StoreApp,
} from "components/apps/AppStore/functions";
import { type AutonomiProgress } from "utils/apps/autonomiSource";
import { newPermissions } from "utils/apps/manifest";
import { getFormattedSize } from "utils/functions";


export type UpdateHold = "imported" | "key" | "permissions";

export type UpdateStep = { app: StoreApp; hold?: UpdateHold };

export type UpdateOutcome =
  | { hold: UpdateHold; kind: "skipped"; name: string }
  | { kind: "failed"; name: string; text: string }
  | { kind: "updated"; name: string; note?: string };

export type UpdateAllProgress = {
  cancelling: boolean;
  current: { hold?: UpdateHold; name: string };
  done: number;
  total: number;
};

const WAITING: Record<UpdateHold, string> = {
  imported: "it comes from a catalog you added",
  key: "its update is signed with a new key",
  permissions: "it asks for a new permission",
};

const SKIPPED: Record<UpdateHold, string> = {
  imported: "it comes from a catalog you added, so its update needs your OK",
  key: "it needs your OK for a new publisher key",
  permissions: "it needs your OK for a new permission",
};

const amountText = (loaded: number, total: number): string => {
  const part = getFormattedSize(loaded);
  const whole = getFormattedSize(total);
  const unit = whole.slice(whole.lastIndexOf(" "));

  return `${part.endsWith(unit) ? part.slice(0, -unit.length) : part} of ${whole}`;
};

const appsCount = (count: number): string =>
  `${count} ${count === 1 ? "app" : "apps"}`;

const shownName = (name: string): string => displayText(name) || "The app";

const asSentence = (text: string): string =>
  /[.!?]$/.test(text) ? text : `${text}.`;

export const updateAllLabel = (count: number): string =>
  `Update all (${count})`;

export const updateHold = ({
  catalog: entry,
  installed: current,
}: Pick<StoreApp, "catalog" | "installed">): undefined | UpdateHold => {
  if (!entry || !current) return undefined;
  if (entry.imported) return "imported";
  if (newPermissions(current.manifest, entry.manifest).length > 0) {
    return "permissions";
  }

  return entry.publicKey === current.publisherKey ? undefined : "key";
};

export const updateAllQueue = (apps: readonly StoreApp[]): UpdateStep[] => {
  const steps = apps
    .filter(
      ({ catalog, installed, state }) =>
        state === "update" &&
        catalog !== undefined &&
        installed !== undefined &&
        !isUnpublished(catalog)
    )
    .map((app): UpdateStep => {
      const hold = updateHold(app);

      return hold === undefined ? { app } : { app, hold };
    });

  return [
    ...steps.filter(({ hold }) => hold === undefined),
    ...steps.filter(({ hold }) => hold !== undefined),
  ];
};

export const updateAllText = (
  { cancelling, current, done, total }: UpdateAllProgress,
  download?: AutonomiProgress
): string => {
  const at = `Updating ${done + 1} of ${total}: ${displayText(current.name) || "the app"}`;

  if (current.hold) {
    return `${at}. Waiting for your OK on its install screen: ${WAITING[current.hold]}.`;
  }

  let doing = `${at}…`;

  if (download?.phase === "connecting") {
    doing = `${at}, connecting to the Autonomi network…`;
  } else if (download?.phase === "locating") {
    doing = `${at}, finding it on the Autonomi network…`;
  } else if (download?.phase === "downloading") {
    doing = `${at}, downloading ${amountText(download.loaded, download.total)}…`;
  }

  return cancelling ? `${doing} Stopping after it.` : doing;
};

export const updateAllValue = (
  { done }: UpdateAllProgress,
  download?: AutonomiProgress
): number =>
  done +
  (download?.phase === "downloading" && download.total > 0
    ? Math.min(1, download.loaded / download.total)
    : 0);

export const updateFailureText = (name: string, error: unknown): string => {
  const shown = shownName(name);

  if (error instanceof Error && error.name === "AbortError") {
    return `${shown} was not updated: the download was cancelled.`;
  }

  const sentence = failureNotice(`${shown} could not be updated`, error);

  return sentence.startsWith(shown)
    ? asSentence(sentence)
    : `${shown}: ${sentence}`;
};

export const updateAllSummary = (
  outcomes: readonly UpdateOutcome[],
  left: number
): string => {
  const updated = outcomes.filter(
    (outcome): outcome is Extract<UpdateOutcome, { kind: "updated" }> =>
      outcome.kind === "updated"
  );
  const first = [
    updated.length === 0
      ? "No app was updated"
      : `${appsCount(updated.length)} updated`,
    ...outcomes.flatMap((outcome) =>
      outcome.kind === "skipped"
        ? [`${shownName(outcome.name)} was skipped: ${SKIPPED[outcome.hold]}`]
        : []
    ),
    ...(left > 0
      ? [
          `${left} left as ${left === 1 ? "it was" : "they were"} when Update all was stopped`,
        ]
      : []),
  ].join("; ");

  return [
    `${first}.`,
    ...updated.flatMap(({ note }) => (note === undefined ? [] : [note])),
    ...outcomes.flatMap((outcome) =>
      outcome.kind === "failed" ? [outcome.text] : []
    ),
  ].join(" ");
};
