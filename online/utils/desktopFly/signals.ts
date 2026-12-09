
import { type Lif } from "utils/desktopFly/lif";

export type Signals = {
  arousal: number;
  backward: boolean;
  clock: number;
  compass?: { angle: number; strength: number };
  escape: boolean;
  groomDrive: number;
  lc11: number;
  lc11Bias: number;
  loomBias: number;
  mbApproach: number;
  mbAvoid: number;
  nervous: number;
  sleep: boolean;
  tempo: number;
  turnBias: number;
  walkDrive: number;
  wingDrive: number;
};

const clamp = (value: number, lo: number, hi: number): number =>
  Math.min(Math.max(value, lo), hi);

const CENTRAL_RATE_SCALE = 20;

export class SignalBuilder {
  private dnaBaseline = 0;

  public make(sim: Lif, dt: number): Signals {
    const rates = sim.getRates();
    const diff = rates.dnaL - rates.dnaR;

    this.dnaBaseline += (diff - this.dnaBaseline) * Math.min(dt / 8, 1);

    return {
      arousal: clamp(rates.central / CENTRAL_RATE_SCALE, 0, 1),
      backward: rates.mdn > 8,
      clock: 1,
      escape: sim.consumeGf(),
      groomDrive: rates.groom / 8,
      lc11: clamp(rates.lc11 / 16, 0, 1),
      lc11Bias: clamp((rates.lc11L - rates.lc11R) / 16, -1, 1),
      loomBias: clamp((rates.loomLeft - rates.loomRight) / 8, -1, 1),
      mbApproach: rates.mbApp,
      mbAvoid: rates.mbAvd,
      nervous: clamp(rates.loom / 16, 0, 1),
      sleep: false,
      tempo: 1,
      turnBias: clamp((diff - this.dnaBaseline) * 0.04, -1, 1),
      walkDrive: clamp(rates.fwd / 10, 0, 1.3),
      wingDrive: clamp(rates.escw / 10, 0, 1.3),
    };
  }
}

const CIRCADIAN_POINTS: [number, number][] = [
  [0, 0.25],
  [5, 0.25],
  [8, 1],
  [10, 1],
  [13, 0.55],
  [15, 0.55],
  [17, 1],
  [20, 1],
  [23, 0.3],
  [24, 0.25],
];

export const circadianActivity = (hour: number): number => {
  for (let i = 0; i < CIRCADIAN_POINTS.length - 1; i += 1) {
    const [h0, v0] = CIRCADIAN_POINTS[i];
    const [h1, v1] = CIRCADIAN_POINTS[i + 1];

    if (hour >= h0 && hour <= h1) {
      return v0 + ((v1 - v0) * (hour - h0)) / Math.max(h1 - h0, 0.001);
    }
  }

  return 0.25;
};
