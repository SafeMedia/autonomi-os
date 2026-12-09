const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("fs");
const { join } = require("path");
const sharp = require("sharp");

const ROOT = join(__dirname, "..");
const XML_PATH = "public/Program Files/eSheep/sheep.xml";
const FRAME = 40;
const COLUMNS = 7;


const hex = (value) => [
  Number.parseInt(value.slice(1, 3), 16),
  Number.parseInt(value.slice(3, 5), 16),
  Number.parseInt(value.slice(5, 7), 16),
  255,
];
const CLEAR = [0, 0, 0, 0];
const OUTLINE = hex("#1e1e1e");
const WOOL = hex("#f6f6f6");
const SHADE = hex("#d0d0d0");
const DARK = hex("#4c4c4c");

class Picture {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x, y) {
    if (!this.inside(x, y)) return CLEAR;
    const i = (y * this.width + x) * 4;

    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

  set(x, y, color) {
    if (!this.inside(x, y)) return;
    const i = (y * this.width + x) * 4;

    this.data[i] = color[0];
    this.data[i + 1] = color[1];
    this.data[i + 2] = color[2];
    this.data[i + 3] = color[3];
  }

  put(picture, x, y) {
    for (let yy = 0; yy < picture.height; yy += 1) {
      for (let xx = 0; xx < picture.width; xx += 1) {
        this.set(x + xx, y + yy, picture.get(xx, yy));
      }
    }
  }

  turnedClockwise() {
    const out = new Picture(this.height, this.width);

    for (let y = 0; y < out.height; y += 1) {
      for (let x = 0; x < out.width; x += 1) {
        out.set(x, y, this.get(y, this.height - 1 - x));
      }
    }

    return out;
  }

  shiftedDown(n) {
    const out = new Picture(this.width, this.height);

    for (let y = n; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        out.set(x, y, this.get(x, y - n));
      }
    }

    return out;
  }

  scaled(k) {
    const out = new Picture(this.width * k, this.height * k);

    for (let y = 0; y < out.height; y += 1) {
      for (let x = 0; x < out.width; x += 1) {
        out.set(x, y, this.get(Math.floor(x / k), Math.floor(y / k)));
      }
    }

    return out;
  }
}

class Mask {
  constructor() {
    this.bits = new Uint8Array(FRAME * FRAME);
  }

  has(x, y) {
    return (
      x >= 0 &&
      y >= 0 &&
      x < FRAME &&
      y < FRAME &&
      this.bits[y * FRAME + x] === 1
    );
  }

  add(x, y) {
    if (x >= 0 && y >= 0 && x < FRAME && y < FRAME)
      this.bits[y * FRAME + x] = 1;

    return this;
  }

  where(test) {
    for (let y = 0; y < FRAME; y += 1) {
      for (let x = 0; x < FRAME; x += 1) {
        if (test(x + 0.5, y + 0.5)) this.add(x, y);
      }
    }

    return this;
  }

  disc(cx, cy, r) {
    return this.where((x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
  }

  ellipse(cx, cy, rx, ry) {
    return this.where(
      (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
    );
  }

  limb(x, top, bottom, dx) {
    for (let y = top; y <= bottom; y += 1) {
      const xx = x + Math.round((dx * (y - top)) / (bottom - top));

      this.add(xx, y);
      this.add(xx + 1, y);
    }

    return this;
  }

  union(other) {
    for (let i = 0; i < this.bits.length; i += 1) {
      if (other.bits[i]) this.bits[i] = 1;
    }

    return this;
  }

  edge() {
    const out = new Mask();

    this.forEach((x, y) => {
      if (
        !this.has(x - 1, y) ||
        !this.has(x + 1, y) ||
        !this.has(x, y - 1) ||
        !this.has(x, y + 1)
      )
        out.add(x, y);
    });

    return out;
  }

  ring() {
    const out = new Mask();

    for (let y = 0; y < FRAME; y += 1) {
      for (let x = 0; x < FRAME; x += 1) {
        if (this.has(x, y)) continue;
        for (let dy = -1; dy <= 1 && !out.has(x, y); dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (this.has(x + dx, y + dy)) {
              out.add(x, y);
              break;
            }
          }
        }
      }
    }

    return out;
  }

  forEach(fn) {
    for (let y = 0; y < FRAME; y += 1) {
      for (let x = 0; x < FRAME; x += 1) {
        if (this.bits[y * FRAME + x]) fn(x, y);
      }
    }
  }
}

const paint = (picture, mask, color) =>
  mask.forEach((x, y) => picture.set(x, y, color));


const BUMP = 3.8;
const BUMPS = 9;
const body = (cx, cy, rx, ry) => {
  const mask = new Mask().ellipse(cx, cy, rx, ry);

  for (let i = 0; i < BUMPS; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / BUMPS;

    mask.disc(cx + rx * Math.cos(angle), cy + ry * Math.sin(angle), BUMP);
  }

  return mask;
};

const LEG_X = { farBack: 26, farFront: 16, nearBack: 30, nearFront: 12 };
const LEG_TOP = 27;
const LEG_BOTTOM = 38;

const drawLegs = (picture, pose) => {
  if (pose.legs === "none") {
    const stub = new Mask().ellipse(12.5, 36.5, 4.5, 2.4);

    paint(picture, stub.ring(), OUTLINE);
    paint(picture, stub, DARK);

    return;
  }
  const lean = {
    farBack: 0,
    farFront: 0,
    nearBack: 0,
    nearFront: 0,
    ...pose.legs,
  };
  const top = pose.legTop || LEG_TOP;

  ["farBack", "farFront", "nearBack", "nearFront"].forEach((leg) => {
    const core = new Mask().limb(LEG_X[leg], top, LEG_BOTTOM, lean[leg]);

    paint(picture, core.ring(), OUTLINE);
    paint(picture, core, DARK);
    core.forEach((x, y) => {
      if (y === LEG_BOTTOM) picture.set(x, y, OUTLINE);
    });
  });
};

const drawWool = (picture, mask) => {
  const edge = mask.edge();

  mask.forEach((x, y) => {
    const underside = !mask.has(x, y + 3) || !mask.has(x, y + 2);

    picture.set(x, y, underside ? SHADE : WOOL);
  });
  paint(picture, edge, OUTLINE);
};

const HEADS = {
  side: {
    cranium: [9, 14.5, 5.2],
    muzzle: [-3.5, 4, 3.6],
    tuft: [
      [-3, -4, 2.4],
      [0, -5.5, 3.2],
      [3, -4.5, 2.6],
    ],
    eyes: [[-3, -2.5]],
    ears: [[4, -1]],
    mouth: [-5, 4.5],
  },
  front: {
    cranium: [9, 14.5, 5.4],
    muzzle: [0, 3, 3.4],
    tuft: [
      [-3.5, -4.5, 2.4],
      [0, -5.5, 3.4],
      [3.5, -4.5, 2.4],
    ],
    eyes: [
      [-4, -2.5],
      [2, -2.5],
    ],
    ears: [
      [-5, -1.5],
      [5, -1.5],
    ],
  },
  low: {
    cranium: [8.5, 20, 5.2],
    muzzle: [-3, 4.5, 3.6],
    tuft: [
      [-2, -4.5, 2.4],
      [1, -5.5, 3.2],
      [4, -4, 2.6],
    ],
    eyes: [[-3, -2]],
    ears: [[4, -1]],
    mouth: [-4.5, 5],
  },
  down: {
    cranium: [8, 26.5, 5.2],
    muzzle: [-2.5, 5, 3.4],
    tuft: [
      [-1, -5, 2.4],
      [2.5, -5, 3.2],
      [5.5, -3, 2.6],
    ],
    eyes: [[-3.5, -1.5]],
    ears: [[4, -1]],
    mouth: [-4, 5.5],
  },
  rest: {
    cranium: [9, 31, 5.2],
    muzzle: [-3.5, 3.5, 3.6],
    tuft: [
      [-3, -4, 2.4],
      [0, -5.5, 3.2],
      [3, -4.5, 2.6],
    ],
    eyes: [[-3, -2.5]],
    ears: [[4, -1]],
    mouth: [-5, 4],
  },
};

const earBack = (x, y) =>
  new Mask().where(
    (px, py) =>
      ((px - x - 3) / 3.6) ** 2 + ((py - y - 0.35 * (px - x - 3)) / 1.6) ** 2 <=
      1
  );
const earUp = (x, y) => new Mask().ellipse(x + 0.5, y - 2.5, 1.6, 3.2);
const earSide = (x, y, sign) =>
  new Mask().ellipse(x + sign * 2.5, y + 0.5, 3, 1.6);

const drawHead = (picture, pose, dy) => {
  const head = HEADS[pose.head || "side"];
  const [cx, cy, r] = head.cranium;
  const [mx, my, mr] = head.muzzle;
  const face = new Mask().disc(cx, cy + dy, r).disc(cx + mx, cy + my + dy, mr);

  paint(picture, face, DARK);
  paint(picture, face.edge(), OUTLINE);

  head.ears.forEach(([ex, ey], index) => {
    const x = cx + ex;
    const y = cy + ey + dy;
    let ear;

    if (pose.ear === "up") ear = earUp(x, y);
    else if (head.ears.length === 2) ear = earSide(x, y, index === 0 ? -1 : 1);
    else ear = earBack(x, y);
    paint(picture, ear.ring(), OUTLINE);
    paint(picture, ear, DARK);
  });

  const look = pose.eye || "open";
  const front = head.ears.length === 2;

  head.eyes.forEach(([ex, ey], index) => {
    const x = Math.round(cx + ex);
    const y = Math.round(cy + ey + dy);

    if (look === "shut") {
      for (let xx = 0; xx < 2; xx += 1) picture.set(x + xx, y + 1, WOOL);
    } else if (look === "wide") {
      for (let yy = 0; yy < 3; yy += 1) {
        for (let xx = 0; xx < 3; xx += 1) picture.set(x - 1 + xx, y + yy, WOOL);
      }
      picture.set(x, y + 1, OUTLINE);
    } else {
      for (let yy = 0; yy < 3; yy += 1) {
        for (let xx = 0; xx < 2; xx += 1) picture.set(x + xx, y + yy, WOOL);
      }
      const pupilX = front ? x + (index === 0 ? 1 : 0) : x;

      picture.set(pupilX, y + 1, OUTLINE);
      picture.set(pupilX, y + 2, OUTLINE);
    }
  });

  if (pose.mouth === "open" && head.mouth) {
    const x = Math.round(cx + head.mouth[0]);
    const y = Math.round(cy + head.mouth[1] + dy);

    for (let yy = 0; yy < 2; yy += 1) {
      for (let xx = 0; xx < 2; xx += 1) picture.set(x + xx, y + yy, OUTLINE);
    }
  }
};

const BODY = { cx: 23, cy: 19, rx: 9, ry: 6.5 };
const TAIL = [12.5, -2.5, 2.6];

const render = (pose) => {
  const out = new Picture(FRAME, FRAME);
  const dy = pose.dy || 0;
  const headDy = dy + (pose.headDy || 0);
  const { cx, cy, rx, ry } = { ...BODY, ...pose.body };
  const head = HEADS[pose.head || "side"];

  drawLegs(out, pose);

  const wool = body(cx, cy + dy, rx, ry).disc(
    cx + TAIL[0],
    cy + TAIL[1] + dy,
    TAIL[2]
  );
  const [hx, hy] = head.cranium;

  head.tuft.forEach(([tx, ty, tr]) => wool.disc(hx + tx, hy + ty + headDy, tr));
  drawWool(out, wool);
  drawHead(out, pose, headDy);

  return out;
};


const WALK_STRIDE = 3;
const RUN_STRIDE = 5;
const SITTING = { cy: 29, rx: 9.5, ry: 6 };
const POSES = [
  ["stand", {}],
  [
    "walk0",
    {
      legs: {
        farBack: -WALK_STRIDE,
        farFront: WALK_STRIDE,
        nearBack: WALK_STRIDE,
        nearFront: -WALK_STRIDE,
      },
    },
  ],
  ["walk1", { dy: -1 }],
  [
    "walk2",
    {
      legs: {
        farBack: WALK_STRIDE,
        farFront: -WALK_STRIDE,
        nearBack: -WALK_STRIDE,
        nearFront: WALK_STRIDE,
      },
    },
  ],
  [
    "run0",
    {
      dy: -1,
      legs: {
        farBack: RUN_STRIDE - 2,
        farFront: -RUN_STRIDE + 2,
        nearBack: RUN_STRIDE,
        nearFront: -RUN_STRIDE,
      },
    },
  ],
  [
    "run1",
    {
      dy: 1,
      legs: {
        farBack: -RUN_STRIDE + 1,
        farFront: RUN_STRIDE - 1,
        nearBack: -RUN_STRIDE + 3,
        nearFront: RUN_STRIDE - 3,
      },
    },
  ],
  ["blink", { eye: "shut" }],
  ["look", { head: "front" }],
  ["lookblink", { eye: "shut", head: "front" }],
  ["graze0", { head: "low" }],
  ["graze1", { head: "down" }],
  ["graze2", { head: "down", mouth: "open" }],
  ["bleat", { mouth: "open" }],
  ["sit", { body: SITTING, head: "low", headDy: 4, legs: "none" }],
  ["sleep0", { body: SITTING, eye: "shut", head: "rest", legs: "none" }],
  [
    "sleep1",
    { body: { ...SITTING, ry: 6.6 }, eye: "shut", head: "rest", legs: "none" },
  ],
  [
    "fall0",
    {
      ear: "up",
      eye: "wide",
      legs: { farBack: 2, farFront: -4, nearBack: 4, nearFront: -2 },
    },
  ],
  [
    "fall1",
    {
      ear: "up",
      eye: "wide",
      legs: { farBack: 4, farFront: -2, nearBack: 2, nearFront: -4 },
    },
  ],
  ["land0", { body: { cy: 21, rx: 10.5, ry: 5 }, dy: 0, legTop: 31 }],
  ["land1", { body: { rx: 8.6, ry: 7.2 }, dy: -1 }],
  [
    "drag0",
    {
      ear: "up",
      eye: "wide",
      legs: { farBack: 1, farFront: 1, nearBack: 1, nearFront: 1 },
    },
  ],
  [
    "drag1",
    {
      ear: "up",
      eye: "wide",
      legs: { farBack: -1, farFront: -1, nearBack: -1, nearFront: -1 },
    },
  ],
  ["climb0", (frames) => frames.get("walk0").turnedClockwise()],
  ["climb1", (frames) => frames.get("walk2").turnedClockwise()],
  ["emerge0", (frames) => frames.get("stand").shiftedDown(28)],
  ["emerge1", (frames) => frames.get("stand").shiftedDown(18)],
  ["emerge2", (frames) => frames.get("stand").shiftedDown(8)],
];
const ROWS = Math.ceil(POSES.length / COLUMNS);

const drawFrames = () => {
  const frames = new Map();

  POSES.forEach(([name, pose]) => {
    frames.set(name, typeof pose === "function" ? pose(frames) : render(pose));
  });

  return frames;
};

const sheet = (frames) => {
  const out = new Picture(COLUMNS * FRAME, ROWS * FRAME);

  [...frames.values()].forEach((frame, index) => {
    out.put(
      frame,
      (index % COLUMNS) * FRAME,
      Math.floor(index / COLUMNS) * FRAME
    );
  });

  return out;
};

const png = (picture) =>
  sharp(
    Buffer.from(
      picture.data.buffer,
      picture.data.byteOffset,
      picture.data.byteLength
    ),
    {
      raw: { channels: 4, height: picture.height, width: picture.width },
    }
  )
    .png({
      adaptiveFiltering: false,
      compressionLevel: 9,
      effort: 10,
      palette: false,
    })
    .toBuffer();


const frameIndex = (name) => {
  const index = POSES.findIndex(([poseName]) => poseName === name);

  if (index < 0) throw new Error(`no frame called ${name}`);

  return index;
};

const ANIMATIONS = [
  {
    id: 1,
    name: "fall",
    start: { interval: 60, x: 0, y: 3 },
    end: { interval: 40, x: 0, y: 8 },
    frames: ["fall0", "fall1"],
    repeat: "6",
    next: [[100, "fall_fast"]],
    border: [[100, "land"]],
  },
  {
    id: 2,
    name: "fall_fast",
    start: { interval: 35, x: 0, y: 9 },
    end: { interval: 35, x: 0, y: 9 },
    frames: ["fall0", "fall1"],
    repeat: "400",
    next: [[100, "fall_fast"]],
    border: [[100, "land"]],
  },
  {
    id: 3,
    name: "land",
    start: { interval: 120, x: 0, y: 0 },
    frames: ["land0", "land0", "land1", "stand"],
    next: [
      [60, "stand"],
      [40, "walk"],
    ],
    gravity: [[100, "fall"]],
  },
  {
    id: 4,
    name: "stand",
    start: { interval: 300, x: 0, y: 0 },
    frames: ["stand", "stand", "stand", "blink"],
    repeat: "random/40",
    next: [
      [45, "walk"],
      [15, "graze"],
      [12, "look"],
      [10, "turn"],
      [8, "bleat"],
      [6, "sit"],
      [4, "run"],
    ],
    gravity: [[100, "fall"]],
  },
  {
    id: 5,
    name: "walk",
    start: { interval: 100, x: -2, y: 0 },
    frames: ["walk0", "walk1", "walk2", "walk1"],
    repeat: "3+random/8",
    next: [
      [40, "walk"],
      [22, "stand"],
      [14, "graze"],
      [12, "turn"],
      [12, "run"],
    ],
    border: [
      [60, "turn"],
      [25, "peek"],
      [15, "feel_wall"],
    ],
    gravity: [[100, "fall"]],
  },
  {
    id: 6,
    name: "run",
    start: { interval: 70, x: -4, y: 0 },
    frames: ["run0", "walk1", "run1", "walk1"],
    repeat: "6+random/5",
    next: [
      [40, "run"],
      [40, "walk"],
      [20, "stand"],
    ],
    border: [[100, "turn"]],
    gravity: [[100, "fall"]],
  },
  {
    id: 7,
    name: "turn",
    start: { interval: 250, x: 0, y: 0 },
    frames: ["look", "look", "lookblink", "look"],
    next: [
      [70, "walk"],
      [30, "stand"],
    ],
    action: "flip",
    gravity: [[100, "fall"]],
  },
  {
    id: 8,
    name: "peek",
    start: { interval: 350, x: 0, y: 0 },
    frames: ["graze0", "graze0", "graze0", "stand"],
    next: [[100, "turn"]],
    gravity: [[100, "fall"]],
  },
  {
    id: 9,
    name: "feel_wall",
    start: { interval: 150, x: -1, y: 0 },
    frames: ["stand"],
    next: [[100, "turn"]],
    border: [[100, "climb"]],
    gravity: [[100, "fall"]],
  },
  {
    id: 10,
    name: "climb",
    start: { interval: 120, x: 0, y: -3 },
    frames: ["climb0", "climb1"],
    repeat: "8+random/6",
    next: [
      [45, "climb"],
      [55, "let_go"],
    ],
    border: [[100, "let_go"]],
  },
  {
    id: 11,
    name: "let_go",
    start: { interval: 120, x: 0, y: 0 },
    frames: ["fall0", "fall0"],
    next: [[100, "fall"]],
  },
  {
    id: 12,
    name: "graze",
    start: { interval: 230, x: 0, y: 0 },
    frames: [
      "graze0",
      "graze1",
      "graze2",
      "graze1",
      "graze2",
      "graze1",
      "graze2",
      "graze1",
      "graze1",
      "graze0",
    ],
    repeat: "random/60",
    next: [
      [45, "stand"],
      [35, "walk"],
      [20, "graze"],
    ],
    gravity: [[100, "fall"]],
  },
  {
    id: 13,
    name: "look",
    start: { interval: 220, x: 0, y: 0 },
    frames: ["look", "look", "look", "lookblink", "look", "look"],
    next: [
      [50, "stand"],
      [30, "walk"],
      [20, "turn"],
    ],
    gravity: [[100, "fall"]],
  },
  {
    id: 14,
    name: "bleat",
    start: { interval: 140, x: 0, y: 0 },
    frames: [
      "stand",
      "bleat",
      "bleat",
      "bleat",
      "stand",
      "stand",
      "bleat",
      "bleat",
      "stand",
    ],
    next: [
      [60, "stand"],
      [40, "walk"],
    ],
    gravity: [[100, "fall"]],
  },
  {
    id: 15,
    name: "sit",
    start: { interval: 500, x: 0, y: 0 },
    frames: ["sit", "sit"],
    repeat: "2+random/20",
    next: [
      [55, "sleep"],
      [45, "stand"],
    ],
    gravity: [[100, "fall"]],
  },
  {
    id: 16,
    name: "sleep",
    start: { interval: 650, x: 0, y: 0 },
    frames: ["sleep0", "sleep1"],
    repeat: "8+random/4",
    next: [[100, "sit"]],
    gravity: [[100, "fall"]],
  },
  {
    id: 17,
    name: "drag",
    start: { interval: 100, x: 0, y: 0 },
    frames: ["drag0", "drag0", "drag1", "drag1"],
    next: [[100, "fall"]],
  },
  {
    id: 18,
    name: "emerge",
    start: { interval: 160, x: 0, y: 0 },
    frames: [
      "emerge0",
      "emerge0",
      "emerge1",
      "emerge1",
      "emerge2",
      "stand",
      "stand",
      "look",
      "look",
      "look",
      "stand",
    ],
    next: [
      [60, "walk"],
      [40, "stand"],
    ],
    gravity: [[100, "fall"]],
  },
];

const SPAWNS = [
  { next: "fall", x: "random/100*(screenW-imageW)", y: "-imageH*2" },
  { next: "emerge", x: "random/100*(screenW-imageW)", y: "screenH-imageH" },
];

const animationId = (name) => {
  const animation = ANIMATIONS.find((candidate) => candidate.name === name);

  if (!animation) throw new Error(`no animation called ${name}`);

  return animation.id;
};

const xml = (pngBytes) => {
  const lines = [];
  const line = (depth, text) => lines.push(`${"  ".repeat(depth)}${text}`);
  const movement = (tag, { interval, x, y }) => {
    line(3, `<${tag}>`);
    line(4, `<x>${x}</x>`);
    line(4, `<y>${y}</y>`);
    line(4, "<offsety>0</offsety>");
    line(4, "<opacity>1</opacity>");
    line(4, `<interval>${interval}</interval>`);
    line(3, `</${tag}>`);
  };
  const nexts = (depth, list) =>
    list.forEach(([probability, name]) =>
      line(
        depth,
        `<next probability="${probability}">${animationId(name)}</next>`
      )
    );

  line(0, '<?xml version="1.0" encoding="utf-8"?>');
  line(
    0,
    '<animations xmlns="https://esheep.petrucci.ch/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="https://esheep.petrucci.ch/ https://raw.githubusercontent.com/Adrianotiger/desktopPet/master/Resources/animations.xsd">'
  );
  line(1, "<header>");
  line(2, "<author>Autonomi OS</author>");
  line(2, "<title>Sheep</title>");
  line(2, "<petname>Sheep</petname>");
  line(2, "<version>1.0</version>");
  line(
    2,
    "<info>A small white sheep drawn for Autonomi OS by scripts/buildSheep.js (MIT). It drops in from the top of the screen or comes up out of the taskbar, walks along the taskbar and the window tops, grazes, sleeps, climbs the sides of the screen and falls when its window goes.</info>"
  );
  line(2, "<application>1</application>");
  line(1, "</header>");
  line(1, "<image>");
  line(2, `<tilesx>${COLUMNS}</tilesx>`);
  line(2, `<tilesy>${ROWS}</tilesy>`);
  line(2, `<png><![CDATA[${pngBytes.toString("base64")}]]></png>`);
  line(1, "</image>");
  line(1, "<spawns>");
  SPAWNS.forEach((spawn, index) => {
    line(2, `<spawn id="${index + 1}" probability="50">`);
    line(3, `<x>${spawn.x}</x>`);
    line(3, `<y>${spawn.y}</y>`);
    line(3, `<next probability="100">${animationId(spawn.next)}</next>`);
    line(2, "</spawn>");
  });
  line(1, "</spawns>");
  line(1, "<animations>");
  ANIMATIONS.forEach((animation) => {
    line(2, `<animation id="${animation.id}">`);
    line(3, `<name>${animation.name}</name>`);
    movement("start", animation.start);
    movement("end", animation.end || animation.start);
    line(3, `<sequence repeatfrom="0" repeat="${animation.repeat || "0"}">`);
    animation.frames.forEach((name) =>
      line(4, `<frame>${frameIndex(name)}</frame>`)
    );
    nexts(4, animation.next);
    line(4, `<action>${animation.action || "none"}</action>`);
    line(3, "</sequence>");
    if (animation.border) {
      line(3, "<border>");
      nexts(4, animation.border);
      line(3, "</border>");
    }
    if (animation.gravity) {
      line(3, "<gravity>");
      nexts(4, animation.gravity);
      line(3, "</gravity>");
    }
    line(2, "</animation>");
  });
  line(1, "</animations>");
  line(1, "<childs></childs>");
  line(0, "</animations>");

  return Buffer.from(`${lines.join("\r\n")}\r\n`, "utf8");
};

const build = async () => {
  const frames = drawFrames();
  const picture = sheet(frames);
  const pngBytes = await png(picture);

  return { frames, png: pngBytes, sheet: picture, xml: xml(pngBytes) };
};

const staleFiles = async (root = ROOT) => {
  const { xml: bytes } = await build();
  const path = join(root, XML_PATH);

  return !existsSync(path) || !readFileSync(path).equals(bytes)
    ? [XML_PATH]
    : [];
};

module.exports = {
  ANIMATIONS,
  COLUMNS,
  FRAME,
  POSES,
  ROWS,
  SPAWNS,
  XML_PATH,
  build,
  staleFiles,
};

if (require.main === module) {
  const args = process.argv.slice(2);

  (async () => {
    if (args[0] === "--check") {
      const stale = await staleFiles();

      stale.forEach((path) =>
        console.error(`[sheep] ${path} differs from what this script makes`)
      );
      if (stale.length === 0) console.info("[sheep] sheep.xml is current");
      process.exitCode = stale.length === 0 ? 0 : 1;
    } else if (args[0] === "--out" && args[1]) {
      const {
        frames,
        png: pngBytes,
        sheet: picture,
        xml: bytes,
      } = await build();

      mkdirSync(args[1], { recursive: true });
      writeFileSync(join(args[1], "sheep.xml"), bytes);
      writeFileSync(join(args[1], "sheet.png"), pngBytes);
      writeFileSync(
        join(args[1], "sheet@4x.png"),
        await png(picture.scaled(4))
      );
      let index = 0;

      for (const [name, frame] of frames) {
        writeFileSync(
          join(args[1], `${String(index).padStart(2, "0")}-${name}.png`),
          await png(frame.scaled(4))
        );
        index += 1;
      }
      console.info(
        `[sheep] wrote sheep.xml, the sheet and ${frames.size} frames to ${args[1]}`
      );
    } else if (args.length === 0) {
      const { xml: bytes } = await build();

      writeFileSync(join(ROOT, XML_PATH), bytes);
      console.info(`[sheep] wrote ${XML_PATH} (${bytes.length} bytes)`);
    } else {
      console.error(
        "Usage: node scripts/buildSheep.js [--check | --out <dir>]"
      );
      process.exitCode = 2;
    }
  })().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}
