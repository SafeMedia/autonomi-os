/**
 * @jest-environment node
 */
import { strToU8, zipSync } from "fflate";
import { readZipFiles } from "utils/zipFunctions";


const bytesOf = (length: number, fill: number): Uint8Array =>
  new Uint8Array(length).fill(fill);

describe("the files of a zip held in memory", () => {
  it("are read by name, a stored file as a view on the zip's own bytes", async () => {
    const zip = zipSync({
      "lib/model.wasm": [bytesOf(300, 2), { level: 0 }],
      "params_shard_0.bin": [bytesOf(4096, 7), { level: 0 }],
    });
    const files = await readZipFiles(zip);
    const shard = files.get("params_shard_0.bin");

    expect([...files.keys()]).toStrictEqual([
      "lib/model.wasm",
      "params_shard_0.bin",
    ]);
    expect(shard).toStrictEqual(bytesOf(4096, 7));
    expect(shard?.buffer).toBe(zip.buffer);
  });

  it("inflate a deflated file, and leave folders out", async () => {
    const text = "tokenizer ".repeat(500);
    const zip = zipSync({
      lib: {},
      "tokenizer.json": [strToU8(text), { level: 9 }],
    });
    const files = await readZipFiles(zip);

    expect([...files.keys()]).toStrictEqual(["tokenizer.json"]);
    expect(new TextDecoder().decode(files.get("tokenizer.json"))).toBe(text);
  });

  it("are refused when the zip cannot be read", async () => {
    const zip = zipSync({ "a.bin": [bytesOf(100, 1), { level: 0 }] });

    await expect(readZipFiles(zip.subarray(0, 60))).rejects.toThrow(
      expect.any(Error) as Error
    );
  });
});
