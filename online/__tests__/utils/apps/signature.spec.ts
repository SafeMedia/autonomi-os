/**
 * @jest-environment node
 */
import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
  sign,
  webcrypto,
} from "crypto";
import { isOfficialKey, OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import {
  base64UrlDecode,
  base64UrlEncode,
  canonicalJson,
  isPublisherKey,
  keyFingerprint,
  PACK_SIGNATURE_ERROR_NAME,
  type PackSignature,
  SIGNATURE_FILE_NAME,
  utf8Decode,
  utf8Encode,
  verifyPackSignature,
} from "utils/apps/signature";

type TestKey = { privateKey: KeyObject; publicKey: string };

const subtle = webcrypto.subtle as SubtleCrypto;

const makeKey = (): TestKey => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");

  return {
    privateKey,
    publicKey: publicKey.export({ format: "jwk" }).x as string,
  };
};

const KEY = makeKey();
const OTHER_KEY = makeKey();
const OWNER_KEY = "aoDkDQLvfpFBVvZZ8fsPUVUmmqwsviX6Qye147Y346M";
const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const E_ACUTE = String.fromCodePoint(0xe9);
const CJK = String.fromCodePoint(0x4e_2d, 0x65_87);
const EMOJI = String.fromCodePoint(0x1_f6_00);
const BYTE_ORDER_MARK = String.fromCodePoint(0xfe_ff);
const LONE_SURROGATE = String.fromCodePoint(0xd8_00);

const bytesOf = (text: string): Uint8Array => new Uint8Array(Buffer.from(text));

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const rawKey = (): Buffer => Buffer.from(KEY.publicKey, "base64url");

const packFiles = (): Map<string, Uint8Array> =>
  new Map([
    ["index.html", bytesOf("<!doctype html><p>hi</p>")],
    ["lib/app.js", bytesOf("console.info(1);")],
    ["manifest.json", bytesOf('{"id":"demo"}')],
    [`pictures/caf${E_ACUTE}.png`, new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
  ]);

const signatureFor = (
  files: Map<string, Uint8Array>,
  key: TestKey = KEY,
  edit: (contents: PackSignature) => unknown = (contents) => contents
): Uint8Array => {
  const signed = {
    files: Object.fromEntries(
      [...files].map(([path, bytes]) => [path, sha256(bytes)])
    ),
    manifest: sha256(files.get("manifest.json") ?? new Uint8Array(0)),
  };
  const contents: PackSignature = {
    algorithm: "ed25519",
    publicKey: key.publicKey,
    signature: sign(
      undefined,
      Buffer.from(canonicalJson(signed)),
      key.privateKey
    ).toString("base64url"),
    signed,
  };

  return bytesOf(JSON.stringify(edit(contents), undefined, 2));
};

const verify = (
  files: Map<string, Uint8Array>,
  signature: Uint8Array
): ReturnType<typeof verifyPackSignature> =>
  verifyPackSignature(files, signature, { subtle });

const refusal = (message: RegExp): Record<string, unknown> => ({
  message: expect.stringMatching(message) as string,
  name: PACK_SIGNATURE_ERROR_NAME,
});

describe("canonicalJson", () => {
  it("sorts keys at every depth and leaves no whitespace", () => {
    const value: unknown = JSON.parse(
      '{ "b": 1, "a": { "d": [3, { "z": true, "y": null }], "c": "x y" } }'
    );

    expect(canonicalJson(value)).toBe(
      '{"a":{"c":"x y","d":[3,{"y":null,"z":true}]},"b":1}'
    );
  });

  it("orders keys by UTF-16 code unit, whatever the insertion order", () => {
    const entries: [string, number][] = [
      ["a", 1],
      ["B", 2],
      ["_", 3],
      [E_ACUTE, 4],
    ];
    const first = canonicalJson(Object.fromEntries(entries));
    const second = canonicalJson(Object.fromEntries(entries.toReversed()));

    expect(first).toBe(`{"B":2,"_":3,"a":1,"${E_ACUTE}":4}`);
    expect(second).toBe(first);
  });

  it("escapes strings the way JSON.stringify does", () => {
    const text = 'quote " backslash \\ newline \n tab \t';

    expect(canonicalJson({ [text]: text })).toBe(
      `{${JSON.stringify(text)}:${JSON.stringify(text)}}`
    );
  });

  it.each([
    ["undefined", undefined],
    ["a function", () => 1],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["a Date", new Date(0)],
    ["a Map", new Map()],
    ["an undefined array item", [1, undefined, 2]],
    ["a bigint", 1n],
    ["an undefined property", { a: undefined }],
  ])("refuses %s", (_label, value) => {
    expect(() => canonicalJson(value)).toThrow(TypeError);
  });
});

describe("base64url", () => {
  it.each([0, 1, 2, 3, 4, 31, 32, 33, 64, 65])(
    "round-trips %p random bytes like Buffer does",
    (length) => {
      const bytes = new Uint8Array(randomBytes(length));
      const text = base64UrlEncode(bytes);

      expect(text).toBe(Buffer.from(bytes).toString("base64url"));
      expect(base64UrlDecode(text)).toStrictEqual(bytes);
    }
  );

  it.each([
    ["padding", "AAE="],
    ["the standard alphabet", "+/8"],
    ["whitespace", "AA E"],
    ["a length that cannot be base64", "AAAAA"],
    ["non-zero unused bits", "AB"],
    ["a character outside the alphabet", "AA.A"],
  ])("refuses %s", (_label, text) => {
    expect(() => base64UrlDecode(text)).toThrow(TypeError);
  });
});

describe("utf8 codec", () => {
  it.each([
    ["plain ascii", "index.html"],
    ["Latin-1", `caf${E_ACUTE}`],
    ["CJK", CJK],
    ["an astral character", EMOJI],
  ])("encodes and decodes %s as Buffer does", (_label, text) => {
    expect(Buffer.from(utf8Encode(text))).toStrictEqual(Buffer.from(text));
    expect(utf8Decode(Buffer.from(text))).toBe(text);
  });

  it("encodes a lone surrogate as U+FFFD, as TextEncoder does", () => {
    expect([...utf8Encode(`a${LONE_SURROGATE}b`)]).toStrictEqual([
      0x61, 0xef, 0xbf, 0xbd, 0x62,
    ]);
  });

  it("keeps a byte order mark as text", () => {
    expect(utf8Decode(new Uint8Array([0xef, 0xbb, 0xbf, 0x7b]))).toBe(
      `${BYTE_ORDER_MARK}{`
    );
  });

  it.each([
    ["an overlong form", [0xc0, 0x80]],
    ["an encoded surrogate", [0xed, 0xa0, 0x80]],
    ["a truncated sequence", [0xe4, 0xb8]],
    ["an invalid lead byte", [0xff]],
    ["a stray continuation byte", [0x80]],
    ["a code point past U+10FFFF", [0xf4, 0x90, 0x80, 0x80]],
  ])("refuses %s", (_label, bytes) => {
    expect(() => utf8Decode(new Uint8Array(bytes))).toThrow(TypeError);
  });
});

describe("publisher keys", () => {
  it("accepts the canonical base64url of 32 bytes only", () => {
    expect(isPublisherKey(KEY.publicKey)).toBe(true);
    expect(isPublisherKey(`${KEY.publicKey}=`)).toBe(false);
    expect(isPublisherKey(KEY.publicKey.slice(1))).toBe(false);
    expect(isPublisherKey(Buffer.alloc(33).toString("base64url"))).toBe(false);
    expect(isPublisherKey(32)).toBe(false);
  });

  it("refuses a key whose last character sets unused bits", () => {
    const last = BASE64URL.indexOf(KEY.publicKey.slice(-1));
    // eslint-disable-next-line no-bitwise
    const flipped = BASE64URL[last ^ 1];

    expect(isPublisherKey(`${KEY.publicKey.slice(0, -1)}${flipped}`)).toBe(
      false
    );
    expect(
      Buffer.from(`${KEY.publicKey.slice(0, -1)}${flipped}`, "base64url")
    ).toStrictEqual(rawKey());
  });

  it("fingerprints a key as the first 16 hex digits of its SHA-256 in four groups", () => {
    const hex = sha256(rawKey()).slice(0, 16);

    expect(keyFingerprint(KEY.publicKey)).toBe(
      `${hex.slice(0, 4)} ${hex.slice(4, 8)} ${hex.slice(8, 12)} ${hex.slice(12)}`
    );
    expect(keyFingerprint(new Uint8Array(rawKey()))).toBe(
      keyFingerprint(KEY.publicKey)
    );
    expect(keyFingerprint(OTHER_KEY.publicKey)).not.toBe(
      keyFingerprint(KEY.publicKey)
    );
  });

  it("refuses to fingerprint anything but a 32-byte key", () => {
    expect(() => keyFingerprint("AAAA")).toThrow(TypeError);
    expect(() => keyFingerprint(new Uint8Array(31))).toThrow(TypeError);
  });

  it("labels only listed, well-formed keys official", () => {
    expect(OFFICIAL_PACK_KEYS.every((key) => isPublisherKey(key))).toBe(true);
    expect(isOfficialKey(KEY.publicKey, [KEY.publicKey])).toBe(true);
    expect(isOfficialKey(OTHER_KEY.publicKey, [KEY.publicKey])).toBe(false);
    expect(isOfficialKey("not a key", ["not a key"])).toBe(false);
    expect(isOfficialKey(undefined)).toBe(false);
  });

  it("lists the owner's key of 2026-11-10 alone, fingerprint 2e7a ad87 8860 aed1", () => {
    expect(OFFICIAL_PACK_KEYS).toStrictEqual([OWNER_KEY]);
    expect(isPublisherKey(OWNER_KEY)).toBe(true);
    expect(keyFingerprint(OWNER_KEY)).toBe("2e7a ad87 8860 aed1");
  });

  it("labels the owner's key official, and another well-formed key not", () => {
    expect(isOfficialKey(OWNER_KEY)).toBe(true);
    expect(isPublisherKey(KEY.publicKey)).toBe(true);
    expect(isOfficialKey(KEY.publicKey)).toBe(false);
  });
});

describe("verifyPackSignature", () => {
  it("accepts a signed pack and names its publisher", async () => {
    const files = packFiles();

    await expect(verify(files, signatureFor(files))).resolves.toStrictEqual({
      fingerprint: keyFingerprint(KEY.publicKey),
      publicKey: KEY.publicKey,
    });
  });

  it("skips signature.json in the file map and uses the page's Web Crypto by default", async () => {
    const files = packFiles();
    const signature = signatureFor(files);

    files.set(SIGNATURE_FILE_NAME, signature);

    await expect(verifyPackSignature(files, signature)).resolves.toMatchObject({
      publicKey: KEY.publicKey,
    });
  });

  it("refuses a pack with one byte changed", async () => {
    const files = packFiles();
    const signature = signatureFor(files);
    const script = files.get("lib/app.js") ?? new Uint8Array(1);

    script[0] += 1;

    await expect(verify(files, signature)).rejects.toMatchObject(
      refusal(/"lib\/app\.js" was changed after the pack was signed/)
    );
  });

  it("refuses a file the signature does not cover", async () => {
    const files = packFiles();
    const signature = signatureFor(files);

    files.set("extra.js", bytesOf("alert(1)"));

    await expect(verify(files, signature)).rejects.toMatchObject(
      refusal(/"extra\.js" is not covered by the pack's signature/)
    );
  });

  it("refuses a pack with a signed file missing", async () => {
    const files = packFiles();
    const signature = signatureFor(files);

    files.delete("index.html");

    await expect(verify(files, signature)).rejects.toMatchObject(
      refusal(/"index\.html" is signed but missing from the pack/)
    );
  });

  it("refuses a signature made with another key", async () => {
    const files = packFiles();
    const signature = signatureFor(files, OTHER_KEY, (contents) => ({
      ...contents,
      publicKey: KEY.publicKey,
    }));

    await expect(verify(files, signature)).rejects.toMatchObject(
      refusal(/signature does not verify/)
    );
  });

  it("refuses hashes changed after signing", async () => {
    const files = packFiles();

    files.set("index.html", bytesOf("<script>steal()</script>"));

    const signature = signatureFor(packFiles(), KEY, (contents) => ({
      ...contents,
      signed: {
        ...contents.signed,
        files: {
          ...contents.signed.files,
          "index.html": sha256(bytesOf("<script>steal()</script>")),
        },
      },
    }));

    await expect(verify(files, signature)).rejects.toMatchObject(
      refusal(/signature does not verify/)
    );
  });

  it("refuses a signed manifest hash that is not the manifest's", async () => {
    const files = packFiles();
    const signed = {
      files: Object.fromEntries(
        [...files].map(([path, bytes]) => [path, sha256(bytes)])
      ),
      manifest: "0".repeat(64),
    };
    const signature = bytesOf(
      JSON.stringify({
        algorithm: "ed25519",
        publicKey: KEY.publicKey,
        signature: sign(
          undefined,
          Buffer.from(canonicalJson(signed)),
          KEY.privateKey
        ).toString("base64url"),
        signed,
      })
    );

    await expect(verify(files, signature)).rejects.toMatchObject(
      refusal(/manifest\.json does not match the pack's signature/)
    );
  });

  it.each([
    ["is not JSON", () => bytesOf("{ not json")],
    [
      "starts with a byte order mark",
      (files: Map<string, Uint8Array>) =>
        new Uint8Array([0xef, 0xbb, 0xbf, ...signatureFor(files)]),
    ],
    ["is not UTF-8", () => new Uint8Array([0x7b, 0xff, 0x7d])],
  ])("refuses a signature file that %s", async (_label, make) => {
    const files = packFiles();

    await expect(verify(files, make(files))).rejects.toMatchObject(
      refusal(/signature\.json is not valid JSON/)
    );
  });

  it.each([
    [
      "an extra field",
      (c: PackSignature) => ({ ...c, comment: "hi" }),
      /must hold exactly/,
    ],
    [
      "a missing field",
      ({ signature: _s, ...rest }: PackSignature) => rest,
      /must hold exactly/,
    ],
    [
      "another algorithm",
      (c: PackSignature) => ({ ...c, algorithm: "rsa" }),
      /algorithm must be "ed25519"/,
    ],
    [
      "a padded key",
      (c: PackSignature) => ({ ...c, publicKey: `${c.publicKey}=` }),
      /publicKey must be 32 bytes/,
    ],
    [
      "a short signature",
      (c: PackSignature) => ({ ...c, signature: c.signature.slice(0, 84) }),
      /signature must be 64 bytes/,
    ],
    [
      "a key that is not text",
      (c: PackSignature) => ({ ...c, publicKey: 7 }),
      /publicKey must be 32 bytes/,
    ],
    [
      "an extra signed field",
      (c: PackSignature) => ({ ...c, signed: { ...c.signed, size: 1 } }),
      /signed must hold exactly/,
    ],
    [
      "files that are a list",
      (c: PackSignature) => ({ ...c, signed: { ...c.signed, files: [] } }),
      /signed must hold exactly/,
    ],
    [
      "an upper-case manifest hash",
      (c: PackSignature) => ({
        ...c,
        signed: { ...c.signed, manifest: c.signed.manifest.toUpperCase() },
      }),
      /signed\.manifest must be/,
    ],
    [
      "a path out of the pack",
      (c: PackSignature) => ({
        ...c,
        signed: {
          ...c.signed,
          files: { ...c.signed.files, "../x.js": "0".repeat(64) },
        },
      }),
      /lists "\.\.\/x\.js", which is not a pack file/,
    ],
    [
      "itself as a signed file",
      (c: PackSignature) => ({
        ...c,
        signed: {
          ...c.signed,
          files: { ...c.signed.files, [SIGNATURE_FILE_NAME]: "0".repeat(64) },
        },
      }),
      /lists "signature\.json"/,
    ],
    [
      "a short file hash",
      (c: PackSignature) => ({
        ...c,
        signed: {
          ...c.signed,
          files: { ...c.signed.files, "index.html": "abc" },
        },
      }),
      /hash of "index\.html" is not a SHA-256/,
    ],
  ])("refuses a signature file with %s", async (_label, edit, message) => {
    const files = packFiles();

    await expect(
      verify(
        files,
        signatureFor(files, KEY, edit as (c: PackSignature) => unknown)
      )
    ).rejects.toMatchObject(refusal(message));
  });

  it("refuses a __proto__ path written into the JSON", async () => {
    const files = packFiles();
    const text = Buffer.from(signatureFor(files))
      .toString()
      .replace('"index.html"', '"__proto__"');

    await expect(verify(files, bytesOf(text))).rejects.toMatchObject(
      refusal(/lists "__proto__", which is not a pack file/)
    );
  });

  it("refuses a pack without a signature file", async () => {
    await expect(
      verify(packFiles(), undefined as unknown as Uint8Array)
    ).rejects.toMatchObject(refusal(/the pack is not signed/));
  });

  it("fails closed on a page without Web Crypto (not HTTPS or localhost)", async () => {
    const files = packFiles();
    const original = globalThis.crypto;

    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: {},
    });

    try {
      await expect(
        verifyPackSignature(files, signatureFor(files))
      ).rejects.toMatchObject(refusal(/HTTPS or from localhost/));
    } finally {
      Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: original,
      });
    }
  });

  it("fails closed in a browser without Ed25519", async () => {
    const files = packFiles();
    const noEd25519 = {
      ...subtle,
      importKey: () =>
        Promise.reject(
          new DOMException("Unrecognized name", "NotSupportedError")
        ),
    } as unknown as SubtleCrypto;

    await expect(
      verifyPackSignature(files, signatureFor(files), { subtle: noEd25519 })
    ).rejects.toMatchObject(refusal(/cannot check Ed25519 signatures/));
  });
});
