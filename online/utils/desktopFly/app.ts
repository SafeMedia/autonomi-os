
import { Activity } from "utils/desktopFly/activity";
import { FlyAudio } from "utils/desktopFly/audio";
import {
  type BrainResponse,
  type BrainStim,
} from "utils/desktopFly/brain.worker";
import {
  FLIGHT_SPEED_PX_S,
  Fly,
  FlyState,
  type Point,
} from "utils/desktopFly/fly";
import { type Inputs } from "utils/desktopFly/lif";
import {
  drawFly,
  drawRadius,
  type Frame,
  toScene,
} from "utils/desktopFly/render";
import { Rng } from "utils/desktopFly/rng";
import {
  addThreat,
  appearanceThreat,
  cursorThreat,
  isContact,
  type MovingRect,
  rectThreat,
  smallObjectDrive,
  takeoffStartle,
  tapThreat,
  type Threat,
  threatLevel,
} from "utils/desktopFly/senses";
import { circadianActivity, type Signals } from "utils/desktopFly/signals";
import {
  ledgesToScene,
  resetTerrainCache,
  senseTerrain,
} from "utils/desktopFly/terrain";
import {
  classifyPoint,
  senseSheep,
  senseSound,
  SHEEP_ID_BASE,
  WallpaperEye,
} from "utils/desktopFly/vision";

const TERRAIN_INTERVAL = 150;
const AMBIENT_INTERVAL = 2000;
const MAX_FLIES = 5;
const MAX_PENDING_STIMS = 64;
const PULSE_DECAY = 4.5;

const VISION_INTERVAL = 350;
const GRAB_RADIUS = 36;
const CATCH_HOLD_MS = 2600;
const WRIGGLE_CHANCE_PER_S = 0.9;
const GRIP_FALLOFF = 1.6;
const GRIP_FLOOR = 0.12;

const WEAKNESS_PENALTY = 0.6;

const VERDICT_BAND = 2;
const MEET_RADIUS = 20;
const GROUP_RADIUS = 180;

const FLY_CANVAS_ID = "desktop-fly";
const CONTEXT_MENU_SELECTOR = "#__next > nav";

const TWO_PI = Math.PI * 2;

const emptyThreat = (): Threat => ({ loomL: 0, loomR: 0, puff: 0 });

const isGrounded = (fly: Fly): boolean =>
  fly.state !== FlyState.Flying && fly.state !== FlyState.Caught;

const defaultSignals = (): Signals => ({
  arousal: 0,
  backward: false,
  clock: 1,
  escape: false,
  groomDrive: 0,
  lc11: 0,
  lc11Bias: 0,
  loomBias: 0,
  mbApproach: 0,
  mbAvoid: 0,
  nervous: 0,
  sleep: false,
  tempo: 1,
  turnBias: 0,
  walkDrive: 0,
  wingDrive: 0,
});

const defaultInputs = (): Inputs => ({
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
});

type Box = { h: number; w: number; x: number; y: number };

const SIG_LEN = 12;
const SIG_EPS = 0.002;
const sigScratch = new Float64Array(SIG_LEN);

const fillPoseSig = (fly: Fly, out: Float64Array): void => {
  let legs = 0;

  fly.legs.forEach(({ angle, lift }) => {
    legs += Math.abs(angle) + lift;
  });
  /* eslint-disable no-param-reassign */
  out[0] = fly.pos.x;
  out[1] = fly.pos.y;
  out[2] = fly.heading;
  out[3] = fly.scale;
  out[4] = fly.z + fly.surfaceZ;
  out[5] = fly.restDepth;
  out[6] = fly.wingRaise;
  out[7] = fly.tasteTimer > 0 ? fly.time : 0;
  out[8] = legs;
  out[9] = fly.wings[0].x;
  out[10] = fly.wings[0].z;
  out[11] = fly.state;
  /* eslint-enable no-param-reassign */
};

const poseChanged = (fly: Fly, sig: Float64Array): boolean => {
  fillPoseSig(fly, sigScratch);

  for (let k = 0; k < SIG_LEN; k += 1) {
    if (Math.abs(sigScratch[k] - sig[k]) > SIG_EPS) return true;
  }

  return false;
};

const socialContact = (a: Fly, b: Fly, dt: number): void => {
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  const dist = Math.hypot(dx, dy);

  if (dist > MEET_RADIUS + 6) return;

  /* eslint-disable no-param-reassign */
  if (
    dist < MEET_RADIUS &&
    Math.abs(a.surfaceZ - b.surfaceZ) < 3 &&
    (a.state === FlyState.Sleeping) !== (b.state === FlyState.Sleeping)
  ) {
    const sleeper = a.state === FlyState.Sleeping ? a : b;
    const bumper = a.state === FlyState.Sleeping ? b : a;

    sleeper.rouse(bumper.pos);
    sleeper.socialCooldown = 2;
    bumper.socialCooldown = 2;
  }

  if (
    dist < MEET_RADIUS &&
    a.socialCooldown === 0 &&
    b.socialCooldown === 0 &&
    Math.abs(a.surfaceZ - b.surfaceZ) < 3 &&
    a.state !== FlyState.Sleeping &&
    b.state !== FlyState.Sleeping
  ) {
    const away = Math.atan2(-dy, -dx);
    const contest = a.phenotype.sex === b.phenotype.sex;

    if (contest) {
      const male = a.phenotype.sex === "male";
      const scoreA =
        a.phenotype.size * a.phenotype.vigor +
        0.08 * a.dominance -
        (a.subordinateTimer > 0 ? 0.3 : 0);
      const scoreB =
        b.phenotype.size * b.phenotype.vigor +
        0.08 * b.dominance -
        (b.subordinateTimer > 0 ? 0.3 : 0);
      const aWins = Math.random() < scoreA / Math.max(scoreA + scoreB, 0.001);
      const winner = aWins ? a : b;
      const loser = aWins ? b : a;
      const chase = aWins ? away + Math.PI : away;

      winner.socialCooldown = 4;
      if (male) {
        winner.dart(chase, 12 + Math.random() * 3, 0.25 + Math.random() * 0.15);
        winner.wingRaise = 1;
        winner.displayTimer = 1.2 + Math.random() * 1.3;
      } else {
        winner.dart(chase, 10 + Math.random() * 2, 0.15 + Math.random() * 0.1);
      }
      winner.dominance = Math.min(winner.dominance + 1, 6);

      loser.socialCooldown = 4;
      loser.dart(
        chase + (Math.random() - 0.5) * 0.6,
        17 + Math.random() * 4,
        0.4 + Math.random() * 0.3
      );
      loser.dominance = Math.max(loser.dominance - 1, -6);
      loser.subordinateTimer = 60 + Math.random() * 60;
    } else {
      [a, b].forEach((fly, k) => {
        fly.socialCooldown = 3;
        fly.dart(
          away + (k === 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.8,
          13 + Math.random() * 4,
          0.3 + Math.random() * 0.2
        );
      });
    }
  }

  if (
    dist > 0.01 &&
    dist < 14 &&
    Math.abs(a.surfaceZ - b.surfaceZ) < 3 &&
    a.state !== FlyState.Sleeping &&
    b.state !== FlyState.Sleeping &&
    a.freezeTimer === 0 &&
    b.freezeTimer === 0
  ) {
    const push = ((14 - dist) / dist) * 2 * dt;

    a.pos.x -= dx * push;
    a.pos.y -= dy * push;
    b.pos.x += dx * push;
    b.pos.y += dy * push;
  }
  /* eslint-enable no-param-reassign */
};

const steerToward = (from: number, to: number, k: number): number => {
  let d = (to - from) % TWO_PI;

  if (d > Math.PI) d -= TWO_PI;
  if (d < -Math.PI) d += TWO_PI;

  return from + d * k;
};

export class FlyApp {
  private readonly canvas: HTMLCanvasElement;

  private readonly ctx: CanvasRenderingContext2D;

  private readonly container: HTMLElement;

  private readonly worker: Worker;

  private workerReady = false;

  private brainBusy = false;

  private brainSentMs = 0;

  private pendingDt = 0;

  private roster = 0;

  private signals: Signals[] = [];

  private inputsList: Inputs[] = [];

  private readonly pendingStims: BrainStim[] = [];

  private readonly bounds: Point = { x: 0, y: 0 };

  private readonly threatScratch: Threat = emptyThreat();

  private drawBoxes: Box[] = [];

  private drawSigs: Float64Array[] = [];

  private readonly flashBox: Box = { h: 0, w: 0, x: 0, y: 0 };

  private fullRedraw = true;

  private flies: Fly[] = [];

  private pulses: Threat[] = [];

  private wasFlying: boolean[] = [];

  private nextSeed: number;

  private readonly activity = new Activity();

  private terrain: ReturnType<typeof ledgesToScene> = [];

  private movingRects: MovingRect[] = [];

  private prevRectPos = new Map<number, { t: number; x: number; y: number }>();

  private knownWindowIds = new Set<number>();

  private terrainPolled = false;

  private menuWasOpen = false;

  private lastFrameMs = performance.now();

  private lastTerrainMs = 0;

  private lastAmbientMs = 0;

  private frame: Frame = { height: 0, width: 0 };

  private mouseClient?: Point;

  private mouse?: Point;

  private prevMouse?: Point;

  private mouseVel: Point = { x: 0, y: 0 };

  private loomOverride = 0;

  private sleepy = false;

  private circadian = 1;

  private hour = 12;

  private pokePending = false;

  private clickClient?: Point;

  private readonly eye = new WallpaperEye();

  private soundScene: { intensity: number; x: number; y: number }[] = [];

  private catchIndex = -1;

  private catchStartMs = 0;

  private catchGrip = 0;

  private catchFlash?: { ms: number; x: number; y: number };

  private audio?: FlyAudio;

  private rafId = 0;

  private running = false;

  public constructor(circuitUrl: string, container: HTMLElement) {
    const seed = Math.floor(Date.now() / 256);

    this.nextSeed = seed;
    this.container = container;
    this.worker = new Worker(
      new URL("utils/desktopFly/brain.worker", import.meta.url),
      { name: "fly-brains" }
    );
    this.worker.addEventListener("message", this.onBrainMessage, {
      passive: true,
    });
    this.worker.postMessage({ type: "init", url: circuitUrl });
    this.canvas = document.createElement("canvas");
    this.canvas.id = FLY_CANVAS_ID;
    this.canvas.style.position = "absolute";
    this.canvas.style.inset = "0";
    this.canvas.style.pointerEvents = "none";
    this.canvas.style.zIndex = "2000";
    this.canvas.setAttribute("aria-hidden", "true");
    container.append(this.canvas);

    const ctx = this.canvas.getContext("2d", {
      alpha: true,
      desynchronized: true,
    });

    if (!ctx) throw new Error("desktop-fly: no 2d canvas context");

    this.ctx = ctx;
    this.resize();
  }

  private readonly onMouseMove = (event: MouseEvent): void => {
    this.mouseClient = { x: event.clientX, y: event.clientY };
    this.pokePending = true;
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    this.clickClient = { x: event.clientX, y: event.clientY };
    this.pokePending = true;
    this.tryGrab(this.clickClient);
  };

  private readonly onMouseUp = (): void => {
    if (this.catchIndex >= 0) {
      const held = this.flies[this.catchIndex];

      if (held?.state === FlyState.Caught) {
        held.release({ x: this.frame.width, y: this.frame.height });
      }
      this.catchIndex = -1;
    }
  };

  private readonly onKeyDown = (): void => {
    this.pokePending = true;
  };

  private readonly onBrainMessage = ({
    data,
  }: MessageEvent<BrainResponse>): void => {
    if (data.type === "ready") {
      this.workerReady = true;

      return;
    }

    this.brainBusy = false;
    if (data.roster !== this.roster) return;

    data.signals.forEach((made, i) => {
      this.signals[i] = made;
    });
  };

  private tryGrab(client: Point): void {
    if (this.catchIndex >= 0) return;

    const [x, y] = toScene(this.frame, client.x, client.y);
    let nearest = -1;
    let nearestDist = GRAB_RADIUS;

    this.flies.forEach((candidate, i) => {
      if (
        candidate.state === FlyState.Flying ||
        candidate.state === FlyState.Caught
      ) {
        return;
      }

      const dist = Math.hypot(candidate.pos.x - x, candidate.pos.y - y);

      if (dist < nearestDist) {
        nearest = i;
        nearestDist = dist;
      }
    });

    if (nearest < 0) return;

    const fly = this.flies[nearest];
    const grabChance = fly.scareCooldown > 0 || fly.dartTimer > 0 ? 0.6 : 1;

    if (fly.state === FlyState.Sleeping || Math.random() < grabChance) {
      fly.pin({ x, y });
      this.catchIndex = nearest;
      this.catchStartMs = performance.now();
      this.catchGrip = 1 - nearestDist / GRAB_RADIUS;
    }
  }

  public get count(): number {
    return this.flies.length;
  }

  public addFly(): void {
    if (this.flies.length >= MAX_FLIES) return;

    const rng = new Rng(this.nextSeed);

    this.nextSeed += 1;

    const hw = Math.max(this.frame.width / 2 - 100, 50);
    const hh = Math.max(this.frame.height / 2 - 100, 50);
    const fly = new Fly(
      { x: rng.range(-hw, hw), y: rng.range(-hh, hh) },
      this.nextSeed
    );

    this.flies.push(fly);
    this.worker.postMessage({ seed: this.nextSeed, type: "add" });
    this.roster += 1;
    this.signals.push(defaultSignals());
    this.inputsList.push(defaultInputs());
    this.pulses.push(emptyThreat());
    this.wasFlying.push(false);
    this.drawBoxes.push({ h: 0, w: 0, x: 0, y: 0 });
    this.drawSigs.push(new Float64Array(SIG_LEN));
    if (!this.running) this.start();
  }

  public removeFly(): void {
    if (this.flies.length > 0) this.removeFlyAt(this.flies.length - 1);
  }

  private removeFlyAt(index: number): void {
    this.flies.splice(index, 1);
    this.worker.postMessage({ index, type: "remove" });
    this.roster += 1;
    this.signals.splice(index, 1);
    this.inputsList.splice(index, 1);
    this.pulses.splice(index, 1);
    this.wasFlying.splice(index, 1);
    this.drawBoxes.splice(index, 1);
    this.drawSigs.splice(index, 1);
    for (let s = this.pendingStims.length - 1; s >= 0; s -= 1) {
      const stim = this.pendingStims[s];

      if (stim.index === index) this.pendingStims.splice(s, 1);
      else if (stim.index > index) stim.index -= 1;
    }
    this.fullRedraw = true;
    if (this.catchIndex === index) this.catchIndex = -1;
    else if (this.catchIndex > index) this.catchIndex -= 1;
    if (this.flies.length === 0) this.stop();
  }

  public scare(): void {
    this.loomOverride = 0.6;
  }

  public setAudio(enabled: boolean): void {
    if (enabled) {
      this.audio ??= new FlyAudio();
      this.audio.enable();
    } else {
      this.audio?.disable();
    }
  }

  private start(): void {
    if (!this.canvas.isConnected) {
      this.container.append(this.canvas);
      this.resize();
    }
    window.addEventListener("mousemove", this.onMouseMove, { passive: true });
    window.addEventListener("mousedown", this.onMouseDown, {
      capture: true,
      passive: true,
    });
    window.addEventListener("mouseup", this.onMouseUp, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", this.onKeyDown, {
      capture: true,
      passive: true,
    });
    window.DEBUG_FLY_APP = this;
    this.running = true;
    this.lastFrameMs = performance.now();
    this.rafId = window.requestAnimationFrame(this.onFrame);
  }

  public stop(): void {
    this.running = false;
    window.cancelAnimationFrame(this.rafId);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("mousedown", this.onMouseDown, {
      capture: true,
    });
    window.removeEventListener("mouseup", this.onMouseUp, { capture: true });
    window.removeEventListener("keydown", this.onKeyDown, { capture: true });
    this.canvas.remove();
    this.audio?.disable();
    this.catchIndex = -1;
    this.flies = [];
    this.signals = [];
    this.inputsList = [];
    this.pulses = [];
    this.wasFlying = [];
    this.drawBoxes = [];
    this.drawSigs = [];
    this.pendingStims.length = 0;
    this.pendingDt = 0;
    this.fullRedraw = true;
    this.roster += 1;
    this.worker.postMessage({ type: "reset" });
    resetTerrainCache();
    window.DEBUG_FLY_APP = undefined;
  }

  public destroy(): void {
    this.stop();
    this.worker.terminate();
  }

  private resize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const dpr = window.devicePixelRatio || 1;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.frame = { height, width };
    this.terrain = [];
    this.movingRects = [];
    this.prevRectPos.clear();
    this.lastTerrainMs = 0;
    this.fullRedraw = true;
  }

  private readonly onFrame = (nowMs: number): void => {
    if (!this.running) return;

    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    if (rawDt > 0.35) {
      this.prevMouse = undefined;
      this.mouseVel = { x: 0, y: 0 };
    }

    this.lastFrameMs = nowMs;

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    if (width !== this.frame.width || height !== this.frame.height) {
      this.resize();
    }

    if (this.pokePending) {
      this.pokePending = false;
      this.activity.poke();
    }
    this.activity.tick(dt);

    if (nowMs - this.lastTerrainMs >= TERRAIN_INTERVAL) {
      this.pollTerrain(nowMs);
      this.lastTerrainMs = nowMs;
    }
    if (nowMs - this.lastAmbientMs >= AMBIENT_INTERVAL) {
      this.lastAmbientMs = nowMs;
      this.pollAmbient();
    }
    this.pollVision(nowMs);
    if (this.mouseClient) {
      const [x, y] = toScene(
        this.frame,
        this.mouseClient.x,
        this.mouseClient.y
      );

      if (this.mouse) {
        this.mouse.x = x;
        this.mouse.y = y;
      } else {
        this.mouse = { x, y };
      }
    }

    this.bounds.x = this.frame.width;
    this.bounds.y = this.frame.height;
    this.senseFrame(dt);

    const { bounds } = this;

    this.flies.forEach((fly, i) => {
      // eslint-disable-next-line no-param-reassign
      fly.terrain = this.terrain;

      const made = this.signals[i];

      fly.update(dt, bounds, made);
      made.escape = false;
    });

    this.updateCatch(nowMs, dt);
    this.interactFlies(dt);
    this.propagateTakeoffs();

    this.drawScene(nowMs);
    this.audio?.update(this.flies, this.frame.width);

    if (this.running) {
      this.rafId = window.requestAnimationFrame(this.onFrame);
    }
  };

  private updateCatch(nowMs: number, dt: number): void {
    if (this.catchIndex < 0) return;

    const fly = this.flies[this.catchIndex];

    if (fly?.state !== FlyState.Caught) {
      this.catchIndex = -1;

      return;
    }

    const { bounds } = this;

    if (this.mouse) {
      if (fly.pinnedAt) {
        fly.pinnedAt.x = this.mouse.x;
        fly.pinnedAt.y = this.mouse.y;
      } else {
        fly.pinnedAt = { ...this.mouse };
      }
    }
    fly.memory.recordThreat(fly.pos, bounds, dt * 2);

    if (nowMs - this.catchStartMs >= CATCH_HOLD_MS) {
      this.catchFlash = { ms: nowMs, x: fly.pos.x, y: fly.pos.y };
      this.removeFlyAt(this.catchIndex);
    } else if (Math.random() < this.escapeRate(fly) * dt) {
      fly.release(bounds, true);
      this.catchIndex = -1;
    }
  }

  private escapeRate(fly: Fly): number {
    const grip = Math.max((1 - this.catchGrip) ** GRIP_FALLOFF, GRIP_FLOOR);
    const worn = Math.max(...fly.wingDamage);
    const strength = 1 - WEAKNESS_PENALTY * worn;

    return WRIGGLE_CHANCE_PER_S * grip * strength * (1 - 0.5 * fly.grogginess);
  }

  private drawScene(nowMs: number): void {
    let dirty =
      this.fullRedraw || this.catchFlash !== undefined || this.flashBox.w > 0;

    for (let i = 0; i < this.flies.length && !dirty; i += 1) {
      dirty = poseChanged(this.flies[i], this.drawSigs[i]);
    }
    if (!dirty) return;

    const { ctx, frame } = this;

    if (this.fullRedraw) {
      ctx.clearRect(0, 0, frame.width, frame.height);
      this.fullRedraw = false;
    } else {
      this.drawBoxes.forEach(({ h, w, x, y }) => {
        if (w > 0) ctx.clearRect(x, y, w, h);
      });
      if (this.flashBox.w > 0) {
        ctx.clearRect(
          this.flashBox.x,
          this.flashBox.y,
          this.flashBox.w,
          this.flashBox.h
        );
      }
    }
    this.flashBox.w = 0;

    this.flies.forEach((fly, i) => {
      drawFly(ctx, fly, frame);
      fillPoseSig(fly, this.drawSigs[i]);

      const r = drawRadius(fly);
      const box = this.drawBoxes[i];

      box.x = fly.pos.x + frame.width / 2 - r;
      box.y = frame.height / 2 - fly.pos.y - r;
      box.w = r * 2;
      box.h = r * 2;
    });
    this.drawCatchFlash(nowMs);
  }

  private drawCatchFlash(nowMs: number): void {
    if (!this.catchFlash) return;

    const age = (nowMs - this.catchFlash.ms) / 400;

    if (age >= 1) {
      this.catchFlash = undefined;

      return;
    }

    const x = this.catchFlash.x + this.frame.width / 2;
    const y = this.frame.height / 2 - this.catchFlash.y;

    this.ctx.beginPath();
    this.ctx.arc(x, y, 6 + 26 * age, 0, TWO_PI);
    this.ctx.strokeStyle = `rgba(255, 255, 255, ${(0.8 * (1 - age)).toFixed(3)})`;
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
    this.flashBox.x = x - 36;
    this.flashBox.y = y - 36;
    this.flashBox.w = 72;
    this.flashBox.h = 72;
  }

  private interactFlies(dt: number): void {
    const count = this.flies.length;

    if (count < 2) return;

    for (let i = 0; i < count; i += 1) {
      const a = this.flies[i];

      if (isGrounded(a)) {
        let cx = 0;
        let cy = 0;
        let near = 0;

        for (let j = 0; j < count; j += 1) {
          const b = this.flies[j];
          const dx = b.pos.x - a.pos.x;
          const dy = b.pos.y - a.pos.y;
          const dist = Math.hypot(dx, dy);

          if (j !== i && isGrounded(b) && dist <= GROUP_RADIUS) {
            cx += dx;
            cy += dy;
            near += 1;

            if (j > i) socialContact(a, b, dt);
          }
        }

        if (
          near > 0 &&
          a.state === FlyState.Walking &&
          !a.ledge &&
          !a.curiosityTarget &&
          a.homingTimer === 0 &&
          a.scareCooldown === 0 &&
          a.dartTimer === 0 &&
          Math.random() < 0.15 * a.phenotype.sociability * dt
        ) {
          a.heading = steerToward(
            a.heading,
            Math.atan2(cy / near, cx / near),
            0.3
          );
        }
      }
    }
  }

  private propagateTakeoffs(): void {
    this.flies.forEach((fly, i) => {
      const flying = fly.state === FlyState.Flying;

      if (flying && !this.wasFlying[i]) {
        this.flies.forEach((other, j) => {
          if (i === j) return;

          const pulse = takeoffStartle(other.pos, other.heading, fly.pos);

          if (threatLevel(pulse) > 0.01) addThreat(this.pulses[j], pulse);
        });
      }
      this.wasFlying[i] = flying;
    });
  }

  private pollVision(nowMs: number): void {
    const { height, width } = this.frame;

    this.flies.forEach((fly, flyIndex) => {
      if (nowMs < fly.nextLookMs) return;
      /* eslint-disable no-param-reassign */
      fly.nextLookMs = nowMs + VISION_INTERVAL * (0.7 + Math.random() * 0.9);

      if (
        fly.state === FlyState.Flying ||
        fly.state === FlyState.Caught ||
        fly.state === FlyState.Sleeping
      ) {
        fly.lightSteer = 0;
        /* eslint-enable no-param-reassign */

        return;
      }

      const sx = fly.pos.x + width / 2;
      const sy = height / 2 - fly.pos.y;
      const under = classifyPoint(sx, sy);

      if (under) {
        fly.memory.observe(under.key, under.kind, under.label, fly.pos);
      }

      const ax = fly.pos.x + Math.cos(fly.heading) * 60;
      const ay = fly.pos.y + Math.sin(fly.heading) * 60;
      const ahead = classifyPoint(ax + width / 2, height / 2 - ay);

      const focus = [ahead, under].find(
        (seen) =>
          seen &&
          (seen.kind === "icon" ||
            seen.kind === "sheep" ||
            seen.kind === "window")
      );

      if (focus) {
        this.pendingStims.push({
          durationMs: Math.round(VISION_INTERVAL * 1.6),
          index: flyIndex,
          key: focus.key,
          salt: fly.mbSalt,
          strength: 0.1,
        });
        if (fly.mbFocusKey !== focus.key) {
          /* eslint-disable no-param-reassign */
          fly.mbFocusKey = focus.key;
          fly.mbEvoked = 0;
          /* eslint-enable no-param-reassign */
        }
        // eslint-disable-next-line no-param-reassign
        fly.mbFocusMs = nowMs;
      }

      if (ahead && ahead.key !== under?.key) {
        const novelty = fly.memory.observe(ahead.key, ahead.kind, ahead.label, {
          x: ax,
          y: ay,
        });
        const interesting =
          ahead.kind === "icon" ||
          ahead.kind === "sheep" ||
          ahead.kind === "window";

        const verdict = fly.mbEvoked - fly.mbVerdictMean;
        const dislikes =
          fly.mbFocusKey === ahead.key && verdict < -VERDICT_BAND;
        const likes = fly.mbFocusKey === ahead.key && verdict > VERDICT_BAND;

        if (dislikes && interesting) {
          /* eslint-disable no-param-reassign */
          fly.curiosityTarget = undefined;
          if (fly.state === FlyState.Walking && Math.random() < 0.6) {
            fly.heading += Math.PI * (0.6 + Math.random() * 0.4);
          }
          /* eslint-enable no-param-reassign */
          fly.memory.recordThreat(
            { x: ax, y: ay },
            { x: width, y: height },
            0.08
          );
        }

        if (
          novelty > 0.6 &&
          interesting &&
          !dislikes &&
          !fly.curiosityTarget &&
          fly.homingTimer === 0 &&
          fly.scareCooldown === 0 &&
          (fly.state === FlyState.Walking || fly.state === FlyState.Idle) &&
          Math.random() < (likes ? 0.75 : 0.45)
        ) {
          const px =
            ahead.rect.left +
            ahead.rect.width * (0.2 + Math.random() * 0.6) -
            width / 2;
          const py =
            height / 2 -
            (ahead.rect.top + ahead.rect.height * (0.2 + Math.random() * 0.6));

          if (Math.hypot(px - fly.pos.x, py - fly.pos.y) < 320) {
            fly.investigate({ x: px, y: py });
          }
        }
      }

      const lookLx = sx + Math.cos(fly.heading + 0.6) * 90;
      const lookLy = sy - Math.sin(fly.heading + 0.6) * 90;
      const lookRx = sx + Math.cos(fly.heading - 0.6) * 90;
      const lookRy = sy - Math.sin(fly.heading - 0.6) * 90;
      const brightL = this.eye.brightnessAt(lookLx, lookLy);
      const brightR = this.eye.brightnessAt(lookRx, lookRy);
      let steer = 0;

      if (brightL !== undefined && brightR !== undefined) {
        steer = (brightL - brightR) * 0.8 * fly.phenotype.photoPref;
        if (fly.drowsy) steer = -steer;
      }
      // eslint-disable-next-line no-param-reassign
      fly.lightSteer = Math.min(Math.max(steer, -0.6), 0.6);
    });
  }

  private pollTerrain(nowMs: number): void {
    const { height, width } = this.frame;
    const { ledges, rects } = senseTerrain(width, height);

    this.terrain = ledgesToScene(ledges, width, height);

    const pollDt = Math.max((nowMs - this.lastTerrainMs) / 1000, 0.05);
    const currentIds = new Set<number>();
    const nextPos = new Map<number, { t: number; x: number; y: number }>();

    this.movingRects = rects.map(({ bottom, id, left, right, top }) => {
      const cx = (left + right) / 2 - width / 2;
      const cy = height / 2 - (top + bottom) / 2;
      const prev = this.prevRectPos.get(id);
      const vx = prev ? (cx - prev.x) / pollDt : 0;
      const vy = prev ? (cy - prev.y) / pollDt : 0;

      currentIds.add(id);
      nextPos.set(id, { t: nowMs, x: cx, y: cy });

      if (!prev && this.terrainPolled && !this.knownWindowIds.has(id)) {
        this.startleAt({ x: cx, y: cy }, `window-${id}`);
      }

      return {
        id,
        vx,
        vy,
        x0: left - width / 2,
        x1: right - width / 2,
        y0: height / 2 - bottom,
        y1: height / 2 - top,
      };
    });

    senseSheep().forEach(({ id, rect }) => {
      const cx = (rect.left + rect.right) / 2 - width / 2;
      const cy = height / 2 - (rect.top + rect.bottom) / 2;
      const prev = this.prevRectPos.get(id);
      const vx = prev ? (cx - prev.x) / pollDt : 0;
      const vy = prev ? (cy - prev.y) / pollDt : 0;

      currentIds.add(id);
      nextPos.set(id, { t: nowMs, x: cx, y: cy });

      if (!prev && this.terrainPolled && !this.knownWindowIds.has(id)) {
        this.startleAt({ x: cx, y: cy }, `sheep-${id}`);
      }

      this.movingRects.push({
        id,
        vx,
        vy,
        x0: rect.left - width / 2,
        x1: rect.right - width / 2,
        y0: height / 2 - rect.bottom,
        y1: height / 2 - rect.top,
      });
    });
    this.prevRectPos = nextPos;
    this.knownWindowIds = currentIds;
    this.terrainPolled = true;

    this.soundScene = senseSound().map(({ intensity, x, y }) => ({
      intensity,
      x: x - width / 2,
      y: height / 2 - y,
    }));

    const menu = document.querySelector(CONTEXT_MENU_SELECTOR);
    const menuOpen = menu instanceof HTMLElement && menu.offsetHeight > 0;

    if (menuOpen && !this.menuWasOpen) {
      const { bottom, left, right, top } = menu.getBoundingClientRect();

      this.startleAt(
        {
          x: (left + right) / 2 - width / 2,
          y: height / 2 - (top + bottom) / 2,
        },
        "context-menu"
      );
    }
    this.menuWasOpen = menuOpen;
  }

  private startleAt(at: Point, key?: string): void {
    this.flies.forEach((fly, i) => {
      const novelty = key ? fly.memory.observe(key, "appearance", key, at) : 1;
      const pulse = appearanceThreat(
        fly.pos,
        fly.heading,
        at,
        0.55 * (0.3 + 0.7 * novelty)
      );

      if (threatLevel(pulse) > 0.01) addThreat(this.pulses[i], pulse);
    });
  }

  private pollAmbient(): void {
    this.eye.refresh(this.container);
    const now = new Date();
    const hour = now.getHours() + now.getMinutes() / 60;

    this.hour = hour;
    this.circadian = circadianActivity(hour);

    const idle = this.activity.idleFor();

    this.sleepy = (idle > 600 && !(hour >= 6 && hour < 22)) || idle > 1800;
  }

  private senseFrame(dt: number): void {
    if (this.mouse && this.prevMouse && dt > 0) {
      const vx = (this.mouse.x - this.prevMouse.x) / dt;
      const vy = (this.mouse.y - this.prevMouse.y) / dt;

      this.mouseVel.x += (vx - this.mouseVel.x) * 0.4;
      this.mouseVel.y += (vy - this.mouseVel.y) * 0.4;
    }
    if (this.mouse) {
      if (this.prevMouse) {
        this.prevMouse.x = this.mouse.x;
        this.prevMouse.y = this.mouse.y;
      } else {
        this.prevMouse = { ...this.mouse };
      }
    }

    let click: Point | undefined;

    if (this.clickClient) {
      const [x, y] = toScene(
        this.frame,
        this.clickClient.x,
        this.clickClient.y
      );

      click = { x, y };
      this.clickClient = undefined;
    }

    this.loomOverride = Math.max(this.loomOverride - dt * 1.2, 0);

    const pulseDecay = Math.exp(-PULSE_DECAY * dt);
    const vibration = this.activity.vibration();
    const { bounds } = this;

    this.flies.forEach((fly, i) => {
      const threat = this.threatScratch;

      threat.loomL = 0;
      threat.loomR = 0;
      threat.puff = 0;

      if (this.mouse) {
        addThreat(
          threat,
          cursorThreat(fly.pos, fly.heading, this.mouse, this.mouseVel)
        );
      }
      this.movingRects.forEach((rect) => {
        if (rect.id !== fly.ledge?.id) {
          addThreat(threat, rectThreat(fly.pos, fly.heading, rect));
        }
      });
      const caught = fly.state === FlyState.Caught;
      let touched = false;

      if (click && !caught) {
        const swat = tapThreat(fly.pos, fly.heading, click);

        if (threatLevel(swat) > 0.01) addThreat(this.pulses[i], swat);
        touched = isContact(fly.pos, click);
      }

      const pulse = this.pulses[i];

      addThreat(threat, pulse);
      pulse.loomL *= pulseDecay;
      pulse.loomR *= pulseDecay;
      pulse.puff *= pulseDecay;

      threat.loomL = Math.min(threat.loomL + this.loomOverride, 1);
      threat.loomR = Math.min(threat.loomR + this.loomOverride, 1);

      if (caught) {
        threat.loomL = 1;
        threat.loomR = 1;
        threat.puff = 1;
      }

      let hum = 0;

      this.soundScene.forEach(({ intensity, x, y }) => {
        const d = Math.hypot(x - fly.pos.x, y - fly.pos.y);

        hum += intensity * Math.max(1 - d / 420, 0);
      });
      if (hum > 0) {
        hum = Math.min(hum, 1) * (0.55 + 0.45 * Math.sin(fly.time * 4.4));
        threat.puff = Math.min(threat.puff + hum * 0.35, 1);
        if (hum > 0.5) {
          fly.memory.recordThreat(fly.pos, bounds, hum * dt * 0.4);
        }
      }

      const level = threatLevel(threat);

      if (level > 0.3) {
        fly.memory.recordThreat(fly.pos, bounds, level * dt * 1.5);
      } else if (fly.state !== FlyState.Flying) {
        fly.memory.recordCalm(fly.pos, bounds, dt);
      }

      const loomGain =
        Math.min(Math.max(2 - fly.phenotype.boldness, 0.7), 1.25) *
        (1 + 0.35 * fly.agitation);

      const inputs = this.inputsList[i];

      inputs.loomL = Math.min(threat.loomL * loomGain, 1);
      inputs.loomR = Math.min(threat.loomR * loomGain, 1);
      inputs.airPuff = Math.max(threat.puff, vibration * 0.3);
      inputs.gaitDrive = fly.walkingIntensity();
      inputs.gaitPhase = fly.gaitPhase;
      const circadian = circadianActivity(
        (this.hour - fly.phenotype.chronotype + 24) % 24
      );

      inputs.activityScale =
        (1 - (1 - circadian) * 0.35) *
        (this.sleepy ? 0.75 : 1) *
        (0.9 + 0.1 * fly.phenotype.vigor) *
        (fly.drowsy ? 0.88 : 1);
      const sleepDepth =
        fly.state === FlyState.Sleeping
          ? fly.restDepth * (0.5 + 0.5 * Math.min(fly.stateAge / 240, 1))
          : 0;

      inputs.sensoryGate = 1 - 0.6 * sleepDepth;
      inputs.rotation = fly.headingRate;

      let smallL = 0;
      let smallR = 0;

      if (this.mouse) {
        const [l, r] = smallObjectDrive(
          fly.pos,
          fly.heading,
          this.mouse,
          Math.hypot(this.mouseVel.x, this.mouseVel.y),
          140,
          460
        );

        smallL += l;
        smallR += r;
      }
      this.flies.forEach((other, j) => {
        if (j !== i) {
          const speed =
            other.state === FlyState.Flying
              ? FLIGHT_SPEED_PX_S
              : Math.abs(other.speed);
          const [l, r] = smallObjectDrive(
            fly.pos,
            fly.heading,
            other.pos,
            speed,
            30,
            320
          );

          smallL += l;
          smallR += r;
        }
      });
      this.movingRects.forEach((rect) => {
        if (rect.id >= SHEEP_ID_BASE) {
          const [l, r] = smallObjectDrive(
            fly.pos,
            fly.heading,
            { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 },
            Math.hypot(rect.vx, rect.vy),
            40,
            380
          );

          smallL += l;
          smallR += r;
        }
      });
      inputs.smallObjL = Math.min(smallL, 1);
      inputs.smallObjR = Math.min(smallR, 1);

      const focusFresh =
        fly.mbFocusKey !== undefined &&
        performance.now() - fly.mbFocusMs < 1200;

      /* eslint-disable no-param-reassign */
      if (focusFresh && fly.mbPulseCooldown === 0) {
        if (level > 0.5 || touched) {
          this.pendingStims.push({
            durationMs: 250,
            group: "ppl1",
            index: i,
            strength: 0.2,
          });
          fly.mbPulseCooldown = 1.2;
        } else if (
          level < 0.1 &&
          (fly.state === FlyState.Grooming || fly.tasteTimer > 0) &&
          Math.random() < 0.5 * dt
        ) {
          this.pendingStims.push({
            durationMs: 250,
            group: "pam",
            index: i,
            strength: 0.15,
          });
          fly.mbPulseCooldown = 1.5;
        }
      }
      /* eslint-enable no-param-reassign */

      if (click && threat.puff > 0.3) {
        this.pendingStims.push({
          durationMs: 130,
          group: "sens",
          index: i,
          strength: 0.2,
        });
      }
      if (touched && fly.scareCooldown === 0) {
        this.pendingStims.push({
          durationMs: 30,
          group: "gf",
          index: i,
          strength: 0.6,
        });
      }

      const made = this.signals[i];

      made.clock = circadian;
      made.sleep = this.sleepy || fly.drowsy;

      const diff = made.mbApproach - made.mbAvoid;

      /* eslint-disable no-param-reassign */
      if (focusFresh) {
        fly.mbSeen += dt;

        const tau = Math.min(0.5 + fly.mbSeen, 120);

        if (fly.mbSeen > 2) {
          fly.mbEvoked +=
            (diff - fly.mbBaseline - fly.mbEvoked) * Math.min(dt / 3, 1);
          fly.mbVerdictMean +=
            (fly.mbEvoked - fly.mbVerdictMean) * Math.min(dt / 90, 1);
        }
        fly.mbBaseline += (diff - fly.mbBaseline) * Math.min(dt / tau, 1);
      }
      /* eslint-enable no-param-reassign */
    });

    this.pendingDt = Math.min(this.pendingDt + dt, 0.25);
    if (this.pendingStims.length > MAX_PENDING_STIMS) {
      this.pendingStims.splice(0, this.pendingStims.length - MAX_PENDING_STIMS);
    }
    if (this.brainBusy && performance.now() - this.brainSentMs > 2000) {
      this.brainBusy = false;
    }
    if (this.workerReady && !this.brainBusy && this.flies.length > 0) {
      this.worker.postMessage({
        dt: this.pendingDt,
        inputs: this.inputsList,
        roster: this.roster,
        stims: this.pendingStims,
        type: "frame",
      });
      this.brainBusy = true;
      this.brainSentMs = performance.now();
      this.pendingDt = 0;
      this.pendingStims.length = 0;
    }
  }
}

declare global {
  interface Window {
    DEBUG_FLY_APP?: FlyApp;
  }
}
