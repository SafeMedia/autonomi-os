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
import processDirectory from "contexts/process/directory";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import { builtInAppsFrom } from "utils/apps/registry";
import {
  isShippedAppId,
  legacyAppPid,
  setBuiltInApps,
} from "utils/apps/registryState";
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
const PACK_DIR = join(ROOT, "packs", "autotube");
const BUILT_ZIP = join(ROOT, "public", "packs", "autotube.zip");
const STARTER = join(ROOT, "public/catalogs/autotube/free-videos.json");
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

describe("the AutoTube pack", () => {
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
    ]).toStrictEqual(["autotube", "AutoTube", "Autonomi OS", "1.0.7"]);
  });

  it("asks for the eleven permissions the app uses", () => {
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
  });

  it("is one of the packs the OS ships, published by the owner of this OS", () => {
    expect(
      readPublishing(join(ROOT, "packs", PUBLISHING_FILE_NAME), [
        "autotube",
      ]).get("autotube")
    ).toStrictEqual({ publishedBy: "self" });
    expect(PACKS.autotube).toStrictEqual({ icon: "autotube.webp" });
  });
});

describe("the catalog the OS is built with", () => {
  let address: string | undefined;
  let folder: string;
  let index: Record<string, unknown>[];
  let zip: Uint8Array;

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "autotube-catalog-"));
    address = onePackDir(
      DEFAULT_PATHS.packsDir,
      "autotube",
      join(folder, "packs-src")
    );
    index = buildPacks(
      { autotube: PACKS.autotube },
      {
        ...DEFAULT_PATHS,
        devDir: join(folder, "dev-packs"),
        outDir: join(folder, "packs"),
        packsDir: join(folder, "packs-src"),
      },
      TEST_KEY,
      { dev: false, devKey: () => TEST_KEY, warn: jest.fn() }
    );
    zip = new Uint8Array(readFileSync(join(folder, "packs", "autotube.zip")));
  });

  afterAll(() => {
    rmSync(folder, { force: true, recursive: true });
    setBuiltInApps([]);
    resetBackgroundInstalls();
    localStorage.clear();
  });

  it("lists AutoTube with its name, publisher, icon, size, hash, version and the Autonomi address the repository's list gives it, when it gives one", () => {
    expect(address ?? "").toMatch(/^(?:[0-9a-f]{64})?$/);
    expect(index).toStrictEqual([
      {
        ...(address !== undefined && { autonomi: address }),
        file: "/packs/autotube.zip",
        fingerprint: TEST_KEY.fingerprint,
        icon: "/packs/autotube.webp",
        id: "autotube",
        name: "AutoTube",
        permissions: MANIFEST.permissions,
        publicKey: TEST_KEY.publicKey,
        publisher: "Autonomi OS",
        sha256: sha256(zip),
        size: zip.length,
        version: "1.0.7",
        window: MANIFEST.window,
      },
    ]);
    expect(
      JSON.parse(readFileSync(join(folder, "packs", "index.json"), "utf8"))
    ).toStrictEqual(index);
    expect(existsSync(join(folder, "packs", "autotube.webp"))).toBe(true);
  });

  it("zips it signed with the build's key, as every pack of ours", () => {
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
    ).toStrictEqual([["autotube", MANIFEST.window]]);
    expect(isShippedAppId("autotube")).toBe(true);
    expect(install).toHaveBeenCalledWith("autotube", expect.any(Function));
  });
});

describe("the AutoTube pack as the build makes it", () => {
  it("carries its bundle in the zip the build made, and no starter catalog", () => {
    if (!existsSync(BUILT_ZIP)) {
      throw new Error(
        "public/packs/autotube.zip is not built: run yarn build:packs first (bundle.spec.ts checks a fresh build's zip as well)"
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

  it("has the OS's default catalog of videos to show: fourteen videos and four playlists, titled Free videos", () => {
    const { playlists, title, videos } = JSON.parse(
      readFileSync(STARTER, "utf8")
    ) as {
      playlists: unknown[];
      title: string;
      videos: unknown[];
    };

    expect([title, videos.length, playlists.length]).toStrictEqual([
      "Free videos",
      14,
      4,
    ]);
  });
});

describe("the OS, with AutoTube as a pack", () => {
  it("opens links and names made for the OS's own AutoTube as the pack", () => {
    expect(
      ["AutoTube", "autotube", "AUTOTUBE"].map((name) => legacyAppPid(name))
    ).toStrictEqual(["app-autotube", "app-autotube", "app-autotube"]);
  });

  it("has no AutoTube of its own left: no window, no entry in the process directory", () => {
    expect(existsSync(join(ROOT, "components", "apps", "AutoTube"))).toBe(
      false
    );
    expect(
      Object.keys(processDirectory).filter((id) => /autotube/i.test(id))
    ).toStrictEqual([]);
    expect(readText(join(ROOT, "contexts/process/directory.ts"))).not.toMatch(
      /components\/apps\/AutoTube/
    );
  });

  it("keeps its Start Menu entry, which now opens the pack, with its words and icon", () => {
    const shortcut = readText(
      join(ROOT, "public/Users/Public/Start Menu/AutoTube.url")
    );

    expect(shortcut).toMatch(/^BaseURL=app-autotube$/m);
    expect(shortcut).toMatch(
      /^Comment=Watch videos stored on the Autonomi network, with playlists$/m
    );
    expect(shortcut).toMatch(/^IconFile=\/System\/Icons\/autotube\.webp$/m);
  });

  it("keeps the icon that entry names in the OS's icon set, at every size", () => {
    expect(
      ["16x16", "32x32", "48x48", "96x96", "144x144"].filter(
        (size) =>
          !existsSync(join(ROOT, "public/System/Icons", size, "autotube.webp"))
      )
    ).toStrictEqual([]);
    expect(readText(join(ROOT, "scripts/buildIcons.js"))).toContain(
      'autotube: place(custom("autotube"), FULL)'
    );
  });
});
