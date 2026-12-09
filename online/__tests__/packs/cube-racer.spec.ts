import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as builder from "scripts/buildPacks";
import { type AppManifest, validateManifest } from "utils/apps/manifest";


type Cube = { hue: number; x: number; z: number };
type Ship = { vx: number; x: number };
type Game = {
  best: number;
  cubes: Cube[];
  distance: number;
  level: number;
  nextRowAt: number;
  phase: "over" | "running" | "title";
  safeX: number;
  score: number;
  ship: Ship;
  speed: number;
  time: number;
};
type Input = { steer?: number; targetX?: number };
type LeadNote = [bar: number, step: number, length: number, note: number];
type Song = {
  bars: string[];
  chords: Record<string, { notes: number[]; root: number }>;
  lead: LeadNote[];
};
type CubeRacer = {
  BEAT: number;
  createGame: (random?: () => number) => Game;
  FIELD: number;
  hits: (ship: Ship, cube: Cube) => boolean;
  LANE: number;
  laneOf: (x: number) => number;
  LEVEL_SECONDS: number;
  SONG: Song;
  SPAWN_Z: number;
  spawnRow: (state: Game) => Cube[];
  SPEED_PER_LEVEL: number;
  START_SPEED: number;
  startRun: (state: Game) => Game;
  step: (state: Game, dt: number, input?: Input) => Game;
  STEPS_PER_BAR: number;
  tempoAt: (level: number) => number;
};
type Permission = { key: string };

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACK_DIR = join(ROOT, "packs/cube-racer");
const ICON_SIZES = ["16x16", "32x32", "48x48", "96x96", "144x144"];
const SHIP_HALF = 0.42;
const A_MINOR = new Set([9, 11, 0, 2, 4, 5, 7]);

const readText = (path: string): string =>
  readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const packText = (name: string): string => readText(join(PACK_DIR, name));

const GAME = packText("game.js");
const MANIFEST = JSON.parse(packText("manifest.json")) as AppManifest;
const { PACKS } = builder as unknown as {
  PACKS: Record<string, Record<string, unknown>>;
};
const testWindow = window as unknown as { CubeRacer?: CubeRacer };

const seeded = (seed: number): (() => number) => {
  let state = seed;

  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;

    return state / 2 ** 32;
  };
};

const racer = (): CubeRacer => {
  if (!testWindow.CubeRacer) throw new Error("game.js gave no CubeRacer");

  return testWindow.CubeRacer;
};

const run = (state: Game, seconds: number, input?: Input): Game => {
  const { step } = racer();

  for (let frame = 0; frame < seconds * 60; frame += 1) {
    step(state, 1 / 60, input);
  }

  return state;
};

const emptyRun = (seed: number): Game => {
  const { createGame, startRun } = racer();
  const game = startRun(createGame(seeded(seed)));

  game.cubes = [];
  game.nextRowAt = Number.POSITIVE_INFINITY;

  return game;
};

describe("the Cube Racer pack", () => {
  it("has a manifest the OS accepts, ours", () => {
    expect(validateManifest(MANIFEST)).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
    expect([MANIFEST.id, MANIFEST.name, MANIFEST.publisher]).toStrictEqual([
      "cube-racer",
      "Cube Racer",
      "Autonomi OS",
    ]);
  });

  it("asks for sound, for its music, and its own storage, for the best run", () => {
    expect(
      (MANIFEST.permissions as Permission[]).map(({ key }) => key)
    ).toStrictEqual(["audio", "storage"]);
  });

  it("opens one 800 x 600 window", () => {
    expect(MANIFEST.window).toStrictEqual({
      defaultSize: { height: 600, width: 800 },
      singleton: true,
    });
  });

  it("is built from its own folder with the OS's Cube Racer icon, at every size", () => {
    expect(PACKS["cube-racer"]).toStrictEqual({ icon: "cuberacer.webp" });
    expect(
      ICON_SIZES.filter(
        (size) =>
          !existsSync(join(ROOT, "public/System/Icons", size, "cuberacer.webp"))
      )
    ).toStrictEqual([]);
  });

  it("is published by Autonomi OS, under this repository's licence", () => {
    const publishing = JSON.parse(
      readText(join(ROOT, "packs/publishing.json"))
    ) as Record<string, { publishedBy?: string }>;

    expect(publishing["cube-racer"]?.publishedBy).toBe("self");
    expect(packText("LICENSE.txt")).toBe(readText(join(ROOT, "LICENSE")));
    expect(packText("THIRD_PARTY_NOTICES.txt")).toContain(
      "no\nthird-party code"
    );
  });

  it("draws on the canvas the game looks for, and then loads the game", () => {
    const page = packText("index.html");
    const canvasAt = page.search(/<canvas\s[^>]*id="cube-racer"/);
    const scriptAt = page.search(/<script\s[^>]*src="game\.js"/);

    expect(canvasAt).toBeGreaterThanOrEqual(0);
    expect(scriptAt).toBeGreaterThan(canvasAt);
  });

  it("is in the Start Menu's Games, with its icon", () => {
    const shortcut = readText(
      join(ROOT, "public/Users/Public/Start Menu/Games/Cube Racer.url")
    );

    expect(shortcut).toContain("BaseURL=app-cube-racer");
    expect(shortcut).toContain("IconFile=/System/Icons/cuberacer.webp");
  });
});

describe("the Cube Racer game", () => {
  beforeAll(() => {
    // eslint-disable-next-line no-eval
    (0, eval)(GAME);
  });

  beforeEach(() => {
    localStorage.clear();
  });

  it("starts at its title, the field empty and the ship in the middle, with no best yet", () => {
    const game = racer().createGame(seeded(1));

    expect([game.phase, game.cubes, game.ship, game.best]).toStrictEqual([
      "title",
      [],
      { vx: 0, x: 0 },
      0,
    ]);
    expect(run(game, 1).distance).toBe(0);
  });

  it("begins a run with the field full of rows, from near to far, and races on: the distance grows at the speed, rows come from the far end", () => {
    const { createGame, SPAWN_Z, START_SPEED, startRun } = racer();
    const game = startRun(createGame(seeded(2)));
    const begun = game.cubes.map(({ z }) => z);

    expect(begun.length).toBeGreaterThan(30);
    expect(begun.every((z) => z >= 20 && z <= SPAWN_Z)).toBe(true);
    run(game, 1);
    expect([game.phase, game.score]).toStrictEqual([
      "running",
      Math.floor(START_SPEED),
    ]);
    expect(game.distance).toBeCloseTo(START_SPEED, 5);
    expect(
      game.cubes.some(({ z }) => z > SPAWN_Z - START_SPEED) &&
        game.cubes.every(({ z }) => z > 0 && z <= SPAWN_Z)
    ).toBe(true);
  });

  it("keeps a clear lane in every row, which wanders, so that a run can always go on", () => {
    const { createGame, FIELD, spawnRow, startRun } = racer();
    const game = startRun(createGame(seeded(3)));
    const rows = Array.from({ length: 300 }, (_, index) => {
      game.level = index % 31;

      return { row: spawnRow(game), safeX: game.safeX };
    });

    expect(
      rows.every(({ row, safeX }) =>
        row.every(({ x }) => Math.abs(x - safeX) > 1.7)
      )
    ).toBe(true);
    expect(
      rows.every(({ row }) => row.every(({ x }) => Math.abs(x) < FIELD))
    ).toBe(true);
    expect(
      new Set(rows.map(({ safeX }) => safeX.toFixed(2))).size
    ).toBeGreaterThan(50);
  });

  it("puts more cubes in a row as the levels rise, up to twelve", () => {
    const { createGame, spawnRow, startRun } = racer();
    const game = startRun(createGame(seeded(4)));
    const sizes = [0, 4, 9, 30].map((level) => {
      game.level = level;

      return spawnRow(game).length;
    });

    expect(sizes).toStrictEqual([4, 8, 12, 12]);
  });

  it("steers with the keys, no further than the field's edge", () => {
    const { FIELD, step } = racer();
    const game = emptyRun(5);

    run(game, 0.5, { steer: 1 });
    expect(game.ship.x).toBeGreaterThan(3);
    run(game, 3, { steer: 1 });
    expect(game.ship.x).toBeCloseTo(FIELD - SHIP_HALF, 5);
    run(game, 3, { steer: -1 });
    expect(game.ship.x).toBeCloseTo(SHIP_HALF - FIELD, 5);
    step(game, 1 / 60, { steer: 0 });
    expect(game.ship.x).toBeCloseTo(SHIP_HALF - FIELD, 5);
  });

  it("heads for the pointer and settles there", () => {
    const game = emptyRun(6);

    run(game, 2, { targetX: 4 });

    expect(Math.abs(game.ship.x - 4)).toBeLessThan(0.2);
    expect(Math.abs(game.ship.vx)).toBeLessThan(1);
  });

  it("ends the run when a cube reaches the ship, the distance the score and the best, kept", () => {
    const { step } = racer();
    const game = emptyRun(7);

    game.cubes = [{ hue: 0, x: 0.3, z: 5 }];
    run(game, 0.1);
    expect(game.phase).toBe("running");
    run(game, 0.3);
    expect([game.phase, game.score, game.best]).toStrictEqual([
      "over",
      Math.floor(game.distance),
      Math.floor(game.distance),
    ]);
    expect(localStorage.getItem("best")).toBe(String(game.best));
    expect(step(game, 1).distance).toBe(game.distance);
  });

  it("crashes into a cube that one fast step carries from ahead of the ship to behind it, but not one already behind", () => {
    const { LEVEL_SECONDS, step } = racer();
    const game = emptyRun(13);

    game.time = LEVEL_SECONDS * 30;
    game.cubes = [{ hue: 0, x: 0, z: -1.5 }];
    step(game, 1 / 60);

    expect(game.phase).toBe("running");

    game.cubes = [{ hue: 0, x: 0, z: 3 }];
    step(game, 1 / 40);

    expect([game.phase, game.cubes]).toStrictEqual(["over", []]);
  });

  it("misses a cube the ship passes beside, and reads the best kept from before", () => {
    const { hits } = racer();

    localStorage.setItem("best", "321");

    const game = emptyRun(8);

    game.cubes = [{ hue: 0, x: 1.5, z: 5 }];
    run(game, 0.5);

    expect([game.best, game.phase]).toStrictEqual([321, "running"]);
    expect(hits({ vx: 0, x: 0 }, { hue: 0, x: 0.8, z: 0 })).toBe(true);
    expect(hits({ vx: 0, x: 0 }, { hue: 0, x: 0.9, z: 0 })).toBe(false);
    expect(hits({ vx: 0, x: 0 }, { hue: 0, x: 0, z: 1.1 })).toBe(false);
  });

  it("goes faster every level, a run along the clear lane never crashing, and no faster than at the thirtieth", () => {
    const {
      createGame,
      LEVEL_SECONDS,
      SPAWN_Z,
      SPEED_PER_LEVEL,
      START_SPEED,
      startRun,
      step,
    } = racer();
    const game = startRun(createGame(seeded(9)));
    const path: { x: number; z: number }[] = [];
    let rowsAt = game.nextRowAt;

    game.cubes = [];

    for (let frame = 0; frame < LEVEL_SECONDS * 2 * 60 + 2; frame += 1) {
      const ahead = path.find(({ z }) => z > -1) ?? { x: game.safeX };

      step(game, 1 / 60, { targetX: ahead.x });
      for (const gap of path) gap.z -= game.speed / 60;
      if (game.nextRowAt !== rowsAt) {
        path.push({ x: game.safeX, z: SPAWN_Z });
        rowsAt = game.nextRowAt;
      }
    }

    expect([game.phase, game.level]).toStrictEqual(["running", 2]);
    expect(game.speed).toBeCloseTo(START_SPEED * SPEED_PER_LEVEL ** 2, 5);

    game.cubes = [];
    game.nextRowAt = Number.POSITIVE_INFINITY;
    game.time = LEVEL_SECONDS * 99;
    step(game, 1 / 60);

    expect(game.level).toBe(30);
  });

  it("has music: eight bars of A minor, F, C and G, a lead in A minor whose every note fits its bar", () => {
    const { BEAT, SONG, STEPS_PER_BAR } = racer();
    const chords = ["Am", "F", "C", "G"];

    expect([BEAT, STEPS_PER_BAR, SONG.bars]).toStrictEqual([
      140,
      16,
      [...chords, ...chords],
    ]);
    expect(
      chords.map((chord) => SONG.chords[chord].notes.length)
    ).toStrictEqual([4, 4, 4, 4]);
    expect(SONG.lead.length).toBeGreaterThan(40);
    expect(
      SONG.lead.filter(
        ([bar, step, length, note]) =>
          bar < 0 ||
          bar >= SONG.bars.length ||
          step < 0 ||
          length < 1 ||
          step + length > STEPS_PER_BAR ||
          !A_MINOR.has(note % 12)
      )
    ).toStrictEqual([]);
  });

  it("plays its music faster with every level, up to 1.6 times", () => {
    const { tempoAt } = racer();

    expect([tempoAt(0), tempoAt(30)]).toStrictEqual([1, 1.6]);
    expect(tempoAt(5)).toBeCloseTo(1.04 ** 5, 5);
    expect(tempoAt(5)).toBeLessThan(tempoAt(6));
  });
});
