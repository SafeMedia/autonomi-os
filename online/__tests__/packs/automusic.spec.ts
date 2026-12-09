import { generateKeyPairSync, sign } from "crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import * as builder from "scripts/buildPacks";
import { onePackDir } from "__tests__/packs/onePackDir";
import {
  resetBackgroundInstalls,
  startBackgroundInstalls,
} from "components/system/Apps/SandboxedApp/backgroundInstalls";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import { builtInAppsFrom } from "utils/apps/registry";
import { isShippedAppId, setBuiltInApps } from "utils/apps/registryState";
import { keyFingerprint } from "utils/apps/signature";
import { unzipPackSync } from "utils/apps/zip";


type SigningKey = {
  fingerprint: string;
  publicKey: string;
  sign: (bytes: Uint8Array) => Uint8Array;
};
type BuildPaths = Record<string, string>;
type Builder = {
  buildPacks: (
    packs: Record<string, { folder?: string; icon: string }>,
    paths: BuildPaths,
    signingKey: SigningKey,
    options: { dev: boolean; devKey: () => SigningKey; warn: () => void }
  ) => Record<string, unknown>[];
  DEFAULT_PATHS: BuildPaths;
  PACKS: Record<string, { folder?: string; icon: string }>;
  PUBLISHING_FILE_NAME: string;
  readPublishing: (
    file: string,
    packIds: string[]
  ) => Map<string, Record<string, unknown>>;
  sha256: (bytes: Uint8Array) => string;
};

const {
  buildPacks,
  DEFAULT_PATHS,
  PACKS,
  PUBLISHING_FILE_NAME,
  readPublishing,
  sha256,
} = builder as unknown as Builder;

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACK_DIR = join(ROOT, "packs", "automusic");
const BUILT_ZIP = join(ROOT, "public", "packs", "automusic.zip");
const MANIFEST = JSON.parse(
  readFileSync(join(PACK_DIR, "manifest.json"), "utf8")
) as AppManifest;

const readText = (path: string): string =>
  readFileSync(path, "utf8").replaceAll("\r\n", "\n");

const keyPair = generateKeyPairSync("ed25519");
const publicKey = keyPair.publicKey.export({ format: "jwk" }).x as string;
const TEST_KEY: SigningKey = {
  fingerprint: keyFingerprint(publicKey),
  publicKey,
  sign: (bytes) => sign(undefined, bytes, keyPair.privateKey),
};

describe("the AutoMusic pack", () => {
  it("has a manifest the OS accepts, published as the OS's bundled packs are", () => {
    expect(validateManifest(MANIFEST)).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
    expect([
      MANIFEST.id,
      MANIFEST.name,
      MANIFEST.publisher,
      MANIFEST.version,
    ]).toStrictEqual(["automusic", "AutoMusic", "Autonomi OS", "1.0.6"]);
  });

  it("asks for the eleven permissions the app uses, its folder suggested in Music", () => {
    expect(MANIFEST.permissions.map(({ key }) => key)).toStrictEqual([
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
    ]);
    expect(
      MANIFEST.permissions.find(({ key }) => key === "files.folder")?.suggested
    ).toBe("/Users/Public/Music");
    expect(MANIFEST.window).toStrictEqual({
      defaultSize: { height: 720, width: 1100 },
      singleton: true,
    });
  });

  it("is one of the packs the OS ships, published by the owner of this OS", () => {
    expect(
      readPublishing(join(ROOT, "packs", PUBLISHING_FILE_NAME), [
        "automusic",
      ]).get("automusic")
    ).toStrictEqual({ publishedBy: "self" });
    expect(PACKS.automusic).toStrictEqual({ icon: "automusic.webp" });
  });
});

describe("the catalog the OS is built with", () => {
  let address: string | undefined;
  let folder: string;
  let index: Record<string, unknown>[];
  let zip: Uint8Array;

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "automusic-catalog-"));
    address = onePackDir(
      DEFAULT_PATHS.packsDir,
      "automusic",
      join(folder, "packs-src")
    );
    index = buildPacks(
      { automusic: PACKS.automusic },
      {
        ...DEFAULT_PATHS,
        devDir: join(folder, "dev-packs"),
        outDir: join(folder, "packs"),
        packsDir: join(folder, "packs-src"),
      },
      TEST_KEY,
      { dev: false, devKey: () => TEST_KEY, warn: jest.fn() }
    );
    zip = new Uint8Array(readFileSync(join(folder, "packs", "automusic.zip")));
  });

  afterAll(() => {
    rmSync(folder, { force: true, recursive: true });
    setBuiltInApps([]);
    resetBackgroundInstalls();
    localStorage.clear();
  });

  it("lists AutoMusic with its name, publisher, icon, size, hash, version and the Autonomi address the repository's list gives it, when it gives one", () => {
    expect(address ?? "").toMatch(/^(?:[0-9a-f]{64})?$/);
    expect(index).toStrictEqual([
      {
        ...(address !== undefined && { autonomi: address }),
        file: "/packs/automusic.zip",
        fingerprint: TEST_KEY.fingerprint,
        icon: "/packs/automusic.webp",
        id: "automusic",
        name: "AutoMusic",
        permissions: MANIFEST.permissions,
        publicKey: TEST_KEY.publicKey,
        publisher: "Autonomi OS",
        sha256: sha256(zip),
        size: zip.length,
        version: "1.0.6",
        window: MANIFEST.window,
      },
    ]);
    expect(existsSync(join(folder, "packs", "automusic.webp"))).toBe(true);
  });

  it("zips it signed with the build's key, with the pack's own files", () => {
    const { files } = unzipPackSync(zip);
    const signature = JSON.parse(
      Buffer.from(files.get("signature.json") ?? []).toString("utf8")
    ) as { publicKey: string };

    expect(signature.publicKey).toBe(TEST_KEY.publicKey);
    expect(
      ["icon.webp", "index.html", "LICENSE.txt", "manifest.json"].filter(
        (name) => !files.has(name)
      )
    ).toStrictEqual([]);
  });

  it("makes it an app the OS ships, installed in the background at the OS's first start", async () => {
    const builtIn = builtInAppsFrom(index);
    const install = jest.fn(() => Promise.resolve());

    setBuiltInApps(builtIn);
    localStorage.clear();
    resetBackgroundInstalls();
    await startBackgroundInstalls(builtIn, new Set(), { install });

    expect(
      builtIn.map(({ entry, window }) => [entry.id, window])
    ).toStrictEqual([["automusic", MANIFEST.window]]);
    expect(isShippedAppId("automusic")).toBe(true);
    expect(install).toHaveBeenCalledWith("automusic", expect.any(Function));
  });
});

describe("the AutoMusic pack as the build makes it", () => {
  it("carries its bundle in the zip the build made, and no starter catalog", () => {
    if (!existsSync(BUILT_ZIP)) {
      throw new Error(
        "public/packs/automusic.zip is not built: run yarn build:packs first"
      );
    }

    const { files } = unzipPackSync(new Uint8Array(readFileSync(BUILT_ZIP)));

    expect(
      ["dist/app.js", "THIRD_PARTY_NOTICES.txt"].filter(
        (name) => (files.get(name)?.length ?? 0) === 0
      )
    ).toStrictEqual([]);
    expect(files.has("dist/starter.json")).toBe(false);
  });
});

describe("the OS, with AutoMusic as a pack", () => {
  it("has a Start Menu entry that opens the pack, with its words and icon", () => {
    const shortcut = readText(
      join(ROOT, "public/Users/Public/Start Menu/AutoMusic.url")
    );

    expect(shortcut).toMatch(/^BaseURL=app-automusic$/m);
    expect(shortcut).toMatch(
      /^Comment=Play music stored on the Autonomi network, with albums and playlists$/m
    );
    expect(shortcut).toMatch(/^IconFile=\/System\/Icons\/automusic\.webp$/m);
  });

  it("has the icon that entry names in the OS's icon set, at every size, drawn from the project's own SVG", () => {
    expect(
      ["16x16", "32x32", "48x48", "96x96", "144x144"].filter(
        (size) =>
          !existsSync(join(ROOT, "public/System/Icons", size, "automusic.webp"))
      )
    ).toStrictEqual([]);
    expect(readText(join(ROOT, "scripts/buildIcons.js"))).toContain(
      'automusic: place(custom("automusic"), FULL)'
    );
    expect(existsSync(join(ROOT, "icons/custom/automusic.svg"))).toBe(true);
    expect(readText(join(ROOT, "icons/README.md"))).toContain(
      "`custom/automusic.svg`"
    );
  });

  it("ships a default catalog of free songs anyone can play, in three playlists", () => {
    const starter = JSON.parse(
      readText(join(ROOT, "public/catalogs/automusic/free-music.json"))
    ) as {
      playlists: { title: string; tracks: string[] }[];
      tracks: { source: { address: string }; title: string }[];
      version: number;
    };

    expect(starter.version).toBe(1);
    expect(starter.tracks).toHaveLength(51);
    expect(
      starter.tracks.every(({ source }) => /^[\da-f]{64}$/.test(source.address))
    ).toBe(true);
    expect(starter.playlists.map(({ title }) => title)).toStrictEqual([
      "Classical",
      "Instrumental",
      "Songs",
    ]);
  });
});
