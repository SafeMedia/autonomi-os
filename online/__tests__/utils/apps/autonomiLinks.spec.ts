import {
  CHUNK_RECORD_LENGTH,
  decodeManifest,
  encodeManifest,
  singleFileManifest,
} from "utils/apps/antManifest";
import {
  autonomiAddressOf,
  autonomiLink,
  isAutonomiScheme,
  isManifestLink,
  MANIFEST_LINK_PREFIX,
  manifestBytesOf,
  manifestLinkOf,
} from "utils/apps/autonomiLinks";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";

describe("links to the Autonomi network", () => {
  it.each([
    ["autonomi://", `autonomi://${ADDRESS}`],
    ["ant://", `ant://${ADDRESS}`],
    ["a scheme in capitals", `AUTONOMI://${ADDRESS}`],
    ["a slash after the address", `ant://${ADDRESS}/`],
    ["the address alone", ADDRESS],
    ["0x and capitals", `0x${ADDRESS.toUpperCase()}`],
    ["spaces around", `  autonomi://${ADDRESS}\n`],
    ["0x in a link", `autonomi://0x${ADDRESS}`],
  ])("reads the address from %s", (_label, text) => {
    expect(autonomiAddressOf(text)).toBe(ADDRESS);
  });

  it.each([
    ["a short address", `autonomi://${ADDRESS.slice(1)}`],
    ["a path after the address", `autonomi://${ADDRESS}/index.md`],
    ["a query", `ant://${ADDRESS}?x=1`],
    ["a fragment", `autonomi://${ADDRESS}#top`],
    ["another scheme", `https://${ADDRESS}`],
    ["a path", `/${ADDRESS}`],
    ["text that is not hex", "z".repeat(64)],
    ["no scheme separator", `autonomi:${ADDRESS}`],
    ["an empty link", "autonomi://"],
    ["something not text", 64],
  ])("finds none in %s", (_label, text) => {
    expect(autonomiAddressOf(text)).toBeUndefined();
  });

  it.each([
    [`autonomi://${ADDRESS}`, true],
    [`ANT://${ADDRESS}/README.md`, true],
    ["  autonomi:foo", true],
    ["ant:", true],
    [ADDRESS, false],
    ["https://example.com/ant:", false],
    ["antelope.md", false],
  ])("takes %j for a link of the network's schemes: %s", (link, scheme) => {
    expect(isAutonomiScheme(link)).toBe(scheme);
  });

  it("writes the OS's own link", () => {
    expect(autonomiLink(ADDRESS)).toBe(`autonomi://${ADDRESS}`);
    expect(autonomiAddressOf(autonomiLink(ADDRESS))).toBe(ADDRESS);
  });
});

describe("manifest links", () => {
  const PUBLIC_ANT = encodeManifest(
    singleFileManifest("photo.jpg", 1234, ADDRESS)
  );
  const PRIVATE_ANT = encodeManifest({
    entries: [
      {
        path: "notes.txt",
        size: 99,
        source: {
          chunks: new Uint8Array(3 * CHUNK_RECORD_LENGTH).fill(7),
          kind: "embedded",
        },
      },
    ],
  });
  const FOUR_BYTES = new Uint8Array([1, 2, 3, 4]);
  const ALPHABET =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

  it("writes an Autonomi file's bytes as the CLI does: ant://manifest/ and the bytes in unpadded base64url", () => {
    const link = manifestLinkOf(PRIVATE_ANT);

    expect(MANIFEST_LINK_PREFIX).toBe("ant://manifest/");
    expect(link).toBe(
      `ant://manifest/${Buffer.from(PRIVATE_ANT).toString("base64url")}`
    );
    expect(link.slice(MANIFEST_LINK_PREFIX.length)).toMatch(/^[\w-]+$/);
  });

  it.each([
    ["a public file", PUBLIC_ANT],
    ["a private file, its DataMap in it", PRIVATE_ANT],
  ])(
    "reads back the bytes of %s, which decode as they were",
    (_label, bytes) => {
      const read = manifestBytesOf(manifestLinkOf(bytes));

      expect(read).toStrictEqual(new Uint8Array(bytes));
      expect(decodeManifest(read as Uint8Array)).toStrictEqual(
        decodeManifest(bytes)
      );
    }
  );

  it.each([
    ["spaces around", (link: string) => `  ${link}\n`],
    [
      "the scheme and manifest in capitals",
      (link: string) => link.replace("ant://manifest/", "ANT://Manifest/"),
    ],
    [
      "the OS's autonomi: scheme",
      (link: string) => link.replace("ant:", "autonomi:"),
    ],
  ])("takes a link with %s", (_label, change) => {
    expect(manifestBytesOf(change(manifestLinkOf(PRIVATE_ANT)))).toStrictEqual(
      new Uint8Array(PRIVATE_ANT)
    );
  });

  it("refuses a link with stray bits after the last byte, as the CLI does", () => {
    const link = manifestLinkOf(FOUR_BYTES);
    const last = ALPHABET.indexOf(link.at(-1) as string);

    expect(manifestBytesOf(link)).toStrictEqual(FOUR_BYTES);
    expect(
      manifestBytesOf(`${link.slice(0, -1)}${ALPHABET[last + 1]}`)
    ).toBeUndefined();
  });

  it.each([
    ["no bytes", "ant://manifest/"],
    ["no slash after manifest", "ant://manifest"],
    ["padding", `${manifestLinkOf(FOUR_BYTES)}==`],
    ["standard base64's characters", "ant://manifest/AQID+A/"],
    ["a length base64 never has", "ant://manifest/AQIDB"],
    ["a query after the bytes", `${manifestLinkOf(FOUR_BYTES)}?name=x`],
    ["another authority", "ant://manifests/AQIDBA"],
    ["a file link", `ant://${ADDRESS}`],
    ["an address", ADDRESS],
    ["no text", undefined],
  ])("reads nothing from %s", (_label, text) => {
    expect(manifestBytesOf(text)).toBeUndefined();
  });

  it("tells a manifest link from an address, valid or not, and reads no address from one", () => {
    const link = manifestLinkOf(PUBLIC_ANT);

    expect([
      isManifestLink(link),
      isManifestLink(` ${link.toUpperCase()}`),
      isManifestLink("ant://manifest"),
      isManifestLink("ant://manifest/!!"),
      isManifestLink(`ant://${ADDRESS}`),
      isManifestLink(ADDRESS),
      isManifestLink(undefined),
    ]).toStrictEqual([true, true, true, true, false, false, false]);
    expect(autonomiAddressOf(link)).toBeUndefined();
  });
});
