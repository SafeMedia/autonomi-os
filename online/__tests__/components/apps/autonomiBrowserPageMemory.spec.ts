import {
  MAX_FILE_BYTES,
  MAX_KEPT_BYTES,
  MAX_KEPT_PAGES,
} from "components/apps/AutonomiBrowser/config";
import { createPageMemory } from "components/apps/AutonomiBrowser/pageMemory";


const nthAddress = (n: number): string => n.toString(16).padStart(64, "0");
const [A, B, C, P] = [1, 2, 3, 4].map(nthAddress);

const bytesOf = (size: number, fill = 1): Uint8Array =>
  new Uint8Array(size).fill(fill);

describe("the Autonomi Browser's memory of the pages it has shown", () => {
  it("keeps a page by its address, and gives it back", () => {
    const memory = createPageMemory();
    const bytes = bytesOf(10);

    memory.keepPage(A, bytes);

    expect(memory.page(A)).toBe(bytes);
    expect(memory.page(B)).toBeUndefined();
  });

  it("keeps the 24 pages shown most recently", () => {
    const memory = createPageMemory();
    const addresses = Array.from({ length: MAX_KEPT_PAGES + 1 }, (_, n) =>
      nthAddress(n + 10)
    );

    addresses.forEach((address) => memory.keepPage(address, bytesOf(1)));

    expect(MAX_KEPT_PAGES).toBe(24);
    expect(memory.picture(addresses[0])).toBeUndefined();
    expect(addresses.slice(1).every((address) => memory.picture(address))).toBe(
      true
    );
  });

  it("keeps 64 MB at most, the least recently shown dropped first", () => {
    const memory = createPageMemory();
    const pages = MAX_KEPT_BYTES / MAX_FILE_BYTES;
    const addresses = Array.from({ length: pages + 1 }, (_, n) =>
      nthAddress(n + 10)
    );

    addresses
      .slice(0, pages)
      .forEach((address) => memory.keepPage(address, bytesOf(MAX_FILE_BYTES)));
    memory.page(addresses[0]);
    memory.keepPage(addresses[pages], bytesOf(MAX_FILE_BYTES));

    expect(MAX_KEPT_BYTES).toBe(64 * 1024 ** 2);
    expect(memory.picture(addresses[1])).toBeUndefined();
    expect(
      [addresses[0], ...addresses.slice(2)].every((address) =>
        memory.picture(address)
      )
    ).toBe(true);
  });

  it("keeps a page's pictures with it, counted in its bytes and not as pages", () => {
    const twoPages = createPageMemory(2, 1000);
    const hundredBytes = createPageMemory(3, 100);

    [twoPages, hundredBytes].forEach((memory) => {
      memory.keepPage(A, bytesOf(30));
      memory.keepPicture(A, P, bytesOf(40, 2));
      memory.keepPage(B, bytesOf(20));
    });

    expect([twoPages.picture(A), twoPages.picture(P)]).toStrictEqual([
      bytesOf(30),
      bytesOf(40, 2),
    ]);

    hundredBytes.keepPage(C, bytesOf(20));

    expect([
      hundredBytes.picture(A),
      hundredBytes.picture(P),
      hundredBytes.picture(B),
    ]).toStrictEqual([undefined, undefined, bytesOf(20)]);
  });

  it("shows a picture a page showed as a page, kept as one of its own from then on", () => {
    const memory = createPageMemory(2, 100);
    const picture = bytesOf(10, 2);

    memory.keepPage(A, bytesOf(10));
    memory.keepPicture(A, P, picture);

    expect(memory.page(P)).toBe(picture);

    memory.keepPage(B, bytesOf(10));

    expect([memory.picture(A), memory.page(P)]).toStrictEqual([
      undefined,
      picture,
    ]);
  });

  it("keeps no picture of a page it does not keep, nor one that takes its page over the bound alone, dropping nothing for it", () => {
    const memory = createPageMemory(24, 100);

    memory.keepPicture(A, P, bytesOf(10));
    memory.keepPage(A, bytesOf(60));
    memory.keepPage(B, bytesOf(30));
    memory.keepPicture(A, P, bytesOf(50));

    expect(memory.picture(P)).toBeUndefined();
    expect(memory.picture(B)).toStrictEqual(bytesOf(30));
  });

  it("keeps what comes again for an address in place of what was, its pictures not", () => {
    const memory = createPageMemory();
    const again = bytesOf(10, 3);

    memory.keepPage(A, bytesOf(10));
    memory.keepPicture(A, P, bytesOf(10, 2));
    memory.keepPage(A, again);

    expect(memory.page(A)).toBe(again);
    expect(memory.picture(P)).toBeUndefined();
  });

  it("keeps no page over the bound", () => {
    const memory = createPageMemory(24, 10);

    memory.keepPage(A, bytesOf(11));

    expect(memory.page(A)).toBeUndefined();
  });

  it("keeps a page's own bytes, not the larger buffer they are a view of", () => {
    const memory = createPageMemory();

    memory.keepPage(A, bytesOf(1000).subarray(10, 20));

    expect(memory.page(A)?.buffer.byteLength).toBe(10);
  });

  it("drops everything when the window closes", () => {
    const memory = createPageMemory();

    memory.keepPage(A, bytesOf(10));
    memory.keepPicture(A, P, bytesOf(10, 2));
    memory.clear();

    expect([memory.page(A), memory.picture(P)]).toStrictEqual([
      undefined,
      undefined,
    ]);
  });
});
