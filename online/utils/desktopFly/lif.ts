/* eslint-disable max-classes-per-file */

import {
  type Circuit,
  isCompass,
  isLooming,
  Role,
  Side,
} from "utils/desktopFly/circuit";
import { Rng } from "utils/desktopFly/rng";

const DECAY = 0.9512;
const THRESHOLD = 1;
const REFRACTORY_MS = 2;
const WEIGHT_SCALE = 0.00035;

const P_NOISE = 0.0022;
const NOISE_KICK = 0.42;
const LOOM_GAIN = 0.3;
const RATE_ALPHA = 1 / 120;
const V_FLOOR = -2;

const INH_DELAY_MS = 4;
const INH_SLOTS = INH_DELAY_MS + 1;

const GAP_JUNCTION_BOOST = 2;

const ADAPT_KICK = 0.4;
const ADAPT_DECAY = 0.9876;

const CX_EXC_GAIN = 10;
const CX_INH_GAIN = 12;
const CX_PENPEN_DAMP = 0.3;
const CX_D7D7_DAMP = 0.5;
const EPG_BASELINE = 0.035;
const PEN_BASELINE = 0.03;
const D7_BASELINE = 0.03;
const PEG_BASELINE = 0.03;
const ROT_GAIN = 0.35;
const ROT_MAX = 8;

const LC_BASELINE = 0.004;
const SMALL_OBJ_GAIN = 0.25;

const KC_BASELINE = 0.002;
const MBON_BASELINE = 0.03;
const DAN_BASELINE = 0.004;
const MBAUX_BASELINE = 0.02;
const MB_KC_GAIN = 10;
const PN_KC_GAIN = 24;
const PN_BASELINE = 0.004;
const DAN_NORM = 40;
const MB_LEARN_RATE = 0.3;
const MB_W_FLOOR = 0.15;
const MB_RECOVER = 0.0001;
const MB_PLAST_INTERVAL_MS = 50;
const ELIG_DECAY = 0.99967;
const ELIG_RENORM = 1e-6;
const DAN_ACCUM_DECAY = 0.98;

const BURST_MS = 400;
const BURST_NOISE_FACTOR = 6;
const FIRST_BURST_MS = 12_000;
const BURST_GAP_MIN_MS = 15_000;
const BURST_GAP_MAX_MS = 40_000;

const TWO_PI = Math.PI * 2;

const hz = (count: number, pop: number): number =>
  (count * 1000) / Math.max(pop, 1);

const ema = (current: number, target: number): number =>
  current + (target - current) * RATE_ALPHA;

type Stim = {
  idx: Int32Array | number[];
  strength: number;
  untilMs: number;
};

type Groups = {
  ascend: Int32Array;
  dnaL: Int32Array;
  dnaR: Int32Array;
  epg: Int32Array;
  escw: Int32Array;
  fwd: Int32Array;
  gf: Int32Array;
  groom: Int32Array;
  kc: Int32Array;
  lc11L: Int32Array;
  lc11R: Int32Array;
  loomLeft: Int32Array;
  loomRight: Int32Array;
  mbonApp: Int32Array;
  mbonAvd: Int32Array;
  mdn: Int32Array;
  pam: Int32Array;
  penL: Int32Array;
  penR: Int32Array;
  pfn: Int32Array;
  pn: Int32Array;
  ppl1: Int32Array;
  sens: Int32Array;
};

type GroupLists = Record<keyof Groups, number[]>;

type Rates = {
  central: number;
  dnaL: number;
  dnaR: number;
  escw: number;
  fwd: number;
  groom: number;
  lc11: number;
  lc11L: number;
  lc11R: number;
  loom: number;
  loomLeft: number;
  loomRight: number;
  mbApp: number;
  mbAvd: number;
  mdn: number;
  pop: number;
};

export const patternFor = (
  cells: Int32Array | number[],
  key: string,
  salt: number,
  oneIn = 4
): number[] => {
  /* eslint-disable no-bitwise */
  const out: number[] = [];
  let base = 2_166_136_261 ^ salt;

  for (let c = 0; c < key.length; c += 1) {
    base ^= key.codePointAt(c) ?? 0;
    base = Math.imul(base, 16_777_619);
  }
  cells.forEach((cell: number, k: number) => {
    let h = base ^ k;

    h = Math.imul(h ^ (h >>> 15), 2_246_822_519);
    h ^= h >>> 13;
    if ((h >>> 0) % oneIn === 0) out.push(cell);
  });

  return out;
  /* eslint-enable no-bitwise */
};

export type Inputs = {
  activityScale: number;
  airPuff: number;
  gaitDrive: number;
  gaitPhase: number;
  loomL: number;
  loomR: number;
  rotation: number;
  sensoryGate: number;
  smallObjL: number;
  smallObjR: number;
};

export class CompiledCircuit {
  public readonly n: number;

  public readonly roles: Uint8Array;

  public readonly sides: Uint8Array;

  public readonly rowStart: Uint32Array;

  public readonly colIdx: Uint32Array;

  public readonly wBase: Float32Array;

  public readonly imm: Uint8Array;

  public readonly isLoomNeuron: Uint8Array;

  public readonly groups: Groups;

  public readonly epgAngles: Float64Array;

  public readonly epgIndexOf: Int32Array;

  public readonly kcIndexOf: Int32Array;

  public readonly dnaIsLeft: Uint8Array;

  public readonly plSlot: Uint32Array;

  public readonly plKc: Int32Array;

  public readonly plAvd: Uint8Array;

  public readonly plBase: Float32Array;

  public readonly baselineTemplate: Float32Array;

  public readonly jitteredBaseline: Int32Array;

  public readonly noiseExempt: Uint8Array;

  public constructor(circuit: Circuit) {
    const { edgeCount, edgePost, edgePre, edgeSyn, neurons } = circuit;
    const n = neurons.length;
    const roles = new Uint8Array(n);
    const sides = new Uint8Array(n);
    const lists: GroupLists = {
      ascend: [],
      dnaL: [],
      dnaR: [],
      epg: [],
      escw: [],
      fwd: [],
      gf: [],
      groom: [],
      kc: [],
      lc11L: [],
      lc11R: [],
      loomLeft: [],
      loomRight: [],
      mbonApp: [],
      mbonAvd: [],
      mdn: [],
      pam: [],
      penL: [],
      penR: [],
      pfn: [],
      pn: [],
      ppl1: [],
      sens: [],
    };
    const epgAngles: number[] = [];
    const jittered: number[] = [];
    const baseline = new Float32Array(n);

    neurons.forEach(({ angle, cellType, role, side }, i) => {
      roles[i] = role;
      sides[i] = side;
      switch (role) {
        case Role.Lc4:
        case Role.Lc6:
        case Role.Lc16:
        case Role.Lplc2:
          if (side === Side.Left) lists.loomLeft.push(i);
          else lists.loomRight.push(i);
          baseline[i] = 0.004;
          break;
        case Role.Gf:
          lists.gf.push(i);
          baseline[i] = 0.002;
          break;
        case Role.Dna01:
        case Role.Dna02:
          if (side === Side.Left) lists.dnaL.push(i);
          else lists.dnaR.push(i);
          baseline[i] = 0.036;
          break;
        case Role.Mdn:
          lists.mdn.push(i);
          baseline[i] = 0.036;
          break;
        case Role.Dnp09:
          lists.fwd.push(i);
          baseline[i] = 0.038;
          break;
        case Role.Dng11:
          lists.groom.push(i);
          baseline[i] = 0.036;
          break;
        case Role.Escw:
          lists.escw.push(i);
          baseline[i] = 0.036;
          break;
        case Role.Epg:
          if (angle !== undefined) {
            lists.epg.push(i);
            epgAngles.push(angle);
          }
          baseline[i] = EPG_BASELINE;
          break;
        case Role.Pen:
          if (side === Side.Left) lists.penL.push(i);
          else lists.penR.push(i);
          baseline[i] = PEN_BASELINE;
          break;
        case Role.Delta7:
          baseline[i] = D7_BASELINE;
          break;
        case Role.Peg:
          baseline[i] = PEG_BASELINE;
          break;
        case Role.Lc11:
          if (side === Side.Left) lists.lc11L.push(i);
          else lists.lc11R.push(i);
          baseline[i] = LC_BASELINE;
          break;
        case Role.Lc10a:
          baseline[i] = LC_BASELINE;
          break;
        case Role.Kc:
          lists.kc.push(i);
          baseline[i] = KC_BASELINE;
          break;
        case Role.Mbon:
          if (side === Side.Left) lists.mbonApp.push(i);
          else lists.mbonAvd.push(i);
          baseline[i] = MBON_BASELINE;
          break;
        case Role.Ppl1:
          lists.ppl1.push(i);
          baseline[i] = DAN_BASELINE;
          break;
        case Role.Pam:
          lists.pam.push(i);
          baseline[i] = DAN_BASELINE;
          break;
        case Role.Pn:
          lists.pn.push(i);
          baseline[i] = PN_BASELINE;
          break;
        case Role.Pfn:
          lists.pfn.push(i);
          baseline[i] = 0.03;
          break;
        case Role.Hdb:
          baseline[i] = 0.03;
          break;
        case Role.Mbaux:
          baseline[i] = MBAUX_BASELINE;
          break;
        default:
          if (cellType === "ascending") lists.ascend.push(i);
          else if (cellType === "sensory") lists.sens.push(i);
          jittered.push(i);
      }
    });

    const groups = Object.fromEntries(
      Object.entries(lists).map(([key, value]) => [key, Int32Array.from(value)])
    ) as Groups;

    const isLoomNeuron = new Uint8Array(n);

    groups.loomLeft.forEach((i) => {
      isLoomNeuron[i] = 1;
    });
    groups.loomRight.forEach((i) => {
      isLoomNeuron[i] = 1;
    });

    const dnaIsLeft = new Uint8Array(n);

    groups.dnaL.forEach((i) => {
      dnaIsLeft[i] = 1;
    });

    const kcIndexOf = new Int32Array(n).fill(-1);

    groups.kc.forEach((i, k) => {
      kcIndexOf[i] = k;
    });

    const epgIndexOf = new Int32Array(n).fill(-1);

    groups.epg.forEach((i, k) => {
      epgIndexOf[i] = k;
    });

    const weights = new Float32Array(edgeCount);
    const immediate = new Uint8Array(edgeCount);
    const counts = new Uint32Array(n);
    let kept = 0;

    for (let e = 0; e < edgeCount; e += 1) {
      const pre = edgePre[e];
      const post = edgePost[e];
      const rPre = roles[pre] as Role;
      const rPost = roles[post] as Role;
      let weight = edgeSyn[e] * WEIGHT_SCALE;

      if ((rPre === Role.Ppl1 || rPre === Role.Pam) && rPost === Role.Kc) {
        weight = 0;
      } else {
        const electrical =
          isLooming(rPre) ||
          (rPre === Role.Other && neurons[pre].cellType === "sensory");

        if (electrical && rPost === Role.Gf) weight *= GAP_JUNCTION_BOOST;
        if (isCompass(rPre) && isCompass(rPost)) {
          if (weight < 0) {
            weight *=
              rPre === Role.Delta7 && rPost === Role.Delta7
                ? CX_INH_GAIN * CX_D7D7_DAMP
                : CX_INH_GAIN;
            immediate[e] = 1;
          } else {
            weight *=
              rPre === Role.Pen && rPost === Role.Pen
                ? CX_EXC_GAIN * CX_PENPEN_DAMP
                : CX_EXC_GAIN;
          }
        }
        if (rPre === Role.Pn && rPost === Role.Kc && weight > 0) {
          weight *= PN_KC_GAIN;
        }
        if (rPre === Role.Kc && rPost === Role.Mbon && weight > 0) {
          weight *= MB_KC_GAIN;
        }
      }

      weights[e] = weight;
      if (weight !== 0) {
        counts[pre] += 1;
        kept += 1;
      }
    }

    const rowStart = new Uint32Array(n + 1);

    for (let i = 0; i < n; i += 1) rowStart[i + 1] = rowStart[i] + counts[i];

    const colIdx = new Uint32Array(kept);
    const wBase = new Float32Array(kept);
    const imm = new Uint8Array(kept);
    const fill = rowStart.slice(0, n);
    const plSlot: number[] = [];
    const plKc: number[] = [];
    const plAvd: number[] = [];
    const plBase: number[] = [];

    for (let e = 0; e < edgeCount; e += 1) {
      const weight = weights[e];

      if (weight !== 0) {
        const pre = edgePre[e];
        const post = edgePost[e];
        const slot = fill[pre];

        if (
          (roles[pre] as Role) === Role.Kc &&
          (roles[post] as Role) === Role.Mbon &&
          weight > 0
        ) {
          plSlot.push(slot);
          plKc.push(kcIndexOf[pre]);
          plAvd.push(sides[post] === Side.Right ? 1 : 0);
          plBase.push(weight);
        }
        colIdx[slot] = post;
        wBase[slot] = weight;
        imm[slot] = immediate[e];
        fill[pre] = slot + 1;
      }
    }

    this.n = n;
    this.roles = roles;
    this.sides = sides;
    this.rowStart = rowStart;
    this.colIdx = colIdx;
    this.wBase = wBase;
    this.imm = imm;
    this.isLoomNeuron = isLoomNeuron;
    this.groups = groups;
    this.epgAngles = Float64Array.from(epgAngles);
    this.epgIndexOf = epgIndexOf;
    this.kcIndexOf = kcIndexOf;
    this.dnaIsLeft = dnaIsLeft;
    this.plSlot = Uint32Array.from(plSlot);
    this.plKc = Int32Array.from(plKc);
    this.plAvd = Uint8Array.from(plAvd);
    this.plBase = Float32Array.from(plBase);
    this.baselineTemplate = baseline;
    this.jitteredBaseline = Int32Array.from(jittered);

    const noiseExempt = new Uint8Array(n);

    groups.gf.forEach((i) => {
      noiseExempt[i] = 1;
    });
    this.noiseExempt = noiseExempt;
  }
}

export class Lif {
  public inputs: Inputs = {
    activityScale: 1,
    airPuff: 0,
    gaitDrive: 0,
    gaitPhase: 0,
    loomL: 0,
    loomR: 0,
    rotation: 0,
    sensoryGate: 1,
    smallObjL: 0,
    smallObjR: 0,
  };

  private readonly c: CompiledCircuit;

  private readonly n: number;

  private readonly v: Float32Array;

  private readonly refr: Float32Array;

  private readonly adapt: Float32Array;

  private readonly baseline: Float32Array;

  private readonly sb: Float32Array;

  private sbScale = -1;

  private readonly w: Float32Array;

  private readonly epgRate: Float32Array;

  private readonly elig: Float32Array;

  private eligScale = 1;

  private adaptLive = false;

  private readonly plDirty: Uint8Array;

  private readonly dirtyList: Uint32Array;

  private dirtyCount = 0;

  private punishAcc = 0;

  private rewardAcc = 0;

  private readonly ascendPhase: Float32Array;

  private readonly spiked: Int32Array;

  private spikeCount = 0;

  private readonly epgFired: Uint8Array;

  private readonly rates: Rates = {
    central: 0,
    dnaL: 0,
    dnaR: 0,
    escw: 0,
    fwd: 0,
    groom: 0,
    lc11: 0,
    lc11L: 0,
    lc11R: 0,
    loom: 0,
    loomLeft: 0,
    loomRight: 0,
    mbApp: 0,
    mbAvd: 0,
    mdn: 0,
    pop: 0,
  };

  private gfLatch = false;

  private simMs = 0;

  private readonly inhQueue: Float32Array[];

  private readonly inhTouched: Int32Array[];

  private readonly inhCount: Int32Array;

  private qHead = 0;

  private burstUntil = 0;

  private burstNext = FIRST_BURST_MS;

  private stims: Stim[] = [];

  private readonly rng: Rng;

  public constructor(compiled: CompiledCircuit, seed: number) {
    const { groups, n } = compiled;
    const rng = new Rng(seed);

    this.c = compiled;
    this.n = n;
    this.rng = rng;
    this.v = new Float32Array(n);
    this.refr = new Float32Array(n);
    this.adapt = new Float32Array(n);
    this.spiked = new Int32Array(n);
    this.epgRate = new Float32Array(compiled.epgAngles.length);
    this.epgFired = new Uint8Array(compiled.epgAngles.length);
    this.elig = new Float32Array(groups.kc.length);
    this.w = new Float32Array(compiled.wBase);
    this.plDirty = new Uint8Array(compiled.plSlot.length);
    this.dirtyList = new Uint32Array(compiled.plSlot.length);
    this.ascendPhase = Float32Array.from({ length: groups.ascend.length }, () =>
      rng.range(0, TWO_PI)
    );
    this.baseline = new Float32Array(compiled.baselineTemplate);
    compiled.jitteredBaseline.forEach((i) => {
      this.baseline[i] = rng.range(0.01, 0.07);
    });
    this.sb = new Float32Array(n);
    this.inhQueue = Array.from(
      { length: INH_SLOTS },
      () => new Float32Array(n)
    );
    this.inhTouched = Array.from(
      { length: INH_SLOTS },
      () => new Int32Array(n)
    );
    this.inhCount = new Int32Array(INH_SLOTS);

    if (groups.epg.length > 0) {
      const theta = rng.range(-Math.PI, Math.PI);
      const { epgAngles } = compiled;
      const arc: number[] = [];

      groups.epg.forEach((i, k) => {
        if (Math.cos(epgAngles[k] - theta) > 0.4) arc.push(i);
      });

      this.stimulate(arc, 0.1, 250);
    }
  }

  public get neuronCount(): number {
    return this.n;
  }

  public getGroups(): Groups {
    return this.c.groups;
  }

  public getRates(): Rates {
    return this.rates;
  }

  public consumeGf(): boolean {
    const fired = this.gfLatch;

    this.gfLatch = false;

    return fired;
  }

  public stimulate(
    indices: Int32Array | number[],
    strength: number,
    durationMs: number
  ): void {
    if (indices.length === 0) return;

    this.stims.push({
      idx: indices,
      strength,
      untilMs: this.simMs + durationMs,
    });
    if (this.stims.length > 8) this.stims.shift();
  }

  public step(ms: number): void {
    for (let i = 0; i < ms; i += 1) this.stepOneMs();
  }

  private applyPlasticity(): void {
    const punish = Math.min(this.punishAcc / DAN_NORM, 1);
    const reward = Math.min(this.rewardAcc / DAN_NORM, 1);
    const { elig, eligScale: scale, w } = this;
    const { plAvd, plBase, plKc, plSlot } = this.c;

    if (punish > 0.05 || reward > 0.05) {
      for (let e = 0; e < plSlot.length; e += 1) {
        const drive = plAvd[e] === 1 ? reward : punish;

        if (drive > 0.05) {
          const el = elig[plKc[e]] * scale;

          if (el > 0.3) {
            const slot = plSlot[e];
            const base = plBase[e];

            w[slot] = Math.max(
              w[slot] * (1 - MB_LEARN_RATE * drive * el),
              base * MB_W_FLOOR
            );
            if (this.plDirty[e] === 0) {
              this.plDirty[e] = 1;
              this.dirtyList[this.dirtyCount] = e;
              this.dirtyCount += 1;
            }
          }
        }
      }
    }

    const { dirtyList, plDirty } = this;
    let live = 0;

    for (let d = 0; d < this.dirtyCount; d += 1) {
      const e = dirtyList[d];
      const slot = plSlot[e];
      const base = plBase[e];
      const next = w[slot] + (base - w[slot]) * MB_RECOVER;

      if (Math.abs(base - next) < Math.abs(base) * 1e-4) {
        w[slot] = base;
        plDirty[e] = 0;
      } else {
        w[slot] = next;
        dirtyList[live] = e;
        live += 1;
      }
    }
    this.dirtyCount = live;
  }

  private renormaliseEligibility(): void {
    const { elig, eligScale } = this;

    for (let k = 0; k < elig.length; k += 1) elig[k] *= eligScale;
    this.eligScale = 1;
  }

  public eligibility(k: number): number {
    return this.elig[k] * this.eligScale;
  }

  private stepOneMs(): void {
    this.simMs += 1;

    const now = this.simMs;

    if (this.stims.some(({ untilMs }) => now >= untilMs)) {
      this.stims = this.stims.filter(({ untilMs }) => now < untilMs);
    }

    if (now >= this.burstNext) {
      this.burstUntil = now + BURST_MS;
      this.burstNext =
        now + this.rng.rangeInt(BURST_GAP_MIN_MS, BURST_GAP_MAX_MS);
    }

    const { inputs, n, refr, rng, sb, v } = this;
    const p =
      (now < this.burstUntil ? P_NOISE * BURST_NOISE_FACTOR : P_NOISE) *
      inputs.activityScale;
    const scale = inputs.activityScale;

    if (scale !== this.sbScale) {
      const { baseline } = this;

      for (let i = 0; i < n; i += 1) sb[i] = baseline[i] * scale;
      this.sbScale = scale;
    }

    if (now === 1) {
      for (let i = 0; i < n; i += 1) {
        if (refr[i] > 0) {
          refr[i] -= 1;
          v[i] *= DECAY;
        } else {
          v[i] = v[i] * DECAY + sb[i];
        }
      }
    }

    if (p > 0) {
      const { noiseExempt } = this.c;
      const lnq = Math.log(1 - p);
      let i = Math.floor(Math.log(1 - rng.float()) / lnq);

      while (i < n) {
        if (refr[i] <= 0 && noiseExempt[i] === 0) v[i] += NOISE_KICK;
        i += 1 + Math.floor(Math.log(1 - rng.float()) / lnq);
      }
    }

    const { groups } = this.c;

    if (inputs.loomL > 0.001) {
      const d = inputs.loomL * LOOM_GAIN * inputs.sensoryGate;

      groups.loomLeft.forEach((i) => {
        v[i] += d;
      });
    }
    if (inputs.loomR > 0.001) {
      const d = inputs.loomR * LOOM_GAIN * inputs.sensoryGate;

      groups.loomRight.forEach((i) => {
        v[i] += d;
      });
    }
    if (inputs.gaitDrive > 0.001) {
      const ph = inputs.gaitPhase * TWO_PI;

      groups.ascend.forEach((i, k) => {
        v[i] +=
          inputs.gaitDrive *
          0.09 *
          (0.5 + 0.5 * Math.sin(ph + this.ascendPhase[k]));
      });

      const pfnDrive = inputs.gaitDrive * 0.02;

      groups.pfn.forEach((i) => {
        v[i] += pfnDrive;
      });
    }
    if (inputs.airPuff > 0.001) {
      const d = inputs.airPuff * 0.12 * inputs.sensoryGate;

      groups.sens.forEach((i) => {
        v[i] += d;
      });
    }
    if (Math.abs(inputs.rotation) > 0.001) {
      const d =
        Math.min(Math.abs(inputs.rotation), ROT_MAX) *
        ROT_GAIN *
        inputs.activityScale;
      const turn = inputs.rotation > 0 ? groups.penR : groups.penL;
      const other = inputs.rotation > 0 ? groups.penL : groups.penR;

      turn.forEach((i) => {
        v[i] += d;
      });
      other.forEach((i) => {
        v[i] = Math.max(v[i] - d * 0.6, V_FLOOR);
      });
    }
    if (inputs.smallObjL > 0.001) {
      const d = inputs.smallObjL * SMALL_OBJ_GAIN * inputs.sensoryGate;

      groups.lc11L.forEach((i) => {
        v[i] += d;
      });
    }
    if (inputs.smallObjR > 0.001) {
      const d = inputs.smallObjR * SMALL_OBJ_GAIN * inputs.sensoryGate;

      groups.lc11R.forEach((i) => {
        v[i] += d;
      });
    }
    this.eligScale *= ELIG_DECAY;
    if (this.eligScale < ELIG_RENORM) this.renormaliseEligibility();
    this.punishAcc *= DAN_ACCUM_DECAY;
    this.rewardAcc *= DAN_ACCUM_DECAY;
    if (now % MB_PLAST_INTERVAL_MS === 0) this.applyPlasticity();
    this.stims.forEach(({ idx, strength }) => {
      idx.forEach((i) => {
        v[i] += strength;
      });
    });

    const slot = this.inhQueue[this.qHead];
    const touched = this.inhTouched[this.qHead];
    const nTouched = this.inhCount[this.qHead];

    for (let t = 0; t < nTouched; t += 1) {
      const i = touched[t];

      if (slot[i] !== 0) {
        v[i] = Math.max(v[i] + slot[i], V_FLOOR);
        slot[i] = 0;
      }
    }
    this.inhCount[this.qHead] = 0;

    const { isLoomNeuron } = this.c;
    const { adapt, spiked } = this;
    let count = 0;

    if (this.adaptLive) {
      let live = 0;

      for (let i = 0; i < n; i += 1) {
        if (refr[i] > 0) {
          refr[i] -= 1;
          v[i] *= DECAY;
          if (adapt[i] > 0.0001) {
            adapt[i] *= ADAPT_DECAY;
            live += 1;
          }
        } else if (v[i] >= THRESHOLD) {
          v[i] = 0;
          refr[i] = REFRACTORY_MS - 1;
          if (isLoomNeuron[i] === 1) {
            adapt[i] = (adapt[i] + ADAPT_KICK) * ADAPT_DECAY;
            live += 1;
          } else if (adapt[i] > 0.0001) {
            adapt[i] *= ADAPT_DECAY;
            live += 1;
          }
          spiked[count] = i;
          count += 1;
        } else {
          let vi = v[i] * DECAY + sb[i];

          if (adapt[i] > 0.0001) {
            vi -= adapt[i];
            adapt[i] *= ADAPT_DECAY;
            live += 1;
          }
          v[i] = vi;
        }
      }
      if (live === 0) this.adaptLive = false;
    } else {
      for (let i = 0; i < n; i += 1) {
        if (refr[i] > 0) {
          refr[i] -= 1;
          v[i] *= DECAY;
        } else if (v[i] >= THRESHOLD) {
          v[i] = 0;
          refr[i] = REFRACTORY_MS - 1;
          if (isLoomNeuron[i] === 1) {
            adapt[i] = (adapt[i] + ADAPT_KICK) * ADAPT_DECAY;
            this.adaptLive = true;
          }
          spiked[count] = i;
          count += 1;
        } else {
          v[i] = v[i] * DECAY + sb[i];
        }
      }
    }
    this.spikeCount = count;

    const inhAt = (this.qHead + INH_DELAY_MS) % INH_SLOTS;
    const inhSlot = this.inhQueue[inhAt];
    const inhList = this.inhTouched[inhAt];
    const { colIdx, imm, rowStart } = this.c;
    const { w } = this;
    let inhN = this.inhCount[inhAt];

    const floorD = V_FLOOR * DECAY;

    for (let s = 0; s < count; s += 1) {
      const i = spiked[s];
      const end = rowStart[i + 1];

      for (let k = rowStart[i]; k < end; k += 1) {
        const j = colIdx[k];
        const weight = w[k];

        if (weight >= 0) {
          v[j] += weight * DECAY;
        } else if (imm[k] === 1) {
          v[j] = Math.max(v[j] + weight * DECAY, floorD + sb[j]);
        } else {
          if (inhSlot[j] === 0 && inhN < n) {
            inhList[inhN] = j;
            inhN += 1;
          }
          inhSlot[j] += weight;
        }
      }
    }
    this.inhCount[inhAt] = inhN;
    this.qHead = (this.qHead + 1) % INH_SLOTS;

    this.updateRates();
  }

  public compass(): { angle: number; strength: number } {
    let x = 0;
    let y = 0;
    let total = 0;

    const { epgAngles } = this.c;

    for (let k = 0; k < this.epgRate.length; k += 1) {
      const r = this.epgRate[k];

      x += Math.cos(epgAngles[k]) * r;
      y += Math.sin(epgAngles[k]) * r;
      total += r;
    }

    return {
      angle: Math.atan2(y, x),
      strength: total > 1 ? Math.hypot(x, y) / total : 0,
    };
  }

  private updateRates(): void {
    let cLoom = 0;
    let cLoomL = 0;
    let cLoomR = 0;
    let cDl = 0;
    let cDr = 0;
    let cM = 0;
    let cF = 0;
    let cG = 0;
    let cW = 0;
    let cLc11L = 0;
    let cLc11R = 0;
    let cMbApp = 0;
    let cMbAvd = 0;
    let cKc = 0;
    const { dnaIsLeft, epgIndexOf, kcIndexOf, roles, sides } = this.c;
    const { epgFired, spiked } = this;
    const count = this.spikeCount;

    epgFired.fill(0);
    for (let s = 0; s < count; s += 1) {
      const i = spiked[s];
      const epgK = epgIndexOf[i];

      if (epgK >= 0) epgFired[epgK] = 1;
      switch (roles[i] as Role) {
        case Role.Lc4:
        case Role.Lc6:
        case Role.Lc16:
        case Role.Lplc2:
          cLoom += 1;
          if (sides[i] === Side.Left) cLoomL += 1;
          else cLoomR += 1;
          break;
        case Role.Dna01:
        case Role.Dna02:
          if (dnaIsLeft[i] === 1) cDl += 1;
          else cDr += 1;
          break;
        case Role.Mdn:
          cM += 1;
          break;
        case Role.Dnp09:
          cF += 1;
          break;
        case Role.Dng11:
          cG += 1;
          break;
        case Role.Escw:
          cW += 1;
          break;
        case Role.Gf:
          this.gfLatch = true;
          break;
        case Role.Lc11:
          if (sides[i] === Side.Left) cLc11L += 1;
          else cLc11R += 1;
          break;
        case Role.Kc: {
          const kcK = kcIndexOf[i];

          cKc += 1;
          if (kcK >= 0) {
            const inv = 1 / this.eligScale;

            this.elig[kcK] = Math.min(this.elig[kcK] + 0.15 * inv, inv);
          }
          break;
        }
        case Role.Mbon:
          if (sides[i] === Side.Right) cMbAvd += 1;
          else cMbApp += 1;
          break;
        case Role.Ppl1:
          this.punishAcc += 1;
          break;
        case Role.Pam:
          this.rewardAcc += 1;
          break;
        default:
          break;
      }
    }

    const { rates } = this;
    const { groups } = this.c;
    const nLoom = groups.loomLeft.length + groups.loomRight.length;

    rates.loom = ema(rates.loom, hz(cLoom, nLoom));
    rates.loomLeft = ema(rates.loomLeft, hz(cLoomL, groups.loomLeft.length));
    rates.loomRight = ema(rates.loomRight, hz(cLoomR, groups.loomRight.length));
    rates.dnaL = ema(rates.dnaL, hz(cDl, groups.dnaL.length));
    rates.dnaR = ema(rates.dnaR, hz(cDr, groups.dnaR.length));
    rates.mdn = ema(rates.mdn, hz(cM, groups.mdn.length));
    rates.fwd = ema(rates.fwd, hz(cF, groups.fwd.length));
    rates.groom = ema(rates.groom, hz(cG, groups.groom.length));
    rates.escw = ema(rates.escw, hz(cW, groups.escw.length));
    rates.lc11 = ema(
      rates.lc11,
      hz(cLc11L + cLc11R, groups.lc11L.length + groups.lc11R.length)
    );
    rates.lc11L = ema(rates.lc11L, hz(cLc11L, groups.lc11L.length));
    rates.lc11R = ema(rates.lc11R, hz(cLc11R, groups.lc11R.length));
    rates.mbApp = ema(rates.mbApp, hz(cMbApp, groups.mbonApp.length));
    rates.mbAvd = ema(rates.mbAvd, hz(cMbAvd, groups.mbonAvd.length));
    rates.pop = ema(rates.pop, hz(count, this.n));
    rates.central = ema(
      rates.central,
      hz(count - cKc, this.n - groups.kc.length)
    );

    for (let k = 0; k < this.epgRate.length; k += 1) {
      this.epgRate[k] +=
        ((epgFired[k] === 1 ? 1000 : 0) - this.epgRate[k]) / 60;
    }
  }
}
