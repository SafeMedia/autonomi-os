import { withBasePath } from "utils/basePath";


export const TEXT_MODEL_FOLDER = "/System/magika/standard_v3_3";

export type TextModelConfig = {
  beg_size: number;
  block_size: number;
  end_size: number;
  medium_confidence_threshold: number;
  min_file_size_for_dl: number;
  overwrite_map: Record<string, string>;
  padding_token: number;
  target_labels_space: string[];
  thresholds: Record<string, number>;
};

export type TextModel = (features: Int32Array) => Promise<Float32Array>;

export type TextType = { ext: string; label: string; mime: string };

const PLAIN = "text/plain";

const TEXT_TYPES: Readonly<Record<string, [ext: string, mime?: string]>> = {
  asm: [".asm"],
  batch: [".bat"],
  bib: [".bib"],
  c: [".c", "text/x-c"],
  clojure: [".clj"],
  cmake: [".cmake"],
  coffeescript: [".coffee"],
  cpp: [".cpp", "text/x-c++"],
  cs: [".cs"],
  css: [".css", "text/css"],
  csv: [".csv", "text/csv"],
  dart: [".dart"],
  diff: [".diff", "text/x-diff"],
  dockerfile: [".dockerfile"],
  elixir: [".ex"],
  eml: [".eml", "message/rfc822"],
  erlang: [".erl"],
  go: [".go"],
  groovy: [".groovy"],
  haskell: [".hs"],
  html: [".html", "text/html"],
  ics: [".ics", "text/calendar"],
  ini: [".ini"],
  ipynb: [".ipynb", "application/x-ipynb+json"],
  java: [".java"],
  javascript: [".js", "text/javascript"],
  json: [".json", "application/json"],
  jsonl: [".jsonl", "application/jsonl"],
  julia: [".jl"],
  kotlin: [".kt"],
  latex: [".tex", "application/x-tex"],
  lisp: [".lisp"],
  lua: [".lua"],
  m3u: [".m3u", "audio/x-mpegurl"],
  makefile: [".mk"],
  markdown: [".md", "text/markdown"],
  matlab: [".m"],
  objectivec: [".m"],
  ocaml: [".ml"],
  pascal: [".pas"],
  pem: [".pem", "application/x-pem-file"],
  perl: [".pl"],
  php: [".php"],
  po: [".po"],
  powershell: [".ps1"],
  prolog: [".pro"],
  proto: [".proto"],
  python: [".py", "text/x-python"],
  r: [".r"],
  rst: [".rst"],
  rtf: [".rtf", "application/rtf"],
  ruby: [".rb"],
  rust: [".rs"],
  scala: [".scala"],
  scss: [".scss"],
  shell: [".sh", "application/x-sh"],
  solidity: [".sol"],
  sql: [".sql", "application/sql"],
  srt: [".srt", "application/x-subrip"],
  svg: [".svg", "image/svg+xml"],
  swift: [".swift"],
  tcl: [".tcl"],
  toml: [".toml", "application/toml"],
  tsv: [".tsv", "text/tab-separated-values"],
  txt: [".txt", PLAIN],
  typescript: [".ts"],
  vba: [".vba"],
  verilog: [".v"],
  vhdl: [".vhd"],
  vtt: [".vtt", "text/vtt"],
  vue: [".vue"],
  xml: [".xml", "application/xml"],
  yaml: [".yaml", "application/yaml"],
  zig: [".zig"],
};

const WHITESPACE = new Set([..." \t\n\r\v\f"].map((c) => c.codePointAt(0)));

const TEXT_CHECK_BYTES = 4100;

export const isText = (bytes: Uint8Array): boolean => {
  const head = bytes.subarray(0, TEXT_CHECK_BYTES);

  if (head.length === 0 || head.includes(0)) return false;

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });

    return true;
  } catch {
    return false;
  }
};

export const textFeatures = (
  bytes: Uint8Array,
  config: TextModelConfig
): Int32Array => {
  const { beg_size, block_size, end_size, padding_token } = config;
  const features = new Int32Array(beg_size + end_size).fill(padding_token);
  const first = bytes.subarray(0, Math.min(block_size, bytes.length));
  let start = 0;

  while (start < first.length && WHITESPACE.has(first[start])) start += 1;

  features.set(first.subarray(start, start + beg_size), 0);

  const last = bytes.subarray(Math.max(0, bytes.length - block_size));
  let end = last.length;

  while (end > 0 && WHITESPACE.has(last[end - 1])) end -= 1;

  const tail = last.subarray(Math.max(0, end - end_size), end);

  features.set(tail, beg_size + end_size - tail.length);

  return features;
};

export const labelOf = (
  scores: ArrayLike<number>,
  config: TextModelConfig
): string => {
  let best = 0;

  for (let index = 1; index < scores.length; index += 1) {
    if (scores[index] > scores[best]) best = index;
  }

  const label = config.target_labels_space[best] ?? "txt";
  const threshold =
    config.thresholds[label] ?? config.medium_confidence_threshold;

  return scores[best] < threshold
    ? "txt"
    : (config.overwrite_map[label] ?? label);
};

const typeOfLabel = (label: string): TextType => {
  const [ext, mime = PLAIN] = TEXT_TYPES[label] ?? TEXT_TYPES.txt;

  return { ext, label, mime };
};

export const textTypeWith = async (
  bytes: Uint8Array,
  model: TextModel,
  config: TextModelConfig
): Promise<TextType | undefined> => {
  if (!isText(bytes)) return undefined;
  if (bytes.length < config.min_file_size_for_dl) return typeOfLabel("txt");

  const features = textFeatures(bytes, config);

  if (features[config.min_file_size_for_dl - 1] === config.padding_token) {
    return typeOfLabel("txt");
  }

  return typeOfLabel(labelOf(await model(features), config));
};

type LoadedModel = { config: TextModelConfig; model: TextModel };

let loading: Promise<LoadedModel> | undefined;

const loadTextModel = (): Promise<LoadedModel> => {
  loading ??= (async () => {
    const [tf, { loadGraphModel }] = await Promise.all([
      import("@tensorflow/tfjs-core"),
      import("@tensorflow/tfjs-converter"),
      import("@tensorflow/tfjs-backend-webgl"),
      import("@tensorflow/tfjs-backend-cpu"),
    ]);

    await tf.ready();

    const [graph, config] = await Promise.all([
      loadGraphModel(withBasePath(`${TEXT_MODEL_FOLDER}/model.json`)),
      fetch(withBasePath(`${TEXT_MODEL_FOLDER}/config.min.json`)).then(
        (response) => response.json() as Promise<TextModelConfig>
      ),
    ]);
    const model: TextModel = async (features) => {
      const input = tf.tensor2d(features, [1, features.length], "int32");

      try {
        const output = (await graph.executeAsync(input)) as InstanceType<
          typeof tf.Tensor
        >;
        const scores = (await output.data()) as Float32Array;

        output.dispose();

        return scores;
      } finally {
        input.dispose();
      }
    };

    return { config, model };
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });

  return loading;
};

export const textTypeOf = async (
  bytes: Uint8Array
): Promise<TextType | undefined> => {
  if (!isText(bytes)) return undefined;

  try {
    const { config, model } = await loadTextModel();

    return await textTypeWith(bytes, model, config);
  } catch (error) {
    console.error("The text model could not say what this text is", error);

    return undefined;
  }
};
