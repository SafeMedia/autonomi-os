
import { type Point } from "utils/desktopFly/fly";

const COLS = 12;
const ROWS = 7;
const DANGER_DECAY_TAU = 70;
const COMFORT_DECAY_TAU = 150;
const FAMILIARITY_TAU_MS = 120_000;
const MAX_OBSERVATIONS = 24;
const MAX_FAMILIAR = 256;
const FORGOTTEN = 0.02;

const clamp = (value: number, lo: number, hi: number): number =>
  Math.min(Math.max(value, lo), hi);

type Observation = {
  at: Point;
  key: string;
  kind: string;
  label: string;
  seenMs: number;
  sightings: number;
};

type Familiarity = {
  count: number;
  lastMs: number;
};

export class FlyMemory {
  public readonly observations: Observation[] = [];

  private readonly danger = new Float32Array(COLS * ROWS);

  private readonly comfort = new Float32Array(COLS * ROWS);

  private readonly familiar = new Map<string, Familiarity>();

  private cell(pos: Point, bounds: Point): number {
    const col = clamp(
      Math.floor(((pos.x + bounds.x / 2) / Math.max(bounds.x, 1)) * COLS),
      0,
      COLS - 1
    );
    const row = clamp(
      Math.floor(((pos.y + bounds.y / 2) / Math.max(bounds.y, 1)) * ROWS),
      0,
      ROWS - 1
    );

    return row * COLS + col;
  }

  public recordThreat(pos: Point, bounds: Point, amount: number): void {
    const i = this.cell(pos, bounds);

    this.danger[i] = clamp(this.danger[i] + amount, 0, 2);
    this.comfort[i] = Math.max(this.comfort[i] - amount, 0);
  }

  public recordCalm(pos: Point, bounds: Point, dt: number): void {
    const i = this.cell(pos, bounds);

    this.comfort[i] = clamp(this.comfort[i] + dt * 0.05, 0, 1);
  }

  public dangerAt(pos: Point, bounds: Point): number {
    return this.danger[this.cell(pos, bounds)];
  }

  public valenceAt(pos: Point, bounds: Point): number {
    const i = this.cell(pos, bounds);

    return this.comfort[i] - this.danger[i];
  }

  public decay(dt: number): void {
    const dDecay = Math.exp(-dt / DANGER_DECAY_TAU);
    const cDecay = Math.exp(-dt / COMFORT_DECAY_TAU);

    for (let i = 0; i < this.danger.length; i += 1) {
      this.danger[i] *= dDecay;
      this.comfort[i] *= cDecay;
    }
  }

  private forgetFaded(nowMs: number): void {
    let oldestKey: string | undefined;
    let oldestMs = Number.POSITIVE_INFINITY;

    this.familiar.forEach(({ count, lastMs }, key) => {
      if (
        count * Math.exp(-(nowMs - lastMs) / FAMILIARITY_TAU_MS) <
        FORGOTTEN
      ) {
        this.familiar.delete(key);
      } else if (lastMs < oldestMs) {
        oldestMs = lastMs;
        oldestKey = key;
      }
    });

    if (this.familiar.size > MAX_FAMILIAR && oldestKey !== undefined) {
      this.familiar.delete(oldestKey);
    }
  }

  public observe(key: string, kind: string, label: string, at: Point): number {
    const nowMs = performance.now();
    const entry = this.familiar.get(key);
    const count = entry
      ? entry.count * Math.exp(-(nowMs - entry.lastMs) / FAMILIARITY_TAU_MS)
      : 0;

    this.familiar.set(key, { count: count + 1, lastMs: nowMs });
    if (this.familiar.size > MAX_FAMILIAR) this.forgetFaded(nowMs);

    const existing = this.observations.find((o) => o.key === key);

    if (existing) {
      existing.at = { ...at };
      existing.seenMs = nowMs;
      existing.sightings += 1;
    } else {
      this.observations.push({
        at: { ...at },
        key,
        kind,
        label,
        seenMs: nowMs,
        sightings: 1,
      });
      if (this.observations.length > MAX_OBSERVATIONS) {
        this.observations.shift();
      }
    }

    return 1 / (1 + count);
  }

  public noveltyOf(key: string): number {
    const entry = this.familiar.get(key);

    if (!entry) return 1;

    const count =
      entry.count *
      Math.exp(-(performance.now() - entry.lastMs) / FAMILIARITY_TAU_MS);

    return 1 / (1 + count);
  }
}
