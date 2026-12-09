/**
 * @jest-environment node
 */
import { readFileSync } from "fs";
import { join } from "path";
import { loadGraphModel } from "@tensorflow/tfjs-converter";
import * as tf from "@tensorflow/tfjs-core";
import {
  isText,
  labelOf,
  TEXT_MODEL_FOLDER,
  textFeatures,
  type TextModel,
  type TextModelConfig,
  textTypeWith,
} from "utils/textType";


const folder = join(process.cwd(), "public", TEXT_MODEL_FOLDER);
const config = JSON.parse(
  readFileSync(join(folder, "config.min.json"), "utf8")
) as TextModelConfig;

const bytesOf = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text, "utf8"));

let model: TextModel;

const PYTHON = `import os
import sys


def main(argv: list[str]) -> int:
    """Print each file's size."""
    for name in argv[1:]:
        print(f"{name}: {os.path.getsize(name)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
`;

const MARKDOWN = `# Animals of the savanna

The **savanna** is home to many animals:

- Lions, which hunt in prides
- Elephants, the largest land animals
- Giraffes, the tallest

## Where to see them

See [the reserve's page](https://example.org/reserve) for the opening hours.
`;

const JSON_TEXT = JSON.stringify(
  {
    animals: [
      { legs: 4, name: "lion", weightKg: 190 },
      { legs: 4, name: "elephant", weightKg: 6000 },
      { legs: 2, name: "ostrich", weightKg: 104 },
    ],
    updated: "2026-11-12",
  },
  undefined,
  2
);

const CSV = `name,legs,weight_kg,habitat
lion,4,190,savanna
elephant,4,6000,savanna
penguin,2,23,antarctic
octopus,8,15,ocean
eagle,2,6,mountains
`;

const HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Animals</title>
  </head>
  <body>
    <h1>Animals</h1>
    <p>A list of animals and where they live.</p>
  </body>
</html>
`;

describe("the kind of a text, by the model the OS ships", () => {
  beforeAll(async () => {
    await import("@tensorflow/tfjs-backend-cpu");
    await tf.setBackend("cpu");

    const manifest = JSON.parse(
      readFileSync(join(folder, "model.json"), "utf8")
    ) as {
      modelTopology: object;
      weightsManifest: {
        paths: string[];
        weights: tf.io.WeightsManifestEntry[];
      }[];
    };
    const [{ paths, weights }] = manifest.weightsManifest;
    const data = readFileSync(join(folder, paths[0]));
    const graph = await loadGraphModel(
      tf.io.fromMemory({
        modelTopology: manifest.modelTopology,
        weightData: data.buffer.slice(
          data.byteOffset,
          data.byteOffset + data.byteLength
        ),
        weightSpecs: weights,
      })
    );

    model = async (features) => {
      const input = tf.tensor2d(features, [1, features.length], "int32");
      const output = (await graph.executeAsync(input)) as tf.Tensor;
      const scores = (await output.data()) as Float32Array;

      input.dispose();
      output.dispose();

      return scores;
    };
  });

  it.each([
    ["Python", PYTHON, ".py"],
    ["Markdown", MARKDOWN, ".md"],
    ["JSON", JSON_TEXT, ".json"],
    ["CSV", CSV, ".csv"],
    ["HTML", HTML, ".html"],
  ])("takes %s for what it is", async (_label, text, ext) => {
    expect((await textTypeWith(bytesOf(text), model, config))?.ext).toBe(ext);
  });

  it("takes a few words for plain text, as they are too few for the model", async () => {
    await expect(
      textTypeWith(bytesOf("hi"), model, config)
    ).resolves.toMatchObject({
      ext: ".txt",
      mime: "text/plain",
    });
  });

  it("takes a file of mostly whitespace for plain text, as what is left once it is stripped is too little for the model", async () => {
    const asked = jest.fn(model);

    await expect(
      textTypeWith(bytesOf("\n\n\n\n\n\n\nab\n"), asked, config)
    ).resolves.toMatchObject({ ext: ".txt", mime: "text/plain" });
    expect(asked).not.toHaveBeenCalled();
  });

  it("says nothing of bytes that are not text", async () => {
    await expect(
      textTypeWith(Uint8Array.from([0x89, 0x50, 0, 1, 2]), model, config)
    ).resolves.toBeUndefined();
  });
});

describe("the steps around the text model", () => {
  it("gives the model the first bytes and the last, whitespace stripped from the outer ends, padded", () => {
    const small = { ...config, beg_size: 4, block_size: 8, end_size: 4 };
    const pad = config.padding_token;

    expect([...textFeatures(bytesOf("  ab\n"), small)]).toStrictEqual([
      97,
      98,
      10,
      pad,
      32,
      32,
      97,
      98,
    ]);
  });

  it("takes the label of the highest score, mapped as the config maps it", () => {
    const scores = config.target_labels_space.map((label) =>
      label === "randomtxt" ? 0.99 : 0
    );

    expect(labelOf(scores, config)).toBe("txt");
  });

  it("takes plain text when the highest score is under its label's threshold", () => {
    const scores = config.target_labels_space.map((label) =>
      label === "markdown" ? 0.7 : 0
    );

    expect(config.thresholds.markdown).toBe(0.75);
    expect(labelOf(scores, config)).toBe("txt");
  });

  it("tells text from other bytes as the signatures do: UTF-8, no NUL", () => {
    expect(isText(bytesOf("plain words"))).toBe(true);
    expect(isText(Uint8Array.from([0x61, 0, 0x62]))).toBe(false);
    expect(isText(Uint8Array.from([0xff, 0xfe, 0x61]))).toBe(false);
  });
});
