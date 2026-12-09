import type * as BasePath from "utils/basePath";

type BasePathModule = typeof BasePath;

const loadWithBasePath = async (basePath: string): Promise<BasePathModule> => {
  let basePathModule: BasePathModule | undefined;

  process.env.BASE_PATH = basePath;

  await jest.isolateModulesAsync(async () => {
    basePathModule = await import("utils/basePath");
  });

  return basePathModule as BasePathModule;
};

const UNPREFIXED_URLS = [
  "",
  "System/Icons/pc.webp",
  "https://example.com/System/Icons/pc.webp",
  "//example.com/pc.webp",
  "blob:https://example.com/0b0c1c3d",
  "data:image/png;base64,AAAA",
  "/autonomi-os/System/Icons/pc.webp",
];

describe("base path", () => {
  afterAll(() => {
    delete process.env.BASE_PATH;
  });

  describe("hosted under a sub-path", () => {
    it("prefixes root paths", async () => {
      const { withBasePath } = await loadWithBasePath("/autonomi-os");

      expect(withBasePath("/System/Icons/pc.webp")).toBe(
        "/autonomi-os/System/Icons/pc.webp"
      );
    });

    it.each(UNPREFIXED_URLS)("leaves %p as is", async (url) => {
      const { withBasePath } = await loadWithBasePath("/autonomi-os");

      expect(withBasePath(url)).toBe(url);
    });

    it("prefixes every url in a srcset", async () => {
      const { srcSetWithBasePath } = await loadWithBasePath("/autonomi-os");

      expect(
        srcSetWithBasePath(
          "/System/Icons/48x48/pc.webp, /System/Icons/96x96/pc.webp 2x"
        )
      ).toBe(
        "/autonomi-os/System/Icons/48x48/pc.webp, /autonomi-os/System/Icons/96x96/pc.webp 2x"
      );
    });

    it("strips the sub-path", async () => {
      const { stripBasePath } = await loadWithBasePath("/autonomi-os");

      expect(stripBasePath("/autonomi-os/CREDITS.md")).toBe("/CREDITS.md");
      expect(stripBasePath("/CREDITS.md")).toBe("/CREDITS.md");
    });
  });

  describe("hosted at the root", () => {
    it("changes nothing", async () => {
      const { srcSetWithBasePath, stripBasePath, withBasePath } =
        await loadWithBasePath("");

      expect(withBasePath("/System/Icons/pc.webp")).toBe(
        "/System/Icons/pc.webp"
      );
      expect(srcSetWithBasePath("/a.webp, /b.webp 2x")).toBe(
        "/a.webp, /b.webp 2x"
      );
      expect(stripBasePath("/CREDITS.md")).toBe("/CREDITS.md");
    });
  });
});
