
import { type Point } from "utils/desktopFly/fly";

export type Threat = {
  loomL: number;
  loomR: number;
  puff: number;
};

export type MovingRect = {
  id: number;
  vx: number;
  vy: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
};

const clamp = (value: number, lo: number, hi: number): number =>
  Math.min(Math.max(value, lo), hi);

const rearBlindness = (cosBearing: number): number =>
  clamp((-cosBearing - Math.SQRT1_2) / (1 - Math.SQRT1_2), 0, 1);

const eyePair: [number, number] = [0, 0];

const eyeSplit = (
  heading: number,
  rdX: number,
  rdY: number
): [number, number] => {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const crossZ = cos * rdY - sin * rdX;
  const cosBearing = cos * rdX + sin * rdY;
  const blind = 1 - 0.94 * rearBlindness(cosBearing);

  eyePair[0] = clamp(0.5 + 0.5 * crossZ, 0.12, 1) * blind;
  eyePair[1] = clamp(0.5 - 0.5 * crossZ, 0.12, 1) * blind;

  return eyePair;
};

export const cursorThreat = (
  pos: Point,
  heading: number,
  mouse: Point,
  mouseVel: Point
): Threat => {
  const relX = mouse.x - pos.x;
  const relY = mouse.y - pos.y;
  const dist = Math.max(Math.hypot(relX, relY), 20);
  const approach = -(relX * mouseVel.x + relY * mouseVel.y) / dist;
  const speed2 = Math.hypot(mouseVel.x, mouseVel.y);
  const miss =
    speed2 > 1
      ? Math.abs(relX * mouseVel.y - relY * mouseVel.x) / speed2
      : dist;
  const onCourse = clamp(1 - miss / 110, 0, 1);
  let loom =
    clamp((approach / dist) * 1.2, 0, 1) *
    onCourse *
    clamp(1 - dist / 800, 0, 1);

  loom += clamp((130 - dist) / 130, 0, 1) * 0.5;
  loom += clamp((50 - dist) / 50, 0, 1) * 0.4;
  loom = clamp(loom, 0, 1);

  const [lw, rw] = eyeSplit(heading, relX / dist, relY / dist);
  const speed = Math.hypot(mouseVel.x, mouseVel.y);
  const puff = clamp(speed / 1500, 0, 1) * clamp(1 - dist / 500, 0, 1);

  return { loomL: loom * lw, loomR: loom * rw, puff };
};

const RECT_THREAT_RADIUS = 460;
const EXPANSION_SCALE = 5;

export const rectThreat = (
  pos: Point,
  heading: number,
  rect: MovingRect
): Threat => {
  const none = { loomL: 0, loomR: 0, puff: 0 };
  const speed = Math.hypot(rect.vx, rect.vy);

  if (speed < 30) return none;

  const nx = clamp(pos.x, rect.x0, rect.x1);
  const ny = clamp(pos.y, rect.y0, rect.y1);
  const relX = nx - pos.x;
  const relY = ny - pos.y;
  const dist = Math.max(Math.hypot(relX, relY), 10);

  if (dist > RECT_THREAT_RADIUS) return none;

  const closing = -(rect.vx * relX + rect.vy * relY) / dist;

  if (closing <= 0) return none;

  const expansion = closing / dist;
  const urgency = 1 - Math.exp(-expansion / EXPANSION_SCALE);
  const proximity = 1 - dist / RECT_THREAT_RADIUS;
  const loom = clamp(urgency * proximity * 1.6, 0, 1);

  const [lw, rw] =
    dist > 12 ? eyeSplit(heading, relX / dist, relY / dist) : [0.65, 0.65];

  return {
    loomL: loom * lw,
    loomR: loom * rw,
    puff: clamp(speed / 2000, 0, 0.6) * clamp(1 - dist / 300, 0, 1),
  };
};

export const smallObjectDrive = (
  pos: Point,
  heading: number,
  at: Point,
  speed: number,
  dist0: number,
  dist1: number
): [number, number] => {
  const relX = at.x - pos.x;
  const relY = at.y - pos.y;
  const dist = Math.hypot(relX, relY);

  if (dist < dist0 || dist > dist1 || speed < 15) {
    eyePair[0] = 0;
    eyePair[1] = 0;

    return eyePair;
  }

  const strength =
    clamp(speed / 150, 0, 1) *
    clamp(1 - (dist - dist0) / (dist1 - dist0), 0.2, 1);
  const [lw, rw] = eyeSplit(heading, relX / dist, relY / dist);

  eyePair[0] = strength * lw;
  eyePair[1] = strength * rw;

  return eyePair;
};

const TAP_RADIUS = 260;
const CONTACT_RADIUS = 32;

export const isContact = (pos: Point, click: Point): boolean =>
  Math.hypot(click.x - pos.x, click.y - pos.y) < CONTACT_RADIUS;

export const tapThreat = (
  pos: Point,
  heading: number,
  click: Point
): Threat => {
  const relX = click.x - pos.x;
  const relY = click.y - pos.y;
  const dist = Math.max(Math.hypot(relX, relY), 15);

  if (dist > TAP_RADIUS) return { loomL: 0, loomR: 0, puff: 0 };

  const strength = clamp(1 - dist / TAP_RADIUS, 0, 1);
  const [lw, rw] = eyeSplit(heading, relX / dist, relY / dist);
  const loom = 0.9 * strength;

  return {
    loomL: loom * lw,
    loomR: loom * rw,
    puff: 0.8 * strength,
  };
};

const STARTLE_RADIUS = 260;

export const takeoffStartle = (
  pos: Point,
  heading: number,
  takeoffAt: Point
): Threat => {
  const relX = takeoffAt.x - pos.x;
  const relY = takeoffAt.y - pos.y;
  const dist = Math.max(Math.hypot(relX, relY), 15);

  if (dist > STARTLE_RADIUS || dist < 1) {
    return { loomL: 0, loomR: 0, puff: 0 };
  }

  const strength = 0.45 * clamp(1 - dist / STARTLE_RADIUS, 0, 1);
  const [lw, rw] = eyeSplit(heading, relX / dist, relY / dist);

  return {
    loomL: strength * lw,
    loomR: strength * rw,
    puff: 0.25 * strength,
  };
};

const APPEAR_RADIUS = 520;

export const appearanceThreat = (
  pos: Point,
  heading: number,
  at: Point,
  strength = 0.55
): Threat => {
  const relX = at.x - pos.x;
  const relY = at.y - pos.y;
  const dist = Math.max(Math.hypot(relX, relY), 15);

  if (dist > APPEAR_RADIUS) return { loomL: 0, loomR: 0, puff: 0 };

  const falloff = clamp(1 - dist / APPEAR_RADIUS, 0, 1);
  const [lw, rw] = eyeSplit(heading, relX / dist, relY / dist);
  const loom = strength * (0.35 + 0.65 * falloff);

  return {
    loomL: loom * lw,
    loomR: loom * rw,
    puff: 0.3 * strength * falloff,
  };
};

export const addThreat = (into: Threat, threat: Threat): void => {
  /* eslint-disable no-param-reassign */
  into.loomL = clamp(into.loomL + threat.loomL, 0, 1);
  into.loomR = clamp(into.loomR + threat.loomR, 0, 1);
  into.puff = clamp(into.puff + threat.puff, 0, 1);
  /* eslint-enable no-param-reassign */
};

export const threatLevel = ({ loomL, loomR, puff }: Threat): number =>
  Math.max(loomL, loomR) + 0.3 * puff;
