import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as builder from "scripts/buildPacks";
import { type AppManifest, validateManifest } from "utils/apps/manifest";


type Penguin = { vx: number; vy: number; x: number; y: number };
type Hills = { keys: [number, number][] };
type Game = {
  best: number;
  bonus: number;
  combo: number;
  dayLeft: number;
  events: { combo?: number; type: string; x: number; y: number }[];
  grounded: boolean;
  hills: Hills;
  penguin: Penguin;
  perfects: number;
  phase: "over" | "running" | "title";
  score: number;
  time: number;
};
type Input = { hold?: boolean; start?: boolean };
type Song = {
  bars: string[];
  chords: Record<string, { notes: number[]; root: number }>;
  lead: [number, number, number, number][];
};
type PenguinGlide = {
  BEAT: number;
  createGame: (random?: () => number) => Game;
  DAY_SECONDS: number;
  DUSK_SECONDS: number;
  FIRST_DROP: [number, number][];
  FRENZY_COMBO: number;
  groundY: (x: number, hills?: Hills) => number;
  HILL: { band: [number, number]; dx: [number, number]; dy: [number, number] };
  PENGUIN_RADIUS: number;
  PERFECT_ANGLE: number;
  PERFECT_POINTS: number;
  PERFECT_SECONDS: number;
  slopeAt: (x: number, hills?: Hills) => number;
  SONG: Song;
  step: (state: Game, dt: number, input?: Input) => Game;
  STEPS_PER_BAR: number;
  UNITS_A_METRE: number;
};
type Permission = { key: string };

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACK_DIR = join(ROOT, "packs/penguin-glide");
const ICON_SIZES = ["16x16", "32x32", "48x48", "96x96", "144x144"];
const FRAME = 1 / 60;

const readText = (path: string): string =>
  readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const packText = (name: string): string => readText(join(PACK_DIR, name));

const GAME = packText("game.js");
const MANIFEST = JSON.parse(packText("manifest.json")) as AppManifest;
const { PACKS } = builder as unknown as {
  PACKS: Record<string, Record<string, unknown>>;
};
const testWindow = window as unknown as { PenguinGlide?: PenguinGlide };

const seeded = (seed: number): (() => number) => {
  let state = seed;

  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;

    return state / 2 ** 32;
  };
};

const glide = (): PenguinGlide => {
  if (!testWindow.PenguinGlide) throw new Error("game.js gave no PenguinGlide");

  return testWindow.PenguinGlide;
};

const run = (game: Game, seconds: number, input?: Input): string[] => {
  const { step } = glide();
  const events: string[] = [];

  for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) {
    step(game, FRAME, input);
    events.push(...game.events.map(({ type }) => type));
  }

  return events;
};

const running = (seed = 1): Game => {
  const game = glide().createGame(seeded(seed));

  run(game, FRAME, { start: true });

  return game;
};

const findX = (
  game: Game,
  wanted: (slope: number, x: number) => boolean,
  from = 800
): number => {
  const { slopeAt } = glide();

  for (let x = from; x < 40_000; x += 2) {
    if (wanted(slopeAt(x, game.hills), x)) return x;
  }

  throw new Error("no such hill");
};

const onHill = (game: Game, x: number, speed: number): void => {
  const { groundY, PENGUIN_RADIUS, slopeAt } = glide();
  const slope = slopeAt(x, game.hills);
  const length = Math.hypot(1, slope);

  Object.assign(game, {
    grounded: true,
    penguin: {
      vx: speed / length,
      vy: (speed * slope) / length,
      x,
      y: groundY(x, game.hills) - PENGUIN_RADIUS,
    },
  });
};

const speedOf = ({ vx, vy }: Penguin): number => Math.hypot(vx, vy);

describe("the Penguin Glide pack", () => {
  it("has a manifest the OS accepts, ours", () => {
    expect(validateManifest(MANIFEST)).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
    expect([MANIFEST.id, MANIFEST.name, MANIFEST.publisher]).toStrictEqual([
      "penguin-glide",
      "Penguin Glide",
      "Autonomi OS",
    ]);
  });

  it("asks for sound and its own storage only, in one wide window", () => {
    expect(
      (MANIFEST.permissions as Permission[]).map(({ key }) => key)
    ).toStrictEqual(["audio", "storage"]);
    expect(MANIFEST.window).toStrictEqual({
      defaultSize: { height: 560, width: 900 },
      singleton: true,
    });
  });

  it("is built from its own folder with the OS's Penguin Glide icon, at every size", () => {
    expect(PACKS["penguin-glide"]).toStrictEqual({ icon: "penguinglide.webp" });
    expect(
      ICON_SIZES.filter(
        (size) =>
          !existsSync(
            join(ROOT, "public/System/Icons", size, "penguinglide.webp")
          )
      )
    ).toStrictEqual([]);
  });

  it("is published by Autonomi OS, under this repository's licence, with no third-party code", () => {
    const publishing = JSON.parse(
      readText(join(ROOT, "packs/publishing.json"))
    ) as Record<string, { publishedBy?: string }>;

    expect(publishing["penguin-glide"]?.publishedBy).toBe("self");
    expect(packText("LICENSE.txt")).toBe(readText(join(ROOT, "LICENSE")));
    expect(packText("THIRD_PARTY_NOTICES.txt")).toContain(
      "no third-party code"
    );
  });

  it("draws on the canvas the game looks for, and is in the Start Menu's Games", () => {
    const page = packText("index.html");
    const shortcut = readText(
      join(ROOT, "public/Users/Public/Start Menu/Games/Penguin Glide.url")
    );

    expect(
      page.search(/<canvas\s[^>]*id="penguin-glide"/)
    ).toBeGreaterThanOrEqual(0);
    expect(page.search(/<script\s[^>]*src="game\.js"/)).toBeGreaterThan(
      page.search(/<canvas\s/)
    );
    expect(shortcut).toContain("BaseURL=app-penguin-glide");
    expect(shortcut).toContain("IconFile=/System/Icons/penguinglide.webp");
  });
});

describe("the Penguin Glide game", () => {
  beforeAll(() => {
    // eslint-disable-next-line no-eval
    (0, eval)(GAME);
  });

  beforeEach(() => {
    localStorage.clear();
  });

  it("has hills that start with one long downhill, then keys a stride apart stepping up and down in turn within the band, as Tiny Wings' are, round-topped, and differ from game to game", () => {
    const { createGame, FIRST_DROP, HILL, slopeAt } = glide();
    const one = createGame(seeded(2));
    const other = createGame(seeded(3));
    const { keys } = one.hills;
    const steps = keys
      .slice(1, Math.min(41, keys.length - 2))
      .map(([x, y], index) => [
        keys[index + 2][0] - x,
        keys[index + 2][1] - y,
        keys[index + 2][1],
      ]);

    expect([
      keys.slice(0, 2),
      slopeAt(-60, one.hills) > 0.2,
      slopeAt(keys[2][0] / 2, one.hills) > 0.2,
      keys[2][1] > keys[1][1],
    ]).toStrictEqual([FIRST_DROP, true, true, true]);
    expect(
      steps.filter(
        ([dx, dy, y]) =>
          dx < HILL.dx[0] ||
          dx > HILL.dx[1] ||
          Math.abs(dy) > HILL.dy[1] ||
          y < HILL.band[0] ||
          y > HILL.band[1]
      )
    ).toStrictEqual([]);
    expect(
      steps.filter(
        ([, dy], index) =>
          index > 0 &&
          dy !== 0 &&
          Math.sign(dy) === Math.sign(steps[index - 1][1])
      )
    ).toStrictEqual([]);
    expect(
      one.hills.keys
        .slice(0, 30)
        .filter(([x]) => Math.abs(slopeAt(x, one.hills)) > 0.01)
    ).toStrictEqual([]);
    expect(one.hills.keys[4]).not.toStrictEqual(other.hills.keys[4]);
  });

  it("waits at its title with the penguin resting on the first hill", () => {
    const { createGame, groundY, PENGUIN_RADIUS } = glide();
    const game = createGame(seeded(4));

    run(game, 0.5);

    expect([game.phase, game.grounded, game.penguin.x]).toStrictEqual([
      "title",
      true,
      0,
    ]);
    expect(game.penguin.y).toBe(groundY(0, game.hills) - PENGUIN_RADIUS);
  });

  it("starts on a press with the day whole, and slides forward on the snow", () => {
    const { DAY_SECONDS } = glide();
    const game = running(5);

    expect([game.phase, game.dayLeft]).toStrictEqual(["running", DAY_SECONDS]);
    run(game, 1);
    expect(game.penguin.x).toBeGreaterThan(0);
    expect(game.grounded).toBe(true);
    expect(game.dayLeft).toBeCloseTo(DAY_SECONDS - 1, 5);
  });

  it("goes faster down a hill with the dive held than let go", () => {
    const held = running(6);
    const free = running(6);
    const x = findX(held, (slope) => slope > 0.5);

    onHill(held, x, 300);
    onHill(free, x, 300);
    run(held, 0.2, { hold: true });
    run(free, 0.2, { hold: false });

    expect(speedOf(held.penguin)).toBeGreaterThan(speedOf(free.penguin) + 50);
  });

  it("flies off a crest when let go, and hugs the hill over it when held", () => {
    const { slopeAt } = glide();
    const free = running(7);
    const held = running(7);
    const crest = findX(
      free,
      (slope, x) => slope < -0.15 && slopeAt(x + 200, free.hills) > 0.15
    );

    onHill(free, crest, 1500);
    onHill(held, crest, 1500);

    const events = run(free, 0.3, { hold: false });

    run(held, 0.3, { hold: true });

    expect([events.includes("launch"), free.grounded]).toStrictEqual([
      true,
      false,
    ]);
    expect(held.grounded).toBe(true);
  });

  it("lands along the slope for a perfect: the speed kept and a little more, the combo and the daylight up", () => {
    const {
      DAY_SECONDS,
      groundY,
      PENGUIN_RADIUS,
      PERFECT_POINTS,
      PERFECT_SECONDS,
      slopeAt,
    } = glide();
    const game = running(8);
    const x = findX(
      game,
      (slope, at) =>
        slope > 0.6 && slope < 0.8 && slopeAt(at + 8, game.hills) < slope
    );
    const slope = slopeAt(x, game.hills);
    const length = Math.hypot(1, slope);
    const events: string[] = [];

    game.dayLeft = DAY_SECONDS - 10;
    game.grounded = false;
    game.penguin = {
      vx: 800 / length,
      vy: (800 * slope) / length,
      x,
      y: groundY(x, game.hills) - PENGUIN_RADIUS - 1,
    };
    while (!game.grounded && game.time < 1) events.push(...run(game, FRAME));

    expect([events.includes("perfect"), game.combo, game.bonus]).toStrictEqual([
      true,
      1,
      PERFECT_POINTS,
    ]);
    expect(game.dayLeft).toBeCloseTo(
      DAY_SECONDS - 10 - game.time + PERFECT_SECONDS + 0.5,
      3
    );
    expect(speedOf(game.penguin)).toBeGreaterThan(800);
    expect(game.grounded).toBe(true);
  });

  it("lands hard across an uphill: most of the speed lost, the combo gone", () => {
    const { groundY, PENGUIN_RADIUS } = glide();
    const game = running(9);
    const x = findX(game, (slope) => slope < -0.3, 2000);

    game.combo = 3;
    game.grounded = false;
    game.penguin = {
      vx: 200,
      vy: 1200,
      x,
      y: groundY(x, game.hills) - PENGUIN_RADIUS - 4,
    };

    const events = run(game, 0.1);

    expect(events).toContain("thud");
    expect(events).toContain("comboLost");
    expect([game.combo, game.grounded]).toStrictEqual([0, true]);
    expect(speedOf(game.penguin)).toBeLessThan(600);
  });

  it("scores the distance in metres with the perfects' points on top, and ends the run when the sun sets, keeping the best", () => {
    const { PERFECT_POINTS, UNITS_A_METRE } = glide();
    const game = running(10);

    game.bonus = PERFECT_POINTS * 3;
    run(game, 2);
    expect(game.score).toBe(
      Math.floor(game.penguin.x / UNITS_A_METRE) + PERFECT_POINTS * 3
    );

    game.dayLeft = 0.5;

    const events = run(game, 1);

    expect([events.includes("over"), game.phase, game.dayLeft]).toStrictEqual([
      true,
      "over",
      0,
    ]);
    expect([game.best, localStorage.getItem("best")]).toStrictEqual([
      game.score,
      String(game.score),
    ]);
    expect(game.score).toBeGreaterThan(PERFECT_POINTS * 3);
  });

  it("stays on the night's score while the dive is still held, and starts again only on a fresh press", () => {
    const game = running(12);

    game.dayLeft = 0.5;
    run(game, 1, { hold: true });

    const { score } = game;

    run(game, 1, { hold: true });

    expect([game.phase, game.score]).toStrictEqual(["over", score]);

    run(game, FRAME, { start: true });

    expect([game.phase, game.score]).toStrictEqual(["running", 0]);
  });

  it("keeps the penguin on the hills through a whole day of flying and sliding", () => {
    const { groundY, PENGUIN_RADIUS, slopeAt, step } = glide();
    const game = running(11);
    let launches = 0;
    let offHill = 0;
    let farthest = 0;

    while (game.phase === "running") {
      const { penguin } = game;
      const ahead = slopeAt(penguin.x + penguin.vx * 0.25, game.hills);
      const hold = game.grounded
        ? slopeAt(penguin.x, game.hills) > 0.05
        : penguin.vy > 0 && ahead > 0.3;

      step(game, FRAME, { hold });
      launches += game.events.filter(({ type }) => type === "launch").length;
      if (
        game.grounded &&
        Math.abs(
          penguin.y - (groundY(penguin.x, game.hills) - PENGUIN_RADIUS)
        ) > 0.001
      ) {
        offHill += 1;
      }
      if (penguin.x < farthest || !Number.isFinite(penguin.y)) offHill += 1;
      farthest = Math.max(farthest, penguin.x);
    }

    expect([offHill, game.phase]).toStrictEqual([0, "over"]);
    expect(launches).toBeGreaterThan(3);
    expect(game.score).toBeGreaterThan(300);
  });

  it("has music: eight bars of C, G, A minor and F, a lead in C major whose every note fits its bar", () => {
    const { BEAT, SONG, STEPS_PER_BAR } = glide();
    const chords = ["C", "G", "Am", "F"];
    const cMajor = new Set([0, 2, 4, 5, 7, 9, 11]);

    expect([BEAT, STEPS_PER_BAR, SONG.bars]).toStrictEqual([
      120,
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
          !cMajor.has(note % 12)
      )
    ).toStrictEqual([]);
  });

  it("tells of a big launch, the fourth perfect in a row and the dusk, for the sounds", () => {
    const { DUSK_SECONDS, FRENZY_COMBO, groundY, PENGUIN_RADIUS, slopeAt } =
      glide();
    const game = running(13);
    const x = findX(
      game,
      (slope, at) =>
        slope > 0.6 && slope < 0.8 && slopeAt(at + 8, game.hills) < slope
    );
    const slope = slopeAt(x, game.hills);
    const length = Math.hypot(1, slope);

    game.combo = FRENZY_COMBO - 1;
    game.grounded = false;
    game.penguin = {
      vx: 800 / length,
      vy: (800 * slope) / length,
      x,
      y: groundY(x, game.hills) - PENGUIN_RADIUS - 1,
    };

    const events: string[] = [];

    while (!game.grounded && game.time < 1) events.push(...run(game, FRAME));
    expect(events.filter((type) => type === "frenzy")).toStrictEqual([
      "frenzy",
    ]);

    game.dayLeft = DUSK_SECONDS + 0.01;
    expect(run(game, 0.05)).toContain("dusk");
    expect(
      game.events.length === 0 ||
        !game.events.some(({ type }) => type === "dusk")
    ).toBe(true);
  });

  it("reads the best kept from before", () => {
    localStorage.setItem("best", "2468");

    expect(glide().createGame(seeded(12)).best).toBe(2468);
  });
});
