/* eslint-disable no-param-reassign */

import { FlyMemory } from "utils/desktopFly/memory";
import { Rng } from "utils/desktopFly/rng";
import { type Signals } from "utils/desktopFly/signals";

const FLY_SCALE = 0.92;
const EDGE_MARGIN = 50;
const SPONTANEOUS_FLIGHT_PER_S = 0.2;
const AROUSAL_FLIGHT_EXPONENT = 4;
const GROOM_BOUT_MIN = 2.5;
const GROOM_BOUT_MAX = 9;
const SLEEP_DISCHARGE_S = 700;
const SLEEP_CHARGE_S = 1850;
const SLEEP_BOUT_MIN = 0.95;
const SLEEP_BOUT_MAX = 1.9;
const SCENE_PX_PER_MM = 3.6;
const WALK_BASE_MM_S = 4.2;
const WALK_DRIVE_MM_S = 14;
const WALK_BASE_PX_S = WALK_BASE_MM_S * SCENE_PX_PER_MM;
const WALK_DRIVE_PX_S = WALK_DRIVE_MM_S * SCENE_PX_PER_MM;
const WALK_SATURATION = 18 * SCENE_PX_PER_MM;
const BACKWARD_PX_S = -0.5 * WALK_BASE_MM_S * SCENE_PX_PER_MM;
const FLIGHT_PX_S = 12 * 10 * SCENE_PX_PER_MM;
const ESCAPE_PX_S = 35 * 10 * SCENE_PX_PER_MM;
const HOP_MIN_PX = 80;
const HOP_MAX_PX = 430;
const ESCAPE_MIN_PX = 240;
const ESCAPE_MAX_PX = 700;
const LEDGE_MIN_PX = 120;
const LEDGE_MAX_PX = 520;
const MIN_FLIGHT_S = 0.3;
const MIN_ESCAPE_S = 0.2;
const STRIDE_SCALE = 4.8;
const MIN_STRIDE_PX = 1.8;
export const FLIGHT_SPEED_PX_S = FLIGHT_PX_S;
const GROOM_COOLDOWN_MIN = 12;
const GROOM_COOLDOWN_MAX = 40;
const WOBBLE_BASE = 0.5;
const WOBBLE_PER_WEAR = 14;

const { PI } = Math;
const TWO_PI = PI * 2;

const angleDiff = (from: number, to: number): number => {
  let d = (to - from) % TWO_PI;

  if (d > PI) d -= TWO_PI;
  if (d < -PI) d += TWO_PI;

  return d;
};

const smoothstep = (t: number): number => {
  const x = Math.min(Math.max(t, 0), 1);

  return x * x * (3 - 2 * x);
};

const clamp = (value: number, lo: number, hi: number): number =>
  Math.min(Math.max(value, lo), hi);

export type Point = { x: number; y: number };

export type Ledge = {
  id: number;
  x0: number;
  x1: number;
  y: number;
  z: number;
};

export const FlyState = {
  Caught: 5,
  Flying: 3,
  Grooming: 2,
  Idle: 1,
  Sleeping: 4,
  Walking: 0,
} as const;

export type FlyState = (typeof FlyState)[keyof typeof FlyState];

type Phenotype = {
  attentiveness: number;
  bandStrength: number;
  boldness: number;
  chronotype: number;
  handedness: number;
  photoPref: number;
  rover: boolean;
  sex: "female" | "male";
  size: number;
  sociability: number;
  tone: number;
  vigor: number;
  wingLen: number;
};

const makePhenotype = (rng: Rng): Phenotype => {
  const sex = rng.float() < 0.5 ? "female" : "male";

  return {
    attentiveness: rng.range(0.25, 1),
    bandStrength: rng.range(0.85, 1.2),
    boldness: rng.range(0.75, 1.3),
    chronotype: rng.range(-1.5, 1.5),
    handedness: rng.range(-0.12, 0.12),
    photoPref: rng.range(0.25, 1),
    rover: rng.float() < 0.7,
    sex,
    size: sex === "female" ? rng.range(0.98, 1.14) : rng.range(0.86, 1),
    sociability: rng.range(0.3, 1.2),
    tone: rng.range(0.92, 1.08),
    vigor: rng.range(0.85, 1.15),
    wingLen: rng.range(0.95, 1.06),
  };
};

type Leg = {
  angle: number;
  baseYaw: number;
  isFront: boolean;
  lift: number;
  phase: number;
  swingSign: number;
};

const LEG_SPECS: [number, number, number, boolean][] = [
  [1, 0.95, 0, true],
  [-1, 0.95, 0.5, true],
  [1, -0.1, 0.5, false],
  [-1, -0.1, 0, false],
  [1, -0.95, 0, false],
  [-1, -0.95, 0.5, false],
];

type Wing = {
  x: number;
  y: number;
  z: number;
};

export class Fly {
  public pos: Point;

  public heading: number;

  public speed = 30;

  public state: FlyState = FlyState.Walking;

  public stateTimer: number;

  public gaitPhase: number;

  public time: number;

  public scareCooldown = 0;

  public dartCooldown = 0;

  public backwardTimer = 0;

  public dartTimer = 0;

  public stateAge = 0;

  public terrain: Ledge[] = [];

  public ledge?: Ledge;

  public landingLedge?: Ledge;

  public flightFrom: Point = { x: 0, y: 0 };

  public flightTo: Point = { x: 0, y: 0 };

  public flightT = 0;

  public flightDur = 1;

  public flightEffort = 0.6;

  public effortCurrent = 0.6;

  public alt = 0;

  public pitch = 0;

  public flapPhase = 0;

  public wingRaise = 0;

  public scale = FLY_SCALE;

  public baseScale = FLY_SCALE;

  public readonly phenotype: Phenotype;

  public freezeTimer = 0;

  public freezeCooldown = 0;

  public groomCooldown = 0;

  private washTimer = 0;

  public grogginess = 0;

  public tasteTimer = 0;

  public tasteCooldown = 0;

  public sleepPressure: number;

  public drowsy = false;

  private groomBout = GROOM_BOUT_MIN;

  private sleepBout = 1;

  public wingDamage: [number, number] = [0, 0];

  public subordinateTimer = 0;

  public displayTimer = 0;

  public dominance = 0;

  public attendTimer = 0;

  public attendCooldown = 0;

  public nextLookMs = 0;

  public anchor?: Point;

  public homeVec: Point = { x: 0, y: 0 };

  public homingTimer = 0;

  private restTime = 0;

  private compassAngle?: number;

  private compassStale = 0;

  private groomSwitch = 1.5;

  private prevPos?: Point;

  public headingRate = 0;

  public readonly mbSalt: number;

  public mbFocusKey?: string;

  public mbFocusMs = 0;

  public mbEvoked = 0;

  public mbBaseline = 0;

  public mbSeen = 0;

  public mbVerdictMean = 0;

  public mbPulseCooldown = 0;

  public z = 0;

  public surfaceZ = 0;

  public breath = 1;

  public restDepth = 0;

  public readonly memory = new FlyMemory();

  public pinnedAt?: Point;

  public struggle = 0;

  public agitation = 0;

  public socialCooldown = 0;

  public curiosityTarget?: Point;

  public curiosityTimer = 0;

  public lightSteer = 0;

  public legs: Leg[];

  public wings: Wing[];

  private liveArousal = 0;

  private liveWing = 0;

  private readonly rng: Rng;

  public constructor(at: Point, seed: number) {
    const rng = new Rng(seed);

    this.phenotype = makePhenotype(rng);
    this.baseScale = FLY_SCALE * this.phenotype.size;
    this.scale = this.baseScale;
    this.sleepPressure = rng.range(0.1, 0.5);
    this.attendCooldown = rng.range(0, 8);
    this.mbSalt = Math.floor(rng.float() * 1e9);
    this.legs = LEG_SPECS.map(([side, yawOff, phase, isFront]) => ({
      angle: 0,
      baseYaw: side > 0 ? yawOff : PI - yawOff,
      isFront,
      lift: 0,
      phase,
      swingSign: side,
    }));
    this.pos = { ...at };
    this.heading = rng.range(0, TWO_PI);
    this.stateTimer = rng.range(1.5, 4);
    this.gaitPhase = rng.range(0, 1);
    this.time = rng.range(0, 100);
    this.wings = [
      { x: 0, y: 0, z: -0.13 },
      { x: 0, y: 0, z: 0.13 },
    ];
    this.rng = rng;
  }

  public walkingIntensity(): number {
    return this.state === FlyState.Walking
      ? clamp(Math.abs(this.effectiveSpeed()) / WALK_SATURATION, 0, 1)
      : 0;
  }

  private effectiveSpeed(): number {
    return this.backwardTimer > 0 ? BACKWARD_PX_S : this.speed;
  }

  public startFlight(
    bounds: Point,
    awayFrom?: Point,
    escape?: boolean,
    effort?: number
  ): void {
    this.setState(FlyState.Flying);
    if (escape) {
      this.drowsy = false;
      this.sleepPressure = Math.min(this.sleepPressure, 0.35);
    }
    this.ledge = undefined;
    this.landingLedge = undefined;
    this.curiosityTarget = undefined;
    this.pinnedAt = undefined;
    this.struggle = 0;
    this.freezeTimer = 0;
    this.tasteTimer = 0;
    this.attendTimer = 0;
    this.displayTimer = 0;
    this.washTimer = 0;
    this.homingTimer = 0;
    this.flightEffort = clamp(
      effort ?? (escape ? 1 : this.rng.range(0.4, 0.75)),
      0.25,
      1
    );
    this.effortCurrent = this.flightEffort;
    this.flapPhase = 0;
    this.wingRaise = 0;
    this.flightFrom = { ...this.pos };

    const hw = bounds.x / 2 - EDGE_MARGIN;
    const hh = bounds.y / 2 - EDGE_MARGIN;
    let target: Point = { x: 0, y: 0 };
    let chosen = false;

    if (
      !escape &&
      !awayFrom &&
      this.terrain.length > 0 &&
      this.rng.float() < 0.7
    ) {
      let best: Ledge | undefined;

      let bestAt: Point | undefined;

      for (let pick = 0; pick < 5; pick += 1) {
        const ledge =
          this.terrain[this.rng.rangeInt(0, this.terrain.length - 1)];

        const inset = Math.min(25, (ledge.x1 - ledge.x0) / 3);
        const at = {
          x: clamp(
            this.pos.x + this.rng.range(-LEDGE_MAX_PX, LEDGE_MAX_PX),
            ledge.x0 + inset,
            ledge.x1 - inset
          ),
          y: ledge.y,
        };
        const reach = Math.hypot(at.x - this.pos.x, at.y - this.pos.y);

        if (
          ledge.x1 - ledge.x0 > 40 &&
          reach >= LEDGE_MIN_PX &&
          reach <= LEDGE_MAX_PX &&
          (!best || ledge.z > best.z)
        ) {
          best = ledge;
          bestAt = at;
        }
      }
      if (best && bestAt) {
        target = bestAt;
        chosen = true;
        this.landingLedge = best;
      }
    }
    if (!chosen) {
      let best: Point | undefined;
      let bestScore = Number.NEGATIVE_INFINITY;
      const flee = awayFrom
        ? Math.atan2(this.pos.y - awayFrom.y, this.pos.x - awayFrom.x)
        : undefined;

      const minReach = (escape ? ESCAPE_MIN_PX : HOP_MIN_PX) * 0.6;

      for (let attempt = 0; attempt < 16; attempt += 1) {
        const spread = this.rng.float();
        const reach = escape
          ? ESCAPE_MIN_PX + (ESCAPE_MAX_PX - ESCAPE_MIN_PX) * spread
          : HOP_MIN_PX + (HOP_MAX_PX - HOP_MIN_PX) * spread * spread;
        const bearing =
          flee === undefined
            ? this.rng.range(-PI, PI)
            : flee + this.rng.range(-0.9, 0.9);

        target = {
          x: clamp(this.pos.x + Math.cos(bearing) * reach, -hw, hw),
          y: clamp(this.pos.y + Math.sin(bearing) * reach, -hh, hh),
        };

        if (
          Math.hypot(target.x - this.pos.x, target.y - this.pos.y) >= minReach
        ) {
          const score = this.memory.valenceAt(target, bounds);

          if (score > bestScore) {
            bestScore = score;
            best = { ...target };
          }
          if (this.memory.dangerAt(target, bounds) < 0.15) break;
        }
      }
      if (!best) {
        const reach = escape
          ? this.rng.range(ESCAPE_MIN_PX, ESCAPE_MAX_PX)
          : this.rng.range(HOP_MIN_PX * 2, HOP_MAX_PX);
        const bearing =
          Math.atan2(-this.pos.y, -this.pos.x) + this.rng.range(-0.5, 0.5);

        best = {
          x: clamp(this.pos.x + Math.cos(bearing) * reach, -hw, hw),
          y: clamp(this.pos.y + Math.sin(bearing) * reach, -hh, hh),
        };
      }
      target = best;
    }

    this.flightTo = target;

    const dist = Math.hypot(target.x - this.pos.x, target.y - this.pos.y);

    this.flightDur = escape
      ? Math.max(dist / ESCAPE_PX_S, MIN_ESCAPE_S)
      : Math.max(dist / FLIGHT_PX_S, MIN_FLIGHT_S);
    this.flightDur *= 1 + 0.4 * Math.max(...this.wingDamage);
    this.flightT = 0;
    this.scareCooldown = escape ? 2 : 2.5;
  }

  private updateSleepPressure(dt: number, clock: number): void {
    if (this.state === FlyState.Sleeping) {
      this.sleepPressure = Math.max(
        this.sleepPressure -
          dt /
            (SLEEP_DISCHARGE_S * (2 - this.phenotype.vigor) * this.sleepBout),
        0
      );
    } else {
      const effort =
        this.state === FlyState.Walking || this.state === FlyState.Flying
          ? 1.5
          : 1;
      const clockDrive = 2.2 - 1.6 * clamp(clock, 0.25, 1);

      this.sleepPressure = Math.min(
        this.sleepPressure +
          (dt / SLEEP_CHARGE_S) *
            effort *
            (2 - this.phenotype.vigor) *
            clockDrive,
        1
      );
    }
    if (this.sleepPressure > 0.6 + 0.35 * clamp(clock, 0.25, 1)) {
      if (!this.drowsy) {
        this.sleepBout = this.rng.range(SLEEP_BOUT_MIN, SLEEP_BOUT_MAX);
      }
      this.drowsy = true;
    } else if (this.sleepPressure < 0.42 * clamp(clock, 0.25, 1)) {
      this.drowsy = false;
    }
  }

  public damageWing(amount: number): void {
    const i = this.rng.float() < 0.5 ? 0 : 1;

    this.wingDamage[i] = Math.min(this.wingDamage[i] + amount, 0.75);
  }

  private updateNavigation(dt: number, signals?: Signals): void {
    const compass = signals?.compass;

    if (compass && compass.strength > 0.2) {
      this.compassAngle = compass.angle;
      this.compassStale = 0;
    } else if (this.compassAngle !== undefined) {
      this.compassStale += dt;
      if (this.compassStale > 2) this.compassAngle = undefined;
    }

    const resting =
      this.state === FlyState.Idle ||
      this.state === FlyState.Grooming ||
      this.state === FlyState.Sleeping;

    if (resting) {
      this.restTime += dt;
      if (this.restTime > 6) {
        this.anchor = { ...this.pos };
        this.homeVec = { x: 0, y: 0 };
        this.restTime = 0;
      }
    } else {
      this.restTime = 0;
    }

    if (this.compassAngle !== undefined && this.prevPos) {
      const step = Math.hypot(
        this.pos.x - this.prevPos.x,
        this.pos.y - this.prevPos.y
      );

      if (step > 0.001 && step < 50) {
        this.homeVec.x += Math.cos(this.compassAngle) * step;
        this.homeVec.y += Math.sin(this.compassAngle) * step;
      }
    }
    if (this.prevPos) {
      this.prevPos.x = this.pos.x;
      this.prevPos.y = this.pos.y;
    } else {
      this.prevPos = { x: this.pos.x, y: this.pos.y };
    }

    if (
      this.homingTimer === 0 &&
      this.anchor &&
      this.state === FlyState.Walking &&
      this.scareCooldown === 0 &&
      this.freezeTimer === 0 &&
      !this.curiosityTarget &&
      Math.hypot(this.anchor.x - this.pos.x, this.anchor.y - this.pos.y) >
        320 &&
      this.rng.float() < (this.phenotype.rover ? 0.015 : 0.05) * dt
    ) {
      this.homingTimer = this.rng.range(16, 34);
      this.ledge = undefined;
    }
  }

  private homingHeading(): number {
    if (
      this.compassAngle !== undefined &&
      Math.hypot(this.homeVec.x, this.homeVec.y) > 30
    ) {
      return (
        this.heading +
        angleDiff(
          this.compassAngle,
          Math.atan2(-this.homeVec.y, -this.homeVec.x)
        )
      );
    }

    const anchor = this.anchor ?? this.pos;

    return (
      Math.atan2(anchor.y - this.pos.y, anchor.x - this.pos.x) +
      this.phenotype.handedness * 6
    );
  }

  private maybeAttend(dt: number, signals: Signals): void {
    if (
      (this.state !== FlyState.Idle && this.state !== FlyState.Walking) ||
      this.freezeTimer > 0 ||
      this.scareCooldown > 0 ||
      this.dartTimer > 0 ||
      this.homingTimer > 0
    ) {
      return;
    }

    if (this.attendTimer > 0) {
      if (this.state === FlyState.Walking) {
        this.setState(FlyState.Idle);
        this.speed = 0;
      }
      if (Math.abs(signals.lc11Bias) > 0.05) {
        this.heading += clamp(signals.lc11Bias * 6, -4, 4) * dt;
      }

      return;
    }

    if (this.attendCooldown > 0 || signals.lc11 < 0.06) return;

    if (
      this.rng.float() <
      this.phenotype.attentiveness * (0.4 + 5 * signals.lc11) * dt
    ) {
      this.attendTimer = this.rng.range(0.7, 1.8);
      this.attendCooldown = this.rng.range(5, 16);
    }
  }

  public freeze(duration: number): void {
    if (
      this.state === FlyState.Caught ||
      this.state === FlyState.Flying ||
      this.state === FlyState.Sleeping
    ) {
      return;
    }
    this.setState(FlyState.Idle);
    this.speed = 0;
    this.dartTimer = 0;
    this.tasteTimer = 0;
    this.curiosityTarget = undefined;
    this.freezeTimer = duration;
    this.freezeCooldown = duration + 3;
  }

  private microBehaviors(dt: number): void {
    if (
      this.state !== FlyState.Idle ||
      this.scareCooldown > 0 ||
      this.freezeTimer > 0 ||
      this.attendTimer > 0
    ) {
      return;
    }

    if (this.rng.float() < 0.25 * dt) {
      this.heading += this.rng.range(-0.9, 0.9);
    }
    if (this.tasteCooldown === 0 && this.rng.float() < 0.12 * dt) {
      this.tasteTimer = this.rng.range(0.6, 1.1);
      this.tasteCooldown = this.rng.range(5, 12);
    }
  }

  public pin(at: Point): void {
    this.grogginess = this.restDepth;
    this.setState(FlyState.Caught);
    this.ledge = undefined;
    this.curiosityTarget = undefined;
    this.freezeTimer = 0;
    this.tasteTimer = 0;
    this.pinnedAt = { ...at };
    this.struggle = 0;
    this.speed = 0;
    this.alt = 0;
    this.z = 0;
    this.scale = this.baseScale;
    this.effortCurrent = 1;
  }

  public release(bounds: Point, tore = false): void {
    const from = this.pinnedAt ? { ...this.pinnedAt } : { ...this.pos };
    const violence = this.struggle * (tore ? 1 : 0.55);

    if (violence > 0.25) {
      this.damageWing(0.08 + 0.3 * violence * this.rng.range(0.5, 1));
    }
    this.agitation = 1;
    this.pinnedAt = undefined;
    this.struggle = 0;
    this.startFlight(bounds, from, true);
  }

  public dart(heading: number, mmPerS: number, seconds: number): void {
    if (this.state === FlyState.Caught || this.state === FlyState.Flying) {
      return;
    }
    this.ledge = undefined;
    this.freezeTimer = 0;
    this.tasteTimer = 0;
    this.attendTimer = 0;
    this.curiosityTarget = undefined;
    this.setState(FlyState.Walking);
    this.heading = heading;
    this.speed = mmPerS * SCENE_PX_PER_MM;
    this.dartTimer = seconds;
  }

  public rouse(awayFrom?: Point): void {
    if (this.state !== FlyState.Sleeping) return;

    this.drowsy = false;
    this.sleepPressure = Math.min(this.sleepPressure, 0.55);

    const bearing = awayFrom
      ? Math.atan2(this.pos.y - awayFrom.y, this.pos.x - awayFrom.x)
      : this.rng.range(-PI, PI);

    this.dart(
      bearing + this.rng.range(-0.4, 0.4),
      this.rng.range(9, 14),
      this.rng.range(0.3, 0.6)
    );
  }

  public investigate(target: Point): void {
    if (
      this.state === FlyState.Caught ||
      this.state === FlyState.Flying ||
      this.state === FlyState.Sleeping ||
      this.freezeTimer > 0
    ) {
      return;
    }
    this.curiosityTarget = { ...target };
    this.ledge = undefined;
    this.curiosityTimer = clamp(
      (Math.hypot(target.x - this.pos.x, target.y - this.pos.y) /
        (WALK_BASE_PX_S + 0.35 * WALK_DRIVE_PX_S)) *
        this.rng.range(1.4, 2.2),
      2.5,
      16
    );
    if (this.state === FlyState.Idle) this.setState(FlyState.Walking);
  }

  private updateCaught(dt: number): void {
    this.struggle = Math.min(this.struggle + dt * 1.4, 1);
    if (this.pinnedAt) {
      this.pos.x = this.pinnedAt.x + Math.sin(this.time * 47) * 2.4;
      this.pos.y = this.pinnedAt.y + Math.cos(this.time * 39) * 2.4;
    }
    this.heading += Math.sin(this.time * 31) * 5 * dt;
    this.alt = 0;
    this.z = 0;
    this.scale = this.baseScale;
  }

  private land(): void {
    this.surfaceZ = this.ledge?.z ?? 0;
    if (this.agitation > 0.6) {
      this.washTimer = this.rng.range(1.5, 4);
    }
    this.setState(FlyState.Idle);
    this.speed = 0;
    this.alt = 0;
    this.pitch = 0;
    this.scale = this.baseScale;
    this.z = 0;
    this.setWings(0, 0.13);
  }

  private setState(state: FlyState): void {
    if (state === this.state) return;

    if (this.state === FlyState.Grooming) {
      this.groomCooldown = this.rng.range(
        GROOM_COOLDOWN_MIN,
        GROOM_COOLDOWN_MAX
      );
    }
    this.state = state;
    this.stateAge = 0;
    if (state === FlyState.Walking) {
      this.stateTimer = this.rng.range(0.8, 3) * (1 + 2.5 * this.agitation);
    } else if (state === FlyState.Idle) {
      this.stateTimer = this.rng.range(0.6, 2.5);
    } else {
      this.stateTimer = 0;
    }
    if (state === FlyState.Grooming) {
      this.groomSwitch = this.rng.range(1, 2.4);
      this.groomBout = this.rng.range(GROOM_BOUT_MIN, GROOM_BOUT_MAX);
    }
  }

  public update(dt: number, bounds: Point, signals: Signals): void {
    const headingBefore = this.heading;

    this.time += dt;
    this.scareCooldown = Math.max(this.scareCooldown - dt, 0);
    this.dartCooldown = Math.max(this.dartCooldown - dt, 0);
    this.backwardTimer = Math.max(this.backwardTimer - dt, 0);
    this.stateAge += dt;
    this.dartTimer = Math.max(this.dartTimer - dt, 0);
    this.socialCooldown = Math.max(this.socialCooldown - dt, 0);
    this.stateTimer = Math.max(this.stateTimer - dt, 0);
    this.curiosityTimer = Math.max(this.curiosityTimer - dt, 0);
    if (this.curiosityTimer === 0) this.curiosityTarget = undefined;
    this.freezeTimer = Math.max(this.freezeTimer - dt, 0);
    this.freezeCooldown = Math.max(this.freezeCooldown - dt, 0);
    this.tasteTimer = Math.max(this.tasteTimer - dt, 0);
    this.tasteCooldown = Math.max(this.tasteCooldown - dt, 0);
    this.groomCooldown = Math.max(this.groomCooldown - dt, 0);
    this.subordinateTimer = Math.max(this.subordinateTimer - dt, 0);
    this.displayTimer = Math.max(this.displayTimer - dt, 0);
    this.attendTimer = Math.max(this.attendTimer - dt, 0);
    this.attendCooldown = Math.max(this.attendCooldown - dt, 0);
    this.homingTimer = Math.max(this.homingTimer - dt, 0);
    this.mbPulseCooldown = Math.max(this.mbPulseCooldown - dt, 0);
    this.agitation *= Math.exp(-dt / 45);
    this.grogginess *= Math.exp(-dt / 20);
    if (
      this.washTimer > 0 &&
      this.state !== FlyState.Flying &&
      this.state !== FlyState.Caught &&
      this.scareCooldown === 0 &&
      this.dartTimer === 0 &&
      this.freezeTimer === 0
    ) {
      this.washTimer = Math.max(this.washTimer - dt, 0);
      if (
        this.washTimer === 0 &&
        (this.state === FlyState.Idle || this.state === FlyState.Walking)
      ) {
        this.setState(FlyState.Grooming);
        this.speed = 0;
        this.groomBout = this.rng.range(6, 12);
      }
    }
    this.memory.decay(dt);
    this.updateSleepPressure(dt, signals.clock);
    this.updateNavigation(dt, signals);
    this.maybeAttend(dt, signals);

    this.liveArousal = signals.arousal;
    this.liveWing = signals.wingDrive;

    if (
      this.state !== FlyState.Caught &&
      this.state !== FlyState.Flying &&
      this.state !== FlyState.Walking
    ) {
      this.syncStandingLedge(dt, bounds);
    }

    if (this.state === FlyState.Caught) {
      this.updateCaught(dt);
    } else if (this.state === FlyState.Flying) {
      this.updateFlight(dt);
    } else if (this.freezeTimer > 0) {
      if (signals.escape && this.scareCooldown === 0) {
        this.startFlight(bounds, this.loomAway(signals), true);
      }
    } else {
      this.brainBehavior(signals, dt, bounds);
      if (this.state === FlyState.Walking) this.updateWalk(dt, bounds);
      this.microBehaviors(dt);
    }

    if (dt > 0) {
      const rate = clamp(angleDiff(headingBefore, this.heading) / dt, -10, 10);

      this.headingRate += (rate - this.headingRate) * Math.min(10 * dt, 1);
    }

    if (this.state !== FlyState.Flying && this.state !== FlyState.Caught) {
      this.applyStandingHeight();
    }
    this.updateLegs(dt);
    this.updateWings(dt);
    this.breath =
      this.state === FlyState.Sleeping
        ? 1 + 0.05 * Math.sin(this.time * 1.1)
        : 1 + 0.03 * Math.sin(this.time * 3);
    const resting = this.state === FlyState.Sleeping ? 1 : 0;

    this.restDepth +=
      (resting - this.restDepth) * Math.min((resting ? 0.5 : 3) * dt, 1);
  }

  private syncStandingLedge(dt: number, bounds: Point): void {
    if (!this.ledge) return;

    const attached = this.ledge;
    const current = this.terrain.find(
      (candidate) =>
        candidate.id === attached.id && Math.abs(candidate.y - attached.y) < 40
    );

    if (current) {
      this.pos.x += current.x0 - attached.x0;
      this.pos.x = clamp(this.pos.x, current.x0, current.x1);
      this.pos.y += (current.y - this.pos.y) * Math.min(10 * dt, 1);
      this.ledge = current;

      return;
    }

    if (this.state === FlyState.Sleeping) {
      this.drowsy = false;
      this.sleepPressure = Math.min(this.sleepPressure, 0.55);
    }
    this.ledge = undefined;
    this.startFlight(bounds);
  }

  private loomAway(s: Signals): Point | undefined {
    if (Math.abs(s.loomBias) <= 0.15) return undefined;

    const side = this.heading + (s.loomBias > 0 ? 1 : -1) * (Math.PI / 2);

    return {
      x: this.pos.x + Math.cos(side) * 120,
      y: this.pos.y + Math.sin(side) * 120,
    };
  }

  private brainBehavior(s: Signals, dt: number, bounds: Point): void {
    if (s.escape && this.scareCooldown === 0) {
      this.startFlight(bounds, this.loomAway(s), true);

      return;
    }
    if (s.sleep) {
      if (this.state !== FlyState.Sleeping) {
        this.setState(FlyState.Sleeping);
        this.speed = 0;
        this.dartTimer = 0;
        this.backwardTimer = 0;
      }

      return;
    }
    if (this.state === FlyState.Sleeping) {
      this.setState(FlyState.Grooming);

      return;
    }
    if (
      s.nervous > 0.22 &&
      s.nervous < 0.4 &&
      this.freezeCooldown === 0 &&
      this.rng.float() < 2 * dt
    ) {
      this.freeze(this.rng.range(0.6, 1.8) / this.phenotype.boldness);

      return;
    }
    if (s.nervous > 0.4 && this.dartCooldown === 0) {
      this.ledge = undefined;
      this.setState(FlyState.Walking);
      this.heading +=
        Math.abs(s.loomBias) > 0.1
          ? (s.loomBias > 0 ? -1 : 1) * this.rng.range(0.7, 1.6)
          : this.rng.range(-1.5, 1.5);
      this.speed = this.rng.range(15, 22) * SCENE_PX_PER_MM;
      this.dartTimer = this.rng.range(0.4, 0.9);
      this.dartCooldown = 1.2;
    }
    if (this.state !== FlyState.Walking || this.dartTimer === 0) {
      if (
        this.state !== FlyState.Grooming &&
        s.groomDrive > 0.5 &&
        s.nervous < 0.3 &&
        this.groomCooldown === 0 &&
        this.stateTimer === 0
      ) {
        this.setState(FlyState.Grooming);
      } else if (
        this.state === FlyState.Grooming &&
        s.groomDrive < 0.2 &&
        this.stateAge > this.groomBout
      ) {
        this.setState(FlyState.Idle);
      }
    }
    if (
      this.state === FlyState.Idle &&
      s.walkDrive > 0.22 &&
      this.stateTimer === 0
    ) {
      this.setState(FlyState.Walking);
      this.heading += this.rng.range(-0.8, 0.8);
    } else if (
      this.state === FlyState.Walking &&
      this.dartTimer === 0 &&
      s.walkDrive < 0.08 &&
      this.stateTimer === 0
    ) {
      this.setState(FlyState.Idle);
      this.speed = 0;
    }
    if (
      s.backward &&
      this.backwardTimer === 0 &&
      this.dartTimer === 0 &&
      (this.state !== FlyState.Grooming || this.stateAge > this.groomBout)
    ) {
      if (this.state !== FlyState.Walking) {
        this.setState(FlyState.Walking);
        this.speed = 0;
      }
      this.backwardTimer = this.rng.range(0.3, 0.8);
    }
    if (this.state === FlyState.Walking) {
      if (this.dartTimer === 0 && this.backwardTimer === 0) {
        const target =
          (WALK_BASE_PX_S + s.walkDrive * WALK_DRIVE_PX_S) *
          s.tempo *
          this.phenotype.vigor *
          (this.phenotype.rover ? 1.1 : 0.85) *
          (1 + 0.45 * this.agitation);

        this.speed += (target - this.speed) * Math.min(3 * dt, 1);
      }
      if (!this.ledge) {
        this.heading += s.turnBias * dt;
      }
    }
    const flightChance =
      SPONTANEOUS_FLIGHT_PER_S *
      s.arousal ** AROUSAL_FLIGHT_EXPONENT *
      (this.phenotype.rover ? 1.25 : 0.6);

    if (
      this.state === FlyState.Walking &&
      this.rng.float() < flightChance * dt
    ) {
      this.startFlight(bounds, undefined, false, 0.35 + s.arousal * 0.6);
    }
  }

  private updateWalk(dt: number, bounds: Point): void {
    if (this.ledge) {
      const attached = this.ledge;
      const current = this.terrain.find(
        (candidate) =>
          candidate.id === attached.id &&
          Math.abs(candidate.y - attached.y) < 40
      );

      if (current) {
        this.ledge = current;
      } else {
        this.ledge = undefined;
        this.startFlight(bounds);

        return;
      }
    }

    if (this.ledge) {
      const { ledge } = this;

      this.heading += this.rng.range(-1, 1) * 0.2 * dt;

      const along = Math.cos(this.heading) >= 0 ? 0 : PI;

      this.heading += angleDiff(this.heading, along) * Math.min(6 * dt, 1);
      this.pos.x += Math.cos(this.heading) * this.effectiveSpeed() * dt;
      this.pos.y += (ledge.y - this.pos.y) * Math.min(10 * dt, 1);
      if (this.pos.x <= ledge.x0 + 6 && Math.cos(this.heading) < 0) {
        this.heading = 0;
      }
      if (this.pos.x >= ledge.x1 - 6 && Math.cos(this.heading) > 0) {
        this.heading = PI;
      }
      this.pos.x = clamp(this.pos.x, ledge.x0, ledge.x1);
      if (this.rng.float() < 0.05 * dt) {
        this.ledge = undefined;
      }
    } else {
      const curious =
        this.curiosityTarget &&
        this.dartTimer === 0 &&
        this.backwardTimer === 0;

      if (
        this.homingTimer > 0 &&
        this.anchor &&
        this.dartTimer === 0 &&
        this.backwardTimer === 0
      ) {
        const homeDist = Math.hypot(
          this.anchor.x - this.pos.x,
          this.anchor.y - this.pos.y
        );

        if (homeDist < 40) {
          this.homingTimer = 0;
          this.setState(FlyState.Grooming);
          this.speed = 0;
          this.stateTimer = this.rng.range(1, 2.5);

          return;
        }
        this.heading +=
          angleDiff(this.heading, this.homingHeading()) * Math.min(2.5 * dt, 1);
        this.heading += this.rng.range(-1, 1) * 0.35 * dt;
      } else if (curious && this.curiosityTarget) {
        const { x: tx, y: ty } = this.curiosityTarget;

        if (Math.hypot(tx - this.pos.x, ty - this.pos.y) < 30) {
          this.curiosityTarget = undefined;
          this.setState(FlyState.Idle);
          this.speed = 0;
          this.stateTimer = this.rng.range(0.8, 2);

          return;
        }
        this.heading +=
          angleDiff(
            this.heading,
            Math.atan2(ty - this.pos.y, tx - this.pos.x)
          ) * Math.min(3 * dt, 1);
        this.heading += this.rng.range(-1, 1) * 0.4 * dt;
      } else {
        this.heading += this.rng.range(-1, 1) * 1.6 * dt;
        this.heading += this.lightSteer * dt;
      }
      this.heading += this.phenotype.handedness * dt;

      const hw = bounds.x / 2 - EDGE_MARGIN;
      const hh = bounds.y / 2 - EDGE_MARGIN;

      if (Math.abs(this.pos.x) > hw || Math.abs(this.pos.y) > hh) {
        const toCentre = Math.atan2(-this.pos.y, -this.pos.x);

        this.heading += angleDiff(this.heading, toCentre) * Math.min(4 * dt, 1);
      }

      const v = this.effectiveSpeed();

      this.pos.x += Math.cos(this.heading) * v * dt;
      this.pos.y += Math.sin(this.heading) * v * dt;
      this.pos.x = clamp(this.pos.x, -bounds.x / 2 + 20, bounds.x / 2 - 20);
      this.pos.y = clamp(this.pos.y, -bounds.y / 2 + 20, bounds.y / 2 - 20);

      const hit = this.terrain.find(
        (ledge) =>
          this.pos.x > ledge.x0 - 8 &&
          this.pos.x < ledge.x1 + 8 &&
          Math.abs(this.pos.y - ledge.y) < 20
      );

      if (hit && this.rng.float() < 0.9 * dt) {
        this.ledge = hit;
        this.heading = Math.cos(this.heading) >= 0 ? 0 : PI;
      }
    }
    this.z = 0.35 * Math.abs(Math.sin(this.gaitPhase * TWO_PI));
    const standing = this.ledge?.z ?? 0;

    this.surfaceZ += (standing - this.surfaceZ) * Math.min(6 * dt, 1);
  }

  private applyAltitude(): void {
    this.scale = this.baseScale * (1 + 0.8 * this.alt);
    this.z = 90 * this.alt;
  }

  private applyStandingHeight(): void {
    this.scale = this.baseScale * (1 + 0.35 * (this.surfaceZ / 90));
  }

  private updateFlight(dt: number): void {
    this.flightT = Math.min(this.flightT + dt / this.flightDur, 1);
    if (this.flightT >= 1) {
      this.pos.x = this.flightTo.x + Math.sin(this.time * 26) * 1.2;
      this.pos.y = this.flightTo.y + Math.cos(this.time * 22);
      this.pitch = clamp(this.alt * 0.4, 0, 0.35);
      this.alt += (0 - this.alt) * Math.min(18 * dt, 1);
      this.applyAltitude();
      if (this.alt < 0.06) {
        this.pos = { ...this.flightTo };
        this.ledge = this.landingLedge
          ? this.terrain.find(
              ({ id, x0, x1, y }) =>
                id === this.landingLedge?.id &&
                Math.abs(y - this.flightTo.y) < 40 &&
                this.flightTo.x > x0 - 6 &&
                this.flightTo.x < x1 + 6
            )
          : undefined;
        this.landingLedge = undefined;
        this.land();
      }

      return;
    }

    const e = smoothstep(this.flightT);
    const dx = this.flightTo.x - this.flightFrom.x;
    const dy = this.flightTo.y - this.flightFrom.y;
    const len = Math.max(Math.hypot(dx, dy), 1);
    const px = -dy / len;
    const py = dx / len;
    const wear = Math.max(...this.wingDamage);
    const wob =
      Math.sin(this.time * 32) *
      WOBBLE_BASE *
      (1 + WOBBLE_PER_WEAR * wear) *
      Math.sin(this.flightT * PI);

    this.pos.x = this.flightFrom.x + dx * e + px * wob;
    this.pos.y = this.flightFrom.y + dy * e + py * wob;
    this.heading =
      Math.atan2(dy, dx) + Math.sin(this.time * 18) * 0.03 * (1 + 6 * wear);

    this.effortCurrent = clamp(
      Math.max(
        this.flightEffort,
        this.flightEffort * 0.55 + this.liveArousal * 0.25 + this.liveWing * 0.6
      ),
      0.25,
      1.3
    );

    const riseEnv = Math.min(this.flightT / 0.25, 1);
    const fallEnv = Math.min((1 - this.flightT) / 0.3, 1);
    const target =
      this.effortCurrent *
      Math.min(riseEnv, fallEnv) *
      (0.85 + 0.15 * Math.sin(this.time * 7));

    this.pitch = clamp((target - this.alt) * 2.5, -0.45, 0.45);
    this.alt += (target - this.alt) * Math.min(6 * dt, 1);
    this.applyAltitude();
  }

  private updateLegs(dt: number): void {
    const v = Math.abs(this.effectiveSpeed());
    const walking = this.state === FlyState.Walking && v > 1;

    if (walking) {
      const amp = clamp(0.2 + v * 0.0022, 0.2, 0.5);
      const stride = Math.max(2 * amp * STRIDE_SCALE, MIN_STRIDE_PX);
      const freq = clamp(v / stride, 3, 15);

      this.gaitPhase = (this.gaitPhase + freq * dt) % 1;

      const STANCE_FRAC = 0.6;
      const backward = this.backwardTimer > 0;

      this.legs.forEach((leg) => {
        const p = (this.gaitPhase + leg.phase) % 1;

        if (p < STANCE_FRAC) {
          leg.angle = amp * (1 - 2 * (p / STANCE_FRAC));
          leg.lift = 0;
        } else {
          const s = (p - STANCE_FRAC) / (1 - STANCE_FRAC);

          leg.angle = -amp + 2 * amp * smoothstep(s);
          leg.lift = Math.sin(s * PI) * 0.55;
        }
        if (backward) leg.angle = -leg.angle;
      });
    } else if (this.state === FlyState.Grooming) {
      const anterior = this.stateAge < this.groomSwitch;

      this.legs.forEach((leg) => {
        const active = leg.isFront === anterior;

        if (active) {
          leg.angle =
            (leg.isFront ? 0.45 : -0.45) +
            0.25 * Math.sin(this.time * 20 + leg.swingSign * 1.3);
          leg.lift = 0.55 + 0.15 * Math.sin(this.time * 22);
        } else {
          leg.angle += (0 - leg.angle) * Math.min(8 * dt, 1);
          leg.lift += (0 - leg.lift) * Math.min(8 * dt, 1);
        }
      });
    } else if (this.state === FlyState.Flying) {
      this.legs.forEach((leg) => {
        leg.angle += (-0.35 - leg.angle) * Math.min(6 * dt, 1);
        leg.lift += (0.5 - leg.lift) * Math.min(6 * dt, 1);
      });
    } else if (this.state === FlyState.Caught) {
      this.legs.forEach((leg, index) => {
        leg.angle = 0.5 * Math.sin(this.time * 28 + index * 1.7);
        leg.lift = 0.45 + 0.3 * Math.sin(this.time * 24 + index * 2.1);
      });
    } else {
      this.legs.forEach((leg) => {
        leg.angle += (0 - leg.angle) * Math.min(10 * dt, 1);
        leg.lift += (0 - leg.lift) * Math.min(10 * dt, 1);
      });
    }
  }

  private updateWings(dt: number): void {
    if (this.state !== FlyState.Flying && this.state !== FlyState.Caught) {
      const raiseTarget =
        this.state !== FlyState.Sleeping &&
        (this.liveWing > 0.7 || this.dartTimer > 0 || this.displayTimer > 0)
          ? 1
          : 0;

      this.wingRaise += (raiseTarget - this.wingRaise) * Math.min(8 * dt, 1);
      if (this.wingRaise > 0.01) {
        const raise = this.wingRaise;

        this.setWings(-0.5 * raise, 0.13 + 0.3 * raise);
      } else {
        const k = Math.min(10 * dt, 1);

        this.wings.forEach((wing, i) => {
          const side = i === 0 ? -1 : 1;

          wing.x += (0 - wing.x) * k;
          wing.y += (0 - wing.y) * k;
          wing.z += (side * 0.13 - wing.z) * k;
        });
      }

      return;
    }

    this.flapPhase = (this.flapPhase + dt * (14 + 10 * this.effortCurrent)) % 1;

    const stroke = Math.sin(this.flapPhase * TWO_PI);

    this.setWings(stroke * 0.35, 0.45 + 0.35 * (0.5 + 0.5 * stroke));
  }

  private setWings(x: number, spread: number): void {
    const [left, right] = this.wings;

    left.x = x;
    left.y = 0;
    left.z = -spread;
    right.x = x;
    right.y = 0;
    right.z = spread;
  }
}
