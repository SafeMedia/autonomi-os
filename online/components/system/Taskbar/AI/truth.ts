
export const RUNS_HERE_TEXT = "Runs on this device";
export const NO_MODEL_TEXT = "no model installed";
export const BUILT_IN_AI_TEXT = "browser's built-in AI";
export const FILES_NOT_READ_TEXT = "files not read";
export const DOCS_OFF_TEXT = "docs off";

export type TruthModel =
  | { kind: "builtIn" }
  | { kind: "installing"; name: string; percent: number }
  | { kind: "model"; name: string }
  | { kind: "none" };

export type TruthFacts = {
  docs?: false | string;
  files?: number;
  model: TruthModel;
};

const modelText = (model: TruthModel): string => {
  switch (model.kind) {
    case "model":
      return model.name;
    case "installing":
      return `installing ${model.name}, ${model.percent}%`;
    case "builtIn":
      return BUILT_IN_AI_TEXT;
    default:
      return NO_MODEL_TEXT;
  }
};

export const truthParts = ({ docs, files, model }: TruthFacts): string[] => [
  `${RUNS_HERE_TEXT} · ${modelText(model)}`,
  [
    files === undefined
      ? FILES_NOT_READ_TEXT
      : `${files.toLocaleString("en-US")} ${files === 1 ? "file" : "files"} indexed`,
    ...(docs === false
      ? [DOCS_OFF_TEXT]
      : docs === undefined
        ? []
        : [`docs of ${docs}`]),
  ].join(" · "),
];

export const truthLine = (facts: TruthFacts): string =>
  truthParts(facts).join(" · ");
