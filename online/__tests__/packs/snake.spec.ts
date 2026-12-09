/**
 * @jest-environment node
 */
/* eslint-disable no-bitwise */
import { readFileSync } from "fs";
import { join } from "path";
import { runInNewContext } from "vm";
import { type AppManifest, validateManifest } from "utils/apps/manifest";


type Rules = {
  memory: WebAssembly.Memory;
  snake_body_ptr: () => number;
  snake_cols: () => number;
  snake_dir: () => number;
  snake_food: () => number;
  snake_init: (seed: number, cols: number, rows: number) => void;
  snake_length: () => number;
  snake_phase: () => number;
  snake_rows: () => number;
  snake_score: () => number;
  snake_start: (difficulty: number) => void;
  snake_step: () => number;
  snake_tick_ms: () => number;
  snake_turn: (dir: number) => number;
};

// eslint-disable-next-line unicorn/prefer-module
const PACK_DIR = join(__dirname, "../../packs/snake");
const UP = 0;
const RIGHT = 1;
const DOWN = 2;
const LEFT = 3;
const DIED = 4;

const rules = async (): Promise<Rules> => {
  const { instance } = await WebAssembly.instantiate(
    readFileSync(join(PACK_DIR, "snake.wasm"))
  );

  return instance.exports as unknown as Rules;
};

const head = (game: Rules): [number, number] => {
  const bytes = new Uint8Array(game.memory.buffer, game.snake_body_ptr(), 2);

  return [bytes[0], bytes[1]];
};

describe("snake's rules, as the pack ships them", () => {
  it("starts a run four cells long in the middle of a 28 x 20 board, heading right", async () => {
    const game = await rules();

    game.snake_init(1, 0, 0);
    game.snake_start(1);

    expect([game.snake_cols(), game.snake_rows()]).toStrictEqual([28, 20]);
    expect([game.snake_phase(), game.snake_length()]).toStrictEqual([1, 4]);
    expect([head(game), game.snake_dir()]).toStrictEqual([[14, 10], RIGHT]);
  });

  it("refuses a turn straight back, and keeps two turns for the coming ticks", async () => {
    const game = await rules();

    game.snake_init(1, 0, 0);
    game.snake_start(1);

    expect(
      [LEFT, RIGHT, UP, LEFT, DOWN].map((dir) => game.snake_turn(dir))
    ).toStrictEqual([0, 0, 1, 1, 0]);

    game.snake_step();
    game.snake_step();

    expect(head(game)).toStrictEqual([13, 9]);
  });

  it("ends the run at the wall", async () => {
    const game = await rules();
    let events = 0;
    let ticks = 0;

    game.snake_init(1, 0, 0);
    game.snake_start(1);
    game.snake_turn(UP);
    while (game.snake_phase() === 1 && ticks < 100) {
      events = game.snake_step();
      ticks += 1;
    }

    expect(events & DIED).toBe(DIED);
    expect(game.snake_phase()).toBe(2);
    expect(ticks).toBe(11);
  });

  it("sets the pace by difficulty: slow, normal and fast", async () => {
    const game = await rules();

    game.snake_init(1, 0, 0);

    expect(
      [0, 1, 2].map((level) => {
        game.snake_start(level);

        return game.snake_tick_ms();
      })
    ).toStrictEqual([160, 120, 85]);
  });

  it("puts the food in the same place for the same seed, never on the snake", async () => {
    const [a, b] = await Promise.all([rules(), rules()]);

    a.snake_init(42, 0, 0);
    b.snake_init(42, 0, 0);
    a.snake_start(1);
    b.snake_start(1);

    const food = a.snake_food();

    const bytes = new Uint8Array(
      a.memory.buffer,
      a.snake_body_ptr(),
      a.snake_length() * 2
    );
    const body = Array.from({ length: a.snake_length() }, (_, i) =>
      String((bytes[i * 2] << 8) | bytes[i * 2 + 1])
    );

    expect(food).toBe(b.snake_food());
    expect(body).not.toContain(String(food));
  });
});

describe("the snake pack", () => {
  it("has a manifest the OS accepts", () => {
    const manifest = JSON.parse(
      readFileSync(join(PACK_DIR, "manifest.json"), "utf8")
    ) as Record<string, unknown>;

    expect(validateManifest(manifest)).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
  });

  it("loads its script without a canvas, doing nothing", () => {
    const errors: string[] = [];

    const run = (): void => {
      runInNewContext(readFileSync(join(PACK_DIR, "game.js"), "utf8"), {
        console: { error: (line: string) => errors.push(line) },
        document: { querySelector: jest.fn() },
        window: {},
      });
    };

    expect(run).not.toThrow();
    expect(errors).toStrictEqual([]);
  });
});
