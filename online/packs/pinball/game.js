/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, no-param-reassign, unicorn/consistent-function-scoping */
(() => {
  const TABLE = Object.freeze({ height: 700, width: 400 });
  const BALL_RADIUS = 9;
  const GRAVITY = 1500;
  const MAX_SPEED = 2200;
  const DRAG = 0.06;
  const SUBSTEP = 1 / 480;
  const BALLS_A_GAME = 3;
  const MAX_MULTIPLIER = 5;
  const BALL_SAVE_SECONDS = 10;
  const TILT_NUDGES = 3;
  const TILT_WINDOW = 2.5;
  const LAUNCH_MIN = 1250;
  const LAUNCH_MAX = 1850;
  const PLUNGER_PULL_SECONDS = 1.2;
  const FLIPPER_LENGTH = 60;
  const FLIPPER_RADIUS = 7;
  const FLIPPER_UP_SPEED = 17;
  const FLIPPER_DOWN_SPEED = 11;
  const LANE_LEFT = 350;
  const LANE_RIGHT = 380;
  const BALL_HOME = Object.freeze({
    x: 365,
    y: TABLE.height - BALL_RADIUS - 10,
  });
  const SCORES = Object.freeze({
    bank: 5000,
    bumper: 100,
    lane: 250,
    multiplier: 1000,
    skill: 2500,
    sling: 50,
    target: 500,
  });
  const BEST_KEY = "best";
  const MUTED_KEY = "muted";
  const MAX_FRAME_SECONDS = 0.05;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  const arcPoints = () => {
    const points = [];
    const steps = 28;

    for (let index = 0; index <= steps; index += 1) {
      const angle = Math.PI - (Math.PI * index) / steps;

      points.push([200 + 180 * Math.cos(angle), 120 - 100 * Math.sin(angle)]);
    }

    return points;
  };

  const chain = (points, extra = {}) =>
    points.slice(1).map((point, index) => ({
      a: points[index],
      b: point,
      e: 0.5,
      ...extra,
    }));

  const createTable = () => {
    const arc = arcPoints();
    const walls = [
      ...chain(arc),
      { a: [20, 120], b: [20, TABLE.height + 20], e: 0.5 },
      { a: [380, 120], b: [380, TABLE.height], e: 0.5 },
      { a: [LANE_LEFT, 200], b: [LANE_LEFT, TABLE.height], e: 0.5 },
      { a: [LANE_LEFT, TABLE.height], b: [LANE_RIGHT, TABLE.height], e: 0.3 },
      { a: [LANE_LEFT, 200], b: [LANE_RIGHT, 178], e: 0.4, oneWay: true },
      { a: [150, 26], b: [150, 112], e: 0.5 },
      { a: [200, 22], b: [200, 112], e: 0.5 },
      { a: [250, 26], b: [250, 112], e: 0.5 },
      { a: [20, 392], b: [70, 452], e: 0.5 },
      { a: [350, 392], b: [300, 452], e: 0.5 },
      { a: [55, 455], b: [55, 575], e: 0.5 },
      { a: [55, 575], b: [110, 640], e: 0.4 },
      { a: [315, 455], b: [315, 575], e: 0.5 },
      { a: [315, 575], b: [260, 640], e: 0.4 },
      { a: [48, 290], b: [48, 392], e: 0.5 },
      { a: [322, 290], b: [322, 392], e: 0.5 },
      { a: [68, 470], b: [68, 560], e: 0.5 },
      { a: [68, 560], b: [118, 590], e: 0.5 },
      { a: [302, 470], b: [302, 560], e: 0.5 },
      { a: [302, 560], b: [252, 590], e: 0.5 },
    ];

    return {
      bumpers: [
        { kick: 820, r: 24, x: 120, y: 235 },
        { kick: 820, r: 24, x: 280, y: 235 },
        { kick: 820, r: 24, x: 200, y: 310 },
      ],
      drainY: TABLE.height + BALL_RADIUS,
      flippers: {
        left: { pivot: [117, 648], raised: -0.5, rest: 0.55 },
        right: {
          pivot: [253, 648],
          raised: Math.PI + 0.5,
          rest: Math.PI - 0.55,
        },
      },
      lanes: [
        { r: 12, x: 175, y: 96 },
        { r: 12, x: 225, y: 96 },
        { r: 12, x: 278, y: 100 },
      ],
      posts: [
        { r: 6, x: 55, y: 455 },
        { r: 6, x: 315, y: 455 },
        { r: 5, x: 150, y: 112 },
        { r: 5, x: 200, y: 112 },
        { r: 5, x: 250, y: 112 },
      ],
      slings: [
        { a: [68, 470], b: [118, 590], kick: 620 },
        { a: [302, 470], b: [252, 590], kick: 620 },
      ],
      targets: [
        { a: [56, 300], b: [56, 322], bank: 0 },
        { a: [56, 330], b: [56, 352], bank: 0 },
        { a: [56, 360], b: [56, 382], bank: 0 },
        { a: [314, 300], b: [314, 322], bank: 1 },
        { a: [314, 330], b: [314, 352], bank: 1 },
        { a: [314, 360], b: [314, 382], bank: 1 },
      ],
      walls,
    };
  };

  const readBest = () => {
    try {
      const stored = Number(localStorage.getItem(BEST_KEY));

      return Number.isFinite(stored) && stored > 0 ? Math.floor(stored) : 0;
    } catch {
      return 0;
    }
  };

  const keepBest = (best) => {
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch {
      // empty
    }
  };

  const newBall = () => ({
    r: BALL_RADIUS,
    vx: 0,
    vy: 0,
    x: BALL_HOME.x,
    y: BALL_HOME.y,
  });

  const createGame = (random = Math.random) => {
    const table = createTable();

    return {
      ball: newBall(),
      ballNumber: 1,
      ballSaveUntil: 0,
      bankResetAt: [0, 0],
      best: readBest(),
      events: [],
      flippers: {
        left: { angle: table.flippers.left.rest, omega: 0, pressed: false },
        right: { angle: table.flippers.right.rest, omega: 0, pressed: false },
      },
      lanesLit: [false, false, false],
      launchedAt: 0,
      message: undefined,
      multiplier: 1,
      overLane: -1,
      phase: "title",
      plunger: { pull: 0, pulled: false },
      random,
      score: 0,
      skillLane: -1,
      table,
      targetsDown: [false, false, false, false, false, false],
      tilt: { nudges: [], tilted: false },
      time: 0,
    };
  };

  const say = (state, text, seconds = 1.6) => {
    state.message = { text, until: state.time + seconds };
  };

  const emit = (state, type, x, y) => {
    state.events.push({ type, x, y });
  };

  const addScore = (state, points) => {
    if (state.tilt.tilted) return;
    state.score += points * state.multiplier;
  };

  const startGame = (state) => {
    state.ball = newBall();
    state.ballNumber = 1;
    state.ballSaveUntil = 0;
    state.lanesLit = [false, false, false];
    state.multiplier = 1;
    state.phase = "ready";
    state.plunger = { pull: 0, pulled: false };
    state.score = 0;
    state.skillLane = -1;
    state.targetsDown = [false, false, false, false, false, false];
    state.tilt = { nudges: [], tilted: false };
    emit(state, "start", 0, 0);
    say(state, "BALL 1", 1.4);

    return state;
  };

  const launch = (state, speed) => {
    state.ball.vy = -speed;
    state.ball.vx = 0;
    state.phase = "play";
    state.launchedAt = state.time;
    state.ballSaveUntil = state.time + BALL_SAVE_SECONDS;
    state.skillLane = Math.floor(state.random() * 3);
    state.plunger = { pull: 0, pulled: false };
    emit(state, "launch", state.ball.x, state.ball.y);
  };

  const drain = (state) => {
    const { tilted } = state.tilt;

    emit(state, "drain", state.ball.x, TABLE.height);
    state.tilt = { nudges: [], tilted: false };
    state.skillLane = -1;

    if (!tilted && state.time < state.ballSaveUntil) {
      state.ball = newBall();
      state.ballSaveUntil = 0;
      state.phase = "ready";
      say(state, "BALL SAVED");
      emit(state, "save", 0, 0);
      return;
    }

    const bonus = tilted
      ? 0
      : (state.multiplier - 1) * SCORES.multiplier +
        state.targetsDown.filter(Boolean).length * SCORES.target;

    state.score += bonus;
    state.targetsDown = [false, false, false, false, false, false];
    state.ballSaveUntil = 0;

    if (state.ballNumber >= BALLS_A_GAME) {
      state.phase = "over";
      if (state.score > state.best) {
        state.best = state.score;
        keepBest(state.best);
      }
      emit(state, "over", 0, 0);
      return;
    }

    state.ballNumber += 1;
    state.ball = newBall();
    state.phase = "ready";
    say(
      state,
      bonus > 0
        ? `BONUS ${bonus} · BALL ${state.ballNumber}`
        : `BALL ${state.ballNumber}`,
      1.8
    );
  };

  const nearestOnSegment = ([ax, ay], [bx, by], x, y) => {
    const dx = bx - ax;
    const dy = by - ay;
    const length2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / length2, 0, 1);

    return { t, x: ax + dx * t, y: ay + dy * t };
  };

  const bounce = (ball, px, py, reach, e, surfaceVx = 0, surfaceVy = 0) => {
    const dx = ball.x - px;
    const dy = ball.y - py;
    const distance = Math.hypot(dx, dy);

    if (distance >= reach || distance === 0) return false;

    const nx = dx / distance;
    const ny = dy / distance;

    ball.x = px + nx * reach;
    ball.y = py + ny * reach;

    const relativeVn = (ball.vx - surfaceVx) * nx + (ball.vy - surfaceVy) * ny;

    if (relativeVn < 0) {
      ball.vx -= (1 + e) * relativeVn * nx;
      ball.vy -= (1 + e) * relativeVn * ny;
    }

    return true;
  };

  const bounceSegment = (ball, wall) => {
    const near = nearestOnSegment(wall.a, wall.b, ball.x, ball.y);

    if (wall.oneWay) {
      const [ax, ay] = wall.a;
      const [bx, by] = wall.b;
      const side = (bx - ax) * (ball.y - ay) - (by - ay) * (ball.x - ax);

      if (side > 0) return false;
    }

    return bounce(ball, near.x, near.y, ball.r, wall.e);
  };

  const flipperTip = (flipper, state) => {
    const [px, py] = flipper.pivot;
    const { angle } = state;

    return [
      px + FLIPPER_LENGTH * Math.cos(angle),
      py + FLIPPER_LENGTH * Math.sin(angle),
    ];
  };

  const bounceFlipper = (ball, flipper, flipperState) => {
    const tip = flipperTip(flipper, flipperState);
    const near = nearestOnSegment(flipper.pivot, tip, ball.x, ball.y);
    const rx = near.x - flipper.pivot[0];
    const ry = near.y - flipper.pivot[1];
    const surfaceVx = -flipperState.omega * ry;
    const surfaceVy = flipperState.omega * rx;

    return bounce(
      ball,
      near.x,
      near.y,
      ball.r + FLIPPER_RADIUS,
      0.4,
      surfaceVx,
      surfaceVy
    );
  };

  const swingFlipper = (flipperState, flipper, pressed, dt) => {
    const target = pressed ? flipper.raised : flipper.rest;
    const speed = pressed ? FLIPPER_UP_SPEED : FLIPPER_DOWN_SPEED;
    const way = Math.sign(target - flipperState.angle);

    if (way === 0) {
      flipperState.omega = 0;
      return;
    }

    const next = flipperState.angle + way * speed * dt;

    if (Math.sign(target - next) === way) {
      flipperState.angle = next;
      flipperState.omega = way * speed;
    } else {
      flipperState.angle = target;
      flipperState.omega = 0;
    }
  };

  const substep = (state, dt, input) => {
    const { ball, table } = state;

    if (state.phase === "ready") {
      ball.x = BALL_HOME.x;
      ball.y = BALL_HOME.y;
      ball.vx = 0;
      ball.vy = 0;
      return;
    }

    ball.vy += GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    for (const wall of table.walls) bounceSegment(ball, wall);
    for (const post of table.posts) {
      bounce(ball, post.x, post.y, ball.r + post.r, 0.5);
    }

    table.bumpers.forEach((bumper, index) => {
      if (bounce(ball, bumper.x, bumper.y, ball.r + bumper.r, 0.3)) {
        const nx = (ball.x - bumper.x) / (ball.r + bumper.r);
        const ny = (ball.y - bumper.y) / (ball.r + bumper.r);

        ball.vx += nx * bumper.kick;
        ball.vy += ny * bumper.kick;
        addScore(state, SCORES.bumper);
        emit(state, "bumper", bumper.x, bumper.y, index);
      }
    });

    table.slings.forEach((sling) => {
      const near = nearestOnSegment(sling.a, sling.b, ball.x, ball.y);

      if (bounce(ball, near.x, near.y, ball.r, 0.4)) {
        const [ax, ay] = sling.a;
        const [bx, by] = sling.b;
        const length = Math.hypot(bx - ax, by - ay);
        const nx = (by - ay) / length;
        const ny = -(bx - ax) / length;
        const toward =
          (ball.x - near.x) * nx + (ball.y - near.y) * ny >= 0 ? 1 : -1;

        ball.vx += nx * sling.kick * toward;
        ball.vy += ny * sling.kick * toward;
        addScore(state, SCORES.sling);
        emit(state, "sling", near.x, near.y);
      }
    });

    table.targets.forEach((target, index) => {
      if (state.targetsDown[index]) return;

      if (bounceSegment(ball, { ...target, e: 0.3 })) {
        state.targetsDown[index] = true;
        addScore(state, SCORES.target);
        emit(state, "target", target.a[0], (target.a[1] + target.b[1]) / 2);

        const bankDown = state.targetsDown
          .filter((_, other) => table.targets[other].bank === target.bank)
          .every(Boolean);

        if (bankDown) {
          addScore(state, SCORES.bank);
          say(state, `BANK ${SCORES.bank * state.multiplier}`);
          emit(state, "bank", target.a[0], 340);
          state.bankResetAt[target.bank] = state.time + 1.5;
        }
      }
    });

    const pressed = {
      left: input.left && !state.tilt.tilted,
      right: input.right && !state.tilt.tilted,
    };

    for (const side of ["left", "right"]) {
      swingFlipper(
        state.flippers[side],
        table.flippers[side],
        pressed[side],
        dt
      );
      bounceFlipper(ball, table.flippers[side], state.flippers[side]);
    }

    const over = table.lanes.findIndex(
      (lane) => Math.hypot(ball.x - lane.x, ball.y - lane.y) < lane.r
    );

    if (over !== -1 && over !== state.overLane) {
      if (state.skillLane === over) {
        addScore(state, SCORES.skill);
        say(state, "SKILL SHOT");
        emit(state, "skill", table.lanes[over].x, table.lanes[over].y);
      } else {
        addScore(state, SCORES.lane);
        emit(state, "lane", table.lanes[over].x, table.lanes[over].y);
      }
      state.skillLane = -1;
      state.lanesLit[over] = true;
      if (state.lanesLit.every(Boolean)) {
        state.lanesLit = [false, false, false];
        if (state.multiplier < MAX_MULTIPLIER) {
          state.multiplier += 1;
          say(state, `MULTIPLIER ×${state.multiplier}`);
          emit(state, "multiplier", 200, 82);
        } else {
          addScore(state, SCORES.multiplier);
          say(state, `+${SCORES.multiplier * state.multiplier}`);
        }
      }
    }
    state.overLane = over;

    const speed = Math.hypot(ball.vx, ball.vy);

    if (speed > MAX_SPEED) {
      ball.vx *= MAX_SPEED / speed;
      ball.vy *= MAX_SPEED / speed;
    }
    ball.vx *= 1 - DRAG * dt;
    ball.vy *= 1 - DRAG * dt;

    if (ball.y > table.drainY) drain(state);
  };

  const atPlunger = (state) =>
    state.phase === "ready" ||
    (state.phase === "play" &&
      state.ball.x > LANE_LEFT &&
      state.ball.y > TABLE.height - 60 &&
      Math.abs(state.ball.vy) < 60);

  const step = (state, dt, input = {}) => {
    state.events = [];
    state.time += dt;

    if (state.message && state.time > state.message.until) {
      state.message = undefined;
    }

    if (state.phase === "title" || state.phase === "over") {
      if (input.start || input.plunger) startGame(state);
      return state;
    }

    if (atPlunger(state)) {
      if (input.plunger) {
        state.plunger.pulled = true;
        state.plunger.pull = Math.min(
          1,
          state.plunger.pull + dt / PLUNGER_PULL_SECONDS
        );
      } else if (state.plunger.pulled) {
        launch(
          state,
          LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * state.plunger.pull
        );
      }
    } else {
      state.plunger = { pull: 0, pulled: false };
    }

    if (input.laneChange && state.phase === "play") {
      const way = input.laneChange > 0 ? 1 : -1;
      const count = state.lanesLit.length;

      state.lanesLit = state.lanesLit.map(
        (_, index) => state.lanesLit[(index - way + count) % count]
      );
      if (state.skillLane !== -1) {
        state.skillLane = (state.skillLane + way + count) % count;
      }
    }

    if (input.nudge && state.phase === "play" && !state.tilt.tilted) {
      state.ball.vy -= 130;
      state.ball.vx += (state.random() - 0.5) * 120;
      state.tilt.nudges = state.tilt.nudges.filter(
        (at) => state.time - at < TILT_WINDOW
      );
      state.tilt.nudges.push(state.time);
      emit(state, "nudge", state.ball.x, state.ball.y);
      if (state.tilt.nudges.length >= TILT_NUDGES) {
        state.tilt.tilted = true;
        say(state, "TILT", 3);
        emit(state, "tilt", 200, 350);
      }
    }

    state.bankResetAt.forEach((at, bank) => {
      if (at > 0 && state.time >= at) {
        state.bankResetAt[bank] = 0;
        state.table.targets.forEach((target, index) => {
          if (target.bank === bank) state.targetsDown[index] = false;
        });
      }
    });

    let left = dt;

    while (left > 0 && (state.phase === "play" || state.phase === "ready")) {
      const piece = Math.min(SUBSTEP, left);

      substep(state, piece, input);
      left -= piece;
    }

    return state;
  };

  window.Pinball = {
    BALL_HOME,
    BALL_SAVE_SECONDS,
    BALLS_A_GAME,
    createGame,
    createTable,
    FLIPPER_LENGTH,
    flipperTip,
    LANE_LEFT,
    LAUNCH_MAX,
    LAUNCH_MIN,
    MAX_MULTIPLIER,
    SCORES,
    startGame,
    step,
    TABLE,
    TILT_NUDGES,
  };

  const canvas = document.querySelector("#pinball");
  const context =
    canvas && canvas.getContext ? canvas.getContext("2d") : undefined;

  if (!canvas || !context) return;

  const HUD = 54;
  const COLORS = Object.freeze({
    ball: "#f8fafc",
    bumper: "#f472b6",
    flipper: "#e2e8f0",
    lane: "#facc15",
    sling: "#a78bfa",
    target: "#fb923c",
    text: "#f8fafc",
    wall: "#22d3ee",
  });

  const state = createGame();
  const keys = new Map();
  const isHeld = (name) => [...keys.values()].includes(name);
  const keyPlace = (event) => event.code || event.key;
  const pointers = new Map();
  let startPressed = false;
  let nudgePressed = false;
  let laneChangePressed = 0;
  let paused = false;
  let muted = (() => {
    try {
      return localStorage.getItem(MUTED_KEY) === "true";
    } catch {
      return false;
    }
  })();
  let width = 0;
  let height = 0;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let last = 0;
  const sparks = [];
  const trail = [];
  const glow = { bumpers: [0, 0, 0], slings: [0, 0] };
  let shake = 0;

  const resize = () => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);

    width = Math.max(1, Math.floor(window.innerWidth));
    height = Math.max(1, Math.floor(window.innerHeight));
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    scale =
      Math.min(width / TABLE.width, height / (TABLE.height + HUD)) * ratio;
    offsetX = (canvas.width - TABLE.width * scale) / 2;
    offsetY = (canvas.height - (TABLE.height + HUD) * scale) / 2;
  };

  const neonLine = (ax, ay, bx, by, color, thickness = 3) => {
    context.lineCap = "round";
    context.strokeStyle = color;
    context.globalAlpha = 0.18;
    context.lineWidth = thickness * 3.2;
    context.beginPath();
    context.moveTo(ax, ay);
    context.lineTo(bx, by);
    context.stroke();
    context.globalAlpha = 1;
    context.lineWidth = thickness;
    context.beginPath();
    context.moveTo(ax, ay);
    context.lineTo(bx, by);
    context.stroke();
  };

  const neonCircle = (x, y, r, color, fill, bright = 0) => {
    const halo = context.createRadialGradient(
      x,
      y,
      r * 0.6,
      x,
      y,
      r * (2 + bright)
    );

    halo.addColorStop(0, color);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.globalAlpha = 0.25 + bright * 0.5;
    context.fillStyle = halo;
    context.beginPath();
    context.arc(x, y, r * (2 + bright), 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = fill;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.stroke();
  };

  const text = (
    value,
    x,
    y,
    size,
    align = "left",
    color = COLORS.text,
    weight = 600
  ) => {
    context.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    context.textAlign = align;
    context.textBaseline = "middle";
    context.fillStyle = color;
    context.fillText(value, x, y);
  };

  const drawTable = () => {
    const { table } = state;
    const surface = context.createLinearGradient(0, 0, 0, TABLE.height);

    surface.addColorStop(0, "#111a33");
    surface.addColorStop(1, "#0a0f20");
    context.fillStyle = surface;
    context.fillRect(0, 0, TABLE.width, TABLE.height);

    context.strokeStyle = "rgba(96, 165, 250, 0.07)";
    context.lineWidth = 1;
    for (let x = 20; x <= 380; x += 30) {
      context.beginPath();
      context.moveTo(x, 20);
      context.lineTo(x, TABLE.height);
      context.stroke();
    }
    for (let y = 20; y <= TABLE.height; y += 30) {
      context.beginPath();
      context.moveTo(20, y);
      context.lineTo(380, y);
      context.stroke();
    }

    for (const wall of table.walls) {
      neonLine(
        wall.a[0],
        wall.a[1],
        wall.b[0],
        wall.b[1],
        wall.oneWay ? "#64748b" : COLORS.wall,
        wall.oneWay ? 2 : 3
      );
    }
    for (const post of table.posts) {
      neonCircle(post.x, post.y, post.r, COLORS.wall, "#0f172a");
    }

    table.slings.forEach((sling, index) => {
      const bright = glow.slings[index];

      neonLine(
        sling.a[0],
        sling.a[1],
        sling.b[0],
        sling.b[1],
        COLORS.sling,
        4 + bright * 3
      );
    });

    table.targets.forEach((target, index) => {
      const down = state.targetsDown[index];
      const x = target.a[0] + (target.bank === 0 ? 3 : -3);

      context.globalAlpha = down ? 0.25 : 1;
      neonLine(x, target.a[1], x, target.b[1], COLORS.target, down ? 2 : 6);
      context.globalAlpha = 1;
    });

    table.lanes.forEach((lane, index) => {
      const lit = state.lanesLit[index];
      const flashing =
        state.skillLane === index && Math.floor(state.time * 6) % 2 === 0;

      neonCircle(
        lane.x,
        lane.y,
        lit || flashing ? 7 : 5,
        lit || flashing ? COLORS.lane : "#475569",
        lit || flashing ? COLORS.lane : "#1e293b",
        lit ? 0.6 : flashing ? 1 : 0
      );
    });

    table.bumpers.forEach((bumper, index) => {
      const bright = glow.bumpers[index];

      neonCircle(
        bumper.x,
        bumper.y,
        bumper.r,
        COLORS.bumper,
        bright > 0.2 ? "#be185d" : "#3b0a2a",
        bright
      );
      text(
        String(SCORES.bumper),
        bumper.x,
        bumper.y,
        13,
        "center",
        "#fbcfe8",
        700
      );
    });

    for (const side of ["left", "right"]) {
      const flipper = table.flippers[side];
      const tip = flipperTip(flipper, state.flippers[side]);

      context.lineCap = "round";
      context.strokeStyle = COLORS.wall;
      context.globalAlpha = 0.25;
      context.lineWidth = FLIPPER_RADIUS * 2 + 10;
      context.beginPath();
      context.moveTo(flipper.pivot[0], flipper.pivot[1]);
      context.lineTo(tip[0], tip[1]);
      context.stroke();
      context.globalAlpha = 1;
      context.strokeStyle = COLORS.flipper;
      context.lineWidth = FLIPPER_RADIUS * 2;
      context.beginPath();
      context.moveTo(flipper.pivot[0], flipper.pivot[1]);
      context.lineTo(tip[0], tip[1]);
      context.stroke();
      context.strokeStyle = COLORS.wall;
      context.lineWidth = 2;
      context.stroke();
    }

    const pull = state.plunger.pull * 26;
    const top = BALL_HOME.y + BALL_RADIUS + 2 + pull;

    context.strokeStyle = "#94a3b8";
    context.lineWidth = 3;
    context.beginPath();
    for (let y = top; y < TABLE.height - 2; y += 4) {
      context.moveTo(BALL_HOME.x - 7, y);
      context.lineTo(BALL_HOME.x + 7, y + 2);
    }
    context.stroke();
    context.fillStyle = "#cbd5e1";
    context.fillRect(BALL_HOME.x - 9, top - 4, 18, 5);
  };

  const drawBall = () => {
    const { ball } = state;

    trail.forEach(({ x, y }, index) => {
      context.globalAlpha = ((index + 1) / trail.length) * 0.25;
      context.fillStyle = COLORS.ball;
      context.beginPath();
      context.arc(
        x,
        y,
        ball.r * (0.5 + (index + 1) / trail.length / 2),
        0,
        Math.PI * 2
      );
      context.fill();
    });
    context.globalAlpha = 1;

    const shine = context.createRadialGradient(
      ball.x - 3,
      ball.y - 3,
      1,
      ball.x,
      ball.y,
      ball.r
    );

    shine.addColorStop(0, "#ffffff");
    shine.addColorStop(0.6, "#cbd5e1");
    shine.addColorStop(1, "#64748b");
    context.fillStyle = shine;
    context.beginPath();
    context.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    context.fill();
  };

  const drawSparks = () => {
    for (const spark of sparks) {
      context.globalAlpha = clamp(spark.life / 0.5, 0, 1);
      context.fillStyle = spark.color;
      context.beginPath();
      context.arc(spark.x, spark.y, 2.2, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  };

  const drawHud = () => {
    context.fillStyle = "#05070f";
    context.fillRect(0, -HUD, TABLE.width, HUD);
    text(
      String(state.score).replace(/\B(?=(?:\d{3})+(?!\d))/g, ","),
      16,
      -HUD / 2,
      30,
      "left",
      COLORS.text,
      700
    );
    text(
      `BALL ${Math.min(state.ballNumber, BALLS_A_GAME)}/${BALLS_A_GAME}`,
      230,
      -HUD / 2 - 9,
      13,
      "center",
      "#94a3b8"
    );
    text(
      `×${state.multiplier}`,
      230,
      -HUD / 2 + 10,
      15,
      "center",
      state.multiplier > 1 ? COLORS.lane : "#94a3b8",
      700
    );
    text(
      `BEST ${state.best}`,
      TABLE.width - 16,
      -HUD / 2 - 9,
      13,
      "right",
      "#94a3b8"
    );
    const flags = [
      state.time < state.ballSaveUntil && state.phase === "play" ? "SAVE" : "",
      state.tilt.tilted ? "TILT" : "",
      muted ? "MUTED" : "",
    ].filter(Boolean);

    text(
      flags.join(" · "),
      TABLE.width - 16,
      -HUD / 2 + 10,
      12,
      "right",
      state.tilt.tilted ? "#f87171" : "#22d3ee"
    );
  };

  const drawNotice = (title, lines) => {
    context.fillStyle = "rgba(5, 7, 15, 0.72)";
    context.fillRect(0, 0, TABLE.width, TABLE.height);
    text(title, TABLE.width / 2, 270, 44, "center", COLORS.text, 800);
    lines.forEach((line, index) => {
      text(
        line,
        TABLE.width / 2,
        320 + index * 24,
        15,
        "center",
        "#cbd5e1",
        500
      );
    });
  };

  const draw = () => {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = "#05070f";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(
      scale,
      0,
      0,
      scale,
      offsetX + (Math.random() - 0.5) * shake * scale,
      offsetY + HUD * scale + (Math.random() - 0.5) * shake * scale
    );
    drawTable();
    drawSparks();
    drawBall();
    drawHud();

    if (state.message) {
      const fade = clamp((state.message.until - state.time) / 0.4, 0, 1);

      context.globalAlpha = fade;
      text(
        state.message.text,
        TABLE.width / 2,
        420,
        30,
        "center",
        COLORS.lane,
        800
      );
      context.globalAlpha = 1;
    }

    if (state.phase === "title") {
      drawNotice("PINBALL", [
        "Space, or a tap, to start.",
        "Arrows ← → flip (or Z and /). Hold Space to pull the plunger.",
        "↑ nudges · three in a row tilt · P pauses · M mutes",
        "Light the three lanes to raise the multiplier.",
      ]);
    } else if (state.phase === "over") {
      drawNotice("GAME OVER", [
        `Score ${state.score}`,
        state.score >= state.best && state.score > 0
          ? "A new best!"
          : `Best ${state.best}`,
        "Space, or a tap, to play again",
      ]);
    } else if (paused) {
      drawNotice("PAUSED", ["P to go on"]);
    }
  };

  let audio;
  let master;
  let noise;

  const ensureAudio = () => {
    if (audio) return audio;

    audio = new (window.AudioContext || window.webkitAudioContext)();
    master = audio.createGain();
    master.gain.value = 0.5;
    master.connect(audio.destination);

    const buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = buffer.getChannelData(0);

    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }
    noise = buffer;

    return audio;
  };

  const envelope = (at, gain, seconds) => {
    const volume = audio.createGain();

    volume.gain.setValueAtTime(gain, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    volume.connect(master);

    return volume;
  };

  const tone = (type, hz, seconds, gain, slideTo) => {
    if (muted) return;

    try {
      ensureAudio();

      const at = audio.currentTime;
      const oscillator = audio.createOscillator();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(hz, at);
      if (slideTo) {
        oscillator.frequency.exponentialRampToValueAtTime(
          slideTo,
          at + seconds
        );
      }
      oscillator.connect(envelope(at, gain, seconds));
      oscillator.start(at);
      oscillator.stop(at + seconds);
    } catch {
      // empty
    }
  };

  const hiss = (seconds, hz, gain = 0.1) => {
    if (muted) return;

    try {
      ensureAudio();

      const at = audio.currentTime;
      const source = audio.createBufferSource();
      const filter = audio.createBiquadFilter();

      source.buffer = noise;
      filter.type = "bandpass";
      filter.frequency.value = hz;
      source.connect(filter);
      filter.connect(envelope(at, gain, seconds));
      source.start(at);
      source.stop(at + seconds);
    } catch {
      // empty
    }
  };

  const jingle = (notes, gap = 0.09) => {
    notes.forEach((hz, index) => {
      setTimeout(() => tone("square", hz, 0.18, 0.06), index * gap * 1000);
    });
  };

  const SOUNDS = {
    bank: () => jingle([523, 659, 784, 1047]),
    bumper: () => {
      tone("sine", 240, 0.16, 0.12, 110);
      tone("square", 480, 0.06, 0.04);
    },
    drain: () => tone("sawtooth", 220, 0.45, 0.08, 55),
    flipper: () => hiss(0.04, 1800, 0.12),
    lane: () => tone("sine", 880, 0.14, 0.07, 1320),
    launch: () => hiss(0.25, 900, 0.12),
    multiplier: () => jingle([659, 784, 988, 1319], 0.08),
    nudge: () => hiss(0.06, 300, 0.1),
    over: () => jingle([392, 330, 262, 196], 0.16),
    save: () => jingle([784, 1047], 0.1),
    skill: () => jingle([880, 1109, 1319, 1760], 0.07),
    sling: () => tone("triangle", 330, 0.09, 0.08, 440),
    start: () => jingle([523, 659, 784], 0.1),
    target: () => tone("square", 660, 0.09, 0.06, 990),
    tilt: () => tone("sawtooth", 80, 0.8, 0.1, 60),
  };

  const LEFT_KEYS = new Set(["ArrowLeft", "z", "Z", "a", "A"]);
  const RIGHT_KEYS = new Set(["ArrowRight", "/", "l", "L"]);
  const PLUNGER_KEYS = new Set([" ", "ArrowDown"]);

  const held = (names) => [...names].some(isHeld);

  const tablePoint = (clientX, clientY) => {
    const ratio = canvas.width / width;

    return {
      x: (clientX * ratio - offsetX) / scale,
      y: (clientY * ratio - offsetY) / scale - HUD,
    };
  };

  const pointerInput = () => {
    let left = false;
    let right = false;
    let plunger = false;

    for (const { x, y } of pointers.values()) {
      if (x > LANE_LEFT && y > TABLE.height - 160) plunger = true;
      else if (x < TABLE.width / 2) left = true;
      else right = true;
    }

    return { left, plunger, right };
  };

  const inputNow = () => {
    const pointer = pointerInput();
    const input = {
      laneChange: laneChangePressed,
      left: held(LEFT_KEYS) || pointer.left,
      nudge: nudgePressed,
      plunger: held(PLUNGER_KEYS) || pointer.plunger,
      right: held(RIGHT_KEYS) || pointer.right,
      start: startPressed,
    };

    laneChangePressed = 0;
    nudgePressed = false;
    startPressed = false;

    return input;
  };

  const onKeyDown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    const { key } = event;

    if (key === "p" || key === "P") {
      if (state.phase === "play" || state.phase === "ready") paused = !paused;
    } else if (key === "m" || key === "M") {
      muted = !muted;
      try {
        localStorage.setItem(MUTED_KEY, String(muted));
      } catch {
        // empty
      }
    } else if (key === "ArrowUp") {
      if (!event.repeat) nudgePressed = true;
      event.preventDefault();
    } else if (key === "Enter") {
      startPressed = true;
    } else if (
      LEFT_KEYS.has(key) ||
      RIGHT_KEYS.has(key) ||
      PLUNGER_KEYS.has(key)
    ) {
      if (!event.repeat && !keys.has(keyPlace(event))) {
        if (
          (LEFT_KEYS.has(key) || RIGHT_KEYS.has(key)) &&
          state.phase === "play" &&
          !state.tilt.tilted
        ) {
          SOUNDS.flipper();
          laneChangePressed = LEFT_KEYS.has(key) ? -1 : 1;
        }
        if (PLUNGER_KEYS.has(key)) startPressed = true;
      }
      keys.set(keyPlace(event), key);
      event.preventDefault();
    }
  };

  const onKeyUp = (event) => keys.delete(keyPlace(event));

  const onPointerDown = (event) => {
    canvas.focus({ preventScroll: true });
    const point = tablePoint(event.clientX, event.clientY);

    pointers.set(event.pointerId, point);
    startPressed = true;
    if (state.phase === "play" && !state.tilt.tilted) {
      SOUNDS.flipper();
      if (!(point.x > LANE_LEFT && point.y > TABLE.height - 160)) {
        laneChangePressed = point.x < TABLE.width / 2 ? -1 : 1;
      }
    }
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // empty
    }
  };
  const onPointerMove = (event) => {
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, tablePoint(event.clientX, event.clientY));
    }
  };
  const onPointerUp = (event) => pointers.delete(event.pointerId);

  const burst = (x, y, color, count = 10) => {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 120 + Math.random() * 260;

      sparks.push({
        color,
        life: 0.35 + Math.random() * 0.25,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        x,
        y,
      });
    }
  };

  const react = (events) => {
    for (const { type, x, y } of events) {
      if (SOUNDS[type]) SOUNDS[type]();
      if (type === "bumper") {
        const index = state.table.bumpers.findIndex(
          (bumper) => bumper.x === x && bumper.y === y
        );

        if (index !== -1) glow.bumpers[index] = 1;
        burst(x, y, COLORS.bumper);
        shake = 3;
      } else if (type === "sling") {
        const index = x < TABLE.width / 2 ? 0 : 1;

        glow.slings[index] = 1;
        burst(x, y, COLORS.sling, 6);
      } else if (type === "target") burst(x, y, COLORS.target, 8);
      else if (type === "lane" || type === "skill") burst(x, y, COLORS.lane, 8);
      else if (type === "tilt") shake = 10;
      else if (type === "drain") shake = 5;
    }
  };

  const frame = (now) => {
    const dt = Math.min(MAX_FRAME_SECONDS, (now - last) / 1000 || 0);

    last = now;
    if (paused) {
      inputNow();
    } else {
      step(state, dt, inputNow());
      react(state.events);

      trail.push({ x: state.ball.x, y: state.ball.y });
      if (trail.length > 7) trail.shift();
      for (const spark of sparks) {
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.vy += 600 * dt;
        spark.life -= dt;
      }
      for (let index = sparks.length - 1; index >= 0; index -= 1) {
        if (sparks[index].life <= 0) sparks.splice(index, 1);
      }
      glow.bumpers = glow.bumpers.map((bright) => Math.max(0, bright - dt * 4));
      glow.slings = glow.slings.map((bright) => Math.max(0, bright - dt * 4));
      shake = Math.max(0, shake - dt * 30);
    }
    draw();
    window.requestAnimationFrame(frame);
  };

  window.Pinball.live = () => ({
    audio: audio ? audio.state : "none",
    ball: { ...state.ball },
    ballNumber: state.ballNumber,
    multiplier: state.multiplier,
    paused,
    phase: state.phase,
    score: state.score,
    tilted: state.tilt.tilted,
  });

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => {
    keys.clear();
    pointers.clear();
    if (state.phase === "play") paused = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.phase === "play") paused = true;
  });
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  resize();
  canvas.focus({ preventScroll: true });
  window.requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
})();
