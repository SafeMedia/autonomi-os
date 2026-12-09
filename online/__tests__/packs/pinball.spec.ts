import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as builder from "scripts/buildPacks";
import { type AppManifest, validateManifest } from "utils/apps/manifest";


type Ball = { r: number; vx: number; vy: number; x: number; y: number };
type Flipper = { angle: number; omega: number; pressed: boolean };
type Segment = { a: [number, number]; b: [number, number]; bank?: number };
type Table = {
  bumpers: { kick: number; r: number; x: number; y: number }[];
  drainY: number;
  flippers: Record<
    "left" | "right",
    { pivot: [number, number]; raised: number; rest: number }
  >;
  lanes: { r: number; x: number; y: number }[];
  targets: Segment[];
  walls: Segment[];
};
type Game = {
  ball: Ball;
  ballNumber: number;
  ballSaveUntil: number;
  bankResetAt: number[];
  best: number;
  events: { type: string; x: number; y: number }[];
  flippers: Record<"left" | "right", Flipper>;
  lanesLit: boolean[];
  message?: { text: string; until: number };
  multiplier: number;
  phase: "over" | "play" | "ready" | "title";
  plunger: { pull: number; pulled: boolean };
  score: number;
  skillLane: number;
  table: Table;
  targetsDown: boolean[];
  tilt: { nudges: number[]; tilted: boolean };
  time: number;
};
type Input = {
  laneChange?: number;
  left?: boolean;
  nudge?: boolean;
  plunger?: boolean;
  right?: boolean;
  start?: boolean;
};
type Pinball = {
  BALL_HOME: { x: number; y: number };
  BALL_SAVE_SECONDS: number;
  BALLS_A_GAME: number;
  createGame: (random?: () => number) => Game;
  createTable: () => Table;
  LAUNCH_MAX: number;
  LAUNCH_MIN: number;
  SCORES: Record<string, number>;
  step: (state: Game, dt: number, input?: Input) => Game;
  TABLE: { height: number; width: number };
};
type Permission = { key: string };

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACK_DIR = join(ROOT, "packs/pinball");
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
const testWindow = window as unknown as { Pinball?: Pinball };

const seeded = (seed: number): (() => number) => {
  let state = seed;

  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;

    return state / 2 ** 32;
  };
};

const pinball = (): Pinball => {
  if (!testWindow.Pinball) throw new Error("game.js gave no Pinball");

  return testWindow.Pinball;
};

const run = (game: Game, seconds: number, input?: Input): string[] => {
  const { step } = pinball();
  const events: string[] = [];

  for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) {
    step(game, FRAME, input);
    events.push(...game.events.map(({ type }) => type));
  }

  return events;
};

const playing = (seed = 1): Game => {
  const { createGame } = pinball();
  const game = createGame(seeded(seed));

  run(game, FRAME, { start: true });
  run(game, 1.5, { plunger: true });
  run(game, FRAME);

  return game;
};

const place = (game: Game, x: number, y: number, vx = 0, vy = 0): void => {
  Object.assign(game.ball, { vx, vy, x, y });
};

describe("the Pinball pack", () => {
  it("has a manifest the OS accepts, ours", () => {
    expect(validateManifest(MANIFEST)).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
    expect([MANIFEST.id, MANIFEST.name, MANIFEST.publisher]).toStrictEqual([
      "pinball",
      "Pinball",
      "Autonomi OS",
    ]);
  });

  it("asks for sound and its own storage only, and no engine hooks", () => {
    expect(
      (MANIFEST.permissions as Permission[]).map(({ key }) => key)
    ).toStrictEqual(["audio", "storage"]);
    expect(
      (MANIFEST as AppManifest & { bootstrap?: unknown; eval?: unknown }).eval
    ).toBeUndefined();
    expect(MANIFEST.window).toStrictEqual({
      defaultSize: { height: 820, width: 470 },
      singleton: true,
    });
  });

  it("is built from its own folder with the OS's Pinball icon, the engine and its scripts gone", () => {
    expect(PACKS.pinball).toStrictEqual({ icon: "pinball.webp" });
    expect(
      ICON_SIZES.filter(
        (size) =>
          !existsSync(join(ROOT, "public/System/Icons", size, "pinball.webp"))
      )
    ).toStrictEqual([]);
    expect(
      [
        "apps/SpaceCadet",
        "scripts/buildSpaceCadet.js",
        "textures/space-cadet",
        "packs/pinball/CHANGES.txt",
      ].filter((path) => existsSync(join(ROOT, path)))
    ).toStrictEqual([]);
  });

  it("is published by Autonomi OS, under this repository's licence, with no third-party code", () => {
    const publishing = JSON.parse(
      readText(join(ROOT, "packs/publishing.json"))
    ) as Record<string, { publishedBy?: string }>;

    expect(publishing.pinball?.publishedBy).toBe("self");
    expect(packText("LICENSE.txt")).toBe(readText(join(ROOT, "LICENSE")));
    expect(packText("THIRD_PARTY_NOTICES.txt")).toContain(
      "no third-party code"
    );
  });

  it("draws on the canvas the game looks for, and is in the Start Menu's Games", () => {
    const page = packText("index.html");
    const shortcut = readText(
      join(ROOT, "public/Users/Public/Start Menu/Games/Pinball.url")
    );

    expect(page.search(/<canvas\s[^>]*id="pinball"/)).toBeGreaterThanOrEqual(0);
    expect(page.search(/<script\s[^>]*src="game\.js"/)).toBeGreaterThan(
      page.search(/<canvas\s/)
    );
    expect(shortcut).toContain("BaseURL=app-pinball");
    expect(shortcut).toContain("IconFile=/System/Icons/pinball.webp");
  });
});

describe("the Pinball game", () => {
  beforeAll(() => {
    // eslint-disable-next-line no-eval
    (0, eval)(GAME);
  });

  beforeEach(() => {
    localStorage.clear();
  });

  it("waits at its title with the ball at home, the first of three balls, and no best yet", () => {
    const { BALL_HOME, BALLS_A_GAME, createGame } = pinball();
    const game = createGame(seeded(2));

    run(game, 0.5);

    expect([
      game.phase,
      game.ballNumber,
      game.best,
      BALLS_A_GAME,
    ]).toStrictEqual(["title", 1, 0, 3]);
    expect([game.ball.x, game.ball.y]).toStrictEqual([
      BALL_HOME.x,
      BALL_HOME.y,
    ]);
  });

  it("starts on a press and holds the ball at home until the plunger, pulled, is let go: the longer the pull, the faster the launch", () => {
    const { BALL_HOME, createGame, LAUNCH_MAX, LAUNCH_MIN } = pinball();
    const short = createGame(seeded(3));

    run(short, FRAME, { start: true });
    run(short, 1, { plunger: true });

    expect([short.phase, short.ball.y]).toStrictEqual(["ready", BALL_HOME.y]);

    run(short, FRAME);

    const long = playing(3);

    expect(short.phase).toBe("play");
    expect(short.ball.vy).toBeLessThan(-LAUNCH_MIN + 60);
    expect(long.ball.vy).toBeLessThan(short.ball.vy);
    expect(long.ball.vy).toBeGreaterThan(-LAUNCH_MAX - 60);
  });

  it("raises a flipper while its key is held and drops it after", () => {
    const game = playing(4);
    const { left, right } = game.table.flippers;

    run(game, 0.2, { left: true });
    expect(game.flippers.left.angle).toBe(left.raised);
    expect(game.flippers.right.angle).toBe(right.rest);
    run(game, 0.2, { right: true });
    expect(game.flippers.left.angle).toBe(left.rest);
    expect(game.flippers.right.angle).toBe(right.raised);
  });

  it("keeps the ball on the table through a long game, whatever the flippers do", () => {
    const { createGame, step, TABLE } = pinball();
    const random = seeded(5);
    const game = createGame(random);
    let outside = 0;
    let launches = 0;

    run(game, FRAME, { start: true });
    for (let frame = 0; frame < 120 * 60 && game.phase !== "over"; frame += 1) {
      const { ball } = game;
      const low = ball.y > 560;

      step(game, FRAME, {
        left: low && ball.x < 200 && random() < 0.9,
        nudge: random() < 0.003,
        plunger: game.phase === "ready" && random() < 0.7,
        right: low && ball.x >= 200 && random() < 0.9,
      });
      launches += game.events.filter(({ type }) => type === "launch").length;
      if (
        !Number.isFinite(ball.x) ||
        !Number.isFinite(ball.y) ||
        ball.x < 11 ||
        ball.x > TABLE.width - 11 ||
        ball.y < 0
      ) {
        outside += 1;
      }
    }

    expect(outside).toBe(0);
    expect(launches).toBeGreaterThan(0);
    expect(game.score).toBeGreaterThan(0);
  });

  it("pops the ball off a bumper, scoring it", () => {
    const { SCORES } = pinball();
    const game = playing(6);
    const [bumper] = game.table.bumpers;

    place(game, bumper.x, bumper.y - bumper.r - game.ball.r + 1, 0, 50);

    const events = run(game, FRAME);

    expect(events).toContain("bumper");
    expect(game.ball.vy).toBeLessThan(-500);
    expect(game.score).toBe(SCORES.bumper);
  });

  it("drops a target when hit; the whole bank down scores its bonus and stands up again", () => {
    const { SCORES } = pinball();
    const game = playing(7);

    place(game, 70, 311, -300, 0);
    run(game, 0.05);

    expect(game.targetsDown[0]).toBe(true);
    expect(game.score).toBe(SCORES.target);

    game.targetsDown = [false, true, true, false, false, false];
    place(game, 70, 311, -300, 0);

    const events = run(game, 0.05);

    expect([events.includes("bank"), game.score]).toStrictEqual([
      true,
      SCORES.target * 2 + SCORES.bank,
    ]);
    place(game, 200, 300, 0, 0);
    run(game, 2);
    expect(game.targetsDown.slice(0, 3)).toStrictEqual([false, false, false]);
  });

  it("lights a lane rolled over, the flashing one at launch the skill shot, and the three lit together raise the multiplier", () => {
    const { SCORES } = pinball();
    const game = playing(8);
    const [, lane, third] = game.table.lanes;

    game.skillLane = 1;
    place(game, lane.x, lane.y - 5, 0, 0);

    const events = run(game, FRAME);

    expect([events.includes("skill"), game.score, game.lanesLit]).toStrictEqual(
      [true, SCORES.skill, [false, true, false]]
    );

    game.lanesLit = [true, true, false];
    place(game, third.x, third.y - 5, 0, 0);
    run(game, FRAME);

    expect([game.multiplier, game.lanesLit]).toStrictEqual([
      2,
      [false, false, false],
    ]);
  });

  it("moves the lit lanes along on a flipper's press, the lane change", () => {
    const game = playing(9);

    game.lanesLit = [true, false, false];
    run(game, FRAME, { laneChange: 1 });
    expect(game.lanesLit).toStrictEqual([false, true, false]);
    run(game, FRAME, { laneChange: -1 });
    run(game, FRAME, { laneChange: -1 });
    expect(game.lanesLit).toStrictEqual([false, false, true]);
  });

  it("gives a ball lost soon after its launch back, then counts the balls: the third lost ends the game and keeps the best", () => {
    const { TABLE } = pinball();
    const game = playing(10);
    const drainAt = (): string[] => {
      place(game, 200, TABLE.height + 20, 0, 100);

      return run(game, FRAME);
    };

    expect([
      drainAt().includes("save"),
      game.phase,
      game.ballNumber,
    ]).toStrictEqual([true, "ready", 1]);

    game.score = 4321;
    for (let ball = 2; ball <= 4; ball += 1) {
      run(game, 1.5, { plunger: true });
      run(game, FRAME);
      game.ballSaveUntil = 0;
      drainAt();
    }

    expect([game.phase, game.best, localStorage.getItem("best")]).toStrictEqual(
      ["over", 4321, "4321"]
    );
  });

  it("tilts on the third nudge in a row: the flippers dead, nothing scored and no bonus or save when the ball is lost", () => {
    const { SCORES, TABLE } = pinball();
    const game = playing(11);
    const { left } = game.table.flippers;

    run(game, FRAME, { nudge: true });
    run(game, FRAME, { nudge: true });
    expect(game.tilt.tilted).toBe(false);
    run(game, FRAME, { nudge: true });
    run(game, 0.3, { left: true });
    expect([game.tilt.tilted, game.flippers.left.angle]).toStrictEqual([
      true,
      left.rest,
    ]);

    const [bumper] = game.table.bumpers;

    place(game, bumper.x, bumper.y - bumper.r - game.ball.r + 1, 0, 50);
    run(game, FRAME);
    expect(game.score).toBe(0);

    game.ballSaveUntil = game.time + 5;
    game.multiplier = 3;
    game.targetsDown = [true, true, false, false, false, false];
    place(game, 200, TABLE.height + 20, 0, 100);
    run(game, FRAME);
    expect([
      game.tilt.tilted,
      game.ballNumber,
      game.score,
      SCORES.bumper > 0,
    ]).toStrictEqual([false, 2, 0, true]);
  });

  it("reads the best kept from before", () => {
    localStorage.setItem("best", "9876");

    expect(pinball().createGame(seeded(12)).best).toBe(9876);
  });
});
