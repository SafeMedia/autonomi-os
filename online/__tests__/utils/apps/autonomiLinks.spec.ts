import {
  autonomiAddressOf,
  autonomiLink,
  isAutonomiScheme,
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
