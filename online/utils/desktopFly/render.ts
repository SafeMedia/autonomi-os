
import { type Fly, FlyState } from "utils/desktopFly/fly";

const THORAX_RGB: [number, number, number] = [139, 102, 54];
const SCUTELLUM_RGB: [number, number, number] = [116, 84, 44];
const ABDOMEN_RGB: [number, number, number] = [168, 126, 66];
const HEAD_RGB: [number, number, number] = [148, 109, 57];
const EYE_RGB: [number, number, number] = [184, 46, 32];
const LEG_RGB: [number, number, number] = [84, 60, 34];
const WING = "rgba(208, 218, 232, 0.28)";
const WING_VEIN = "rgba(122, 140, 162, 0.34)";
const HALTERE = "rgb(216, 192, 142)";

type Palette = {
  abdomen: string;
  band: string;
  eye: string;
  head: string;
  leg: string;
  scutellum: string;
  thorax: string;
  tip: string;
};

const shade = ([r, g, b]: [number, number, number], tone: number): string =>
  `rgb(${Math.min(Math.round(r * tone), 255)}, ${Math.min(
    Math.round(g * tone),
    255
  )}, ${Math.min(Math.round(b * tone), 255)})`;

const palettes = new WeakMap<Fly, Palette>();

const paletteFor = (fly: Fly): Palette => {
  let palette = palettes.get(fly);

  if (!palette) {
    const { bandStrength, tone } = fly.phenotype;
    const eyeTone = 1 + (tone - 1) * 0.5;

    palette = {
      abdomen: shade(ABDOMEN_RGB, tone),
      band: `rgba(52, 36, 20, ${Math.min(0.62 * bandStrength, 0.85).toFixed(3)})`,
      eye: shade(EYE_RGB, eyeTone),
      head: shade(HEAD_RGB, tone),
      leg: shade(LEG_RGB, tone),
      scutellum: shade(SCUTELLUM_RGB, tone),
      thorax: shade(THORAX_RGB, tone),
      tip: `rgba(43, 29, 16, ${Math.min(0.85 * bandStrength, 0.97).toFixed(3)})`,
    };
    palettes.set(fly, palette);
  }

  return palette;
};

const HEAD_Y = 7;
const THORAX_Y = 1.4;
const ABDOMEN_Y = -5.6;
const LEG_ATTACH: [number, number][] = [
  [2.6, 4.6],
  [-2.6, 4.6],
  [3.2, 1.6],
  [-3.2, 1.6],
  [2.9, -1],
  [-2.9, -1],
];
const LEG_LEN = 7.2;

const HALF_PI = Math.PI / 2;

const SIDES = [-1, 1];
const MALE_BANDS = [0.05, 0.42];
const FEMALE_BANDS = [-0.62, -0.35, 0.05, 0.42];
const OCELLI: [number, number][] = [
  [0, 0.55],
  [-0.62, -0.35],
  [0.62, -0.35],
];
const WING_NOTCHES = [0.55, 0.86];

export type Frame = {
  height: number;
  width: number;
};

const toScreen = (frame: Frame, x: number, y: number): [number, number] => [
  x + frame.width / 2,
  frame.height / 2 - y,
];

export const toScene = (
  frame: Frame,
  x: number,
  y: number
): [number, number] => [x - frame.width / 2, frame.height / 2 - y];

class Pose {
  public readonly origin: [number, number];

  public readonly forward: [number, number];

  public readonly right: [number, number];

  public readonly scale: number;

  private readonly point: [number, number] = [0, 0];

  public constructor(fly: Fly, frame: Frame) {
    this.origin = toScreen(frame, fly.pos.x, fly.pos.y);

    const sin = Math.sin(fly.heading);
    const cos = Math.cos(fly.heading);
    const fore = Math.cos(fly.pitch);

    this.forward = [cos * fore, -sin * fore];
    this.right = [sin, cos];
    this.scale = fly.scale;
  }

  public at(x: number, y: number): [number, number] {
    const sx = x * this.scale;
    const sy = y * this.scale;
    const { point } = this;

    point[0] = this.origin[0] + this.forward[0] * sy + this.right[0] * sx;
    point[1] = this.origin[1] + this.forward[1] * sy + this.right[1] * sx;

    return point;
  }

  public bodyAngle(extra: number): number {
    return Math.atan2(this.forward[1], this.forward[0]) - HALF_PI + extra;
  }

  public px(units: number): number {
    return units * this.scale;
  }
}

const ellipse = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  fill: string
): void => {
  ctx.beginPath();
  ctx.ellipse(
    cx,
    cy,
    Math.max(rx, 0.1),
    Math.max(ry, 0.1),
    angle,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = fill;
  ctx.fill();
};

const line = (
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  stroke: string
): void => {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineWidth = Math.max(width, 0.4);
  ctx.strokeStyle = stroke;
  ctx.lineCap = "round";
  ctx.stroke();
};

const drawShadow = (
  ctx: CanvasRenderingContext2D,
  fly: Fly,
  frame: Frame
): void => {
  const lift = Math.min(Math.max((fly.z + fly.surfaceZ) / 90, 0), 1);
  const [sx, sy] = toScreen(
    frame,
    fly.pos.x - 10 * lift,
    fly.pos.y - 16 * lift
  );
  const alpha = (0.29 * (1 - 0.7 * lift)).toFixed(3);
  const spread = 1 + 0.6 * lift;
  const angle =
    Math.atan2(-Math.sin(fly.heading), Math.cos(fly.heading)) - HALF_PI;

  ellipse(
    ctx,
    sx,
    sy,
    4 * fly.scale * spread,
    8.5 * fly.scale * spread,
    angle,
    `rgba(0, 0, 0, ${alpha})`
  );
};

const drawLegs = (
  ctx: CanvasRenderingContext2D,
  fly: Fly,
  p: Pose,
  legColor: string,
  combColor: string
): void => {
  const male = fly.phenotype.sex === "male";

  fly.legs.forEach((leg, index) => {
    const [ax, ay] = LEG_ATTACH[index];
    const reach = LEG_LEN * (1 - 0.3 * leg.lift) * (1 - 0.3 * fly.restDepth);
    const dir = leg.baseYaw + leg.swingSign * leg.angle;
    const [rootX, rootY] = p.at(ax, ay);
    const kneeLX = ax + Math.cos(dir) * reach * 0.5;
    const kneeLY = ay + Math.sin(dir) * reach * 0.5;
    const fold = dir + leg.swingSign * 0.9;
    const [kneeX, kneeY] = p.at(kneeLX, kneeLY);
    const [footX, footY] = p.at(
      kneeLX + Math.cos(fold) * reach * 0.5,
      kneeLY + Math.sin(fold) * reach * 0.5
    );

    line(ctx, rootX, rootY, kneeX, kneeY, p.px(0.8), legColor);
    line(ctx, kneeX, kneeY, footX, footY, p.px(0.6), legColor);
    if (male && leg.isFront) {
      const combX = kneeX + (footX - kneeX) * 0.55;
      const combY = kneeY + (footY - kneeY) * 0.55;

      line(ctx, combX, combY, footX, footY, p.px(1.05), combColor);
    }
  });
};

const drawWings = (ctx: CanvasRenderingContext2D, fly: Fly, p: Pose): void => {
  const HALF_LEN = 7.8 * fly.phenotype.wingLen;

  fly.wings.forEach((wing, i) => {
    const side = i === 0 ? -1 : 1;
    const wear = fly.wingDamage[i];
    const sweep = 0.12 + Math.abs(wing.z) * 1.25;
    const foreshorten = 1 - 0.4 * Math.abs(wing.x);
    const len = HALF_LEN * foreshorten * (1 - 0.4 * wear);
    const [cx, cy] = p.at(
      side * 1.4 + side * len * Math.sin(sweep),
      THORAX_Y - 1.6 - len * Math.cos(sweep)
    );
    const angle = p.bodyAngle(-side * sweep);

    const halfWidth = p.px(1.8 * (1 - 0.45 * wear));

    if (wear > 0.02) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        cx - p.px(len) * 2 - 8,
        cy - p.px(len) * 2 - 8,
        p.px(len) * 4 + 16,
        p.px(len) * 4 + 16
      );
      WING_NOTCHES.forEach((along, n) => {
        const reach = p.px(len) * along;
        const outward = halfWidth * (n === 0 ? 0.9 : 0.5);
        const nx =
          cx + Math.cos(angle + HALF_PI) * reach + Math.cos(angle) * outward;
        const ny =
          cy + Math.sin(angle + HALF_PI) * reach + Math.sin(angle) * outward;

        ctx.moveTo(nx, ny);
        ctx.arc(nx, ny, Math.max(p.px(1.2 + 2.6 * wear), 1.1), 0, Math.PI * 2);
      });
      ctx.clip("evenodd");
      ellipse(ctx, cx, cy, halfWidth, p.px(len), angle, WING);
      ctx.restore();
    } else {
      ellipse(ctx, cx, cy, halfWidth, p.px(len), angle, WING);
    }
    ellipse(ctx, cx, cy, p.px(0.35), p.px(len * 0.85), angle, WING_VEIN);
    ellipse(
      ctx,
      cx + Math.cos(angle) * p.px(0.9),
      cy + Math.sin(angle) * p.px(0.9),
      p.px(0.28),
      p.px(len * 0.7),
      angle,
      WING_VEIN
    );
  });
};

const drawHalteres = (
  ctx: CanvasRenderingContext2D,
  fly: Fly,
  p: Pose
): void => {
  SIDES.forEach((side) => {
    const [bx, by] = p.at(side * 1.8, THORAX_Y - 2.4);
    const [knobX, knobY] = p.at(side * 3, THORAX_Y - 3.3);

    line(ctx, bx, by, knobX, knobY, p.px(0.4), HALTERE);
    ellipse(ctx, knobX, knobY, p.px(0.55), p.px(0.55), 0, HALTERE);
  });
};

export const drawRadius = (fly: Fly): number => 20 * fly.scale + 24;

export const drawFly = (
  ctx: CanvasRenderingContext2D,
  fly: Fly,
  frame: Frame
): void => {
  drawShadow(ctx, fly, frame);

  const p = new Pose(fly, frame);
  const palette = paletteFor(fly);
  const isMale = fly.phenotype.sex === "male";
  const abLen = isMale ? 4.9 : 5.6;

  drawLegs(ctx, fly, p, palette.leg, palette.tip);

  const [ax, ay] = p.at(0, ABDOMEN_Y);

  ellipse(
    ctx,
    ax,
    ay,
    p.px(3.3),
    p.px(abLen) * fly.breath,
    p.bodyAngle(0),
    palette.abdomen
  );
  (isMale ? MALE_BANDS : FEMALE_BANDS).forEach((k) => {
    const [bx, by] = p.at(0, ABDOMEN_Y + k * abLen);

    ellipse(
      ctx,
      bx,
      by,
      p.px(3.2 * (1 - 0.35 * Math.abs(k))),
      p.px(0.7 + 0.6 * Math.max(-k, 0)),
      p.bodyAngle(0),
      palette.band
    );
  });
  if (isMale) {
    const [mx, my] = p.at(0, ABDOMEN_Y - 2.2);

    ellipse(
      ctx,
      mx,
      my,
      p.px(2.9),
      p.px(2.7) * fly.breath,
      p.bodyAngle(0),
      palette.tip
    );
  } else {
    const [abTipX, abTipY] = p.at(0, ABDOMEN_Y - 4.4);

    ellipse(
      ctx,
      abTipX,
      abTipY,
      p.px(1.7),
      p.px(1.9) * fly.breath,
      p.bodyAngle(0),
      palette.tip
    );
  }

  if (fly.state === FlyState.Flying || fly.state === FlyState.Caught) {
    drawHalteres(ctx, fly, p);
  }

  drawWings(ctx, fly, p);

  const [tx, ty] = p.at(0, THORAX_Y);

  ellipse(ctx, tx, ty, p.px(3.4), p.px(4.4), p.bodyAngle(0), palette.thorax);
  const [scX, scY] = p.at(0, THORAX_Y - 3);

  ellipse(
    ctx,
    scX,
    scY,
    p.px(1.9),
    p.px(1.3),
    p.bodyAngle(0),
    palette.scutellum
  );

  const [hx, hy] = p.at(0, HEAD_Y);

  ellipse(ctx, hx, hy, p.px(3), p.px(2.4), p.bodyAngle(0), palette.head);
  SIDES.forEach((side) => {
    const [ex, ey] = p.at(side * 1.75, HEAD_Y + 0.2);

    ellipse(
      ctx,
      ex,
      ey,
      p.px(1.5),
      p.px(2.1),
      p.bodyAngle(side * 0.35),
      palette.eye
    );
  });

  if (fly.tasteTimer > 0) {
    const reach = 1.6 + 0.5 * Math.sin(fly.time * 9);
    const [pbX, pbY] = p.at(0, HEAD_Y + 0.6);
    const [pbTipX, pbTipY] = p.at(0, HEAD_Y + 0.6 + reach);

    line(ctx, pbX, pbY, pbTipX, pbTipY, p.px(0.7), palette.scutellum);
  }

  OCELLI.forEach(([ox, oy]) => {
    const [px2, py2] = p.at(ox, HEAD_Y - 0.7 + oy);

    ellipse(ctx, px2, py2, p.px(0.3), p.px(0.3), 0, palette.scutellum);
  });

  SIDES.forEach((side) => {
    const [bx, by] = p.at(side * 0.8, HEAD_Y + 1.2);
    const [tipX, tipY] = p.at(side * 1.8, HEAD_Y + 2.8);

    line(ctx, bx, by, tipX, tipY, p.px(0.5), palette.leg);

    const shaft = Math.atan2(tipY - by, tipX - bx);

    [0.35, 0.62, 0.88].forEach((along, n) => {
      const rx = bx + (tipX - bx) * along;
      const ry = by + (tipY - by) * along;
      const branch = shaft + (n % 2 === 0 ? 0.85 : -0.85) * side;
      const reach = p.px(1.1 - 0.2 * n);

      line(
        ctx,
        rx,
        ry,
        rx + Math.cos(branch) * reach,
        ry + Math.sin(branch) * reach,
        p.px(0.26),
        palette.leg
      );
    });
  });
};
