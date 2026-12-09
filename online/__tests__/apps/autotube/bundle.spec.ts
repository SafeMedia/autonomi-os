/**
 * @jest-environment node
 */
import { generateKeyPairSync, sign } from "crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join, sep } from "path";
import * as bundler from "scripts/buildAutoTubePack";
import * as builder from "scripts/buildPacks";
import { validateManifest } from "utils/apps/manifest";
import { keyFingerprint } from "utils/apps/signature";
import { unzipPackSync } from "utils/apps/zip";


type BundledPackage = { licence: string; name: string; version: string };
type Bundler = {
  bundleAutoTube: (options?: {
    minimize?: boolean;
    noticesFile?: string;
    outDir?: string;
  }) => Promise<{ bytes: number; packages: BundledPackage[]; script: string }>;
  checkSyntax: (code: string) => void;
  configFor: (options: { outDir: string }) => {
    resolve: { alias: Record<string, string>; modules: string[] };
    target: string[];
  };
  packageRootOf: (file: string) => string | undefined;
  shouldBundle: (options: {
    env: Record<string, string | undefined>;
    publishingFile: string;
  }) => boolean;
};
type SigningKey = {
  fingerprint: string;
  publicKey: string;
  sign: (bytes: Uint8Array) => Uint8Array;
};
type Builder = {
  buildPack: (
    id: string,
    config: { icon: string },
    paths: Record<string, string>,
    signingKey: SigningKey
  ) => { name: string; version: string };
  PACKS: Record<string, { folder?: string; icon: string }>;
};

const { bundleAutoTube, checkSyntax, configFor, packageRootOf, shouldBundle } =
  bundler as unknown as Bundler;
const { buildPack, PACKS } = builder as unknown as Builder;

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../../..");
const PACK_DIR = join(ROOT, "packs", "autotube");
const BUNDLE_MS = 120_000;

const keyPair = generateKeyPairSync("ed25519");
const publicKey = keyPair.publicKey.export({ format: "jwk" }).x as string;
const TEST_KEY: SigningKey = {
  fingerprint: keyFingerprint(publicKey),
  publicKey,
  sign: (bytes) => sign(undefined, bytes, keyPair.privateKey),
};

const manifest = (): Record<string, unknown> =>
  JSON.parse(readFileSync(join(PACK_DIR, "manifest.json"), "utf8")) as Record<
    string,
    unknown
  >;

describe("the bundle of AutoTube's pack", () => {
  let folder: string;
  let built: Awaited<ReturnType<Bundler["bundleAutoTube"]>>;
  let plain: Awaited<ReturnType<Bundler["bundleAutoTube"]>>;
  let again: Awaited<ReturnType<Bundler["bundleAutoTube"]>>;

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), "autotube-bundle-"));
    built = await bundleAutoTube({
      noticesFile: join(folder, "THIRD_PARTY_NOTICES.txt"),
      outDir: join(folder, "dist"),
    });
    plain = await bundleAutoTube({
      minimize: false,
      noticesFile: join(folder, "plain", "NOTICES.txt"),
      outDir: join(folder, "plain"),
    });
    mkdirSync(join(folder, "again", "dist"), { recursive: true });
    writeFileSync(join(folder, "again", "dist", "starter.json"), "{}");
    again = await bundleAutoTube({
      noticesFile: join(folder, "again", "NOTICES.txt"),
      outDir: join(folder, "again", "dist"),
    });
  }, BUNDLE_MS);

  afterAll(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  it("builds one minified script of ES2020 into the folder given", () => {
    const code = readFileSync(built.script, "utf8");

    expect(built.script).toBe(join(folder, "dist", "app.js"));
    expect(built.bytes).toBe(Buffer.byteLength(code));
    expect(built.bytes).toBeLessThan(plain.bytes * 0.6);
    expect(code).not.toMatch(/@license|sourceMappingURL|\/\*\*/);
    expect(() => checkSyntax(code)).not.toThrow();
  });

  it("makes the same bytes in every build, with no path of this computer in them, so an uploaded zip matches a later build's", () => {
    const code = readFileSync(built.script, "utf8");

    expect(readFileSync(again.script)).toStrictEqual(
      readFileSync(built.script)
    );
    expect(readFileSync(join(folder, "again", "NOTICES.txt"))).toStrictEqual(
      readFileSync(join(folder, "THIRD_PARTY_NOTICES.txt"))
    );
    expect(code).not.toContain(ROOT);
    expect(code).not.toContain(folder);
  });

  it("keeps the lines AutoTube says in the console, its one console.info call among them (H1, RESULTS-45)", () => {
    const code = readFileSync(built.script, "utf8");

    expect(code).toContain("waited a week for it to be opened");
    expect(code).toContain("with nothing kept of what it was for");
    expect(code).toMatch(/\bconsole\.info\(/);
  });

  it("carries no starter catalog, and removes the one an earlier build left: the videos AutoTube comes with are the OS's default catalogs (1.0.2)", () => {
    expect(readdirSync(join(folder, "dist"))).toStrictEqual(["app.js"]);
    expect(readdirSync(join(folder, "again", "dist"))).toStrictEqual([
      "app.js",
    ]);
  });

  it("names React, React DOM and styled-components among the packages bundled, each with its licence", () => {
    expect(built.packages.map(({ name }) => name)).toStrictEqual(
      expect.arrayContaining([
        "react",
        "react-dom",
        "scheduler",
        "styled-components",
        "stylis",
      ])
    );
    expect(built.packages.every(({ licence }) => licence === "MIT")).toBe(true);
  });

  it("writes the notices: each package's licence word for word, then this repository's MIT licence", () => {
    const notices = readFileSync(
      join(folder, "THIRD_PARTY_NOTICES.txt"),
      "utf8"
    );
    const reactLicence = readFileSync(
      join(ROOT, "node_modules", "react", "LICENSE"),
      "utf8"
    )
      .replace(/\r\n?/g, "\n")
      .trim();
    const ours = readFileSync(join(ROOT, "LICENSE"), "utf8")
      .replace(/\r\n?/g, "\n")
      .trim();

    expect(notices).toContain(
      `react ${built.packages.find(({ name }) => name === "react")?.version ?? ""} (MIT)`
    );
    expect(notices).toContain(reactLicence);
    expect(notices.trim().endsWith(ours)).toBe(true);
  });
});

describe("the bundle's rules", () => {
  it("refuses a script newer than ES2020", () => {
    expect(() => checkSyntax("let a = 1; a ||= 2;")).toThrow(/ES2020/);
    expect(() => checkSyntax("const a = b?.c ?? 1;")).not.toThrow();
  });

  it("resolves the pack's own modules and packages only: no module of the OS, no Node built-in", () => {
    const config = configFor({ outDir: join(tmpdir(), "unused") });

    expect(config.resolve.alias).toStrictEqual({
      "apps/autotube": join(ROOT, "apps", "autotube"),
    });
    expect(config.resolve.modules).toStrictEqual(["node_modules"]);
    expect(config.target).toStrictEqual(["web", "es2020"]);
  });

  it.each([
    [
      ["x", "node_modules", "react", "cjs", "a.js"],
      ["x", "node_modules", "react"],
    ],
    [
      ["x", "node_modules", "@emotion", "memoize", "dist", "b.js"],
      ["x", "node_modules", "@emotion", "memoize"],
    ],
    [
      ["x", "node_modules", "a", "node_modules", "b", "c.js"],
      ["x", "node_modules", "a", "node_modules", "b"],
    ],
    [["x", "apps", "autotube", "App.tsx"], undefined],
  ])("finds the package of %p", (parts, root) => {
    expect(packageRootOf(parts.join(sep))).toBe(root?.join(sep));
  });

  it("is bundled before the packs are built, by yarn build:packs and so by every build's prebuild", () => {
    const { scripts } = JSON.parse(
      readFileSync(join(ROOT, "package.json"), "utf8")
    ) as { scripts: Record<string, string> };

    expect(scripts["build:packs"]).toBe(
      "node scripts/buildAutoTubePack.js && node scripts/buildAutoMusicPack.js && node scripts/buildDBViewerPack.js && node scripts/buildPacks.js && node scripts/modelPack.js catalog"
    );
    expect(scripts["build:autotube"]).toBe("node scripts/buildAutoTubePack.js");
    expect(scripts["build:prebuild"]).toMatch(/^yarn build:packs && /);
  });

  it("is bundled by every build now that the OS ships it; marked a development pack, only with PACKS_DEV=1", () => {
    const folder = mkdtempSync(join(tmpdir(), "autotube-publishing-"));
    const devFile = join(folder, "publishing.json");

    try {
      writeFileSync(
        devFile,
        JSON.stringify({ autotube: { dev: true, publishedBy: "self" } })
      );

      expect(
        shouldBundle({
          env: {},
          publishingFile: join(ROOT, "packs", "publishing.json"),
        })
      ).toBe(true);
      expect(shouldBundle({ env: {}, publishingFile: devFile })).toBe(false);
      expect(
        shouldBundle({ env: { PACKS_DEV: "1" }, publishingFile: devFile })
      ).toBe(true);
    } finally {
      rmSync(folder, { force: true, recursive: true });
    }
  });
});

describe("the pack of AutoTube", () => {
  it("has a manifest the OS accepts, asking for what the app uses, each with its reason", () => {
    const validation = validateManifest(manifest());

    expect(validation.ok).toBe(true);
    expect(
      validation.ok &&
        validation.manifest.permissions.map(({ key, reason }) => [
          key,
          Boolean(reason),
        ])
    ).toStrictEqual(
      [
        "autonomi.read",
        "autonomi.upload",
        "files",
        "files.folder",
        "files.types",
        "storage",
        "links",
        "downloads",
        "clipboard.write",
        "fullscreen",
        "dialogs",
      ].map((key) => [key, true])
    );
    expect(validation.ok && validation.manifest.window).toStrictEqual({
      defaultSize: { height: 700, width: 1040 },
      singleton: true,
    });
  });

  it("asks for a folder the user chooses, suggesting Videos, never naming one", () => {
    const validation = validateManifest(manifest());
    const folderPermission =
      validation.ok &&
      validation.manifest.permissions.find(({ key }) => key === "files.folder");

    expect(folderPermission).toStrictEqual({
      key: "files.folder",
      reason:
        "Keeps your catalog and local videos in a folder you choose (Videos is suggested).",
      suggested: "/Users/Public/Videos",
    });
  });

  it("opens AutoTube's catalogs and keeps up to 128 MB", () => {
    const validation = validateManifest(manifest());
    const permissions = validation.ok ? validation.manifest.permissions : [];

    expect(
      permissions.find(({ key }) => key === "files.types")?.types
    ).toStrictEqual([".json"]);
    expect(permissions.find(({ key }) => key === "storage")?.quota).toBe(
      128 * 1024 * 1024
    );
  });

  it(
    "zips with its bundle and notices, its own icon and licence, as the builder zips a pack",
    async () => {
      const folder = mkdtempSync(join(tmpdir(), "autotube-pack-"));
      const packsDir = join(folder, "packs");
      const packDir = join(packsDir, "autotube");

      try {
        cpSync(PACK_DIR, packDir, {
          filter: (path) =>
            !path.includes(`${sep}dist`) && !path.endsWith("NOTICES.txt"),
          recursive: true,
        });
        await bundleAutoTube({
          noticesFile: join(packDir, "THIRD_PARTY_NOTICES.txt"),
          outDir: join(packDir, "dist"),
        });

        const entry = buildPack(
          "autotube",
          PACKS.autotube,
          {
            appsDir: join(ROOT, "apps"),
            iconsDir: join(ROOT, "public/System/Icons/144x144"),
            outDir: join(folder, "out"),
            packsDir,
            programFilesDir: join(ROOT, "public/Program Files"),
          },
          TEST_KEY
        );
        const { files } = unzipPackSync(
          new Uint8Array(readFileSync(join(folder, "out", "autotube.zip")))
        );

        expect(entry).toMatchObject({ name: "AutoTube", version: "1.0.7" });
        expect([...files.keys()].sort()).toStrictEqual([
          "LICENSE.txt",
          "THIRD_PARTY_NOTICES.txt",
          "dist/app.js",
          "icon.webp",
          "index.html",
          "manifest.json",
          "signature.json",
        ]);
        expect(PACKS.autotube.folder).toBeUndefined();
        expect(existsSync(join(PACK_DIR, "icon.webp"))).toBe(true);
      } finally {
        rmSync(folder, { force: true, recursive: true });
      }
    },
    BUNDLE_MS
  );

  it("says nothing to the user of an app pack or a mounted archive: the OS's words for its insides", () => {
    const sources = join(ROOT, "apps", "autotube");
    const said = readdirSync(sources)
      .filter((name) => /\.tsx?$/.test(name))
      .flatMap((name) =>
        [
          ...readFileSync(join(sources, name), "utf8").matchAll(
            /(["`])((?:(?!\1)[^\n\\]|\\.)*)\1/g
          ),
        ]
          .map((found) => found[2])
          .filter((text) => /app pack|mounted archive/i.test(text))
          .map((text) => `${name}: ${text}`)
      );

    expect(said).toStrictEqual([]);
  });

  it("loads its bundle from its page", () => {
    const page = readFileSync(join(PACK_DIR, "index.html"), "utf8");

    expect(page).toMatch(/<script src="dist\/app\.js"><\/script>/);
    expect(page).toMatch(/<div id="root"><\/div>/);
  });
});
